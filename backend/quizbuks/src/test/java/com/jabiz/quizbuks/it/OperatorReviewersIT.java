package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.operator.OperatorHealth;
import com.jabiz.quizbuks.operator.OperatorProcesses;
import com.jabiz.quizbuks.setup.QbRoles;
import com.jabiz.quizbuks.setup.QbSodRules;
import com.jabiz.runtime.approval.ApprovalEntities;
import com.jabiz.runtime.test.TestTokens;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The daily check's {@code FEW_REVIEWERS} counts only members who can decide a review (staging after the first
 * launch): a member must hold {@code QB_OPERATOR}, and once the separation of duties
 * {@code qb.sod.security-administration} is in effect a super administrator decides no approval, so it is not
 * counted. While that rule is not in effect (the two-account setup leaves it unpublished) it still is. The lead
 * counts: of two who can review one is always someone besides the lead. A class of its own: it switches the rule
 * off and on again and makes a super administrator, which the other operator tests should not see.
 */
class OperatorReviewersIT extends PlayItSupport {

    private String hq() {
        return TestTokens.bearer(tokens, "reviewers-hq", QbPermissions.OPERATORS_WRITE, QbPermissions.OPERATORS_READ);
    }

    private List<Map<String, Object>> fewReviewers(String operatorId) {
        return items(OperatorHealth.TEMPLATE, hq(), Map.of()).stream()
            .filter(row -> OperatorHealth.FEW_REVIEWERS.equals(row.get("checkCode"))
                && operatorId.equals(row.get("operatorId")))
            .toList();
    }

    /** Switches the rule on or off through a controlled change: one proposes, another publishes (D40). */
    @SuppressWarnings("unchecked")
    private void setRuleEnabled(String ruleId, boolean enabled) {
        Map<String, Object> proposed = run("CONTROL_CHANGE_PROPOSE",
            TestTokens.bearer(tokens, "reviewers-proposer", "control.propose"),
            Map.of("targetEntity", ApprovalEntities.SOD_RULE, "targetId", ruleId, "reason", "test",
                "values", Map.of("enabled", enabled)));
        run("CONTROL_CHANGE_PUBLISH", TestTokens.bearer(tokens, "reviewers-publisher", "control.publish"),
            Map.of("changeId", proposed.get("changeId")));
    }

    @Test
    void aSuperAdministratorMemberIsNoReviewerOnceTheSeparationOfDutiesIsInEffect() {
        List<Map<String, Object>> rules = query("SELECT DISTINCT rule_id::text AS id FROM sys_sod_rule_version"
            + " WHERE rule_code = ?", QbSodRules.SECURITY.code());
        assertThat(rules).as("the setup's rule, published by the fixture").hasSize(1);
        String ruleId = String.valueOf(rules.getFirst().get("id"));

        NewOperator operator = newOperatorWithLead(hq(), unique("Shikoku"), null);
        assignRole(operator.leadId(), QbRoles.OPERATOR);
        // Only the lead holds QB_OPERATOR yet.
        assertThat(fewReviewers(operator.operatorId())).singleElement()
            .satisfies(row -> assertThat(new BigDecimal(String.valueOf(row.get("found")))).isEqualByComparingTo("1"));

        // A member who would be the other reviewer, holding QB_OPERATOR: two who can review, all is well.
        String member = verifiedUser(unique("reviewers-member"));
        assignRole(member, QbRoles.OPERATOR);
        run(OperatorProcesses.MEMBER_ADD, hq(), body("operatorId", operator.operatorId(), "userId", member,
            "lead", false));
        assertThat(fewReviewers(operator.operatorId())).isEmpty();
        // A member without QB_OPERATOR does not count (the second staging account).
        String roleless = verifiedUser(unique("reviewers-roleless"));
        run(OperatorProcesses.MEMBER_ADD, hq(), body("operatorId", operator.operatorId(), "userId", roleless,
            "lead", false));
        assertThat(fewReviewers(operator.operatorId())).isEmpty();

        // The member becomes a super administrator, as in the two-account setup: possible while the rule is off
        // (with it on the platform refuses the assignment, SOD_CONFLICT), and still a reviewer then.
        setRuleEnabled(ruleId, false);
        assignRole(member, QbRoles.ADMIN_SUPER);
        assertThat(fewReviewers(operator.operatorId())).isEmpty();

        // The rule in effect: the platform refuses the super administrator's decisions, so the check no longer counts
        // them and finds only the lead.
        setRuleEnabled(ruleId, true);
        assertThat(fewReviewers(operator.operatorId())).singleElement()
            .satisfies(row -> assertThat(new BigDecimal(String.valueOf(row.get("found")))).isEqualByComparingTo("1"));
    }
}
