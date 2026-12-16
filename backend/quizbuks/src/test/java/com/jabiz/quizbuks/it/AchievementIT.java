package com.jabiz.quizbuks.it;

import static org.assertj.core.api.Assertions.assertThat;

import com.jabiz.quizbuks.achievement.AchievementCodes;
import com.jabiz.quizbuks.achievement.AchievementProcesses;
import com.jabiz.quizbuks.tree.TreeProcesses;
import com.jabiz.quizbuks.tree.TreeRules;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** Q118a2: a Sponsor's catalog of achievements, and the nodes of their maps that grant them. */
class AchievementIT extends NodeCertificateItSupport {

    private Map<String, Object> saveAchievement(String token, String id, Long baseRevision, String name) {
        Map<String, Object> input = new LinkedHashMap<>();
        input.put("achievementId", id);
        input.put("baseRevision", baseRevision);
        input.put("name", Map.of("en", name, "zh", "  "));
        input.put("description", Map.of("en", "About " + name));
        return run(AchievementProcesses.SAVE, token, input);
    }

    private static List<Object> problemCodes(Map<String, Object> saved) {
        return ((List<?>) saved.get("problems")).stream().map(p -> (Object) ((Map<?, ?>) p).get("code")).toList();
    }

    private Map<String, Object> page(String taker, String publicationId) {
        return items("qb.app.publication", taker(taker), Map.of("params", Map.of("publicationId", publicationId,
            "at", clock.instant().toString(), "country", "JP"))).getFirst();
    }

    private int holders(String taker, String achievementId) {
        return ((Number) items("qb.app.achievement-holders", taker(taker), Map.of("params",
            Map.of("achievementId", achievementId))).getFirst().get("holders")).intValue();
    }

    @Test
    void aSponsorKeepsTheirOwnCatalog() {
        String owner = newSponsor(unique("s-q118-catalog"));
        String token = sponsorToken(owner);
        Map<String, Object> made = saveAchievement(token, null, null, "Tea taster");
        String id = (String) made.get("achievementId");
        assertThat(made).containsEntry("status", "ACTIVE").containsEntry("revision", 1);
        // Stored with the blank language left out; listed for its owner only.
        assertThat(String.valueOf(query("SELECT name FROM qb_achievement WHERE achievement_id = ?", id).getFirst()
            .get("name"))).contains("Tea taster").doesNotContain("zh");
        assertThat(items("qb.sponsor.achievements", token, Map.of("limit", 100))).singleElement()
            .satisfies(row -> assertThat(row).containsEntry("achievementId", id).containsEntry("status", "ACTIVE"));
        String other = sponsorToken(newSponsor(unique("s-q118-other")));
        assertThat(items("qb.sponsor.achievements", other, Map.of("limit", 100))).isEmpty();
        // Another's is not there for them; a stale revision is refused; a nameless one too.
        refused(AchievementProcesses.SAVE, other, body("achievementId", id, "name", Map.of("en", "Mine")), 404);
        assertThat(codes(refused(AchievementProcesses.SAVE, token, body("achievementId", id, "baseRevision", 7,
            "name", Map.of("en", "Renamed")), 422))).contains(AchievementCodes.CHANGED);
        assertThat(codes(refused(AchievementProcesses.SAVE, token, body("name", Map.of("en", " ")), 422)))
            .contains(AchievementCodes.NAME_REQUIRED);
        // Renamed, then retired: a retired one is not renamed.
        assertThat(saveAchievement(token, id, 1L, "Tea master")).containsEntry("revision", 2);
        assertThat(run(AchievementProcesses.RETIRE, token, body("achievementId", id, "baseRevision", 2)))
            .containsEntry("status", "RETIRED").containsEntry("revision", 3);
        assertThat(codes(refused(AchievementProcesses.SAVE, token, body("achievementId", id, "name",
            Map.of("en", "Again")), 422))).contains(AchievementCodes.RETIRED);
    }

    @Test
    @SuppressWarnings("unchecked")
    void aNodeGrantsAnAchievementWhoseNameIsTheCertificateAndTheLightingFreezesIt() {
        String owner = newSponsor(unique("s-q118-grant"));
        String token = sponsorToken(owner);
        String achievement = (String) saveAchievement(token, null, null, "Old-tree explorer").get("achievementId");
        String foreign = (String) saveAchievement(sponsorToken(newSponsor(unique("s-q118-foreign"))), null, null,
            "Not yours").get("achievementId");
        Map<String, Object> tree = run(TreeProcesses.CREATE, token, body("ownerKind", "SPONSOR", "name",
            name("Tea mountain")));

        // Another Sponsor's achievement is unknown here: a problem, and nothing granted.
        Map<String, Object> node = node(null, "explore", "Explore", all(passed()));
        node.put("achievementId", foreign);
        Map<String, Object> saved = save(token, tree, List.of(node));
        assertThat(problemCodes(saved)).containsExactly(TreeRules.ACHIEVEMENT_UNKNOWN);

        // One's own, with a certificate name of its own (S13t canvas 1797411966-588d 「证书上的名称」): that name.
        String nodeId = ((Map<String, String>) saved.get("nodeIds")).get("explore");
        Map<String, Object> named = node(nodeId, null, "Explore", all(passed()));
        named.put("achievementId", achievement);
        named.put("certificateNames", Map.of("en", "Explorer's certificate"));
        saved = save(token, saved, List.of(named));
        assertThat(problemCodes(saved)).isEmpty();
        assertThat(String.valueOf(query("SELECT certificate_names FROM qb_tree_node_def WHERE node_id = ?", nodeId)
            .getFirst().get("certificate_names"))).contains("Explorer's certificate").doesNotContain("Old-tree explorer");
        // Left empty: the certificate takes the achievement's name, as it always did.
        Map<String, Object> own = node(nodeId, null, "Explore", all(passed()));
        own.put("achievementId", achievement);
        saved = save(token, saved, List.of(own));
        assertThat(problemCodes(saved)).isEmpty();
        Map<String, Object> def = query("SELECT achievement_id, certificate_names FROM qb_tree_node_def WHERE node_id = ?",
            nodeId).getFirst();
        assertThat(def).containsEntry("achievement_id", achievement);
        assertThat(String.valueOf(def.get("certificate_names"))).contains("Old-tree explorer")
            .doesNotContain("Explorer's certificate");
        // The editor's read gives it back.
        assertThat(items("qb.sponsor.tree", token, Map.of("params", Map.of("versionId", saved.get("versionId")),
            "limit", 500))).singleElement().satisfies(row -> assertThat(row).containsEntry("achievementId",
            achievement));

        // In effect, the node row carries it; a pass lights the node, and the lit record and the certificate have it.
        decide(platformOperatorMember(), submit(token, saved).get("approvalRequestId"), "APPROVE", null);
        assertThat(query("SELECT achievement_id FROM qb_tree_node WHERE node_id = ?", nodeId).getFirst())
            .containsEntry("achievement_id", achievement);
        String publication = liveBound(owner, unique("Explore"), String.valueOf(tree.get("treeId")), nodeId,
            Map.of("tiers", List.of(body("fromScore", 0, "toScore", 5, "reward", 0))));
        String taker = newTaker(unique("t-q118-grant"), "JP");
        // Q121b (board ②): the start page names the graph, how many of its nodes the caller has lit, the achievement,
        // who issues it and how many hold it.
        assertThat(page(taker, publication)).satisfies(row -> {
            assertThat(row).containsEntry("nodeLit", false).containsEntry("achievementId", achievement);
            // TreeItSupport.save names the graph "Coffee" on every save.
            assertThat(String.valueOf(row.get("treeName"))).contains("Coffee");
            assertThat(String.valueOf(row.get("achievementName"))).contains("Old-tree explorer");
            assertThat(((Number) row.get("nodesInTree")).intValue()).isEqualTo(1);
            assertThat(((Number) row.get("litInTree")).intValue()).isZero();
            assertThat(((Number) row.get("winners")).intValue()).isZero();
            assertThat(row).containsKeys("maxWinners", "pointsEach", "shuffleQuestions", "achievementIssuer");
        });
        assertThat(holders(taker, achievement)).isZero();
        // Q121a (①): the home's card says what passing lights: the node, and the achievement it grants.
        assertThat(feed(taker(taker), "JP", Map.of())).filteredOn(row -> publication.equals(row.get("publicationId")))
            .singleElement().satisfies(row -> assertThat(row).containsEntry("gainNodes", 1)
                .containsEntry("gainAchievement", "Old-tree explorer"));
        assertThat(play(taker, publication, true, true)).containsEntry("passed", true);
        deliverEvents();
        assertThat(page(taker, publication)).satisfies(row -> {
            assertThat(row).containsEntry("nodeLit", true);
            assertThat(((Number) row.get("litInTree")).intValue()).isEqualTo(1);
        });
        assertThat(holders(newTaker(unique("t-q118-other"), "JP"), achievement)).isEqualTo(1);
        // Lit: passing it again would light nothing, so the card says nothing of it.
        assertThat(feed(taker(taker), "JP", Map.of("includeAnswered", true)))
            .filteredOn(row -> publication.equals(row.get("publicationId"))).singleElement()
            .satisfies(row -> assertThat(row.get("gainNodes")).isNull());
        assertThat(query("SELECT achievement_id FROM qb_tree_lit_version WHERE subject_id = ? AND node_id = ?", taker,
            nodeId).getFirst()).containsEntry("achievement_id", achievement);
        assertThat(String.valueOf(only(certificateRows(taker)).get("certificate_names"))).contains("Old-tree explorer");
        // Q122d: the maps' page reads the node's achievement and its name.
        assertThat(items("qb.app.tree", taker(taker), Map.of("params", Map.of("treeId", tree.get("treeId")),
            "limit", 500))).singleElement().satisfies(row -> {
                assertThat(row).containsEntry("achievementId", achievement);
                assertThat(String.valueOf(row.get("achievementName"))).contains("Old-tree explorer");
            });
    }

    @Test
    @SuppressWarnings("unchecked")
    void aDraftGrantingAnAchievementRetiredSinceIsNotSubmittedAndOnlySponsorsMapsGrantThem() {
        String owner = newSponsor(unique("s-q118-retired"));
        String token = sponsorToken(owner);
        Map<String, Object> made = saveAchievement(token, null, null, "Brewer");
        Map<String, Object> tree = run(TreeProcesses.CREATE, token, body("ownerKind", "SPONSOR", "name",
            name("Brewing")));
        Map<String, Object> node = node(null, "brew", "Brew", all(passed()));
        node.put("achievementId", made.get("achievementId"));
        Map<String, Object> saved = save(token, tree, List.of(node));
        assertThat(problemCodes(saved)).isEmpty();
        run(AchievementProcesses.RETIRE, token, body("achievementId", made.get("achievementId")));
        assertThat(codes(refused(TreeProcesses.SUBMIT, token, body("treeId", tree.get("treeId"), "baseRevision",
            saved.get("revision")), 422))).contains(TreeRules.ACHIEVEMENT_UNKNOWN);

        // A platform template grants none (its certificate names stay as they were).
        String writer = mapWriter();
        Map<String, Object> template = run(TreeProcesses.CREATE, writer, body("ownerKind", "PLATFORM", "subjectKind",
            "TAKER", "name", name("Gates")));
        Map<String, Object> gate = node(null, "gate", "Gate", all(passed()));
        gate.put("achievementId", made.get("achievementId"));
        assertThat(problemCodes(save(writer, template, List.of(gate))))
            .containsExactly(TreeRules.ACHIEVEMENT_NOT_ALLOWED);
    }
}
