package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.consult.QbConsult;
import com.jabiz.quizbuks.content.ai.AiCodes;
import com.jabiz.quizbuks.content.ai.ConsultJob;
import com.jabiz.quizbuks.content.ai.ConsultVisitorProcesses;
import com.jabiz.quizbuks.content.ai.QbAi;
import com.jabiz.quizbuks.setup.QbParams;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;

import java.math.BigDecimal;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Board B11 against the stub: a business-site visitor's AI consultation, run anonymously (platform decision D100) and
 * paid by the platform: the opening, five answers and the plan, the round's secret (a wrong one is a 404 like none),
 * a failed answer not counted and tried again, the day's total of all visitors, the switch, nothing of the visitor in
 * the process record, and the "became a Sponsor" mark (board B12) that says only yes.
 */
class AiConsultVisitorIT extends AiItSupport {

    @BeforeEach
    void consultOn() {
        aiOn();
        if (query("SELECT 1 FROM sys_param_version WHERE param_key = ? AND param_value = 'true'",
            QbParams.AI_CONSULT_ENABLED).isEmpty()) {
            param(QbParams.AI_CONSULT_ENABLED, "true");
        }
        param(QbParams.AI_CONSULT_VISITOR_DAILY, "1000");
        advance(Duration.ofDays(1));
    }

    /** The visitor's call: no token, as the business site's page makes it. */
    private Map<String, Object> visitor(String process, Map<String, Object> input, int status) {
        byte[] body = client.post().uri("/api/public/processes/" + process)
            .contentType(MediaType.APPLICATION_JSON).header("Accept-Language", "zh").bodyValue(input)
            .exchange().expectStatus().isEqualTo(status).expectBody().returnResult().getResponseBody();
        return body == null || body.length == 0 ? Map.of() : JSON.readValue(body, Map.class);
    }

    private Map<String, Object> ask(Object consultId, Object secret, UUID key, String answer) {
        Map<String, Object> input = new LinkedHashMap<>();
        input.put("consultId", consultId);
        input.put("roundKey", secret);
        input.put("visitorKey", key);
        input.put("answer", answer);
        input.put("language", "zh");
        return visitor(ConsultVisitorProcesses.ASK, input, 200);
    }

    private Map<String, Object> read(Object consultId, Object secret, int status) {
        Map<String, Object> input = new LinkedHashMap<>();
        input.put("consultId", consultId);
        input.put("roundKey", secret);
        input.put("language", "zh");
        return visitor(ConsultVisitorProcesses.READ, input, status);
    }

    /** The platform starts the jobs the visitors' answers wait for, then the stub answers them. */
    private void answerAll() {
        deliverEvents();
        runJobs();
    }

    private static Map<String, Object> consult(Object consultId) {
        return query("SELECT * FROM qb_ai_consult WHERE consult_id = ?", String.valueOf(consultId)).getFirst();
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> messagesOf(Map<String, Object> read) {
        return (List<Map<String, Object>>) read.get("messages");
    }

    @Test
    void aVisitorAnswersFiveTimesFreeAndGetsThePlan() {
        // Before a round: open, the free answers and the first question, the platform's own.
        Map<String, Object> before = read(null, null, 200);
        assertThat(before).containsEntry("open", true).containsEntry("maxAnswers", 5);
        assertThat((String) before.get("opening")).contains("你做什么行业？").contains("零售与自有品牌");

        UUID key = UUID.randomUUID();
        Map<String, Object> first = ask(null, null, key, "零售与自有品牌：云南的茶叶");
        Object consultId = first.get("consultId");
        String secret = (String) first.get("newRoundKey");
        assertThat(secret).hasSizeGreaterThan(40);
        assertThat(consult(consultId)).containsEntry("channel", QbConsult.VISITOR)
            .containsEntry("visitor_key", key.toString()).containsEntry("sponsor_id", null)
            .doesNotContainValue(secret);
        // Waiting: the round reads its opening and the answer; one answer at a time.
        assertThat(messagesOf(read(consultId, secret, 200))).extracting(m -> m.get("role"), m -> m.get("state"))
            .containsExactly(org.assertj.core.groups.Tuple.tuple(QbConsult.AI, null),
                org.assertj.core.groups.Tuple.tuple(QbConsult.PERSON, QbConsult.QUEUED));
        assertThat(codes(visitor(ConsultVisitorProcesses.ASK, Map.of("consultId", consultId, "roundKey", secret,
            "answer", "x"), 422))).contains(AiCodes.CONSULT_BUSY);

        answerAll();
        // The platform's job: its own type, the system's request, no fee; the AI got the Sponsor page's materials.
        Map<String, Object> job = query("SELECT * FROM qb_ai_job WHERE kind = ? AND sponsor_id = ?"
            + " ORDER BY requested_at DESC LIMIT 1", QbAi.KIND_CONSULT, com.jabiz.context.RequestContext.SYSTEM_ACTOR).getFirst();
        assertThat(job).containsEntry("status", QbAi.ANSWERED).containsEntry("fee_mode", QbAi.FEE_NONE);
        assertThat(query("SELECT 1 FROM sys_external_job WHERE job_type = ?", ConsultJob.VISITOR_TYPE)).isNotEmpty();
        String user = userText(sent().getLast());
        assertThat(user).contains("VISITOR").contains("零售与自有品牌：云南的茶叶").doesNotContain("<sponsor_facts>")
            .doesNotContain(key.toString());
        Map<String, Object> answered = read(consultId, secret, 200);
        assertThat(answered).containsEntry("answers", 1).containsEntry("status", QbConsult.OPEN);
        assertThat(messagesOf(answered)).hasSize(3).last().satisfies(m ->
            assertThat((String) m.get("body")).contains("\"kind\":\"QUESTION\""));

        for (int i = 0; i < 4; i++) {
            ask(consultId, secret, null, "下个月");
            answerAll();
        }
        assertThat(userText(sent().getLast())).contains("must_plan: true");
        Map<String, Object> planned = read(consultId, secret, 200);
        assertThat(planned).containsEntry("status", QbConsult.PLANNED).containsEntry("answers", 5);
        assertThat((String) messagesOf(planned).getLast().get("body")).contains("\"kind\":\"PLAN\"");
        // No more questions after the plan.
        assertThat(codes(visitor(ConsultVisitorProcesses.ASK, Map.of("consultId", consultId, "roundKey", secret,
            "answer", "x"), 422))).contains(AiCodes.CONSULT_USED_UP);

        // The secret is the round's: a wrong one, or another round's, is the same 404 as none.
        read(consultId, "not-the-secret", 404);
        read(UUID.randomUUID(), secret, 404);
        visitor(ConsultVisitorProcesses.ASK, Map.of("consultId", consultId, "roundKey", "x", "answer", "x"), 404);

        // Nothing of the visitor in the process record: no key, no secret, no answer.
        assertThat(query("SELECT CAST(input_summary AS text) AS s, actor_id FROM op_process WHERE process_name IN"
            + " (?, ?)", ConsultVisitorProcesses.ASK, ConsultVisitorProcesses.READ)).isNotEmpty()
            .allSatisfy(row -> assertThat(String.valueOf(row.get("s"))).doesNotContain(key.toString())
                .doesNotContain(secret).doesNotContain("云南"));

        // B12: the visitor's round, and the mark once the same browser signs in as a Sponsor (yes, never who).
        String sponsor = newSponsor(unique("s-b11"));
        Map<String, Object> marked = run(ConsultVisitorProcesses.BECAME_SPONSOR, sponsorFull(sponsor),
            body("visitorKey", key.toString()));
        assertThat(marked).containsEntry("marked", 1);
        assertThat(consult(consultId)).containsEntry("became_sponsor", true).containsEntry("sponsor_id", null);
        assertThat(query("SELECT 1 FROM qb_ai_consult WHERE visitor_key = ? AND sponsor_id IS NOT NULL",
            key.toString())).isEmpty();
    }

    @Test
    void aFailedAnswerIsNotCountedAndIsTriedAgain() {
        CLAUDE.script(MESSAGES, answer("claude-opus-5-5", "refusal", null, 500, 0));
        Map<String, Object> first = ask(null, null, UUID.randomUUID(), "餐饮");
        Object consultId = first.get("consultId");
        String secret = (String) first.get("newRoundKey");
        answerAll();
        assertThat(consult(consultId)).containsEntry("answers", BigDecimal.ZERO);
        assertThat(messagesOf(read(consultId, secret, 200)).getLast()).containsEntry("state", QbConsult.FAILED);
        // A new answer must wait for the failed one; "再试一次" asks again with the same words.
        assertThat(codes(visitor(ConsultVisitorProcesses.ASK, Map.of("consultId", consultId, "roundKey", secret,
            "answer", "x"), 422))).contains(AiCodes.CONSULT_NOTHING_TO_RETRY);
        // Tried again long after it was written (a failed job can take longer than the stale time): it waits again,
        // not stale at once, and a second "再试一次" before the platform starts the job is refused as busy.
        advance(Duration.ofMinutes(10)); // twice ConsultVisitorProcesses.STALE
        visitor(ConsultVisitorProcesses.ASK, Map.of("consultId", consultId, "roundKey", secret, "retry", true), 200);
        assertThat(messagesOf(read(consultId, secret, 200)).getLast()).containsEntry("state", QbConsult.QUEUED);
        assertThat(codes(visitor(ConsultVisitorProcesses.ASK, Map.of("consultId", consultId, "roundKey", secret,
            "retry", true), 422))).contains(AiCodes.CONSULT_BUSY);
        answerAll();
        assertThat(consult(consultId)).containsEntry("answers", BigDecimal.ONE);
        assertThat(userText(sent().getLast())).contains("餐饮");
    }

    @Test
    void theDaysTotalAndTheSwitchHoldEveryVisitor() {
        param(QbParams.AI_CONSULT_VISITOR_DAILY, "0");
        assertThat(codes(visitor(ConsultVisitorProcesses.ASK, Map.of("visitorKey", UUID.randomUUID(),
            "answer", "教育培训", "language", "zh"), 422))).contains(AiCodes.CONSULT_VISITORS_BUSY);

        param(QbParams.AI_CONSULT_VISITOR_DAILY, "1000");
        param(QbParams.AI_CONSULT_ENABLED, "false");
        try {
            assertThat(read(null, null, 200)).containsEntry("open", false);
            assertThat(codes(visitor(ConsultVisitorProcesses.ASK, Map.of("visitorKey", UUID.randomUUID(),
                "answer", "教育培训"), 422))).contains(AiCodes.CONSULT_OFF);
        } finally {
            param(QbParams.AI_CONSULT_ENABLED, "true");
        }
    }
}
