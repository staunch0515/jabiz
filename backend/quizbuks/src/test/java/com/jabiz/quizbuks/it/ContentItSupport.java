package com.jabiz.quizbuks.it;

import com.jabiz.context.RequestContext;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.runtime.process.ProcessExecutor;
import com.jabiz.runtime.process.ProcessInputs;
import com.jabiz.runtime.process.ProcessRegistry;
import com.jabiz.runtime.test.TestTokens;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.reactive.server.WebTestClient;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/** Content integration tests: two sponsors, an administrator, and the processes and templates they use. */
abstract class ContentItSupport extends QbItSupport {

    /** The tables of content (Q73a: with the translations), only ever inserted into. */
    static final List<String> TABLES = List.of("qb_quiz_version", "qb_material_version", "qb_material_image_version",
        "qb_question_version", "qb_option_version", "qb_quiz_version_version", "qb_version_file_version",
        "qb_content_translation_version");

    String sponsorA() {
        return TestTokens.bearer(tokens, "sponsor-a", QbPermissions.CONTENT_WRITE, QbPermissions.CONTENT_FILE_READ);
    }

    String sponsorB() {
        return TestTokens.bearer(tokens, "sponsor-b", QbPermissions.CONTENT_WRITE, QbPermissions.CONTENT_FILE_READ);
    }

    /** A content administrator: reads everything, writes nothing. */
    String contentAdmin() {
        return TestTokens.bearer(tokens, "content-admin", QbPermissions.ADMIN_QUIZ_READ,
            QbPermissions.CONTENT_FILE_READ);
    }

    WebTestClient.ResponseSpec call(String process, String token, Object body) {
        return client.post().uri("/api/processes/" + process + "/latest").contentType(MediaType.APPLICATION_JSON)
            .header(HttpHeaders.AUTHORIZATION, token).bodyValue(body).exchange();
    }

    /** Runs a process that must succeed; returns its output. */
    @SuppressWarnings("unchecked")
    /**
     * Sets an ordinary parameter of QuizBuks's ({@code QbParams.ALL}) as the super administrator would, creating it
     * with its declared kind when {@code QB_SETUP} has not run in the test's schema.
     */
    protected void setParam(String key, String value) {
        com.jabiz.quizbuks.setup.QbParams.Param declared = com.jabiz.quizbuks.setup.QbParams.ALL.stream()
            .filter(param -> param.key().equals(key)).findFirst().orElseThrow();
        if (query("SELECT 1 FROM sys_param_version WHERE param_key = ?", key).isEmpty()) {
            run("PARAM_CREATE", admin(), Map.of("key", key, "valueKind", declared.valueKind(), "value", value,
                "description", declared.description()));
        } else {
            run("PARAM_SET", admin(), Map.of("key", key, "value", value));
        }
    }

    /**
     * Changes a controlled parameter of QuizBuks's with four eyes, as the administrators do: one proposes, another
     * publishes (the value is the parameter's text).
     */
    void setControlledParam(String key, String value) {
        setControlledParam(key, value, null);
    }

    /** As {@link #setControlledParam(String, String)}, creating the parameter with this kind when it does not exist. */
    void setControlledParam(String key, String value, Map<String, Object> valueKind) {
        Map<String, Object> values = new java.util.LinkedHashMap<>(Map.of("paramKey", key, "value", value));
        if (valueKind != null && query("SELECT 1 FROM sys_param_version WHERE param_key = ?", key).isEmpty()) {
            values.put("valueKind", valueKind);
        }
        Map<String, Object> change = run("CONTROL_CHANGE_PROPOSE", TestTokens.bearer(tokens, "super-admin",
            "control.propose"), body("targetEntity", "SysParam", "values", values, "reason", "test"));
        run("CONTROL_CHANGE_PUBLISH", TestTokens.bearer(tokens, "finance-admin", "control.publish"),
            body("changeId", change.get("changeId")));
    }

    /**
     * F-M12 c: the operators' months are settled by a job, which the tests switch off, so an operator of a test would be
     * reported as waiting for its settlement in every daily run of an otherwise clean ledger. A test about the other
     * checks puts the wait at its longest (the waiting check is tried in OperatorSettlementReconIT); once for the
     * schema.
     */
    void settlementsAreNotWaitedFor() {
        String key = com.jabiz.quizbuks.setup.QbParams.OPERATOR_SETTLEMENT_WAITING_AFTER_HOURS;
        if (query("SELECT 1 FROM sys_param_version WHERE param_key = ? AND param_value = '9999'", key).isEmpty()) {
            setControlledParam(key, "9999");
        }
    }

    Map<String, Object> run(String process, String token, Map<String, ?> body) {
        return runIn(process, token, body, null);
    }

    /**
     * As {@link #run}, for a reader of {@code language} (the interface's, sent as {@code Accept-Language}); null for
     * the server's default.
     */
    Map<String, Object> runIn(String process, String token, Map<String, ?> body, String language) {
        var result = client.post().uri("/api/processes/" + process + "/latest").contentType(MediaType.APPLICATION_JSON)
            .header(HttpHeaders.AUTHORIZATION, token)
            .headers(headers -> {
                if (language != null) {
                    headers.set(HttpHeaders.ACCEPT_LANGUAGE, language);
                }
            })
            .bodyValue(body).exchange().expectBody(MAP).returnResult();
        assertThat(result.getStatus().value()).as(process + " answered " + result.getResponseBody()).isEqualTo(200);
        return (Map<String, Object>) result.getResponseBody().get("output");
    }

    @Autowired
    ProcessRegistry processes;

    @Autowired
    ProcessInputs inputs;

    @Autowired
    ProcessExecutor executor;

    /**
     * Runs an {@code internal()} process as the system, as an event or a job would (platform decision D41: no caller
     * reaches it through the API), with an input of the caller's making: what a forged event would carry.
     */
    @SuppressWarnings("unchecked")
    void runAsSystem(String process, Map<String, ?> body) {
        var definition = (ProcessDefinition<Object, Object, ProcessContext>) processes.findLatest(process)
            .orElseThrow();
        Object input = inputs.convert(definition.inputType(), (Map<String, Object>) body);
        asRequest(RequestContext.system(Locale.ENGLISH, "qb-it"), executor.execute(definition, input)).block();
    }

    /** Runs a process that must be refused with 403 {@code PROCESS_INTERNAL}, whoever the caller. */
    void refusedAsInternal(String process, String token, Map<String, ?> body) {
        assertThat(String.valueOf(refused(process, token, body, 403).get("violations"))).as(process)
            .contains("PROCESS_INTERNAL");
    }

    /** Runs a process that must be refused with {@code status}; returns the problem. */
    Map<String, Object> refused(String process, String token, Map<String, ?> body, int status) {
        var result = call(process, token, body).expectBody(MAP).returnResult();
        assertThat(result.getStatus().value()).as(process + " answered " + result.getResponseBody())
            .isEqualTo(status);
        return result.getResponseBody();
    }

    /** The rule codes of a refusal, in order. */
    @SuppressWarnings("unchecked")
    static List<Object> codes(Map<String, Object> problem) {
        List<Map<String, Object>> violations = (List<Map<String, Object>>) problem.get("violations");
        return violations == null ? List.of() : violations.stream().map(v -> v.get("ruleCode")).toList();
    }

    @SuppressWarnings("unchecked")
    static List<Map<String, Object>> violations(Map<String, Object> problem) {
        return (List<Map<String, Object>>) problem.get("violations");
    }

    /**
     * Q125: opens reward methods or features to the user as an operator's review would (a GRANTED row of each); tests of
     * the review itself are {@code SponsorFeatureApplyIT}.
     */
    static void openFeatures(String userId, String... features) {
        for (String feature : features) {
            execute("INSERT INTO qb_sponsor_feature (feature_row_id, user_id, feature, status, source, revision, version) "
                + "VALUES (?, ?, ?, 'GRANTED', 'APPLICATION', 1, 1) ON CONFLICT (user_id, feature) DO UPDATE SET "
                + "status = 'GRANTED', version = qb_sponsor_feature.version + 1",
                java.util.UUID.randomUUID().toString(), userId, feature);
        }
    }

    static Map<String, Object> body(Object... pairs) {
        Map<String, Object> map = new LinkedHashMap<>();
        for (int i = 0; i < pairs.length; i += 2) {
            map.put((String) pairs[i], pairs[i + 1]);
        }
        return map;
    }

    /** A new quiz; F-S7: its questions in the fixed order, so that the tests know which question is where. */
    String newQuiz(String token, String title) {
        return (String) run("QB_QUIZ_SAVE", token, body("title", title, "shuffleQuestions", false)).get("quizId");
    }

    /** A question with two options, the first correct. */
    String question(String token, String quizId, String stem) {
        return (String) run("QB_QUESTION_SAVE", token, body("quizId", quizId, "stem", stem, "options",
            List.of(body("text", "yes", "correct", true), body("text", "no")))).get("itemId");
    }

    /** Runs a template; returns its page. */
    Map<String, Object> template(String id, String token, Map<String, Object> request) {
        return templateIn(id, token, request, null);
    }

    /**
     * Runs a template for a reader of {@code language} (the interface's, sent as {@code Accept-Language} and read by
     * the templates as {@code :__language}, 17zz61); null for the server's default.
     */
    Map<String, Object> templateIn(String id, String token, Map<String, Object> request, String language) {
        return client.post().uri("/api/queries/" + id).contentType(MediaType.APPLICATION_JSON)
            .header(HttpHeaders.AUTHORIZATION, token)
            .headers(headers -> {
                if (language != null) {
                    headers.set(HttpHeaders.ACCEPT_LANGUAGE, language);
                }
            })
            .bodyValue(request).exchange().expectStatus().isOk()
            .expectBody(MAP).returnResult().getResponseBody();
    }

    /** As {@link #items}, for a reader of {@code language}. */
    @SuppressWarnings("unchecked")
    List<Map<String, Object>> itemsIn(String id, String token, Map<String, Object> request, String language) {
        return (List<Map<String, Object>>) templateIn(id, token, request, language).get("items");
    }

    @SuppressWarnings("unchecked")
    List<Map<String, Object>> items(String id, String token, Map<String, Object> request) {
        return (List<Map<String, Object>>) template(id, token, request).get("items");
    }

    /** The four templates of the daily check of the fee account (F-M14 G10) and the parameters each declares. */
    static final Map<String, List<String>> FEE_ACCOUNT_TEMPLATES = Map.of(
        "qb.system.recon-fee-credit", List.of(),
        "qb.system.recon-operator-account", List.of(),
        "qb.system.recon-prepayments", List.of("at", "zone", "unsettledHours", "missingHours"),
        "qb.system.recon-credit-notes", List.of("at", "refundHours", "missedHours"));

    /**
     * What the daily check of the fee account finds: the rows of its four templates together, each given the
     * parameters it declares out of {@code request}'s {@code params}.
     */
    @SuppressWarnings("unchecked")
    List<Map<String, Object>> feeAccountItems(String token, Map<String, Object> request) {
        Map<String, Object> given = (Map<String, Object>) request.getOrDefault("params", Map.of());
        List<Map<String, Object>> rows = new java.util.ArrayList<>();
        for (String id : List.of("qb.system.recon-fee-credit", "qb.system.recon-operator-account",
            "qb.system.recon-prepayments", "qb.system.recon-credit-notes")) {
            Map<String, Object> params = new java.util.HashMap<>();
            FEE_ACCOUNT_TEMPLATES.get(id).forEach(name -> {
                if (given.containsKey(name)) {
                    params.put(name, given.get(name));
                }
            });
            rows.addAll(items(id, token, params.isEmpty() ? Map.of() : Map.of("params", params)));
        }
        return rows;
    }

    static final String BOUNDARY = "quizbuks-it-boundary-3c9e";

    /**
     * Uploads a file under a policy. The multipart body is built by hand: the client's own writer draws its boundary
     * from a blocking random source, which BlockHound would report.
     */
    WebTestClient.ResponseSpec upload(String policy, byte[] content, String fileName, String contentType,
        String token) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        out.writeBytes(("--" + BOUNDARY + "\r\nContent-Disposition: form-data; name=\"file\"; filename=\""
            + fileName + "\"\r\nContent-Type: " + contentType + "\r\n\r\n").getBytes(StandardCharsets.UTF_8));
        out.writeBytes(content);
        out.writeBytes(("\r\n--" + BOUNDARY + "--\r\n").getBytes(StandardCharsets.UTF_8));
        return client.post().uri("/api/files?policy=" + policy)
            .contentType(MediaType.parseMediaType("multipart/form-data; boundary=" + BOUNDARY))
            .header(HttpHeaders.AUTHORIZATION, token).bodyValue(out.toByteArray()).exchange();
    }

    /** Uploads a file that must be accepted; returns what the platform answers. */
    Map<String, Object> uploaded(String policy, byte[] content, String fileName, String contentType) {
        return upload(policy, content, fileName, contentType, sponsorA()).expectStatus().isCreated()
            .expectBody(MAP).returnResult().getResponseBody();
    }

    String fileId(String policy, byte[] content, String fileName, String contentType) {
        return (String) uploaded(policy, content, fileName, contentType).get("fileId");
    }

    /** The table was only ever inserted into, and carries the platform's guard against updates and deletes. */
    static void assertOnlyInserted() {
        for (String table : TABLES) {
            assertThat(query("SELECT coalesce(n_tup_upd, 0) + coalesce(n_tup_del, 0) AS changed "
                + "FROM pg_stat_user_tables WHERE schemaname = current_schema() AND relname = ?", table))
                .as(table).singleElement()
                .satisfies(row -> assertThat(((Number) row.get("changed")).longValue()).as(table).isZero());
            assertThat(query("SELECT 1 AS guarded FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid "
                + "JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = current_schema() "
                + "AND c.relname = ? AND NOT t.tgisinternal", table)).as(table).isNotEmpty();
        }
    }
}
