package com.jabiz.quizbuks.it;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.runtime.test.TestTokens;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.boot.test.context.SpringBootTest;

import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * P31 (sponsor walk A, S11-3): {@code qb.system.audience-count} works out the conditions met once for everybody, so its
 * work (shared buffers of {@code EXPLAIN (ANALYZE, BUFFERS)} of the statement as it ran, which does not depend on the
 * machine's load) grows with the takers, not their square: four times the takers costs well under eight times the
 * buffers. On takers written straight into the tables (cloned from one made through the processes) with answers, custom
 * items, attempts, lightings and awards; every condition made by a folder ({@code audience/}) is asked. What each
 * condition means is {@code AudienceExamplesIT}'s.
 */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.MOCK, properties = "it.sql-log.enabled=true")
class AudienceCountScaleIT extends TreeItSupport {

    static final String NEW = "qb.system.audience-count";
    static final String MARKER_NEW = "met AS MATERIALIZED";

    /** Enough for every kind of result (the seeded patterns repeat within a few dozen takers). */
    static final int SMALL = 48;

    static final String CUSTOM_SINGLE = "c-" + "0123456789abcdef0123456789abcdef";
    static final String CUSTOM_NUMBER = "c-" + "fedcba9876543210fedcba9876543210";

    final ObjectMapper json = new ObjectMapper();

    String sponsor;
    String publicationId;
    String official;
    String gateTree = UUID.randomUUID().toString();
    String gateNode = UUID.randomUUID().toString();
    List<String> passedPublications = new ArrayList<>();
    /** P30 (在我这里): the sponsor's own live publications, their quizzes, and a graph of theirs. */
    List<String> herePublications = new ArrayList<>();
    List<String> hereQuizzes = new ArrayList<>();
    Map3 hereTree;
    String baseUser;
    int seeded;

    /** One condition row: a code, or a range of a measure. */
    record Cond(String key, String code, Integer min, Integer max, String measure, String params) {
        static Cond code(String key, String code) {
            return new Cond(key, code, null, null, null, null);
        }

        static Cond range(String key, int min, int max, String measure) {
            return new Cond(key, null, min, max, measure, null);
        }

        static Cond params(String key, String params) {
            return new Cond(key, null, null, null, null, params);
        }
    }

    /** Once for the class (the web client exists only within a test). */
    void setUp() {
        if (sponsor != null) {
            return;
        }
        sponsor = newSponsor(unique("s-p31-scale"));
        String token = sponsorToken(sponsor);
        publicationId = draft(token, version(token, "P31 scale quiz"), "P31 scale");
        official = newSponsor(unique("s-p31-official"));
        setControlledParam(QbParams.ACHIEVEMENT_OFFICIAL_OWNER, official, QbParams.ACHIEVEMENT_OFFICIAL_OWNER_KIND);
        Map<String, Object> change = run("CONTROL_CHANGE_PROPOSE", proposer(), body("targetEntity", "SysParam",
            "values", Map.of("paramKey", QbParams.TREE_GATE_SCHOLAR, "value", gateTree + "/" + gateNode,
                "valueKind", QbParams.TREE_GATE_KIND), "reason", "P31 gate"));
        run("CONTROL_CHANGE_PUBLISH", financeAdmin(), body("changeId", change.get("changeId")));
        // Two publications of another sponsor the takers passed (their attempts count for "passes").
        String other = newSponsor(unique("s-p31-other"));
        credit(other, 100_000);
        for (int i = 0; i < 2; i++) {
            passedPublications.add(livePublication(other, "P31 passed " + i));
        }
        credit(sponsor, 100_000);
        for (int i = 0; i < 2; i++) {
            String live = livePublication(sponsor, "P31 here " + i);
            herePublications.add(live);
            hereQuizzes.add(String.valueOf(query("SELECT quiz_id FROM qb_publication_card WHERE publication_id = "
                + "CAST(? AS uuid)", live).getFirst().get("quiz_id")));
        }
        hereTree = map(sponsor);
        baseUser = newTaker(unique("t-p31-base"), "JP");
    }

    // ---- data

    /** Takers {@code seeded + 1 .. upTo}: account, profile, answers, attempts, lightings and awards of every kind. */
    void seedTo(int upTo) {
        setUp();
        int from = seeded + 1;
        if (upTo < from) {
            return;
        }
        String tag = "p31s" + from;
        execute("CREATE TABLE " + tag + " AS SELECT g AS i, gen_random_uuid() AS uid, gen_random_uuid() AS pid "
            + "FROM generate_series(?, ?) g", from, upTo);
        long seq = ((Number) query("SELECT max(process_seq_id) AS s FROM op_process").getFirst().get("s")).longValue();
        execute("INSERT INTO entity_registry (entity_id, entity_type, created_seq_id) SELECT uid, 'SecUser', ? FROM "
            + tag + " UNION ALL SELECT pid, 'QbProfile', ? FROM " + tag, seq, seq);
        // The account: every fifth unverified (left out), the locales of every kind (none: the default language).
        clone("sec_user_version", "user_id = CAST(? AS uuid)", baseUser, tag, Map.of(
            "user_id", "t.uid",
            "version_no", "1",
            "user_name", "'p31-' || t.i",
            "email", "'p31-' || t.i || '@example.com'",
            "verified_email", "CASE WHEN t.i % 5 = 0 THEN NULL ELSE 'p31-' || t.i || '@example.com' END",
            "registered_email", "'p31-' || t.i || '@example.com'",
            "locale", "(ARRAY['ja', 'zh_CN', 'en-US', NULL, ''])[1 + t.i % 5]"));
        // The profile: JP, CN or US, a creation month over five years (tenure falls back to it).
        clone("qb_profile_version", "user_id = ?", baseUser, tag, Map.of(
            "profile_id", "t.pid",
            "version_no", "1",
            "user_id", "CAST(t.uid AS text)",
            "country_code", "(ARRAY['JP', 'JP', 'CN', 'US'])[1 + t.i % 4]",
            "created_at", "s.created_at - (t.i % 60) * interval '30 days'"));
        // Answers: two interests for some, an age, a city, two custom items (a single choice, a number).
        execute("INSERT INTO qb_profile_attribute (attribute_id, user_id, criterion_key, value_code, value_number, "
            + "version) SELECT CAST(gen_random_uuid() AS text), CAST(t.uid AS text), a.k, a.code, a.num, 1 FROM " + tag
            + " t CROSS JOIN LATERAL (VALUES "
            + "('gender', (ARRAY['MALE', 'FEMALE', 'OTHER', 'NO_ANSWER'])[1 + t.i % 4], NULL::numeric), "
            + "('interest', (ARRAY['PETS', 'MUSIC', 'BOOKS'])[1 + t.i % 3], NULL), "
            + "('interest', CASE WHEN t.i % 7 = 0 THEN 'TEA' END, NULL), "
            + "('age', NULL, CASE WHEN t.i % 6 <> 0 THEN 1960 + t.i % 50 END), "
            + "('city', CASE WHEN t.i % 3 = 0 THEN 'JP:东京' END, NULL), "
            + "('" + CUSTOM_SINGLE + "', CASE WHEN t.i % 4 <> 1 THEN (ARRAY['o1', 'o2'])[1 + t.i % 2] END, NULL), "
            + "('" + CUSTOM_NUMBER + "', NULL, CASE WHEN t.i % 5 <> 2 THEN t.i % 12 END)) a(k, code, num) "
            + "WHERE a.code IS NOT NULL OR a.num IS NOT NULL");
        // Passes: none, one or both of the two publications of another sponsor.
        for (int p = 0; p < passedPublications.size(); p++) {
            attempts(tag, passedPublications.get(p), "t.i % 3 > " + p, "'SUBMITTED'", "t.i % 3 <> 0");
        }
        // P30: attempts at the sponsor's own (some not submitted, some failed): what they answered, passed, how many.
        for (int p = 0; p < herePublications.size(); p++) {
            attempts(tag, herePublications.get(p), "(t.i + " + p + ") % 3 <> 0",
                "CASE WHEN t.i % 7 = 3 THEN 'IN_PROGRESS' ELSE 'SUBMITTED' END", "t.i % 4 <> " + p);
        }
        // P30: nodes of the sponsor's graph lit, an achievement the sponsor gave (the official's and the gate's are not theirs).
        execute("INSERT INTO entity_registry (entity_id, entity_type, created_seq_id) SELECT "
            + "uuid_in(md5('hl' || uid)::cstring), 'QbTreeLit', ? FROM " + tag + " WHERE i % 2 = 1 UNION ALL SELECT "
            + "uuid_in(md5('hl2' || uid)::cstring), 'QbTreeLit', ? FROM " + tag + " WHERE i % 4 = 1 UNION ALL SELECT "
            + "uuid_in(md5('ha' || uid)::cstring), 'QbAchievementAward', ? FROM " + tag + " WHERE i % 5 = 1",
            seq, seq, seq);
        for (String[] lit : List.of(new String[] {"hl", "2", "1", hereTree.basics()},
                new String[] {"hl2", "4", "1", hereTree.advanced()})) {
            execute("INSERT INTO qb_tree_lit_version (lit_id, version_no, effect_start_time, created_time, "
                + "process_seq_id, is_deleted, subject_kind, subject_id, tree_id, node_id, lit_at) SELECT "
                + "uuid_in(md5(? || uid)::cstring), 1, ?::timestamptz - interval '1 day', now(), ?, false, 'USER', "
                + "CAST(uid AS text), ?, ?, ?::timestamptz - interval '2 days' FROM " + tag + " WHERE i % "
                + lit[1] + " = " + lit[2], lit[0], clock.instant().toString(), seq, hereTree.treeId(), lit[3],
                clock.instant().toString());
        }
        execute("INSERT INTO qb_achievement_award_version (award_id, version_no, effect_start_time, created_time, "
            + "process_seq_id, is_deleted, subject_kind, subject_id, achievement_id, owner_id, awarded_at, source, "
            + "rule_revision) SELECT uuid_in(md5('ha' || uid)::cstring), 1, ?::timestamptz - interval '1 day', now(), ?, "
            + "false, 'USER', CAST(uid AS text), 'ach-s', ?, ?::timestamptz, 'RECORD', 1 FROM " + tag
            + " WHERE i % 5 = 1", clock.instant().toString(), seq, sponsor, clock.instant().toString());
        // Lighting of the scholar gate for every other one (tenure from it), an official award for every third.
        execute("INSERT INTO entity_registry (entity_id, entity_type, created_seq_id) SELECT "
            + "uuid_in(md5('lit' || uid)::cstring), 'QbTreeLit', ? FROM " + tag + " WHERE i % 2 = 0 UNION ALL SELECT "
            + "uuid_in(md5('aw' || uid)::cstring), 'QbAchievementAward', ? FROM " + tag + " WHERE i % 3 = 0", seq, seq);
        execute("INSERT INTO qb_tree_lit_version (lit_id, version_no, effect_start_time, created_time, process_seq_id, "
            + "is_deleted, subject_kind, subject_id, tree_id, node_id, lit_at) SELECT uuid_in(md5('lit' || uid)::cstring), "
            + "1, ?::timestamptz - interval '1 day', now(), ?, false, 'USER', CAST(uid AS text), ?, ?, "
            + "?::timestamptz - (i % 40) * interval '31 days' FROM " + tag + " WHERE i % 2 = 0",
            clock.instant().toString(), seq, gateTree, gateNode, clock.instant().toString());
        execute("INSERT INTO qb_achievement_award_version (award_id, version_no, effect_start_time, created_time, "
            + "process_seq_id, is_deleted, subject_kind, subject_id, achievement_id, owner_id, awarded_at, source, "
            + "rule_revision) SELECT uuid_in(md5('aw' || uid)::cstring), 1, ?::timestamptz - interval '1 day', now(), ?, "
            + "false, 'USER', CAST(uid AS text), (ARRAY['ach-a', 'ach-b'])[1 + i % 2], ?, ?::timestamptz, 'RECORD', 1 "
            + "FROM " + tag + " WHERE i % 3 = 0", clock.instant().toString(), seq, official, clock.instant().toString());
        execute("ANALYZE");
        seeded = upTo;
    }

    /** Attempts of the takers of {@code tag} (alias t) where {@code where}, at a publication, as written by playing. */
    void attempts(String tag, String publication, String where, String status, String passed) {
        execute("INSERT INTO qb_attempt (attempt_id, user_id, publication_id, publisher_kind, publisher_id, "
            + "version_id, started_at, deadline, status, current_index, option_order, answers, submitted_at, "
            + "score, full_score, passed, reward, fee, reward_status, version) "
            + "SELECT CAST(gen_random_uuid() AS text), CAST(t.uid AS text), c.publication_id, c.publisher_kind, "
            + "c.publisher_id, c.version_id, c.went_on_at, c.went_on_at, " + status + ", 0, '[]', '[]', c.went_on_at, "
            + "5, 5, " + passed + ", 0, 0, 'NONE', 1 FROM " + tag + " t CROSS JOIN qb_publication_card c "
            + "WHERE c.publication_id = CAST(? AS uuid) AND " + where, publication);
    }

    /** Copies the latest version of the row {@code where} picks once per row of {@code tag} (alias t), overriding. */
    void clone(String table, String where, String key, String tag, Map<String, String> overrides) {
        List<String> columns = query("SELECT column_name FROM information_schema.columns WHERE table_schema = "
            + "current_schema() AND table_name = ? AND column_name <> 'row_id' ORDER BY ordinal_position", table)
            .stream().map(row -> String.valueOf(row.get("column_name"))).toList();
        execute("INSERT INTO " + table + " (" + String.join(", ", columns) + ") SELECT "
            + columns.stream().map(c -> overrides.getOrDefault(c, "s." + c)).collect(Collectors.joining(", "))
            + " FROM " + tag + " t CROSS JOIN (SELECT * FROM " + table + " WHERE " + where
            + " ORDER BY version_no DESC LIMIT 1) s", key);
    }

    void conditions(List<Cond> conditions) {
        execute("DELETE FROM qb_publication_criterion WHERE publication_id = CAST(? AS uuid)", publicationId);
        for (Cond c : conditions) {
            execute("INSERT INTO qb_publication_criterion (criterion_id, publication_id, publisher_kind, publisher_id, "
                + "criterion_key, value_code, min_value, max_value, measure, params, version) "
                + "VALUES (CAST(gen_random_uuid() AS text), CAST(? AS uuid), 'SPONSOR', ?, ?, ?, ?, ?, ?, ?, 1)",
                publicationId, sponsor, c.key(), c.code(), c.min(), c.max(), c.measure(), c.params());
        }
    }

    // ---- running

    static final String REGIONS_PROBE = "R-p31-probe";
    static final String ORDER_PROBE = "O-p31-probe";

    /** A template as the platform rendered it, with what it bound; {@code regions} and {@code order} at their places. */
    record Rendering(String sql, List<Object> values, List<Integer> regionsAt, List<Integer> orderAt) {}

    Rendering renderedNew;

    /** The template rendered once through the API, to be run straight on the database afterwards. */
    void render() {
        if (renderedNew != null) {
            return;
        }
        conditions(List.of());
        renderedNew = render(NEW, MARKER_NEW);
    }

    Rendering render(String template, String marker) {
        count(template, REGIONS_PROBE, ORDER_PROBE);
        SqlStatementLog.Execution run = SqlStatementLog.EXECUTIONS.reversed().stream()
            .filter(e -> e.sql().contains(marker)).findFirst().orElseThrow();
        List<Integer> regionsAt = new ArrayList<>();
        List<Integer> orderAt = new ArrayList<>();
        for (int i = 0; i < run.values().size(); i++) {
            Object value = run.values().get(i);
            if (REGIONS_PROBE.equals(value)) {
                regionsAt.add(i);
            } else if (ORDER_PROBE.equals(value)) {
                orderAt.add(i);
            }
        }
        assertThat(regionsAt).as("regions bound in " + template).isNotEmpty();
        assertThat(orderAt).as("order bound in " + template).isNotEmpty();
        return new Rendering(run.sql(), run.values(), List.copyOf(regionsAt), List.copyOf(orderAt));
    }

    /** Through the API, as the count process runs it. */
    Map<String, Object> count(String template, String regions, String order) {
        Map<String, Object> params = new LinkedHashMap<>();
        params.put("publicationId", publicationId);
        params.put("regions", regions);
        params.put("publisherId", sponsor);
        params.put("at", clock.instant().toString());
        params.put("order", order);
        List<Map<String, Object>> rows = items(template, TestTokens.bearer(tokens, "p31-audience",
            QbPermissions.AUDIENCE_SYSTEM), Map.of("params", params, "limit", 10));
        assertThat(rows).hasSize(1);
        return rows.getFirst();
    }

    /** The rendered statement prepared on a fresh connection, executed with these regions and order. */
    String execute(Rendering r, String regions, String order) {
        List<Object> values = new ArrayList<>(r.values());
        r.regionsAt().forEach(i -> values.set(i, regions));
        r.orderAt().forEach(i -> values.set(i, order));
        String args = values.stream().map(AudienceCountScaleIT::literal).collect(Collectors.joining(", "));
        return "EXECUTE p31" + (args.isEmpty() ? "" : "(" + args + ")");
    }

    /** The row the rendered statement gives on the database, column by column, as text. */
    Map<String, String> direct(Rendering r, String regions, String order) {
        try (Connection connection = DB.connect(schema()); Statement statement = connection.createStatement()) {
            statement.execute("PREPARE p31 AS " + r.sql());
            try (ResultSet rs = statement.executeQuery(execute(r, regions, order))) {
                Map<String, String> row = new LinkedHashMap<>();
                assertThat(rs.next()).isTrue();
                for (int c = 1; c <= rs.getMetaData().getColumnCount(); c++) {
                    row.put(rs.getMetaData().getColumnLabel(c), rs.getString(c));
                }
                assertThat(rs.next()).isFalse();
                return row;
            }
        } catch (SQLException e) {
            throw new IllegalStateException(e);
        }
    }

    /**
     * The shared buffers (hit and read) the rendered statement uses with these regions and order, from
     * {@code EXPLAIN (ANALYZE, BUFFERS)}: the database's work, whatever the machine's load.
     */
    long buffers(Rendering r, String regions, String order) {
        try (Connection connection = DB.connect(schema()); Statement statement = connection.createStatement()) {
            statement.execute("PREPARE p31 AS " + r.sql());
            try (ResultSet rs = statement.executeQuery("EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, FORMAT JSON) "
                + execute(r, regions, order))) {
                rs.next();
                JsonNode plan = json.readTree(rs.getString(1)).get(0).get("Plan");
                return plan.path("Shared Hit Blocks").asLong() + plan.path("Shared Read Blocks").asLong();
            }
        } catch (SQLException | com.fasterxml.jackson.core.JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }

    static String literal(Object value) {
        if (value == null) {
            return "NULL";
        }
        if (value instanceof Number) {
            return value.toString();
        }
        String text = value instanceof OffsetDateTime || value instanceof Instant ? value.toString()
            : String.valueOf(value);
        return "'" + text.replace("'", "''") + "'";
    }

    // ---- the checks

    @Test
    void theWorkGrowsWithTheTakersNotTheirSquare() {
        setUp();
        render();
        seedTo(SMALL);
        // An answer, a custom item and every computed condition (not met by all: each is worked out whatever the others say).
        List<Cond> set = List.of(Cond.code("interest", "PETS"), Cond.range(CUSTOM_NUMBER, 0, 10, "VALUE"),
            Cond.code("language", "ja"), Cond.range("passes", 1, 1000, "VALUE"), Cond.range("tenure", 1, 120, "VALUE"),
            Cond.code("platformAchievement", "ach-b"), Cond.code("hereAnswered", hereQuizzes.get(0)),
            Cond.code("herePassed", hereQuizzes.get(1)), Cond.range("hereAnswers", 1, 1000, "VALUE"),
            Cond.code("hereTier", hereTree.basics()), Cond.code("hereAchievement", "ach-s"),
            Cond.params("topicLevel", "{\"topic\":\"none\",\"days\":90,\"passed\":1,\"average\":0}"));
        assertThat(set).extracting(Cond::key).containsAll(com.jabiz.quizbuks.audience.AudiencePlugins.ALL.stream()
            .filter(plugin -> plugin.criterion().filter(c -> c.source()
                == com.jabiz.quizbuks.audience.AudienceCriterion.Source.COMPUTED).isPresent())
            .map(com.jabiz.quizbuks.audience.AudiencePlugins.Plugin::key).toList());
        String order = set.stream().map(Cond::key).collect(Collectors.joining(","));
        conditions(set);
        long small = buffers(renderedNew, null, order);
        seedTo(4 * SMALL);
        long large = buffers(renderedNew, null, order);
        Map<String, String> row = direct(renderedNew, null, order);
        System.out.printf("AudienceCountScaleIT: takers %d -> %d; buffers %d -> %d (x%.1f); %s%n", SMALL, seeded, small,
            large, (double) large / small, row);
        assertThat(Long.parseLong(row.get("reached"))).isGreaterThan(10);
        // Linear work is about x4 here (less, with what does not depend on the takers); the square's x16.
        assertThat(large).as("buffers %d -> %d", small, large).isLessThan(8 * small);
    }
}
