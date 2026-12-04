package com.jabiz.quizbuks.it;

import static org.assertj.core.api.Assertions.assertThat;

import com.jabiz.quizbuks.achievement.AchievementProcesses;
import com.jabiz.quizbuks.tree.TreeProcesses;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/**
 * Q123b (board ⑲): the achievements a Taker holds and those they are closest to, both from
 * {@code qb.app.achievements} (Q118d's shape: {@code held} true and false).
 */
class AchievementsPageIT extends NodeCertificateItSupport {

    private String achievement(String token, String name) {
        Map<String, Object> input = new LinkedHashMap<>();
        input.put("name", Map.of("en", name));
        input.put("description", Map.of("en", "About " + name));
        return (String) run(AchievementProcesses.SAVE, token, input).get("achievementId");
    }

    private static Map<String, Object> granting(Map<String, Object> node, String achievementId) {
        node.put("achievementId", achievementId);
        return node;
    }

    private static Map<String, Object> atLeast(int n, Object... items) {
        return Map.of("op", "AT_LEAST", "n", n, "items", List.of(items));
    }

    private static Map<String, Object> any(Object... items) {
        return Map.of("op", "ANY", "items", List.of(items));
    }

    private List<Map<String, Object>> held(String taker) {
        return items("qb.app.achievements", taker(taker), Map.of("params", Map.of("held", true), "limit", 50));
    }

    private List<Map<String, Object>> near(String taker) {
        return items("qb.app.achievements", taker(taker), Map.of("params", Map.of("held", false), "limit", 3,
            "sorts", List.of(Map.of("field", "ratio", "asc", false))));
    }

    private static List<Object> column(List<Map<String, Object>> rows, String key) {
        return rows.stream().map(row -> row.get(key)).toList();
    }

    @Test
    @SuppressWarnings("unchecked")
    void heldOnesAreListedNewestFirstAndTheNearOnesByHowMuchIsDone() {
        String owner = newSponsor(unique("s-q123b"));
        String token = sponsorToken(owner);
        String one = achievement(token, "Bean picker");
        String three = achievement(token, "Roaster");
        String four = achievement(token, "Taster");
        String five = achievement(token, "Lucky one");
        Map<String, Object> tree = run(TreeProcesses.CREATE, token, body("ownerKind", "SPONSOR", "name",
            name("Coffee")));
        // "two" issues a certificate by its names only (a node of before achievements).
        Map<String, Object> two = node(null, "two", "Two", all(passed()));
        two.put("certificateNames", names("Barista"));
        Map<String, Object> saved = save(token, tree, List.of(
            granting(node(null, "one", "One", all(passed())), one),
            two,
            granting(node(null, "three", "Three", all(lit("one", false), lit("two", false), passed())), three),
            granting(node(null, "four", "Four", atLeast(2, lit("one", false), lit("two", false), passed())), four),
            granting(node(null, "five", "Five", any(lit("two", false), passed())), five)));
        assertThat((List<?>) saved.get("problems")).isEmpty();
        Map<String, String> ids = (Map<String, String>) saved.get("nodeIds");
        decide(platformOperatorMember(), submit(token, saved).get("approvalRequestId"), "APPROVE", null);
        String treeId = String.valueOf(tree.get("treeId"));
        Map<String, Object> free = Map.of("tiers", List.of(body("fromScore", 0, "toScore", 5, "reward", 0)));
        String firstName = unique("One");
        String first = liveBound(owner, firstName, treeId, ids.get("one"), free);
        String second = liveBound(owner, unique("Two"), treeId, ids.get("two"), free);

        String taker = newTaker(unique("t-q123b"), "JP");
        // Nothing lit: nothing held, and nothing is near (a Sponsor's map is not the caller's until they answer it).
        assertThat(held(taker)).isEmpty();
        assertThat(near(taker)).isEmpty();

        assertThat(play(taker, first, true, true)).containsEntry("passed", true);
        deliverEvents();
        assertThat(held(taker)).singleElement().satisfies(row -> {
            assertThat(row).containsEntry("achievementId", one).containsEntry("litTreeId", treeId)
                .containsEntry("litNodeId", ids.get("one")).containsEntry("key", one)
                .containsEntry("held", true).containsEntry("source", "NODE");
            assertThat(String.valueOf(row.get("name"))).contains("Bean picker");
            assertThat(String.valueOf(row.get("litNodeName"))).contains("One");
            assertThat(String.valueOf(row.get("litTreeName"))).contains("Coffee");
            assertThat(row.get("issuerName")).isNotNull();
            assertThat(row.get("certificateId")).as("the certificate").isNotNull();
            assertThat(row.get("progress")).isNull();
            assertThat(row).as("the quiz whose pass lit it").containsEntry("litPublicationName", firstName);
        });
        // "four" needs two of three and has one (½), "three" all three and has one (⅓); "five" is an "any" and
        // "two" has nothing done: not listed.
        List<Map<String, Object>> close = near(taker);
        assertThat(column(close, "litNodeId")).containsExactly(ids.get("four"), ids.get("three"));
        assertThat(close.getFirst()).satisfies(row -> {
            assertThat(row).containsEntry("achievementId", four);
            assertThat(String.valueOf(row.get("name"))).contains("Taster");
            assertThat(row).containsEntry("held", false).containsEntry("source", "NODE");
            assertThat(String.valueOf(row.get("progress"))).isEqualTo("[{\"done\": 1, \"need\": 2}]");
            assertThat(row.get("heldAt")).isNull();
        });
        assertThat(close.get(1)).satisfies(row -> {
            assertThat(String.valueOf(row.get("progress"))).isEqualTo("[{\"done\": 1, \"need\": 3}]");
        });
        // Without the parameter, both kinds come (Q118d's whole list).
        assertThat(items("qb.app.achievements", taker(taker), Map.of("limit", 50))).hasSize(3);
        // Another Taker holds none of it.
        String other = newTaker(unique("t-q123b-other"), "JP");
        assertThat(held(other)).isEmpty();
        assertThat(near(other)).isEmpty();

        // "two" lit: its certificate is a row of its own; "four" and "five" are lit along (held), "three" is 2/3.
        assertThat(play(taker, second, true, true)).containsEntry("passed", true);
        deliverEvents();
        List<Map<String, Object>> mine = held(taker);
        assertThat(column(mine, "achievementId")).containsExactlyInAnyOrder(one, null, four, five);
        assertThat(mine).filteredOn(row -> row.get("achievementId") == null).singleElement()
            .satisfies(row -> assertThat(String.valueOf(row.get("name"))).contains("Barista"));
        assertThat(near(taker)).singleElement().satisfies(row -> {
            assertThat(row).containsEntry("litNodeId", ids.get("three"));
            assertThat(String.valueOf(row.get("progress"))).isEqualTo("[{\"done\": 2, \"need\": 3}]");
        });

        // A revoked lighting earns nothing.
        Object litOne = query("SELECT lit_id FROM qb_tree_lit_version WHERE subject_id = ? AND node_id = ?", taker,
            ids.get("one")).getFirst().get("lit_id");
        revoke(litOne);
        assertThat(column(held(taker), "achievementId")).doesNotContain(one);
    }
}
