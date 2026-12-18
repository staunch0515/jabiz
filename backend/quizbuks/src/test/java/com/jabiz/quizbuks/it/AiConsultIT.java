package com.jabiz.quizbuks.it;

import com.jabiz.job.JobDefinition;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.consult.ConsultUpkeep;
import com.jabiz.quizbuks.consult.QbConsult;
import com.jabiz.quizbuks.content.ai.AiCodes;
import com.jabiz.quizbuks.content.ai.ConsultProcesses;
import com.jabiz.quizbuks.content.ai.QbAi;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.runtime.test.TestTokens;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.time.Duration;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Boards SAI, SAI-s and B12 against the stub: a Sponsor's AI consultation, one job a answer charged and limited as
 * their other AI requests, the AI's plan after the round's answers, a failed answer not counted and tried again, the
 * switch, the Sponsor's own only, the administrators' recorded opening and the year's keeping.
 */
class AiConsultIT extends AiItSupport {

    @Autowired
    JobDefinition<ConsultUpkeep.ItemInput> qbAiConsultRetentionJob;

    @BeforeEach
    void consultOn() {
        aiOn();
        if (query("SELECT 1 FROM sys_param_version WHERE param_key = ? AND param_value = 'true'",
            QbParams.AI_CONSULT_ENABLED).isEmpty()) {
            param(QbParams.AI_CONSULT_ENABLED, "true");
        }
        advance(Duration.ofDays(1));
    }

    private static Map<String, Object> consult(Object consultId) {
        return query("SELECT * FROM qb_ai_consult WHERE consult_id = ?", String.valueOf(consultId)).getFirst();
    }

    private static List<Map<String, Object>> messages(Object consultId) {
        return query("SELECT * FROM qb_ai_consult_message WHERE consult_id = ? ORDER BY seq",
            String.valueOf(consultId));
    }

    private Map<String, Object> ask(String token, Object consultId, String answer) {
        return run(ConsultProcesses.ASK, token, body("consultId", consultId, "answer", answer, "language", "zh",
            "aiNoticeVersionNo", noticeVersion()));
    }

    private String consultAdmin() {
        return TestTokens.bearer(tokens, "consult-admin", QbPermissions.AI_CONSULT_READ);
    }

    @Test
    void theAiAsksUntilThePlanAndEachAnswerIsOneChargedJob() {
        String sponsor = newSponsor(unique("s-sai"));
        String token = sponsorFull(sponsor);

        Map<String, Object> first = ask(token, null, "让更多人来店里");
        Object consultId = first.get("consultId");
        assertThat(job(first.get("aiJobId"))).containsEntry("kind", QbAi.KIND_CONSULT)
            .containsEntry("status", QbAi.QUEUED).containsEntry("quiz_id", null);
        // The platform's opening and the answer, waiting.
        assertThat(messages(consultId)).extracting(m -> m.get("role"), m -> m.get("job_status")).containsExactly(
            org.assertj.core.groups.Tuple.tuple(QbConsult.AI, null),
            org.assertj.core.groups.Tuple.tuple(QbConsult.PERSON, QbConsult.QUEUED));
        // One answer at a time.
        assertThat(codes(refused(ConsultProcesses.ASK, token, body("consultId", consultId, "answer", "x",
            "aiNoticeVersionNo", noticeVersion()), 422))).contains(AiCodes.CONSULT_BUSY);

        runJobs();
        assertThat(job(first.get("aiJobId"))).containsEntry("status", QbAi.ANSWERED);
        assertThat(consult(consultId)).containsEntry("answers", java.math.BigDecimal.ONE)
            .containsEntry("status", QbConsult.OPEN).containsEntry("industry", "Tea");
        assertThat(messages(consultId)).hasSize(3).last().satisfies(m -> {
            assertThat(m).containsEntry("role", QbConsult.AI);
            assertThat((String) m.get("body")).contains("\"kind\":\"QUESTION\"").contains("This month");
        });
        assertThat(((Number) usage(sponsor).get("jobs")).intValue()).isPositive();
        // The AI got the Sponsor's own figures, the conversation and the answer; never the Takers'.
        String user = userText(sent().getLast());
        assertThat(user).contains("<sponsor_facts>").contains("<consult_history>").contains("让更多人来店里")
            .contains("must_plan: false");

        // Up to the round's answers: the last one must be the plan.
        for (int i = 0; i < 4; i++) {
            ask(token, consultId, "下个月");
            runJobs();
        }
        assertThat(userText(sent().getLast())).contains("must_plan: true");
        assertThat(consult(consultId)).containsEntry("status", QbConsult.PLANNED)
            .containsEntry("pain", "Only compare prices");
        assertThat((String) messages(consultId).getLast().get("body")).contains("\"kind\":\"PLAN\"")
            .contains("PUBLICATION");

        // The Sponsor's page reads their own; another Sponsor neither reads nor answers it.
        assertThat(items(QbConsult.SPONSOR_MESSAGES, token, Map.of("params", Map.of("consultId", consultId),
            "limit", 50))).hasSize(11);
        assertThat(items(QbConsult.SPONSOR_CONSULTS, token, Map.of("limit", 5))).singleElement()
            .satisfies(row -> assertThat(row).containsEntry("status", QbConsult.PLANNED));
        String other = sponsorFull(newSponsor(unique("s-sai-other")));
        assertThat(items(QbConsult.SPONSOR_MESSAGES, other, Map.of("params", Map.of("consultId", consultId),
            "limit", 50))).isEmpty();
        refused(ConsultProcesses.ASK, other, body("consultId", consultId, "answer", "x", "aiNoticeVersionNo",
            noticeVersion()), 404);
        // Not without the consultation's permission (a Taker, as a clerk: neither holds it).
        refused(ConsultProcesses.ASK, taker(newTaker(unique("t-sai"), "JP")), body("answer", "x"), 403);

        // B12: the administrators' list and figures (no text), and an opening, recorded.
        assertThat(items(QbConsult.ADMIN_RECENT, consultAdmin(), Map.of("params", Map.of("channel", "SPONSOR"),
            "limit", 50))).anySatisfy(row -> assertThat(row).containsEntry("consultId", String.valueOf(consultId))
            .containsEntry("sponsorId", sponsor).doesNotContainKey("body"));
        Map<String, Object> opened = run(ConsultUpkeep.OPEN, consultAdmin(), body("consultId", consultId));
        assertThat((List<?>) opened.get("messages")).hasSize(11);
        assertThat(query("SELECT 1 FROM op_process WHERE process_name = ?", ConsultUpkeep.OPEN)).isNotEmpty();
        // The answers are not in the process log (it outlives the year the conversation is kept).
        assertThat(query("SELECT CAST(input_summary AS text) AS s FROM op_process WHERE process_name = ?",
            ConsultProcesses.ASK)).isNotEmpty().allSatisfy(row -> assertThat(String.valueOf(row.get("s")))
            .doesNotContain("让更多人来店里").doesNotContain("下个月"));
        refused(ConsultUpkeep.OPEN, token, body("consultId", consultId), 403);
    }

    @Test
    void aFailedAnswerIsNotCountedNorChargedAndIsTriedAgain() {
        String token = sponsorFull(newSponsor(unique("s-sai-fail")));
        CLAUDE.script(MESSAGES, answer("claude-opus-5-5", "refusal", null, 500, 0));
        Map<String, Object> first = ask(token, null, "推新品");
        Object consultId = first.get("consultId");
        runJobs();
        assertThat(job(first.get("aiJobId"))).containsEntry("status", QbAi.FAILED);
        Object fee = job(first.get("aiJobId")).get("fee_yen");
        assertThat(fee == null ? 0 : ((Number) fee).intValue()).isZero();
        assertThat(consult(consultId)).containsEntry("answers", java.math.BigDecimal.ZERO);
        assertThat(messages(consultId).getLast()).containsEntry("job_status", QbConsult.FAILED);

        // A new answer waits for the retry; the retry asks again for the same answer.
        assertThat(codes(refused(ConsultProcesses.ASK, token, body("consultId", consultId, "answer", "x",
            "aiNoticeVersionNo", noticeVersion()), 422))).contains(AiCodes.CONSULT_NOTHING_TO_RETRY);
        Map<String, Object> retried = run(ConsultProcesses.ASK, token, body("consultId", consultId, "retry", true,
            "aiNoticeVersionNo", noticeVersion()));
        runJobs();
        assertThat(job(retried.get("aiJobId"))).containsEntry("status", QbAi.ANSWERED);
        assertThat(messages(consultId)).hasSize(3);
        assertThat(messages(consultId).get(1)).containsEntry("job_status", QbConsult.ANSWERED)
            .containsEntry("body", "推新品");
        assertThat(consult(consultId)).containsEntry("answers", java.math.BigDecimal.ONE);
        // Nothing left to retry now.
        assertThat(codes(refused(ConsultProcesses.ASK, token, body("consultId", consultId, "retry", true,
            "aiNoticeVersionNo", noticeVersion()), 422))).contains(AiCodes.CONSULT_NOTHING_TO_RETRY);
    }

    @Test
    void theSwitchClosesItAndAConsultationIsKeptAYear() {
        String token = sponsorFull(newSponsor(unique("s-sai-off")));
        Object consultId = ask(token, null, "员工培训").get("consultId");
        runJobs();

        param(QbParams.AI_CONSULT_ENABLED, "false");
        try {
            assertThat(codes(refused(ConsultProcesses.ASK, token, body("answer", "x", "aiNoticeVersionNo",
                noticeVersion()), 422))).contains(AiCodes.CONSULT_OFF);
        } finally {
            param(QbParams.AI_CONSULT_ENABLED, "true");
        }

        // Kept within the year, deleted after it with its messages.
        execute("UPDATE jabiz_shedlock SET lock_until = locked_at");
        advance(Duration.ofDays(300));
        jobRunner.execute(qbAiConsultRetentionJob, clock.instant());
        assertThat(messages(consultId)).isNotEmpty();
        execute("UPDATE jabiz_shedlock SET lock_until = locked_at");
        advance(Duration.ofDays(66));
        jobRunner.execute(qbAiConsultRetentionJob, clock.instant());
        assertThat(messages(consultId)).isEmpty();
        assertThat(query("SELECT 1 FROM qb_ai_consult WHERE consult_id = ?", String.valueOf(consultId))).isEmpty();
    }
}
