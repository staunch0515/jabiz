package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.audience.AudienceCriterion;
import com.jabiz.quizbuks.audience.AudiencePlugins;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.runtime.test.TestTokens;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Every computed audience condition by the examples of its folder ({@code audience/<key>/examples.json}, described in
 * {@code audience/README.md}): for each, takers with the facts given, each asked as a start asks
 * ({@code qb.system.audience-match}) and all counted at once ({@code qb.system.audience-count}). A condition added needs
 * examples and nothing here, unless it reads a kind of fact no other reads.
 */
class AudienceExamplesIT extends TreeItSupport {

    private static final Path FOLDERS = Path.of("src/main/resources/audience");
    private static final String AT = "?::timestamptz";

    private final JsonMapper json = JsonMapper.builder().build();
    /** The publications ({@code me/a}) and, by the same names, their quizzes. */
    private final Map<String, String> publications = new HashMap<>();
    private final Map<String, String> quizzes = new HashMap<>();
    private final Map<String, String> owners = new HashMap<>();
    private final String scholarTree = UUID.randomUUID().toString();
    private final String scholarNode = UUID.randomUUID().toString();
    private Map3 tree;
    private String asked;
    private long sequence;

    private void setUp() {
        for (String owner : List.of("me", "other")) {
            owners.put(owner, newSponsor(unique("s-examples-" + owner)));
            credit(owners.get(owner), 100_000);
        }
        owners.put("platform", newSponsor(unique("s-examples-platform")));
        setControlledParam(QbParams.ACHIEVEMENT_OFFICIAL_OWNER, owners.get("platform"),
            QbParams.ACHIEVEMENT_OFFICIAL_OWNER_KIND);
        Map<String, Object> change = run("CONTROL_CHANGE_PROPOSE", proposer(), body("targetEntity", "SysParam",
            "values", Map.of("paramKey", QbParams.TREE_GATE_SCHOLAR, "value", scholarTree + "/" + scholarNode,
                "valueKind", QbParams.TREE_GATE_KIND), "reason", "Examples"));
        run("CONTROL_CHANGE_PUBLISH", financeAdmin(), body("changeId", change.get("changeId")));
        execute("DELETE FROM qb_topic WHERE topic_id IN ('tea', 'coffee', 'green-tea')");
        for (String[] topic : List.of(new String[] {"tea", null}, new String[] {"coffee", null},
                new String[] {"green-tea", "tea"})) {
            execute("INSERT INTO qb_topic (topic_id, name, active, merged_into, created_at, changed_at, version) VALUES (?, "
                + "'{\"en\": \"T\"}', CAST(? AS text) IS NULL, ?, now(), now(), 0)", topic[0], topic[1], topic[1]);
        }
        for (String owner : List.of("me", "other")) {
            for (String[] quiz : List.of(new String[] {"a", "tea"}, new String[] {"b", "coffee"},
                    new String[] {"c", "green-tea"})) {
                String id = livePublication(owners.get(owner), "Example " + owner + " " + quiz[0]);
                execute("UPDATE qb_publication_card SET topics = ? WHERE publication_id = ?::uuid", quiz[1], id);
                publications.put(owner + "/" + quiz[0], id);
                quizzes.put(owner + "/" + quiz[0], String.valueOf(query("SELECT quiz_id FROM qb_publication_card WHERE "
                    + "publication_id = ?::uuid", id).getFirst().get("quiz_id")));
            }
        }
        tree = map(owners.get("me"));
        String token = sponsorToken(owners.get("me"));
        asked = draft(token, version(token, "Examples quiz"), "Examples");
        sequence = ((Number) query("SELECT max(process_seq_id) AS s FROM op_process").getFirst().get("s")).longValue();
    }

    @Test
    void everyComputedConditionMeansWhatItsExamplesSay() throws Exception {
        setUp();
        int people = 0;
        for (AudiencePlugins.Plugin plugin : AudiencePlugins.ALL) {
            if (plugin.criterion().filter(c -> c.source() == AudienceCriterion.Source.COMPUTED).isEmpty()) {
                continue;
            }
            Path file = FOLDERS.resolve(plugin.key()).resolve("examples.json");
            assertThat(file).as("the examples of " + plugin.key()).exists();
            for (JsonNode example : json.readTree(Files.readString(file))) {
                String says = plugin.key() + ": " + example.get("says").asString();
                ask(plugin.key(), example.get("asks"));
                long before = counted();
                int meets = 0;
                for (String side : List.of("meets", "not")) {
                    for (JsonNode facts : example.get(side)) {
                        String taker = taker("t-example-" + people++, facts);
                        assertThat(meets(taker, asked)).as(says + " " + side + " " + facts).isEqualTo("meets".equals(side));
                        meets += "meets".equals(side) ? 1 : 0;
                    }
                }
                assertThat(counted() - before).as(says + ", counted").isEqualTo(meets);
            }
        }
        assertThat(people).isPositive();
    }

    /** The one condition of the publication asked about, as its rows. */
    private void ask(String key, JsonNode asks) {
        execute("DELETE FROM qb_publication_criterion WHERE publication_id = ?::uuid", asked);
        if (asks.has("options")) {
            for (JsonNode option : asks.get("options")) {
                String code = option.asString();
                row(key, code.startsWith("quiz:") ? quizzes.get("me/" + code.substring(5))
                    : code.equals("node:mine") ? tree.basics() : code, null, null, null);
            }
        } else if (asks.has("params")) {
            row(key, null, null, null, asks.get("params").toString());
        } else {
            row(key, null, asks.get("min").asInt(), asks.get("max").asInt(), null);
        }
    }

    private void row(String key, String code, Integer min, Integer max, String params) {
        execute("INSERT INTO qb_publication_criterion (criterion_id, publication_id, publisher_kind, publisher_id, "
            + "criterion_key, value_code, min_value, max_value, measure, params, version) VALUES "
            + "(CAST(gen_random_uuid() AS text), ?::uuid, 'SPONSOR', ?, ?, ?, ?, ?, ?, ?, 1)", asked, owners.get("me"), key,
            code, min, max, min == null ? null : "VALUE", params);
    }

    private long counted() {
        return ((Number) items("qb.system.audience-count", TestTokens.bearer(tokens, "examples",
            QbPermissions.AUDIENCE_SYSTEM), Map.of("params", Map.of("publicationId", asked, "publisherId",
                owners.get("me"), "at", clock.instant().toString()))).getFirst().get("takers")).longValue();
    }

    // ---- the facts -----------------------------------------------------------------------------------------------

    /** A new taker with the facts of an example, written as the system keeps them. */
    private String taker(String name, JsonNode facts) {
        String taker = verifiedUser(unique(name));
        profile(taker, "JP");
        if (facts.has("language")) {
            client.post().uri("/api/auth/account/locale").contentType(MediaType.APPLICATION_JSON)
                .header(HttpHeaders.AUTHORIZATION, taker(taker)).bodyValue(Map.of("locale",
                    facts.get("language").asString())).exchange().expectStatus().is2xxSuccessful();
        }
        for (JsonNode attempt : facts.path("attempts")) {
            attempt(taker, attempt);
        }
        for (JsonNode light : facts.path("lights")) {
            light(taker, light);
        }
        for (JsonNode award : facts.path("awards")) {
            award(taker, award);
        }
        return taker;
    }

    private void attempt(String taker, JsonNode fact) {
        String at = clock.instant().minusSeconds(86_400L * fact.path("daysAgo").asInt(1)).toString();
        boolean submitted = "SUBMITTED".equals(fact.path("state").asString("SUBMITTED"));
        execute("INSERT INTO qb_attempt (attempt_id, user_id, publication_id, publisher_kind, publisher_id, version_id, "
            + "started_at, deadline, status, current_index, option_order, answers, submitted_at, score, full_score, passed, "
            + "round, reward, fee, reward_status, version) SELECT CAST(gen_random_uuid() AS text), ?, c.publication_id, "
            + "c.publisher_kind, c.publisher_id, c.version_id, " + AT + ", " + AT + ", ?, 0, '[]', '[]', " + AT
            + ", ?, 100, ?, ?, 0, 0, 'NONE', 1 FROM qb_publication_card c WHERE c.publication_id = ?::uuid",
            taker, at, at, submitted ? "SUBMITTED" : "IN_PROGRESS", submitted ? at : null,
            submitted ? fact.path("score").asInt(100) : null, submitted ? fact.get("passed").asBoolean() : null,
            fact.path("mayRetake").asBoolean(false) ? 1 : null,
            publications.get(fact.get("of").asString() + "/" + fact.get("quiz").asString()));
    }

    private void light(String taker, JsonNode fact) {
        boolean scholar = "scholar".equals(fact.get("node").asString());
        Instant at = clock.instant().atZone(ZoneOffset.UTC).minusMonths(fact.path("monthsAgo").asInt(0)).toInstant();
        String id = version("QbTreeLit", "qb_tree_lit_version", "lit_id", List.of("subject_kind", "subject_id", "tree_id",
            "node_id", "lit_at"), List.of("?", "?", "?", "?", AT), "USER", taker, scholar ? scholarTree : tree.treeId(),
            scholar ? scholarNode : tree.basics(), at.toString());
        if (fact.path("revoked").asBoolean(false)) {
            revoked("QbTreeLitRevocation", "qb_tree_lit_revocation_version", "lit_id", id, taker);
        }
    }

    private void award(String taker, JsonNode fact) {
        String id = version("QbAchievementAward", "qb_achievement_award_version", "award_id", List.of("subject_kind",
            "subject_id", "achievement_id", "owner_id", "awarded_at", "source", "rule_revision"),
            List.of("?", "?", "?", "?", AT, "'RECORD'", "1"), "USER", taker, fact.get("name").asString(),
            owners.get(fact.get("of").asString()), clock.instant().toString());
        if (fact.path("revoked").asBoolean(false)) {
            revoked("QbAchievementAwardRevocation", "qb_achievement_award_revocation_version", "award_id", id, taker);
        }
    }

    private void revoked(String entity, String table, String of, String id, String taker) {
        List<String> columns = new ArrayList<>(List.of(of, "subject_kind", "subject_id", "reason", "revoked_at"));
        List<String> values = new ArrayList<>(List.of("?", "'USER'", "?", "'An example'", AT));
        if (entity.equals("QbTreeLitRevocation")) {
            columns.add("requested_by");
            values.add("'examples'");
        }
        version(entity, table, "revocation_id", columns, values, id, taker, clock.instant().toString());
    }

    /** The first version of a record kept by version. */
    private String version(String entity, String table, String key, List<String> columns, List<String> values,
        Object... bound) {
        String id = UUID.randomUUID().toString();
        execute("INSERT INTO entity_registry (entity_id, entity_type, created_seq_id) VALUES (?::uuid, ?, ?)", id, entity,
            sequence);
        List<Object> all = new ArrayList<>(List.of(id, clock.instant().minusSeconds(60).toString(), sequence));
        all.addAll(List.of(bound));
        execute("INSERT INTO " + table + " (" + key + ", version_no, effect_start_time, created_time, process_seq_id, "
            + "is_deleted, " + String.join(", ", columns) + ") VALUES (?::uuid, 1, " + AT + ", now(), ?, false, "
            + String.join(", ", values) + ")", all.toArray());
        return id;
    }
}
