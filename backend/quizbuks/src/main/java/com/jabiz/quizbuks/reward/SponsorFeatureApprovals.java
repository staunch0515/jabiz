package com.jabiz.quizbuks.reward;

import com.jabiz.approval.ApprovalSubject;
import com.jabiz.quizbuks.operator.QbOperators;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.approval.ApprovalCase;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * What the review of a Sponsor's application for a reward method or feature looks at and is bound to (Q125): the
 * Sponsor, the item, what they wrote to their operator and when they read the item's rules; and, once the operator set
 * one, the cash limit (Q125b): setting it asks for the review again with it, so an approval opens cash with the limit
 * the approver saw, and a limit changed after it (by another reviewer) supersedes that approval. No limit, no key, so
 * that a request made before a limit was ever set hashes as it did. The review is the Sponsor's operator's
 * ({@code ApprovalCase.scope}), as the onboarding and the page.
 */
public final class SponsorFeatureApprovals {

    /** The approval subject; its name in each language is the message {@code approval.subject.qb.sponsor-feature}. */
    public static final String SUBJECT = "qb.sponsor-feature";
    /** The rule {@code QB_SETUP} proposes: every application is reviewed by the Sponsor's operator. */
    public static final String RULE = "qb.sponsor-feature.review";

    static ApprovalSubject subject() {
        return ApprovalSubject.define(SUBJECT, s -> s.entity(QbSponsorFeatures.FEATURE).bool("featureApplication"));
    }

    /**
     * The case of the stored row, in the operator's scope.
     *
     * @param reference what people recognise the application by (the Sponsor's company and the item)
     */
    static ApprovalCase of(EntityInstance row, String operatorId, String reference) {
        Map<String, Object> facts = new LinkedHashMap<>();
        facts.put("featureApplication", true);
        Map<String, Object> content = new LinkedHashMap<>();
        content.put("featureRowId", String.valueOf(row.id()));
        content.put("userId", row.get("userId"));
        content.put("feature", row.get("feature"));
        content.put("note", row.get("note"));
        Object read = row.get("rulesReadAt");
        content.put("rulesReadAt", read == null ? null : String.valueOf(read));
        Object applied = row.get("appliedAt");
        content.put("appliedAt", applied == null ? null : String.valueOf(applied));
        Object limit = row.get("cashLimit");
        if (limit != null) {
            content.put("cashLimit", limit);
        }
        // Q125b2: a change of open cash's limit, with the limit the operator proposes (once set) beside the one in force.
        if (SponsorFeatureProcesses.changing(row)) {
            content.put("change", SponsorFeatureProcesses.CASH_LIMIT_CHANGE);
            Object proposed = row.get("proposedCashLimit");
            if (proposed != null) {
                content.put("proposedCashLimit", proposed);
            }
        }
        ApprovalCase review = ApprovalCase.of(String.valueOf(row.id()), facts, content).reference(reference);
        return operatorId == null ? review : review.scope(QbOperators.SCOPE, operatorId);
    }

    private SponsorFeatureApprovals() {}
}
