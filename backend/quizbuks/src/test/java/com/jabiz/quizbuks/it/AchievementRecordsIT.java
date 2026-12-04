package com.jabiz.quizbuks.it;

import com.jabiz.job.JobDefinition;
import com.jabiz.quizbuks.achievement.AchievementCodes;
import com.jabiz.quizbuks.achievement.AchievementProcesses;
import com.jabiz.quizbuks.achievement.AchievementRecords;
import com.jabiz.quizbuks.achievement.RecordRule;
import com.jabiz.quizbuks.achievement.RecordRules;
import com.jabiz.quizbuks.tree.TreeLights;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/** Q118d: achievements got from the answers to the owner's publications (a rule on the record). */
class AchievementRecordsIT extends NodeCertificateItSupport {

    private static final JsonMapper JSON = JsonMapper.builder().build();

    @Autowired
    @Qualifier("qbAchievementRecordsJob")
    JobDefinition<AchievementRecords.EvaluateInput> recordsJob;

    private String ruled(String token, String name, Map<String, Object> rule) {
        Map<String, Object> input = new LinkedHashMap<>();
        input.put("name", Map.of("en", name));
        input.put("recordRule", rule);
        Map<String, Object> saved = run(AchievementProcesses.SAVE, token, input);
        assertThat(saved).containsEntry("status", "ACTIVE");
        return (String) saved.get("achievementId");
    }

    private AchievementRecords.EvaluateOutput evaluate(String taker) {
        return (AchievementRecords.EvaluateOutput) systemRun(AchievementRecords.EVALUATE,
            body("subjectKind", "USER", "subjectId", taker));
    }

    private static List<Map<String, Object>> awardRows(String taker, String achievementId) {
        return query("SELECT * FROM qb_achievement_award_version WHERE subject_kind = 'USER' AND subject_id = ? "
            + "AND achievement_id = ?", taker, achievementId);
    }

    private static List<Map<String, Object>> tallies(String taker, String owner) {
        return query("SELECT * FROM qb_achievement_tally WHERE user_id = ? AND owner_id = ?", taker, owner);
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> json(Object text) throws Exception {
        return JSON.readValue(String.valueOf(text), List.class);
    }

    @Test
    void theAnswersToTheOwnersPublicationsEarnTheAchievementOnceWithItsCertificate() throws Exception {
        String owner = newSponsor(unique("s-q118d-owner"));
        credit(owner, 10_000);
        String token = sponsorToken(owner);
        String regular = ruled(token, "Regular", Map.of("finished", 2, "perfect", 1));
        String first = livePublication(owner, unique("Q118d first"));
        String second = livePublication(owner, unique("Q118d second"));
        // Another owner's publication never counts for this owner's rule.
        String another = newSponsor(unique("s-q118d-else"));
        credit(another, 10_000);
        String elsewhere = livePublication(another, unique("Q118d else"));
        String taker = newTaker(unique("t-q118d"), "JP");

        play(taker, first, true, true);
        play(taker, elsewhere, true, true);
        assertThat(evaluate(taker).recordAwards()).isEmpty();
        assertThat(awardRows(taker, regular)).isEmpty();
        Map<String, Object> tally = only(tallies(taker, owner));
        assertThat(((Number) tally.get("finished")).intValue()).isEqualTo(1);
        assertThat(((Number) tally.get("perfect")).intValue()).isEqualTo(1);
        assertThat(tally.get("scope_key")).isEqualTo("");

        // Halfway: the App's progress row says what is done of what is needed, as the Java rule does.
        Map<String, Object> near = items("qb.app.achievement-progress", taker(taker), Map.of("limit", 100))
            .stream().filter(row -> regular.equals(row.get("achievementId"))).findFirst().orElseThrow();
        List<Map<String, Object>> progress = json(near.get("progress"));
        assertThat(progress).extracting(item -> item.get("item"), item -> ((Number) item.get("done")).longValue(),
            item -> ((Number) item.get("need")).longValue()).containsExactly(
                org.assertj.core.groups.Tuple.tuple(RecordRule.FINISHED, 1L, 2L),
                org.assertj.core.groups.Tuple.tuple(RecordRule.PERFECT, 1L, 1L));
        assertThat(RecordRules.progress(RecordRule.parse(Map.of("finished", 2, "perfect", 1)),
            new RecordRules.Tally(1, 1, 1, new BigDecimal("100"), BigDecimal.ZERO)))
            .extracting(RecordRules.Item::item, RecordRules.Item::done, RecordRules.Item::need)
            .containsExactly(org.assertj.core.groups.Tuple.tuple(RecordRule.FINISHED, 1L, 2L),
                org.assertj.core.groups.Tuple.tuple(RecordRule.PERFECT, 1L, 1L));

        // The second answer meets the rule: one RECORD award, with what was counted, and its certificate.
        play(taker, second, true, false);
        assertThat(evaluate(taker).recordAwards()).containsExactly(regular);
        Map<String, Object> award = only(awardRows(taker, regular));
        assertThat(award).containsEntry("source", "RECORD").containsEntry("owner_id", owner);
        assertThat(String.valueOf(award.get("basis"))).contains("\"finished\":2");
        deliverEvents();
        Map<String, Object> certificate = only(query("SELECT * FROM qb_certificate WHERE user_id = ? "
            + "AND source = 'RECORD'", taker));
        assertThat(certificate).containsEntry("achievement_id", regular)
            .containsEntry("award_id", String.valueOf(award.get("award_id")));
        assertThat(String.valueOf(certificate.get("certificate_names"))).contains("Regular");

        // Held: the Java rule, the App's list and the progress agree; a run again gets nothing more.
        assertThat(TreeLights.held(awards("USER", taker), revokedAwards("USER", taker))).contains(regular);
        assertThat(items("qb.app.achievements", taker(taker), Map.of("limit", 100)))
            .anySatisfy(row -> assertThat(row).containsEntry("achievementId", regular)
                .containsEntry("source", "RECORD"));
        assertThat(items("qb.app.achievement-progress", taker(taker), Map.of("limit", 100)))
            .noneSatisfy(row -> assertThat(row).containsEntry("achievementId", regular));
        assertThat(items("qb.app.sponsor-achievements", taker(taker), Map.of("params", Map.of("sponsorId", owner),
            "limit", 100))).anySatisfy(row -> assertThat(row).containsEntry("achievementId", regular)
                .containsEntry("held", true));
        assertThat(evaluate(taker).recordAwards()).isEmpty();
        deliverEvents();
        assertThat(awardRows(taker, regular)).hasSize(1);
        assertThat(query("SELECT 1 FROM qb_certificate WHERE user_id = ? AND source = 'RECORD'", taker)).hasSize(1);
    }

    @Test
    void theMinuteJobFindsWhoAnsweredLately() {
        String owner = newSponsor(unique("s-q118d-job"));
        credit(owner, 10_000);
        String token = sponsorToken(owner);
        String once = ruled(token, "First answer", Map.of("finished", 1));
        String taker = newTaker(unique("t-q118d-job"), "JP");
        play(taker, livePublication(owner, unique("Q118d job")), true, false);

        execute("UPDATE jabiz_shedlock SET lock_until = locked_at");
        jobRunner.execute(recordsJob, clock.instant().plusSeconds(30));
        assertThat(awardRows(taker, once)).singleElement().satisfies(row -> assertThat(row)
            .containsEntry("source", "RECORD"));
    }

    @Test
    void aRuleIsCheckedWhenSavedAndAChangeBumpsItsRevision() {
        String owner = newSponsor(unique("s-q118d-save"));
        String token = sponsorToken(owner);
        assertThat(codes(refused(AchievementProcesses.SAVE, token, body("name", Map.of("en", "Bad"),
            "recordRule", Map.of("finished", 0)), 422))).contains(AchievementCodes.RULE_INVALID);
        assertThat(codes(refused(AchievementProcesses.SAVE, token, body("name", Map.of("en", "Not mine"),
            "recordRule", Map.of("finished", 1, "treeId", "no-such-map")), 422))).contains(AchievementCodes.RULE_TREE);
        String id = ruled(token, "Five", Map.of("finished", 5));
        assertThat(((Number) query("SELECT rule_revision FROM qb_achievement WHERE achievement_id = ?", id)
            .getFirst().get("rule_revision")).intValue()).isEqualTo(1);
        Map<String, Object> changed = new LinkedHashMap<>();
        changed.put("achievementId", id);
        changed.put("name", Map.of("en", "Six"));
        changed.put("recordRule", Map.of("finished", 6));
        run(AchievementProcesses.SAVE, token, changed);
        assertThat(((Number) query("SELECT rule_revision FROM qb_achievement WHERE achievement_id = ?", id)
            .getFirst().get("rule_revision")).intValue()).isEqualTo(2);
        // Only the name: the rule stays, and so does its revision.
        run(AchievementProcesses.SAVE, token, body("achievementId", id, "name", Map.of("en", "Six times")));
        Map<String, Object> row = query("SELECT record_rule, rule_revision FROM qb_achievement WHERE achievement_id = ?",
            id).getFirst();
        assertThat(String.valueOf(row.get("record_rule"))).contains("6");
        assertThat(((Number) row.get("rule_revision")).intValue()).isEqualTo(2);
    }
}
