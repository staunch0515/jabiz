package com.jabiz.quizbuks.publishing;

import com.jabiz.entity.Violation;
import com.jabiz.i18n.MessageCatalog;
import com.jabiz.i18n.PlatformErrorCodes;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinitionBuilder;
import com.jabiz.process.ProcessStart;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.content.ForeignVideos;
import com.jabiz.quizbuks.content.QbContent;
import com.jabiz.quizbuks.content.QuizSnapshot;
import com.jabiz.quizbuks.country.Regions;
import com.jabiz.quizbuks.content.QuizSnapshots;
import com.jabiz.quizbuks.content.VideoEmbeds;
import com.jabiz.quizbuks.identity.QbAccounts;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.EntityNotFoundException;
import com.jabiz.runtime.approval.ApprovalCase;
import com.jabiz.runtime.process.steps.HoldLock;
import com.jabiz.param.ParamValues;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.runtime.process.steps.LoadEntity;
import com.jabiz.runtime.process.steps.LoadParams;
import com.jabiz.runtime.process.steps.QueryEntities;
import com.jabiz.quizbuks.operator.QbOperators;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Optional;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Function;

/**
 * What the publication processes share (docs/quizbuks/plans/Q4-publishing.md, 流程 and D-Q4-5): the publication's
 * lock {@code qb.pub:<publicationId>}, taken before the publication is read; the publication read through the
 * sponsor's dataset (another sponsor's is 404 without saying whether it exists); its tiers, its version (read from
 * the default dataset: versions have no sponsor dataset) and the version's quiz (through the sponsor's dataset: not
 * the caller's, or removed, means it cannot be used); the revision check; and moving the publication to a state.
 */
final class PublicationEditing {

    static final String INPUT = "input";
    static final String PUB_ID = "publicationId";
    static final String PUBLICATION = "publication";
    static final String FOUND = "found";
    static final String TIERS = "tiers";
    static final String VERSIONS = "versions";
    static final String QUIZZES = "quizzes";
    static final String CASE = "case";
    static final String SCHEDULE = "schedule";
    static final String APPROVAL = "approval";
    static final String OUTPUT = "output";
    static final String SPONSOR_ROWS = "sponsorRows";
    static final String BAN_ROWS = "banRows";
    static final String CARD = "card";
    static final String SPONSOR_PROFILE = "sponsorProfile";
    static final String SPONSOR_OPERATOR = "sponsorOperator";

    /**
     * The family of the publication's lock {@code qb.pub:<publicationId>}: also the admission family of the processes
     * that queue for it before their transaction (platform decision D45), so that the queue's key and the lock's name
     * are the same text.
     */
    static final String LOCK_FAMILY = "qb.pub";

    static String lockName(Object publicationId) {
        return publicationId == null ? null : LOCK_FAMILY + ":" + publicationId;
    }

    /**
     * The family of the publication's start lock {@code qb.pub-start:<publicationId>} (Q10a4,
     * docs/quizbuks/plans/Q10-lock-split.md): held by a start around the starts' counters, and after the publication's
     * lock by the processes that change the state of a publication that went on. A family of its own, not
     * {@code qb.pub:start:…}: the platform takes a lock whose name begins with {@code <family>:} for one of that
     * family, so a start queuing as {@code qb.pub} would queue behind the completions again.
     */
    static final String START_LOCK_FAMILY = "qb.pub-start";

    static String startLockName(Object publicationId) {
        return publicationId == null ? null : START_LOCK_FAMILY + ":" + publicationId;
    }

    /**
     * Takes the publication's start lock, after its lock and before the reads (platform decision D46 rule 5): for a
     * process that changes the state of a publication that went on, so that no start gets in after the change commits
     * and every start before it is counted. Lock order (design section 4.3): {@code qb.pub:<p>} →
     * {@code qb.pub-start:<p>} → the platform's approval case lock {@code jabiz.approval:*} → {@code qb.wallet:*}.
     * After it a process takes only a later publication's pair or, withdrawing a review that ran out
     * ({@code QB_PUBLICATION_ADVANCE}, only then), the approval lock; never the wallet's.
     */
    static <I, O> void lockStarts(ProcessDefinitionBuilder<I, O, ProcessContext> pb) {
        pb.step("Lock the publication's starts", HoldLock.<ProcessContext>exclusive(
            ctx -> startLockName(ctx.get(PUB_ID))));
    }

    static ProcessContext start(ProcessStart start, Object input, UUID publicationId) {
        ProcessContext ctx = new ProcessContext(start);
        ctx.put(INPUT, input);
        ctx.put(PUB_ID, publicationId);
        return ctx;
    }

    /** Takes the publication's lock and loads it through the sponsor's dataset: 404 unless it is the caller's. */
    static <I, O> void lockAndLoad(ProcessDefinitionBuilder<I, O, ProcessContext> pb) {
        lockAndLoad(pb, false);
    }

    /**
     * As {@link #lockAndLoad(ProcessDefinitionBuilder)}, for a process that changes the state of a publication that
     * went on (pause, resume): the start lock too, after the publication's ({@link #lockStarts}).
     */
    static <I, O> void lockStatesAndLoad(ProcessDefinitionBuilder<I, O, ProcessContext> pb) {
        lockAndLoad(pb, true);
    }

    /**
     * As {@link #lockStatesAndLoad}, for an administrator's process (Q10b, M2): the publication is read through the
     * default dataset, whoever's it is (404 when there is none).
     */
    static <I, O> void lockStatesAndLoadAny(ProcessDefinitionBuilder<I, O, ProcessContext> pb) {
        lockAndLoad(pb, true, QbPublications.defaultDataset(QbPublications.PUBLICATION));
    }

    /**
     * As {@link #lockAndLoad(ProcessDefinitionBuilder)} for a system's process that changes no state (F-S13: the
     * purchased exposures): the publication's lock only, the publication read through the default dataset (404 when
     * there is none).
     */
    static <I, O> void lockAndLoadAny(ProcessDefinitionBuilder<I, O, ProcessContext> pb) {
        lockAndLoad(pb, false, QbPublications.defaultDataset(QbPublications.PUBLICATION));
    }

    /** The caller's publication read without the lock, for a process that only reads (F-M8: a top-up's quote). */
    static <I, O> void load(ProcessDefinitionBuilder<I, O, ProcessContext> pb) {
        pb.step("Load the publication", LoadEntity.by(QbPublications.sponsorDataset(QbPublications.PUBLICATION), PUB_ID,
            PUBLICATION));
        loadSchedule(pb);
    }

    private static <I, O> void lockAndLoad(ProcessDefinitionBuilder<I, O, ProcessContext> pb, boolean starts) {
        lockAndLoad(pb, starts, QbPublications.sponsorDataset(QbPublications.PUBLICATION));
    }

    private static <I, O> void lockAndLoad(ProcessDefinitionBuilder<I, O, ProcessContext> pb, boolean starts,
        String dataset) {
        pb.step("Lock the publication", HoldLock.<ProcessContext>exclusive(ctx -> lockName(ctx.get(PUB_ID))));
        if (starts) {
            lockStarts(pb);
        }
        pb.step("Load the publication", LoadEntity.by(dataset, PUB_ID, PUBLICATION));
        loadSchedule(pb);
    }

    /**
     * Loads the schedule row and the card of the publication named by {@link #PUB_ID}, if it has them: {@link #write}
     * keeps both with the state.
     */
    static <I, O> void loadSchedule(ProcessDefinitionBuilder<I, O, ProcessContext> pb) {
        pb.step("Load the schedule", QueryEntities.<ProcessContext>of(
            QbPublications.defaultDataset(QbPublications.SCHEDULE), ctx -> EntityQuery.builder()
                .where(new QueryPredicate.In("publicationId", ids(ctx.get(PUB_ID)))).limit(1).build(), SCHEDULE))
            .step("Load the card", QueryEntities.<ProcessContext>of(
                QbPublications.defaultDataset(QbPublications.CARD), ctx -> EntityQuery.builder()
                    .where(new QueryPredicate.In("publicationId", ids(ctx.get(PUB_ID)))).limit(1).build(), CARD));
    }

    /**
     * Loads the profile of the publication's sponsor (none when they have none), whose country the card keeps
     * ({@link #goingOn}). By the immutable user, so the query reads only that user's versions.
     */
    static <I, O> void loadSponsorProfile(ProcessDefinitionBuilder<I, O, ProcessContext> pb,
        Function<ProcessContext, EntityInstance> publication) {
        // Q48b: with the sponsor's operator, in the same statement, whose card keeps it.
        pb.step("Load the sponsor's profile and operator", QueryEntities.<ProcessContext>all(
            QueryEntities.query(QbAccounts.defaultDataset(QbAccounts.PROFILE), ctx -> {
                EntityInstance found = publication.apply(ctx);
                return EntityQuery.builder().where(new QueryPredicate.In("userId",
                    ids(found == null ? null : found.get("publisherId")))).limit(1).build();
            }, SPONSOR_PROFILE),
            QueryEntities.query(QbOperators.defaultDataset(QbOperators.ASSIGNMENT), ctx -> {
                EntityInstance found = publication.apply(ctx);
                return EntityQuery.builder().where(new QueryPredicate.In("userId",
                    ids(found == null || !PublisherKind.SPONSOR.equals(found.get("publisherKind")) ? null
                        : found.get("publisherId")))).limit(1).build();
            }, SPONSOR_OPERATOR)));
    }

    /**
     * Loads the caller's onboarding and ban (D-Q2-6), for {@link #sponsorProblems}. Read only, without the account's
     * lock: an approval is never taken back, and a ban that comes meanwhile is caught by the next action.
     */
    static <I, O> void loadSponsor(ProcessDefinitionBuilder<I, O, ProcessContext> pb) {
        pb.step("Load the sponsor's onboarding", QueryEntities.<ProcessContext>of(
                QbAccounts.defaultDataset(QbAccounts.SPONSOR), ctx -> EntityQuery.builder()
                    .where(new QueryPredicate.Eq("userId", ctx.request().actorId())).limit(1).build(), SPONSOR_ROWS))
            // A ban refers to a platform user (a UUID); any other caller id has none.
            .step("Load the sponsor's ban", QueryEntities.<ProcessContext>of(
                QbAccounts.defaultDataset(QbAccounts.BAN), ctx -> EntityQuery.builder()
                    .where(new QueryPredicate.In("userId", userIds(ctx.request().actorId()))).limit(1).build(),
                BAN_ROWS));
    }

    /**
     * Loads the caller's operator (Q59c-2), as {@link #loadSponsorProfile} does with the profile: their publication's
     * review belongs to it, as its operator's members are the ones who see and decide it (platform decision D64).
     * Every sponsor has one (F-S1).
     */
    static <I, O> void loadSponsorOperator(ProcessDefinitionBuilder<I, O, ProcessContext> pb) {
        pb.step("Load the sponsor's operator", QueryEntities.<ProcessContext>of(
            QbOperators.defaultDataset(QbOperators.ASSIGNMENT), ctx -> EntityQuery.builder()
                .where(new QueryPredicate.Eq("userId", ctx.request().actorId())).limit(1).build(), SPONSOR_OPERATOR));
    }

    /**
     * The case in its sponsor's operator's scope (F-S1: every sponsor has one; a sponsor without is an inconsistency
     * the daily check reports, and the review is refused rather than left to whoever has no scope).
     */
    static ApprovalCase withOperator(ApprovalCase approvalCase, ProcessContext ctx) {
        List<EntityInstance> rows = ctx.contains(SPONSOR_OPERATOR) ? list(ctx, SPONSOR_OPERATOR) : List.of();
        if (rows.isEmpty()) {
            throw new IllegalStateException("Sponsor " + ctx.request().actorId() + " has no operator");
        }
        return approvalCase.scope(QbOperators.SCOPE, String.valueOf((Object) rows.getFirst().get("operatorId")));
    }

    /** The caller's reward methods setting (Q22), for {@link #allowedMethods}. */
    static final String SPONSOR_METHODS = "sponsorMethods";
    /** The reward parameters (Q28): the default methods and the highest reward per attempt, at the operation time. */
    static final String REWARD_PARAMS = "rewardParams";
    /** F-S11: the parameter of the sites mainland China plays ({@link #loadVideoSites}). */
    static final String VIDEO_SITES = "videoSites";

    /**
     * Loads the setting of the methods the caller may publish with (Q22, {@code QbSponsorRewardMethods}; none means
     * the parameter's default, Q28), the methods and cash limit their operator opened (Q125, {@code QbSponsorFeature})
     * and the reward parameters. By the immutable user, read only: a setting changed meanwhile is caught by the next
     * action, as the ban is.
     */
    static <I, O> void loadSponsorMethods(ProcessDefinitionBuilder<I, O, ProcessContext> pb, boolean firstLaunch) {
        pb.step("Load the sponsor's reward methods", QueryEntities.<ProcessContext>all(
                QueryEntities.query(QbPublications.defaultDataset(QbPublications.SPONSOR_METHODS),
                    ctx -> EntityQuery.builder().where(new QueryPredicate.Eq("userId", ctx.request().actorId()))
                        .limit(1).build(), SPONSOR_METHODS),
                // Q125: what the operator opened (one row per item at most).
                QueryEntities.query(com.jabiz.quizbuks.reward.QbSponsorFeatures.DEFAULT_DATASET,
                    ctx -> com.jabiz.quizbuks.reward.SponsorFeatureGrants.granted(ctx.request().actorId()),
                    GRANTED)))
            // Optional: before setup the parameters are missing and their declared values apply (a draft is saved).
            // Q88b: the entry fee's switch in the same read (D-Q88-14: it only decides whether a fee can be set).
            .step("Load the reward parameters", LoadParams.<ProcessContext>optional(ProcessContext::opTime, REWARD_PARAMS,
                QbParams.REWARD_DEFAULT_METHODS, QbParams.REWARD_MAX_PER_ATTEMPT, QbParams.ENTRY_FEE_ENABLED,
                QbParams.REWARD_KUDOS_ENABLED,
                // Q124: the gate quiz of becoming a Sponsor pays nothing, unbound (gatePublication).
                QbParams.BECOME_SPONSOR_PUBLICATION))
            // F-F10a: whether this system is default-deny for the Kudos reward (production, staging), for allowedMethods.
            .compute("Note the system's first launch mode", (metadata, ctx) -> ctx.put(FIRST_LAUNCH, firstLaunch));
    }

    /** Q125: the caller's items their operator opened, from {@link #loadSponsorMethods}. */
    static final String GRANTED = "sponsorFeaturesGranted";

    /** F-F10a: whether the system proposes the first launch's values, put by {@link #loadSponsorMethods}. */
    static final String FIRST_LAUNCH = "firstLaunch";

    private static boolean firstLaunch(ProcessContext ctx) {
        return ctx.contains(FIRST_LAUNCH) && Boolean.TRUE.equals(ctx.get(FIRST_LAUNCH, Boolean.class));
    }

    /** Q88b (D-Q88-14): whether a fee may be set now, from {@link #loadSponsorMethods}; unpublished reads as off. */
    static boolean entryFeeEnabled(ProcessContext ctx) {
        ParamValues params = rewardParams(ctx);
        return params != null
            && Boolean.TRUE.equals(params.find(QbParams.ENTRY_FEE_ENABLED, Boolean.class).orElse(null));
    }

    private static ParamValues rewardParams(ProcessContext ctx) {
        return ctx.contains(REWARD_PARAMS) ? ctx.get(REWARD_PARAMS, ParamValues.class) : null;
    }

    /**
     * The methods the caller may publish with, from {@link #loadSponsorMethods}: the default's, their own setting's
     * and those their operator opened (Q125, the requester 2026-12-13: an application replaces the lit gates; F-S4b:
     * no longer a setting replacing the default).
     */
    static List<String> allowedMethods(ProcessContext ctx) {
        EntityInstance setting = first(ctx, SPONSOR_METHODS);
        List<String> available = RewardMethod.available(RewardMethod.defaultMethods(rewardParams(ctx), firstLaunch(ctx)),
            setting == null ? List.of() : RewardMethod.parse(setting.get("methods")),
            com.jabiz.quizbuks.reward.SponsorFeatureGrants.features(ctx.contains(GRANTED) ? list(ctx, GRANTED)
                : List.of()));
        return RewardMethod.withKudosSwitch(available, rewardParams(ctx), firstLaunch(ctx));
    }

    /**
     * The highest reward one attempt may win with {@code method} (Q28), from {@link #loadSponsorMethods}; null for no
     * cap. Q125: for cash, the lower of the parameter and the limit the operator set when they opened cash (none set:
     * the parameter alone).
     */
    static BigDecimal maxRewardPerAttempt(ProcessContext ctx, Object method) {
        BigDecimal cap = QbParams.kudos(rewardParams(ctx), QbParams.REWARD_MAX_PER_ATTEMPT);
        BigDecimal global = cap.signum() > 0 ? cap : null;
        if (!RewardMethod.SPONSOR_CASH.equals(method == null ? null : method.toString())) {
            return global;
        }
        BigDecimal limit = com.jabiz.quizbuks.reward.SponsorFeatureGrants.cashLimit(ctx.contains(GRANTED)
            ? list(ctx, GRANTED) : List.of());
        return limit == null ? global : global == null ? limit : global.min(limit);
    }

    /**
     * Why the publication's method may not be used by the caller (422 {@code QB_REWARD_METHOD_NOT_ALLOWED}, or {@code QB_REWARD_KUDOS_DISABLED} for the platform's
     * Kudos while the switch keeps it closed); none
     * when it may. Checked when a draft is saved and again when it is submitted: an administrator may have taken the
     * method away meanwhile.
     */
    static List<Violation> methodProblems(ProcessContext ctx, Object method) {
        List<String> allowed = allowedMethods(ctx);
        if (method == null || allowed.contains(method.toString())) {
            return List.of();
        }
        // F-F10a: the Kudos reward is not open (the switch): say so rather than "not allowed to you".
        if (RewardMethod.PLATFORM.equals(method.toString()) && RewardMethod.kudosOff(rewardParams(ctx), firstLaunch(ctx))) {
            return List.of(new Violation("rewardMethod", PublishingCodes.REWARD_KUDOS_DISABLED, "The reward method "
                + "PLATFORM (Kudos paid by the platform) is not open; allowed: " + String.join(", ", allowed),
                Map.of("rewardMethod", method.toString(), "allowed", String.join(",", allowed))));
        }
        return List.of(new Violation("rewardMethod", PublishingCodes.REWARD_METHOD_NOT_ALLOWED, "This sponsor "
            + "may not publish with the reward method " + method + "; allowed: " + String.join(", ", allowed),
            Map.of("rewardMethod", method.toString(), "allowed", String.join(",", allowed))));
    }

    /** The publication named by {@link #PUB_ID} as read before the locks, for its (immutable) sponsor (Q10b). */
    static final String BEFORE = "before";

    /**
     * Takes the account lock of the sponsor of the publication named by {@link #PUB_ID}, before the publication's
     * lock (Q10b, reviews L1 and its verification): a ban reads the sponsor's publications under that lock and pauses
     * the running ones, so a process that may put a publication on (the approval result, an administrator's resume)
     * and a ban take turns: the one sees the ban, or the ban sees the publication on. The sponsor never changes, so it
     * is read before the locks (through the default dataset; none for an unknown publication: no lock).
     */
    static <I, O> void lockSponsorAccount(ProcessDefinitionBuilder<I, O, ProcessContext> pb) {
        pb.step("Find the sponsor", QueryEntities.<ProcessContext>of(
                QbPublications.defaultDataset(QbPublications.PUBLICATION), ctx -> EntityQuery.builder()
                    .where(new QueryPredicate.In("publicationId", ids(ctx.get(PUB_ID)))).limit(1).build(), BEFORE))
            .step("Lock the sponsor's account", HoldLock.<ProcessContext>exclusive(ctx -> {
                EntityInstance before = first(ctx, BEFORE);
                return before == null ? null : com.jabiz.quizbuks.identity.QbAccounts.lockName(
                    before.get("publisherId"));
            }));
    }

    /** The sponsor's publications, for the publications of a quiz an administrator took down (Q10b, M-d). */
    static final String SPONSOR_PUBLICATIONS = "sponsorPublications";

    /**
     * Loads the publications of the publication's sponsor (by the immutable sponsor, through the default dataset) into
     * {@link #SPONSOR_PUBLICATIONS}, for {@link #takenDownOfQuiz}.
     */
    static <I, O> void loadSponsorPublications(ProcessDefinitionBuilder<I, O, ProcessContext> pb,
        Function<ProcessContext, EntityInstance> publication) {
        pb.step("Load the sponsor's publications", QueryEntities.<ProcessContext>of(
            QbPublications.defaultDataset(QbPublications.PUBLICATION), ctx -> {
                EntityInstance found = publication.apply(ctx);
                Object publisher = found == null ? null : found.get("publisherId");
                return EntityQuery.builder().where(new QueryPredicate.And(List.of(
                        new QueryPredicate.Eq("publisherKind", found == null ? "" : found.get("publisherKind")),
                        new QueryPredicate.Eq("publisherId", publisher == null ? "" : String.valueOf(publisher)))))
                    .limit(Integer.MAX_VALUE).build();
            }, SPONSOR_PUBLICATIONS));
    }

    /** P25: the publisher's publications ({@link #SPONSOR_PUBLICATIONS}) as their series' issues. */
    static List<PublicationSeries.Issue> issues(ProcessContext ctx) {
        return list(ctx, SPONSOR_PUBLICATIONS).stream()
            .map(row -> new PublicationSeries.Issue(row.id(), row.get("status"), row.get("series"),
                PublicationSeries.issue(row.get("issueNo"))))
            .toList();
    }

    /**
     * The other publications of the publication's quiz that an administrator took down
     * ({@link PublicationAdmin#takenDown}), from {@link #SPONSOR_PUBLICATIONS}: a quiz's publications are its owner's,
     * the publication's sponsor.
     */
    static List<EntityInstance> takenDownOfQuiz(ProcessContext ctx, EntityInstance publication) {
        Object quizId = publication.get("quizId");
        return list(ctx, SPONSOR_PUBLICATIONS).stream()
            .filter(other -> !String.valueOf(other.id()).equals(String.valueOf(publication.id())))
            .filter(other -> quizId != null
                && String.valueOf(quizId).equals(String.valueOf((Object) other.get("quizId"))))
            .filter(PublicationAdmin::takenDown)
            .toList();
    }

    /**
     * Loads the ban of the publication's sponsor (none when they have none) into {@link #BAN_ROWS}: an approval that
     * comes after a ban does not put the publication on (Q10b, review M2).
     */
    static <I, O> void loadSponsorBan(ProcessDefinitionBuilder<I, O, ProcessContext> pb,
        Function<ProcessContext, EntityInstance> publication) {
        pb.step("Load the sponsor's ban", QueryEntities.<ProcessContext>of(
            QbAccounts.defaultDataset(QbAccounts.BAN), ctx -> {
                EntityInstance found = publication.apply(ctx);
                return EntityQuery.builder().where(new QueryPredicate.In("userId",
                    userIds(found == null ? null : found.get("publisherId")))).limit(1).build();
            }, BAN_ROWS));
    }

    /** Whether the sponsor read by {@link #loadSponsorBan} is banned. */
    static boolean sponsorBanned(ProcessContext ctx) {
        EntityInstance ban = first(ctx, BAN_ROWS);
        return ban != null && com.jabiz.quizbuks.identity.BanRules.banned(ban.attributes());
    }

    private static List<Object> userIds(String actorId) {
        if (actorId == null) {
            return new ArrayList<>();
        }
        List<Object> ids = new ArrayList<>();
        try {
            UUID id = UUID.fromString(actorId);
            if (id.toString().equalsIgnoreCase(actorId)) {
                ids.add(id);
            }
        } catch (IllegalArgumentException e) {
            // Not a platform user.
        }
        return ids;
    }

    /** Why the caller may not publish as a sponsor ({@link SponsorChecks}); none when they may. */
    static List<Violation> sponsorProblems(ProcessContext ctx) {
        EntityInstance sponsor = first(ctx, SPONSOR_ROWS);
        EntityInstance ban = first(ctx, BAN_ROWS);
        return SponsorChecks.check(sponsor == null ? null : sponsor.attributes(), ban == null ? null
            : ban.attributes());
    }

    /** Loads the tiers of the publication named by {@link #PUB_ID} (none without one). */
    static <I, O> void loadTiers(ProcessDefinitionBuilder<I, O, ProcessContext> pb) {
        pb.step("Load the tiers", QueryEntities.<ProcessContext>of(QbPublications.defaultDataset(QbPublications.TIER),
            ctx -> EntityQuery.builder().where(new QueryPredicate.In("publicationId", ids(ctx.get(PUB_ID))))
                .limit(Integer.MAX_VALUE).build(), TIERS));
    }

    /**
     * F-S11: the sites mainland China plays ({@code qb.video.mainland-accessible-sites}), for the card a publication
     * gets when it goes on or switches its version ({@link #foreignVideo}). Optional: the setup's value until its
     * proposal is published.
     */
    static <I, O> void loadVideoSites(ProcessDefinitionBuilder<I, O, ProcessContext> pb) {
        pb.step("Load the sites mainland China plays", LoadParams.<ProcessContext>optional(ProcessContext::opTime,
            VIDEO_SITES, QbParams.VIDEO_MAINLAND_SITES));
    }

    /**
     * F-S11: whether a version has a video mainland China cannot play ({@link ForeignVideos}), by the sites
     * {@link #loadVideoSites} read (the setup's value where the process read none: a channel's publication, whose
     * storefront starts are not the App's).
     */
    static boolean foreignVideo(ProcessContext ctx, QuizSnapshot snapshot) {
        return foreignVideo(ctx, snapshot, null);
    }

    /** F-S12: and the publication's shared video, whose link counts as any of its version's. */
    static boolean foreignVideo(ProcessContext ctx, QuizSnapshot snapshot, PublicationSharedVideos.Frozen shared) {
        ParamValues params = ctx.contains(VIDEO_SITES) ? ctx.get(VIDEO_SITES, ParamValues.class) : null;
        String sites = params == null ? null : params.find(QbParams.VIDEO_MAINLAND_SITES, String.class).orElse(null);
        List<String> links = new java.util.ArrayList<>(snapshot == null ? List.of() : ForeignVideos.videoLinks(snapshot));
        if (shared != null) {
            links.add(shared.url());
        }
        return ForeignVideos.foreign(links, ForeignVideos.sites(sites));
    }

    /** Loads the version {@code versionId} names (none when it names none) and, for a sponsor, its quiz. */
    static <I, O> void loadVersion(ProcessDefinitionBuilder<I, O, ProcessContext> pb,
        Function<ProcessContext, Object> versionId, boolean withQuiz) {
        pb.step("Load the version", QueryEntities.<ProcessContext>of(QbContent.defaultDataset(QbContent.VERSION),
            ctx -> EntityQuery.builder().where(new QueryPredicate.In("versionId", ids(versionId.apply(ctx))))
                .limit(1).build(), VERSIONS));
        if (withQuiz) {
            pb.step("Load the version's quiz", QueryEntities.<ProcessContext>of(
                QbContent.sponsorDataset(QbContent.QUIZ), ctx -> {
                    EntityInstance version = first(ctx, VERSIONS);
                    return EntityQuery.builder().where(new QueryPredicate.In("quizId",
                        ids(version == null ? null : version.get("quizId")))).limit(1).build();
                }, QUIZZES));
        }
    }

    static List<Object> ids(Object id) {
        List<Object> ids = new ArrayList<>();
        if (id != null) {
            ids.add(id);
        }
        return ids;
    }

    /**
     * The version loaded for the caller: 404 when there is none, or it is another sponsor's (without saying which);
     * 422 {@code QB_PUBLICATION_QUIZ_REMOVED} when its quiz was removed (its files may be gone). Null after a refusal.
     */
    static EntityInstance requireVersion(ProcessContext ctx, Object versionId) {
        EntityInstance version = first(ctx, VERSIONS);
        if (version == null || !ctx.request().actorId().equals(version.get("ownerId"))) {
            throw new EntityNotFoundException(QbContent.VERSION + " " + versionId + " not found");
        }
        if (first(ctx, QUIZZES) == null) {
            ctx.reject(new Violation("versionId", PublishingCodes.QUIZ_REMOVED, "The quiz of this version was "
                + "removed", Map.of("versionId", String.valueOf(versionId))));
            return null;
        }
        return version;
    }

    /**
     * Whether the caller saw the publication as it is: a given {@code baseRevision} other than the current one is
     * 422 {@code QB_PUBLICATION_CHANGED}; none means the last writer wins.
     */
    static boolean current(ProcessContext ctx, EntityInstance publication, Long baseRevision) {
        long revision = number(publication.get("revision"));
        if (baseRevision != null && baseRevision != revision) {
            ctx.reject(new Violation("baseRevision", PublishingCodes.CHANGED, "The publication was changed "
                + "meanwhile: revision " + revision + ", not " + baseRevision,
                Map.of("revision", revision, "baseRevision", baseRevision)));
            return false;
        }
        return true;
    }

    /** Only a draft may be edited or deleted (D-Q4-2): 422 {@code QB_PUBLICATION_NOT_DRAFT} otherwise. */
    static boolean draft(ProcessContext ctx, EntityInstance publication) {
        if (!PublicationStatus.DRAFT.equals(publication.get("status"))) {
            ctx.reject(new Violation("publicationId", PublishingCodes.NOT_DRAFT, "The publication is "
                + publication.get("status") + ", no longer a draft",
                Map.of("status", String.valueOf((Object) publication.get("status")))));
            return false;
        }
        return true;
    }

    /**
     * Whether the publication is in one of {@code from}; otherwise the move to {@code to} is refused as the platform
     * refuses an undeclared one (422 {@code ILLEGAL_TRANSITION}). The platform does not see a move to the state the
     * publication is already in, nor a move the lifecycle allows but this action does not make.
     */
    static boolean in(ProcessContext ctx, EntityInstance publication, String to, String... from) {
        String status = publication.get("status");
        if (!List.of(from).contains(status)) {
            ctx.reject(illegal(status, to));
            return false;
        }
        return true;
    }

    private static Violation illegal(String from, String to) {
        return new Violation("status", PlatformErrorCodes.ILLEGAL_TRANSITION, "Illegal transition from [" + from
            + "] to [" + to + "] on " + QbPublications.PUBLICATION, Map.of("from", String.valueOf(from), "to", to));
    }

    /**
     * Writes the publication's next version: {@code values} with the next revision and the time. Puts the output.
     * A change of state must be one the lifecycle declares (checked here too, so a move to the same state is refused).
     */
    static void write(ProcessContext ctx, EntityInstance publication, Map<String, Object> values) {
        Object status = values.get("status");
        if (status != null && !QbPublications.PUBLICATION_ENTITY.allowsTransition(publication.get("status"),
            status.toString())) {
            ctx.reject(illegal(publication.get("status"), status.toString()));
            return;
        }
        long revision = number(publication.get("revision")) + 1;
        Map<String, Object> next = new LinkedHashMap<>(values);
        if (PublicationStatus.DRAFT.equals(status)) {
            // Back to its draft, the publication has no review any more: its next submission makes a new one. Nor
            // anything set aside (F-M5, given back after this) nor a frozen operator (F-M11): frozen again then.
            next.put("approvalRequestId", null);
            next.put("billingOperatorId", null);
            next.put("prepaymentTotal", null);
            next.put("distributionUnit", null);
            next.put("distributionAtFloor", null);
            // F-M8: nor the exposures bought nor their price (the draft keeps what the sponsor asked for).
            PublicationExposure.clear(next);
        }
        if (status != null) {
            PublicationPrepayments.note(ctx, publication, values, status.toString());
        }
        next.put("revision", BigDecimal.valueOf(revision));
        next.put("editedAt", ctx.opTime());
        ctx.changes().update(QbPublications.PUBLICATION, publication.id(), publication.version(), next);
        PublicationNotices.note(ctx, publication, values);
        if (status != null) {
            // Q127: a video publication's times are written as it goes on, so the schedule reads what is written now.
            schedule(ctx, publication, status.toString(),
                instant(next.containsKey("startAt") ? next.get("startAt") : publication.get("startAt")),
                instant(next.containsKey("endAt") ? next.get("endAt") : publication.get("endAt")));
            card(ctx, status.toString());
        }
        ApprovalOutputs approval = ApprovalOutputs.of(ctx);
        ctx.put(OUTPUT, new PublicationOutput(uuid(publication.id()),
            status == null ? publication.get("status") : status.toString(), revision, approval.status(),
            next.containsKey("approvalRequestId") ? (String) next.get("approvalRequestId")
                : publication.get("approvalRequestId")));
    }

    /**
     * Keeps the publication's schedule row with its state (under the publication's lock, read by
     * {@link #loadSchedule}): none for a draft; for any other state the version and the time the tick must next look
     * at it (none once it ended).
     */
    static void schedule(ProcessContext ctx, EntityInstance publication, String status) {
        schedule(ctx, publication, status, instant(publication.get("startAt")), instant(publication.get("endAt")));
    }

    /** As {@link #schedule(ProcessContext, EntityInstance, String)}, with the times the same write gives it. */
    static void schedule(ProcessContext ctx, EntityInstance publication, String status, Instant startAt,
        Instant endAt) {
        EntityInstance row = first(ctx, SCHEDULE);
        if (PublicationStatus.DRAFT.equals(status)) {
            if (row != null) {
                ctx.changes().delete(QbPublications.SCHEDULE, row.id(), row.version());
            }
            return;
        }
        Instant due = PublicationRules.nextDue(status, startAt, endAt);
        if (row == null) {
            Map<String, Object> values = new LinkedHashMap<>();
            values.put("publicationId", publication.id());
            values.put("quizId", publication.get("quizId"));
            values.put("versionId", publication.get("versionId"));
            values.put("nextDueAt", due);
            ctx.changes().insert(QbPublications.SCHEDULE, values);
        } else if (!same(row.get("nextDueAt"), due)) {
            Map<String, Object> values = new LinkedHashMap<>();
            values.put("nextDueAt", due);
            ctx.changes().update(QbPublications.SCHEDULE, row.id(), row.version(), values);
        }
    }

    /** Keeps the card's state with the publication's (under its lock, read by {@link #loadSchedule}). */
    static void card(ProcessContext ctx, String status) {
        EntityInstance row = first(ctx, CARD);
        if (row != null && !status.equals(row.get("status"))) {
            Map<String, Object> values = new LinkedHashMap<>();
            values.put("status", status);
            if (PublicationStatus.ENDED.equals(status)) {
                values.put("endedAt", ctx.opTime());
            }
            ctx.changes().update(QbPublications.CARD, row.id(), row.version(), values);
        }
    }

    /** The output when nothing was written. */
    static void unchanged(ProcessContext ctx, EntityInstance publication) {
        ApprovalOutputs approval = ApprovalOutputs.of(ctx);
        ctx.put(OUTPUT, new PublicationOutput(uuid(publication.id()), publication.get("status"),
            number(publication.get("revision")), approval.status(), publication.get("approvalRequestId")));
    }

    /** The approval outcome of the process, if it asked. */
    private record ApprovalOutputs(String status) {
        static ApprovalOutputs of(ProcessContext ctx) {
            Object outcome = ctx.get(APPROVAL);
            return new ApprovalOutputs(outcome instanceof com.jabiz.runtime.approval.ApprovalOutcome o
                ? o.status().name() : null);
        }
    }

    /**
     * The values of a publication that goes on (D-Q4-4) at the operation time: scheduled or live by its times, the
     * time of the approval, and the reasons of an earlier refusal cleared. Inserts both sides of its counters, all
     * zero (Q10a4: in the same transaction, so a publication on always has both), and its card (Q5, D-Q5-6) from the
     * publication, its version ({@link #VERSIONS}), tiers ({@link #TIERS}) and sponsor's profile
     * ({@link #SPONSOR_PROFILE}).
     */
    static Map<String, Object> goingOn(ProcessContext ctx, EntityInstance publication, String requestId) {
        Map<String, Object> values = new LinkedHashMap<>();
        boolean video = PublicationForm.video(publication);
        // Q127: a video publication starts as it goes on and ends at the end it gave, else after the longest run.
        Instant startAt = video ? ctx.opTime() : instant(publication.get("startAt"));
        Instant endAt = video ? VideoReadiness.endOf(instant(publication.get("endAt")), ctx.opTime())
            : instant(publication.get("endAt"));
        String status = PublicationRules.resumeTo(startAt, endAt, ctx.opTime());
        if (video) {
            values.put("startAt", startAt);
            values.put("endAt", endAt);
        }
        values.put("status", status);
        values.put("approvedAt", ctx.opTime());
        values.put("approvalRequestId", requestId);
        values.put("rejectReason", null);
        values.put("rejectCode", null);
        ctx.changes().insert(QbPublications.COUNTER, zeros(publication, "completions", "passes", "winners",
            "released", "spent"));
        ctx.changes().insert(QbPublications.START_COUNTER, zeros(publication, "starts", "reservedTotal"));
        ctx.changes().insert(QbPublications.CARD, video
            ? VideoPublications.card(ctx, publication, status, startAt, endAt) : cardOf(ctx, publication, status));
        return values;
    }

    /** A counters row of the publication with {@code counts} at 0. */
    private static Map<String, Object> zeros(EntityInstance publication, String... counts) {
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("publicationId", publication.id());
        for (String count : counts) {
            values.put(count, BigDecimal.ZERO);
        }
        return values;
    }

    /** The card of a publication going on in {@code status}. */
    private static Map<String, Object> cardOf(ProcessContext ctx, EntityInstance publication, String status) {
        EntityInstance version = first(ctx, VERSIONS);
        if (version == null) {
            // Submission requires a version, and it is written once: it is always there.
            throw new IllegalStateException(QbPublications.PUBLICATION + " " + publication.id() + " has no version");
        }
        QuizSnapshot snapshot = snapshot(version);
        EntityInstance profile = first(ctx, SPONSOR_PROFILE);
        Map<String, Object> card = new LinkedHashMap<>();
        card.put("publicationId", publication.id());
        card.put("publisherKind", publication.get("publisherKind"));
        card.put("publisherId", publication.get("publisherId"));
        card.put("status", status);
        for (String field : List.of("regions", "startAt", "endAt", "name", "versionId", "maxReward", "fullScore",
            "passScore", "timeLimitSec", "budgetCap", "maxWinners", "redeemDescription", "prizeName", "digitalDelivery",
            "digitalDescription", "digitalSendDays", "sealedDigitalContent", "referral", "pickCount",
            // F-S7: and how many of each difficulty.
            "pickByDifficulty",
            // QB5: or of each group.
            "pickByGroup",
            // Q89b-1: the purchase the prizes come from and who hands them over.
            "benefitPurchaseId", "fulfillerId",
            // Q88b: the entry fee the start charges.
            "entryFee",
            // F-S2b1: the node it is bound to.
            "treeId", "treeNodeId",
            // F-S13: the exposures bought for another's shared video (none: unlimited).
            "exposurePurchased",
            // P25: its series and issue.
            "series", "issueNo")) {
            card.put(field, publication.get(field));
        }
        // F-S4a: a challenge for the operator's Sponsors (none before F-S4 was).
        card.put("forSponsors", Boolean.TRUE.equals(publication.get("forSponsors")));
        if (card.get("regions") == null) {
            // Q25: an invited publication chose none; its card says GLOBAL, which no feed reads (the audience keeps
            // it out) and no start checks (the invitation does instead).
            card.put("regions", Regions.GLOBAL);
        }
        // IP-REGION: none (a row from before) is no.
        card.put("regionsByAddress", Boolean.TRUE.equals(publication.get("regionsByAddress")));
        card.put("rewardMethod", methodOf(publication.attributes()));
        card.put("audience", Audience.of(publication.get("audience")));
        card.put("placement", Placement.of(publication.get("placement")));
        card.put("quizTitle", version.get("title"));
        // Q113b-1: the lead of the version's introduction (its other languages' are in the card's texts).
        card.put("introLead", IntroLeads.of(snapshot.intro()));
        // F-S8: the quiz, for blocking it (and its later publications).
        card.put("quizId", String.valueOf((Object) version.get("quizId")));
        card.put("questionCount", version.get("questionCount"));
        card.put("cover", cardCover(publication, snapshot));
        // Q98b: and each language's where it is another.
        card.putAll(PublicationCovers.card(publication::get, snapshot, (String) card.get("cover")));
        card.put("tiers", CardTiers.toJson(ordered(list(ctx, TIERS)).stream().map(row -> new CardTiers.Tier(
            String.valueOf(row.id()), integer(row.get("fromScore")), integer(row.get("toScore")),
            money(row.get("reward")))).toList()));
        card.put("sponsorCountry", profile == null ? null : profile.get("countryCode"));
        card.put("kind", snapshot.kind());
        // Q73b: the languages offered (the version's base when none), the main one first, and the texts in them.
        List<String> offered = PublicationLanguages.offered(publication.get("languages"), version.get("language"));
        card.put("language", offered.getFirst());
        card.put("languages", String.join(",", offered));
        // F-S12: the shared video it picked, frozen with it (the card's video unless one must be watched) and its
        // provider.
        PublicationSharedVideos.Frozen shared = PublicationSharedVideos.frozen(ctx, publication);
        CardVideo video = cardVideo(snapshot.materials(), shared);
        video.writeTo(card);
        String base = String.valueOf((Object) version.get("language"));
        card.put("translations", PublicationLanguages.cardJson(publication.get("translations"), snapshot, offered,
            base, languageVideos(snapshot, offered, base, shared, video)));
        PublicationSharedVideos.writeTo(card, shared);
        // F-S11: whether mainland China may answer it (its version's videos, every language, and the shared one),
        // frozen with it.
        card.put("foreignVideo", foreignVideo(ctx, snapshot, shared));
        // F-S9: its version's topics with its own changes, frozen with it.
        PublicationTopics.writeTo(card, publication, version);
        card.put("wentOnAt", ctx.opTime());

        EntityInstance operator = first(ctx, SPONSOR_OPERATOR);
        card.put("operatorId", operator == null ? null : operator.get("operatorId"));
        return card;
    }

    /**
     * The cover on the publication's card (Q64): the publication's own when it has one (reviewed and frozen with its
     * policy), else its version's; none when neither has one.
     */
    static String cardCover(EntityInstance publication, QuizSnapshot snapshot) {
        Object own = publication.get("cover");
        if (own != null) {
            return own.toString();
        }
        return snapshot == null || snapshot.cover() == null ? null : snapshot.cover().toString();
    }

    /**
     * The video on the publication's card (Q19, Q63): the one watching which is enough to answer, else the first
     * material's video the App plays (any site of {@link VideoEmbeds}; Q99; F-S15: a video file before a page of another
     * site), so that the taker learns from it before answering; else none.
     */
    static CardVideo cardVideo(List<QuizSnapshot.Material> materials) {
        return cardVideo(materials, null);
    }

    /** The video of the version's own that leads the card whatever shared video the publication picked; none. */
    private static Optional<CardVideo> ownLead(List<QuizSnapshot.Material> materials) {
        return materials.stream().filter(QuizSnapshot.Material::watchToAnswer).findFirst()
            .flatMap(material -> VideoEmbeds.trackablePlayer(material.url())
                .map(player -> new CardVideo(player, true, material.durationSec(), vertical(material))));
    }

    /**
     * Whether a video of the version's own leads the publication's card ({@link #cardVideo}): the shared video it
     * picked is then not shown, so it is an ordinary quiz that buys no exposures (the requester, 2026-12-28). False
     * when the version read is none or another's than the publication's.
     */
    static boolean ownVideoLeads(ProcessContext ctx, EntityInstance publication) {
        EntityInstance version = ctx.contains(VERSIONS) ? first(ctx, VERSIONS) : null;
        if (version == null || publication == null
            || !String.valueOf(version.id()).equals(String.valueOf((Object) publication.get("versionId")))) {
            return false;
        }
        QuizSnapshot snapshot = snapshot(version);
        return snapshot != null && ownLead(snapshot.materials()).isPresent();
    }

    /**
     * F-S12: with the publication's shared video, which takes the card's video unless a material's video must be
     * watched before answering (Q75, kept as before: the shared one is then only counted as foreign). Its player is any
     * {@link VideoEmbeds#player} gives (F-S15: a site's, a video file's or another page's; it was reviewed and the
     * sponsor picked it, so it comes before the materials' whatever its kind). Vertical as the provider shared it (or a
     * YouTube Shorts link, F-S10); never one to watch.
     */
    static CardVideo cardVideo(List<QuizSnapshot.Material> materials, PublicationSharedVideos.Frozen shared) {
        Optional<CardVideo> watched = ownLead(materials);
        if (watched.isEmpty() && shared != null) {
            Optional<String> player = VideoEmbeds.player(shared.url());
            if (player.isPresent()) {
                return new CardVideo(player.get(), false, shared.durationSec(),
                    com.jabiz.quizbuks.sharedvideo.SharedVideoRules.vertical(shared.vertical(), shared.url()));
            }
        }
        // F-S15: a page framed from another site comes last: it may refuse to be framed, which the App cannot tell.
        return watched.or(() -> firstVideo(materials, false)).or(() -> firstVideo(materials, true))
            .orElse(CardVideo.NONE);
    }

    /**
     * The card's video in each offered language other than the base where it is another (2026-12-16): the same rule
     * as the base's ({@link #cardVideo(List, PublicationSharedVideos.Frozen)}) over the materials as that language
     * shows them, which is what the start page leads with there (qb.app.publication's materials,
     * qb/view/Materials.tsx leadVideo): a material of the language's own in place of the base's of the same number,
     * keeping the base's video to watch and its length when the translation gives none. A shared video is the same in
     * every language, so a card leading with it has none.
     */
    static Map<String, CardVideo> languageVideos(QuizSnapshot snapshot, List<String> offered, String base,
        PublicationSharedVideos.Frozen shared, CardVideo main) {
        Map<String, CardVideo> videos = new java.util.LinkedHashMap<>();
        if (snapshot == null) {
            return videos;
        }
        for (String language : offered) {
            QuizSnapshot.Language translation = language.equals(base) ? null : snapshot.translations().get(language);
            if (translation == null || translation.materials().isEmpty()) {
                continue;
            }
            CardVideo video = cardVideo(materialsIn(snapshot.materials(), translation.materials()), shared);
            if (video.player() != null && !video.player().equals(main.player())) {
                videos.put(language, video);
            }
        }
        return videos;
    }

    /** The base's materials with a language's own in place of those of the same number (as qb.app.publication). */
    static List<QuizSnapshot.Material> materialsIn(List<QuizSnapshot.Material> base, List<QuizSnapshot.Material> own) {
        return base.stream().map(material -> own.stream().filter(o -> o.no() == material.no()).findFirst()
            .map(o -> new QuizSnapshot.Material(o.no(), o.kind(), o.title(), o.description(), o.body(), o.url(),
                o.pdf(), o.audio(), o.images(), material.watchToAnswer(), o.language(),
                o.durationSec() != null ? o.durationSec() : material.durationSec(),
                o.vertical() || material.vertical()))
            .orElse(material)).toList();
    }

    private static Optional<CardVideo> firstVideo(List<QuizSnapshot.Material> materials, boolean pages) {
        return materials.stream()
            .filter(material -> "VIDEO_LINK".equals(material.kind()) && material.url() != null)
            .flatMap(material -> VideoEmbeds.player(material.url()).stream()
                .filter(player -> VideoEmbeds.kind(player).filter(VideoEmbeds.Kind.PAGE::equals).isPresent() == pages)
                .map(player -> new CardVideo(player, false, material.durationSec(), vertical(material))))
            .findFirst();
    }

    /** F-S10: whether a material's video is vertical: a YouTube Shorts link, or marked so by the sponsor. */
    static boolean vertical(QuizSnapshot.Material material) {
        return material.vertical() || VideoEmbeds.shorts(material.url());
    }

    /**
     * The video on a publication's card (Q19, Q63, Q75): its player, whether it is the video to watch (the start then
     * requires its watching, D-Q75-4), how long it is (as the sponsor gave it on the material or the shared video;
     * P13: any video's, none when the version does not know it) and, F-S10,
     * whether it is vertical (the App's home then shows the publication in its shelf of shorts).
     */
    public record CardVideo(String player, boolean watchRequired, Integer durationSec, boolean vertical) {
        static final CardVideo NONE = new CardVideo(null, false, null, false);

        void writeTo(Map<String, Object> card) {
            card.put("video", player);
            card.put("watchRequired", watchRequired);
            card.put("videoDurationSec", durationSec == null ? null : BigDecimal.valueOf(durationSec));
            card.put("videoVertical", vertical);
        }
    }

    /** The publication's policy as the readiness check and the approval see it. */
    static PublicationReadiness.Draft draftOf(Map<String, Object> values) {
        return new PublicationReadiness.Draft(uuid(values.get("versionId")), (String) values.get("name"),
            (String) values.get("regions"), instant(values.get("startAt")), instant(values.get("endAt")),
            integer(values.get("timeLimitSec")), integer(values.get("passScore")), money(values.get("budgetCap")),
            integer(values.get("maxWinners")), methodOf(values), (String) values.get("redeemDescription"),
            Audience.of(values.get("audience")), DigitalDelivery.of(values.get("digitalDelivery")),
            (String) values.get("digitalDescription"), values.get("sealedDigitalContent") != null,
            ReferralPolicy.fromJson(values.get("referral")), integer(values.get("pickCount")),
            money(values.get("entryFee")),
            com.jabiz.quizbuks.content.QuestionDifficulty.parseQuotas(values.get("pickByDifficulty")),
            (String) values.get("prizeName"), Placement.of(values.get("placement")),
            com.jabiz.quizbuks.content.QuestionGroups.parseQuotas(values.get("pickByGroup")),
            Boolean.TRUE.equals(values.get("regionsByAddress")));
    }

    /**
     * Q81 (D-Q81-2): the full score the publication's values give, from the version's snapshot and the pick in
     * {@code values} ({@link PublicationReadiness#fullScore}); the version's own without a pick.
     */
    static Object fullScoreOf(Map<String, Object> values, EntityInstance version) {
        if (version == null) {
            return null;
        }
        Integer pickCount = integer(values.get("pickCount"));
        return pickCount == null ? version.get("fullScore")
            : BigDecimal.valueOf(PublicationReadiness.fullScore(snapshot(version), pickCount));
    }

    /**
     * Q73b: what submitting a publication's languages is refused for: a language its version lacks, and texts not
     * translated or out of date ({@link PublicationLanguages#problems}); none without a version.
     */
    static List<Violation> languageProblems(Map<String, Object> values, EntityInstance version) {
        if (version == null) {
            return List.of();
        }
        Object base = version.get("language");
        return PublicationLanguages.problems(PublicationLanguages.offered(values.get("languages"), base),
            PublicationLanguages.parse(values.get("translations")),
            PublicationLanguages.sources((String) values.get("name"), (String) values.get("redeemDescription"),
                (String) values.get("digitalDescription"), ReferralPolicy.fromJson(values.get("referral")),
                (String) values.get("prizeName"), (String) values.get("series")),
            String.valueOf(base), PublicationLanguages.ofVersion(version.get("languages"), base));
    }

    /**
     * Whether no reward method is asked of the publication: bound to a node, it pays nothing (every tier 0), so what
     * passing it gives is the node, not a reward. F-S4c said so of a Sponsors' map's challenge; the requester's decision
     * of 2026-12-13 (the official quizzes that open becoming a Taker and a Sponsor) says it of every map, so that such a
     * quiz is published while no paying method is open. Its stored method stays the default ({@link #methodOf}).
     */
    static boolean paysNothing(Object treeNodeId, List<TierCoverage.Tier> tiers) {
        return treeNodeId != null && !treeNodeId.toString().isBlank() && !tiers.isEmpty()
            && tiers.stream().allMatch(tier -> tier.reward().signum() == 0);
    }

    /**
     * Q124: whether the publication is the gate quiz of becoming a Sponsor (the controlled parameter
     * {@value QbParams#BECOME_SPONSOR_PUBLICATION} names it, from {@link #loadSponsorMethods}). It pays nothing and is
     * bound to no node: passing it opens the Sponsor entry, so its tiers may all be 0 and no reward method is asked of
     * it, as of a bound publication ({@link #paysNothing}). The first launch names it before submitting it.
     */
    static boolean gatePublication(ProcessContext ctx, Object publicationId) {
        ParamValues params = rewardParams(ctx);
        String named = params == null ? null
            : params.find(QbParams.BECOME_SPONSOR_PUBLICATION, String.class).orElse(null);
        return named != null && !named.isBlank() && publicationId != null
            && named.strip().equalsIgnoreCase(String.valueOf(publicationId));
    }

    /** Whether no reward is required of the publication's tiers: bound to a node, or the gate quiz (Q124). */
    static boolean rewardOptional(ProcessContext ctx, Object publicationId, Object treeNodeId) {
        return treeNodeId != null || gatePublication(ctx, publicationId);
    }

    /** {@link #paysNothing} for a bound publication or the gate quiz (Q124). */
    static boolean paysNothing(ProcessContext ctx, Object publicationId, Object treeNodeId,
                               List<TierCoverage.Tier> tiers) {
        return paysNothing(treeNodeId, tiers) || gatePublication(ctx, publicationId) && !tiers.isEmpty()
            && tiers.stream().allMatch(tier -> tier.reward().signum() == 0);
    }

    /** The reward method of a publication's values; {@link RewardMethod#PLATFORM} when none is written (Q22). */
    static String methodOf(Map<String, Object> values) {
        Object method = values.get("rewardMethod");
        return method == null ? RewardMethod.PLATFORM : method.toString();
    }

    static PublicationReadiness.Draft draftOf(EntityInstance publication) {
        return draftOf(publication.attributes());
    }

    /** The tiers in their order. */
    static List<EntityInstance> ordered(List<EntityInstance> tiers) {
        return tiers.stream().sorted(Comparator.<EntityInstance>comparingLong(row -> number(row.get("seq")))
            .thenComparing(row -> String.valueOf(row.id()))).toList();
    }

    static List<TierCoverage.Tier> tiersOf(List<EntityInstance> rows) {
        return ordered(rows).stream().map(row -> new TierCoverage.Tier(integer(row.get("fromScore")),
            integer(row.get("toScore")), money(row.get("reward")))).toList();
    }

    /** The snapshot of a version; null without one. */
    static QuizSnapshot snapshot(EntityInstance version) {
        return version == null ? null : QuizSnapshots.fromJson(version.get("content"));
    }

    /**
     * The approval case of a publication (D-Q4-4): its facts, with {@code autoApprove} as the parameter says; bound
     * to the version's content and the whole policy; known to people by its name.
     */
    static ApprovalCase approvalCase(EntityInstance publication, List<EntityInstance> tiers, EntityInstance version,
        boolean autoApprove) {
        return approvalCase(publication, tiers, version, autoApprove, false);
    }

    /**
     * @param takenDown whether an administrator took down another publication of its quiz (Q10b, review M-d): then
     *                  the fact {@code autoApprove} is false whatever the parameter says, and {@code takenDown} true
     */
    static ApprovalCase approvalCase(EntityInstance publication, List<EntityInstance> tiers, EntityInstance version,
        boolean autoApprove, boolean takenDown) {
        return approvalCase(publication, publication.get("versionId"), tiers, version, autoApprove, takenDown);
    }

    /**
     * The approval case of the publication running on {@code versionId} with its policy (Q51: a switch to another
     * version is reviewed as the publication with that version, the policy unchanged).
     */
    static ApprovalCase approvalCase(EntityInstance publication, Object versionId, List<EntityInstance> tiers,
        EntityInstance version, boolean autoApprove, boolean takenDown) {
        List<TierCoverage.Tier> ranges = tiersOf(tiers);
        Map<String, Object> facts = PublicationApprovals.facts(autoApprove && !takenDown,
            money(publication.get("maxReward")), money(publication.get("maxSpend")), publication.get("publisherKind"),
            publication.get("publisherId"), publication.get("regions"), takenDown, methodOf(publication.attributes()));
        Map<String, Object> attributes = new LinkedHashMap<>(publication.attributes());
        attributes.put("versionId", versionId);
        Map<String, Object> content = new LinkedHashMap<>(PublicationApprovals.content(draftOf(attributes),
            version == null ? null : version.get("contentHash"), ranges, publication.get("cover")));
        // Q73b: what the reviewer approves includes the languages offered and the texts in them (none for one that
        // offers its version's base only: its content, and so its approvals, are as before).
        if (publication.get("languages") != null) {
            content.put("languages", publication.get("languages"));
        }
        // Q98b: and its own covers per language, when it has any (so the approvals of the others stand).
        Map<String, String> covers = PublicationCovers.own(publication::get);
        if (!covers.isEmpty()) {
            content.put("covers", covers);
        }
        String texts = PublicationLanguages.cardJson(publication.get("translations"));
        if (texts != null) {
            content.put("translations", texts);
        }
        // Q89b-1 (D-Q89-8): the purchase the prizes come from, as the draft saw it (provider, benefit, quantity, what
        // was paid, the proofs): the reviewer approves it with the publication, and a change of it is reviewed again.
        if (publication.get("benefitSnapshot") != null) {
            content.put("benefit", publication.get("benefitSnapshot"));
        }
        // F-S2b1: the node it lights, when bound to one (so the approvals of the others stand).
        if (publication.get("treeNodeId") != null) {
            content.put("treeId", publication.get("treeId"));
            content.put("treeNodeId", publication.get("treeNodeId"));
        }
        // F-S12: the shared video it picked (reviewed once on its own: the reviewer approves its use here), named only
        // when there is one, so earlier hashes stand.
        if (publication.get("sharedVideoId") != null) {
            content.put("sharedVideoId", String.valueOf((Object) publication.get("sharedVideoId")));
        }
        // Q127: a video publication is reviewed for its video, its lead and the takers planned (its titles are its
        // name and translations above); named only on one, so the approvals of the others stand.
        if (PublicationForm.video(publication)) {
            content.put("form", PublicationForm.VIDEO);
            content.put("video", publication.get("video"));
            content.put("lead", publication.get("lead"));
            content.put("viewsPlanned", String.valueOf((Object) publication.get("viewsPlanned")));
        }
        return ApprovalCase.of(publication.id(), facts, content).reference(publication.get("name"));
    }

    /** Problems as the caller reads them: field, code, the message in their language, parameters. */
    static List<SaveOutput.Problem> problems(List<Violation> violations, MessageCatalog messages, ProcessContext ctx) {
        return violations.stream().map(v -> new SaveOutput.Problem(v.field(), v.ruleCode(),
            messages.message(v, ctx.request().locale()), v.params())).toList();
    }

    @SuppressWarnings("unchecked")
    static List<EntityInstance> list(ProcessContext ctx, String key) {
        List<EntityInstance> found = (List<EntityInstance>) ctx.get(key);
        return found == null ? List.of() : found;
    }

    static EntityInstance first(ProcessContext ctx, String key) {
        List<EntityInstance> found = list(ctx, key);
        return found.isEmpty() ? null : found.getFirst();
    }

    static EntityInstance publication(ProcessContext ctx) {
        return ctx.get(PUBLICATION, EntityInstance.class);
    }

    /** The values of {@code values} that differ from {@code row} (numbers by value, times by instant). */
    static Map<String, Object> differences(EntityInstance row, Map<String, Object> values) {
        Map<String, Object> changed = new LinkedHashMap<>();
        values.forEach((field, value) -> {
            if (!same(row.get(field), value)) {
                changed.put(field, value);
            }
        });
        return changed;
    }

    static boolean same(Object stored, Object value) {
        if (stored == null || value == null) {
            return stored == value;
        }
        if (stored instanceof BigDecimal a && value instanceof Number b) {
            return a.compareTo(new BigDecimal(b.toString())) == 0;
        }
        if (stored instanceof UUID || value instanceof UUID) {
            return stored.toString().equals(value.toString());
        }
        if (stored instanceof java.time.OffsetDateTime || stored instanceof Instant) {
            return Objects.equals(instant(stored), instant(value));
        }
        return Objects.equals(stored, value);
    }

    static UUID uuid(Object value) {
        return value == null ? null : value instanceof UUID id ? id : UUID.fromString(value.toString());
    }

    static long number(Object value) {
        return value == null ? 0 : new BigDecimal(value.toString()).longValueExact();
    }

    static Integer integer(Object value) {
        return value == null ? null : new BigDecimal(value.toString()).intValueExact();
    }

    static BigDecimal money(Object value) {
        return value == null ? null : new BigDecimal(value.toString());
    }

    static BigDecimal decimal(Integer value) {
        return value == null ? null : BigDecimal.valueOf(value);
    }

    static Instant instant(Object value) {
        return QbPublications.instant(value);
    }

    private PublicationEditing() {}
}
