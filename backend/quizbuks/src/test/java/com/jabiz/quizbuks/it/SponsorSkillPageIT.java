package com.jabiz.quizbuks.it;

import static org.assertj.core.api.Assertions.assertThat;

import com.jabiz.quizbuks.achievement.AchievementProcesses;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.quizbuks.tree.TreeProcesses;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/**
 * Q119j (board S13): what the skill page reads beyond the editor's version: the publications bound to each node
 * ({@code bound} of {@code qb.sponsor.tree}) and how many have lit a node and still lack an achievement
 * ({@code qb.sponsor.tree-node-gap}).
 */
class SponsorSkillPageIT extends NodeCertificateItSupport {

    private String currentVersion(String token, String treeId) {
        return String.valueOf(items("qb.sponsor.trees", token, Map.of("limit", 50)).stream()
            .filter(row -> treeId.equals(row.get("treeId"))).findFirst().orElseThrow().get("currentVersionId"));
    }

    private List<Map<String, Object>> nodes(String token, String versionId) {
        return items("qb.sponsor.tree", token, Map.of("params", Map.of("versionId", versionId), "limit", 500));
    }

    private List<Map<String, Object>> gap(String token, String treeId, String node, String achievement) {
        return items("qb.sponsor.tree-node-gap", token, Map.of("params", Map.of("treeId", treeId, "litNode", node,
            "achievementId", achievement)));
    }

    @Test
    void eachNodeNamesTheOwnersPublicationsBoundToItThatHaveNotEnded() {
        String sponsor = newSponsor(unique("s-q119j-bound"));
        String token = sponsorToken(sponsor);
        credit(sponsor, 10_000);
        Map3 map = map(sponsor);
        String publication = liveBound(sponsor, "Tasting", map.treeId(), map.basics());

        List<Map<String, Object>> rows = nodes(token, currentVersion(token, map.treeId()));
        Map<String, Object> basics = rows.stream().filter(row -> map.basics().equals(row.get("nodeId"))).findFirst()
            .orElseThrow();
        assertThat(String.valueOf(basics.get("bound"))).contains(publication).contains("Tasting")
            .containsAnyOf("LIVE", "SCHEDULED");
        // A node nothing is bound to has an empty list, not null.
        assertThat(rows).filteredOn(row -> map.expert().equals(row.get("nodeId"))).singleElement()
            .satisfies(row -> assertThat(row).containsEntry("bound", "[]"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void theGapCountsThoseWhoLitTheNodeWithoutTheAchievementFromTheMinimumGroupUpOnTheOwnersGraphOnly() {
        String sponsor = newSponsor(unique("s-q119j-gap"));
        String token = sponsorToken(sponsor);
        credit(sponsor, 20_000);
        Map3 map = map(sponsor);
        String basics = liveBound(sponsor, "Gap basics", map.treeId(), map.basics());

        // A second graph whose one node grants the achievement.
        String achievement = (String) run(AchievementProcesses.SAVE, token, body("name", Map.of("en", "Half-known")))
            .get("achievementId");
        Map<String, Object> tree = run(TreeProcesses.CREATE, token, body("ownerKind", "SPONSOR", "name",
            name("Garden")));
        Map<String, Object> node = node(null, "garden", "Garden", all(passed()));
        node.put("achievementId", achievement);
        Map<String, Object> saved = save(token, tree, List.of(node));
        String gardenNode = ((Map<String, String>) saved.get("nodeIds")).get("garden");
        decide(platformOperatorMember(), submit(token, saved).get("approvalRequestId"), "APPROVE", null);
        String garden = liveBound(sponsor, "Gap garden", String.valueOf(tree.get("treeId")), gardenNode);

        List<String> takers = new ArrayList<>();
        for (int i = 0; i < 4; i++) {
            String userId = newTaker(unique("t-q119j-gap-" + i), "JP");
            assertThat(play(userId, basics, true, true)).containsEntry("passed", true);
            takers.add(userId);
        }
        deliverEvents();
        // Four lit, none holds it: under the minimum group (5) no number.
        assertThat(gap(token, map.treeId(), map.basics(), achievement)).singleElement()
            .satisfies(row -> assertThat(row.get("missing")).isNull());
        setParam(QbParams.STATS_MIN_GROUP, "3");
        try {
            assertThat(((Number) gap(token, map.treeId(), map.basics(), achievement).getFirst().get("missing"))
                .intValue()).isEqualTo(4);
            // One gets the achievement: three still lack it.
            assertThat(play(takers.getFirst(), garden, true, true)).containsEntry("passed", true);
            deliverEvents();
            assertThat(((Number) gap(token, map.treeId(), map.basics(), achievement).getFirst().get("missing"))
                .intValue()).isEqualTo(3);
            // Another Sponsor reads nothing of this graph.
            String stranger = sponsorToken(newSponsor(unique("s-q119j-stranger")));
            assertThat(gap(stranger, map.treeId(), map.basics(), achievement)).isEmpty();
        } finally {
            setParam(QbParams.STATS_MIN_GROUP, "5");
        }
    }
}
