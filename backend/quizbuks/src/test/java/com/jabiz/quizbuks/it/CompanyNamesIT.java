package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.content.ContentLanguages;
import com.jabiz.quizbuks.content.ai.AiCodes;
import com.jabiz.quizbuks.content.ai.AiProcesses;
import com.jabiz.quizbuks.content.ai.QbAi;
import com.jabiz.quizbuks.identity.SponsorStatus;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.quizbuks.setup.QbRoles;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Three languages, package 2 (boards S33i, S5bi; canvas 1797259492-2904): the company or brand is written in one
 * language; on submitting, the AI fills the other two (rows marked {@code AI}), which go to the operator's review with
 * the name; a name not translated asks for none. Afterwards the Sponsor's own and confirmed rows are kept when the
 * name they translate changes (「原文改过」), while the rows still the AI's are filled again.
 */
class CompanyNamesIT extends AiItSupport {

    @AfterEach
    void onlyInserted() {
        assertAccountsOnlyInserted();
    }

    private String applicant(String name) {
        return userWithRole(unique(name), QbRoles.SPONSOR);
    }

    private static Map<String, Object> sponsorRow(String userId) {
        return query("SELECT * FROM qb_sponsor_version WHERE user_id = ? ORDER BY version_no DESC LIMIT 1", userId)
            .getFirst();
    }

    /** The revision the Sponsor's page edits ({@code baseRevision}). */
    private static long revision(String userId) {
        return ((Number) sponsorRow(userId).get("revision")).longValue();
    }

    private static List<Map<String, Object>> nameJobs(String userId) {
        return query("SELECT * FROM qb_ai_job WHERE sponsor_id = ? AND kind = ? ORDER BY requested_at", userId,
            QbAi.KIND_COMPANY_NAME);
    }

    private static String title() {
        return "Name quota " + java.util.UUID.randomUUID();
    }

    private static JsonNode names(Object json) {
        return JSON.readTree(String.valueOf(json));
    }

    private static String status(Object requestId) {
        return (String) query("SELECT status FROM (SELECT DISTINCT ON (request_id) * FROM sys_approval_request_version "
            + "ORDER BY request_id, version_no DESC) r WHERE request_id = ?::uuid", requestId).getFirst().get("status");
    }

    private void decide(Object requestId) {
        run("APPROVAL_DECIDE", sponsorReviewer(), body("requestId", requestId, "decision", "APPROVE"));
        deliverEvents();
    }

    @Test
    void theAiFillsTheOtherTwoNamesForTheReview() {
        aiOn();
        String sara = applicant("yunling");
        String token = tokenOf(sara, QbRoles.SPONSOR);
        Map<String, Object> applied = run("QB_SPONSOR_APPLY", token, body("displayName", "陈静", "company", "云岭茶舍",
            "language", "zh", "acceptTerms", true));
        assertThat(applied).containsEntry("reviewStatus", SponsorStatus.PENDING);
        Object first = applied.get("approvalRequestId");
        assertThat(sponsorRow(sara)).containsEntry("company", "云岭茶舍").containsEntry("company_language", "zh")
            .containsEntry("company_untranslated", false).containsEntry("company_translations", null);
        // One job a language, platform-paid: nothing reserved, no fee.
        assertThat(nameJobs(sara)).hasSize(2).allSatisfy(job -> assertThat(job)
            .containsEntry("status", QbAi.QUEUED).containsEntry("fee_mode", QbAi.FEE_NONE))
            .extracting(job -> names(job.get("params")).get("language").asString())
            .containsExactlyInAnyOrder("ja", "en");

        runJobs();
        assertThat(nameJobs(sara)).allSatisfy(job -> assertThat(job).containsEntry("status", QbAi.ACCEPTED));
        Map<String, Object> filled = sponsorRow(sara);
        JsonNode rows = names(filled.get("company_translations"));
        String hash = ContentLanguages.sourceHash("云岭茶舍");
        for (String language : List.of("ja", "en")) {
            JsonNode row = rows.get(language).get("company");
            assertThat(row.get("text").asString()).isEqualTo("译:云岭茶舍");
            assertThat(row.get("origin").asString()).isEqualTo("AI");
            assertThat(row.get("hash").asString()).isEqualTo(hash);
        }
        // The names are part of what is reviewed: the request is made again for them, the first one superseded.
        Object second = filled.get("approval_request_id");
        assertThat(second).isNotEqualTo(first);
        assertThat(status(first)).isNotEqualTo("PENDING");
        assertThat(status(second)).isEqualTo("PENDING");
        // The operator's review shows them (the operator's list of its sponsors; the platform's page reads the row).
        assertThat(items("qb.operator.sponsors", platformOperatorMember(), Map.of("params", Map.of("userId", sara))))
            .singleElement().satisfies(r -> assertThat(String.valueOf(r.get("companyTranslations")))
                .contains("译:云岭茶舍"));

        decide(second);
        assertThat(sponsorRow(sara)).containsEntry("review_status", SponsorStatus.APPROVED)
            .satisfies(row -> assertThat(names(row.get("company_translations")).get("en").get("company").get("text")
                .asString()).isEqualTo("译:云岭茶舍"));
    }

    @Test
    void aNameNotTranslatedAsksTheAiForNothing() {
        aiOn();
        String sara = applicant("brand");
        Map<String, Object> applied = run("QB_SPONSOR_APPLY", tokenOf(sara, QbRoles.SPONSOR), body("displayName",
            "陈静", "company", "云岭茶舍", "language", "zh", "acceptTerms", true, "companyUntranslated", true));
        assertThat(sponsorRow(sara)).containsEntry("company_untranslated", true)
            .containsEntry("company_translations", null);
        assertThat(nameJobs(sara)).isEmpty();
        runJobs();
        assertThat(sponsorRow(sara)).containsEntry("approval_request_id", applied.get("approvalRequestId"));
    }

    @Test
    void aChangedNameKeepsTheSponsorsRowsAndRefillsTheAis() {
        aiOn();
        String sara = applicant("change");
        String token = tokenOf(sara, QbRoles.SPONSOR);
        Map<String, Object> applied = run("QB_SPONSOR_APPLY", token, body("displayName", "陈静", "company", "云岭茶舍",
            "language", "zh", "acceptTerms", true, "companyNames", Map.of("en", Map.of("text", "Yunling Teahouse"))));
        // The Sponsor wrote English: the AI fills Japanese only.
        assertThat(nameJobs(sara)).singleElement().satisfies(job -> assertThat(names(job.get("params"))
            .get("language").asString()).isEqualTo("ja"));
        runJobs();
        decide(sponsorRow(sara).get("approval_request_id"));
        assertThat(sponsorRow(sara)).containsEntry("review_status", SponsorStatus.APPROVED);
        long revision = revision(sara);

        // The name changes; English is the Sponsor's and stays as it was, marked by its older hash (「原文改过」);
        // Japanese is still the AI's and is filled again for the new name.
        Map<String, Object> saved = run("QB_SPONSOR_PROFILE_SAVE", token, body("displayName", "陈静",
            "company", "云岭茶舍 东京", "baseRevision", revision, "companyNames", Map.of(
                "en", Map.of("text", "Yunling Teahouse"), "ja", Map.of("text", "译:云岭茶舍"))));
        assertThat(saved).containsEntry("approval", "PENDING");
        JsonNode proposed = names(sponsorRow(sara).get("change_company_translations"));
        assertThat(proposed.get("en").get("company").get("hash").asString())
            .isEqualTo(ContentLanguages.sourceHash("云岭茶舍"));
        assertThat(proposed.get("en").get("company").get("origin").asString()).isEqualTo("SPONSOR");
        runJobs();
        Map<String, Object> refilled = sponsorRow(sara);
        JsonNode rows = names(refilled.get("change_company_translations"));
        assertThat(rows.get("ja").get("company").get("text").asString()).isEqualTo("译:云岭茶舍 东京");
        assertThat(rows.get("ja").get("company").get("origin").asString()).isEqualTo("AI");
        assertThat(rows.get("en").get("company").get("text").asString()).isEqualTo("Yunling Teahouse");
        // Takers keep the approved names until the change is approved.
        assertThat(names(refilled.get("company_translations")).get("ja").get("company").get("text").asString())
            .isEqualTo("译:云岭茶舍");
        assertThat(refilled).containsEntry("change_status", SponsorStatus.PENDING);
        decide(refilled.get("change_request_id"));
        assertThat(sponsorRow(sara)).containsEntry("company", "云岭茶舍 东京").containsEntry("change_status", null)
            .satisfies(row -> assertThat(names(row.get("company_translations")).get("ja").get("company").get("text")
                .asString()).isEqualTo("译:云岭茶舍 东京"));
        assertThat(applied).isNotNull();
    }

    /**
     * 需求方 2026-12-16: the platform's name jobs, started in the new Sponsor's name and paid by the platform, take
     * none of the Sponsor's two AI jobs at a time (nor of the day's requests); they still run as every job.
     */
    @Test
    void thePlatformsNameJobsTakeNoneOfTheSponsorsOpenJobs() {
        aiOn();
        param(QbParams.AI_SPONSOR_DAILY_JOBS, "2");
        try {
            String sara = applicant("quota");
            String token = tokenOf(sara, QbRoles.SPONSOR);
            run("QB_SPONSOR_APPLY", token, body("displayName", "陈静", "company", "云岭茶舍", "language", "zh",
                "acceptTerms", true));
            decide(sponsorRow(sara).get("approval_request_id"));
            openFeatures(sara, "AI");
            // The two name jobs are still open (the AI has not answered them yet).
            assertThat(nameJobs(sara)).hasSize(2)
                .allSatisfy(job -> assertThat(job).containsEntry("status", QbAi.QUEUED));

            List<String> a = quizWithArticle(token, title(), "A.");
            List<String> b = quizWithArticle(token, title(), "B.");
            List<String> c = quizWithArticle(token, title(), "C.");
            request(token, a.get(0), List.of(a.get(1)), 1);
            request(token, b.get(0), List.of(b.get(1)), 1);
            assertThat(codes(refused(AiProcesses.REQUEST, token, requestInput(c.get(0), List.of(c.get(1)), 1), 422)))
                .contains(AiCodes.TOO_MANY_OPEN).contains(AiCodes.DAILY_LIMIT);

            runJobs();
            assertThat(nameJobs(sara)).hasSize(2)
                .allSatisfy(job -> assertThat(job).containsEntry("status", QbAi.ACCEPTED));
            assertThat(query("SELECT status FROM qb_ai_job WHERE sponsor_id = ? AND kind = ?", sara,
                QbAi.KIND_QUESTIONS)).hasSize(2).allSatisfy(job -> assertThat(job).containsEntry("status", QbAi.READY));
        } finally {
            param(QbParams.AI_SPONSOR_DAILY_JOBS, "20");
        }
    }

    @Test
    void thePlatformPaysForTheDaysNumberOfNamesAndDiscardsOneNoLongerWanted() {
        aiOn();
        param(QbParams.AI_SPONSOR_DAILY_JOBS, "3");
        try {
            String sara = applicant("capped");
            String token = tokenOf(sara, QbRoles.SPONSOR);
            run("QB_SPONSOR_APPLY", token, body("displayName", "陈静", "company", "云岭茶舍", "language", "zh",
                "acceptTerms", true));
            runJobs();
            decide(sponsorRow(sara).get("approval_request_id"));
            assertThat(nameJobs(sara)).hasSize(2);

            // A new name: both rows are the AI's again, but one job is left of the day's three.
            run("QB_SPONSOR_PROFILE_SAVE", token, body("displayName", "陈静", "company", "云岭茶舍 二",
                "baseRevision", revision(sara)));
            assertThat(nameJobs(sara)).hasSize(3);
            // Renamed again before it answers: none is left, and the answer for the name before is not put in.
            run("QB_SPONSOR_PROFILE_SAVE", token, body("displayName", "陈静", "company", "云岭茶舍 三",
                "baseRevision", revision(sara)));
            assertThat(nameJobs(sara)).hasSize(3);
            runJobs();
            String second = ContentLanguages.sourceHash("云岭茶舍 二");
            assertThat(nameJobs(sara)).filteredOn(job -> second.equals(names(job.get("params")).get("sourceHash")
                    .asString()))
                .singleElement().satisfies(job -> assertThat(job).containsEntry("status", QbAi.DISCARDED)
                    .containsEntry("candidates", null));
            assertThat(sponsorRow(sara)).containsEntry("change_company", "云岭茶舍 三")
                .containsEntry("change_company_translations", null);
        } finally {
            param(QbParams.AI_SPONSOR_DAILY_JOBS, "20");
        }
    }

    @Test
    void theAisNamesDoNotRefuseWhatTheSponsorWasEditing() {
        // The page read the onboarding before the AI answered: its name rows came in while the Sponsor typed. They
        // are not the Sponsor's edit to lose against: the application and, once approved, the change are taken.
        aiOn();
        String sara = applicant("meanwhile");
        String token = tokenOf(sara, QbRoles.SPONSOR);
        run("QB_SPONSOR_APPLY", token, body("displayName", "陈静", "company", "云岭茶舍", "language", "zh",
            "acceptTerms", true));
        long applying = revision(sara);
        runJobs();
        assertThat(names(sponsorRow(sara).get("company_translations")).get("ja")).isNotNull();
        Map<String, Object> reapplied = run("QB_SPONSOR_APPLY", token, body("displayName", "陈静",
            "company", "云岭茶舍", "intro", "云南的茶。", "language", "zh", "acceptTerms", true,
            "baseRevision", applying));
        assertThat(reapplied).containsEntry("reviewStatus", SponsorStatus.PENDING);
        // The AI's rows stay: the page sent none for them.
        assertThat(names(sponsorRow(sara).get("company_translations")).get("en").get("company").get("text")
            .asString()).isEqualTo("译:云岭茶舍");

        // Approved before the AI answers (as the e2e's operator does): its names come as a change of their own,
        // and the Sponsor's rename, from the page read before them, goes to the review instead.
        String yuki = applicant("approved-first");
        String yukiToken = tokenOf(yuki, QbRoles.SPONSOR);
        run("QB_SPONSOR_APPLY", yukiToken, body("displayName", "陈静", "company", "云岭茶舍", "language", "zh",
            "acceptTerms", true));
        decide(sponsorRow(yuki).get("approval_request_id"));
        assertThat(sponsorRow(yuki)).containsEntry("review_status", SponsorStatus.APPROVED);
        long approved = revision(yuki);
        runJobs();
        assertThat(sponsorRow(yuki)).containsEntry("change_status", SponsorStatus.PENDING);
        Map<String, Object> saved = run("QB_SPONSOR_PROFILE_SAVE", yukiToken, body("displayName", "陈静",
            "company", "云岭茶舍 东京", "baseRevision", approved));
        assertThat(saved).containsEntry("approval", "PENDING");
        assertThat(sponsorRow(yuki)).containsEntry("change_company", "云岭茶舍 东京")
            .containsEntry("change_status", SponsorStatus.PENDING);

        // What the Sponsor changed elsewhere still refuses a page read before it.
        run("QB_SPONSOR_PROFILE_SAVE", yukiToken, body("displayName", "陈静", "company", "云岭茶舍 大阪",
            "baseRevision", revision(yuki)));
        assertThat(codes(refused("QB_SPONSOR_PROFILE_SAVE", yukiToken, body("displayName", "陈静",
            "company", "云岭茶舍 京都", "baseRevision", approved), 422))).contains("QB_SPONSOR_CHANGED");
    }

    @Test
    void aNameInAnUnknownLanguageOrTooLongIsRefused() {
        String sara = applicant("refused");
        String token = tokenOf(sara, QbRoles.SPONSOR);
        assertThat(codes(refused("QB_SPONSOR_APPLY", token, body("displayName", "陈静", "company", "云岭茶舍",
            "language", "zh", "acceptTerms", true, "companyNames", Map.of("ko", Map.of("text", "운령"))), 422)))
            .contains("QB_COMPANY_NAME_LANGUAGE");
        assertThat(codes(refused("QB_SPONSOR_APPLY", token, body("displayName", "陈静", "company", "云岭茶舍",
            "language", "zh", "acceptTerms", true, "companyNames", Map.of("en", Map.of("text", "x".repeat(500)))),
            422))).contains("QB_COMPANY_NAME_TOO_LONG");
    }
}
