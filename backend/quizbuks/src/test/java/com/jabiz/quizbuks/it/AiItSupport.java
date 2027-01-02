package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.content.ai.AiProcesses;
import com.jabiz.quizbuks.messaging.QbLegal;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.external.ExternalServices;
import com.jabiz.runtime.external.ExternalJobExecutor;
import com.jabiz.runtime.external.ExternalJobRecorder;
import com.jabiz.runtime.external.ExternalJobRegistry;
import com.jabiz.runtime.observability.PlatformObservations;
import com.jabiz.runtime.job.JobRunner;
import com.jabiz.runtime.test.StubHttpServer;
import com.jabiz.runtime.test.TestTokens;
import com.jabiz.job.JobDefinition;
import org.junit.jupiter.api.BeforeEach;
import io.micrometer.core.instrument.MeterRegistry;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * AI generation tests (docs/quizbuks/plans/Q8-ai.md, Q8a): real PostgreSQL, no network. Anthropic's Messages API is a
 * {@link StubHttpServer} on this machine that, unless a test scripts an answer, writes as many valid questions as the
 * request asks for (so the tests see what QuizBuks sent: every request is recorded with its headers and body). The
 * jobs are run by {@link #runJobs()}; the AI notice is published once per class and the switch turned on
 * ({@link #aiOn()}).
 */
abstract class AiItSupport extends LegalItSupport {

    static final String MESSAGES = "/v1/messages";
    /** The provider's free token count (Q8b review H1/H2: requests with PDFs are counted before they are sent). */
    static final String COUNT_TOKENS = "/v1/messages/count_tokens";
    static final JsonMapper JSON = JsonMapper.builder().build();
    static final Pattern COUNT = Pattern.compile("Number of questions: (\\d+)");
    /** PDF materials in these tests (Q8b): at most this many pages a request, and bytes each. */
    static final int TEST_PDF_MAX_PAGES = 5;
    static final long TEST_PDF_MAX_BYTES = 200_000;

    /** One stub for every AI class: they share a cached application context, and so its address. */
    static final StubHttpServer CLAUDE = StubHttpServer.start(AiItSupport::claude);

    @DynamicPropertySource
    static void claudeApi(DynamicPropertyRegistry registry) {
        registry.add("jabiz.external-services.anthropic.base-url", () -> CLAUDE.url(""));
        registry.add("jabiz.external-services.anthropic.allowed-hosts", () -> "127.0.0.1");
        // The tests make many requests a minute; the limit itself is the platform's (and configuration).
        registry.add("jabiz.process.rate-limits[QB_AI_QUESTIONS_REQUEST].per-user", () -> "10000");
        registry.add("jabiz.process.rate-limits[QB_AI_TRANSLATE_REQUEST].per-user", () -> "10000");
        registry.add("jabiz.process.rate-limits[QB_AI_PUBLICATION_TRANSLATE_REQUEST].per-user", () -> "10000");
        registry.add("jabiz.process.rate-limits[QB_AI_TRANSLATION_CHECK_REQUEST].per-user", () -> "10000");
        registry.add("jabiz.process.rate-limits[QB_SITE_PROFILE_REQUEST].per-user", () -> "10000");
        registry.add("jabiz.process.rate-limits[QB_AI_CONSULT_ASK].per-user", () -> "10000");
        // F-M9b: the quotes too.
        for (String quote : List.of("QB_AI_QUESTIONS_QUOTE", "QB_AI_TRANSLATE_QUOTE", "QB_AI_PUBLICATION_TRANSLATE_QUOTE",
            "QB_SITE_PROFILE_QUOTE", "QB_AI_CREDIT_STANDING")) {
            registry.add("jabiz.process.rate-limits[" + quote + "].per-user", () -> "10000");
        }
        // A provider that does not answer is found out in four seconds, not the two minutes of production;
        // two were too few for an answering one on a busy CI machine (the attempt then waited for a retry).
        registry.add("quizbuks.ai.request-timeout", () -> "PT4S");
        registry.add("quizbuks.ai.pdf.max-pages", () -> String.valueOf(TEST_PDF_MAX_PAGES));
        registry.add("quizbuks.ai.pdf.max-bytes", () -> String.valueOf(TEST_PDF_MAX_BYTES));
    }

    @Autowired
    ExternalJobExecutor jobExecutor;

    @Autowired
    JobDefinition<AiProcesses.ExpireInput> qbAiExpireJob;

    @Autowired
    JobRunner jobRunner;

    /** A class's own answers, asked before the stub's (Q48c: by the business a request is about); null for none. */
    static volatile java.util.function.Function<StubHttpServer.Received, StubHttpServer.Answer> answering;

    @BeforeEach
    void resetClaude() {
        CLAUDE.reset();
        answering = null;
    }

    /**
     * The stub's own answer: {@code n} questions (as the request's "Number of questions: n" says), each resting on
     * material 1, or (Q8b) three cover designs when the request asks for covers, with the provider's usage, as a
     * normal end of turn.
     */
    static StubHttpServer.Answer claude(StubHttpServer.Received request) {
        var own = answering;
        StubHttpServer.Answer answer = own == null ? null : own.apply(request);
        if (answer != null) {
            return answer;
        }
        if ("POST".equals(request.method()) && COUNT_TOKENS.equals(request.path())) {
            return StubHttpServer.Answer.json(200, "{\"input_tokens\":" + countOf(JSON.readTree(request.body())) + "}");
        }
        if (!"POST".equals(request.method()) || !MESSAGES.equals(request.path())) {
            return StubHttpServer.Answer.json(404, "{\"type\":\"error\",\"error\":{\"type\":\"not_found_error\"}}");
        }
        JsonNode body = JSON.readTree(request.body());
        String user = userText(body);
        if (user.contains("Number of pairs:")) {
            return answer(body.get("model").asString(), "end_turn", verdicts(user), 400, 300);
        }
        if (user.contains("<consult_answer>")) {
            return answer(body.get("model").asString(), "end_turn", consultReply(user), 900, 200);
        }
        if (user.contains("Target language:")) {
            return answer(body.get("model").asString(), "end_turn", translations(user), 400, 300);
        }
        Matcher m = COUNT.matcher(user);
        int count = m.find() ? Integer.parseInt(m.group(1)) : 1;
        // A request with documents is billed what it was counted (Q8b re-review L-f), as the provider's would be.
        long in = documents(body).isEmpty() ? 1200 : countOf(body);
        return answer(body.get("model").asString(), "end_turn", questions(count), in, 800);
    }

    /** The stub's consultation turn: a question, or the plan once the request says it must plan. */
    static String consultReply(String user) {
        if (user.contains("must_plan: true")) {
            return "{\"kind\":\"PLAN\",\"text\":\"Here is the plan.\",\"not_available\":\"\",\"options\":[],"
                + "\"cases\":[\"Waiting time\"],\"steps\":[{\"area\":\"PUBLICATION\",\"text\":\"Open issue 4.\"},"
                + "{\"area\":\"QUIZ\",\"text\":\"A video and 3 questions.\"}],\"industry\":\"Tea\","
                + "\"pain\":\"Only compare prices\",\"summary\":\"Wants people to pay for good tea.\"}";
        }
        return "{\"kind\":\"QUESTION\",\"text\":\"By when?\",\"not_available\":\"\","
            + "\"options\":[\"This month\",\"Next month\",\"No hurry\"],\"cases\":[],\"steps\":[],"
            + "\"industry\":\"Tea\",\"pain\":\"\",\"summary\":\"\"}";
    }

    /** The text block of a request's user message (after its documents, when it has any). */
    static String userText(JsonNode body) {
        String text = "";
        for (JsonNode block : body.get("messages").get(0).get("content")) {
            if ("text".equals(block.get("type").asString())) {
                text = block.get("text").asString();
            }
        }
        return text;
    }

    /**
     * The stub's own token count (Q8b): a token per four characters of the text, and for each document 2,000 tokens a
     * page object it really has ({@code /Type /Page}, whatever its {@code /Pages /Count} claims) and at least one.
     */
    static long countOf(JsonNode body) {
        long tokens = userText(body).length() / 4 + 1_000;
        for (JsonNode document : documents(body)) {
            String pdf = new String(java.util.Base64.getDecoder().decode(document.get("source").get("data").asString()),
                java.nio.charset.StandardCharsets.ISO_8859_1);
            long pages = Pattern.compile("/Type\\s*/Page(?!s)").matcher(pdf).results().count();
            tokens += 2_000 * Math.max(1, pages);
        }
        return tokens;
    }

    /** The document blocks of a request's user message (Q8b: PDF materials). */
    static List<JsonNode> documents(JsonNode body) {
        List<JsonNode> documents = new ArrayList<>();
        for (JsonNode block : body.get("messages").get(0).get("content")) {
            if ("document".equals(block.get("type").asString())) {
                documents.add(block);
            }
        }
        return documents;
    }

    /** Q73d-2: a verdict on each pair: not the same where the translation holds "[wrong]". */
    static String verdicts(String user) {
        String data = user.substring(user.indexOf("<quiz_data>") + "<quiz_data>".length(), user.indexOf("</quiz_data>"));
        List<Map<String, Object>> out = new ArrayList<>();
        for (JsonNode pair : JSON.readTree(data).get("pairs")) {
            boolean wrong = pair.get("translation").asString().contains("[wrong]");
            out.add(Map.of("no", pair.get("no").asInt(), "consistent", !wrong, "note", wrong ? "Changed meaning" : ""));
        }
        return JSON.writeValueAsString(Map.of("verdicts", out));
    }

    /** Q73d-1: each text of a translation request's data, as {@code 译:<text>}. */
    static String translations(String user) {
        String data = user.substring(user.indexOf("<quiz_data>") + "<quiz_data>".length(), user.indexOf("</quiz_data>"));
        List<Map<String, Object>> out = new ArrayList<>();
        for (JsonNode text : JSON.readTree(data).get("texts")) {
            out.add(Map.of("no", text.get("no").asInt(), "text", "译:" + text.get("text").asString()));
        }
        return JSON.writeValueAsString(Map.of("translations", out));
    }

    /** {@code n} questions as the answer's text. */
    static String questions(int count) {
        List<Map<String, Object>> questions = new ArrayList<>();
        for (int i = 1; i <= count; i++) {
            questions.add(Map.of("stem", "Generated question " + i + "?", "points", 10, "materials", List.of(1),
                "options", List.of(Map.of("text", "Right " + i, "correct", true),
                    Map.of("text", "Wrong " + i, "correct", false))));
        }
        return JSON.writeValueAsString(Map.of("questions", questions));
    }

    /** A 200 answer of the Messages API. */
    static StubHttpServer.Answer answer(String model, String stopReason, String text, long in, long out) {
        Map<String, Object> message = new LinkedHashMap<>();
        message.put("id", "msg_stub");
        message.put("type", "message");
        message.put("role", "assistant");
        message.put("model", model);
        List<Object> content = new ArrayList<>();
        content.add(Map.of("type", "thinking", "thinking", "", "signature", "stub"));
        if (text != null) {
            content.add(Map.of("type", "text", "text", text));
        }
        message.put("content", content);
        message.put("stop_reason", stopReason);
        message.put("usage", Map.of("input_tokens", in, "output_tokens", out));
        return StubHttpServer.Answer.json(200, JSON.writeValueAsString(message));
    }

    /** The bodies Claude received, oldest first. */
    static List<JsonNode> sent() {
        return CLAUDE.requests(MESSAGES).stream().map(r -> JSON.readTree(r.body())).toList();
    }

    /** Runs the due jobs and delivers the events their results cause, until nothing is left. */
    void runJobs() {
        for (int round = 0; round < 10; round++) {
            int ran = jobExecutor.runPending().block();
            deliverEvents();
            if (ran == 0) {
                return;
            }
        }
    }

    /** Runs the due jobs in the background until the provider has been asked once more: an attempt is running. */
    CompletableFuture<Integer> runningAttempt() throws InterruptedException {
        int calls = CLAUDE.requests(MESSAGES).size();
        CompletableFuture<Integer> running = jobExecutor.runPending().toFuture();
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(20);
        while (CLAUDE.requests(MESSAGES).size() == calls) {
            org.assertj.core.api.Assertions.assertThat(System.nanoTime()).as("the attempt calls the provider")
                .isLessThan(deadline);
            Thread.sleep(10);
        }
        return running;
    }

    /**
     * An instance that claimed the platform job's attempt and died (as the platform's own tests have it): its claim,
     * with a lease until {@code leaseUntil}, and nothing else; once the lease is over another instance records the
     * attempt {@code LEASE_EXPIRED}, without usage.
     */
    static void claimedByADeadInstance(Object externalJobId, int attempt, Instant leaseUntil) {
        execute("INSERT INTO sys_external_job_claim (job_id, attempt_no, instance_id, claimed_time, lease_until)"
            + " VALUES (?, ?, 'it-crashed', ?, ?)", String.valueOf(externalJobId), attempt,
            java.sql.Timestamp.from(leaseUntil.minusSeconds(60)), java.sql.Timestamp.from(leaseUntil));
    }

    /** Another instance of the platform's executor, on the same database and clock. */
    ExternalJobExecutor otherInstance() {
        return new ExternalJobExecutor(context.getBean(ExternalJobRegistry.class),
            context.getBean(ExternalJobRecorder.class), context, context.getBean(ExternalServices.class),
            context.getBean(JsonMapper.class), context.getBean(Clock.class),
            context.getBean(PlatformObservations.class), context.getBeanProvider(MeterRegistry.class),
            jobExecutor.settings().withInstanceId("it-takeover"));
    }

    /** The platform's attempts of a job, as {@code number:outcome}. */
    static List<String> platformAttempts(Object externalJobId) {
        return query("SELECT attempt_no, outcome FROM sys_external_job_attempt WHERE job_id = ? ORDER BY attempt_no",
            String.valueOf(externalJobId)).stream().map(row -> row.get("attempt_no") + ":" + row.get("outcome"))
            .toList();
    }

    /** Sets a controlled parameter, with four eyes. */
    void param(String key, String value) {
        Map<String, Object> change = run("CONTROL_CHANGE_PROPOSE", proposer(), body("targetEntity", "SysParam",
            "values", Map.of("paramKey", key, "value", value), "reason", "Test"));
        run("CONTROL_CHANGE_PUBLISH", financeAdmin(), body("changeId", change.get("changeId")));
    }

    /** Publishes the AI notice (once per class) and turns AI on. */
    void aiOn() {
        if (query("SELECT 1 FROM qb_legal_version_version WHERE kind = ?", QbLegal.AI_NOTICE).isEmpty()) {
            publishNew(QbLegal.AI_NOTICE, "ai", null, true);
        }
        if (query("SELECT 1 FROM sys_param_version WHERE param_key = ? AND param_value = 'true'",
            QbParams.AI_ENABLED).isEmpty()) {
            param(QbParams.AI_ENABLED, "true");
        }
    }

    /** The version of the AI notice in effect. */
    static int noticeVersion() {
        return ((Number) query("SELECT max(legal_version_no) AS n FROM qb_legal_version_version WHERE kind = ?",
            QbLegal.AI_NOTICE).getFirst().get("n")).intValue();
    }

    /** A sponsor's full token (QB_SPONSOR's permissions), AI opened to them (Q125: as their operator would). */
    String sponsorFull(String sponsorId) {
        openFeatures(sponsorId, "AI");
        return sponsorToken(sponsorId);
    }

    /** A sponsor of the test's own, AI opened to them (Q125: as their operator would). */
    @Override
    String newSponsor(String name) {
        String sponsor = super.newSponsor(name);
        openFeatures(sponsor, "AI");
        return sponsor;
    }

    /**
     * Three languages, package 2: the test's sponsors apply with their name not translated, so that no company-name
     * job of the AI joins each test's requests, jobs and usage ({@code CompanyNamesIT} covers those jobs).
     */
    @Override
    Map<String, Object> apply(String token, String company) {
        return run("QB_SPONSOR_APPLY", token, body("displayName", "Owner of " + company, "company", company,
            "acceptTerms", true, "companyUntranslated", true));
    }

    /** A quiz of the sponsor's with an introduction and one article; returns {quizId, materialId}. */
    List<String> quizWithArticle(String token, String title, String article) {
        String quizId = newQuiz(token, title);
        run("QB_QUIZ_SAVE", token, body("quizId", quizId, "title", title, "intro", "About " + title, "shuffleQuestions", false));
        String materialId = (String) run("QB_MATERIAL_SAVE", token, body("quizId", quizId, "kind", "ARTICLE",
            "title", "Article of " + title, "body", article)).get("itemId");
        return List.of(quizId, materialId);
    }

    Map<String, Object> requestInput(String quizId, List<String> materialIds, int count) {
        Map<String, Object> input = body("quizId", quizId, "materialIds", materialIds, "count", count,
            "difficulty", "MEDIUM", "language", "en", "aiNoticeVersionNo", noticeVersion());
        return input;
    }

    Map<String, Object> request(String token, String quizId, List<String> materialIds, int count) {
        return run(AiProcesses.REQUEST, token, requestInput(quizId, materialIds, count));
    }

    static Map<String, Object> job(Object aiJobId) {
        return query("SELECT * FROM qb_ai_job WHERE ai_job_id = ?", String.valueOf(aiJobId)).getFirst();
    }

    static Map<String, Object> usage(String sponsorId) {
        List<Map<String, Object>> rows = query("SELECT * FROM qb_ai_usage WHERE sponsor_id = ? ORDER BY month DESC",
            sponsorId);
        return rows.isEmpty() ? Map.of() : rows.getFirst();
    }

    void advance(Duration duration) {
        clock.set(clock.instant().plus(duration));
    }

    /** Runs the daily expiry at the clock's time. */
    JobRunner.JobRun runExpiry() {
        execute("UPDATE jabiz_shedlock SET lock_until = locked_at");
        JobRunner.JobRun run = jobRunner.execute(qbAiExpireJob, clock.instant());
        deliverEvents();
        return run;
    }

    /** An administrator of the AI page. */
    String aiAdmin() {
        return TestTokens.bearer(tokens, "ai-admin", com.jabiz.quizbuks.QbPermissions.ADMIN_AI_READ);
    }
}
