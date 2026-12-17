package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.achievement.AchievementProcesses;
import com.jabiz.quizbuks.content.ai.AiCodes;
import com.jabiz.quizbuks.content.ai.QbAi;
import com.jabiz.quizbuks.content.ai.SkillTranslateProcesses;
import com.jabiz.quizbuks.tree.SkillTexts;
import com.jabiz.quizbuks.tree.TreeProcesses;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Boards S13t, S13bt against the stub: 「AI 翻译这 N 处」 of a Sponsor's map or achievements asks the AI for the texts of
 * one language left to translate (or all), as candidates the page puts in the boxes; the job closes as used once the
 * Sponsor saved the ones they ticked. The Sponsor's own only, charged and limited as their other AI requests.
 */
class AiSkillTranslateIT extends AiItSupport {

    @BeforeEach
    void freshDay() {
        aiOn();
        advance(Duration.ofDays(1));
    }

    @Override
    Map<String, Object> apply(String token, String company) {
        return run("QB_SPONSOR_APPLY", token, body("displayName", "Owner of " + company, "company", company,
            "acceptTerms", true, "companyUntranslated", true, "language", "zh"));
    }

    private static Map<String, Object> zh(String text) {
        return Map.of("zh", text);
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> candidates(Object aiJobId) {
        Object stored = job(aiJobId).get("candidates");
        return stored == null ? List.of()
            : (List<Map<String, Object>>) JSON.readValue(stored.toString(), Map.class).get("translations");
    }

    /** A map of the Sponsor's with one node, its draft saved: {treeId, nodeId, revision}. */
    @SuppressWarnings("unchecked")
    private List<Object> map(String token) {
        Map<String, Object> tree = run(TreeProcesses.CREATE, token, body("ownerKind", "SPONSOR", "name",
            zh("茶客层级")));
        Map<String, Object> node = new LinkedHashMap<>();
        node.put("key", "n");
        node.put("name", zh("初级茶客"));
        node.put("description", zh("认识六大茶类"));
        node.put("condition", Map.of("op", "ALL", "items", List.of(Map.of("passed", true))));
        Map<String, Object> input = new LinkedHashMap<>();
        input.put("treeId", tree.get("treeId"));
        input.put("baseRevision", tree.get("revision"));
        input.put("name", zh("茶客层级"));
        input.put("nodes", List.of(node));
        input.put("translations", List.of(Map.of("language", "en", "field", SkillTexts.NAME,
            "text", "Tea Lover Tiers")));
        Map<String, Object> saved = run(TreeProcesses.SAVE, token, input);
        return List.of(tree.get("treeId"), ((Map<String, String>) saved.get("nodeIds")).get("n"),
            saved.get("revision"));
    }

    @Test
    void aMapsTextsLeftToTranslateAreAskedForAndTheJobClosesOnceUsed() {
        String sponsor = newSponsor(unique("s-s13t-ai"));
        String token = sponsorFull(sponsor);
        List<Object> map = map(token);
        Map<String, Object> ask = body("treeId", map.get(0), "language", "en", "aiNoticeVersionNo", noticeVersion());

        // The quote prices it without writing anything.
        Map<String, Object> quote = run(SkillTranslateProcesses.QUOTE, token, ask);
        assertThat(quote).isNotEmpty();
        assertThat(query("SELECT 1 FROM qb_ai_job WHERE sponsor_id = ?", sponsor)).isEmpty();

        Object aiJobId = run(SkillTranslateProcesses.REQUEST, token, ask).get("aiJobId");
        assertThat(job(aiJobId)).containsEntry("kind", QbAi.KIND_SKILL_TEXTS).containsEntry("quiz_id", null);
        runJobs();
        assertThat(job(aiJobId)).containsEntry("status", QbAi.READY);
        // Only what is left: not the map's name, translated already; never the original's language.
        assertThat(candidates(aiJobId)).extracting(c -> c.get("key"), c -> c.get("text")).containsExactly(
            org.assertj.core.groups.Tuple.tuple("node." + map.get(1) + ".name", "译:初级茶客"),
            org.assertj.core.groups.Tuple.tuple("node." + map.get(1) + ".description", "译:认识六大茶类"));
        assertThat(userText(sent().getLast())).contains("初级茶客").doesNotContain("Tea Lover Tiers");
        // The Sponsor's page reads it by its subject.
        assertThat(items("qb.sponsor.ai-skill-jobs", token, Map.of("params", Map.of("subject", "tree:" + map.get(0)),
            "limit", 5))).singleElement().satisfies(row -> assertThat(row).containsEntry("status", QbAi.READY));

        // Another Sponsor neither asks for this map nor closes the job.
        String other = sponsorFull(newSponsor(unique("s-s13t-ai-other")));
        refused(SkillTranslateProcesses.REQUEST, other, body("treeId", map.get(0), "language", "en",
            "aiNoticeVersionNo", noticeVersion()), 404);
        refused(SkillTranslateProcesses.ACCEPT, other, body("aiJobId", aiJobId, "used", 1), 404);
        assertThat(items("qb.sponsor.ai-skill-jobs", other, Map.of("params", Map.of("subject", "tree:" + map.get(0)),
            "limit", 5))).isEmpty();

        run(SkillTranslateProcesses.ACCEPT, token, body("aiJobId", aiJobId, "used", 2));
        assertThat(job(aiJobId)).containsEntry("status", QbAi.ACCEPTED);
        assertThat(job(aiJobId).get("candidates")).isNull();
    }

    @Test
    void theAchievementsTextsAreAskedForTogetherAndNothingLeftIsRefused() {
        String sponsor = newSponsor(unique("s-s13bt-ai"));
        String token = sponsorFull(sponsor);
        run(AchievementProcesses.SAVE, token, body("name", zh("普洱茶入门")));
        run(AchievementProcesses.SAVE, token, body("name", zh("老茶客"), "translations",
            List.of(Map.of("language", "ja", "field", SkillTexts.NAME, "text", "ベテラン"))));
        Object aiJobId = run(SkillTranslateProcesses.REQUEST, token, body("language", "ja", "aiNoticeVersionNo",
            noticeVersion())).get("aiJobId");
        runJobs();
        assertThat(candidates(aiJobId)).extracting(c -> c.get("text")).containsExactly("译:普洱茶入门");
        run(SkillTranslateProcesses.ACCEPT, token, body("aiJobId", aiJobId, "used", 0));

        // Into the original's language there is nothing to translate.
        assertThat(codes(refused(SkillTranslateProcesses.REQUEST, token, body("language", "zh",
            "aiNoticeVersionNo", noticeVersion()), 422))).contains(AiCodes.NOTHING_TO_TRANSLATE);
        // Not without the AI's permission.
        refused(SkillTranslateProcesses.REQUEST, taker(newTaker(unique("t-s13bt-ai"), "JP")), body("language", "en"),
            403);
    }
}
