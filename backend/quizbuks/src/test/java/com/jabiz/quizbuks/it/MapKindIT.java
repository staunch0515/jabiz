package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.tree.TreeProcesses;
import com.jabiz.quizbuks.tree.TreeRules;
import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * A map's kind (board S13c of the Sponsor canvas, docs/quizbuks/prototypes-sponsor.md): chosen on creating it
 * (知识树 or 层级树; a level tree is a Sponsor's own only), changed on a draft, and reviewed with the draft: the version in
 * effect keeps its kind until the review approves the draft.
 */
class MapKindIT extends TreeItSupport {

    private String kindOf(Object versionId) {
        return (String) query("SELECT kind FROM qb_tree_version WHERE version_id = ?", String.valueOf(versionId))
            .getFirst().get("kind");
    }

    private String currentKind(Object treeId) {
        return (String) query("SELECT v.kind FROM qb_tree t JOIN qb_tree_version v ON v.version_id = "
            + "t.current_version_id WHERE t.tree_id = ?", String.valueOf(treeId)).getFirst().get("kind");
    }

    private Object listedKind(String token, Object treeId) {
        return items("qb.sponsor.trees", token, Map.of("params", Map.of(), "limit", 50)).stream()
            .filter(row -> String.valueOf(treeId).equals(row.get("treeId"))).findFirst().orElseThrow().get("kind");
    }

    private static List<Object> problemCodes(Map<String, Object> saved) {
        return ((List<?>) saved.get("problems")).stream().map(p -> (Object) ((Map<?, ?>) p).get("code")).toList();
    }

    private Map<String, Object> saveKind(String token, Map<String, Object> tree, String kind,
        List<Map<String, Object>> nodes) {
        Map<String, Object> input = new LinkedHashMap<>();
        input.put("treeId", tree.get("treeId"));
        // The review moved the map's revision on: the page reads it again, as this does.
        input.put("baseRevision", query("SELECT revision FROM qb_tree WHERE tree_id = ?",
            String.valueOf(tree.get("treeId"))).getFirst().get("revision"));
        input.put("name", name("Tea levels"));
        input.put("kind", kind);
        input.put("nodes", nodes);
        return run(TreeProcesses.SAVE, token, input);
    }

    @Test
    void aLevelTreeIsChosenOnCreatingAndAKindChangedOnTheDraftTakesEffectOnlyWithItsReview() {
        String token = sponsorToken(newSponsor(unique("s-s13c-kind")));
        Map<String, Object> created = run(TreeProcesses.CREATE, token, body("ownerKind", "SPONSOR", "name",
            name("Tea levels"), "kind", TreeRules.KIND_TIERS));
        assertThat(created).containsEntry("status", "DRAFT");
        assertThat(kindOf(created.get("versionId"))).isEqualTo(TreeRules.KIND_TIERS);
        assertThat(listedKind(token, created.get("treeId"))).isEqualTo(TreeRules.KIND_TIERS);

        // The first level, saved as the page does it (no kind given: the draft keeps its own).
        Map<String, Object> saved = save(token, created, List.of(node(null, "l1", "Level 1", all(passed()))));
        assertThat((List<?>) saved.get("problems")).isEmpty();
        assertThat(kindOf(saved.get("versionId"))).isEqualTo(TreeRules.KIND_TIERS);
        Map<String, Object> first = submit(token, saved);
        decide(platformOperatorMember(), first.get("approvalRequestId"), "APPROVE", null);
        assertThat(currentKind(created.get("treeId"))).isEqualTo(TreeRules.KIND_TIERS);

        // The next draft is turned into a knowledge tree: the version in effect stays a level tree, in review too.
        @SuppressWarnings("unchecked")
        String level1 = ((Map<String, String>) saved.get("nodeIds")).get("l1");
        Map<String, Object> draft = saveKind(token, first, TreeRules.KIND_KNOWLEDGE,
            List.of(node(level1, null, "Level 1", all(passed()))));
        assertThat((List<?>) draft.get("problems")).isEmpty();
        assertThat(draft.get("versionId")).isNotEqualTo(saved.get("versionId"));
        assertThat(kindOf(draft.get("versionId"))).isEqualTo(TreeRules.KIND_KNOWLEDGE);
        assertThat(currentKind(created.get("treeId"))).isEqualTo(TreeRules.KIND_TIERS);
        assertThat(listedKind(token, created.get("treeId"))).isEqualTo(TreeRules.KIND_KNOWLEDGE);
        Map<String, Object> second = submit(token, draft);
        assertThat(second).containsEntry("status", "REVIEW");
        assertThat(currentKind(created.get("treeId"))).isEqualTo(TreeRules.KIND_TIERS);

        // Approved: the new version, a knowledge tree, is in effect.
        decide(platformOperatorMember(), second.get("approvalRequestId"), "APPROVE", null);
        assertThat(currentKind(created.get("treeId"))).isEqualTo(TreeRules.KIND_KNOWLEDGE);
        assertThat(listedKind(token, created.get("treeId"))).isEqualTo(TreeRules.KIND_KNOWLEDGE);
    }

    @Test
    void aRejectedKindChangeLeavesTheVersionInEffectAsItWas() {
        String token = sponsorToken(newSponsor(unique("s-s13c-reject")));
        Map<String, Object> created = run(TreeProcesses.CREATE, token, body("ownerKind", "SPONSOR", "name",
            name("Tea")));
        // None given: a knowledge tree.
        assertThat(kindOf(created.get("versionId"))).isEqualTo(TreeRules.KIND_KNOWLEDGE);
        Map<String, Object> saved = save(token, created, List.of(node(null, "a", "Tea trees", all(passed()))));
        Map<String, Object> first = submit(token, saved);
        decide(platformOperatorMember(), first.get("approvalRequestId"), "APPROVE", null);

        @SuppressWarnings("unchecked")
        String nodeId = ((Map<String, String>) saved.get("nodeIds")).get("a");
        Map<String, Object> draft = saveKind(token, first, TreeRules.KIND_TIERS,
            List.of(node(nodeId, null, "Level 1", all(passed()))));
        Map<String, Object> second = submit(token, draft);
        decide(platformOperatorMember(), second.get("approvalRequestId"), "REJECT", "Not yet");
        assertThat(currentKind(created.get("treeId"))).isEqualTo(TreeRules.KIND_KNOWLEDGE);
        // The sent-back draft keeps the kind asked for, to change again.
        assertThat(kindOf(draft.get("versionId"))).isEqualTo(TreeRules.KIND_TIERS);
        assertThat(listedKind(token, created.get("treeId"))).isEqualTo(TreeRules.KIND_TIERS);
    }

    @Test
    void onlyASponsorsOwnMapIsCreatedAsALevelTreeAndNoOtherKindIsTaken() {
        assertThat(codes(refused(TreeProcesses.CREATE, mapWriter(), body("ownerKind", "PLATFORM", "subjectKind",
            "TAKER", "name", name("Platform levels"), "kind", TreeRules.KIND_TIERS), 422)))
            .containsExactly(TreeRules.KIND_NOT_ALLOWED);
        String token = sponsorToken(newSponsor(unique("s-s13c-other")));
        assertThat(codes(refused(TreeProcesses.CREATE, token, body("ownerKind", "SPONSOR", "name", name("Odd"),
            "kind", "LADDER"), 422))).hasSize(1);
        // Nothing was made by either.
        assertThat(items("qb.sponsor.trees", token, Map.of("params", Map.of(), "limit", 50))).isEmpty();
    }

    @Test
    void aLevelTreesDraftKeepsANamelessLevelWithAProblemThatHoldsItBackAndAKnowledgeTreeRefusesIt() {
        String token = sponsorToken(newSponsor(unique("s-s13c-nameless")));
        Map<String, Object> created = run(TreeProcesses.CREATE, token, body("ownerKind", "SPONSOR", "name",
            name("Tea levels"), "kind", TreeRules.KIND_TIERS));
        // As the page makes it: 「第 1 层」 is its place; no name and no condition yet.
        Map<String, Object> nameless = new LinkedHashMap<>();
        nameless.put("nodeId", null);
        nameless.put("key", "l1");
        nameless.put("name", Map.of());
        nameless.put("condition", Map.of("op", "ALL", "items", List.of()));
        Map<String, Object> saved = saveKind(token, created, TreeRules.KIND_TIERS, List.of(nameless));
        @SuppressWarnings("unchecked")
        String level1 = ((Map<String, String>) saved.get("nodeIds")).get("l1");
        assertThat(problemCodes(saved)).contains("QB_TREE_NAME_REQUIRED", TreeRules.EMPTY_GROUP);
        assertThat(codes(refused(TreeProcesses.SUBMIT, token, body("treeId", created.get("treeId"), "baseRevision",
            saved.get("revision")), 422))).contains("QB_TREE_NAME_REQUIRED");

        // Named and given a condition: it goes to review, and the level is listed by its name.
        Map<String, Object> named = saveKind(token, saved, TreeRules.KIND_TIERS,
            List.of(node(level1, null, "Tea novice", all(passed()))));
        assertThat(problemCodes(named)).isEmpty();
        decide(platformOperatorMember(), submit(token, named).get("approvalRequestId"), "APPROVE", null);
        assertThat(items("qb.sponsor.audience-here-values", token, Map.of("params", Map.of(), "limit", 100)).stream()
            .filter(row -> "TIER".equals(row.get("kind")) && level1.equals(row.get("valueId")))
            .map(row -> String.valueOf(row.get("name")))).singleElement().asString().contains("Tea novice");

        // A knowledge tree's node still needs its name.
        Map<String, Object> knowledge = run(TreeProcesses.CREATE, token, body("ownerKind", "SPONSOR", "name",
            name("Tea")));
        Map<String, Object> blank = new LinkedHashMap<>(nameless);
        blank.put("condition", all(passed()));
        assertThat(codes(refused(TreeProcesses.SAVE, token, body("treeId", knowledge.get("treeId"), "baseRevision",
            knowledge.get("revision"), "name", name("Tea"), "nodes", List.of(blank)), 422)))
            .containsExactly("QB_TREE_NAME_REQUIRED");
    }
}
