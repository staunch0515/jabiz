package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.achievement.AchievementProcesses;
import com.jabiz.quizbuks.content.ContentLanguages;
import com.jabiz.quizbuks.tree.SkillTexts;
import com.jabiz.quizbuks.tree.TreeProcesses;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Boards S13t, S13bt (canvas 1797405637-bf39): a Sponsor's map, its nodes and their achievements are written in the
 * Sponsor's language and translated in the others. Each translation records the hash of the original it was made
 * from: the editor reads it to mark 「改过」, and Takers of the language read it only while the original is unchanged
 * (otherwise, as where there is none, the original). Who gets a certificate does not change: only a node granting an
 * achievement issues one, under the achievement's name unless the Sponsor names it itself (「证书上的名称」, S13t
 * canvas 1797411966-588d), which is then translated like the node's other texts.
 */
class SkillTranslationsIT extends TreeItSupport {

    private static final JsonMapper JSON = JsonMapper.builder().build();

    /** The test's Sponsors write in Chinese. */
    @Override
    Map<String, Object> apply(String token, String company) {
        return run("QB_SPONSOR_APPLY", token, body("displayName", "Owner of " + company, "company", company,
            "acceptTerms", true, "language", "zh"));
    }

    private static Map<String, Object> zh(String text) {
        return Map.of("zh", text);
    }

    private static Map<String, Object> zhNode(String nodeId, String key, String name, Map<String, Object> condition) {
        Map<String, Object> node = new LinkedHashMap<>();
        node.put("nodeId", nodeId);
        node.put("key", key);
        node.put("name", zh(name));
        node.put("condition", condition);
        return node;
    }

    private static Map<String, Object> translation(String node, String language, String field, String text) {
        Map<String, Object> entry = new LinkedHashMap<>();
        entry.put("node", node);
        entry.put("language", language);
        entry.put("field", field);
        entry.put("text", text);
        return entry;
    }

    private Map<String, Object> saveDraft(String token, Map<String, Object> tree, Map<String, Object> name,
        List<Map<String, Object>> nodes, List<Map<String, Object>> translations) {
        Map<String, Object> input = new LinkedHashMap<>();
        input.put("treeId", tree.get("treeId"));
        input.put("baseRevision", tree.get("revision"));
        input.put("name", name);
        input.put("nodes", nodes);
        input.put("translations", translations);
        return run(TreeProcesses.SAVE, token, input);
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> json(Object value) {
        return value == null ? Map.of() : JSON.readValue(value.toString(), Map.class);
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> translationOf(Object stored, String language, String field) {
        return (Map<String, Object>) ((Map<String, Object>) json(stored).getOrDefault(language, Map.of())).get(field);
    }

    private Map<String, Object> editorNode(String token, String versionId, String nodeId) {
        return items("qb.sponsor.tree", token, Map.of("params", Map.of("versionId", versionId), "limit", 500))
            .stream().filter(row -> nodeId.equals(row.get("nodeId"))).findFirst().orElseThrow();
    }

    private Map<String, Object> editorMap(String token, Object treeId) {
        return items("qb.sponsor.trees", token, Map.of("limit", 50)).stream()
            .filter(row -> String.valueOf(treeId).equals(row.get("treeId"))).findFirst().orElseThrow();
    }

    @Test
    @SuppressWarnings("unchecked")
    void translationsKeepTheirOriginalsHashAndTakersReadOnlyTheOnesStillMadeFromTheOriginal() {
        String sponsor = newSponsor(unique("s-s13t"));
        String token = sponsorToken(sponsor);
        Map<String, Object> tree = run(TreeProcesses.CREATE, token, body("ownerKind", "SPONSOR", "name",
            zh("茶客层级")));
        String achievement = String.valueOf(run(AchievementProcesses.SAVE, token, body("name", zh("茶园之友"),
            "translations", List.of(translation(null, "en", SkillTexts.NAME, "Tea field friend"))))
            .get("achievementId"));
        Map<String, Object> grants = zhNode(null, "expert", "高级茶客", all(passed()));
        grants.put("achievementId", achievement);
        Map<String, Object> saved = saveDraft(token, tree, zh("茶客层级"), List.of(
            zhNode(null, "basic", "初级茶客", all(passed())), grants),
            List.of(translation(null, "en", SkillTexts.NAME, "Tea Lover Tiers"),
                translation("basic", "en", SkillTexts.NAME, "Tea Beginner"),
                translation("basic", "ja", SkillTexts.NAME, "お茶の入門"),
                translation("expert", "en", SkillTexts.NAME, "Tea Expert")));
        Map<String, String> ids = (Map<String, String>) saved.get("nodeIds");
        String versionId = String.valueOf(saved.get("versionId"));

        // The editor reads the translations with the hashes of their originals; the texts carry them for Takers.
        Map<String, Object> map = editorMap(token, tree.get("treeId"));
        assertThat(json(map.get("name"))).containsEntry("zh", "茶客层级").containsEntry("en", "Tea Lover Tiers");
        assertThat(translationOf(map.get("translations"), "en", SkillTexts.NAME))
            .containsEntry("text", "Tea Lover Tiers").containsEntry("hash", ContentLanguages.sourceHash("茶客层级"));
        Map<String, Object> basic = editorNode(token, versionId, ids.get("basic"));
        assertThat(json(basic.get("name"))).containsEntry("zh", "初级茶客").containsEntry("en", "Tea Beginner")
            .containsEntry("ja", "お茶の入門");
        // A node granting no achievement issues no certificate, as before.
        assertThat(basic.get("certificateNames")).isNull();
        // One granting an achievement, with no name of its own on the certificate: the achievement's name.
        Map<String, Object> granting = editorNode(token, versionId, ids.get("expert"));
        assertThat(json(granting.get("certificateNames"))).containsEntry("zh", "茶园之友")
            .containsEntry("en", "Tea field friend");
        assertThat(granting.get("certificateOwn")).isEqualTo(false);

        // The Sponsor renames the expert tier and writes its own certificate name, sending back what the editor read
        // (as the page does): the English name is kept but out of date (改过), and Takers no longer read it.
        Map<String, Object> expertName = new LinkedHashMap<>(json(editorNode(token, versionId, ids.get("expert"))
            .get("name")));
        expertName.put("zh", "资深茶客");
        Map<String, Object> expert = zhNode(ids.get("expert"), null, "资深茶客", all(passed()));
        expert.put("name", expertName);
        expert.put("certificateNames", zh("云岭茶舍 · 资深茶客证书"));
        expert.put("achievementId", achievement);
        Map<String, Object> again = saveDraft(token, Map.of("treeId", tree.get("treeId"), "revision",
            saved.get("revision")), json(map.get("name")), List.of(
                Map.of("nodeId", ids.get("basic"), "name", json(basic.get("name")), "condition", all(passed())),
                expert), List.of(translation(ids.get("expert"), "en", SkillTexts.CERTIFICATE, "Senior Taster")));
        Map<String, Object> renamed = editorNode(token, versionId, ids.get("expert"));
        assertThat(json(renamed.get("name"))).containsExactly(Map.entry("zh", "资深茶客"));
        assertThat(translationOf(renamed.get("translations"), "en", SkillTexts.NAME))
            .containsEntry("text", "Tea Expert").containsEntry("hash", ContentLanguages.sourceHash("高级茶客"));
        assertThat(json(renamed.get("certificateNames"))).containsEntry("zh", "云岭茶舍 · 资深茶客证书")
            .containsEntry("en", "Senior Taster");
        assertThat(renamed.get("certificateOwn")).isEqualTo(true);
        // The untouched tier keeps its translations.
        assertThat(json(editorNode(token, versionId, ids.get("basic")).get("name"))).containsEntry("en",
            "Tea Beginner");

        // A translation into the original's language, or of a node not in the draft, is refused; nothing is saved.
        Map<String, Object> refusedInput = new LinkedHashMap<>();
        refusedInput.put("treeId", tree.get("treeId"));
        refusedInput.put("baseRevision", again.get("revision"));
        refusedInput.put("name", json(map.get("name")));
        refusedInput.put("nodes", List.of(Map.of("nodeId", ids.get("basic"), "name", json(basic.get("name")),
            "condition", all(passed()))));
        refusedInput.put("translations", List.of(translation(null, "zh", SkillTexts.NAME, "茶")));
        assertThat(codes(refused(TreeProcesses.SAVE, token, refusedInput, 422)))
            .contains(SkillTexts.LANGUAGE_INVALID);
        refusedInput.put("translations", List.of(translation("nobody", "en", SkillTexts.NAME, "Nobody")));
        assertThat(refused(TreeProcesses.SAVE, token, refusedInput, 422)).isNotNull();

        // In effect: a Taker reading in English sees the translations made from the present originals and, where
        // there is none or it is out of date, the original; in Japanese likewise.
        decide(platformOperatorMember(), run(TreeProcesses.SUBMIT, token, body("treeId", tree.get("treeId"),
            "baseRevision", again.get("revision"))).get("approvalRequestId"), "APPROVE", null);
        String reader = taker(newTaker(unique("t-s13t"), "JP"));
        List<Map<String, Object>> english = itemsIn("qb.app.tree", reader, Map.of("params",
            Map.of("treeId", tree.get("treeId")), "limit", 500), "en");
        assertThat(english).extracting(row -> row.get("name")).containsExactlyInAnyOrder("Tea Beginner", "资深茶客");
        assertThat(english).extracting(row -> row.get("treeName")).containsOnly("Tea Lover Tiers");
        List<Map<String, Object>> japanese = itemsIn("qb.app.tree", reader, Map.of("params",
            Map.of("treeId", tree.get("treeId")), "limit", 500), "ja");
        assertThat(japanese).extracting(row -> row.get("name")).containsExactlyInAnyOrder("お茶の入門", "资深茶客");
        assertThat(japanese).extracting(row -> row.get("treeName")).containsOnly("茶客层级");
        // The certificate the version in effect issues: its own name and the translation.
        assertThat(String.valueOf(query("SELECT certificate_names FROM qb_tree_node WHERE tree_id = ? AND node_id = ?",
            String.valueOf(tree.get("treeId")), ids.get("expert")).getFirst().get("certificate_names")))
            .contains("云岭茶舍 · 资深茶客证书", "Senior Taster");
    }

    @Test
    @SuppressWarnings("unchecked")
    void anEmptiedCertificateNameIsTheAchievementsAgainAndANodeGrantingNoneGetsNoOwnName() {
        String token = sponsorToken(newSponsor(unique("s-s13t-cert")));
        Map<String, Object> tree = run(TreeProcesses.CREATE, token, body("ownerKind", "SPONSOR", "name", zh("茶山")));
        String achievement = String.valueOf(run(AchievementProcesses.SAVE, token, body("name", zh("普洱茶入门")))
            .get("achievementId"));
        Map<String, Object> grants = zhNode(null, "a", "普洱", all(passed()));
        grants.put("achievementId", achievement);
        grants.put("certificateNames", zh("云岭茶舍 · 普洱证书"));
        Map<String, Object> plain = zhNode(null, "b", "滇红", all(passed()));
        // A node granting no achievement has no certificate name to translate: refused, nothing saved.
        Map<String, Object> refusedInput = new LinkedHashMap<>();
        refusedInput.put("treeId", tree.get("treeId"));
        refusedInput.put("baseRevision", tree.get("revision"));
        refusedInput.put("name", zh("茶山"));
        refusedInput.put("nodes", List.of(grants, plain));
        refusedInput.put("translations", List.of(translation("b", "en", SkillTexts.CERTIFICATE, "No")));
        assertThat(refused(TreeProcesses.SAVE, token, refusedInput, 422)).isNotNull();
        Map<String, Object> saved = saveDraft(token, tree, zh("茶山"), List.of(grants, plain), List.of());
        Map<String, String> ids = (Map<String, String>) saved.get("nodeIds");
        String versionId = String.valueOf(saved.get("versionId"));
        assertThat(json(editorNode(token, versionId, ids.get("a")).get("certificateNames")))
            .containsExactly(Map.entry("zh", "云岭茶舍 · 普洱证书"));
        // The node granting none keeps what the editor sends back, as before, and it is not its own name.
        assertThat(editorNode(token, versionId, ids.get("b")).get("certificateOwn")).isEqualTo(false);

        // Emptied: the achievement's name again.
        Map<String, Object> emptied = zhNode(ids.get("a"), null, "普洱", all(passed()));
        emptied.put("achievementId", achievement);
        emptied.put("certificateNames", zh(""));
        saveDraft(token, Map.of("treeId", tree.get("treeId"), "revision", saved.get("revision")), zh("茶山"),
            List.of(emptied, Map.of("nodeId", ids.get("b"), "name", zh("滇红"), "condition", all(passed()))),
            List.of());
        Map<String, Object> read = editorNode(token, versionId, ids.get("a"));
        assertThat(json(read.get("certificateNames"))).containsExactly(Map.entry("zh", "普洱茶入门"));
        assertThat(read.get("certificateOwn")).isEqualTo(false);
    }

    @Test
    void anAchievementsTranslationsKeepTheirOriginalsHashAndAStaleOneIsNotShown() {
        String sponsor = newSponsor(unique("s-s13bt"));
        String token = sponsorToken(sponsor);
        Map<String, Object> made = run(AchievementProcesses.SAVE, token, body("name", zh("普洱茶入门"),
            "description", zh("答对三套普洱题"), "translations", List.of(
                translation(null, "en", SkillTexts.NAME, "Pu'er Basics"),
                translation(null, "en", SkillTexts.DESCRIPTION, "Three Pu'er quizzes right"))));
        String id = String.valueOf(made.get("achievementId"));
        Map<String, Object> row = achievement(token, id);
        assertThat(json(row.get("name"))).containsEntry("zh", "普洱茶入门").containsEntry("en", "Pu'er Basics");
        assertThat(translationOf(row.get("translations"), "en", SkillTexts.DESCRIPTION))
            .containsEntry("hash", ContentLanguages.sourceHash("答对三套普洱题"));

        // The original changes (S13b writes the original whatever the page's language): English is out of date.
        Map<String, Object> changed = run(AchievementProcesses.SAVE, token, body("achievementId", id, "baseRevision",
            made.get("revision"), "name", json(row.get("name")), "description", zh("答对五套普洱题")));
        row = achievement(token, id);
        assertThat(json(row.get("description"))).containsExactly(Map.entry("zh", "答对五套普洱题"));
        assertThat(json(row.get("name"))).containsEntry("en", "Pu'er Basics");
        // "English不用改": the same text again is made from the present original, and shown again.
        run(AchievementProcesses.SAVE, token, body("achievementId", id, "baseRevision", changed.get("revision"),
            "name", json(row.get("name")), "description", json(row.get("description")), "translations",
            List.of(translation(null, "en", SkillTexts.DESCRIPTION, "Three Pu'er quizzes right"))));
        assertThat(json(achievement(token, id).get("description"))).containsEntry("en", "Three Pu'er quizzes right");
        // Another Sponsor's achievement is not found.
        String stranger = sponsorToken(newSponsor(unique("s-s13bt-other")));
        refused(AchievementProcesses.SAVE, stranger, body("achievementId", id, "name", zh("别人的"),
            "translations", List.of(translation(null, "en", SkillTexts.NAME, "Theirs"))), 404);
    }

    private Map<String, Object> achievement(String token, String id) {
        return items("qb.sponsor.achievements", token, Map.of("limit", 200)).stream()
            .filter(row -> id.equals(row.get("achievementId"))).findFirst().orElseThrow();
    }
}
