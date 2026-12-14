package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.content.ai.AiCodes;
import com.jabiz.quizbuks.content.ai.AiProcesses;
import com.jabiz.quizbuks.publishing.PublishingCodes;
import com.jabiz.quizbuks.reward.QbSponsorFeatures;
import com.jabiz.quizbuks.reward.SponsorFeatureCodes;
import com.jabiz.quizbuks.reward.SponsorFeatureProcesses;
import com.jabiz.runtime.test.TestTokens;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;

import java.math.BigDecimal;
import java.time.Duration;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Q125 (the requester 2026-12-13; boards S30–32 and O2): a Sponsor applies for a reward method or feature in 「发起方资料 ›
 * 奖励方式与功能」, having read its rules; a member of the Sponsor's operator opens it or sends it back with a reason,
 * which the Sponsor reads and is mailed, and may apply again. Cash takes the operator's limit per attempt, set before
 * opening. Nothing opens without the review, and another operator's member does not see or decide the application.
 */
class SponsorFeatureApplyIT extends TreeItSupport {

    record Setting(String sponsor, NewOperator operator, String member, String stranger) {}

    Setting setting(String name) {
        NewOperator operator = newOperatorWithLead(operatorsAdmin(), unique("Q125 " + name), null);
        NewOperator other = newOperatorWithLead(operatorsAdmin(), unique("Q125 other " + name), null);
        String sponsor = sponsorOf(operator, "s-q125-" + name);
        return new Setting(sponsor, operator, memberSession(operator.leadId(), operator.operatorId()),
            memberSession(other.leadId(), other.operatorId()));
    }

    Map<String, Object> apply(String sponsor, String feature, String note) {
        return run(SponsorFeatureProcesses.APPLY, sponsorToken(sponsor), body("feature", feature, "note", note,
            "rulesRead", true));
    }

    /** The Sponsor's row of the item on 「奖励方式与功能」. */
    Map<String, Object> mine(String sponsor, String feature) {
        return items("qb.sponsor.features", sponsorToken(sponsor), Map.of()).stream()
            .filter(row -> feature.equals(row.get("feature"))).findFirst().orElseThrow();
    }

    List<Map<String, Object>> queue(String token, Object featureRowId) {
        return items("qb.operator.feature-applications", token, Map.of("params", Map.of("featureRowId",
            featureRowId)));
    }

    static List<String> usable(Map<String, Object> row) {
        Object value = row.get("usable");
        return value == null ? List.of() : List.of(String.valueOf(value).split(",")).stream()
            .filter(m -> !m.isBlank()).toList();
    }

    static List<Object> mails(String userId, String template) {
        return query("SELECT params::text AS params FROM sys_mail_message WHERE user_id = ?::uuid AND template = ? "
            + "ORDER BY created_time", userId, template).stream().map(row -> row.get("params")).toList();
    }

    @Test
    void anApplicationIsOpenedByTheSponsorsOperatorAndMailed() {
        Setting s = setting("open");
        assertThat(mine(s.sponsor(), "AI")).containsEntry("status", null);

        Map<String, Object> applied = apply(s.sponsor(), "AI", "We write quizzes about our coffee.");
        assertThat(applied).containsEntry("status", "PENDING");
        assertThat(mine(s.sponsor(), "AI")).containsEntry("status", "PENDING");
        // Applying twice while in review is refused.
        assertThat(codes(refused(SponsorFeatureProcesses.APPLY, sponsorToken(s.sponsor()), body("feature", "AI",
            "rulesRead", true), 422))).contains(SponsorFeatureCodes.PENDING);

        // Another operator's member neither sees nor decides it.
        assertThat(queue(s.stranger(), applied.get("featureRowId"))).isEmpty();
        Map<String, Object> row = queue(s.member(), applied.get("featureRowId")).getFirst();
        assertThat(row).containsEntry("feature", "AI").containsEntry("note", "We write quizzes about our coffee.");

        // 「已开通」 (board O2): what the Sponsor may use now, the reward methods given by default as the publication
        // wizard offers them, in the order of the seven items; AI not before it is opened.
        List<String> methods = List.of(String.valueOf(items("qb.sponsor.reward-methods", sponsorToken(s.sponsor()),
            Map.of()).getFirst().get("methods")).split(",")).stream().filter(m -> !m.isBlank()).toList();
        assertThat(usable(row)).containsExactlyElementsOf(QbSponsorFeatures.FEATURES.stream()
            .filter(methods::contains).toList());

        decide(s.member(), applied.get("approvalRequestId"), "APPROVE", null);
        assertThat(mine(s.sponsor(), "AI")).containsEntry("status", "GRANTED");
        assertThat(mails(s.sponsor(), "qb.sponsor-feature.granted")).hasSize(1);
        List<String> now = usable(queue(s.member(), applied.get("featureRowId")).getFirst());
        assertThat(now).endsWith("AI").containsAll(methods);
        // On a first launch's system the template reads the switches as the processes do there; it still lists AI.
        assertThat(usable(items("qb.operator.feature-applications", s.member(), Map.of("params", Map.of(
            "featureRowId", applied.get("featureRowId"), "firstLaunch", true))).getFirst())).endsWith("AI");
        assertThat(codes(refused(SponsorFeatureProcesses.APPLY, sponsorToken(s.sponsor()), body("feature", "AI",
            "rulesRead", true), 422))).contains(SponsorFeatureCodes.GRANTED);
    }

    @Test
    void thePlatformReadsTheApplicationsAcrossOperatorsByTheOneChosen() {
        Setting s = setting("across");
        Map<String, Object> applied = apply(s.sponsor(), "AI", null);
        Object rowId = applied.get("featureRowId");
        String hq = TestTokens.bearer(tokens, "q125-hq", QbPermissions.ADMIN_USERS_READ);

        // Board O2 for headquarters (F-S1b): every operator's, with the Sponsor's operator, by the operator chosen.
        Map<String, Object> row = items("qb.admin.feature-applications", hq, Map.of("params",
            Map.of("featureRowId", rowId))).getFirst();
        assertThat(row).containsEntry("operatorId", s.operator().operatorId()).containsEntry("feature", "AI");
        assertThat(row.get("operatorName")).isNotNull();
        assertThat(items("qb.admin.feature-applications", hq, Map.of("params", Map.of("featureRowId", rowId),
            "filters", List.of(Map.of("field", "operatorId", "op", "eq", "value", s.operator().operatorId())))))
            .hasSize(1);
        assertThat(items("qb.admin.feature-applications", hq, Map.of("params", Map.of("featureRowId", rowId),
            "filters", List.of(Map.of("field", "operatorId", "op", "eq", "value", "0192f0a0-0000-7000-8000-000000000000")))))
            .isEmpty();

        // An operator's session reads its own through its template, not the platform's.
        client.post().uri("/api/queries/qb.admin.feature-applications").contentType(MediaType.APPLICATION_JSON)
            .header(HttpHeaders.AUTHORIZATION, s.member()).bodyValue(Map.of()).exchange().expectStatus().isForbidden();
        // The operator's row says where the company is verified (null until it is).
        assertThat(queue(s.member(), rowId).getFirst()).containsKey("verifiedDomain");
    }

    @Test
    void aRejectionCarriesItsReasonAndTheSponsorAppliesAgain() {
        Setting s = setting("reject");
        Map<String, Object> first = apply(s.sponsor(), "BENEFIT_PROVIDER", null);
        decide(s.member(), first.get("approvalRequestId"), "REJECT", "Verify your company first.");

        Map<String, Object> mine = mine(s.sponsor(), "BENEFIT_PROVIDER");
        assertThat(mine).containsEntry("status", "REJECTED").containsEntry("rejectReason",
            "Verify your company first.");
        assertThat(mails(s.sponsor(), "qb.sponsor-feature.rejected")).singleElement().asString()
            .contains("Verify your company first.");

        Map<String, Object> again = apply(s.sponsor(), "BENEFIT_PROVIDER", "Verified now.");
        assertThat(again.get("featureRowId")).isEqualTo(first.get("featureRowId"));
        assertThat(again.get("approvalRequestId")).isNotEqualTo(first.get("approvalRequestId"));
        // The operator still reads the last decision on the item; the Sponsor no longer reads it as current.
        assertThat(queue(s.member(), again.get("featureRowId")).getFirst()).containsEntry("rejectReason",
            "Verify your company first.");
        assertThat(mine(s.sponsor(), "BENEFIT_PROVIDER")).containsEntry("status", "PENDING")
            .containsEntry("rejectReason", null);
        decide(s.member(), again.get("approvalRequestId"), "APPROVE", null);
        assertThat(mine(s.sponsor(), "BENEFIT_PROVIDER")).containsEntry("status", "GRANTED");
    }

    @Test
    void cashTakesTheOperatorsLimitBeforeItIsOpened() {
        Setting s = setting("cash");
        Map<String, Object> applied = apply(s.sponsor(), "SPONSOR_CASH", null);
        Object rowId = applied.get("featureRowId");

        // Only a whole positive number, only by the Sponsor's own operator.
        assertThat(codes(refused(SponsorFeatureProcesses.LIMIT_SET, s.member(), body("featureRowId", rowId,
            "cashLimit", 0), 422))).contains(SponsorFeatureCodes.LIMIT_INVALID);
        refused(SponsorFeatureProcesses.LIMIT_SET, s.stranger(), body("featureRowId", rowId, "cashLimit", 300), 404);
        Map<String, Object> limited = run(SponsorFeatureProcesses.LIMIT_SET, s.member(), body("featureRowId", rowId,
            "cashLimit", 300));
        assertThat(new BigDecimal(String.valueOf(queue(s.member(), rowId).getFirst().get("cashLimit"))))
            .isEqualByComparingTo("300");
        // Q125b: the approval binds the limit. Setting it asks for the review again, superseding the Sponsor's
        // request; the same limit again finds the same request.
        assertThat(limited.get("approvalRequestId")).isNotNull().isNotEqualTo(applied.get("approvalRequestId"));
        assertThat(codes(refused("APPROVAL_DECIDE", s.member(), body("requestId", applied.get("approvalRequestId"),
            "decision", "APPROVE"), 422))).contains("APPROVAL_NOT_PENDING");
        assertThat(run(SponsorFeatureProcesses.LIMIT_SET, s.member(), body("featureRowId", rowId, "cashLimit", 300)))
            .containsEntry("approvalRequestId", limited.get("approvalRequestId"));
        // A limit changed after another reviewer looked (500) leaves their approval of 300 nothing to open.
        Map<String, Object> changed = run(SponsorFeatureProcesses.LIMIT_SET, s.member(), body("featureRowId", rowId,
            "cashLimit", 500));
        assertThat(codes(refused("APPROVAL_DECIDE", s.member(), body("requestId", limited.get("approvalRequestId"),
            "decision", "APPROVE"), 422))).contains("APPROVAL_NOT_PENDING");
        run(SponsorFeatureProcesses.LIMIT_SET, s.member(), body("featureRowId", rowId, "cashLimit", 300));
        Map<String, Object> last = queue(s.member(), rowId).getFirst();
        assertThat(last.get("approvalRequestId")).isNotEqualTo(changed.get("approvalRequestId"));

        decide(s.member(), last.get("approvalRequestId"), "APPROVE", null);
        assertThat(mine(s.sponsor(), "SPONSOR_CASH")).containsEntry("status", "GRANTED");
        assertThat(new BigDecimal(String.valueOf(mine(s.sponsor(), "SPONSOR_CASH").get("cashLimit"))))
            .isEqualByComparingTo("300");
        Map<String, Object> methods = items("qb.sponsor.reward-methods", sponsorToken(s.sponsor()), Map.of())
            .getFirst();
        assertThat(String.valueOf(methods.get("methods"))).contains("SPONSOR_CASH");
        assertThat(String.valueOf(methods.get("unlocked"))).contains("SPONSOR_CASH");
        assertThat(new BigDecimal(String.valueOf(methods.get("maxCashPerAttempt")))).isLessThanOrEqualTo(
            new BigDecimal("300"));

        // A limit is not set on another item, nor after the decision.
        Map<String, Object> ai = apply(s.sponsor(), "AI", null);
        assertThat(codes(refused(SponsorFeatureProcesses.LIMIT_SET, s.member(), body("featureRowId",
            ai.get("featureRowId"), "cashLimit", 300), 422))).contains(SponsorFeatureCodes.LIMIT_NOT_APPLICABLE);
        assertThat(codes(refused(SponsorFeatureProcesses.LIMIT_SET, s.member(), body("featureRowId", rowId,
            "cashLimit", 500), 422))).contains(SponsorFeatureCodes.LIMIT_NOT_APPLICABLE);
    }

    @Test
    void openCashIsAppliedForAgainToChangeItsLimit() {
        Setting s = setting("change");
        Map<String, Object> applied = apply(s.sponsor(), "SPONSOR_CASH", null);
        Object rowId = applied.get("featureRowId");
        Map<String, Object> limited = run(SponsorFeatureProcesses.LIMIT_SET, s.member(), body("featureRowId", rowId,
            "cashLimit", 300));
        decide(s.member(), limited.get("approvalRequestId"), "APPROVE", null);
        assertThat(mine(s.sponsor(), "SPONSOR_CASH")).containsEntry("status", "GRANTED");
        assertThat(mine(s.sponsor(), "SPONSOR_CASH").get("cashLimitSetAt")).isNotNull();

        // Q125b2 (board O2: 「之后要改，发起方再申请」): open cash is applied for again; it stays open with 300 meanwhile.
        // Board S32b: no rules box for a change (read when cash was applied for); what the Sponsor would like is optional
        // and only a whole positive number.
        assertThat(codes(refused(SponsorFeatureProcesses.APPLY, sponsorToken(s.sponsor()), body("feature",
            "SPONSOR_CASH", "rulesRead", false, "wantedCashLimit", 0), 422))).contains(SponsorFeatureCodes.LIMIT_INVALID)
            .doesNotContain(SponsorFeatureCodes.RULES_NOT_READ);
        Map<String, Object> change = run(SponsorFeatureProcesses.APPLY, sponsorToken(s.sponsor()), body("feature",
            "SPONSOR_CASH", "note", "Our prizes grew.", "rulesRead", false, "wantedCashLimit", 5000));
        assertThat(change.get("featureRowId")).isEqualTo(rowId);
        assertThat(change).containsEntry("status", "PENDING");
        Map<String, Object> mine = mine(s.sponsor(), "SPONSOR_CASH");
        assertThat(mine).containsEntry("status", "GRANTED").containsEntry("changeStatus", "PENDING");
        assertThat(new BigDecimal(String.valueOf(mine.get("cashLimit")))).isEqualByComparingTo("300");
        assertThat(String.valueOf(items("qb.sponsor.reward-methods", sponsorToken(s.sponsor()), Map.of()).getFirst()
            .get("unlocked"))).contains("SPONSOR_CASH");
        assertThat(codes(refused(SponsorFeatureProcesses.APPLY, sponsorToken(s.sponsor()), body("feature",
            "SPONSOR_CASH", "rulesRead", true), 422))).contains(SponsorFeatureCodes.PENDING);
        // In the operator's queue, with the limit in force.
        Map<String, Object> queued = items("qb.operator.feature-applications", s.member(), Map.of("params",
            Map.of("status", "PENDING"))).stream().filter(row -> rowId.equals(row.get("featureRowId"))).findFirst()
            .orElseThrow();
        assertThat(queued).containsEntry("status", "GRANTED").containsEntry("changeStatus", "PENDING")
            .containsEntry("note", "Our prizes grew.");
        assertThat(new BigDecimal(String.valueOf(queued.get("requestedCashLimit")))).isEqualByComparingTo("5000");
        assertThat(new BigDecimal(String.valueOf(mine(s.sponsor(), "SPONSOR_CASH").get("requestedCashLimit"))))
            .isEqualByComparingTo("5000");

        // The operator proposes 800; the approval binds it, and 300 stays in force until it is approved.
        refused(SponsorFeatureProcesses.LIMIT_SET, s.stranger(), body("featureRowId", rowId, "cashLimit", 800), 404);
        Map<String, Object> proposed = run(SponsorFeatureProcesses.LIMIT_SET, s.member(), body("featureRowId", rowId,
            "cashLimit", 800));
        assertThat(proposed.get("approvalRequestId")).isNotEqualTo(change.get("approvalRequestId"));
        assertThat(codes(refused("APPROVAL_DECIDE", s.member(), body("requestId", change.get("approvalRequestId"),
            "decision", "APPROVE"), 422))).contains("APPROVAL_NOT_PENDING");
        Map<String, Object> row = queue(s.member(), rowId).getFirst();
        assertThat(new BigDecimal(String.valueOf(row.get("cashLimit")))).isEqualByComparingTo("300");
        assertThat(new BigDecimal(String.valueOf(row.get("proposedCashLimit")))).isEqualByComparingTo("800");
        assertThat(new BigDecimal(String.valueOf(mine(s.sponsor(), "SPONSOR_CASH").get("cashLimit"))))
            .isEqualByComparingTo("300");

        decide(s.member(), proposed.get("approvalRequestId"), "APPROVE", null);
        mine = mine(s.sponsor(), "SPONSOR_CASH");
        assertThat(mine).containsEntry("status", "GRANTED").containsEntry("changeStatus", null);
        assertThat(new BigDecimal(String.valueOf(mine.get("cashLimit")))).isEqualByComparingTo("800");
        assertThat(mails(s.sponsor(), "qb.sponsor-feature.limit-changed")).singleElement().asString().contains("800")
            .contains("300");
        assertThat(mine(s.sponsor(), "SPONSOR_CASH")).containsEntry("requestedCashLimit", null);
        // The day the limit in force was set is kept with the change (boards S32b, O2b).
        assertThat(mine(s.sponsor(), "SPONSOR_CASH").get("cashLimitSetAt")).isNotNull();
        assertThat(queue(s.member(), rowId).getFirst()).containsEntry("proposedCashLimit", null);

        // Sent back: cash stays open with 800, and the Sponsor reads the reason; they may apply again.
        Map<String, Object> second = apply(s.sponsor(), "SPONSOR_CASH", null);
        decide(s.member(), second.get("approvalRequestId"), "REJECT", "Run a few cash quizzes first.");
        mine = mine(s.sponsor(), "SPONSOR_CASH");
        assertThat(mine).containsEntry("status", "GRANTED").containsEntry("changeStatus", "REJECTED")
            .containsEntry("rejectReason", "Run a few cash quizzes first.");
        assertThat(new BigDecimal(String.valueOf(mine.get("cashLimit")))).isEqualByComparingTo("800");
        assertThat(mails(s.sponsor(), "qb.sponsor-feature.limit-rejected")).singleElement().asString()
            .contains("Run a few cash quizzes first.").contains("800");
        assertThat(mails(s.sponsor(), "qb.sponsor-feature.rejected")).isEmpty();
        assertThat(apply(s.sponsor(), "SPONSOR_CASH", null)).containsEntry("status", "PENDING");
        assertThat(mine(s.sponsor(), "SPONSOR_CASH")).containsEntry("changeStatus", "PENDING")
            .containsEntry("rejectReason", null);

        // An application, unlike a change, still needs the rules read.
        assertThat(codes(refused(SponsorFeatureProcesses.APPLY, sponsorToken(s.sponsor()), body("feature", "AI",
            "rulesRead", false), 422))).contains(SponsorFeatureCodes.RULES_NOT_READ);
        // Only cash is applied for again once open.
        Map<String, Object> ai = apply(s.sponsor(), "AI", null);
        decide(s.member(), ai.get("approvalRequestId"), "APPROVE", null);
        assertThat(codes(refused(SponsorFeatureProcesses.APPLY, sponsorToken(s.sponsor()), body("feature", "AI",
            "rulesRead", true), 422))).contains(SponsorFeatureCodes.GRANTED);
    }

    /** Whether a draft with the method is refused for the method alone. */
    private boolean methodRefused(String sponsor, String method) {
        String token = sponsorToken(sponsor);
        Map<String, Object> save = complete(version(token, "Method quiz"), unique("Method "), clock.instant(),
            clock.instant().plus(Duration.ofDays(7)));
        save.put("rewardMethod", method);
        var result = client.post().uri("/api/processes/QB_PUBLICATION_SAVE/latest")
            .contentType(MediaType.APPLICATION_JSON).header(HttpHeaders.AUTHORIZATION, token).bodyValue(save)
            .exchange().expectBody(MAP).returnResult();
        Map<String, Object> body = result.getResponseBody();
        if (result.getStatus().value() == 422) {
            return codes(body).contains(PublishingCodes.REWARD_METHOD_NOT_ALLOWED);
        }
        assertThat(result.getStatus().value()).as(String.valueOf(body)).isEqualTo(200);
        @SuppressWarnings("unchecked")
        Map<String, Object> output = (Map<String, Object>) body.get("output");
        return ((List<?>) output.get("problems")).stream().map(p -> ((Map<?, ?>) p).get("code"))
            .anyMatch(PublishingCodes.REWARD_METHOD_NOT_ALLOWED::equals);
    }

    /** The problems of a quote of AI questions (nothing written); only {@value AiCodes#NOT_GRANTED} matters here. */
    private List<Object> aiProblems(String sponsor) {
        String token = sponsorToken(sponsor);
        String quizId = newQuiz(token, unique("AI item "));
        run("QB_QUIZ_SAVE", token, body("quizId", quizId, "title", "AI item", "intro", "About the item",
            "shuffleQuestions", false));
        var result = client.post().uri("/api/processes/" + AiProcesses.QUOTE + "/latest")
            .contentType(MediaType.APPLICATION_JSON).header(HttpHeaders.AUTHORIZATION, token)
            .bodyValue(body("quizId", quizId, "materialIds", List.of(), "count", 1, "difficulty", "MEDIUM",
                "language", "en"))
            .exchange().expectBody(MAP).returnResult();
        return result.getStatus().value() == 200 ? List.of() : codes(result.getResponseBody());
    }

    @Test
    void whatIsOpenedIsWhatTheSaveAndTheAiRequestsLetThrough() {
        Setting s = setting("use");
        assertThat(methodRefused(s.sponsor(), "SPONSOR_CASH")).isTrue();
        assertThat(aiProblems(s.sponsor())).contains(AiCodes.NOT_GRANTED);

        Map<String, Object> cash = apply(s.sponsor(), "SPONSOR_CASH", null);
        Map<String, Object> ai = apply(s.sponsor(), "AI", null);
        // In review is not open.
        assertThat(methodRefused(s.sponsor(), "SPONSOR_CASH")).isTrue();
        assertThat(aiProblems(s.sponsor())).contains(AiCodes.NOT_GRANTED);

        decide(s.member(), cash.get("approvalRequestId"), "APPROVE", null);
        decide(s.member(), ai.get("approvalRequestId"), "APPROVE", null);
        assertThat(methodRefused(s.sponsor(), "SPONSOR_CASH")).isFalse();
        assertThat(aiProblems(s.sponsor())).doesNotContain(AiCodes.NOT_GRANTED);
    }

    @Test
    void aMethodGivenAlreadyIsNotAppliedFor() {
        // Q125b: what the Sponsor's own setting (or the default parameter) gives needs no application; the page shows
        // it as open, and the server refuses one.
        Setting s = setting("given");
        run(com.jabiz.quizbuks.publishing.RewardMethodProcesses.SET, admin(), body("userId", s.sponsor(), "methods",
            List.of("OFFLINE_REDEEM")));
        assertThat(codes(refused(SponsorFeatureProcesses.APPLY, sponsorToken(s.sponsor()), body("feature",
            "OFFLINE_REDEEM", "rulesRead", true), 422))).contains(SponsorFeatureCodes.GRANTED);
        assertThat(query("SELECT 1 FROM qb_sponsor_feature WHERE user_id = ? AND feature = 'OFFLINE_REDEEM'",
            s.sponsor())).isEmpty();
        // Another method is applied for as before.
        assertThat(apply(s.sponsor(), "DIGITAL_PRIZE", null)).containsEntry("status", "PENDING");
    }

    @Test
    void anApplicationNeedsTheRulesReadAndAKnownItem() {
        Setting s = setting("rules");
        assertThat(codes(refused(SponsorFeatureProcesses.APPLY, sponsorToken(s.sponsor()), body("feature", "AI",
            "rulesRead", false), 422))).contains(SponsorFeatureCodes.RULES_NOT_READ);
        assertThat(codes(refused(SponsorFeatureProcesses.APPLY, sponsorToken(s.sponsor()), body("feature",
            "CERTIFICATE", "rulesRead", true), 422))).contains(SponsorFeatureCodes.UNKNOWN);
        assertThat(query("SELECT 1 FROM qb_sponsor_feature WHERE user_id = ?", s.sponsor())).isEmpty();
    }
}
