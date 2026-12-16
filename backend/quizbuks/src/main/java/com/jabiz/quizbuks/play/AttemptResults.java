package com.jabiz.quizbuks.play;

import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.process.ProcessDefinitionBuilder;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.content.QbContent;
import com.jabiz.quizbuks.identity.QbAccounts;
import com.jabiz.quizbuks.publishing.RewardMethod;
import com.jabiz.quizbuks.reward.QbDigitalPrizes;
import com.jabiz.quizbuks.reward.QbRewards;
import com.jabiz.quizbuks.content.QuizSnapshot;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.process.steps.LoadEntity;
import com.jabiz.runtime.process.steps.QueryEntities;
import com.jabiz.runtime.process.steps.RunTemplate;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static com.jabiz.quizbuks.play.PlaySteps.INPUT;
import static com.jabiz.quizbuks.play.PlaySteps.OUTPUT;
import static com.jabiz.quizbuks.play.PlaySteps.first;

/**
 * The result of one of the caller's attempts, read later (docs/quizbuks/plans/Q20-result-review.md, closing gap A-3
 * of QP-pages): the questions as that attempt showed them (the same view as {@code QB_ATTEMPT_START}: options by
 * their position, never which are correct) together with the stored result, which names, by the same positions, the
 * options chosen and the correct ones. Only a finished attempt has them: the correct answers still appear only once
 * the attempt is finished (design section 9), and an attempt in progress gets its state alone. The option order stays
 * on the server, as everywhere else.
 */
public final class AttemptResults {

    public static final String RESULT = "QB_ATTEMPT_RESULT";

    public record ResultInput(@NotBlank @Size(max = 36) String attemptId) {}

    /**
     * @param deadline   when the attempt must be (or had to be) submitted, by the server's clock
     * @param serverTime the server's clock now (an attempt in progress is still answerable before its deadline)
     * @param name       the publication's name, as its card has it
     * @param passScore  the publication's pass mark; null for a survey
     * @param questions  once finished: the questions in the attempt's order, each option by its position
     * @param result     once finished: per question, the positions chosen and the correct ones (none for a survey)
     * @param rightCount   Q126: once finished, how many questions were right (null for a survey and for an attempt
     *                     finished before Q126)
     * @param retakeable   Q126: a fail that may be tried again ({@link Retakes}): {@code questions} and {@code result}
     *                     are then empty (neither the correct answers nor the explanations), only the count is told
     * @param retakeOpen   Q126: {@code retakeable} and the publication takes a new attempt now (live and within its time):
     *                     the page offers 再挑战 only then (once it has ended, only the video stays)
     */
    public record ResultOutput(String attemptId, UUID publicationId, String name, String status, String kind,
        Instant deadline, Instant serverTime, Integer score, Integer fullScore, Integer passScore, Boolean passed, BigDecimal reward,
        String rewardStatus, List<AttemptProcesses.QuestionView> questions,
        List<AttemptFinishing.QuestionOutput> result, String rewardMethod, CashView cash, RedeemView redeem,
        DigitalView digital, Instant startedAt, Instant submittedAt, LightingView lighting, Integer rightCount,
        boolean retakeable, boolean retakeOpen) {}

    /**
     * Q121c: the node the publication is bound to, as the pass lit it (③; the requester, 2026-12-03: only that node, the
     * lighting that follows comes later with the ⑱ boards). {@code NONE}: not passed, not bound, a Sponsor's challenge,
     * the node already lit before (by another attempt or otherwise), or a pass that does not light it;
     * {@code PENDING}: passed and the node will be lit, the event not handled yet (the page reads again);
     * {@code DONE}: this attempt lit it. Names are by language ({@code {"zh": …}}), as stored; {@code original} is the
     * language the map's owner writes them in (the three languages, package 3: the page shows a name in the interface
     * language, else in this one, through qb/text.ts; a process does not know the reader's language).
     */
    public record LightingView(String state, String treeId, String nodeId, String nodeName, String achievementId,
        String achievementName, int chainCount, int chainDepth, List<ChainNode> chain, String original) {

        public static final String NONE = "NONE";
        public static final String PENDING = "PENDING";
        public static final String DONE = "DONE";

        static final LightingView NOTHING = new LightingView(NONE, null, null, null, null, null, null);

        public LightingView {
            chain = chain == null ? List.of() : List.copyOf(chain);
        }

        /** As before Q123e: no chain read yet. */
        public LightingView(String state, String treeId, String nodeId, String nodeName, String achievementId,
            String achievementName, String original) {
            this(state, treeId, nodeId, nodeName, achievementId, achievementName, 0, 0, List.of(), original);
        }
    }

    /**
     * Q123e (③ "点亮了 N 个技能点 · 往深处走了 N 层"): a node of the lighting the pass started: {@code depth} 0 for the
     * bound node, 1 for those lit because of it, 2 for those lit because of them, and so on, in any graph and through
     * achievements (the template {@value #CHAIN_TEMPLATE}). The view's {@code chainCount} counts them all, the bound
     * node with them; {@code chainDepth} is the levels, the bound node's the first.
     */
    public record ChainNode(String treeId, String nodeId, int depth, String nodeName) {}

    /**
     * Q33: the digital prize: delivered (the content is read by {@code QB_DIGITAL_PRIZE_OPEN}, never here), or owed
     * by the sponsor until {@code sendBy}; the hint is the last characters of a pool code. Q33b: {@code sponsorNote}
     * is what the sponsor wrote the winner when sending it by hand (board S15–17b, taker canvas v250's 发起方附注).
     */
    public record DigitalView(String digitalPrizeId, String status, String delivery, BigDecimal amount,
        String description, String hint, Instant deliveredAt, Instant sendBy, Instant confirmBy, Instant openedAt,
        Instant confirmedAt, String sponsorCompany, String prizeName, String sponsorNote) {

        /** As before Q33b: no sponsor's note. */
        public DigitalView(String digitalPrizeId, String status, String delivery, BigDecimal amount,
            String description, String hint, Instant deliveredAt, Instant sendBy, Instant confirmBy, Instant openedAt,
            Instant confirmedAt, String sponsorCompany, String prizeName) {
            this(digitalPrizeId, status, delivery, amount, description, hint, deliveredAt, sendBy, confirmBy, openedAt,
                confirmedAt, sponsorCompany, prizeName, null);
        }

        /** As before Q123e: no prize name. */
        public DigitalView(String digitalPrizeId, String status, String delivery, BigDecimal amount,
            String description, String hint, Instant deliveredAt, Instant sendBy, Instant confirmBy, Instant openedAt,
            Instant confirmedAt, String sponsorCompany) {
            this(digitalPrizeId, status, delivery, amount, description, hint, deliveredAt, sendBy, confirmBy, openedAt,
                confirmedAt, sponsorCompany, null, null);
        }
    }

    /**
     * Q22: where the cash reward stands, for the result page's confirm and dispute; Q33b: what the sponsor wrote the
     * winner when marking it paid (board S15–17b, taker canvas v250's 发起方附注).
     */
    public record CashView(String cashRewardId, String status, String code, BigDecimal amount, Instant markedPaidAt,
        Instant confirmBy, String sponsorCompany, String sponsorNote) {}

    /**
     * Q22: the prize to collect and until when; Q22b: a claim from the sponsor's printed code waiting for the sponsor
     * until {@code confirmBy}, and when it was collected.
     */
    public record RedeemView(String redemptionId, String status, String code, BigDecimal amount, String description,
        Instant expiresAt, String sponsorCompany, Instant confirmBy, Instant redeemedAt, String prizeName) {

        /** As before Q123e: no prize name. */
        public RedeemView(String redemptionId, String status, String code, BigDecimal amount, String description,
            Instant expiresAt, String sponsorCompany, Instant confirmBy, Instant redeemedAt) {
            this(redemptionId, status, code, amount, description, expiresAt, sponsorCompany, confirmBy, redeemedAt,
                null);
        }
    }

    static final String ATTEMPT_KEY = "play.attemptId";
    static final String ATTEMPT = "play.attempt";
    static final String CARD = "play.card";
    static final String CASH = "play.cash";
    static final String REDEEM = "play.redeem";
    static final String DIGITAL = "play.digital";
    static final String SPONSOR = "play.sponsor";
    static final String LIT = "play.lit";
    static final String CHAIN = "play.chain";
    /** Q123e: the template of the lighting that followed the pass (run by this process only). */
    public static final String CHAIN_TEMPLATE = "qb.system.attempt-chain";
    /** Q121c: the template of what the pass lit (run by this process only). */
    public static final String LIT_TEMPLATE = "qb.system.attempt-lit";

    public static ProcessDefinition<ResultInput, ResultOutput, ProcessContext> result() {
        return ProcessDefinition.define(RESULT, 1, ResultInput.class, ResultOutput.class, ProcessContext.class,
            pb -> pb
                .description("Reads the result of one of the caller's attempts: once finished, the questions as "
                    + "shown with the options chosen and the correct ones.")
                .permissions(QbPermissions.ME)
                .contextFactory((start, input) -> {
                    ProcessContext ctx = new ProcessContext(start);
                    ctx.put(INPUT, input);
                    ctx.put(ATTEMPT_KEY, input.attemptId());
                    return ctx;
                })
                .outputMapper(ctx -> ctx.get(OUTPUT, ResultOutput.class))
                // Through the caller's own dataset: another taker's attempt is not found (404).
                .step("Load the attempt", LoadEntity.by(QbPlay.TAKER_ATTEMPTS, ATTEMPT_KEY, ATTEMPT))
                .steps(AttemptResults::readSteps));
    }

    /**
     * The steps after the attempt is loaded under {@link #ATTEMPT}: the version, the card and the reward's records,
     * then the result (F-S4a: a Sponsor's challenge reads it the same way, the Sponsor's challenges, Q125c took their processes away).
     */
    static void readSteps(ProcessDefinitionBuilder<ResultInput, ResultOutput, ProcessContext> pb) {
        pb
                // The frozen version the attempt was answered from, and the card (its name and pass mark): one
                // statement, as the two depend on the attempt alone (platform decision D46).
                .step("Load the version and the card", QueryEntities.<ProcessContext>all(
                    QueryEntities.query(QbContent.defaultDataset(QbContent.VERSION), ctx -> EntityQuery.builder()
                        .where(new QueryPredicate.In("versionId", PlaySteps.ids(ctx.get(ATTEMPT, EntityInstance.class)
                            .get("versionId")))).limit(1).build(), PlaySteps.VERSION),
                    PlaySteps.card(ctx -> ctx.get(ATTEMPT, EntityInstance.class).get("publicationId"), CARD),
                    // Q22: the reward's record when the sponsor settles it themselves, and the sponsor's company.
                    // (Only for the attempts settled that way: the others read nothing here.)
                    QueryEntities.query(QbRewards.takerDataset(QbRewards.CASH_REWARD),
                        ctx -> byAttempt(ctx, RewardStatus.CASH), CASH),
                    QueryEntities.query(QbRewards.takerDataset(QbRewards.REDEMPTION),
                        ctx -> byAttempt(ctx, RewardStatus.REDEEM), REDEEM),
                    QueryEntities.query(QbDigitalPrizes.takerDataset(QbDigitalPrizes.DIGITAL_PRIZE),
                        ctx -> byAttempt(ctx, RewardStatus.DIGITAL), DIGITAL),
                    QueryEntities.query(QbAccounts.defaultDataset(QbAccounts.SPONSOR), ctx -> EntityQuery.builder()
                        .where(new QueryPredicate.In("userId", external(ctx)
                            ? List.of(String.valueOf((Object) ctx.get(ATTEMPT, EntityInstance.class).get("publisherId")))
                            : List.of())).limit(1).build(), SPONSOR)))
                // Q121c: what the pass lit, only for a Taker's pass of a publication bound to a node.
                .step("Read what the pass lit", RunTemplate.<ProcessContext>when(AttemptResults::boundPass,
                    LIT_TEMPLATE, ctx -> {
                        EntityInstance card = first(ctx, CARD);
                        return Map.of("treeId", String.valueOf((Object) card.get("treeId")),
                            "nodeId", String.valueOf((Object) card.get("treeNodeId")));
                    }, LIT))
                // Q123e: the lighting that followed, read only once this attempt lit the node.
                .step("Read the lighting that followed", RunTemplate.<ProcessContext>when(AttemptResults::litByThis,
                    CHAIN_TEMPLATE, ctx -> Map.of("attemptId", String.valueOf((Object) ctx.get(ATTEMPT_KEY))), CHAIN))
                .compute("Read the result", (metadata, ctx) -> read(ctx));
    }

    static void read(ProcessContext ctx) {
        EntityInstance attempt = ctx.get(ATTEMPT, EntityInstance.class);
        QuizSnapshot snapshot = PlaySteps.forAttempt(PlaySteps.snapshot(ctx), attempt);
        EntityInstance card = first(ctx, CARD);
        boolean finished = AttemptStatus.finished(attempt.get("status"));
        // Q126: a fail that may be retaken shows neither the questions nor the result (its stored result is empty).
        boolean provisional = Retakes.provisionalFail(attempt);
        boolean shown = finished && !provisional;
        Integer passScore = snapshot.survey() || card == null ? null : PlaySteps.integer(card.get("passScore"));
        List<AttemptProcesses.QuestionView> questions = shown
            ? AttemptProcesses.questions(snapshot, Answers.fromJson(attempt.get("optionOrder"))) : List.of();
        // Q81 (D-Q81-5): the result's rows follow the attempt's questions, so a row's position is its number to the
        // taker (the row keeps the version's number for the statistics).
        List<Scoring.QuestionResult> rows = shown && attempt.get("result") != null
            ? Scoring.fromJson(attempt.get("result")) : List.of();
        List<AttemptFinishing.QuestionOutput> result = new java.util.ArrayList<>();
        for (int i = 0; i < rows.size(); i++) {
            Scoring.QuestionResult question = rows.get(i);
            // Q119b: the explanation only here, once finished (never in the questions the attempt is answered with).
            String explanation = i < snapshot.questions().size() ? snapshot.questions().get(i).explanation() : null;
            result.add(new AttemptFinishing.QuestionOutput(i + 1, question.selected(), question.correct(),
                question.points(), question.earned(), explanation));
        }
        Object passed = attempt.get("passed");
        ctx.put(OUTPUT, new ResultOutput(String.valueOf(attempt.id()), PlaySteps.uuid(attempt.get("publicationId")),
            // The name in the interface language (2026-12, one rule), not the one the attempt was answered in.
            card == null ? null : com.jabiz.quizbuks.publishing.PublicationLanguages.shownText(card,
                ctx.request().locale(), com.jabiz.quizbuks.publishing.PublicationLanguages.NAME), attempt.get("status"), snapshot.kind(), PlaySteps.instant(attempt.get("deadline")), ctx.opTime(),
            number(attempt.get("score")), number(attempt.get("fullScore")), passScore,
            passed == null ? null : Boolean.TRUE.equals(passed) || "true".equals(String.valueOf(passed)),
            attempt.get("reward") == null ? null : PlaySteps.money(attempt.get("reward")),
            attempt.get("rewardStatus"), questions, result,
            card == null || card.get("rewardMethod") == null ? RewardMethod.PLATFORM : card.get("rewardMethod"),
            cash(first(ctx, CASH), company(ctx)), redeem(first(ctx, REDEEM), company(ctx), prizeName(card, ctx.request().locale()),
                reader(ctx)),
            digital(first(ctx, DIGITAL), company(ctx), prizeName(card, ctx.request().locale()), reader(ctx)),
            PlaySteps.instant(attempt.get("startedAt")),
            PlaySteps.instant(attempt.get("submittedAt")), lighting(ctx),
            finished ? number(attempt.get("rightCount")) : null, provisional,
            provisional && Retakes.open(card, ctx.opTime())));
    }

    /** A finished, passed attempt of a Taker on a card bound to a node (a Sponsor's challenge lights the Sponsor's). */
    private static boolean boundPass(ProcessContext ctx) {
        EntityInstance attempt = ctx.get(ATTEMPT, EntityInstance.class);
        EntityInstance card = first(ctx, CARD);
        Object passed = attempt.get("passed");
        return card != null && card.get("treeId") != null && card.get("treeNodeId") != null
            && attempt.get("onBehalfOf") == null && AttemptStatus.finished(attempt.get("status"))
            && (Boolean.TRUE.equals(passed) || "true".equals(String.valueOf(passed)));
    }

    @SuppressWarnings("unchecked")
    static LightingView lighting(ProcessContext ctx) {
        if (!ctx.contains(LIT)) {
            return LightingView.NOTHING;
        }
        List<Map<String, Object>> rows = (List<Map<String, Object>>) ctx.get(LIT);
        if (rows.isEmpty()) {
            return LightingView.NOTHING;
        }
        Map<String, Object> row = rows.get(0);
        EntityInstance card = first(ctx, CARD);
        String treeId = String.valueOf((Object) card.get("treeId"));
        String nodeId = String.valueOf((Object) card.get("treeNodeId"));
        String nodeName = text(row.get("nodeName"));
        if (row.get("litAt") != null) {
            // Lit: by this attempt (shown), or before it (the line is not shown, the requester 2026-12-03).
            boolean byThis = String.valueOf((Object) ctx.get(ATTEMPT_KEY)).equals(text(row.get("litAttemptId")));
            if (!byThis) {
                return LightingView.NOTHING;
            }
            List<ChainNode> chain = chain(ctx);
            return new LightingView(LightingView.DONE, treeId, nodeId, nodeName, text(row.get("achievementId")),
                text(row.get("achievementName")), chain.size(),
                chain.isEmpty() ? 0 : chain.stream().mapToInt(ChainNode::depth).max().orElse(0) + 1, chain,
                text(row.get("original")));
        }
        String refs = text(row.get("litRefs"));
        java.util.Set<String> litRefs = refs == null || refs.isEmpty() ? java.util.Set.of()
            : java.util.Set.of(refs.split(","));
        String heldText = text(row.get("heldAchievements"));
        java.util.Set<String> held = heldText == null || heldText.isEmpty() ? java.util.Set.of()
            : java.util.Set.of(heldText.split(","));
        boolean lights = com.jabiz.quizbuks.tree.TreeLights.passLights(Boolean.TRUE.equals(row.get("active"))
            || "true".equals(String.valueOf(row.get("active"))), text(row.get("condition")), litRefs, held);
        return lights ? new LightingView(LightingView.PENDING, treeId, nodeId, nodeName, null, null,
            text(row.get("original")))
            : LightingView.NOTHING;
    }

    /** A pass of {@link #boundPass} whose node this attempt lit (the lit record's basis names it). */
    @SuppressWarnings("unchecked")
    private static boolean litByThis(ProcessContext ctx) {
        if (!ctx.contains(LIT)) {
            return false;
        }
        List<Map<String, Object>> rows = (List<Map<String, Object>>) ctx.get(LIT);
        return !rows.isEmpty() && rows.get(0).get("litAt") != null
            && String.valueOf((Object) ctx.get(ATTEMPT_KEY)).equals(text(rows.get(0).get("litAttemptId")));
    }

    /** The nodes of the lighting the pass started, the bound node first, by level then graph and node. */
    @SuppressWarnings("unchecked")
    static List<ChainNode> chain(ProcessContext ctx) {
        if (!ctx.contains(CHAIN)) {
            return List.of();
        }
        return ((List<Map<String, Object>>) ctx.get(CHAIN)).stream()
            .map(row -> new ChainNode(text(row.get("treeId")), text(row.get("nodeId")),
                PlaySteps.integer(row.get("depth")), text(row.get("nodeName"))))
            .sorted(java.util.Comparator.comparingInt(ChainNode::depth).thenComparing(ChainNode::treeId)
                .thenComparing(ChainNode::nodeId))
            .toList();
    }

    /**
     * Q123e: the card's prize name in the language shown to the reader (none before Q123e: the page takes the
     * description's).
     */
    static String prizeName(EntityInstance card, java.util.Locale reader) {
        return card == null ? null : com.jabiz.quizbuks.publishing.PublicationLanguages.shownText(card,
            reader, com.jabiz.quizbuks.publishing.PublicationLanguages.PRIZE_NAME);
    }

    private static String text(Object value) {
        return value == null ? null : String.valueOf(value);
    }

    private static EntityQuery byAttempt(ProcessContext ctx, String rewardStatus) {
        boolean wanted = rewardStatus.equals(ctx.get(ATTEMPT, EntityInstance.class).get("rewardStatus"));
        return EntityQuery.builder().where(new QueryPredicate.In("attemptId",
            wanted ? List.of(String.valueOf((Object) ctx.get(ATTEMPT_KEY))) : List.of())).limit(1).build();
    }

    private static boolean external(ProcessContext ctx) {
        return RewardStatus.external(String.valueOf((Object) ctx.get(ATTEMPT, EntityInstance.class)
            .get("rewardStatus")));
    }

    /** The company in the reader's interface language (2026-12-16: every text a Taker sees, one rule). */
    private static String company(ProcessContext ctx) {
        return company(first(ctx, SPONSOR), reader(ctx));
    }

    /** The reader's interface language: the request's (its {@code Accept-Language}). */
    public static String reader(ProcessContext ctx) {
        java.util.Locale locale = ctx.request() == null ? null : ctx.request().locale();
        return locale == null || locale.getLanguage().isEmpty() ? null : locale.getLanguage();
    }

    /** A Sponsor's company as a reader of {@code reader} sees it ({@code CompanyNames.shown}). */
    public static String company(EntityInstance sponsor, String reader) {
        return sponsor == null ? null : com.jabiz.quizbuks.identity.CompanyNames.shown(sponsor.get("company"),
            sponsor.get("companyTranslations"), sponsor.get("companyUntranslated"), reader);
    }

    /**
     * A prize's description (a redemption's or a digital prize's, frozen with the card's translations, {language:
     * text}) in the reader's language, else as the Sponsor wrote it.
     */
    public static String description(EntityInstance prize, String reader) {
        return com.jabiz.quizbuks.content.QbTexts.in(prize.get("descriptionTranslations"), null, reader,
            prize.get("description"));
    }

    public static CashView cash(EntityInstance cash, String company) {
        return cash == null ? null : new CashView(String.valueOf(cash.id()), cash.get("status"), cash.get("code"),
            PlaySteps.money(cash.get("amount")), PlaySteps.instant(cash.get("markedPaidAt")),
            PlaySteps.instant(cash.get("confirmBy")), company, cash.get("markedPaidNote"));
    }

    /**
     * Q123e: with the prize's name (none for a referral's prize, described by the referral); the description in the
     * reader's language.
     */
    public static RedeemView redeem(EntityInstance redemption, String company, String prizeName, String reader) {
        return redemption == null ? null : new RedeemView(String.valueOf(redemption.id()),
            redemption.get("status"), redemption.get("code"), PlaySteps.money(redemption.get("amount")),
            description(redemption, reader), PlaySteps.instant(redemption.get("expiresAt")), company,
            PlaySteps.instant(redemption.get("confirmBy")), PlaySteps.instant(redemption.get("redeemedAt")),
            prizeName);
    }

    /** Q123e: with the prize's name (none for a referral's prize); the description in the reader's language. */
    public static DigitalView digital(EntityInstance prize, String company, String prizeName, String reader) {
        return prize == null ? null : new DigitalView(String.valueOf(prize.id()), prize.get("status"),
            prize.get("delivery"), PlaySteps.money(prize.get("amount")), description(prize, reader), prize.get("hint"),
            PlaySteps.instant(prize.get("deliveredAt")), PlaySteps.instant(prize.get("sendBy")),
            PlaySteps.instant(prize.get("confirmBy")), PlaySteps.instant(prize.get("openedAt")),
            PlaySteps.instant(prize.get("confirmedAt")), company, prizeName, prize.get("sendNote"));
    }

    private static Integer number(Object value) {
        return value == null ? null : PlaySteps.integer(value);
    }

    private AttemptResults() {}
}
