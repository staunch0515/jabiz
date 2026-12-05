package com.jabiz.quizbuks.achievement;

import com.jabiz.approval.ApprovalSubject;
import com.jabiz.entity.Violation;
import com.jabiz.event.DomainEvent;
import com.jabiz.param.ParamValues;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.identity.CallerChecks;
import com.jabiz.quizbuks.operator.OperatorChecks;
import com.jabiz.quizbuks.operator.QbOperators;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.quizbuks.setup.ReviewCodes;
import com.jabiz.quizbuks.tree.QbTrees;
import com.jabiz.quizbuks.tree.TreeApprovals;
import com.jabiz.quizbuks.tree.TreeProcesses;
import com.jabiz.runtime.BusinessRuleViolationException;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.EntityNotFoundException;
import com.jabiz.runtime.approval.ApprovalCase;
import com.jabiz.runtime.approval.ApprovalEntities;
import com.jabiz.runtime.approval.ApprovalOutcome;
import com.jabiz.runtime.approval.RequireApproval;
import com.jabiz.runtime.process.steps.HoldLock;
import com.jabiz.runtime.process.steps.LoadParams;
import com.jabiz.runtime.process.steps.PublishEvent;
import com.jabiz.runtime.process.steps.QueryEntities;
import com.jabiz.runtime.process.steps.SaveChanges;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * Revoking a person's achievement by hand (Q118d-2, docs/quizbuks/plans/impl/Q118d-2.md §2.2; decision B: as revoking
 * a lit node, {@code tree.TreeRevocations}). {@value #REVOKE} records a request with its reason, for one award not
 * revoked: by a member of the owner's operator for their Sponsors' achievements, by the platform for any (the official
 * Sponsor's, {@code qb.achievement.official-owner}, are the platform's only), and asks another member, or another
 * administrator, to approve it (subject {@value #SUBJECT}, rule {@value #RULE} proposed by {@code QB_SETUP}). Nothing is
 * revoked before the approval: {@value #APPROVAL_RESULT} (run as the system for both approval events) writes the
 * {@code MANUAL} revocation under the subject's lighting lock (the lock every award is written under) and tells the
 * person ({@value #REVOKED_EVENT}); a rejection keeps the award and records the reviewer's reason. A manual revocation
 * bars the person from the achievement for good ({@link AchievementBars}, decision C); lifting a bar is not done here.
 */
public final class AchievementRevocations {

    public static final String REVOKE = "QB_ACHIEVEMENT_REVOKE";
    public static final String APPROVAL_RESULT = "QB_ACHIEVEMENT_REVOKE_APPROVAL_RESULT";
    /** The approval subject; its name in each language is the message {@code approval.subject.qb.achievement-award}. */
    public static final String SUBJECT = "qb.achievement-award";
    public static final String RULE = "qb.achievement.revoke.review";
    /** An award revoked by hand: the person's message. */
    public static final String REVOKED_EVENT = "qb.achievement.revoked";

    static final String INPUT = "achievementRevoke.input";
    static final String OUTPUT = "achievementRevoke.output";
    static final String AWARD = "achievementRevoke.award";
    static final String REVOKED = "achievementRevoke.revocation";
    static final String OPEN = "achievementRevoke.open";
    static final String RULES = "achievementRevoke.rules";
    static final String PARAMS = "achievementRevoke.params";
    static final String ASSIGNMENT = "achievementRevoke.assignment";
    static final String NEW_ID = "achievementRevoke.newId";
    static final String ROW = "achievementRevoke.row";
    static final String APPROVAL = "achievementRevoke.approval";
    static final String FOUND = "achievementRevoke.found";
    static final String REQUEST = "achievementRevoke.request";
    static final String DECIDED = "achievementRevoke.decided";

    private AchievementRevocations() {}

    /**
     * @param awardId the award to revoke (one of {@code QbAchievementAward})
     * @param reason  why, as the person will read it
     */
    public record RevokeInput(@NotBlank @Size(max = QbAchievements.ID_LENGTH) String awardId,
        @NotBlank @Size(max = QbAchievements.REASON_LENGTH) String reason) {}

    /** The request and its state: {@code REVIEW} until decided, then {@code REVOKED} or {@code REJECTED}. */
    public record RevokeOutput(String requestId, String awardId, String status, String approvalRequestId) {}

    static ApprovalSubject subject() {
        return ApprovalSubject.define(SUBJECT, s -> s.entity(QbAchievements.REVOKE_REQUEST).bool("revoke"));
    }

    // ---- the request -----------------------------------------------------------------------------------------------

    public static ProcessDefinition<RevokeInput, RevokeOutput, ProcessContext> revoke() {
        return ProcessDefinition.define(REVOKE, 1, RevokeInput.class, RevokeOutput.class, ProcessContext.class, pb -> {
            pb.description("Asks another member to approve revoking an achievement a person got; nothing is revoked "
                    + "before it, and once revoked the person never gets it again.")
                .permissions(QbPermissions.TREE_LIT_REVOKE)
                .requiresVerifiedEmail()
                .contextFactory((start, input) -> {
                    ProcessContext ctx = new ProcessContext(start);
                    ctx.put(INPUT, input);
                    return ctx;
                })
                .outputMapper(ctx -> ctx.get(OUTPUT, RevokeOutput.class));
            CallerChecks.refuseBanned(pb);
            OperatorChecks.memberWhenScoped(pb);
            pb.step("Load the official Sponsor", LoadParams.<ProcessContext>optional(ProcessContext::opTime, PARAMS,
                    QbParams.ACHIEVEMENT_OFFICIAL_OWNER))
                .step("Load the award, its revocation and requests", QueryEntities.<ProcessContext>all(
                    QueryEntities.query(QbAchievements.defaultDataset(QbAchievements.AWARD), ctx -> EntityQuery
                        .builder().where(new QueryPredicate.In("awardId", uuids(input(ctx).awardId()))).limit(1)
                        .build(), AWARD),
                    QueryEntities.query(QbAchievements.defaultDataset(QbAchievements.AWARD_REVOCATION),
                        ctx -> byId("awardId", input(ctx).awardId()), REVOKED),
                    QueryEntities.query(QbAchievements.defaultDataset(QbAchievements.REVOKE_REQUEST), ctx -> EntityQuery
                        .builder().where(new QueryPredicate.And(List.of(
                            new QueryPredicate.In("awardId", List.of(input(ctx).awardId())),
                            new QueryPredicate.Eq("status", QbAchievements.REVOKE_REVIEW)))).limit(1).build(), OPEN),
                    QueryEntities.query(ApprovalEntities.RULE_DATASET, ctx -> EntityQuery.builder()
                        .where(new QueryPredicate.And(List.of(
                            new QueryPredicate.Eq("subject", SUBJECT),
                            new QueryPredicate.Eq("enabled", true)))).limit(1).build(), RULES)))
                .step("Load the owner's operator", QueryEntities.<ProcessContext>of(
                    QbOperators.defaultDataset(QbOperators.ASSIGNMENT), ctx -> {
                        EntityInstance award = first(ctx, AWARD);
                        return EntityQuery.builder().where(new QueryPredicate.In("userId", award == null
                            ? List.of() : List.of((Object) String.valueOf((Object) award.get("ownerId")))))
                            .limit(1).build();
                    }, ASSIGNMENT))
                .compute("Check the request", (metadata, ctx) -> check(ctx))
                .compute("Record the request", (metadata, ctx) -> insert(ctx))
                // Written first, so that the approval names it and binds what is stored.
                .step("Save the request", SaveChanges.now())
                .step("Read the request", QueryEntities.<ProcessContext>of(
                    QbAchievements.defaultDataset(QbAchievements.REVOKE_REQUEST), ctx -> byId("requestId",
                        ctx.get(NEW_ID, String.class)), ROW))
                .step("Ask for another member's approval", RequireApproval.<ProcessContext>of(SUBJECT,
                    ctx -> approvalCase(first(ctx, ROW)), APPROVAL))
                .compute("Wait for the approval", (metadata, ctx) -> waitForApproval(ctx));
        });
    }

    /** The official Sponsor's user id; none while the parameter is unset. */
    private static String officialOwner(ProcessContext ctx) {
        ParamValues params = ctx.contains(PARAMS) ? ctx.get(PARAMS, ParamValues.class) : null;
        Object value = params == null ? null : params.find(QbParams.ACHIEVEMENT_OFFICIAL_OWNER, Object.class)
            .orElse(null);
        return value == null || value.toString().isBlank() ? null : value.toString().strip();
    }

    /**
     * The operator whose members handle the award: the owner's; none for the official Sponsor's (the platform's, as a
     * platform map's lighting).
     */
    static String operatorOf(EntityInstance award, EntityInstance assignment, String officialOwner) {
        if (Objects.equals(String.valueOf((Object) award.get("ownerId")), officialOwner)) {
            return null;
        }
        return assignment == null ? null : String.valueOf((Object) assignment.get("operatorId"));
    }

    static void check(ProcessContext ctx) {
        EntityInstance award = first(ctx, AWARD);
        if (award == null) {
            throw new EntityNotFoundException(QbAchievements.AWARD + " " + input(ctx).awardId() + " not found");
        }
        String operator = operatorOf(award, first(ctx, ASSIGNMENT), officialOwner(ctx));
        com.jabiz.context.EntryScope scope = ctx.request().entryScope();
        if (scope != null && scope.is(QbOperators.SCOPE) && !Objects.equals(operator, scope.value())) {
            // An operator's member handles only their own Sponsors' achievements; the platform's are its own.
            throw new EntityNotFoundException(QbAchievements.AWARD + " " + input(ctx).awardId() + " not found");
        }
        List<Violation> problems = new ArrayList<>();
        if (first(ctx, REVOKED) != null) {
            problems.add(new Violation("awardId", AchievementCodes.ALREADY_REVOKED, "The award is revoked already",
                Map.of()));
        }
        if (first(ctx, OPEN) != null) {
            problems.add(new Violation("awardId", AchievementCodes.REVOKE_PENDING,
                "A request to revoke it is in review", Map.of()));
        }
        if (Objects.equals(String.valueOf((Object) award.get("subjectId")), String.valueOf(
            (Object) ctx.request().actorId()))) {
            problems.add(new Violation("awardId", AchievementCodes.REVOKE_OWN,
                "One's own achievement is revoked by others", Map.of()));
        }
        if (first(ctx, RULES) == null) {
            problems.add(noReview());
        }
        if (!problems.isEmpty()) {
            throw new BusinessRuleViolationException(problems);
        }
    }

    private static Violation noReview() {
        return new Violation(null, ReviewCodes.REVIEW_NOT_CONFIGURED, "No approval rule asks for a second person on "
            + "revoking achievements", Map.of("subject", SUBJECT));
    }

    static void insert(ProcessContext ctx) {
        EntityInstance award = first(ctx, AWARD);
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("awardId", String.valueOf(award.id()));
        values.put("achievementId", award.get("achievementId"));
        values.put("ownerId", award.get("ownerId"));
        values.put("subjectKind", award.get("subjectKind"));
        values.put("subjectId", award.get("subjectId"));
        values.put("operatorId", operatorOf(award, first(ctx, ASSIGNMENT), officialOwner(ctx)));
        values.put("reason", input(ctx).reason().strip());
        values.put("status", QbAchievements.REVOKE_REVIEW);
        values.put("requestedBy", ctx.request().actorId());
        values.put("requestedAt", ctx.opTime());
        ctx.put(NEW_ID, String.valueOf(ctx.changes().insert(QbAchievements.REVOKE_REQUEST, values)));
    }

    static void waitForApproval(ProcessContext ctx) {
        ApprovalOutcome approval = ctx.get(APPROVAL, ApprovalOutcome.class);
        if (approval == null || approval.status() != ApprovalOutcome.Status.PENDING) {
            // The rule's condition was changed so that it no longer applies: never done by one person.
            throw new BusinessRuleViolationException(List.of(noReview()));
        }
        EntityInstance row = first(ctx, ROW);
        ctx.changes().update(QbAchievements.REVOKE_REQUEST, row.id(), row.version(), Map.of("approvalRequestId",
            approval.requestId()));
        ctx.put(OUTPUT, new RevokeOutput(String.valueOf(row.id()), (String) row.get("awardId"),
            QbAchievements.REVOKE_REVIEW, approval.requestId()));
    }

    /** The case: the content approved, from the stored request; in the operator's scope when it has one. */
    static ApprovalCase approvalCase(EntityInstance row) {
        Map<String, Object> facts = new LinkedHashMap<>();
        facts.put("revoke", true);
        Map<String, Object> content = new LinkedHashMap<>();
        content.put("requestId", String.valueOf(row.id()));
        content.put("awardId", row.get("awardId"));
        content.put("achievementId", row.get("achievementId"));
        content.put("ownerId", row.get("ownerId"));
        content.put("subjectKind", row.get("subjectKind"));
        content.put("subjectId", row.get("subjectId"));
        content.put("reason", row.get("reason"));
        ApprovalCase review = ApprovalCase.of(String.valueOf(row.id()), facts, content)
            .preparedBy(row.get("requestedBy")).reference((String) row.get("achievementId"));
        Object operator = row.get("operatorId");
        return operator == null ? review : review.scope(QbOperators.SCOPE, String.valueOf(operator));
    }

    // ---- the approval -----------------------------------------------------------------------------------------------

    public static ProcessDefinition<TreeProcesses.ApprovalResultInput, RevokeOutput, ProcessContext> approvalResult() {
        return ProcessDefinition.define(APPROVAL_RESULT, 1, TreeProcesses.ApprovalResultInput.class,
            RevokeOutput.class, ProcessContext.class, pb -> pb
                .description("Revokes the achievement once another member approved the request, barring it for good, "
                    + "or keeps it when they rejected it.")
                .permissions(QbPermissions.TREE_SYSTEM)
                .internal()
                .contextFactory((start, input) -> {
                    ProcessContext ctx = new ProcessContext(start);
                    ctx.put(INPUT, input);
                    return ctx;
                })
                .outputMapper(ctx -> ctx.contains(OUTPUT) ? ctx.get(OUTPUT, RevokeOutput.class)
                    : new RevokeOutput(null, null, null, null))
                // Events of other subjects name no request: they find nothing and lock nothing.
                .step("Find the request", QueryEntities.<ProcessContext>of(
                    QbAchievements.defaultDataset(QbAchievements.REVOKE_REQUEST), ctx -> byId("requestId",
                        SUBJECT.equals(result(ctx).subject()) ? result(ctx).entityId() : null), FOUND))
                // The lock every award of the subject is written under (QB_ACHIEVEMENT_EVALUATE, QB_TREE_EVALUATE).
                .step("Lock the subject's lighting", HoldLock.<ProcessContext>exclusive(ctx -> {
                    EntityInstance found = first(ctx, FOUND);
                    return found == null ? null : QbTrees.litLockName(String.valueOf((Object) found.get(
                        "subjectKind")), found.get("subjectId"));
                }))
                .step("Read the request, the revocation and the approval", QueryEntities.<ProcessContext>all(
                    QueryEntities.query(QbAchievements.defaultDataset(QbAchievements.REVOKE_REQUEST),
                        ctx -> byId("requestId", first(ctx, FOUND) == null ? null
                            : String.valueOf(first(ctx, FOUND).id())), ROW),
                    QueryEntities.query(QbAchievements.defaultDataset(QbAchievements.AWARD_REVOCATION),
                        ctx -> byId("awardId", first(ctx, FOUND) == null ? null : first(ctx, FOUND).get("awardId")),
                        REVOKED),
                    QueryEntities.query(ApprovalEntities.REQUEST_DATASET, ctx -> EntityQuery.builder()
                        .where(new QueryPredicate.In("requestId", foundRequest(ctx))).limit(1).build(), REQUEST)))
                .step("Check the approval", RequireApproval.<ProcessContext>when(
                    ctx -> ownRequest(ctx) && ApprovalEntities.APPROVED.equals(result(ctx).status()), SUBJECT,
                    ctx -> approvalCase(first(ctx, ROW)).preparedBy(result(ctx).preparerId()), APPROVAL))
                .compute("Decide", (metadata, ctx) -> decided(ctx))
                .step("Tell the person", PublishEvent.<ProcessContext>when(
                    ctx -> QbAchievements.REVOKE_DONE.equals(ctx.contains(DECIDED) ? ctx.get(DECIDED) : null),
                    REVOKED_EVENT, AchievementRevocations::revokedPayload)));
    }

    private static TreeProcesses.ApprovalResultInput result(ProcessContext ctx) {
        return ctx.get(INPUT, TreeProcesses.ApprovalResultInput.class);
    }

    /** The approval request named by the event, when the lookup found a request in review for it. */
    private static List<Object> foundRequest(ProcessContext ctx) {
        EntityInstance found = first(ctx, FOUND);
        String requestId = result(ctx).requestId();
        return found != null && requestId != null && requestId.equals(found.get("approvalRequestId"))
            ? new ArrayList<>(List.of(requestId)) : new ArrayList<>();
    }

    private static boolean ownRequest(ProcessContext ctx) {
        EntityInstance row = first(ctx, ROW);
        String requestId = result(ctx).requestId();
        return row != null && QbAchievements.REVOKE_REVIEW.equals(row.get("status")) && requestId != null
            && requestId.equals(row.get("approvalRequestId"));
    }

    static void decided(ProcessContext ctx) {
        if (!ownRequest(ctx)) {
            return;
        }
        EntityInstance row = first(ctx, ROW);
        TreeProcesses.ApprovalResultInput input = result(ctx);
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("decidedAt", ctx.opTime());
        String status;
        if (ApprovalEntities.APPROVED.equals(input.status())) {
            ApprovalOutcome approval = ctx.get(APPROVAL, ApprovalOutcome.class);
            if (approval == null || approval.status() != ApprovalOutcome.Status.APPROVED
                || !input.requestId().equals(approval.requestId())) {
                return;
            }
            // Revoked meanwhile with its lit record (LIT; an award is revoked once): nothing more to write, and no bar
            // (known limit, the PR's notes: the request stands as done).
            if (first(ctx, REVOKED) == null) {
                Map<String, Object> revocation = new LinkedHashMap<>();
                revocation.put("awardId", row.get("awardId"));
                revocation.put("subjectKind", row.get("subjectKind"));
                revocation.put("subjectId", row.get("subjectId"));
                revocation.put("reason", row.get("reason"));
                revocation.put("revokedAt", ctx.opTime());
                revocation.put("kind", QbAchievements.MANUAL);
                revocation.put("achievementId", row.get("achievementId"));
                revocation.put("requestId", String.valueOf(row.id()));
                ctx.changes().insert(QbAchievements.AWARD_REVOCATION, revocation);
            }
            status = QbAchievements.REVOKE_DONE;
        } else if (ApprovalEntities.REJECTED.equals(input.status())) {
            status = QbAchievements.REVOKE_REJECTED;
            values.put("rejectReason", input.reason());
        } else {
            return;
        }
        values.put("status", status);
        ctx.changes().update(QbAchievements.REVOKE_REQUEST, row.id(), row.version(), values);
        ctx.put(DECIDED, status);
        ctx.put(OUTPUT, new RevokeOutput(String.valueOf(row.id()), (String) row.get("awardId"), status,
            input.requestId()));
    }

    private static Map<String, Object> revokedPayload(ProcessContext ctx) {
        EntityInstance row = first(ctx, ROW);
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("requestId", String.valueOf(row.id()));
        payload.put("awardId", row.get("awardId"));
        payload.put("achievementId", row.get("achievementId"));
        payload.put("ownerId", row.get("ownerId"));
        payload.put("subjectKind", row.get("subjectKind"));
        payload.put("userId", row.get("subjectId"));
        return payload;
    }

    static TreeProcesses.ApprovalResultInput resultInput(DomainEvent event) {
        return TreeApprovals.resultInput(event);
    }

    private static RevokeInput input(ProcessContext ctx) {
        return ctx.get(INPUT, RevokeInput.class);
    }

    /** The award's key, a UUID; none for text that is not one (nothing is found). */
    private static List<Object> uuids(String id) {
        try {
            return id == null ? List.of() : List.of(java.util.UUID.fromString(id.strip()));
        } catch (IllegalArgumentException e) {
            return List.of();
        }
    }

    private static EntityQuery byId(String field, Object id) {
        return EntityQuery.builder().where(new QueryPredicate.In(field, id == null ? List.of()
            : List.of((Object) String.valueOf(id)))).limit(1).build();
    }

    @SuppressWarnings("unchecked")
    private static EntityInstance first(ProcessContext ctx, String key) {
        List<EntityInstance> found = ctx.contains(key) ? (List<EntityInstance>) ctx.get(key) : null;
        return found == null || found.isEmpty() ? null : found.get(0);
    }
}
