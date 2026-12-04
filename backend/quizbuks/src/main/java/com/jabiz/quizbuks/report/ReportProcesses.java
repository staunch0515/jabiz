package com.jabiz.quizbuks.report;

import com.jabiz.runtime.EntityNotFoundException;
import com.jabiz.entity.Violation;
import com.jabiz.security.MfaRequirement;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.identity.CallerChecks;
import com.jabiz.quizbuks.operator.OperatorChecks;
import com.jabiz.quizbuks.operator.QbOperators;
import com.jabiz.quizbuks.play.QbPlay;
import com.jabiz.quizbuks.publishing.PublisherKind;
import com.jabiz.quizbuks.publishing.QbPublications;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.process.steps.HoldLock;
import com.jabiz.runtime.process.steps.QueryEntities;
import com.jabiz.runtime.task.CloseTasks;
import com.jabiz.runtime.task.CreateTask;
import com.jabiz.runtime.task.TaskSpec;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Reporting a publication (Q49a; docs/quizbuks/plans/Q49a-contest-report.md; Apple App Review Guideline 1.2):
 * <ul>
 *   <li>{@value #SUBMIT}: a taker reports a quiz they opened, with a reason and an optional note; one open report of
 *       theirs per quiz and {@value QbReports#DAILY_LIMIT} a day. The first open report of a quiz asks its reviewers:
 *       a task for the operator's members when an operator looks after the sponsor (scoped to the operator, decision
 *       D64), for headquarters' content administrators otherwise; headquarters' list shows every report.</li>
 *   <li>{@value #RESOLVE} / {@value #OPERATOR_RESOLVE}: headquarters, or the sponsor's operator, closes the open
 *       reports of a quiz as dismissed or acted on (pausing or ending the quiz is the existing
 *       {@code QB_PUBLICATION_ADMIN_*} / {@code QB_OPERATOR_PUBLICATION_*}); the tasks close with them.</li>
 * </ul>
 */
public final class ReportProcesses {

    public static final String SUBMIT = "QB_REPORT_SUBMIT";
    public static final String RESOLVE = "QB_REPORT_RESOLVE";
    public static final String OPERATOR_RESOLVE = "QB_OPERATOR_REPORT_RESOLVE";

    static final String INPUT = "input";
    static final String OUTPUT = "output";
    static final String CARD = "card";
    static final String MINE = "mine";
    static final String VIEWED = "viewed";
    static final String RECENT = "recent";
    static final String OPEN_REPORTS = "openReports";
    static final String SPONSOR_OPERATOR = "sponsorOperator";
    static final String FIRST_OPEN = "firstOpen";
    static final String CONVERSATION = "conversation";
    static final String MINE_OF_SPONSOR = "mineOfSponsor";

    /**
     * @param publicationId the quiz reported
     * @param reason        one of {@link QbReports#REASONS}
     * @param note          what the taker adds, optional
     * @param conversationId Q82: the caller's conversation about the publication that is reported, optional
     * @param subject       Q121b: {@link QbReports#SUBJECT_SPONSOR} reports the publication's Sponsor; none (or
     *                      {@link QbReports#SUBJECT_PUBLICATION}) the publication
     */
    public record SubmitInput(@NotNull UUID publicationId, @NotBlank String reason,
        @Size(max = QbReports.NOTE_LENGTH) String note, @Size(max = 36) String conversationId,
        @Size(max = 20) String subject) {

        /** Q82: the input before a conversation could be named. */
        public SubmitInput(UUID publicationId, String reason, String note) {
            this(publicationId, reason, note, null, null);
        }

        /** Q82: a conversation named, of the publication. */
        public SubmitInput(UUID publicationId, String reason, String note, String conversationId) {
            this(publicationId, reason, note, conversationId, null);
        }

        /** What is reported: the publication unless the Sponsor is named. */
        public String subjectOrDefault() {
            return subject == null || subject.isBlank() ? QbReports.SUBJECT_PUBLICATION : subject;
        }

        boolean ofSponsor() {
            return QbReports.SUBJECT_SPONSOR.equals(subjectOrDefault());
        }
    }

    /** @param reportId the report written */
    public record SubmitOutput(String reportId) {}

    /**
     * @param publicationId the quiz whose open reports are closed
     * @param outcome       {@link QbReports#DISMISSED} or {@link QbReports#ACTIONED}
     * @param resolution    what the reviewer noted, optional
     */
    public record ResolveInput(@NotNull UUID publicationId, @NotBlank String outcome,
        @Size(max = QbReports.RESOLUTION_LENGTH) String resolution) {}

    /** @param resolved how many open reports were closed */
    public record ResolveOutput(int resolved) {}

    private ReportProcesses() {}

    // ---- submit ----------------------------------------------------------------------------------------------------

    public static ProcessDefinition<SubmitInput, SubmitOutput, ProcessContext> submit() {
        return ProcessDefinition.define(SUBMIT, 1, SubmitInput.class, SubmitOutput.class, ProcessContext.class,
            pb -> {
                pb.description("Reports a publication the caller can see: a reason and an optional note for its "
                        + "reviewers.")
                    .permissions(QbPermissions.PLAY)
                    .requiresVerifiedEmail()
                    .contextFactory((start, input) -> {
                        ProcessContext ctx = new ProcessContext(start);
                        ctx.put(INPUT, input);
                        return ctx;
                    })
                    .outputMapper(ctx -> ctx.get(OUTPUT, SubmitOutput.class));
                CallerChecks.refuseBanned(pb);
                // The caller's turn first (their reports of a day are counted under it), then the publication's
                // (its first open report asks the reviewers once).
                pb.step("Take the caller's turn", HoldLock.<ProcessContext>exclusive(
                        ctx -> QbReports.reporterLockName(ctx.request().actorId())))
                    .step("Take the publication's turn", HoldLock.<ProcessContext>exclusive(
                        ctx -> QbReports.lockName(input(ctx).publicationId())))
                    .step("Load the card, the caller's view and reports, and an open report",
                        QueryEntities.<ProcessContext>all(
                            QueryEntities.query(QbPublications.defaultDataset(QbPublications.CARD),
                                ctx -> EntityQuery.builder().where(new QueryPredicate.Eq("publicationId",
                                    input(ctx).publicationId())).limit(1).build(), CARD),
                            // A quiz the caller opened (QB_VIEW records the first view of one shown to them).
                            QueryEntities.query(QbPlay.defaultDataset(QbPlay.VIEW), ctx -> EntityQuery.builder()
                                .where(new QueryPredicate.And(List.of(
                                    new QueryPredicate.Eq("userId", ctx.request().actorId()),
                                    new QueryPredicate.Eq("publicationId", input(ctx).publicationId()))))
                                .limit(1).build(), VIEWED),
                            QueryEntities.query(QbReports.DEFAULT_DATASET, ctx -> EntityQuery.builder()
                                .where(new QueryPredicate.And(List.of(
                                    new QueryPredicate.Eq("reporterId", ctx.request().actorId()),
                                    new QueryPredicate.Gte("createdAt", ctx.opTime().minus(Duration.ofDays(1))))))
                                .limit(QbReports.DAILY_LIMIT + 1).build(), RECENT),
                            QueryEntities.query(QbReports.DEFAULT_DATASET, ctx -> EntityQuery.builder()
                                .where(new QueryPredicate.And(List.of(
                                    new QueryPredicate.Eq("reporterId", ctx.request().actorId()),
                                    new QueryPredicate.Eq("publicationId", input(ctx).publicationId()),
                                    new QueryPredicate.Eq("subject", QbReports.SUBJECT_PUBLICATION),
                                    new QueryPredicate.Eq("status", QbReports.OPEN))))
                                .limit(1).build(), MINE),
                            QueryEntities.query(QbReports.DEFAULT_DATASET, ctx -> EntityQuery.builder()
                                .where(new QueryPredicate.And(List.of(
                                    new QueryPredicate.Eq("publicationId", input(ctx).publicationId()),
                                    new QueryPredicate.Eq("status", QbReports.OPEN))))
                                .limit(1).build(), OPEN_REPORTS),
                            // Q82: the conversation named, when one is.
                            QueryEntities.query(com.jabiz.quizbuks.conversation.QbConversations.defaultDataset(
                                com.jabiz.quizbuks.conversation.QbConversations.CONVERSATION),
                                ctx -> EntityQuery.builder().where(new QueryPredicate.In("conversationId",
                                    input(ctx).conversationId() == null ? List.of()
                                        : List.of(input(ctx).conversationId()))).limit(1).build(), CONVERSATION)))
                    .step("Load the sponsor's operator", QueryEntities.<ProcessContext>of(
                        QbOperators.defaultDataset(QbOperators.ASSIGNMENT), ctx -> {
                            EntityInstance card = first(ctx, CARD);
                            return EntityQuery.builder().where(new QueryPredicate.Eq("userId",
                                card == null ? "" : String.valueOf((Object) card.get("publisherId")))).limit(1).build();
                        }, SPONSOR_OPERATOR))
                    // Q121b: one open report of a Sponsor by the caller, whichever of their publications it came from
                    // (none read for a report of a publication).
                    .step("Load the caller's open report of the Sponsor", QueryEntities.<ProcessContext>of(
                        QbReports.DEFAULT_DATASET, ctx -> {
                            EntityInstance card = first(ctx, CARD);
                            List<Object> sponsor = card == null || !input(ctx).ofSponsor() ? List.of()
                                : List.of(String.valueOf((Object) card.get(PublisherKind.ID_FIELD)));
                            return EntityQuery.builder().where(new QueryPredicate.And(List.of(
                                new QueryPredicate.Eq("reporterId", ctx.request().actorId()),
                                new QueryPredicate.In(PublisherKind.ID_FIELD, sponsor),
                                new QueryPredicate.Eq("subject", QbReports.SUBJECT_SPONSOR),
                                new QueryPredicate.Eq("status", QbReports.OPEN)))).limit(1).build();
                        }, MINE_OF_SPONSOR))
                    .compute("Record the report", (metadata, ctx) -> submit(ctx))
                    // One task, the sponsor's operator's (in its scope; F-S1: every sponsor has one). Headquarters'
                    // list shows every report; closing the reports closes the task.
                    .step("Ask the sponsor's operator", CreateTask.<ProcessContext>when(
                        ctx -> Boolean.TRUE.equals(ctx.get(FIRST_OPEN)) && first(ctx, SPONSOR_OPERATOR) != null,
                        ctx -> task(ctx, QbPermissions.OPERATOR_USE).link("/qb/abuse-reports").scope(QbOperators.SCOPE,
                            String.valueOf((Object) first(ctx, SPONSOR_OPERATOR).get("operatorId")))));
            });
    }

    static void submit(ProcessContext ctx) {
        SubmitInput input = input(ctx);
        EntityInstance card = first(ctx, CARD);
        // A channel's publication (a shop's storefront quiz) is no App taker's: as good as none.
        // A quiz the caller never opened (one not shown to them, a draft, an invitee's) is as good as none; so is one
        // about which they have a conversation (Q82: a referrer may never have opened it).
        EntityInstance conversation = first(ctx, CONVERSATION);
        if (input.conversationId() != null && (conversation == null
            || !ctx.request().actorId().equals(String.valueOf((Object) conversation.get("takerId")))
            || !input.publicationId().toString().equals(String.valueOf((Object) conversation.get("publicationId"))))) {
            throw new EntityNotFoundException("QbConversation " + input.conversationId() + " not found");
        }
        if (card == null || !PublisherKind.sponsor(card.get("publisherKind"))
            || first(ctx, VIEWED) == null && conversation == null) {
            throw new EntityNotFoundException(QbPublications.PUBLICATION + " " + input.publicationId() + " not found");
        }
        if (!QbReports.REASONS.contains(input.reason())) {
            ctx.reject(new Violation("reason", ReportCodes.REASON, "Unknown reason " + input.reason(), Map.of()));
            return;
        }
        if (!QbReports.SUBJECTS.contains(input.subjectOrDefault())) {
            ctx.reject(new Violation("subject", ReportCodes.SUBJECT, "Unknown subject " + input.subject(), Map.of()));
            return;
        }
        if (input.ofSponsor() && (input.conversationId() != null || QbReports.MESSAGE.equals(input.reason()))) {
            // A conversation's messages are reported as the publication's (Q82).
            ctx.reject(new Violation("subject", ReportCodes.SUBJECT, "A conversation is reported with its publication",
                Map.of()));
            return;
        }
        if (input.ofSponsor() && first(ctx, MINE_OF_SPONSOR) != null) {
            ctx.reject(new Violation("publicationId", ReportCodes.SPONSOR_ALREADY_REPORTED, "The caller's report of "
                + "this Sponsor is still open", Map.of()));
            return;
        }
        if (!input.ofSponsor() && first(ctx, MINE) != null) {
            ctx.reject(new Violation("publicationId", ReportCodes.ALREADY_REPORTED, "The caller's report of this "
                + "publication is still open", Map.of()));
            return;
        }
        if (list(ctx, RECENT).size() >= QbReports.DAILY_LIMIT) {
            ctx.reject(new Violation("publicationId", ReportCodes.DAILY_LIMIT, "The caller made "
                + QbReports.DAILY_LIMIT + " reports in a day", Map.of("limit", QbReports.DAILY_LIMIT)));
            return;
        }
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("publicationId", input.publicationId());
        values.put(PublisherKind.KIND_FIELD, card.get("publisherKind"));
        values.put(PublisherKind.ID_FIELD, card.get("publisherId"));
        values.put("reporterId", ctx.request().actorId());
        values.put("subject", input.subjectOrDefault());
        values.put("reason", input.reason());
        values.put("note", input.note() == null || input.note().isBlank() ? null : input.note().strip());
        values.put("conversationId", conversation == null ? null : String.valueOf(conversation.id()));
        values.put("status", QbReports.OPEN);
        values.put("createdAt", ctx.opTime());
        Object id = ctx.changes().insert(QbReports.REPORT, values);
        ctx.put(FIRST_OPEN, first(ctx, OPEN_REPORTS) == null);
        ctx.put(OUTPUT, new SubmitOutput(String.valueOf(id)));
    }

    private static TaskSpec task(ProcessContext ctx, String permission) {
        EntityInstance card = first(ctx, CARD);
        Map<String, String> params = new LinkedHashMap<>();
        params.put("publication", String.valueOf((Object) card.get("name")));
        return TaskSpec.forPermission(QbReports.TASK_TYPE, "task.qb.report", params, permission)
            .about(QbPublications.PUBLICATION, input(ctx).publicationId().toString())
            .source(QbReports.taskSource(input(ctx).publicationId()));
    }

    // ---- resolve ---------------------------------------------------------------------------------------------------

    public static ProcessDefinition<ResolveInput, ResolveOutput, ProcessContext> resolve() {
        return resolve(RESOLVE, false);
    }

    public static ProcessDefinition<ResolveInput, ResolveOutput, ProcessContext> operatorResolve() {
        return resolve(OPERATOR_RESOLVE, true);
    }

    private static ProcessDefinition<ResolveInput, ResolveOutput, ProcessContext> resolve(String name,
        boolean operator) {
        return ProcessDefinition.define(name, 1, ResolveInput.class, ResolveOutput.class, ProcessContext.class,
            pb -> {
                pb.description(operator ? "Closes the open reports of a publication of a sponsor the operator looks "
                        + "after: dismissed or acted on." : "Closes the open reports of a publication: dismissed or "
                        + "acted on.")
                    .permissions(operator ? QbPermissions.OPERATOR_USE : QbPermissions.ADMIN_CONTENT_WRITE)
                    .requiresMfa(MfaRequirement.ALWAYS)
                    .requiresVerifiedEmail()
                    .contextFactory((start, input) -> {
                        ProcessContext ctx = new ProcessContext(start);
                        ctx.put(INPUT, input);
                        return ctx;
                    })
                    .outputMapper(ctx -> ctx.get(OUTPUT, ResolveOutput.class));
                if (operator) {
                    // F-ban-coverage: a banned member's still valid token is refused before anything else.
                    CallerChecks.refuseBanned(pb);
                    OperatorChecks.member(pb);
                }
                pb.step("Take the publication's turn", HoldLock.<ProcessContext>exclusive(
                        ctx -> QbReports.lockName(resolveInput(ctx).publicationId())))
                    .step("Load its open reports", QueryEntities.<ProcessContext>of(QbReports.DEFAULT_DATASET,
                        ctx -> EntityQuery.builder().where(new QueryPredicate.And(List.of(
                            new QueryPredicate.Eq("publicationId", resolveInput(ctx).publicationId()),
                            new QueryPredicate.Eq("status", QbReports.OPEN)))).limit(Integer.MAX_VALUE).build(),
                        OPEN_REPORTS));
                if (operator) {
                    // Q59c-2: only a publication of a sponsor the caller's operator looks after (the dataset's scope
                    // hides the others' reports already; this refuses with the operators' own answer).
                    OperatorChecks.ownSponsor(pb, ctx -> {
                        EntityInstance report = first(ctx, OPEN_REPORTS);
                        return report == null ? null : report.get(PublisherKind.ID_FIELD);
                    });
                }
                pb.compute("Close them", (metadata, ctx) -> resolve(ctx))
                    .step("Close the reviewers' tasks", CloseTasks.<ProcessContext>done(
                        ctx -> QbReports.taskSource(resolveInput(ctx).publicationId())));
            });
    }

    static void resolve(ProcessContext ctx) {
        ResolveInput input = resolveInput(ctx);
        if (!QbReports.OUTCOMES.contains(input.outcome())) {
            ctx.reject(new Violation("outcome", ReportCodes.OUTCOME, "Unknown outcome " + input.outcome(), Map.of()));
            return;
        }
        List<EntityInstance> open = list(ctx, OPEN_REPORTS);
        if (open.isEmpty()) {
            throw new EntityNotFoundException(QbReports.REPORT + " of " + input.publicationId() + " not found");
        }
        Instant now = ctx.opTime();
        String resolution = input.resolution() == null || input.resolution().isBlank() ? null
            : input.resolution().strip();
        for (EntityInstance report : open) {
            Map<String, Object> values = new LinkedHashMap<>();
            values.put("status", input.outcome());
            values.put("resolvedAt", now);
            values.put("resolvedBy", ctx.request().actorId());
            values.put("resolution", resolution);
            ctx.changes().update(QbReports.REPORT, report.id(), report.version(), values);
        }
        ctx.put(OUTPUT, new ResolveOutput(open.size()));
    }

    // ---- shared ----------------------------------------------------------------------------------------------------

    private static SubmitInput input(ProcessContext ctx) {
        return ctx.get(INPUT, SubmitInput.class);
    }

    private static ResolveInput resolveInput(ProcessContext ctx) {
        return ctx.get(INPUT, ResolveInput.class);
    }

    @SuppressWarnings("unchecked")
    static List<EntityInstance> list(ProcessContext ctx, String key) {
        Object value = ctx.contains(key) ? ctx.get(key) : null;
        return value == null ? List.of() : (List<EntityInstance>) value;
    }

    static EntityInstance first(ProcessContext ctx, String key) {
        List<EntityInstance> found = list(ctx, key);
        return found.isEmpty() ? null : found.getFirst();
    }
}
