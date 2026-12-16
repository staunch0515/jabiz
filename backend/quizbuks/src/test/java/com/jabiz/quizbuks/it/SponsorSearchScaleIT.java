package com.jabiz.quizbuks.it;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.jabiz.quizbuks.setup.QbRoles;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;

import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The administrators' sponsor search ({@code q} of {@code qb.admin.sponsors}) stays proportional to what it finds, not to
 * the Sponsors (identity.SponsorSearch, V181), in the style of the platform's {@code TemporalScaleIT}: 100,000 Sponsors
 * of three versions each, and their users, are written straight into the tables (cloned from one made through
 * the processes); the template runs through the API and the statement it sent is explained as it ran (its values
 * bound, the plan Postgres made for them). The company is found through the trigram index, and no plan node reads more
 * than a sliver of the onboardings' or the users' versions. The control, the condition as it was before (on the current
 * onboardings' company), reads them all.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.MOCK, properties = "it.sql-log.enabled=true")
class SponsorSearchScaleIT extends AccountItSupport {

    private static final int SPONSORS = 100_000;
    /** A plan node on the versions' tables expects at most this many rows. */
    private static final double MAX_ROWS = 1_000;
    private static final Set<String> VERSIONS = Set.of("qb_sponsor_version", "sec_user_version");

    private final ObjectMapper json = new ObjectMapper();

    @Test
    void theSearchReadsOnlyTheSponsorsItFinds() throws Exception {
        String sara = userWithRole(unique("scale-sara"), QbRoles.SPONSOR);
        onboard(sara);
        String company = "Company of " + sara;
        load(sara);
        String reader = tokenOf("reader", QbRoles.ADMIN_CONTENT);

        SqlStatementLog.clear();
        String typed = company.substring(11, 23).toUpperCase();
        assertThat(items("qb.admin.sponsors", reader, Map.of("params", Map.of("q", typed, "reviewStatus",
            "APPROVED")))).extracting(row -> row.get("userId")).containsExactly(sara);
        SqlStatementLog.Execution search = SqlStatementLog.EXECUTIONS.stream()
            .filter(e -> e.sql().contains("qb_sponsor_search")).reduce((a, b) -> b).orElseThrow();

        JsonNode plan = plan(search.sql(), search.values());
        assertThat(indexes(plan)).as(plan.toPrettyString()).contains("qb_sponsor_search_company_trgm_idx",
            "qb_sponsor_search_contact_trgm_idx");
        assertThat(wide(plan)).as(plan.toPrettyString()).isEmpty();
        // The users are not read by address: what is typed has no @.
        assertThat(plan.toString()).contains("\"One-Time Filter\":\"false\"");

        // The control: the current onboardings' company searched as before V181 reads every version.
        JsonNode before = plan("SELECT s.user_id FROM (SELECT DISTINCT ON (onboarding_id) * FROM qb_sponsor_version"
            + " ORDER BY onboarding_id, effect_start_time DESC, version_no DESC) s WHERE NOT s.is_deleted"
            + " AND strpos(lower(s.company), lower($1)) > 0", List.of(typed));
        assertThat(wide(before)).isNotEmpty();

        // By the user id: the same, through the table's key.
        SqlStatementLog.clear();
        assertThat(items("qb.admin.sponsors", reader, Map.of("params", Map.of("q", sara))))
            .extracting(row -> row.get("userId")).containsExactly(sara);
        SqlStatementLog.Execution byId = SqlStatementLog.EXECUTIONS.stream()
            .filter(e -> e.sql().contains("qb_sponsor_search")).reduce((a, b) -> b).orElseThrow();
        JsonNode idPlan = plan(byId.sql(), byId.values());
        assertThat(wide(idPlan)).as(idPlan.toPrettyString()).isEmpty();
    }

    /** The plan Postgres makes for the statement with these values ({@code $1} first), as EXPLAIN gives it. */
    private JsonNode plan(String sql, List<Object> values) throws SQLException, java.io.IOException {
        try (Connection connection = DB.connect(schema()); Statement statement = connection.createStatement()) {
            statement.execute("PREPARE it_search AS " + sql);
            String args = values.stream().map(SponsorSearchScaleIT::literal).collect(Collectors.joining(", "));
            try (ResultSet rs = statement.executeQuery("EXPLAIN (FORMAT JSON) EXECUTE it_search"
                + (args.isEmpty() ? "" : "(" + args + ")"))) {
                rs.next();
                return json.readTree(rs.getString(1)).get(0).get("Plan");
            }
        }
    }

    private static String literal(Object value) {
        if (value == null) {
            return "NULL";
        }
        if (value instanceof Number) {
            return value.toString();
        }
        return "'" + String.valueOf(value).replace("'", "''") + "'";
    }

    /** The nodes reading the versions' tables that expect more than {@link #MAX_ROWS} rows. */
    private static List<String> wide(JsonNode plan) {
        List<String> wide = new ArrayList<>();
        walk(plan, node -> {
            if (VERSIONS.contains(node.path("Relation Name").asText())
                && node.path("Plan Rows").asDouble() > MAX_ROWS) {
                wide.add(node.path("Node Type").asText() + " " + node.path("Relation Name").asText() + " rows="
                    + node.path("Plan Rows").asText());
            }
        });
        return wide;
    }

    private static List<String> indexes(JsonNode plan) {
        List<String> names = new ArrayList<>();
        walk(plan, node -> {
            if (node.has("Index Name")) {
                names.add(node.get("Index Name").asText());
            }
        });
        return names;
    }

    /**
     * Visits the nodes that can run: below a constant false ("One-Time Filter: false", as the users' read by address
     * is when what is typed has no @) nothing runs, though EXPLAIN lists it.
     */
    private static void walk(JsonNode node, java.util.function.Consumer<JsonNode> visit) {
        visit.accept(node);
        if ("false".equals(node.path("One-Time Filter").asText())) {
            return;
        }
        for (JsonNode child : node.path("Plans")) {
            walk(child, visit);
        }
    }

    /**
     * {@link #SPONSORS} Sponsors cloned from {@code base}'s rows: a user, an onboarding of three (the
     * application, its approval, a rename) and its search row; then the tables are analyzed.
     */
    private void load(String base) {
        execute("CREATE TABLE it_scale AS SELECT g AS i, gen_random_uuid() AS uid, gen_random_uuid() AS oid"
            + " FROM generate_series(1, ?) g", SPONSORS);
        long seq = ((Number) query("SELECT max(process_seq_id) AS s FROM op_process").getFirst().get("s")).longValue();
        execute("INSERT INTO entity_registry (entity_id, entity_type, created_seq_id) SELECT uid, 'SecUser', ? FROM"
            + " it_scale UNION ALL SELECT oid, 'QbSponsor', ? FROM it_scale", seq, seq);
        clone("sec_user_version", "user_id = CAST(? AS uuid)", base, "generate_series(1, 1) v", Map.of(
            "user_id", "t.uid", "version_no", "v", "user_name", "'scale-' || t.i",
            "email", "'scale-' || t.i || '@example.com'", "verified_email", "NULL",
            "registered_email", "NULL"));
        clone("qb_sponsor_version", "user_id = ?", base, "generate_series(1, 3) v", Map.of(
            "onboarding_id", "t.oid", "version_no", "v", "user_id", "CAST(t.uid AS text)",
            "company", "'Bulk company ' || t.i || ' v' || v", "contact_name", "'Bulk contact ' || t.i",
            "review_status", "CASE WHEN v = 1 THEN 'PENDING' ELSE 'APPROVED' END",
            "effect_start_time", "s.effect_start_time - (4 - v) * interval '1 day'",
            "created_time", "s.created_time - (4 - v) * interval '1 day'"));
        execute("INSERT INTO qb_sponsor_search (user_id, onboarding_id, company, contact_name, review_status, version)"
            + " SELECT CAST(uid AS text), oid, 'Bulk company ' || i || ' v3', 'Bulk contact ' || i, 'APPROVED', 0"
            + " FROM it_scale");
        for (String table : List.of("entity_registry", "sec_user_version", "qb_sponsor_version",
            "qb_sponsor_search")) {
            execute("ANALYZE " + table);
        }
    }

    /**
     * Inserts into {@code table} the latest version of {@code base}'s row once per Sponsor and per {@code times} row,
     * each column as {@code overrides} gives it (over {@code t} the Sponsor, {@code s} the base row, {@code v} the
     * number), else as the base row has it.
     */
    private void clone(String table, String where, String base, String times, Map<String, String> overrides) {
        List<String> columns = query("SELECT column_name FROM information_schema.columns WHERE table_schema ="
            + " current_schema() AND table_name = ? AND column_name <> 'row_id' AND is_generated = 'NEVER'"
            + " ORDER BY ordinal_position", table).stream().map(row -> String.valueOf(row.get("column_name")))
            .toList();
        String values = columns.stream().map(c -> overrides.getOrDefault(c, "s." + c))
            .collect(Collectors.joining(", "));
        execute("INSERT INTO " + table + " (" + String.join(", ", columns) + ") SELECT " + values + " FROM it_scale t"
            + " CROSS JOIN " + times + " CROSS JOIN (SELECT * FROM " + table + " WHERE " + where
            + " ORDER BY version_no DESC LIMIT 1) s", base);
    }
}
