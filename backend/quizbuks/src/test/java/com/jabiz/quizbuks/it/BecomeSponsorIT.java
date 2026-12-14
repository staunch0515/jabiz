package com.jabiz.quizbuks.it;

import static org.assertj.core.api.Assertions.assertThat;

import com.jabiz.quizbuks.fee.FeeCreditRules;
import com.jabiz.quizbuks.operator.PushCodes;
import com.jabiz.quizbuks.operator.QbOperators;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.quizbuks.setup.QbRoles;
import java.math.BigDecimal;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestMethodOrder;

/**
 * Q124 (docs/quizbuks/plans/Q124-become-sponsor-push.md): becoming a Sponsor by an operator's push code. The operator
 * makes a code ({@value PushCodes#ISSUE}) and may stop it and make another; the gate quiz started with a code records
 * it on the attempt, may be tried again until passed (a new round, the questions reshuffled) and is final once passed;
 * the application assigns the operator of the passing attempt's code (never the person's choice, and an existing
 * Sponsor keeps theirs), falling back to the operator of new Sponsors with a notice when the code's operator no longer
 * takes Sponsors; the approval grants the platform fee Kudos as the parameters were at the pass, once; and a passer
 * asks for the sign-in link to the Sponsor app by mail.
 */
// The tests share a schema, and so the gate and the grant's parameters.
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class BecomeSponsorIT extends TreeItSupport {

    @org.springframework.beans.factory.annotation.Autowired
    @org.springframework.beans.factory.annotation.Qualifier("qbBecomeSponsorGrantRetryJob")
    com.jabiz.job.JobDefinition<com.jabiz.quizbuks.fee.FeeCredits.SponsorRef> retryJob;

    private String issue(String session, boolean replace) {
        return (String) run(PushCodes.ISSUE, session, body("replace", replace)).get("code");
    }

    private Map<String, Object> publicCode(String code) {
        List<Map<String, Object>> rows = anonymousItems("qb.public.push-code", Map.of("code", code));
        return rows.isEmpty() ? null : rows.getFirst();
    }

    private List<Map<String, Object>> anonymousItems(String template, Map<String, Object> params) {
        StringBuilder uri = new StringBuilder("/api/public/queries/" + template + "?");
        params.forEach((key, value) -> uri.append("p.").append(key).append('=').append(value).append('&'));
        Map<String, Object> page = client.get().uri(uri.toString()).exchange().expectStatus().isOk()
            .expectBody(MAP).returnResult().getResponseBody();
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> items = (List<Map<String, Object>>) page.get("items");
        return items;
    }

    private Map<String, Object> startGate(String userId, String code) {
        Map<String, Object> input = body("publicationId", sponsorGate().publicationId());
        if (code != null) {
            input.put("pushCode", code);
        }
        return run("QB_ATTEMPT_START", taker(userId), input);
    }

    private Map<String, Object> gateAttempt(String userId) {
        return query("SELECT * FROM qb_attempt WHERE user_id = ? AND publication_id = CAST(? AS uuid)", userId,
            sponsorGate().publicationId()).getFirst();
    }

    private Map<String, Object> applied(String userId) {
        return run("QB_SPONSOR_APPLY", tokenOf(userId, QbRoles.SPONSOR), body("displayName", "Chen", "company",
            "Company of " + userId, "intro", "We roast coffee.", "acceptTerms", true));
    }

    private Map<String, Object> assignment(String userId) {
        return query("SELECT * FROM qb_sponsor_operator WHERE user_id = ?", userId).getFirst();
    }

    private Map<String, Object> becomeSponsorRow(String userId, String code) {
        Map<String, Object> params = code == null ? Map.of() : Map.of("code", code);
        return items("qb.app.become-sponsor", taker(userId), Map.of("params", params)).getFirst();
    }

    private void param(String key, String value) {
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("paramKey", key);
        values.put("value", value);
        Map<String, Object> change = run("CONTROL_CHANGE_PROPOSE", proposer(), body("targetEntity", "SysParam",
            "values", values, "reason", "Q124 test"));
        run("CONTROL_CHANGE_PUBLISH", financeAdmin(), body("changeId", change.get("changeId")));
    }

    @Test
    @Order(1)
    void anOperatorsCodeIsMadeOnceStoppedAndMadeAgain() {
        NewOperator operator = officialOperator("Q124 codes");
        String lead = memberSession(operator.leadId(), operator.operatorId());
        String code = issue(lead, false);
        assertThat(code).matches(PushCodes.FORMAT);
        // Asked again without replacing: the same code.
        assertThat(issue(lead, false)).isEqualTo(code);
        assertThat(publicCode(code)).containsEntry("active", true).containsEntry("operatorName",
            query("SELECT name FROM qb_operator WHERE operator_id = ?", operator.operatorId())
                .getFirst().get("name"));

        // Stopped and made again: the old one names nobody, and starting the gate quiz by it is refused (㉕+c).
        String next = issue(lead, true);
        assertThat(next).isNotEqualTo(code).matches(PushCodes.FORMAT);
        assertThat(publicCode(code)).containsEntry("active", false).containsEntry("operatorName", null);
        assertThat(publicCode(next)).containsEntry("active", true);
        String taker = verifiedUser(unique("q124-stopped"));
        profile(taker, "JP");
        Map<String, Object> input = body("publicationId", sponsorGate().publicationId(), "pushCode", code);
        assertThat(String.valueOf(refused("QB_ATTEMPT_START", taker(taker), input, 422).get("violations")))
            .contains(PushCodes.STOPPED);
        assertThat(becomeSponsorRow(taker, code)).containsEntry("codeGiven", true).containsEntry("codeActive", false)
            .containsEntry("codeOperatorName", null);
    }

    @Test
    @Order(2)
    void theGateQuizIsTriedAgainUntilPassedAndIsOpenToWhoIsNotAScholar() {
        NewOperator operator = officialOperator("Q124 retry");
        String code = issue(memberSession(operator.leadId(), operator.operatorId()), false);
        // The scholar gate is named, and this Taker has not lit it: the gate quiz is open to them all the same.
        Gate scholar = gate();
        nameGate(QbParams.TREE_GATE_SCHOLAR, scholar);
        String taker = verifiedUser(unique("q124-retry"));
        profile(taker, "JP");

        String first = (String) startGate(taker, code).get("attemptId");
        assertThat(submit(taker(taker), first, answers(true, false))).containsEntry("passed", false);
        assertThat(gateAttempt(taker)).containsEntry("push_code", code);
        assertThat(((Number) gateAttempt(taker).get("round")).intValue()).isEqualTo(1);
        assertThat(becomeSponsorRow(taker, code)).containsEntry("passed", false).containsEntry("codeActive", true);

        // Again, from the App's own row (no code): a new attempt, round 2, keeping the code the first try came by;
        // the failed one is gone.
        String second = (String) startGate(taker, null).get("attemptId");
        assertThat(second).isNotEqualTo(first);
        assertThat(gateAttempt(taker)).containsEntry("attempt_id", second).containsEntry("push_code", code);
        assertThat(((Number) gateAttempt(taker).get("round")).intValue()).isEqualTo(2);
        assertThat(submit(taker(taker), second, answers(true, true))).containsEntry("passed", true);

        // Passed: final. The page names the operator of the code it passed by.
        Map<String, Object> row = becomeSponsorRow(taker, null);
        assertThat(row).containsEntry("gated", true).containsEntry("passed", true)
            .containsEntry("operatorReason", "PUSH");
        assertThat(((Number) row.get("round")).intValue()).isEqualTo(2);
        assertThat(row.get("passedAt")).isNotNull();
        assertThat(String.valueOf(refused("QB_ATTEMPT_START", taker(taker), body("publicationId",
            sponsorGate().publicationId()), 422).get("violations"))).isNotBlank();

        // The gate quiz is not in the feed.
        assertThat(String.valueOf(items("qb.app.feed", taker(taker), body("params",
            body("at", clock.instant().toString()), "limit", 200))))
            .doesNotContain(sponsorGate().publicationId());
    }

    @Test
    @Order(3)
    void theApplicationGoesToTheCodesOperatorAndTheGrantFollowsTheApproval() {
        param(QbParams.FEE_CREDIT_GRANT_ENABLED, "true");
        BigDecimal atPass = new BigDecimal(String.valueOf(query("SELECT param_value AS v FROM sys_param_version "
            + "WHERE param_key = ? ORDER BY version_no DESC LIMIT 1", QbParams.FEE_CREDIT_GRANT_BASIC).getFirst()
            .get("v")).replaceAll("[^0-9]", ""));
        NewOperator operator = officialOperator("Q124 apply");
        String code = issue(memberSession(operator.leadId(), operator.operatorId()), false);
        String taker = verifiedUser(unique("q124-apply"));
        passSponsorGate(code, taker);
        assertThat(((Number) items("qb.app.become-sponsor-grant", taker(taker), Map.of("params", Map.of("at",
            gateAttempt(taker).get("submitted_at").toString().replace(' ', 'T') + "Z"))).getFirst()
            .get("grantAmount")).intValue()).isEqualTo(atPass.intValue());

        // The amount changes after the pass: the grant is the pass's.
        clock.set(clock.instant().plus(Duration.ofMinutes(1)));
        param(QbParams.FEE_CREDIT_GRANT_BASIC, atPass.add(BigDecimal.valueOf(1000)).toPlainString());

        Map<String, Object> application = applied(taker);
        assertThat(assignment(taker)).containsEntry("operator_id", operator.operatorId())
            .containsEntry("assigned_by", QbOperators.BY_PUSH_PREFIX + code);
        // Nothing before the approval.
        assertThat(query("SELECT * FROM qb_fee_credit_grant WHERE sponsor_id = ?", taker)).isEmpty();
        if (!"APPROVED".equals(application.get("reviewStatus"))) {
            String reviewer = memberSession(operator.leadId(), operator.operatorId());
            run("APPROVAL_DECIDE", reviewer, body("requestId", application.get("approvalRequestId"), "decision",
                "APPROVE"));
        }
        deliverEvents();
        List<Map<String, Object>> grants = query("SELECT * FROM qb_fee_credit_grant WHERE sponsor_id = ?", taker);
        assertThat(grants).singleElement().satisfies(grant -> {
            assertThat(grant).containsEntry("source_key", FeeCreditRules.ONBOARDING_KEY);
            assertThat(((BigDecimal) grant.get("amount")).intValue()).isEqualTo(atPass.intValue());
        });
        // Delivered again: still one.
        deliverEvents();
        assertThat(query("SELECT * FROM qb_fee_credit_grant WHERE sponsor_id = ?", taker)).hasSize(1);
        param(QbParams.FEE_CREDIT_GRANT_BASIC, atPass.toPlainString());
    }

    @Test
    @Order(4)
    void aStoppedOperatorsPassersGoToTheOperatorOfNewSponsorsAndAreTold() {
        NewOperator operator = officialOperator("Q124 fallback");
        String code = issue(memberSession(operator.leadId(), operator.operatorId()), false);
        String taker = verifiedUser(unique("q124-fallback"));
        passSponsorGate(code, taker);

        Map<String, Object> row = query("SELECT * FROM qb_operator WHERE operator_id = ?",
            operator.operatorId()).getFirst();
        run("QB_OPERATOR_SAVE", operatorsAdmin(), body("operatorId", operator.operatorId(), "name", row.get("name"),
            "contactName", row.get("contact_name"), "contactEmail", row.get("contact_email"), "status", "SUSPENDED",
            "baseRevision", row.get("revision")));
        assertThat(becomeSponsorRow(taker, null)).containsEntry("operatorReason", "FALLBACK")
            .containsEntry("operatorPlatform", true);

        applied(taker);
        deliverEvents();
        assertThat(assignment(taker)).containsEntry("operator_id", platformOperator())
            .containsEntry("assigned_by", QbOperators.BY_PUSH_FALLBACK);
        assertThat(query("SELECT 1 FROM sys_outbox_event WHERE event_type = ? AND payload ->> 'userId' = ?",
            com.jabiz.quizbuks.operator.OperatorProcesses.OPERATOR_CHANGED_EVENT, taker)).hasSize(1);
    }

    @Test
    @Order(5)
    void anExistingSponsorKeepsTheirOperator() {
        // Passed and onboarded with the platform's operator (no code), then shown another operator's code.
        String sponsor = verifiedUser(unique("q124-existing"));
        unlockSponsor(sponsor);
        onboard(sponsor);
        Object before = assignment(sponsor).get("operator_id");
        NewOperator operator = officialOperator("Q124 other");
        String code = issue(memberSession(operator.leadId(), operator.operatorId()), false);
        assertThat(becomeSponsorRow(sponsor, code)).containsEntry("operatorReason", "ASSIGNED")
            .containsEntry("codeActive", true);
        // The pass is final: the code cannot start it again, and the assignment stays.
        refused("QB_ATTEMPT_START", taker(sponsor), body("publicationId", sponsorGate().publicationId(),
            "pushCode", code), 422);
        assertThat(assignment(sponsor).get("operator_id")).isEqualTo(before);
    }

    @Test
    @Order(6)
    void theDailyJobGrantsWhatTheApprovalMissed() {
        // The grants are on (test 3). Banned when the approval is applied: nothing; unbanned, the daily job grants it.
        param(QbParams.FEE_CREDIT_GRANT_ENABLED, "true");
        NewOperator operator = officialOperator("Q124 retry job");
        String code = issue(memberSession(operator.leadId(), operator.operatorId()), false);
        String taker = verifiedUser(unique("q124-retry-job"));
        passSponsorGate(code, taker);
        Map<String, Object> application = applied(taker);
        String boss = tokenOf(userWithRole(unique("q124-boss"), QbRoles.ADMIN_SUPER), QbRoles.ADMIN_SUPER);
        if (!"APPROVED".equals(application.get("reviewStatus"))) {
            run("APPROVAL_DECIDE", memberSession(operator.leadId(), operator.operatorId()), body("requestId",
                application.get("approvalRequestId"), "decision", "APPROVE"));
        }
        run("QB_USER_BAN", boss, body("userId", taker, "reason", "Checking"));
        deliverEvents();
        assertThat(query("SELECT * FROM qb_fee_credit_grant WHERE sponsor_id = ?", taker)).isEmpty();

        run(com.jabiz.quizbuks.identity.BanProcesses.UNBAN, boss, body("userId", taker, "note", "Cleared"));
        jobRunner.run(retryJob, clock.instant());
        assertThat(query("SELECT * FROM qb_fee_credit_grant WHERE sponsor_id = ?", taker)).singleElement()
            .satisfies(grant -> assertThat(grant).containsEntry("source_key", FeeCreditRules.ONBOARDING_KEY));
        // Again: nothing more (the template no longer lists them).
        jobRunner.run(retryJob, clock.instant().plusSeconds(1));
        assertThat(query("SELECT * FROM qb_fee_credit_grant WHERE sponsor_id = ?", taker)).hasSize(1);

        // O1: the operator's figures count that one person through the code (and not the people).
        String day = java.time.LocalDate.ofInstant(clock.instant(), java.time.ZoneOffset.UTC).toString();
        List<Map<String, Object>> recruit = items("qb.operator.recruit", memberSession(operator.leadId(),
            operator.operatorId()), Map.of("params", Map.of("from", java.time.LocalDate.parse(day).minusDays(1).toString(),
            "to", java.time.LocalDate.parse(day).plusDays(1).toString(), "zone", "UTC")));
        assertThat(recruit).singleElement().satisfies(row -> {
            assertThat(row).containsEntry("code", code).doesNotContainKey("userId");
            assertThat(((Number) row.get("passes")).intValue()).isEqualTo(1);
            assertThat(((Number) row.get("applied")).intValue()).isEqualTo(1);
            assertThat(((Number) row.get("approved")).intValue()).isEqualTo(1);
        });
    }

    @Test
    @Order(7)
    void aPassOutlivesTheQuizPublishedAgainAndAnAttemptGoesOnAfterItsCodeStopped() {
        NewOperator operator = officialOperator("Q124 again");
        String lead = memberSession(operator.leadId(), operator.operatorId());
        String code = issue(lead, false);
        String passer = verifiedUser(unique("q124-again"));
        passSponsorGate(code, passer);
        // The pass is recorded apart from the attempt, with its code.
        assertThat(query("SELECT * FROM qb_become_sponsor_pass WHERE user_id = ?", passer)).singleElement()
            .satisfies(row -> assertThat(row).containsEntry("push_code", code)
                .containsEntry("publication_id", sponsorGate().publicationId()));

        // An attempt in progress, begun by the code, goes on after the code is stopped (only new starts are refused).
        String answering = verifiedUser(unique("q124-going"));
        profile(answering, "JP");
        String going = (String) startGate(answering, code).get("attemptId");
        issue(lead, true);
        assertThat(startGate(answering, code)).containsEntry("attemptId", going);

        // The official quiz is published again: the parameter names another publication. The pass still counts.
        nameSponsorGate(java.util.UUID.randomUUID().toString());
        try {
            assertThat(becomeSponsorRow(passer, null)).containsEntry("passed", true)
                .containsEntry("operatorReason", "PUSH");
            applied(passer);
            assertThat(assignment(passer)).containsEntry("operator_id", operator.operatorId())
                .containsEntry("assigned_by", QbOperators.BY_PUSH_PREFIX + code);
        } finally {
            nameSponsorGate(sponsorGate().publicationId());
        }
    }

    private void named(String userId, String name) {
        run("QB_PROFILE_SAVE", com.jabiz.runtime.test.TestTokens.bearer(tokens, userId,
            com.jabiz.quizbuks.QbPermissions.ME), body("displayName", name, "countryCode", "JP",
            "preferredCurrency", "JPY"));
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> recruits(String session) {
        return (List<Map<String, Object>>) run(com.jabiz.quizbuks.operator.OperatorRecruits.PROCESS, session, body())
            .get("recruits");
    }

    /**
     * O1's list (plan §1.9, the coordinator's answer of 2026-12-14): who passed by the operator's own codes over the last
     * {@code qb.operator.recruit-days} days by the server's clock; before applying their profile's name only, never an
     * address or a user id; once they applied to this operator their company and review; another operator's passes
     * never; the template is not the operators' to run with a window of their own.
     */
    @Test
    @Order(8)
    void anOperatorListsWhoItsCodesBroughtLatelyByNameOnlyUntilTheyApply() {
        NewOperator mine = officialOperator("Q124 recruits");
        NewOperator other = officialOperator("Q124 recruits other");
        String lead = memberSession(mine.leadId(), mine.operatorId());
        String otherLead = memberSession(other.leadId(), other.operatorId());
        String code = issue(lead, false);
        String otherCode = issue(otherLead, false);

        String early = verifiedUser(unique("q124-early"));
        named(early, "Early Bird");
        passSponsorGate(code, early);
        clock.set(clock.instant().plus(Duration.ofDays(31)));

        String waiting = verifiedUser(unique("q124-waiting"));
        named(waiting, "Wang Xiaoyu");
        passSponsorGate(code, waiting);
        clock.set(clock.instant().plus(Duration.ofMinutes(5)));
        String applying = verifiedUser(unique("q124-applying"));
        named(applying, "Chen Jing");
        passSponsorGate(code, applying);
        applied(applying);
        String elsewhere = verifiedUser(unique("q124-elsewhere"));
        named(elsewhere, "Mori Sho");
        passSponsorGate(otherCode, elsewhere);

        // The sessions made before the clock moved have expired: new ones.
        lead = memberSession(mine.leadId(), mine.operatorId());
        otherLead = memberSession(other.leadId(), other.operatorId());
        List<Map<String, Object>> rows = recruits(lead);
        // The latest pass first; the one before the window is not there.
        // The name is the profile's as it is now (the application saved "Chen" as the name).
        assertThat(rows).extracting(row -> row.get("name")).containsExactly("Chen", "Wang Xiaoyu");
        assertThat(rows.get(0)).containsEntry("company", "Company of " + applying)
            .containsEntry("reviewStatus", "PENDING").containsEntry("sponsorId", applying)
            .satisfies(row -> assertThat(row.get("appliedAt")).isNotNull());
        // Not applied: the name and the pass, nothing else.
        assertThat(rows.get(1)).satisfies(row -> {
            assertThat(row.get("passedAt")).isNotNull();
            assertThat(java.util.Arrays.asList(row.get("company"), row.get("sponsorId"), row.get("reviewStatus"),
                row.get("appliedAt"))).containsOnlyNulls();
        });
        String answer = String.valueOf(rows);
        assertThat(answer).doesNotContain(waiting, "@", early, elsewhere);
        assertThat(rows.getFirst().keySet()).containsExactlyInAnyOrder("name", "passedAt", "appliedAt",
            "reviewStatus", "company", "sponsorId");

        // The other operator sees its own only.
        assertThat(recruits(otherLead)).extracting(row -> row.get("name")).containsExactly("Mori Sho");
        // The window is the server's: the template is not the operators' (whatever moment they would give).
        templateRefused(com.jabiz.quizbuks.operator.OperatorRecruits.TEMPLATE, lead);

        // The figures with no period: every day (board O1, "all"), the early pass included.
        List<Map<String, Object>> figures = items("qb.operator.recruit", lead,
            Map.of("params", Map.of("zone", "UTC")));
        assertThat(figures).singleElement().satisfies(row -> {
            assertThat(row).containsEntry("code", code);
            assertThat(((Number) row.get("passes")).intValue()).isEqualTo(3);
            assertThat(((Number) row.get("applied")).intValue()).isEqualTo(1);
        });
    }

    private void templateRefused(String template, String session) {
        client.post().uri("/api/queries/" + template).header("Authorization", session)
            .bodyValue(Map.of("params", Map.of("since", clock.instant().toString())))
            .exchange().expectStatus().isForbidden();
    }
}
