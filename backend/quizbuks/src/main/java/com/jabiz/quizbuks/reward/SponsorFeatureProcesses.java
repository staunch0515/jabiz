package com.jabiz.quizbuks.reward;

import com.jabiz.entity.Violation;
import com.jabiz.event.DomainEvent;
import com.jabiz.param.ParamValues;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.identity.AccountEditing;
import com.jabiz.quizbuks.identity.CallerChecks;
import com.jabiz.quizbuks.identity.QbAccounts;
import com.jabiz.quizbuks.identity.SponsorStatus;
import com.jabiz.quizbuks.operator.OperatorChecks;
import com.jabiz.quizbuks.operator.QbOperators;
import com.jabiz.quizbuks.publishing.QbPublications;
import com.jabiz.quizbuks.publishing.RewardMethod;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.quizbuks.setup.ReviewCodes;
import com.jabiz.runtime.BusinessRuleViolationException;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.EntityNotFoundException;
import com.jabiz.runtime.approval.ApprovalCase;
import com.jabiz.runtime.approval.ApprovalEntities;
import com.jabiz.runtime.approval.ApprovalOutcome;
import com.jabiz.runtime.approval.ApprovalProcesses;
import com.jabiz.runtime.approval.RequireApproval;
import com.jabiz.runtime.process.steps.HoldLock;
import com.jabiz.runtime.process.steps.LoadParams;
import com.jabiz.runtime.process.steps.PublishEvent;
import com.jabiz.runtime.process.steps.QueryEntities;
import com.jabiz.runtime.process.steps.SaveChanges;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Q125 (the requester 2026-12-13): a Sponsor applies for a reward method or feature and their operator opens it, or
 * sends it back with a reason the Sponsor reads and is mailed; they may apply again. No lit node opens anything any
 * more.
 * <ul>
 *   <li>{@value #APPLY}: the Sponsor applies (an approved Sponsor's, one application per item at a time, not for a
 *       method the default or their own setting gives them already: Q125b; open cash again to change its limit, the
 *       item staying open: Q125b2); the review is their operator's
 *       ({@code qb.sponsor-feature}, the rule {@value SponsorFeatureApprovals#RULE});</li>
 *   <li>{@value #LIMIT_SET}: the operator's member reviewing an application for cash sets the most one attempt may win
 *       in cash and asks for the review again with it (Q125b), so that the approval binds the limit; on open cash
 *       whose Sponsor applied again to change it (Q125b2) it proposes the new limit, the one in force staying until
 *       the change is approved;</li>
 *   <li>{@value #APPROVAL_RESULT}: run for the approval events, as the system: opens the item, or records the reason,
 *       when the row's own request was decided and the row still hashes as reviewed;</li>
 *   <li>{@value #CARRY}: the one-time carry-over (decision 3): what a Sponsor there was when V174 went in could use
 *       then is opened ({@link QbSponsorFeatures#CARRIED}); an item of the job {@value #CARRY_JOB}.</li>
 * </ul>
 * Every write takes the Sponsor's account lock first.
 */
public final class SponsorFeatureProcesses {

    public static final String APPLY = "QB_SPONSOR_FEATURE_APPLY";
    public static final String LIMIT_SET = "QB_SPONSOR_FEATURE_LIMIT_SET";
    public static final String APPROVAL_RESULT = "QB_SPONSOR_FEATURE_APPROVAL_RESULT";
    public static final String CARRY = "QB_SPONSOR_FEATURE_CARRY";

    /**
     * An application was decided: {@code featureRowId}, and {@code change} {@value #CASH_LIMIT_CHANGE} for a change of
     * open cash's limit (Q125b2; empty otherwise). The mail's consumer reads the row again.
     */
    public static final String DECIDED_EVENT = "qb.sponsor-feature.decided";
    public static final String CASH_LIMIT_CHANGE = "CASH_LIMIT";

    /** Every minute, until every Sponsor of the cohort is carried (then it finds nothing). */
    public static final String CARRY_JOB = "qb.sponsor-feature-carry";
    public static final String CARRY_CRON = "0 * * * * *";
    public static final String CARRY_DUE_TEMPLATE = "qb.system.sponsor-feature-carry-due";

    /**
     * @param feature   one of {@link QbSponsorFeatures#FEATURES}
     * @param note      what the Sponsor tells their operator (optional)
     * @param rulesRead the Sponsor ticked that they read the item's rules (required, but not to change open cash's
     *                  limit: its rules were read when it was applied for, board S32b)
     * @param wantedCashLimit to change open cash's limit (Q125b2): what the Sponsor would like, in Kudos (optional,
     *                  whole, positive); the operator decides the limit
     */
    public record ApplyInput(@NotBlank @Size(max = 24) String feature,
        @Size(max = QbSponsorFeatures.NOTE_LENGTH) String note, boolean rulesRead, BigDecimal wantedCashLimit) {}

    /** @param cashLimit the most one attempt may win in cash, in Kudos (whole, positive) */
    public record LimitInput(@NotBlank @Size(max = 36) String featureRowId, @NotNull BigDecimal cashLimit) {}

    /** Input of {@value #APPROVAL_RESULT}, from an approval event of any subject. */
    public record ApprovalResultInput(@NotBlank String subject, @NotBlank String entityId, @NotBlank String status,
        String requestId, String preparerId) {}

    /** @param features the items to open, comma separated (from the job's template) */
    public record CarryInput(@NotBlank @Size(max = 128) String userId, @Size(max = 200) String features) {}

    public record FeatureOutput(String featureRowId, String feature, String status, String approvalRequestId) {}

    public record CarryOutput(String userId, int carried) {}

    static final String INPUT = "input";
    static final String OUTPUT = "output";
    static final String ROW = "row";
    static final String SPONSOR = "sponsor";
    static final String ASSIGNMENT = "assignment";
    static final String RULES = "rules";
    static final String APPROVAL = "approval";
    static final String NEW_ID = "newId";
    static final String FOUND = "found";
    static final String REQUEST = "request";
    static final String DECISIONS = "decisions";
    static final String DECIDED = "decided";
    /** The limit in force before the decision (empty: none), for the mail of a changed limit (board S32b). */
    static final String PREVIOUS_LIMIT = "previousLimit";
    static final String CARRY_ROW = "carryRow";
    static final String ROWS = "rows";
    static final String OWN_METHODS = "ownMethods";
    static final String PARAMS = "params";

    private SponsorFeatureProcesses() {}

    // ---- apply -----------------------------------------------------------------------------------------------------

    /**
     * @param firstLaunch whether the system proposes the first launch's values (production, staging; F-F10a): the
     *                    default methods not there then give none, as the publishing processes read them
     */
    public static ProcessDefinition<ApplyInput, FeatureOutput, ProcessContext> apply(boolean firstLaunch) {
        return ProcessDefinition.define(APPLY, 1, ApplyInput.class, FeatureOutput.class, ProcessContext.class, pb -> {
            pb.description("Applies for a reward method or feature; the Sponsor's operator reviews it.")
                .permissions(QbPermissions.SPONSOR_ME)
                .requiresVerifiedEmail()
                .contextFactory((start, input) -> context(start, input))
                .outputMapper(ctx -> ctx.get(OUTPUT, FeatureOutput.class));
            CallerChecks.refuseBanned(pb);
            pb.step("Lock the account", HoldLock.<ProcessContext>exclusive(
                ctx -> QbAccounts.lockName(ctx.request().actorId())));
            pb.step("Load the row, the onboarding, the operator and the review rule", QueryEntities.<ProcessContext>all(
                QueryEntities.query(QbSponsorFeatures.DEFAULT_DATASET, ctx -> own(ctx.request().actorId(),
                    applyInput(ctx).feature()), ROW),
                QueryEntities.query(QbAccounts.defaultDataset(QbAccounts.SPONSOR),
                    ctx -> byField("userId", ctx.request().actorId()), SPONSOR),
                QueryEntities.query(QbOperators.defaultDataset(QbOperators.ASSIGNMENT),
                    ctx -> byField("userId", ctx.request().actorId()), ASSIGNMENT),
                QueryEntities.query(ApprovalEntities.RULE_DATASET, ctx -> EntityQuery.builder()
                    .where(new QueryPredicate.And(List.of(
                        new QueryPredicate.Eq("subject", SponsorFeatureApprovals.SUBJECT),
                        new QueryPredicate.Eq("enabled", true)))).limit(1).build(), RULES),
                // The carry-over first: applying before it could hold back an item the Sponsor already uses.
                QueryEntities.query(QbSponsorFeatures.CARRY_DATASET,
                    ctx -> byField("userId", ctx.request().actorId()), CARRY_ROW),
                // Q125b: what the default and the Sponsor's own setting give them needs no application.
                QueryEntities.query(QbPublications.defaultDataset(QbPublications.SPONSOR_METHODS),
                    ctx -> byField("userId", ctx.request().actorId()), OWN_METHODS)));
            pb.step("Load the default methods", LoadParams.<ProcessContext>optional(ProcessContext::opTime, PARAMS,
                QbParams.REWARD_DEFAULT_METHODS));
            pb.compute("Check and record the application", (metadata, ctx) -> applied(ctx, firstLaunch));
            // Written first, so that the approval names the row and binds what is stored.
            pb.step("Save the application", SaveChanges.now());
            pb.step("Read the application", QueryEntities.<ProcessContext>of(QbSponsorFeatures.DEFAULT_DATASET,
                ctx -> byField("featureRowId", ctx.get(NEW_ID, String.class)), ROW));
            pb.step("Ask the operator to review", RequireApproval.<ProcessContext>of(SponsorFeatureApprovals.SUBJECT,
                ctx -> SponsorFeatureApprovals.of(first(ctx, ROW), operatorOf(ctx), reference(ctx)), APPROVAL));
            pb.compute("Wait for the review", (metadata, ctx) -> waiting(ctx));
        });
    }

    static void applied(ProcessContext ctx, boolean firstLaunch) {
        ApplyInput input = applyInput(ctx);
        List<Violation> problems = new ArrayList<>();
        if (!QbSponsorFeatures.FEATURES.contains(input.feature())) {
            problems.add(new Violation("feature", SponsorFeatureCodes.UNKNOWN, "Not an item one applies for: "
                + input.feature(), Map.of("feature", input.feature())));
        }
        EntityInstance sponsor = first(ctx, SPONSOR);
        if (sponsor == null || !SponsorStatus.APPROVED.equals(sponsor.get("reviewStatus"))) {
            problems.add(new Violation(null, SponsorFeatureCodes.NOT_APPROVED, "Only an approved Sponsor applies",
                Map.of()));
        }
        EntityInstance carry = first(ctx, CARRY_ROW);
        if (carry != null && QbSponsorFeatures.CARRY_PENDING.equals(carry.get("status"))) {
            problems.add(new Violation(null, SponsorFeatureCodes.CARRY_PENDING, "What the Sponsor uses now is being "
                + "carried over; apply in a minute", Map.of()));
        }
        EntityInstance row = first(ctx, ROW);
        boolean openAlready = row != null && QbSponsorFeatures.GRANTED.equals(row.get("status"));
        boolean given = givenAlready(ctx, input.feature(), firstLaunch);
        // Q125b2: open cash is applied for again to change its limit (board O2: 「之后要改，发起方再申请」).
        boolean limitChange = openAlready && !given && RewardMethod.SPONSOR_CASH.equals(input.feature());
        if (openAlready && !limitChange || given) {
            problems.add(new Violation("feature", SponsorFeatureCodes.GRANTED, "The item is open already",
                Map.of("feature", input.feature())));
        }
        if (!input.rulesRead() && !limitChange) {
            problems.add(new Violation("rulesRead", SponsorFeatureCodes.RULES_NOT_READ, "The item's rules are read "
                + "before applying", Map.of()));
        }
        BigDecimal wanted = limitChange ? input.wantedCashLimit() : null;
        if (wanted != null && !wholePositive(wanted)) {
            problems.add(new Violation("wantedCashLimit", SponsorFeatureCodes.LIMIT_INVALID, "The cash limit is a "
                + "whole positive number of Kudos", Map.of()));
        }
        if (row != null && (QbSponsorFeatures.PENDING.equals(row.get("status"))
            || limitChange && QbSponsorFeatures.PENDING.equals(row.get("changeStatus")))) {
            problems.add(new Violation("feature", SponsorFeatureCodes.PENDING, "An application for the item is in "
                + "review", Map.of("feature", input.feature())));
        }
        if (first(ctx, RULES) == null) {
            problems.add(noReview());
        }
        if (!problems.isEmpty()) {
            throw new BusinessRuleViolationException(problems);
        }
        Map<String, Object> values = new LinkedHashMap<>();
        if (limitChange) {
            // Cash stays open with the limit in force while the change is reviewed.
            values.put("changeStatus", QbSponsorFeatures.PENDING);
            values.put("requestedCashLimit", wanted == null ? null : wanted.setScale(0));
        } else {
            values.put("status", QbSponsorFeatures.PENDING);
            values.put("source", QbSponsorFeatures.APPLICATION);
            values.put("cashLimit", null);
            values.put("changeStatus", null);
            values.put("requestedCashLimit", null);
            values.put("rulesReadAt", ctx.opTime());
        }
        values.put("proposedCashLimit", null);
        String note = input.note() == null || input.note().isBlank() ? null : input.note().strip();
        values.put("note", note);
        values.put("appliedAt", ctx.opTime());
        values.put("approvalRequestId", null);
        // decidedAt and rejectReason stay: the last decision on the item, which the operator sees (board O2 「上次这一项」);
        // the Sponsor's page shows the reason with REJECTED only.
        if (row == null) {
            values.put("userId", ctx.request().actorId());
            values.put("feature", input.feature());
            values.put("revision", BigDecimal.ONE);
            ctx.put(NEW_ID, String.valueOf(ctx.changes().insert(QbSponsorFeatures.FEATURE, values)));
        } else {
            values.put("revision", BigDecimal.valueOf(AccountEditing.number(row.get("revision")) + 1));
            ctx.changes().update(QbSponsorFeatures.FEATURE, row.id(), row.version(), values);
            ctx.put(NEW_ID, String.valueOf(row.id()));
        }
    }

    /**
     * Whether a reward method is the Sponsor's without an application (Q125b): named by {@code qb.reward.default-methods}
     * (read as the publishing processes read it) or by their own setting. The page shows these as open.
     */
    static boolean givenAlready(ProcessContext ctx, String feature, boolean firstLaunch) {
        if (!RewardMethod.ALL.contains(feature)) {
            return false;
        }
        ParamValues params = ctx.contains(PARAMS) ? ctx.get(PARAMS, ParamValues.class) : null;
        EntityInstance own = first(ctx, OWN_METHODS);
        return RewardMethod.defaultMethods(params, firstLaunch).contains(feature)
            || own != null && RewardMethod.parse(own.get("methods")).contains(feature);
    }

    static void waiting(ProcessContext ctx) {
        ApprovalOutcome approval = ctx.get(APPROVAL, ApprovalOutcome.class);
        if (approval == null || approval.status() != ApprovalOutcome.Status.PENDING) {
            // Nothing is ever opened without the operator's review: a rule that no longer applies refuses.
            throw new BusinessRuleViolationException(List.of(noReview()));
        }
        EntityInstance row = first(ctx, ROW);
        ctx.changes().update(QbSponsorFeatures.FEATURE, row.id(), row.version(),
            Map.of("approvalRequestId", approval.requestId()));
        ctx.put(OUTPUT, new FeatureOutput(String.valueOf(row.id()), row.get("feature"), QbSponsorFeatures.PENDING,
            approval.requestId()));
    }

    private static Violation noReview() {
        return new Violation(null, ReviewCodes.REVIEW_NOT_CONFIGURED, "No approval rule asks the operator to review "
            + "applications for reward methods and features", Map.of("rule", SponsorFeatureApprovals.RULE));
    }

    /** The operator who looks after the Sponsor (every Sponsor has one, F-S1); none only in a broken install. */
    private static String operatorOf(ProcessContext ctx) {
        EntityInstance assignment = first(ctx, ASSIGNMENT);
        return assignment == null ? null : String.valueOf((Object) assignment.get("operatorId"));
    }

    private static String reference(ProcessContext ctx) {
        EntityInstance sponsor = first(ctx, SPONSOR);
        EntityInstance row = first(ctx, ROW);
        return (sponsor == null ? "" : sponsor.get("company") + " · ") + row.get("feature");
    }

    // ---- the operator's cash limit ------------------------------------------------------------------------------------

    public static ProcessDefinition<LimitInput, FeatureOutput, ProcessContext> limitSet() {
        return ProcessDefinition.define(LIMIT_SET, 1, LimitInput.class, FeatureOutput.class, ProcessContext.class,
            pb -> {
                pb.description("Sets the most one attempt may win in cash, on a Sponsor's application for cash in "
                        + "review or their change of open cash's limit; the approval binds it.")
                    .permissions(QbPermissions.REVIEW_SPONSOR)
                    .requiresVerifiedEmail()
                    .contextFactory((start, input) -> context(start, input))
                    .outputMapper(ctx -> ctx.get(OUTPUT, FeatureOutput.class));
                CallerChecks.refuseBanned(pb);
                OperatorChecks.member(pb);
                pb.step("Find the application", QueryEntities.<ProcessContext>of(QbSponsorFeatures.DEFAULT_DATASET,
                    ctx -> byField("featureRowId", ctx.get(INPUT, LimitInput.class).featureRowId()), FOUND));
                pb.step("Lock the Sponsor's account", HoldLock.<ProcessContext>exclusive(ctx -> first(ctx, FOUND)
                    == null ? null : QbAccounts.lockName(first(ctx, FOUND).get("userId"))));
                pb.step("Read the application", QueryEntities.<ProcessContext>of(QbSponsorFeatures.DEFAULT_DATASET,
                    ctx -> byField("featureRowId", ctx.get(INPUT, LimitInput.class).featureRowId()), ROW));
                // Q59c-2: only an application of a Sponsor the caller's operator looks after; any other is not found.
                OperatorChecks.ownSponsor(pb, ctx -> first(ctx, ROW) == null ? null : first(ctx, ROW).get("userId"));
                pb.compute("Set the limit", (metadata, ctx) -> limited(ctx));
                // Q125b: the review is asked again with the limit in it, so that the approval binds it; the request
                // the Sponsor's application made is superseded (an unchanged limit finds the same request).
                pb.step("Save the limit", SaveChanges.now());
                pb.step("Read the application, the Sponsor and the operator", QueryEntities.<ProcessContext>all(
                    QueryEntities.query(QbSponsorFeatures.DEFAULT_DATASET, ctx -> byField("featureRowId",
                        String.valueOf(first(ctx, ROW).id())), ROW),
                    QueryEntities.query(QbAccounts.defaultDataset(QbAccounts.SPONSOR), ctx -> byField("userId",
                        first(ctx, ROW).get("userId")), SPONSOR),
                    QueryEntities.query(QbOperators.defaultDataset(QbOperators.ASSIGNMENT), ctx -> byField("userId",
                        first(ctx, ROW).get("userId")), ASSIGNMENT)));
                pb.step("Ask for the review with the limit", RequireApproval.<ProcessContext>of(
                    SponsorFeatureApprovals.SUBJECT, ctx -> storedCase(ctx).preparedBy(first(ctx, ROW).get("userId")),
                    APPROVAL));
                pb.compute("Wait for the review", (metadata, ctx) -> waiting(ctx));
            });
    }

    /** A whole positive number of Kudos that fits the column (18 digits). */
    static boolean wholePositive(BigDecimal limit) {
        return limit.signum() > 0 && limit.stripTrailingZeros().scale() <= 0 && limit.precision() - limit.scale() <= 18;
    }

    static void limited(ProcessContext ctx) {
        LimitInput input = ctx.get(INPUT, LimitInput.class);
        EntityInstance row = first(ctx, ROW);
        if (row == null) {
            throw new EntityNotFoundException(QbSponsorFeatures.FEATURE + " " + input.featureRowId());
        }
        boolean change = QbSponsorFeatures.GRANTED.equals(row.get("status"))
            && QbSponsorFeatures.PENDING.equals(row.get("changeStatus"));
        if (!RewardMethod.SPONSOR_CASH.equals(row.get("feature"))
            || !QbSponsorFeatures.PENDING.equals(row.get("status")) && !change) {
            throw new BusinessRuleViolationException(List.of(new Violation(null,
                SponsorFeatureCodes.LIMIT_NOT_APPLICABLE, "A cash limit is set on an application for cash in review",
                Map.of("status", String.valueOf((Object) row.get("status"))))));
        }
        BigDecimal limit = input.cashLimit();
        if (!wholePositive(limit)) {
            throw new BusinessRuleViolationException(List.of(new Violation("cashLimit",
                SponsorFeatureCodes.LIMIT_INVALID, "The cash limit is a whole positive number of Kudos", Map.of())));
        }
        // A change of open cash proposes the limit; the one in force stays until the change is approved (Q125b2).
        ctx.changes().update(QbSponsorFeatures.FEATURE, row.id(), row.version(),
            Map.of(change ? "proposedCashLimit" : "cashLimit", limit.setScale(0)));
    }

    // ---- the review's result -----------------------------------------------------------------------------------------

    /**
     * Continues after a review is decided (subscribed to both approval events, run as the system; the permission is
     * granted to no role). Only the row's own request counts: the event must name the request the row, still pending,
     * waits for, and the stored request must be of this subject and row. An approval goes through only when
     * {@link RequireApproval} finds that request approved and bound to the row as stored; a rejection only when the
     * stored request is rejected, with the operator's reason. Anything else changes nothing.
     */
    public static ProcessDefinition<ApprovalResultInput, FeatureOutput, ProcessContext> approvalResult() {
        return ProcessDefinition.define(APPROVAL_RESULT, 1, ApprovalResultInput.class, FeatureOutput.class,
            ProcessContext.class, pb -> {
                pb.description("Opens a Sponsor's reward method or feature, or records why not, after the operator's "
                        + "review.")
                    .permissions(QbPermissions.SPONSOR_SYSTEM)
                    .internal()
                    .contextFactory((start, input) -> context(start, input))
                    .outputMapper(ctx -> ctx.contains(OUTPUT) ? ctx.get(OUTPUT, FeatureOutput.class)
                        : new FeatureOutput(null, null, null, null));
                // Events of other subjects name no row: they find nothing and lock nothing.
                pb.step("Find the application", QueryEntities.<ProcessContext>of(QbSponsorFeatures.DEFAULT_DATASET,
                    ctx -> byField("featureRowId", SponsorFeatureApprovals.SUBJECT.equals(result(ctx).subject())
                        ? result(ctx).entityId() : null), FOUND));
                pb.step("Lock the Sponsor's account", HoldLock.<ProcessContext>exclusive(ctx -> first(ctx, FOUND)
                    == null ? null : QbAccounts.lockName(first(ctx, FOUND).get("userId"))));
                pb.step("Read the application, the onboarding and the operator", QueryEntities.<ProcessContext>all(
                    QueryEntities.query(QbSponsorFeatures.DEFAULT_DATASET, ctx -> byField("featureRowId",
                        first(ctx, FOUND) == null ? null : String.valueOf(first(ctx, FOUND).id())), ROW),
                    QueryEntities.query(QbAccounts.defaultDataset(QbAccounts.SPONSOR), ctx -> byField("userId",
                        first(ctx, FOUND) == null ? null : first(ctx, FOUND).get("userId")), SPONSOR),
                    QueryEntities.query(QbOperators.defaultDataset(QbOperators.ASSIGNMENT), ctx -> byField("userId",
                        first(ctx, FOUND) == null ? null : first(ctx, FOUND).get("userId")), ASSIGNMENT)));
                pb.step("Load the request", QueryEntities.<ProcessContext>of(ApprovalEntities.REQUEST_DATASET,
                    ctx -> EntityQuery.builder().where(new QueryPredicate.In("requestId",
                        ownRequest(ctx) ? AccountEditing.uuids(result(ctx).requestId()) : new ArrayList<>()))
                        .limit(1).build(), REQUEST));
                pb.step("Load the decisions", QueryEntities.<ProcessContext>of(ApprovalEntities.DECISION_DATASET,
                    ctx -> EntityQuery.builder().where(new QueryPredicate.In("requestId",
                        storedRequest(ctx) ? AccountEditing.uuids(result(ctx).requestId()) : new ArrayList<>()))
                        .limit(Integer.MAX_VALUE).build(), DECISIONS));
                pb.step("Check the approval", RequireApproval.<ProcessContext>when(
                    ctx -> boundRequest(ctx) && ApprovalEntities.APPROVED.equals(result(ctx).status()),
                    SponsorFeatureApprovals.SUBJECT, ctx -> storedCase(ctx).preparedBy(result(ctx).preparerId()),
                    APPROVAL));
                pb.compute("Open or send back", (metadata, ctx) -> decided(ctx));
                pb.step("Tell the Sponsor", PublishEvent.<ProcessContext>when(ctx -> ctx.contains(DECIDED),
                    DECIDED_EVENT, ctx -> Map.of("featureRowId", String.valueOf(first(ctx, ROW).id()),
                        "change", ctx.get(DECIDED, String.class),
                        "previousCashLimit", ctx.get(PREVIOUS_LIMIT, String.class))));
            });
    }

    private static ApprovalResultInput result(ProcessContext ctx) {
        return ctx.get(INPUT, ApprovalResultInput.class);
    }

    /** Whether the event is about the request the row, still pending (or its change, Q125b2), waits for. */
    private static boolean ownRequest(ProcessContext ctx) {
        EntityInstance row = first(ctx, ROW);
        return row != null && (QbSponsorFeatures.PENDING.equals(row.get("status")) || changing(row))
            && result(ctx).requestId() != null && result(ctx).requestId().equals(row.get("approvalRequestId"));
    }

    /** Whether the stored request (not the event) is the row's own: of this subject and row. */
    private static boolean storedRequest(ProcessContext ctx) {
        EntityInstance request = first(ctx, REQUEST);
        return ownRequest(ctx) && request != null && SponsorFeatureApprovals.SUBJECT.equals(request.get("subject"))
            && String.valueOf(first(ctx, ROW).id()).equals(request.get("entityId"));
    }

    /** Whether the stored request is bound to the row as stored, which an approval needs. */
    private static boolean boundRequest(ProcessContext ctx) {
        return storedRequest(ctx) && com.jabiz.approval.ContentHash.of(storedCase(ctx).content())
            .equals(String.valueOf((Object) first(ctx, REQUEST).get("contentHash")).strip());
    }

    private static ApprovalCase storedCase(ProcessContext ctx) {
        return SponsorFeatureApprovals.of(first(ctx, ROW), operatorOf(ctx), reference(ctx));
    }

    static void decided(ProcessContext ctx) {
        if (!storedRequest(ctx)) {
            return;
        }
        EntityInstance row = first(ctx, ROW);
        ApprovalResultInput input = result(ctx);
        boolean change = changing(row);
        Map<String, Object> values = new LinkedHashMap<>();
        if (ApprovalEntities.APPROVED.equals(input.status()) && boundRequest(ctx)) {
            ApprovalOutcome approval = ctx.get(APPROVAL, ApprovalOutcome.class);
            if (approval == null || approval.status() != ApprovalOutcome.Status.APPROVED
                || !input.requestId().equals(approval.requestId())) {
                return;
            }
            if (change) {
                // The proposed limit, as the approver saw it, replaces the one in force (none proposed: unchanged).
                Object proposed = row.get("proposedCashLimit");
                values.put("cashLimit", proposed == null ? row.get("cashLimit") : proposed);
                if (proposed != null) {
                    values.put("cashLimitSetAt", ctx.opTime());
                }
                values.put("proposedCashLimit", null);
                values.put("requestedCashLimit", null);
                values.put("changeStatus", null);
            } else {
                values.put("status", QbSponsorFeatures.GRANTED);
                if (row.get("cashLimit") != null) {
                    values.put("cashLimitSetAt", ctx.opTime());
                }
            }
            values.put("rejectReason", null);
        } else if (ApprovalEntities.REJECTED.equals(input.status())
            && ApprovalEntities.REJECTED.equals(first(ctx, REQUEST).get("status"))) {
            if (change) {
                // Cash stays open with the limit in force.
                values.put("changeStatus", QbSponsorFeatures.REJECTED);
                values.put("proposedCashLimit", null);
                values.put("requestedCashLimit", null);
            } else {
                values.put("status", QbSponsorFeatures.REJECTED);
                // A limit set for an application not opened is not kept: a new application gets its own.
                values.put("cashLimit", null);
            }
            values.put("rejectReason", reason(ctx));
        } else {
            return;
        }
        values.put("decidedAt", ctx.opTime());
        values.put("revision", BigDecimal.valueOf(AccountEditing.number(row.get("revision")) + 1));
        ctx.changes().update(QbSponsorFeatures.FEATURE, row.id(), row.version(), values);
        ctx.put(DECIDED, change ? CASH_LIMIT_CHANGE : "");
        Object previous = row.get("cashLimit");
        ctx.put(PREVIOUS_LIMIT, previous == null ? "" : new BigDecimal(String.valueOf(previous)).setScale(0)
            .toPlainString());
        ctx.put(OUTPUT, new FeatureOutput(String.valueOf(row.id()), row.get("feature"),
            change ? QbSponsorFeatures.GRANTED : (String) values.get("status"), row.get("approvalRequestId")));
    }

    /** Whether a change of open cash's limit is in review on the row (Q125b2). */
    static boolean changing(EntityInstance row) {
        return QbSponsorFeatures.GRANTED.equals(row.get("status"))
            && QbSponsorFeatures.PENDING.equals(row.get("changeStatus"));
    }

    /** The operator's reason for the rejection, from their decision (the platform requires one). */
    private static String reason(ProcessContext ctx) {
        String reason = list(ctx, DECISIONS).stream()
            .filter(decision -> ApprovalProcesses.REJECT.equals(decision.get("decision")))
            .map(decision -> (String) decision.get("reason")).filter(text -> text != null && !text.isBlank())
            .findFirst().orElse(null);
        if (reason != null && reason.length() > QbSponsorFeatures.REASON_LENGTH) {
            return reason.substring(0, QbSponsorFeatures.REASON_LENGTH);
        }
        return reason;
    }

    /** The input of {@value #APPROVAL_RESULT} from an approval event. */
    static ApprovalResultInput resultInput(DomainEvent event) {
        Map<String, Object> payload = event.payload();
        return new ApprovalResultInput(text(payload, "subject"), text(payload, "entityId"), text(payload, "status"),
            text(payload, "requestId"), text(payload, "preparerId"));
    }

    // ---- the carry-over ------------------------------------------------------------------------------------------------

    /**
     * Opens, once, what a Sponsor of the cohort (the {@code qb_sponsor_feature_carry} rows V174 wrote) could use when
     * Q125 went in: the items the job's template found ({@code features}), each with a row of its own unless the
     * Sponsor has one already; then marks the Sponsor done with how many it opened. A Sponsor done finds nothing.
     */
    public static ProcessDefinition<CarryInput, CarryOutput, ProcessContext> carry() {
        return ProcessDefinition.define(CARRY, 1, CarryInput.class, CarryOutput.class, ProcessContext.class, pb -> pb
            .description("Opens, once, the reward methods and features a Sponsor could use when applications came in.")
            .permissions(QbPermissions.SPONSOR_SYSTEM)
            .internal()
            .contextFactory((start, input) -> context(start, input))
            .outputMapper(ctx -> ctx.contains(OUTPUT) ? ctx.get(OUTPUT, CarryOutput.class)
                : new CarryOutput(ctx.get(INPUT, CarryInput.class).userId(), 0))
            .step("Lock the account", HoldLock.<ProcessContext>exclusive(
                ctx -> QbAccounts.lockName(ctx.get(INPUT, CarryInput.class).userId())))
            .step("Read the Sponsor's carry-over and rows", QueryEntities.<ProcessContext>all(
                QueryEntities.query(QbSponsorFeatures.CARRY_DATASET,
                    ctx -> byField("userId", ctx.get(INPUT, CarryInput.class).userId()), CARRY_ROW),
                QueryEntities.query(QbSponsorFeatures.DEFAULT_DATASET, ctx -> EntityQuery.builder()
                    .where(new QueryPredicate.In("userId", List.of(ctx.get(INPUT, CarryInput.class).userId())))
                    .limit(QbSponsorFeatures.FEATURES.size()).build(), ROWS)))
            .compute("Open what they could use", (metadata, ctx) -> carried(ctx)));
    }

    static void carried(ProcessContext ctx) {
        CarryInput input = ctx.get(INPUT, CarryInput.class);
        EntityInstance carry = first(ctx, CARRY_ROW);
        if (carry == null || !QbSponsorFeatures.CARRY_PENDING.equals(carry.get("status"))) {
            return;
        }
        List<String> have = list(ctx, ROWS).stream().map(row -> (String) row.get("feature")).toList();
        int count = 0;
        for (String feature : carriedFeatures(input.features())) {
            if (have.contains(feature)) {
                continue;
            }
            Map<String, Object> values = new LinkedHashMap<>();
            values.put("userId", input.userId());
            values.put("feature", feature);
            values.put("status", QbSponsorFeatures.GRANTED);
            values.put("source", QbSponsorFeatures.CARRIED);
            values.put("decidedAt", ctx.opTime());
            values.put("revision", BigDecimal.ONE);
            ctx.changes().insert(QbSponsorFeatures.FEATURE, values);
            count++;
        }
        ctx.changes().update(QbSponsorFeatures.CARRY, carry.id(), carry.version(), Map.of(
            "status", QbSponsorFeatures.CARRY_DONE, "carried", BigDecimal.valueOf(count), "doneAt", ctx.opTime()));
        ctx.put(OUTPUT, new CarryOutput(input.userId(), count));
    }

    /** The items of the template's list that are items, each once, in the order of {@link QbSponsorFeatures#FEATURES}. */
    static List<String> carriedFeatures(String features) {
        List<String> named = features == null ? List.of()
            : java.util.Arrays.stream(features.split(",")).map(String::strip).toList();
        return QbSponsorFeatures.FEATURES.stream().filter(named::contains).toList();
    }

    // ---- shared -------------------------------------------------------------------------------------------------------

    private static ProcessContext context(com.jabiz.process.ProcessStart start, Object input) {
        ProcessContext ctx = new ProcessContext(start);
        ctx.put(INPUT, input);
        return ctx;
    }

    private static ApplyInput applyInput(ProcessContext ctx) {
        return ctx.get(INPUT, ApplyInput.class);
    }

    /** The Sponsor's row of an item, one at most. */
    static EntityQuery own(Object userId, String feature) {
        List<Object> ids = new ArrayList<>();
        if (userId != null) {
            ids.add(String.valueOf(userId));
        }
        return EntityQuery.builder().where(new QueryPredicate.And(List.of(new QueryPredicate.In("userId", ids),
            new QueryPredicate.Eq("feature", feature)))).limit(1).build();
    }

    private static EntityQuery byField(String field, Object value) {
        List<Object> values = new ArrayList<>();
        if (value != null) {
            values.add(String.valueOf(value));
        }
        return EntityQuery.builder().where(new QueryPredicate.In(field, values)).limit(1).build();
    }

    private static String text(Map<String, Object> payload, String key) {
        Object value = payload.get(key);
        return value == null ? null : String.valueOf(value);
    }

    @SuppressWarnings("unchecked")
    static List<EntityInstance> list(ProcessContext ctx, String key) {
        List<EntityInstance> found = ctx.contains(key) ? (List<EntityInstance>) ctx.get(key) : null;
        return found == null ? List.of() : found;
    }

    static EntityInstance first(ProcessContext ctx, String key) {
        List<EntityInstance> found = list(ctx, key);
        return found.isEmpty() ? null : found.getFirst();
    }
}
