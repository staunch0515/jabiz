package com.jabiz.quizbuks.play;

import com.jabiz.entity.Violation;
import com.jabiz.i18n.MessageCatalog;
import com.jabiz.i18n.MessageTemplate;
import com.jabiz.param.ParamValues;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.process.ProcessDefinitionBuilder;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.content.QbContent;
import com.jabiz.quizbuks.content.QuizSnapshot;
import com.jabiz.quizbuks.identity.CallerChecks;
import com.jabiz.quizbuks.publishing.CardTiers;
import com.jabiz.quizbuks.publishing.DigitalDelivery;
import com.jabiz.quizbuks.publishing.PublicationMoves;
import com.jabiz.quizbuks.publishing.QbPublications;
import com.jabiz.quizbuks.publishing.RewardMethod;
import com.jabiz.quizbuks.reward.CashRewardStatus;
import com.jabiz.quizbuks.reward.DigitalPrizeStatus;
import com.jabiz.quizbuks.reward.QbDigitalPrizes;
import com.jabiz.quizbuks.reward.QbRewards;
import com.jabiz.quizbuks.reward.RedemptionStatus;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.quizbuks.wallet.QbWallets;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.EntityNotFoundException;
import com.jabiz.runtime.ledger.LedgerProcesses;
import com.jabiz.runtime.process.steps.CallProcess;
import com.jabiz.runtime.process.steps.HoldLock;
import com.jabiz.runtime.process.steps.LoadParams;
import com.jabiz.quizbuks.invitation.InvitationStatus;
import com.jabiz.quizbuks.invitation.QbInvitations;
import com.jabiz.runtime.process.steps.PublishEvent;
import com.jabiz.runtime.process.steps.QueryEntities;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static com.jabiz.quizbuks.play.PlaySteps.INPUT;
import static com.jabiz.quizbuks.play.PlaySteps.OUTPUT;
import static com.jabiz.quizbuks.play.PlaySteps.first;
import static com.jabiz.quizbuks.play.PlaySteps.ids;

/**
 * Finishing an attempt (U-32 – U-34, 5.3-5 – 5.3-9, 5.3-13; docs/quizbuks/plans/Q5-answering.md, D-Q5-2 – D-Q5-5):
 * <ul>
 *   <li>{@code QB_ATTEMPT_SUBMIT}: the taker submits in time (the deadline and {@link PlayLimits#SUBMIT_GRACE}), with
 *       last answers if any; once, whatever the {@code Idempotency-Key};</li>
 *   <li>{@code QB_ATTEMPT_EXPIRE}: the system finishes an attempt whose time ran out with its saved answers; nothing
 *       for one finished already or not due yet.</li>
 * </ul>
 * Both share these steps: outside any lock, the attempt, its version and the commission rate; then the publication's
 * lock, the attempt again, the counters and the card; scoring and the tier; for a reward above 0 the sponsor's wallet
 * lock and wallet; the reward paid (posted with the attempt as its source document, in this transaction) or pending;
 * the attempt, counters and wallet written; only when its winners or budget are used up or the reward is pending, the
 * publication moved ({@link PublicationMoves#MOVE}, which reads it then: Q10a); an event for the messages. Both queue
 * for the publication's lock before their transaction when their input names the publication (platform decision D45),
 * and refuse one that is not the attempt's before the lock.
 *
 * <p>Neither takes the publication's start lock nor reads the starts' side of the counters (Q10a4,
 * docs/quizbuks/plans/Q10-lock-split.md 2.4): ending the publication and leaving it underfunded look at the winners,
 * the spent Kudos and the wallet only, all exact under the publication's lock, which every completion holds.
 */
public final class AttemptFinishing {

    public static final String SUBMIT = "QB_ATTEMPT_SUBMIT";
    public static final String EXPIRE = "QB_ATTEMPT_EXPIRE";

    /**
     * The minute's per-item job (Q5b, D-Q5-9; platform decision D42) that runs {@link #EXPIRE} for every attempt
     * selected by {@link #DUE_TEMPLATE}, each in a transaction of its own.
     */
    public static final String EXPIRE_JOB = "qb.attempt-expire";

    /** The attempts in progress whose deadline and grace ran out before a cutoff, earliest deadline first. */
    public static final String DUE_TEMPLATE = "qb.system.attempts-due";

    /** Events for the takers' messages (Q7): a reward paid, a reward pending. */
    public static final String SETTLED_EVENT = "qb.reward.settled";
    public static final String PENDING_EVENT = "qb.reward.pending";
    /**
     * F-S2b1: a pass of a publication bound to a knowledge graph's node; its consumer evaluates the node outside the
     * answering (none is published for any other completion).
     */
    public static final String TREE_PASSED_EVENT = "qb.tree.passed";
    /** Q22: a reward owed in cash by the sponsor, a prize to collect at the sponsor's place. */
    public static final String CASH_EVENT = "qb.reward.cash-due";
    public static final String REDEEM_EVENT = "qb.reward.redeem-due";
    /** Q33: a digital prize won: delivered at once, or owed by the sponsor (the payload's status says which). */
    public static final String DIGITAL_EVENT = "qb.reward.digital";

    /**
     * @param answers       last answers, each replacing that question's; applied only in time
     * @param currentIndex  the question the taker was on
     * @param publicationId the attempt's publication, as the App knows it: the key of the queue before the
     *                      publication's lock (platform decision D45), refused when it is not the attempt's
     *                      ({@link PlayCodes#PUBLICATION_MISMATCH}); required, so that no submission skips the queue
     *                      and waits for the lock on a connection (Q10a2 review M2)
     */
    public record SubmitInput(@NotBlank @Size(max = 36) String attemptId, Integer currentIndex,
        @Size(max = PlayLimits.MAX_PER_ATTEMPT_TECH) List<Answers.@Valid @NotNull Given> answers,
        @NotNull UUID publicationId) {}

    /**
     * @param publicationId the attempt's publication from the job's selection ({@link #DUE_TEMPLATE}): the key of
     *                      the queue before the publication's lock, as for a submission. The job always gives it;
     *                      only the system runs this process (null, as tests running it by hand do, does not queue)
     */
    public record ExpireInput(@NotBlank @Size(max = 36) String attemptId, UUID publicationId) {}

    /**
     * One question of the result page: the options chosen and the correct ones, its points and what it earned, and
     * (Q119b) its explanation in the attempt's language, given only by the finished attempt's result
     * ({@code QB_ATTEMPT_RESULT}); left out when it has none, and from a submission's answer (the rows read as before).
     */
    public record QuestionOutput(int no, List<Integer> selected, List<Integer> correct, int points, int earned,
        @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
        String explanation) {

        /** Without an explanation (a submission's answer). */
        public QuestionOutput(int no, List<Integer> selected, List<Integer> correct, int points, int earned) {
            this(no, selected, correct, points, earned, null);
        }
    }

    /**
     * The result (U-33, U-34).
     *
     * @param message the notice of a pending reward in the caller's language; null otherwise
     * @param kind    {@code QUIZ} or {@code SURVEY} (Q12): a survey's questions have no correct options
     * @param rightCount   Q126: how many questions were right (a survey: null)
     * @param retakeable   Q126: a fail that may be tried again ({@link Retakes}): {@code questions} is then empty, the
     *                     Taker is told only how many were right (neither the correct answers nor the explanations)
     * @param retakeOpen   Q126: {@code retakeable} and the publication takes a new attempt now ({@link Retakes#open})
     */
    public record SubmitOutput(String attemptId, String status, int score, int fullScore, int passScore,
        boolean passed, BigDecimal reward, String rewardStatus, String message, List<QuestionOutput> questions,
        String kind, Integer rightCount, boolean retakeable, boolean retakeOpen) {}

    /** @param status the attempt's state afterwards; null when there is no such attempt */
    public record ExpireOutput(String attemptId, String status, boolean finished) {}

    static final String ATTEMPT_KEY = "play.attemptId";
    /** The publication the input names (its queue's key), when it names one. */
    static final String GIVEN_PUBLICATION = "play.givenPublicationId";
    static final String FOUND = "play.found";
    static final String ACTIVE = "play.active";
    static final String CURRENT = "play.current";
    static final String COUNTER = "play.counter";
    static final String PARAMS = "play.params";
    static final String PLAN = "play.plan";
    static final String WALLET = "play.wallet";
    static final String SETTLEMENT = "play.settlement";
    static final String POSTING = "play.posting";
    static final String MOVE = "play.move";
    static final String MOVED = "play.moved";
    /** Q22: the key of the cash reward or redemption written with the attempt. */
    static final String EXTERNAL_ID = "play.externalId";
    /** Q25: the invitation the attempt started on, when its publication is invited. */
    static final String INVITATION = "play.invitation";
    /** Q33: the next code of the publication's pool, read under the pool's lock for a digital prize from it. */
    static final String POOL_CODE = "play.poolCode";

    /** What the finishing decided before the wallet: the attempt in its new state, without the money's outcome. */
    record Plan(EntityInstance attempt, EntityInstance card, EntityInstance counter, String status,
        List<List<Integer>> answers, Integer currentIndex, Scoring.Result result, int passScore, boolean passed,
        CardTiers.Tier tier, BigDecimal reward) {

        boolean rewarded() {
            return reward.signum() > 0;
        }

        /** How the reward reaches the taker (Q22): the card's method, the platform's for a card from before. */
        String method() {
            Object method = card.get("rewardMethod");
            return method == null ? RewardMethod.PLATFORM : method.toString();
        }

        /** Whether the reward is paid from the sponsor's wallet: only then is the wallet locked and read. */
        boolean fromWallet() {
            return rewarded() && RewardMethod.platform(method());
        }

        /** Q33: whether the reward is a digital prize issued from the publication's pool. */
        boolean pooled() {
            return rewarded() && RewardMethod.DIGITAL_PRIZE.equals(method())
                && DigitalDelivery.POOL.equals(DigitalDelivery.of(card.get("digitalDelivery")));
        }
    }

    /** What became of the money. */
    record Settlement(String rewardStatus, BigDecimal fee, LedgerProcesses.PostInput posting) {}

    // ---- submit ----------------------------------------------------------------------------------------------------

    public static ProcessDefinition<SubmitInput, SubmitOutput, ProcessContext> submit(MessageCatalog messages) {
        return ProcessDefinition.define(SUBMIT, 1, SubmitInput.class, SubmitOutput.class, ProcessContext.class,
            pb -> {
                pb.description("Submits the caller's attempt: scores it and pays or records its reward.")
                    .permissions(QbPermissions.PLAY)
                    .requiresVerifiedEmail()
                    // Queues for the publication's lock before the transaction (platform decision D45, 16o A-6):
                    // the publication as the App sends it, checked against the attempt's before the lock.
                    .admission(PublicationMoves.LOCK_FAMILY, SubmitInput::publicationId)
                    .steps(CallerChecks::refuseBanned)
                    .contextFactory((start, input) -> {
                        ProcessContext ctx = new ProcessContext(start);
                        ctx.put(INPUT, input);
                        ctx.put(ATTEMPT_KEY, input.attemptId());
                        if (input.publicationId() != null) {
                            ctx.put(GIVEN_PUBLICATION, input.publicationId());
                        }
                        return ctx;
                    })
                    .outputMapper(ctx -> ctx.get(OUTPUT, SubmitOutput.class))
                    .step("Load the attempt", QueryEntities.<ProcessContext>of(QbPlay.TAKER_ATTEMPTS,
                        ctx -> byId(ctx.get(ATTEMPT_KEY)), FOUND))
                    .compute("Check the attempt", (metadata, ctx) -> {
                        EntityInstance attempt = first(ctx, FOUND);
                        if (attempt == null) {
                            throw new EntityNotFoundException(QbPlay.ATTEMPT + " " + ctx.get(ATTEMPT_KEY)
                                + " not found");
                        }
                        if (mismatched(ctx, attempt)) {
                            return;
                        }
                        if (AttemptStatus.finished(attempt.get("status"))) {
                            ctx.reject(finished(attempt));
                        } else {
                            ctx.put(ACTIVE, true);
                        }
                    });
                steps(pb, false, messages);
            });
    }

    // ---- expire ----------------------------------------------------------------------------------------------------

    public static ProcessDefinition<ExpireInput, ExpireOutput, ProcessContext> expire(MessageCatalog messages) {
        return ProcessDefinition.define(EXPIRE, 1, ExpireInput.class, ExpireOutput.class, ProcessContext.class,
            pb -> {
                pb.description("Finishes an attempt whose time ran out with its saved answers.")
                    .permissions(QbPermissions.PLAY_SYSTEM)
                    .internal()
                    // A job's item queues too (platform decision D45 item 4): the publication from the selection;
                    // refused by the queue, the item is busy and the next minute's run selects it again.
                    .admission(PublicationMoves.LOCK_FAMILY, ExpireInput::publicationId)
                    .contextFactory((start, input) -> {
                        ProcessContext ctx = new ProcessContext(start);
                        ctx.put(INPUT, input);
                        ctx.put(ATTEMPT_KEY, input.attemptId());
                        if (input.publicationId() != null) {
                            ctx.put(GIVEN_PUBLICATION, input.publicationId());
                        }
                        return ctx;
                    })
                    .outputMapper(ctx -> {
                        // The attempt as read again under the lock when it was (a submission may have come first).
                        EntityInstance current = first(ctx, CURRENT);
                        EntityInstance attempt = current != null ? current : first(ctx, FOUND);
                        return new ExpireOutput(String.valueOf((Object) ctx.get(ATTEMPT_KEY)),
                            ctx.contains(PLAN) ? AttemptStatus.EXPIRED
                                : attempt == null ? null : attempt.get("status"), ctx.contains(PLAN));
                    })
                    .step("Load the attempt", QueryEntities.<ProcessContext>of(QbPlay.defaultDataset(QbPlay.ATTEMPT),
                        ctx -> byId(ctx.get(ATTEMPT_KEY)), FOUND))
                    .compute("Check the attempt", (metadata, ctx) -> {
                        // A finished attempt, or one still in time, is left as it is: the call is idempotent.
                        EntityInstance attempt = first(ctx, FOUND);
                        if (attempt != null && !mismatched(ctx, attempt) && due(attempt, ctx.opTime())) {
                            ctx.put(ACTIVE, true);
                        }
                    });
                steps(pb, true, messages);
            });
    }

    /**
     * Whether the input names another publication than the attempt's (refused): the input's publication chose the
     * queue (platform decision D45), so a wrong one would have queued for one lock and then taken another. Checked
     * before the lock. (A submission always names one; an expiry run by hand without one queued for nothing.)
     */
    static boolean mismatched(ProcessContext ctx, EntityInstance attempt) {
        Object given = ctx.get(GIVEN_PUBLICATION);
        if (given == null || given.equals(PlaySteps.uuid(attempt.get("publicationId")))) {
            return false;
        }
        ctx.reject(new Violation("publicationId", PlayCodes.PUBLICATION_MISMATCH, "The attempt is not of "
            + "publication " + given, Map.of("publicationId", String.valueOf(given))));
        return true;
    }

    private static boolean due(EntityInstance attempt, Instant now) {
        return AttemptStatus.IN_PROGRESS.equals(attempt.get("status"))
            && AttemptRules.tooLate(PlaySteps.instant(attempt.get("deadline")), now);
    }

    static EntityQuery byId(Object attemptId) {
        return EntityQuery.builder().where(new QueryPredicate.In("attemptId", ids(attemptId))).limit(1).build();
    }

    private static boolean active(ProcessContext ctx) {
        return ctx.contains(ACTIVE) && !ctx.hasViolations();
    }

    private static Object publicationOf(ProcessContext ctx) {
        EntityInstance attempt = first(ctx, FOUND);
        return active(ctx) && attempt != null ? attempt.get("publicationId") : null;
    }

    /** The steps both processes share, once the attempt is found ({@link #FOUND}) and known active. */
    static <I, O> void steps(ProcessDefinitionBuilder<I, O, ProcessContext> pb, boolean expire,
        MessageCatalog messages) {
        pb.steps(b -> PlaySteps.loadVersion(b, ctx -> {
                EntityInstance attempt = first(ctx, FOUND);
                return active(ctx) && attempt != null ? attempt.get("versionId") : null;
            }))
            // The rate in effect now: a reward is split when it is paid (D-Q5-4).
            // Q22: with the days a sponsor has to pay a cash reward and a taker to collect a prize.
            // Q126: with the gate quiz's parameter, which may be unset (so optional: the others are read by get, which
            // still refuses one without a value), in the same statement: an attempt with a round is not always the gate
            // quiz's (Retakes).
            .step("Load the commission rate", LoadParams.<ProcessContext>optional(ProcessContext::opTime, PARAMS,
                QbParams.CREATOR_FEE_RATE, QbParams.CASH_PAY_DAYS, QbParams.REDEEM_DAYS, QbParams.DIGITAL_SEND_DAYS,
                QbParams.BECOME_SPONSOR_PUBLICATION))
            .step("Lock the publication", HoldLock.<ProcessContext>exclusive(
                ctx -> PublicationMoves.lockName(publicationOf(ctx))))
            // The card only: its state is the publication's, its limits the publication's frozen ones (Q10a). One
            // statement for the three (platform decision D46, Q10a3): each round trip under the lock is ~0.8 ms of it.
            .step("Load the attempt, the counters and the card again", QueryEntities.<ProcessContext>all(
                QueryEntities.query(QbPlay.defaultDataset(QbPlay.ATTEMPT),
                    ctx -> byId(active(ctx) ? ctx.get(ATTEMPT_KEY) : null), CURRENT),
                PlaySteps.counter(AttemptFinishing::publicationOf, COUNTER),
                PublicationMoves.cardRead(AttemptFinishing::publicationOf)))
            .compute("Score the attempt", (metadata, ctx) -> score(ctx, expire))
            // Q25: an invited card only (no statement otherwise): the invitation the attempt started on.
            .step("Load the invitation", QueryEntities.<ProcessContext>of(QbInvitations.DEFAULT_DATASET, ctx -> {
                Plan plan = plan(ctx);
                return EntityQuery.builder().where(new QueryPredicate.In("attemptId",
                    plan != null && PlaySteps.invited(plan.card()) ? List.of(String.valueOf(plan.attempt().id()))
                        : List.of())).limit(1).build();
            }, INVITATION))
            // Q33: a digital prize from the pool: the pool's lock (after the publication's, before the wallet's, which
            // a digital prize never takes), then its next code, oldest first.
            .step("Lock the code pool", HoldLock.<ProcessContext>exclusive(ctx -> {
                Plan plan = plan(ctx);
                return plan != null && plan.pooled() ? QbDigitalPrizes.poolLockName(plan.attempt().get("publicationId"))
                    : null;
            }))
            .step("Pick a code", QueryEntities.<ProcessContext>of(
                QbDigitalPrizes.defaultDataset(QbDigitalPrizes.DIGITAL_CODE), ctx -> {
                    Plan plan = plan(ctx);
                    // Typed as Object: the generic get would be inferred as the varargs' array. One AND (the builder's
                    // where replaces): no publication (not pooled) matches nothing and costs no statement.
                    Object publicationId = plan == null ? null : plan.attempt().get("publicationId");
                    return EntityQuery.builder()
                        .where(new QueryPredicate.And(List.of(
                            new QueryPredicate.In("publicationId", plan != null && plan.pooled()
                                ? List.of(publicationId) : List.of()),
                            new QueryPredicate.Eq("status", DigitalPrizeStatus.CODE_AVAILABLE))))
                        .orderBy("seq", true).limit(1).build();
                }, POOL_CODE))
            .step("Lock the sponsor's wallet", HoldLock.<ProcessContext>exclusive(ctx -> {
                Plan plan = plan(ctx);
                return plan != null && plan.fromWallet() ? QbWallets.lockName(QbWallets.SPONSOR,
                    plan.attempt().get("publisherId")) : null;
            }))
            .step("Load the sponsor's wallet", QueryEntities.<ProcessContext>of(
                QbWallets.defaultDataset(QbWallets.WALLET), ctx -> {
                    Plan plan = plan(ctx);
                    return QbWallets.query(QbWallets.SPONSOR, plan != null && plan.fromWallet()
                        ? plan.attempt().get("publisherId") : null);
                }, WALLET))
            .compute("Settle the reward", (metadata, ctx) -> settle(ctx))
            .step("Post the reward", CallProcess.<ProcessContext>when(
                ctx -> !ctx.hasViolations() && settlement(ctx) != null && settlement(ctx).posting() != null,
                LedgerProcesses.POST, 1, ctx -> settlement(ctx).posting(), POSTING))
            .compute("Record the result", (metadata, ctx) -> record(ctx, messages))
            // Only when its winners or budget are used up, or a reward is pending: the publication and its schedule.
            .step("Move the publication", CallProcess.<ProcessContext>when(
                ctx -> !ctx.hasViolations() && ctx.contains(MOVE), PublicationMoves.MOVE, 1,
                ctx -> ctx.get(MOVE), MOVED))
            .step("Announce a paid reward", PublishEvent.<ProcessContext>when(
                ctx -> announced(ctx, RewardStatus.PAID), SETTLED_EVENT, AttemptFinishing::payload))
            .step("Announce a pending reward", PublishEvent.<ProcessContext>when(
                ctx -> announced(ctx, RewardStatus.PENDING), PENDING_EVENT, AttemptFinishing::payload))
            .step("Announce a cash reward", PublishEvent.<ProcessContext>when(
                ctx -> announced(ctx, RewardStatus.CASH), CASH_EVENT, AttemptFinishing::payload))
            .step("Announce a prize", PublishEvent.<ProcessContext>when(
                ctx -> announced(ctx, RewardStatus.REDEEM), REDEEM_EVENT, AttemptFinishing::payload))
            .step("Announce a digital prize", PublishEvent.<ProcessContext>when(
                ctx -> announced(ctx, RewardStatus.DIGITAL), DIGITAL_EVENT, AttemptFinishing::payload))
            .step("Announce a pass of a node", PublishEvent.<ProcessContext>when(AttemptFinishing::passedANode,
                TREE_PASSED_EVENT, AttemptFinishing::nodePayload))
            // Q124: a pass of the gate quiz of becoming a Sponsor is recorded apart from the attempt, in a transaction
            // of its own (BecomeSponsorPasses); no other attempt writes more.
            .step("Announce a pass of the gate quiz", PublishEvent.<ProcessContext>when(
                ctx -> plan(ctx) != null && BecomeSponsorPasses.announces(plan(ctx).attempt(), plan(ctx).passed(),
                    ctx.get(PARAMS, ParamValues.class).find(QbParams.BECOME_SPONSOR_PUBLICATION, Object.class)
                        .orElse(null)),
                BecomeSponsorPasses.PASSED_EVENT, ctx -> Map.of(
                    "attemptId", String.valueOf(plan(ctx).attempt().id()),
                    "userId", String.valueOf((Object) plan(ctx).attempt().get("userId")))));
    }

    private static Plan plan(ProcessContext ctx) {
        return ctx.contains(PLAN) && !ctx.hasViolations() ? ctx.get(PLAN, Plan.class) : null;
    }

    private static Settlement settlement(ProcessContext ctx) {
        return ctx.contains(SETTLEMENT) ? ctx.get(SETTLEMENT, Settlement.class) : null;
    }

    private static boolean announced(ProcessContext ctx, String rewardStatus) {
        return !ctx.hasViolations() && settlement(ctx) != null
            && rewardStatus.equals(settlement(ctx).rewardStatus());
    }

    /** Whether the attempt passed a publication bound to a node (the card says so, as frozen). */
    private static boolean passedANode(ProcessContext ctx) {
        Plan plan = plan(ctx);
        return plan != null && plan.passed() && plan.card() != null && plan.card().get("treeNodeId") != null;
    }

    private static Map<String, Object> nodePayload(ProcessContext ctx) {
        Plan plan = ctx.get(PLAN, Plan.class);
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("attemptId", String.valueOf(plan.attempt().id()));
        payload.put("userId", plan.attempt().get("userId"));
        payload.put("treeId", plan.card().get("treeId"));
        payload.put("nodeId", plan.card().get("treeNodeId"));
        // F-S4a: a Sponsor's pass of a challenge lights the Sponsor's node (the subject SPONSOR).
        Object onBehalfOf = plan.attempt().get("onBehalfOf");
        if (onBehalfOf != null) {
            payload.put("subjectKind", com.jabiz.quizbuks.tree.QbTrees.SPONSOR);
            payload.put("subjectId", String.valueOf(onBehalfOf));
        }
        return payload;
    }

    private static Map<String, Object> payload(ProcessContext ctx) {
        Plan plan = ctx.get(PLAN, Plan.class);
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("attemptId", String.valueOf(plan.attempt().id()));
        payload.put("userId", plan.attempt().get("userId"));
        payload.put("publicationId", String.valueOf((Object) plan.attempt().get("publicationId")));
        payload.put("reward", plan.reward());
        // Q22: the record of a reward the sponsor settles themselves, for the messages.
        if (ctx.contains(EXTERNAL_ID)) {
            String status = settlement(ctx).rewardStatus();
            payload.put(RewardStatus.CASH.equals(status) ? "cashRewardId"
                : RewardStatus.DIGITAL.equals(status) ? "digitalPrizeId" : "redemptionId",
                String.valueOf((Object) ctx.get(EXTERNAL_ID)));
            if (RewardStatus.DIGITAL.equals(status)) {
                // Q33: delivered at once or owed by the sponsor: the inbox tells the winner which.
                payload.put("status", ctx.get(DIGITAL_STATUS));
            }
        }
        return payload;
    }

    static Violation finished(EntityInstance attempt) {
        return new Violation("attemptId", PlayCodes.FINISHED, "The attempt is finished already",
            Map.of("status", String.valueOf((Object) attempt.get("status"))));
    }

    /** Under the publication's lock: checks again, applies the last answers, scores, picks the tier. */
    static void score(ProcessContext ctx, boolean expire) {
        if (!active(ctx)) {
            return;
        }
        EntityInstance attempt = first(ctx, CURRENT);
        if (attempt == null) {
            throw new IllegalStateException("The attempt " + ctx.get(ATTEMPT_KEY) + " disappeared");
        }
        Instant deadline = PlaySteps.instant(attempt.get("deadline"));
        if (expire) {
            if (!due(attempt, ctx.opTime())) {
                // Submitted meanwhile.
                ctx.put(ACTIVE, null);
                return;
            }
        } else {
            if (AttemptStatus.finished(attempt.get("status"))) {
                ctx.reject(finished(attempt));
                return;
            }
            if (AttemptRules.tooLate(deadline, ctx.opTime())) {
                // The answers of a late submission are not taken; the attempt is finished with its saved ones.
                ctx.reject(new Violation("attemptId", PlayCodes.EXPIRED, "The time of the attempt is over",
                    Map.of("deadline", deadline.toString())));
                return;
            }
        }
        List<List<Integer>> order = Answers.fromJson(attempt.get("optionOrder"));
        List<List<Integer>> answers = Answers.fromJson(attempt.get("answers"));
        Integer currentIndex = null;
        if (!expire) {
            SubmitInput input = ctx.get(INPUT, SubmitInput.class);
            List<Violation> problems = Answers.check(order, input.answers(), input.currentIndex());
            if (!problems.isEmpty()) {
                problems.forEach(ctx::reject);
                return;
            }
            answers = Answers.merge(answers, order.size(), input.answers());
            currentIndex = input.currentIndex();
        }
        // Q81 (D-Q81-4): only the questions the attempt was given; the result keeps the version's numbers.
        QuizSnapshot snapshot = PlaySteps.subset(PlaySteps.snapshot(ctx), attempt);
        if (!expire && snapshot.survey()) {
            // A survey is submitted complete (Q12, D-Q12-5); at its deadline it ends with what was saved (D-Q12-6).
            List<Violation> problems = Answers.incomplete(snapshot, answers);
            if (!problems.isEmpty()) {
                problems.forEach(ctx::reject);
                return;
            }
        }
        EntityInstance card = PublicationMoves.card(ctx);
        EntityInstance counter = first(ctx, COUNTER);
        if (card == null || counter == null) {
            throw new IllegalStateException("A publication that went on has a card and counters");
        }
        Scoring.Result result = Scoring.scoreShown(snapshot, order, answers);
        int passScore = PlaySteps.integer(card.get("passScore"));
        CardTiers.Tier tier = TierPick.of(CardTiers.fromJson(card.get("tiers")), result.score())
            .orElseThrow(() -> new IllegalStateException("No tier holds the score " + result.score()
                + " of publication " + card.id()));
        ctx.put(PLAN, new Plan(attempt, card, counter, expire ? AttemptStatus.EXPIRED : AttemptStatus.SUBMITTED,
            answers, currentIndex, result, passScore, result.score() >= passScore, tier, tier.reward()));
    }

    /**
     * Under the wallet's lock (D-Q5-5): the reward is paid when nothing of the sponsor's is pending and the balance
     * covers it; otherwise it is pending, behind the others, and not posted.
     */
    static void settle(ProcessContext ctx) {
        Plan plan = plan(ctx);
        if (plan == null) {
            return;
        }
        if (!plan.rewarded()) {
            ctx.put(SETTLEMENT, new Settlement(RewardStatus.NONE, null, null));
            return;
        }
        if (!plan.fromWallet()) {
            // Q22: the sponsor settles it themselves; the record of it is written with the attempt (record).
            ctx.put(SETTLEMENT, new Settlement(switch (plan.method()) {
                case RewardMethod.SPONSOR_CASH -> RewardStatus.CASH;
                case RewardMethod.DIGITAL_PRIZE -> RewardStatus.DIGITAL;
                default -> RewardStatus.REDEEM;
            }, null, null));
            return;
        }
        EntityInstance wallet = first(ctx, WALLET);
        Object sponsorId = plan.attempt().get("publisherId");
        if (QbWallets.pays(wallet, plan.reward())) {
            BigDecimal rate = ctx.get(PARAMS, ParamValues.class).get(QbParams.CREATOR_FEE_RATE, BigDecimal.class);
            if (!RewardSplit.validRate(rate)) {
                ctx.reject(feeRateInvalid(rate));
                return;
            }
            RewardSplit.Split split = RewardSplit.of(plan.reward(), rate);
            QbWallets.change(ctx, wallet, QbWallets.SPONSOR, sponsorId, plan.reward().negate(), 0, BigDecimal.ZERO);
            ctx.put(SETTLEMENT, new Settlement(RewardStatus.PAID, split.fee(), QbWallets.rewardPosting(
                ctx.opTime(), String.valueOf(plan.attempt().id()), String.valueOf(sponsorId),
                plan.attempt().get("userId"), String.valueOf((Object) plan.attempt().get("publicationId")),
                plan.reward(), split.fee())));
        } else {
            QbWallets.change(ctx, wallet, QbWallets.SPONSOR, sponsorId, BigDecimal.ZERO, 1, plan.reward());
            ctx.put(SETTLEMENT, new Settlement(RewardStatus.PENDING, null, null));
        }
    }

    /** A commission rate that cannot be applied: refused rather than paid wrong (422). */
    static Violation feeRateInvalid(BigDecimal rate) {
        return new Violation(null, PlayCodes.FEE_RATE_INVALID, "The commission rate " + rate + " is not from 0 to "
            + "below 1", Map.of("rate", String.valueOf(rate)));
    }

    /** Writes the attempt, the counters and the publication's move; puts the output. */
    static void record(ProcessContext ctx, MessageCatalog messages) {
        Plan plan = plan(ctx);
        if (plan == null) {
            return;
        }
        Settlement settlement = settlement(ctx);
        EntityInstance attempt = plan.attempt();
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("status", plan.status());
        values.put("submittedAt", ctx.opTime());
        values.put("answers", Answers.toJson(plan.answers()));
        if (plan.currentIndex() != null) {
            values.put("currentIndex", BigDecimal.valueOf(plan.currentIndex()));
        }
        // Q126: a fail that may be retaken keeps no result: the Taker's own dataset returns it, and it names the
        // correct options; only how many were right (the next round replaces the attempt). The attempt that passes
        // keeps its result as every other.
        boolean provisional = Retakes.provisionalFail(true, plan.passed(), attempt.get("round"));
        int rightCount = Retakes.rightCount(plan.result());
        if (!provisional) {
            values.put("result", Scoring.toJson(plan.result()));
        }
        if (!plan.result().questions().isEmpty() && !QbContent.KIND_SURVEY.equals(plan.card().get("kind"))) {
            values.put("rightCount", BigDecimal.valueOf(rightCount));
        }
        values.put("score", BigDecimal.valueOf(plan.result().score()));
        values.put("fullScore", BigDecimal.valueOf(plan.result().fullScore()));
        values.put("passed", plan.passed());
        values.put("tierId", plan.tier().tierId());
        values.put("reward", plan.reward());
        values.put("rewardStatus", settlement.rewardStatus());
        values.put("fee", settlement.fee());
        EntityInstance invitation = first(ctx, INVITATION);
        if (invitation != null) {
            // Q25: the sponsor sees on the list when the invitee answered and what they scored and won.
            Map<String, Object> answered = new LinkedHashMap<>();
            answered.put("status", InvitationStatus.ANSWERED);
            answered.put("answeredAt", ctx.opTime());
            answered.put("score", BigDecimal.valueOf(plan.result().score()));
            answered.put("reward", plan.reward());
            ctx.changes().update(QbInvitations.INVITATION, invitation.id(), invitation.version(), answered);
        }
        if (RewardStatus.PAID.equals(settlement.rewardStatus())) {
            values.put("rewardPaidAt", ctx.opTime());
            values.put("ledgerTransactionId", ctx.get(POSTING, LedgerProcesses.PostOutput.class).transactionId());
        }
        ctx.changes().update(QbPlay.ATTEMPT, attempt.id(), attempt.version(), values);
        if (RewardStatus.external(settlement.rewardStatus())) {
            external(ctx, plan, settlement.rewardStatus());
        }

        EntityInstance counter = plan.counter();
        long winners = PlaySteps.number(counter.get("winners")) + (plan.rewarded() ? 1 : 0);
        BigDecimal spent = PlaySteps.money(counter.get("spent")).add(plan.reward());
        Map<String, Object> counts = new LinkedHashMap<>();
        counts.put("completions", BigDecimal.valueOf(PlaySteps.number(counter.get("completions")) + 1));
        counts.put("passes", BigDecimal.valueOf(PlaySteps.number(counter.get("passes")) + (plan.passed() ? 1 : 0)));
        counts.put("winners", BigDecimal.valueOf(winners));
        // What the attempt's start reserved is released (Q10a4: added to the completions' side; the starts' side,
        // the start lock's, is never written here).
        counts.put("released", PlaySteps.money(counter.get("released"))
            .add(PlaySteps.money(plan.card().get("maxReward"))));
        counts.put("spent", spent);
        ctx.changes().update(QbPublications.COUNTER, counter.id(), counter.version(), counts);
        boolean pending = RewardStatus.PENDING.equals(settlement.rewardStatus());
        String move = PublicationMoves.moveAfter(plan.card(), winners, spent, pending);
        if (move != null) {
            ctx.put(MOVE, new PublicationMoves.MoveInput(PlaySteps.uuid(attempt.get("publicationId")), winners, spent,
                pending, move));
        }

        String notice = switch (settlement.rewardStatus()) {
            case RewardStatus.PENDING -> PlayCodes.REWARD_PENDING;
            case RewardStatus.CASH -> PlayCodes.REWARD_CASH;
            case RewardStatus.REDEEM -> PlayCodes.REWARD_REDEEM;
            case RewardStatus.DIGITAL -> DigitalPrizeStatus.DELIVERED.equals(ctx.get(DIGITAL_STATUS))
                ? PlayCodes.REWARD_DIGITAL : PlayCodes.REWARD_DIGITAL_DUE;
            default -> null;
        };
        // The cash notice names the code the taker shows the sponsor (Q22).
        String message = notice == null ? null : messages.find(notice,
            java.util.Objects.requireNonNullElse(ctx.request().locale(), java.util.Locale.ENGLISH))
            .map(text -> MessageTemplate.format(text, Map.of("code", QbRewards.codeOf(attempt.id())))).orElse(null);
        // Q81 (D-Q81-5): the taker's rows are numbered by position (the record keeps the version's numbers).
        List<QuestionOutput> questions = new java.util.ArrayList<>();
        for (int i = 0; !provisional && i < plan.result().questions().size(); i++) {
            Scoring.QuestionResult q = plan.result().questions().get(i);
            questions.add(new QuestionOutput(i + 1, q.selected(), q.correct(), q.points(), q.earned()));
        }
        ctx.put(OUTPUT, new SubmitOutput(String.valueOf(attempt.id()), plan.status(), plan.result().score(),
            plan.result().fullScore(), plan.passScore(), plan.passed(), plan.reward(), settlement.rewardStatus(),
            message, questions, plan.card().get("kind"),
            QbContent.KIND_SURVEY.equals(plan.card().get("kind")) ? null : rightCount, provisional,
            provisional && Retakes.open(plan.card(), ctx.opTime())));
    }

    /**
     * The record of a reward the sponsor settles themselves (Q22): a cash reward owed from now, to be paid within
     * {@code qb.reward.cash.pay-days}; or a prize to collect within {@code qb.reward.redeem-days} (the publication's
     * end if that is later), described as the card describes it. One per attempt; its code is the attempt's.
     */
    static void external(ProcessContext ctx, Plan plan, String rewardStatus) {
        EntityInstance attempt = plan.attempt();
        ParamValues params = ctx.get(PARAMS, ParamValues.class);
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("attemptId", String.valueOf(attempt.id()));
        values.put("publicationId", attempt.get("publicationId"));
        values.put("publisherKind", attempt.get("publisherKind"));
        values.put("publisherId", attempt.get("publisherId"));
        values.put("userId", attempt.get("userId"));
        values.put("amount", plan.reward());
        values.put("code", QbRewards.codeOf(attempt.id()));
        values.put("dueAt", ctx.opTime());
        values.put("revision", BigDecimal.ONE);
        if (RewardStatus.CASH.equals(rewardStatus)) {
            values.put("status", CashRewardStatus.DUE);
            values.put("payBy", ctx.opTime().plus(Duration.ofDays(days(params, QbParams.CASH_PAY_DAYS))));
            ctx.put(EXTERNAL_ID, ctx.changes().insert(QbRewards.CASH_REWARD, values));
        } else if (RewardStatus.DIGITAL.equals(rewardStatus)) {
            digital(ctx, plan, values, params);
        } else {
            Instant expires = ctx.opTime().plus(Duration.ofDays(days(params, QbParams.REDEEM_DAYS)));
            Instant end = PlaySteps.instant(plan.card().get("endAt"));
            values.put("status", RedemptionStatus.DUE);
            values.put("description", plan.card().get("redeemDescription") == null ? ""
                : plan.card().get("redeemDescription"));
            // Three languages, package 2: what the card said in each language, kept with the prize.
            values.put("descriptionTranslations", com.jabiz.quizbuks.content.NameTranslations.fromCard(plan.card().get("translations"),
                com.jabiz.quizbuks.publishing.PublicationLanguages.REDEEM_DESCRIPTION));
            values.put("expiresAt", end != null && end.isAfter(expires) ? end : expires);
            // Q89b-1: another sponsor's benefit is handed over by its provider, as the card froze it.
            values.put("fulfillerId", plan.card().get("fulfillerId"));
            ctx.put(EXTERNAL_ID, ctx.changes().insert(QbRewards.REDEMPTION, values));
        }
    }

    /** Q33: what the inbox and the result's notice need to know: the prize's state as written. */
    static final String DIGITAL_STATUS = "play.digitalStatus";

    /**
     * Q33: the record of a digital prize. From the pool: the next code, issued to this attempt, is the winner's at
     * once (the pool ran out, which the readiness check and the winner limit prevent short of a revoke: owed by the
     * sponsor instead). Shared: the card's content, the winner's at once. Sent by the sponsor: owed within the
     * card's days to send, or the parameter's.
     */
    static void digital(ProcessContext ctx, Plan plan, Map<String, Object> values, ParamValues params) {
        EntityInstance card = plan.card();
        String delivery = DigitalDelivery.of(card.get("digitalDelivery"));
        values.remove("code");
        values.put("description", card.get("digitalDescription"));
        values.put("descriptionTranslations", com.jabiz.quizbuks.content.NameTranslations.fromCard(card.get("translations"),
            com.jabiz.quizbuks.publishing.PublicationLanguages.DIGITAL_DESCRIPTION));
        values.put("delivery", delivery == null ? DigitalDelivery.SPONSOR_SENT : delivery);
        // Q89b-2: another sponsor's digital product: its provider loaded the code (sealed under its key).
        values.put("fulfillerId", card.get("fulfillerId"));
        EntityInstance code = DigitalDelivery.POOL.equals(delivery) ? first(ctx, POOL_CODE) : null;
        String sealed = code != null ? code.get("sealedContent")
            : DigitalDelivery.SHARED.equals(delivery) ? card.get("sealedDigitalContent") : null;
        if (sealed != null) {
            values.put("status", DigitalPrizeStatus.DELIVERED);
            values.put("sealedContent", sealed);
            values.put("hint", code != null ? code.get("hint") : null);
            values.put("deliveredAt", ctx.opTime());
            values.put("deliveredBy", DigitalPrizeStatus.BY_SYSTEM);
        } else {
            Object cardDays = card.get("digitalSendDays");
            int days = cardDays == null ? days(params, QbParams.DIGITAL_SEND_DAYS)
                : new BigDecimal(cardDays.toString()).intValue();
            values.put("status", DigitalPrizeStatus.DUE);
            values.put("sendBy", ctx.opTime().plus(Duration.ofDays(days)));
        }
        ctx.put(DIGITAL_STATUS, values.get("status"));
        Object prizeId = ctx.changes().insert(QbDigitalPrizes.DIGITAL_PRIZE, values);
        ctx.put(EXTERNAL_ID, prizeId);
        if (code != null) {
            Map<String, Object> issued = new LinkedHashMap<>();
            issued.put("status", DigitalPrizeStatus.CODE_ISSUED);
            issued.put("issuedAttemptId", String.valueOf(plan.attempt().id()));
            issued.put("issuedAt", ctx.opTime());
            ctx.changes().update(QbDigitalPrizes.DIGITAL_CODE, code.id(), code.version(), issued);
        }
    }

    private static int days(ParamValues params, String key) {
        return QbParams.days(params, key);
    }

    private AttemptFinishing() {}
}
