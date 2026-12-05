package com.jabiz.quizbuks.it;

import com.jabiz.job.JobDefinition;
import com.jabiz.quizbuks.achievement.AchievementCodes;
import com.jabiz.quizbuks.achievement.AchievementProcesses;
import com.jabiz.quizbuks.achievement.AchievementReawards;
import com.jabiz.quizbuks.achievement.RecordRule;
import com.jabiz.quizbuks.achievement.RecordRules;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/** Q118d-2 (A): "judge now" judges everyone who answered against the rule at once; the editor's preview. */
class AchievementReawardIT extends NodeCertificateItSupport {

    private static final JsonMapper JSON = JsonMapper.builder().build();

    @Autowired
    @Qualifier("qbAchievementReawardJob")
    JobDefinition<AchievementReawards.ItemInput> reawardJob;

    private String ruled(String token, String name, Map<String, Object> rule) {
        Map<String, Object> input = new LinkedHashMap<>();
        input.put("name", Map.of("en", name));
        if (rule != null) {
            input.put("recordRule", rule);
        }
        return (String) run(AchievementProcesses.SAVE, token, input).get("achievementId");
    }

    private void runJob() {
        execute("UPDATE jabiz_shedlock SET lock_until = locked_at");
        jobRunner.execute(reawardJob, clock.instant());
    }

    private static List<Map<String, Object>> awardRows(String achievementId) {
        return query("SELECT subject_id FROM qb_achievement_award_version WHERE achievement_id = ?", achievementId);
    }

    @Test
    @SuppressWarnings("unchecked")
    void judgingNowGivesItToEveryoneWhoMeetsTheRuleAndTellsTheOwner() throws Exception {
        String owner = newSponsor(unique("s-q118d2-reaward"));
        credit(owner, 10_000);
        String token = sponsorToken(owner);
        String twice = ruled(token, "Twice", Map.of("finished", 2));
        String keen = newTaker(unique("t-q118d2-keen"), "JP");
        String once = newTaker(unique("t-q118d2-once"), "JP");
        play(keen, livePublication(owner, unique("Q118d-2 a")), true, false);
        play(keen, livePublication(owner, unique("Q118d-2 b")), true, true);
        play(once, livePublication(owner, unique("Q118d-2 c")), false, false);
        assertThat(awardRows(twice)).isEmpty();

        // The preview counts as the rule would: two answered, one meets it, nobody holds it yet.
        Map<String, Object> preview = only(items("qb.sponsor.achievement-rule-preview", token, Map.of("params",
            Map.of("finished", 2, "achievementId", twice))));
        assertThat(((Number) preview.get("answered")).intValue()).isEqualTo(2);
        assertThat(((Number) preview.get("meeting")).intValue()).isEqualTo(1);
        assertThat(((Number) preview.get("holding")).intValue()).isZero();
        assertThat(RecordRules.met(RecordRule.parse(Map.of("finished", 2)),
            new RecordRules.Tally(2, 0, 1, new BigDecimal("150"), BigDecimal.ZERO))).isTrue();
        Map<String, Object> perfect = only(items("qb.sponsor.achievement-rule-preview", token, Map.of("params",
            Map.of("perfect", 1, "averagePercent", 90, "averageMin", 1))));
        assertThat(((Number) perfect.get("meeting")).intValue()).isZero();

        Map<String, Object> started = run(AchievementReawards.REAWARD, token, body("achievementId", twice));
        assertThat(started).containsEntry("status", "RUNNING");
        assertThat(codes(refused(AchievementReawards.REAWARD, token, body("achievementId", twice), 422)))
            .containsExactly(AchievementCodes.REAWARD_RUNNING);

        // One run judges each person, the next sees nobody left and finishes.
        runJob();
        assertThat(awardRows(twice)).extracting(row -> row.get("subject_id")).containsExactly(keen);
        assertThat(query("SELECT subject_id, awarded FROM qb_achievement_reaward_item WHERE reaward_id = ?",
            started.get("reawardId"))).hasSize(2);
        runJob();
        Map<String, Object> done = only(query("SELECT * FROM qb_achievement_reaward WHERE reaward_id = ?",
            started.get("reawardId")));
        assertThat(done).containsEntry("status", "DONE");
        assertThat(((Number) done.get("judged")).intValue()).isEqualTo(2);
        assertThat(((Number) done.get("awarded")).intValue()).isEqualTo(1);
        deliverEvents();
        assertThat(query("SELECT kind FROM qb_message WHERE recipient_id = ?", owner))
            .extracting(row -> row.get("kind")).contains("ACHIEVEMENT_REAWARD_DONE");
        // The editor's list shows the run and who holds it now.
        Map<String, Object> row = items("qb.sponsor.achievements", token, Map.of("limit", 100)).stream()
            .filter(item -> twice.equals(item.get("achievementId"))).findFirst().orElseThrow();
        assertThat(((Number) row.get("holders")).intValue()).isEqualTo(1);
        Map<String, Object> reaward = JSON.readValue(String.valueOf(row.get("reaward")), Map.class);
        assertThat(reaward).containsEntry("status", "DONE");
        assertThat(((Number) reaward.get("awarded")).intValue()).isEqualTo(1);
        assertThat(((Number) only(items("qb.sponsor.achievement-rule-preview", token, Map.of("params",
            Map.of("finished", 2, "achievementId", twice)))).get("holding")).intValue()).isEqualTo(1);

        // A finished run may be followed by another; the job judging nobody new gives nothing more.
        Map<String, Object> again = run(AchievementReawards.REAWARD, token, body("achievementId", twice));
        runJob();
        runJob();
        assertThat(only(query("SELECT status FROM qb_achievement_reaward WHERE reaward_id = ?",
            again.get("reawardId")))).containsEntry("status", "DONE");
        assertThat(awardRows(twice)).hasSize(1);
    }

    @Test
    void onlyTheOwnersAchievementInUseWithARuleIsJudged() {
        String owner = newSponsor(unique("s-q118d2-norule"));
        String token = sponsorToken(owner);
        String plain = ruled(token, "No rule", null);
        assertThat(codes(refused(AchievementReawards.REAWARD, token, body("achievementId", plain), 422)))
            .containsExactly(AchievementCodes.REAWARD_NO_RULE);
        String other = newSponsor(unique("s-q118d2-other"));
        String theirs = ruled(sponsorToken(other), "Theirs", Map.of("finished", 1));
        refused(AchievementReawards.REAWARD, token, body("achievementId", theirs), 404);
        // Their preview never counts another's: the caller has answered nothing.
        assertThat(((Number) only(items("qb.sponsor.achievement-rule-preview", token, Map.of("params",
            Map.of("finished", 1, "achievementId", theirs)))).get("answered")).intValue()).isZero();
    }
}
