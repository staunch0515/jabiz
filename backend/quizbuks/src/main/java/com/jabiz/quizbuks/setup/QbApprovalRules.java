package com.jabiz.quizbuks.setup;

import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.operator.OperatorPlans;
import com.jabiz.quizbuks.operator.OperatorSettlements;
import com.jabiz.quizbuks.operator.OperatorWithdrawals;
import com.jabiz.quizbuks.identity.SponsorApprovals;
import com.jabiz.quizbuks.page.SponsorPageApprovals;
import com.jabiz.quizbuks.publishing.PublicationApprovals;
import com.jabiz.quizbuks.wallet.BankTopUps;
import com.jabiz.quizbuks.wallet.ManualCredits;
import com.jabiz.quizbuks.wallet.QbPayouts;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * The approval rules of QuizBuks (docs/quizbuks/plans/Q4-publishing.md, D-Q4-4). Rules change only through
 * controlled changes (platform docs/design/18-numbering-approvals-tasks.md section 3.5), so {@code QB_SETUP} proposes
 * each one that has never existed, as it proposes the controlled parameters, and another administrator publishes it.
 * Once proposed, a rule is not proposed again: an administrator may change, disable or delete it.
 */
public final class QbApprovalRules {

    /** A rule: its code, subject, condition and levels (as the platform writes them), priority and description. */
    public record Rule(String code, String subject, Map<String, Object> condition, List<Map<String, Object>> levels,
        int priority, String description) {
        // In a fixed order: the proposal stores them as text, and Map.of iterates differently in each JVM.
        public Rule {
            condition = ordered(condition);
            levels = levels.stream().map(QbApprovalRules::ordered).toList();
        }
    }

    /**
     * Publications are reviewed by a content administrator unless the controlled parameter
     * {@code qb.review.publication.auto} says they need not be (its value is the fact {@code autoApprove}).
     */
    public static final Rule PUBLICATION_REVIEW = new Rule(PublicationApprovals.RULE, PublicationApprovals.SUBJECT,
        entries("fact", "autoApprove", "op", "eq", "value", false),
        List.of(entries("permission", QbPermissions.REVIEW_PUBLICATION)), 100,
        "Publications are reviewed unless qb.review.publication.auto is on");

    /**
     * Sponsor onboarding is reviewed by a content administrator unless the controlled parameter
     * {@code qb.review.sponsor.auto} says it need not be (Q2, D-Q2-3).
     */
    public static final Rule SPONSOR_REVIEW = new Rule(SponsorApprovals.RULE, SponsorApprovals.SUBJECT,
        entries("fact", "autoApprove", "op", "eq", "value", false),
        List.of(entries("permission", QbPermissions.REVIEW_SPONSOR)), 100,
        "Sponsor onboarding is reviewed unless qb.review.sponsor.auto is on");

    /**
     * Transfers above {@code qb.transfer.review-above} wait for a finance administrator's review (Q6b, P-03); the
     * payee prepares the case, so they cannot approve their own.
     */
    public static final Rule TRANSFER_REVIEW = new Rule(QbPayouts.REVIEW_RULE, QbPayouts.APPROVAL_SUBJECT,
        entries("fact", "needsReview", "op", "eq", "value", true),
        List.of(entries("permission", QbPermissions.PAYOUT_REVIEW)), 100,
        "Transfers above qb.transfer.review-above are reviewed");

    /**
     * Every bank top-up finance records waits for another administrator's approval before it is credited (Q13a, B-1):
     * the recorder prepares the case, so they cannot approve their own.
     */
    public static final Rule BANK_TOPUP_REVIEW = new Rule(BankTopUps.REVIEW_RULE, BankTopUps.APPROVAL_SUBJECT,
        entries("fact", "bank", "op", "eq", "value", true),
        List.of(entries("permission", QbPermissions.TOPUP_BANK_APPROVE)), 100,
        "Bank top-ups are credited only after another administrator approves what finance recorded");

    /**
     * Every manual credit finance records waits for another administrator's approval (Q18b): the recorder prepares the
     * case, so they cannot approve their own. The approvers are those of the bank top-ups.
     */
    public static final Rule MANUAL_CREDIT_REVIEW = new Rule(ManualCredits.REVIEW_RULE, ManualCredits.APPROVAL_SUBJECT,
        entries("fact", "manual", "op", "eq", "value", true),
        List.of(entries("permission", QbPermissions.TOPUP_BANK_APPROVE)), 100,
        "Manual credits are credited only after another administrator approves them");

    /**
     * Every payment of an operator's settlement finance records waits for another administrator's approval (Q48b): the
     * recorder prepares the case, so they cannot approve their own. The approvers are those of the bank top-ups.
     */
    public static final Rule OPERATOR_PAYMENT_REVIEW = new Rule(OperatorSettlements.REVIEW_RULE,
        OperatorSettlements.APPROVAL_SUBJECT, entries("fact", "operatorPayment", "op", "eq", "value", true),
        List.of(entries("permission", QbPermissions.TOPUP_BANK_APPROVE)), 100,
        "Operators' settlements are paid only after another administrator approves what finance recorded");

    /**
     * Q48e-2: a change of an operator's plan (its fixed fee and the platform's share) headquarters proposes waits for
     * another administrator's approval; the approvers are those of the operators' payments.
     */
    public static final Rule OPERATOR_PLAN_REVIEW = new Rule(OperatorPlans.REVIEW_RULE, OperatorPlans.APPROVAL_SUBJECT,
        entries("fact", "operatorPlan", "op", "eq", "value", true),
        List.of(entries("permission", QbPermissions.TOPUP_BANK_APPROVE)), 100,
        "An operator's plan changes only after another administrator approves it");

    /** Q48e-2: every payment of an operator's withdrawal finance records waits for another administrator's approval. */
    public static final Rule OPERATOR_WITHDRAWAL_REVIEW = new Rule(OperatorWithdrawals.REVIEW_RULE,
        OperatorWithdrawals.APPROVAL_SUBJECT, entries("fact", "operatorWithdrawal", "op", "eq", "value", true),
        List.of(entries("permission", QbPermissions.TOPUP_BANK_APPROVE)), 100,
        "Operators' withdrawals are paid only after another administrator approves what finance recorded");

    /**
     * Sponsors' pages are reviewed before their first publication (and after a takedown) by those who review the
     * onboarding, unless {@code qb.review.sponsor.auto} says they need not be (Q60a; never after a takedown, when
     * the fact is false whatever the parameter says).
     */
    public static final Rule SPONSOR_PAGE_REVIEW = new Rule(SponsorPageApprovals.RULE, SponsorPageApprovals.SUBJECT,
        entries("fact", "autoApprove", "op", "eq", "value", false),
        List.of(entries("permission", QbPermissions.REVIEW_SPONSOR)), 100,
        "Sponsor pages are reviewed unless qb.review.sponsor.auto is on (always after a takedown)");

    // New rules go last: those already installed keep their place in the proposals.
    /**
     * Q87 (D-Q87-4, D-Q87-6): a platform fee charged by hand, or an invoice voided, waits for another administrator's
     * approval; the approvers are those of the bank top-ups.
     */
    public static final Rule FEE_REQUEST_REVIEW = new Rule(com.jabiz.quizbuks.fee.QbFees.REVIEW_RULE,
        com.jabiz.quizbuks.fee.QbFees.APPROVAL_SUBJECT, entries("fact", "feeRequest", "op", "eq", "value", true),
        List.of(entries("permission", QbPermissions.TOPUP_BANK_APPROVE)), 100,
        "Platform fees charged by hand and invoices voided take another administrator's approval");

    /**
     * F-S2: a Sponsor's knowledge graph is reviewed by a member of their operator (the request is in the operator's
     * scope), an operator's copy of a template by another member of the operator, the platform's template by another
     * administrator who writes templates. None goes without review.
     */
    public static final Rule TREE_REVIEW = new Rule(com.jabiz.quizbuks.tree.TreeApprovals.SPONSOR_RULE,
        com.jabiz.quizbuks.tree.TreeApprovals.SUBJECT, entries("fact", "ownerKind", "op", "eq", "value", "SPONSOR"),
        List.of(entries("permission", QbPermissions.REVIEW_TREE)), 100,
        "Sponsors' knowledge graphs are reviewed by their operator");
    public static final Rule TREE_COPY_REVIEW = new Rule(com.jabiz.quizbuks.tree.TreeApprovals.OPERATOR_RULE,
        com.jabiz.quizbuks.tree.TreeApprovals.SUBJECT, entries("fact", "ownerKind", "op", "eq", "value", "OPERATOR"),
        List.of(entries("permission", QbPermissions.REVIEW_TREE)), 100,
        "Operators' copies of the platform's knowledge graphs are reviewed by another member of the operator");
    public static final Rule TREE_PLATFORM_REVIEW = new Rule(com.jabiz.quizbuks.tree.TreeApprovals.PLATFORM_RULE,
        com.jabiz.quizbuks.tree.TreeApprovals.SUBJECT, entries("fact", "ownerKind", "op", "eq", "value", "PLATFORM"),
        List.of(entries("permission", QbPermissions.TREE_PLATFORM_WRITE)), 100,
        "The platform's knowledge graph templates are reviewed by another administrator");

    /** F-S2b2: revoking a lit node takes another member's (or administrator's) approval. */
    public static final Rule TREE_LIT_REVOKE_REVIEW = new Rule(com.jabiz.quizbuks.tree.TreeRevocations.RULE,
        com.jabiz.quizbuks.tree.TreeRevocations.SUBJECT, entries("fact", "revoke", "op", "eq", "value", true),
        List.of(entries("permission", QbPermissions.TREE_LIT_REVOKE)), 100,
        "Revoking a node someone lit takes another member's approval");

    /**
     * F-S12: every video a sponsor shares with other sponsors is reviewed once, by those who review publications (the
     * provider's operator: the case is in its scope); the fact is always true, nothing skips it.
     */
    public static final Rule SHARED_VIDEO_REVIEW = new Rule(
        com.jabiz.quizbuks.sharedvideo.SharedVideoApprovals.RULE, com.jabiz.quizbuks.sharedvideo.SharedVideoApprovals.SUBJECT,
        entries("fact", "shared", "op", "eq", "value", true),
        List.of(entries("permission", QbPermissions.REVIEW_PUBLICATION)), 100,
        "Every shared video is reviewed once by the provider's operator");

    /**
     * F-M3: every company verification is reviewed by another member of the Sponsor's operator (the case is in its
     * scope; the Sponsor prepared it); the fact is always true, nothing skips it.
     */
    public static final Rule VERIFICATION_REVIEW = new Rule(
        com.jabiz.quizbuks.verification.VerificationApprovals.RULE,
        com.jabiz.quizbuks.verification.VerificationApprovals.SUBJECT,
        entries("fact", "verification", "op", "eq", "value", true),
        List.of(entries("permission", QbPermissions.REVIEW_SPONSOR)), 100,
        "Every company verification is reviewed by the Sponsor's operator");

    /**
     * Q118d-2 (B: as revoking a node): revoking an achievement someone got takes another member's approval, by those
     * who revoke lit nodes; the approval bars it for that subject for good.
     */
    public static final Rule ACHIEVEMENT_REVOKE_REVIEW = new Rule(
        com.jabiz.quizbuks.achievement.AchievementRevocations.RULE,
        com.jabiz.quizbuks.achievement.AchievementRevocations.SUBJECT,
        entries("fact", "revoke", "op", "eq", "value", true),
        List.of(entries("permission", QbPermissions.TREE_LIT_REVOKE)), 100,
        "Revoking an achievement someone got takes another member's approval");

    /**
     * Q125 (the requester 2026-12-13): every application for a reward method or feature is reviewed by the Sponsor's
     * operator (the case is in its scope; the Sponsor prepared it); the fact is always true, nothing skips it.
     */
    public static final Rule SPONSOR_FEATURE_REVIEW = new Rule(
        com.jabiz.quizbuks.reward.SponsorFeatureApprovals.RULE,
        com.jabiz.quizbuks.reward.SponsorFeatureApprovals.SUBJECT,
        entries("fact", "featureApplication", "op", "eq", "value", true),
        List.of(entries("permission", QbPermissions.REVIEW_SPONSOR)), 100,
        "Every application for a reward method or feature is reviewed by the Sponsor's operator");

    public static final List<Rule> ALL = List.of(PUBLICATION_REVIEW, SPONSOR_REVIEW, TRANSFER_REVIEW,
        BANK_TOPUP_REVIEW, MANUAL_CREDIT_REVIEW, OPERATOR_PAYMENT_REVIEW, SPONSOR_PAGE_REVIEW,
        OPERATOR_PLAN_REVIEW, OPERATOR_WITHDRAWAL_REVIEW, FEE_REQUEST_REVIEW, TREE_REVIEW, TREE_COPY_REVIEW,
        TREE_PLATFORM_REVIEW, TREE_LIT_REVOKE_REVIEW, SHARED_VIDEO_REVIEW, VERIFICATION_REVIEW,
        ACHIEVEMENT_REVOKE_REVIEW, SPONSOR_FEATURE_REVIEW);

    private static Map<String, Object> entries(Object... pairs) {
        Map<String, Object> map = new LinkedHashMap<>();
        for (int i = 0; i < pairs.length; i += 2) {
            map.put((String) pairs[i], pairs[i + 1]);
        }
        return Collections.unmodifiableMap(map);
    }

    private static Map<String, Object> ordered(Map<String, Object> map) {
        return Collections.unmodifiableMap(new LinkedHashMap<>(map));
    }

    private QbApprovalRules() {}
}
