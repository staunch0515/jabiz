package com.jabiz.quizbuks.it;

import static org.assertj.core.api.Assertions.assertThat;

import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.achievement.AchievementProcesses;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.quizbuks.tree.TreeLights;
import com.jabiz.quizbuks.tree.TreeProcesses;
import com.jabiz.quizbuks.tree.TreeRules;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import com.jabiz.runtime.test.TestTokens;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

/** Q118a2-2: achievements as conditions (docs/quizbuks/plans/impl/Q118a2-2.md). */
class AchievementConditionIT extends NodeCertificateItSupport {

    private static final JsonMapper JSON = JsonMapper.builder().build();

    private String achievement(String token, String name) {
        Map<String, Object> input = new LinkedHashMap<>();
        input.put("name", Map.of("en", name));
        return (String) run(AchievementProcesses.SAVE, token, input).get("achievementId");
    }

    private static Map<String, Object> has(String achievementId, boolean beforeAnswer) {
        return beforeAnswer ? Map.of("achievement", achievementId, "beforeAnswer", true)
            : Map.of("achievement", achievementId);
    }

    private static List<Object> problemCodes(Map<String, Object> saved) {
        return ((List<?>) saved.get("problems")).stream().map(p -> (Object) ((Map<?, ?>) p).get("code")).toList();
    }

    @SuppressWarnings("unchecked")
    private static Map<String, String> nodeIds(Map<String, Object> saved) {
        return (Map<String, String>) saved.get("nodeIds");
    }

    /** A map of the owner's with these nodes, in effect. */
    private Map<String, Object> inEffect(String token, String name, List<Map<String, Object>> nodes) {
        Map<String, Object> tree = run(TreeProcesses.CREATE, token, body("ownerKind", "SPONSOR", "name", name(name)));
        Map<String, Object> saved = save(token, tree, nodes);
        assertThat(problemCodes(saved)).isEmpty();
        decide(platformOperatorMember(), submit(token, saved).get("approvalRequestId"), "APPROVE", null);
        return saved;
    }

    private boolean inFeed(String taker, String publicationId) {
        return feed(taker(taker), "JP", Map.of()).stream().anyMatch(row -> publicationId.equals(row.get("publicationId")));
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> achievementOnNode(String taker, Object treeId, String nodeId) throws Exception {
        Map<String, Object> row = items("qb.app.tree", taker(taker), Map.of("params", Map.of("treeId", treeId),
            "limit", 500)).stream().filter(r -> nodeId.equals(r.get("nodeId"))).findFirst().orElseThrow();
        List<Map<String, Object>> achievements = JSON.readValue(String.valueOf(row.get("achievements")), List.class);
        return achievements.getFirst();
    }

    @Test
    void gettingAnAchievementLightsTheNodesOfAnotherMapThatAskForItAndOpensWhatNeedsItBeforeAnswering()
        throws Exception {
        String owner = newSponsor(unique("s-q118a22-cascade"));
        String token = sponsorToken(owner);
        String friend = achievement(token, "Tea friend");

        // Map A grants the achievement on a pass; map B asks for it: a tier lit by holding it, and a quiz that needs it
        // before answering.
        Map<String, Object> grantNode = node(null, "grant", "Steeping", all(passed()));
        grantNode.put("achievementId", friend);
        Map<String, Object> a = inEffect(token, "Tea mountain", List.of(grantNode));
        String grantId = nodeIds(a).get("grant");
        Map<String, Object> b = inEffect(token, "Tea tiers", List.of(
            node(null, "tier", "Tea friend tier", all(has(friend, false))),
            node(null, "vip", "For tea friends", all(has(friend, true), passed()))));
        String tierId = nodeIds(b).get("tier");
        String vipId = nodeIds(b).get("vip");
        assertThat(query("SELECT node_id FROM qb_tree_achievement_ref WHERE achievement_id = ? ORDER BY node_id",
            friend)).extracting(row -> row.get("node_id")).containsExactlyInAnyOrder(tierId, vipId);
        assertThat(query("SELECT before_answer FROM qb_tree_node WHERE node_id = ?", vipId).getFirst()
            .get("before_answer").toString()).contains(TreeLights.achievementEntry(friend));

        Map<String, Object> tiers = Map.of("tiers", List.of(body("fromScore", 0, "toScore", 5, "reward", 0)));
        String steeping = liveBound(owner, unique("Steeping"), String.valueOf(a.get("treeId")), grantId, tiers);
        String vip = liveBound(owner, unique("For tea friends"), String.valueOf(b.get("treeId")), vipId, tiers);
        String taker = newTaker(unique("t-q118a22"), "JP");

        // Not held yet: the quiz that needs it is as if it did not exist; the map says where it is got.
        assertThat(inFeed(taker, vip)).isFalse();
        assertThat(inFeed(taker, steeping)).isTrue();
        Map<String, Object> before = achievementOnNode(taker, b.get("treeId"), vipId);
        assertThat(before).containsEntry("achievement", friend).containsEntry("held", false)
            .containsEntry("beforeAnswer", true);
        assertThat(String.valueOf(before.get("grantedBy"))).contains(grantId);
        assertThat(String.valueOf(before.get("name"))).contains("Tea friend");

        // A pass of map A's quiz: the grant node is lit, and through the achievement map B's tier too.
        assertThat(play(taker, steeping, true, true)).containsEntry("passed", true);
        deliverEvents();
        deliverEvents();
        assertThat(lits(taker, "USER")).extracting(row -> row.get("node_id")).contains(grantId, tierId)
            .doesNotContain(vipId);
        Map<String, Object> after = achievementOnNode(taker, b.get("treeId"), vipId);
        assertThat(after).containsEntry("held", true);
        assertThat(after.get("heldAt")).isNotNull();

        // Held: the quiz is there, and the Java rule and the templates agree.
        assertThat(inFeed(taker, vip)).isTrue();
        assertThat(items("qb.app.publication", taker(taker), Map.of("params", Map.of("publicationId", vip,
            "at", clock.instant().toString(), "country", "JP"))).getFirst()).containsEntry("nodeUnlocked", true);
        List<TreeLights.Lit> lits = query("SELECT lit_id, tree_id, node_id, achievement_id FROM qb_tree_lit_version "
            + "WHERE subject_kind = 'USER' AND subject_id = ?", taker).stream().map(row -> new TreeLights.Lit(
                String.valueOf(row.get("lit_id")), (String) row.get("tree_id"), (String) row.get("node_id"),
                (String) row.get("achievement_id"))).toList();
        assertThat(TreeLights.held(awards("USER", taker), revokedAwards("USER", taker))).containsExactly(friend);
        assertThat(TreeLights.unmet(List.of(TreeLights.achievementEntry(friend)), TreeLights.litNow(lits, List.of()),
            Set.copyOf(TreeLights.held(awards("USER", taker), List.of())))).isEmpty();
    }

    @Test
    void theEditorOffersTheOwnersAndTheOfficialAchievementsAndTheSaveRefusesAnyOther() {
        String officialOwner = newSponsor(unique("s-q118a22-official"));
        String official = achievement(sponsorToken(officialOwner), "Platform friend");
        setControlledParam(QbParams.ACHIEVEMENT_OFFICIAL_OWNER, officialOwner, QbParams.ACHIEVEMENT_OFFICIAL_OWNER_KIND);
        String owner = newSponsor(unique("s-q118a22-owner"));
        String token = sponsorToken(owner);
        String mine = achievement(token, "Mine");
        String others = achievement(sponsorToken(newSponsor(unique("s-q118a22-others"))), "Not yours");
        Map<String, Object> tree = run(TreeProcesses.CREATE, token, body("ownerKind", "SPONSOR", "name",
            name("Levels")));

        assertThat(items("qb.sponsor.condition-achievements", token, Map.of("params",
            Map.of("treeId", tree.get("treeId")), "limit", 100)))
            .extracting(row -> row.get("achievementId"), row -> row.get("official"))
            .containsExactlyInAnyOrder(org.assertj.core.groups.Tuple.tuple(mine, false),
                org.assertj.core.groups.Tuple.tuple(official, true));
        // Another's graph gives nothing.
        assertThat(items("qb.sponsor.condition-achievements", sponsorToken(newSponsor(unique("s-q118a22-x"))),
            Map.of("params", Map.of("treeId", tree.get("treeId")), "limit", 100))).isEmpty();

        Map<String, Object> saved = save(token, tree, List.of(node(null, "n", "Level", all(has(others, false),
            passed()))));
        assertThat(problemCodes(saved)).containsExactly(TreeRules.CONDITION_ACHIEVEMENT_UNKNOWN);
        Map<String, Object> input = new LinkedHashMap<>();
        input.put("treeId", saved.get("treeId"));
        input.put("baseRevision", saved.get("revision"));
        input.put("name", name("Levels"));
        input.put("kind", TreeRules.KIND_TIERS);
        input.put("nodes", List.of(node(nodeIds(saved).get("n"), null, "Level", all(has(mine, true),
            Map.of("op", "ANY", "items", List.of(has(official, false), passed()))))));
        Map<String, Object> fine = run(TreeProcesses.SAVE, token, input);
        assertThat(problemCodes(fine)).isEmpty();
        assertThat(query("SELECT kind FROM qb_tree_version WHERE version_id = ?", fine.get("versionId")).getFirst())
            .containsEntry("kind", TreeRules.KIND_TIERS);
    }

    private long health(String code) {
        return items("qb.admin.tree-health", TestTokens.bearer(tokens, "q118a22-health", QbPermissions.TREES_READ),
            Map.of("params", Map.of("at", clock.instant().toString()))).stream()
            .filter(row -> code.equals(row.get("checkCode")))
            .mapToLong(row -> ((Number) row.get("found")).longValue()).sum();
    }

    @Test
    void theDailyCheckReportsAConditionNamingAnAchievementNoCatalogHasAndNotAnAchievementEntryAsUnresolved() {
        long unresolved = health("BEFORE_ANSWER_UNRESOLVED");
        long missing = health("ACHIEVEMENT_MISSING");
        String token = sponsorToken(newSponsor(unique("s-q118a22-health")));
        String gone = achievement(token, "Soon gone");
        inEffect(token, "Checked", List.of(node(null, "n", "Needs it", all(has(gone, true), passed()))));
        // An achievement entry before answering is not a node left unresolved.
        assertThat(health("BEFORE_ANSWER_UNRESOLVED")).isEqualTo(unresolved);
        assertThat(health("ACHIEVEMENT_MISSING")).isEqualTo(missing);
        // Written around the processes: the achievement is no longer in any catalog.
        execute("DELETE FROM qb_achievement WHERE achievement_id = ?", gone);
        assertThat(health("ACHIEVEMENT_MISSING")).isEqualTo(missing + 1);
    }
}
