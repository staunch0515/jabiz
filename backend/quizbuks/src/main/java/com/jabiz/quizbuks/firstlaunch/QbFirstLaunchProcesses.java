package com.jabiz.quizbuks.firstlaunch;

import com.jabiz.runtime.EntityInstance;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.page.QbSponsorPages;
import com.jabiz.quizbuks.publishing.PublicationStatus;
import com.jabiz.quizbuks.publishing.QbPublications;
import com.jabiz.quizbuks.tree.QbTrees;
import com.jabiz.runtime.approval.ApprovalEntities;
import com.jabiz.runtime.approval.ApprovalProcesses;
import com.jabiz.runtime.approval.ControlChanges;
import com.jabiz.runtime.firstlaunch.FirstLaunchCheck;
import com.jabiz.runtime.process.steps.CallProcess;
import com.jabiz.runtime.process.steps.HoldLock;
import com.jabiz.runtime.process.steps.QueryEntities;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * QuizBuks's own steps of the first launch (F-LAUNCH, docs/quizbuks/plans/impl/F-LAUNCH.md section 2.3), each run by
 * the platform's step process {@code FIRST_LAUNCH_STEP} as the system:
 * <ul>
 *   <li>{@value #PARAM}: a controlled parameter's initial value: the proposal {@code QB_SETUP} made is withdrawn, the
 *       configured (or {@link com.jabiz.quizbuks.setup.FirstLaunchSwitches first launch's}) value proposed and
 *       published by the platform's {@code CONTROL_CHANGE_FIRST_LAUNCH_PUBLISH} (decision D82);</li>
 *   <li>{@value #GATE}: a gate of the official platform map ({@code qb.tree.gate.scholar-node},
 *       {@code referrer-node}) named once its quizzes are live, (Q124) the gate quiz of becoming a Sponsor
 *       ({@code qb.become-sponsor.publication}) named before it is submitted, and the official Sponsor
 *       ({@code qb.achievement.official-owner}, before the map's achievements are saved): proposed and published as
 *       {@value #PARAM} is (these parameters {@code QB_SETUP} does not make, so there is no proposal to withdraw); a
 *       gate's node must be of a platform map Takers light that the run made, the gate quiz an operator's own Sponsor's
 *       publication, the official Sponsor a user id;</li>
 *   <li>{@value #LEGAL}: a legal text's draft {@code QB_SETUP} made, given the configured text: the AI notice (the
 *       requester, 2026-12-16: the AI is on after a reset) and the configured {@code legalTexts} (2026-12-23: a reset
 *       publishes everything); the next step publishes it with {@code QB_LEGAL_PUBLISH}, as an administrator
 *       would;</li>
 *   <li>{@value #FAQ}: one of the help centre's questions and answers the configuration's {@code help} files hold,
 *       saved as published (the requester, 2026-12-15: a reset publishes everything itself;
 *       {@link QbFirstLaunchHelp});</li>
 *   <li>{@value #APPROVE}: every pending approval request, approved by the platform's
 *       {@code APPROVAL_FIRST_LAUNCH_DECIDE} (which refuses a request the run did not make);</li>
 *   <li>{@value #READY}: whether the graphs, pages and publications made are in effect (the run waits on it);</li>
 *   <li>{@value #LEAD}: inside {@code QB_OPERATOR_SAVE}, a lead whose address is not verified yet is accepted only when
 *       the platform finds the account made by a first launch whose content phase goes on (plan section 5.1);</li>
 *   <li>{@value #SPONSOR}: another account the run made, made a sponsor of the operator its lead leads (Q119m): an
 *       approved onboarding and an assignment that is not fixed, as the operator's own sponsor is written;</li>
 *   <li>{@value #MEMBER}: in the waiting phase, once a configured member's own roles are applied, they join the
 *       operator their lead leads (plan section 5.2; the platform's account-ready hook, run as the system).</li>
 * </ul>
 * None is open to a request: the first three, {@value #GATE}, {@value #LEGAL}, {@value #FAQ} and {@value #SPONSOR} are
 * {@code internal()}, the other two
 * {@code subProcessOnly()}.
 */
public final class QbFirstLaunchProcesses {

    public static final String PARAM = "QB_FIRST_LAUNCH_PARAM";
    public static final String APPROVE = "QB_FIRST_LAUNCH_APPROVE";
    public static final String READY = "QB_FIRST_LAUNCH_READY";
    public static final String LEAD = "QB_FIRST_LAUNCH_LEAD";
    public static final String MEMBER = "QB_LAUNCH_MEMBER_ADD";
    public static final String SPONSOR = "QB_FIRST_LAUNCH_SPONSOR";
    public static final String GATE = "QB_FIRST_LAUNCH_GATE";
    public static final String LEGAL = "QB_FIRST_LAUNCH_LEGAL";
    public static final String FAQ = "QB_FIRST_LAUNCH_FAQ";

    /** The legal texts the first launch may publish: every kind (the requester, 2026-12-23). */
    static final Set<String> LEGAL_KINDS = Set.copyOf(com.jabiz.quizbuks.messaging.QbLegal.KINDS);

    /**
     * @param kind  the legal text, one of {@link #LEGAL_KINDS}
     * @param title its title by language; null keeps the draft's
     * @param body  its text (Markdown) by language; null keeps the draft's
     */
    public record LegalInput(@NotBlank String kind, Map<String, String> title, Map<String, String> body) {}

    /**
     * @param docId    the draft
     * @param revision its version now: the {@code baseRevision} the publication names
     */
    public record LegalOutput(String docId, long revision) {}

    /**
     * @param audience its audience ({@code QbLegal.AUDIENCES})
     * @param category its category ({@code QbLegal.FAQ_CATEGORIES})
     * @param question the question by language
     * @param answer   the answer (Markdown) by language
     * @param seq      its place in the help centre
     */
    public record FaqInput(@NotBlank String audience, @NotBlank String category, @NotNull Map<String, String> question,
        @NotNull Map<String, String> answer, int seq) {}

    /** @param faqId the entry saved */
    public record FaqOutput(String faqId) {}

    /**
     * @param withdraw    the proposal {@code QB_SETUP} made of the parameter
     * @param key         the parameter
     * @param kind        its value kind, as declared
     * @param value       the value it takes
     * @param description its description, as declared
     * @param reason      the proposal's reason (names the configuration's hash)
     */
    public record ParamInput(@NotNull UUID withdraw, @NotBlank String key, @NotNull Map<String, Object> kind,
        @NotNull Object value, String description, @NotBlank @Size(max = 500) String reason) {}

    /**
     * @param key    a gate the first launch names: {@code qb.tree.gate.scholar-node}, {@code referrer-node} or
     *               {@code qb.become-sponsor.publication}; or {@code qb.achievement.official-owner}
     * @param value  {@code <treeId>/<nodeId>} of the official platform map the run made; for the gate quiz, the
     *               publication's id; the official Sponsor's user id
     * @param reason the proposal's reason (names the configuration's hash)
     */
    public record GateInput(@NotBlank String key, @NotBlank String value, @NotBlank @Size(max = 500) String reason) {}

    /**
     * The gates the first launch names (the requester, 2026-12-13: becoming a scholar and referring friends; becoming a
     * Sponsor is no longer a node, ㊸ v264); with {@link #OFFICIAL_OWNER}, no other parameter goes through {@value #GATE}.
     */
    static final Set<String> GATES = Set.of(com.jabiz.quizbuks.setup.QbParams.TREE_GATE_SCHOLAR,
        com.jabiz.quizbuks.setup.QbParams.TREE_GATE_REFERRER,
        com.jabiz.quizbuks.setup.QbParams.BECOME_SPONSOR_PUBLICATION);
    /** The official Sponsor, whose achievements the platform map's conditions name. */
    static final String OFFICIAL_OWNER = com.jabiz.quizbuks.setup.QbParams.ACHIEVEMENT_OFFICIAL_OWNER;
    /**
     * Q127: the Sponsors whose Exposure videos pay no exposure fee; the first launch names one, the official Sponsor
     * (a user id, as {@link #OFFICIAL_OWNER}).
     */
    static final String VIDEO_FREE = com.jabiz.quizbuks.setup.QbParams.EXPOSURE_VIDEO_FREE_PUBLISHERS;

    /** A parameter the first launch sets to a user's id (no map to check). */
    static boolean userParam(String key) {
        return OFFICIAL_OWNER.equals(key) || VIDEO_FREE.equals(key);
    }

    public record ApproveInput() {}

    /** @param approved the requests approved */
    public record ApproveOutput(List<String> approved) {}

    /**
     * @param treeIds        graphs whose version must be in effect
     * @param pageUsers      sponsors whose page must be published
     * @param publicationIds publications that must be live or scheduled
     */
    public record ReadyInput(@NotNull List<String> treeIds, @NotNull List<String> pageUsers,
        @NotNull List<UUID> publicationIds) {}

    public record LeadInput(@NotBlank String userId) {}

    /**
     * @param leadUserId the operator's lead (its own sponsor): the operator is found by it, not by an id the content
     *                   phase gave (the waiting phase keeps none)
     * @param userId     the member to add
     */
    public record MemberInput(@NotBlank String leadUserId, @NotBlank String userId) {}

    /**
     * @param leadUserId  the operator's lead (its own sponsor): the operator is found by it, as for a member
     * @param userId      the account made a sponsor of it
     * @param contactName the sponsor's name on the onboarding (the package's, else the account's)
     * @param company     the company the sponsor publishes under (the package's, else the account's name)
     */
    public record SponsorInput(@NotBlank String leadUserId, @NotBlank String userId,
        @NotBlank @Size(max = com.jabiz.quizbuks.identity.AccountLimits.DISPLAY_NAME_LENGTH) String contactName,
        @NotBlank @Size(max = com.jabiz.quizbuks.identity.AccountLimits.COMPANY_LENGTH) String company,
        String companyLanguage, Map<String, String> companyNames) {

        public SponsorInput(String leadUserId, String userId, String contactName, String company) {
            this(leadUserId, userId, contactName, company, null, null);
        }
    }

    /** @param operatorId the operator the sponsor now belongs to */
    public record SponsorOutput(String operatorId, String userId) {}

    /** A value the first launch may not give the parameter (its checks refuse it first). */
    public static final String PARAM_REFUSED = "QB_FIRST_LAUNCH_PARAM_REFUSED";

    /** The subjects of the reviews the first launch asks for: only these it approves. */
    // Q119k: an approved sponsor's change of name, logo and introduction is reviewed too (subject qb.sponsor); the
    // package's basics, imported after the operator's own sponsor is approved, are such a change.
    static final List<String> SUBJECTS = List.of(com.jabiz.quizbuks.identity.SponsorApprovals.SUBJECT,
        com.jabiz.quizbuks.page.SponsorPageApprovals.SUBJECT,
        com.jabiz.quizbuks.tree.TreeApprovals.SUBJECT, com.jabiz.quizbuks.publishing.PublicationApprovals.SUBJECT);
    /** The most requests one approval step decides; more fails the step rather than leaving some. */
    static final int MAX_REQUESTS = 500;

    static final String INPUT = "input";
    static final String WITHDRAWN = "withdrawn";
    static final String PROPOSED = "proposed";
    static final String PUBLISHED = "published";
    static final String PENDING = "pending";
    static final String DECIDED = "decided";
    static final String TREE_VERSIONS = "treeVersions";
    static final String PAGES = "pages";
    static final String PUBLICATIONS = "publications";
    static final String OPERATOR = "operator";
    static final String ADDED = "added";
    static final String PLACE = "place";
    static final String ONBOARDING = "onboarding";
    static final String ASSIGNMENT = "assignment";

    /** Publication states the first launch takes as in effect. */
    static final Set<String> IN_EFFECT = Set.of(PublicationStatus.LIVE, PublicationStatus.SCHEDULED);

    private QbFirstLaunchProcesses() {}

    private static ProcessContext start(com.jabiz.process.ProcessStart start, Object input) {
        ProcessContext ctx = new ProcessContext(start);
        ctx.put(INPUT, input);
        return ctx;
    }

    public static ProcessDefinition<ParamInput, ControlChanges.ChangeOutput, ProcessContext> param() {
        return ProcessDefinition.define(PARAM, 1, ParamInput.class, ControlChanges.ChangeOutput.class,
            ProcessContext.class, pb -> pb
                .description("First launch: a controlled parameter's initial value, proposed and published (D82).")
                .permissions(QbPermissions.SETUP)
                .internal()
                .contextFactory(QbFirstLaunchProcesses::start)
                .outputMapper(ctx -> ctx.get(PUBLISHED, ControlChanges.ChangeOutput.class))
                .compute("Only a value the first launch may set", (metadata, ctx) -> {
                    // The handler's checks found it allowed; the process holds to the same rule whoever plans it.
                    ParamInput input = input(ctx);
                    boolean settable = com.jabiz.quizbuks.setup.FirstLaunchParams.verdict(input.key(),
                        String.valueOf(input.value())) == com.jabiz.quizbuks.setup.FirstLaunchParams.Verdict.SETTABLE;
                    boolean fixed = com.jabiz.quizbuks.setup.FirstLaunchSwitches.row(input.key())
                        .filter(row -> row.valueAtLaunch() != null)
                        .filter(row -> java.util.Objects.equals(row.valueAtLaunch(), input.value())).isPresent();
                    if (!settable && !fixed) {
                        ctx.reject(new com.jabiz.entity.Violation("value", PARAM_REFUSED, "The first launch does not "
                            + "set " + input.key() + " to this value", Map.of("key", input.key())));
                    }
                })
                .step("Withdraw the setup's proposal", CallProcess.<ProcessContext>of(ControlChanges.WITHDRAW, 1,
                    ctx -> new ControlChanges.ChangeInput(input(ctx).withdraw()), WITHDRAWN))
                .step("Propose the value", CallProcess.<ProcessContext>of(ControlChanges.PROPOSE, 1, ctx -> {
                    ParamInput input = input(ctx);
                    Map<String, Object> values = new java.util.LinkedHashMap<>();
                    values.put(com.jabiz.runtime.param.ParamEntities.KEY, input.key());
                    values.put(com.jabiz.runtime.param.ParamEntities.KIND, input.kind());
                    values.put(com.jabiz.runtime.param.ParamEntities.VALUE, input.value());
                    values.put(com.jabiz.runtime.param.ParamEntities.DESCRIPTION, input.description());
                    return new ControlChanges.ProposeInput(com.jabiz.runtime.param.ParamEntities.ENTITY, null, false,
                        values, null, input.reason());
                }, PROPOSED))
                .step("Publish it", CallProcess.<ProcessContext>of(ControlChanges.FIRST_LAUNCH_PUBLISH, 1,
                    ctx -> new ControlChanges.ChangeInput(UUID.fromString(
                        ctx.get(PROPOSED, ControlChanges.ChangeOutput.class).changeId())), PUBLISHED)));
    }

    static final String LEGAL_DRAFT = "legalDraft";
    static final String LEGAL_WRITTEN = "legalWritten";

    public static ProcessDefinition<LegalInput, LegalOutput, ProcessContext> legal() {
        return ProcessDefinition.define(LEGAL, 1, LegalInput.class, LegalOutput.class, ProcessContext.class, pb -> pb
            .description("First launch: a legal text's draft given the configured text, to be published next.")
            .permissions(QbPermissions.SETUP)
            .internal()
            .contextFactory(QbFirstLaunchProcesses::start)
            .outputMapper(ctx -> ctx.get(LEGAL_WRITTEN, LegalOutput.class))
            .step("Load the draft", QueryEntities.<ProcessContext>of(
                com.jabiz.quizbuks.messaging.QbLegal.defaultDataset(com.jabiz.quizbuks.messaging.QbLegal.DOC),
                ctx -> EntityQuery.builder().where(new QueryPredicate.Eq("kind",
                    ctx.get(INPUT, LegalInput.class).kind())).limit(1).build(), LEGAL_DRAFT))
            .compute("Write the configured text", (metadata, ctx) -> {
                LegalInput input = ctx.get(INPUT, LegalInput.class);
                List<EntityInstance> drafts = list(ctx, LEGAL_DRAFT);
                if (!LEGAL_KINDS.contains(input.kind()) || drafts.isEmpty()) {
                    throw new com.jabiz.runtime.BusinessRuleViolationException(List.of(new com.jabiz.entity.Violation(
                        "kind", PARAM_REFUSED, "The first launch publishes no legal text " + input.kind(),
                        Map.of("key", input.kind()))));
                }
                EntityInstance draft = drafts.getFirst();
                Map<String, Object> values = new java.util.LinkedHashMap<>();
                if (input.title() != null) {
                    values.put("title", input.title());
                }
                if (input.body() != null) {
                    values.put("body", input.body());
                }
                long revision = draft.version();
                if (!values.isEmpty()) {
                    ctx.changes().update(com.jabiz.quizbuks.messaging.QbLegal.DOC, draft.id(), draft.version(),
                        values);
                    revision++;
                }
                ctx.put(LEGAL_WRITTEN, new LegalOutput(String.valueOf(draft.id()), revision));
            }));
    }

    static final String FAQ_SAVED = "faqSaved";

    public static ProcessDefinition<FaqInput, FaqOutput, ProcessContext> faq() {
        return ProcessDefinition.define(FAQ, 1, FaqInput.class, FaqOutput.class, ProcessContext.class, pb -> pb
            .description("First launch: one of the help centre's questions and answers, saved as published.")
            .permissions(QbPermissions.SETUP)
            .internal()
            .contextFactory(QbFirstLaunchProcesses::start)
            .outputMapper(ctx -> ctx.get(FAQ_SAVED, FaqOutput.class))
            .compute("Save it as published", (metadata, ctx) -> {
                FaqInput input = ctx.get(INPUT, FaqInput.class);
                Map<String, Object> values = new java.util.LinkedHashMap<>();
                values.put("audience", input.audience());
                values.put("category", input.category());
                values.put("question", input.question());
                values.put("answer", input.answer());
                values.put("seq", input.seq());
                values.put("published", true);
                ctx.put(FAQ_SAVED, new FaqOutput(String.valueOf(
                    ctx.changes().insert(com.jabiz.quizbuks.messaging.QbLegal.FAQ, values))));
            }));
    }

    public static ProcessDefinition<GateInput, ControlChanges.ChangeOutput, ProcessContext> gate() {
        return ProcessDefinition.define(GATE, 1, GateInput.class, ControlChanges.ChangeOutput.class,
            ProcessContext.class, pb -> pb
                .description("First launch: a gate of the official platform map named, proposed and published (D82).")
                .permissions(QbPermissions.SETUP)
                .internal()
                .contextFactory(QbFirstLaunchProcesses::start)
                .outputMapper(ctx -> ctx.get(PUBLISHED, ControlChanges.ChangeOutput.class))
                .compute("Only a gate naming a node, or the official Sponsor", (metadata, ctx) -> {
                    GateInput input = ctx.get(INPUT, GateInput.class);
                    boolean owner = userParam(input.key()) && uuid(input.value());
                    if (!owner && (!GATES.contains(input.key()) || (sponsorGate(input) ? publicationOf(input) == null
                        : com.jabiz.quizbuks.tree.TreeGates.parse(input.value()).isEmpty()))) {
                        ctx.reject(new com.jabiz.entity.Violation("value", PARAM_REFUSED, "The first launch does not "
                            + "set " + input.key() + " to this value", Map.of("key", input.key())));
                    }
                })
                .step("Load the map", QueryEntities.<ProcessContext>of(QbTrees.defaultDataset(QbTrees.TREE),
                    ctx -> EntityQuery.builder().where(new QueryPredicate.In("treeId",
                        sponsorGate(ctx.get(INPUT, GateInput.class)) ? List.of() : com.jabiz.quizbuks.tree.TreeGates
                        .parse(ctx.get(INPUT, GateInput.class).value()).map(g -> List.<Object>of(g.treeId()))
                        .orElse(List.of()))).limit(1).build(), GATE_MAP))
                // Q124: the gate quiz and the operator whose own Sponsor publishes it.
                .step("Load the gate quiz", QueryEntities.<ProcessContext>of(
                    com.jabiz.quizbuks.publishing.QbPublications.defaultDataset(
                        com.jabiz.quizbuks.publishing.QbPublications.PUBLICATION),
                    ctx -> EntityQuery.builder().where(new QueryPredicate.In("publicationId",
                        publicationOf(ctx.get(INPUT, GateInput.class)) == null ? List.of()
                            : List.of(publicationOf(ctx.get(INPUT, GateInput.class))))).limit(1).build(), GATE_QUIZ))
                .step("Load its publisher's operator", QueryEntities.<ProcessContext>of(
                    com.jabiz.quizbuks.operator.QbOperators.defaultDataset(
                        com.jabiz.quizbuks.operator.QbOperators.OPERATOR), ctx -> {
                        List<EntityInstance> quiz = list(ctx, GATE_QUIZ);
                        return EntityQuery.builder().where(new QueryPredicate.In("directSponsorId", quiz.isEmpty()
                            ? List.of() : List.of(String.valueOf((Object) quiz.getFirst().get("publisherId")))))
                            .limit(1).build();
                    }, GATE_QUIZ_OPERATOR))
                // The publication below is the platform's first-launch power, which checks that this run proposed the
                // change in its content phase (D82); the map is one the system made.
                .compute("A platform map Learners light, made by the system", (metadata, ctx) -> {
                    if (userParam(ctx.get(INPUT, GateInput.class).key())) {
                        return;
                    }
                    if (sponsorGate(ctx.get(INPUT, GateInput.class))) {
                        List<EntityInstance> quiz = list(ctx, GATE_QUIZ);
                        if (quiz.isEmpty() || !com.jabiz.quizbuks.publishing.PublisherKind.SPONSOR.equals(
                                quiz.getFirst().get("publisherKind")) || list(ctx, GATE_QUIZ_OPERATOR).isEmpty()) {
                            ctx.reject(new com.jabiz.entity.Violation("value", PARAM_REFUSED, "The gate quiz is a "
                                + "publication of an operator's own Sponsor", Map.of("key",
                                    ctx.get(INPUT, GateInput.class).key())));
                        }
                        return;
                    }
                    List<EntityInstance> maps = list(ctx, GATE_MAP);
                    if (maps.isEmpty() || !QbTrees.PLATFORM.equals(maps.getFirst().get("ownerKind"))
                        || !QbTrees.TAKER.equals(maps.getFirst().get("subjectKind"))
                        || !com.jabiz.context.RequestContext.SYSTEM_ACTOR.equals(maps.getFirst().get("createdBy"))) {
                        ctx.reject(new com.jabiz.entity.Violation("value", PARAM_REFUSED, "A gate names a node of a "
                            + "platform map Learners light", Map.of("key", ctx.get(INPUT, GateInput.class).key())));
                    }
                })
                .step("Propose the value", CallProcess.<ProcessContext>of(ControlChanges.PROPOSE, 1, ctx -> {
                    GateInput input = ctx.get(INPUT, GateInput.class);
                    Map<String, Object> values = new java.util.LinkedHashMap<>();
                    values.put(com.jabiz.runtime.param.ParamEntities.KEY, input.key());
                    values.put(com.jabiz.runtime.param.ParamEntities.KIND, OFFICIAL_OWNER.equals(input.key())
                        ? com.jabiz.quizbuks.setup.QbParams.ACHIEVEMENT_OFFICIAL_OWNER_KIND
                        : VIDEO_FREE.equals(input.key())
                        ? com.jabiz.quizbuks.setup.QbParams.EXPOSURE_VIDEO_FREE_PUBLISHERS_KIND
                        : com.jabiz.quizbuks.setup.QbParams.TREE_GATE_KIND);
                    values.put(com.jabiz.runtime.param.ParamEntities.VALUE, input.value());
                    return new ControlChanges.ProposeInput(com.jabiz.runtime.param.ParamEntities.ENTITY, null, false,
                        values, null, input.reason());
                }, PROPOSED))
                .step("Publish it", CallProcess.<ProcessContext>of(ControlChanges.FIRST_LAUNCH_PUBLISH, 1,
                    ctx -> new ControlChanges.ChangeInput(UUID.fromString(
                        ctx.get(PROPOSED, ControlChanges.ChangeOutput.class).changeId())), PUBLISHED)));
    }

    static final String GATE_MAP = "gateMap";
    static final String GATE_QUIZ = "gateQuiz";
    static final String GATE_QUIZ_OPERATOR = "gateQuizOperator";

    /** Q124: whether the gate named is the gate quiz of becoming a Sponsor (a publication, not a node). */
    static boolean sponsorGate(GateInput input) {
        return com.jabiz.quizbuks.setup.QbParams.BECOME_SPONSOR_PUBLICATION.equals(input.key());
    }

    /** The gate quiz's id from the input; null when it is not one. */
    static UUID publicationOf(GateInput input) {
        if (!sponsorGate(input)) {
            return null;
        }
        try {
            return UUID.fromString(input.value().strip());
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private static boolean uuid(String value) {
        try {
            UUID.fromString(value);
            return true;
        } catch (IllegalArgumentException e) {
            return false;
        }
    }

    public static ProcessDefinition<ApproveInput, ApproveOutput, ProcessContext> approve() {
        return ProcessDefinition.define(APPROVE, 1, ApproveInput.class, ApproveOutput.class, ProcessContext.class, pb -> pb
            .description("First launch: approves every pending approval request the run made (D82).")
            .permissions(QbPermissions.SETUP)
            .internal()
            .contextFactory(QbFirstLaunchProcesses::start)
            .outputMapper(ctx -> new ApproveOutput(pending(ctx)))
            .step("Load the pending requests", QueryEntities.<ProcessContext>of(ApprovalEntities.REQUEST_DATASET,
                ctx -> EntityQuery.builder().where(new QueryPredicate.And(List.of(
                    new QueryPredicate.Eq("status", ApprovalEntities.PENDING),
                    new QueryPredicate.In("subject", new ArrayList<Object>(SUBJECTS)))))
                    .limit(MAX_REQUESTS + 1).build(), PENDING))
            .compute("Not more than one step decides", (metadata, ctx) -> {
                if (list(ctx, PENDING).size() > MAX_REQUESTS) {
                    throw new IllegalStateException("More than " + MAX_REQUESTS + " reviews are pending: the first "
                        + "launch decides at most that many at once");
                }
            })
            .step("Approve each", CallProcess.<ProcessContext>forEach(ApprovalProcesses.FIRST_LAUNCH_DECIDE, 1,
                ctx -> pending(ctx).stream()
                    .map(id -> new ApprovalProcesses.FirstLaunchDecideInput(UUID.fromString(id))).toList(),
                DECIDED)));
    }

    public static ProcessDefinition<ReadyInput, Boolean, ProcessContext> ready() {
        return ProcessDefinition.define(READY, 1, ReadyInput.class, Boolean.class, ProcessContext.class, pb -> pb
            .description("First launch: whether the graphs, pages and publications it made are in effect.")
            .permissions(QbPermissions.SETUP)
            .internal()
            .contextFactory(QbFirstLaunchProcesses::start)
            .outputMapper(QbFirstLaunchProcesses::isReady)
            .step("Load them", QueryEntities.<ProcessContext>all(
                QueryEntities.query(QbTrees.defaultDataset(QbTrees.VERSION), ctx -> EntityQuery.builder()
                    .where(new QueryPredicate.And(List.of(
                        new QueryPredicate.In("treeId", new ArrayList<>(ready(ctx).treeIds())),
                        new QueryPredicate.In("status", List.of(QbTrees.ACTIVE, QbTrees.REJECTED))))).limit(1000)
                    .build(), TREE_VERSIONS),
                QueryEntities.query(QbSponsorPages.DEFAULT_DATASET, ctx -> EntityQuery.builder()
                    .where(new QueryPredicate.In("userId", new ArrayList<>(ready(ctx).pageUsers()))).limit(1000)
                    .build(), PAGES),
                QueryEntities.query(QbPublications.defaultDataset(QbPublications.PUBLICATION),
                    ctx -> EntityQuery.builder().where(new QueryPredicate.In("publicationId",
                        ready(ctx).publicationIds().stream().map(String::valueOf).map(Object.class::cast).toList()))
                        .limit(1000).build(), PUBLICATIONS))));
    }

    public static ProcessDefinition<LeadInput, Boolean, ProcessContext> lead() {
        return ProcessDefinition.define(LEAD, 1, LeadInput.class, Boolean.class, ProcessContext.class, pb -> pb
            .description("First launch: a new operator's lead the run made may not have verified the address yet.")
            .permissions(QbPermissions.OPERATORS_WRITE)
            .subProcessOnly()
            .contextFactory(QbFirstLaunchProcesses::start)
            .outputMapper(ctx -> Boolean.TRUE)
            .step("Check the first launch's power", FirstLaunchCheck.of("sec_user_version", "user_id",
                ctx -> ctx.get(INPUT, LeadInput.class).userId())));
    }

    /**
     * The waiting phase's step for a configured member of an operator (plan section 5.2), once the member's own roles
     * are applied (the platform's account-ready hook, run as the system): added to the operator its lead leads, with
     * {@code QB_OPERATOR_MEMBER_ADD}'s own checks (a verified address among them). One already a member of that
     * operator is left as they are: headquarters may have named them its lead in the meantime, which adding them
     * again (not as a lead) would undo. One who is a member of another operator, or an operator that is full, fails
     * the step; headquarters then names them by hand.
     */
    public static ProcessDefinition<MemberInput, com.jabiz.quizbuks.operator.OperatorProcesses.MemberOutput,
        ProcessContext> member() {
        return ProcessDefinition.define(MEMBER, 1, MemberInput.class,
            com.jabiz.quizbuks.operator.OperatorProcesses.MemberOutput.class, ProcessContext.class, pb -> pb
                .description("First launch: adds a configured member to the operator its lead leads.")
                .permissions(QbPermissions.OPERATORS_WRITE)
                .subProcessOnly()
                .contextFactory(QbFirstLaunchProcesses::start)
                .outputMapper(QbFirstLaunchProcesses::memberOutput)
                .step("Load the lead's operator and the member's place", QueryEntities.<ProcessContext>all(
                    QueryEntities.query(com.jabiz.quizbuks.operator.QbOperators.defaultDataset(
                            com.jabiz.quizbuks.operator.QbOperators.OPERATOR),
                        ctx -> EntityQuery.builder().where(new QueryPredicate.Eq("directSponsorId",
                            ctx.get(INPUT, MemberInput.class).leadUserId())).limit(1).build(), OPERATOR),
                    QueryEntities.query(com.jabiz.quizbuks.operator.QbOperators.defaultDataset(
                            com.jabiz.quizbuks.operator.QbOperators.MEMBER),
                        ctx -> com.jabiz.quizbuks.operator.OperatorChecks.current(
                            ctx.get(INPUT, MemberInput.class).userId()), PLACE)))
                .step("Add the member", CallProcess.<ProcessContext>when(ctx -> !alreadyMember(ctx),
                    com.jabiz.quizbuks.operator.OperatorProcesses.MEMBER_ADD, 1,
                    ctx -> new com.jabiz.quizbuks.operator.OperatorProcesses.MemberInput(leadOperator(ctx),
                        ctx.get(INPUT, MemberInput.class).userId(), false), ADDED)));
    }

    /**
     * Another account of the run made one of an operator's sponsors (Q119m: the samples, several to an operator). The
     * platform's check comes first: only inside a first launch's content phase and for an account that run made. The
     * locks are the operator's acts' (operator, membership, account, assignment); the person must be nobody's member
     * and have no onboarding or assignment yet, which on a new database only a configuration naming them twice breaks
     * (its checks refuse that first). No role is granted: the person joins the sponsor entry themself.
     */
    public static ProcessDefinition<SponsorInput, SponsorOutput, ProcessContext> sponsor() {
        return ProcessDefinition.define(SPONSOR, 1, SponsorInput.class, SponsorOutput.class, ProcessContext.class,
            pb -> pb
                .description("First launch: makes an account the run made one of an operator's sponsors (Q119m).")
                .permissions(QbPermissions.SETUP)
                .internal()
                .contextFactory(QbFirstLaunchProcesses::start)
                .outputMapper(ctx -> new SponsorOutput(leadOperator(ctx), sponsorInput(ctx).userId()))
                .step("Check the first launch's power", FirstLaunchCheck.of("sec_user_version", "user_id",
                    ctx -> sponsorInput(ctx).userId()))
                .step("Load the lead's operator", QueryEntities.<ProcessContext>of(
                    com.jabiz.quizbuks.operator.QbOperators.defaultDataset(
                        com.jabiz.quizbuks.operator.QbOperators.OPERATOR),
                    ctx -> EntityQuery.builder().where(new QueryPredicate.Eq("directSponsorId",
                        sponsorInput(ctx).leadUserId())).limit(1).build(), OPERATOR))
                .step("Lock the operator", HoldLock.<ProcessContext>exclusive(
                    ctx -> com.jabiz.quizbuks.operator.QbOperators.operatorLockName(leadOperator(ctx))))
                .step("Lock the person's membership", HoldLock.<ProcessContext>exclusive(
                    ctx -> com.jabiz.quizbuks.operator.QbOperators.memberLockName(sponsorInput(ctx).userId())))
                .step("Lock the person's account", HoldLock.<ProcessContext>exclusive(
                    ctx -> com.jabiz.quizbuks.identity.QbAccounts.lockName(sponsorInput(ctx).userId())))
                .step("Lock the person's assignment",
                    HoldLock.<ProcessContext>exclusive(ctx ->
                        com.jabiz.quizbuks.operator.QbOperators.assignmentLockName(sponsorInput(ctx).userId())))
                .step("Load the person's place, onboarding and assignment", QueryEntities.<ProcessContext>all(
                    QueryEntities.query(com.jabiz.quizbuks.operator.QbOperators.defaultDataset(
                            com.jabiz.quizbuks.operator.QbOperators.MEMBER),
                        ctx -> com.jabiz.quizbuks.operator.OperatorChecks.current(sponsorInput(ctx).userId()), PLACE),
                    QueryEntities.query(com.jabiz.quizbuks.identity.QbAccounts.defaultDataset(
                            com.jabiz.quizbuks.identity.QbAccounts.SPONSOR),
                        ctx -> EntityQuery.builder().where(new QueryPredicate.Eq("userId", sponsorInput(ctx).userId()))
                            .limit(1).build(), ONBOARDING),
                    QueryEntities.query(com.jabiz.quizbuks.operator.QbOperators.defaultDataset(
                            com.jabiz.quizbuks.operator.QbOperators.ASSIGNMENT),
                        ctx -> EntityQuery.builder().where(new QueryPredicate.Eq("userId", sponsorInput(ctx).userId()))
                            .limit(1).build(), ASSIGNMENT)))
                .compute("Write the onboarding and the assignment", (metadata, ctx) -> writeSponsor(ctx)));
    }

    static void writeSponsor(ProcessContext ctx) {
        SponsorInput input = sponsorInput(ctx);
        if (!list(ctx, PLACE).isEmpty() || !list(ctx, ONBOARDING).isEmpty() || !list(ctx, ASSIGNMENT).isEmpty()) {
            throw new IllegalStateException("The account is already an operator's member or a sponsor: the first "
                + "launch makes a sponsor only of an account nothing else has made one");
        }
        com.jabiz.quizbuks.identity.DirectSponsors.writeOnboarded(ctx, leadOperator(ctx), input.userId(),
            input.contactName().strip(), input.company().strip(), input.companyLanguage(), input.companyNames(), false,
            com.jabiz.quizbuks.operator.QbOperators.BY_FIRST_LAUNCH, "First launch configuration");
    }

    private static SponsorInput sponsorInput(ProcessContext ctx) {
        return ctx.get(INPUT, SponsorInput.class);
    }

    private static String leadOperator(ProcessContext ctx) {
        List<EntityInstance> found = list(ctx, OPERATOR);
        if (found.isEmpty()) {
            throw new IllegalStateException("No operator is led by the configured lead");
        }
        return String.valueOf(found.getFirst().id());
    }

    /** Whether the member already belongs to the lead's operator (as a lead or not). */
    static boolean alreadyMember(ProcessContext ctx) {
        List<EntityInstance> place = list(ctx, PLACE);
        return !place.isEmpty()
            && leadOperator(ctx).equals(String.valueOf((Object) place.getFirst().get("operatorId")));
    }

    private static com.jabiz.quizbuks.operator.OperatorProcesses.MemberOutput memberOutput(ProcessContext ctx) {
        return ctx.contains(ADDED) ? ctx.get(ADDED, com.jabiz.quizbuks.operator.OperatorProcesses.MemberOutput.class)
            : new com.jabiz.quizbuks.operator.OperatorProcesses.MemberOutput(ctx.get(INPUT, MemberInput.class).userId(),
                leadOperator(ctx), false);
    }

    private static ParamInput input(ProcessContext ctx) {
        return ctx.get(INPUT, ParamInput.class);
    }

    private static ReadyInput ready(ProcessContext ctx) {
        return ctx.get(INPUT, ReadyInput.class);
    }

    @SuppressWarnings("unchecked")
    private static List<EntityInstance> list(ProcessContext ctx, String key) {
        return ctx.contains(key) ? (List<EntityInstance>) ctx.get(key) : List.of();
    }

    private static List<String> pending(ProcessContext ctx) {
        return list(ctx, PENDING).stream().map(row -> String.valueOf((Object) row.get("requestId"))).toList();
    }

    /** Pages and publications that did not get through: the run fails at once rather than waiting out its time. */
    static void refused(ProcessContext ctx) {
        List<String> refused = new ArrayList<>();
        list(ctx, TREE_VERSIONS).stream().filter(row -> QbTrees.REJECTED.equals(row.get("status")))
            .forEach(row -> refused.add("graph " + row.get("treeId")));
        list(ctx, PAGES).stream().filter(row -> QbSponsorPages.REJECTED.equals(row.get("status")))
            .forEach(row -> refused.add("page of " + row.get("userId")));
        list(ctx, PUBLICATIONS).stream()
            .filter(row -> !IN_EFFECT.contains(String.valueOf((Object) row.get("status")))
                && !PublicationStatus.PENDING_REVIEW.equals(row.get("status")))
            .forEach(row -> refused.add("publication " + row.id() + " (" + row.get("status") + ")"));
        if (!refused.isEmpty()) {
            throw new IllegalStateException("Not put into effect after its review: " + String.join(", ", refused));
        }
    }

    static Boolean isReady(ProcessContext ctx) {
        refused(ctx);
        ReadyInput input = ready(ctx);
        Set<String> trees = new java.util.HashSet<>();
        list(ctx, TREE_VERSIONS).stream().filter(row -> QbTrees.ACTIVE.equals(row.get("status")))
            .forEach(row -> trees.add(String.valueOf((Object) row.get("treeId"))));
        long pages = list(ctx, PAGES).stream()
            .filter(row -> QbSponsorPages.PUBLISHED.equals(row.get("status"))).count();
        long publications = list(ctx, PUBLICATIONS).stream()
            .filter(row -> IN_EFFECT.contains(String.valueOf((Object) row.get("status")))).count();
        return trees.containsAll(input.treeIds()) && pages >= input.pageUsers().size()
            && publications >= input.publicationIds().size();
    }
}
