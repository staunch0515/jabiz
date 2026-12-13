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
        Map<String, Object> near = items("qb.app.achievements", taker(taker), Map.of("params", Map.of("held", false),
            "limit", 100)).stream().filter(row -> regular.equals(row.get("achievementId"))).findFirst().orElseThrow();
        assertThat(near).containsEntry("source", "RECORD").containsEntry("held", false);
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
        assertThat(items("qb.app.achievements", taker(taker), Map.of("params", Map.of("held", true), "limit", 100)))
            .anySatisfy(row -> assertThat(row).containsEntry("achievementId", regular).containsEntry("held", true)
                .containsEntry("source", "RECORD").containsEntry("certificateId",
                    String.valueOf(certificate.get("certificate_id"))));
        assertThat(items("qb.app.achievements", taker(taker), Map.of("params", Map.of("held", false), "limit", 100)))
            .noneSatisfy(row -> assertThat(row).containsEntry("achievementId", regular));
        assertThat(items("qb.app.sponsor-achievements", taker(taker), Map.of("params", Map.of("sponsorId", owner),
            "limit", 100))).anySatisfy(row -> assertThat(row).containsEntry("achievementId", regular)
                .containsEntry("held", true));
        assertThat(evaluate(taker).recordAwards()).isEmpty();
        deliverEvents();
        assertThat(awardRows(taker, regular)).hasSize(1);
        assertThat(query("SELECT 1 FROM qb_certificate WHERE user_id = ? AND source = 'RECORD'", taker)).hasSize(1);
        // The award tables are only inserted into.
        for (String table : List.of("qb_achievement_award_version", "qb_achievement_award_revocation_version")) {
            assertThat(query("SELECT coalesce(n_tup_upd, 0) + coalesce(n_tup_del, 0) AS changed "
                + "FROM pg_stat_user_tables WHERE schemaname = current_schema() AND relname = ?", table))
                .as(table).singleElement()
                .satisfies(row -> assertThat(((Number) row.get("changed")).longValue()).as(table).isZero());
        }
    }

    @Test
    void aRuleFromATimeCountsTheAnswersSinceThenOnly() {
        String owner = newSponsor(unique("s-q118d-since"));
        credit(owner, 10_000);
        String token = sponsorToken(owner);
        String later = ruled(token, "From tomorrow", Map.of("finished", 1,
            "since", clock.instant().plus(java.time.Duration.ofDays(1)).toString()));
        String now = ruled(token, "From now", Map.of("finished", 1, "since", clock.instant().toString()));
        String taker = newTaker(unique("t-q118d-since"), "JP");
        play(taker, livePublication(owner, unique("Q118d since")), true, true);
        assertThat(evaluate(taker).recordAwards()).containsExactly(now);
        assertThat(awardRows(taker, later)).isEmpty();
        // The two rules count apart: each scope its own tally.
        assertThat(tallies(taker, owner)).hasSize(2);
    }

    @Test
    @SuppressWarnings("unchecked")
    void gettingItLightsTheNodesThatAskForIt() {
        String owner = newSponsor(unique("s-q118d-cascade"));
        credit(owner, 10_000);
        String token = sponsorToken(owner);
        String regular = ruled(token, "Regular", Map.of("finished", 1));
        Map<String, Object> tree = run(com.jabiz.quizbuks.tree.TreeProcesses.CREATE, token, body("ownerKind",
            "SPONSOR", "name", name("Regulars")));
        Map<String, Object> saved = save(token, tree, List.of(node(null, "tier", "Regulars' tier",
            all(Map.of("achievement", regular)))));
        assertThat((List<?>) saved.get("problems")).isEmpty();
        decide(platformOperatorMember(), submit(token, saved).get("approvalRequestId"), "APPROVE", null);
        String tierId = ((Map<String, String>) saved.get("nodeIds")).get("tier");
        String taker = newTaker(unique("t-q118d-cascade"), "JP");

        play(taker, livePublication(owner, unique("Q118d cascade")), true, false);
        assertThat(evaluate(taker).recordAwards()).containsExactly(regular);
        deliverEvents();
        deliverEvents();
        assertThat(lits(taker, "USER")).extracting(row -> row.get("node_id")).contains(tierId);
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
    void anAverageThatFallsLaterDoesNotTakeTheAchievementBack() throws Exception {
        String owner = newSponsor(unique("s-q118d-avg"));
        credit(owner, 10_000);
        String token = sponsorToken(owner);
        String sharp = ruled(token, "Sharp", Map.of("averagePercent", 80, "averageMin", 2));
        String taker = newTaker(unique("t-q118d-avg"), "JP");
        play(taker, livePublication(owner, unique("Q118d avg 1")), true, true);
        play(taker, livePublication(owner, unique("Q118d avg 2")), true, true);
        assertThat(evaluate(taker).recordAwards()).containsExactly(sharp);

        // A third answer with nothing right takes the average below 80: the rule is no longer met, the award stands.
        play(taker, livePublication(owner, unique("Q118d avg 3")), false, false);
        assertThat(evaluate(taker).recordAwards()).isEmpty();
        Map<String, Object> tally = only(tallies(taker, owner));
        assertThat(((Number) tally.get("finished")).intValue()).isEqualTo(3);
        assertThat(RecordRules.met(RecordRule.parse(Map.of("averagePercent", 80, "averageMin", 2)),
            new RecordRules.Tally(3, 2, 2, new BigDecimal("200"), BigDecimal.ZERO))).isFalse();
        assertThat(awardRows(taker, sharp)).singleElement();
        assertThat(query("SELECT 1 FROM qb_achievement_award_revocation_version WHERE subject_id = ?", taker)).isEmpty();
        assertThat(TreeLights.held(awards("USER", taker), revokedAwards("USER", taker))).contains(sharp);
        assertThat(items("qb.app.achievements", taker(taker), Map.of("params", Map.of("held", true), "limit", 100)))
            .anySatisfy(row -> assertThat(row).containsEntry("achievementId", sharp).containsEntry("held", true));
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

    @Test
    void theOfficialLevelsCountEveryPublisherSinceBecomingAScholarAndAConditionOnlyOneIsNeverShown() {
        // The requester, 2026-12-13: "初次合格" with its certificate, and the levels' helpers (conditionOnly) that
        // only the map's conditions read: awarded, but listed nowhere and with no certificate.
        String official = newSponsor(unique("s-levels-official"));
        setControlledParam(com.jabiz.quizbuks.setup.QbParams.ACHIEVEMENT_OFFICIAL_OWNER, official,
            com.jabiz.quizbuks.setup.QbParams.ACHIEVEMENT_OFFICIAL_OWNER_KIND);
        String token = sponsorToken(official);
        String first = ruled(token, "First pass", Map.of("passed", 1, "allPublishers", true, "sinceScholar", true));
        String level = ruled(token, "Two passes", Map.of("passed", 2, "allPublishers", true, "sinceScholar", true,
            "conditionOnly", true));
        // Only the official Sponsor's rules may count others' publications.
        String other = newSponsor(unique("s-levels-other"));
        credit(other, 10_000);
        Map<String, Object> input = new LinkedHashMap<>();
        input.put("name", Map.of("en", "Everyone's"));
        input.put("recordRule", Map.of("passed", 1, "allPublishers", true));
        assertThat(codes(refused(AchievementProcesses.SAVE, sponsorToken(other), input, 422)))
            .contains(AchievementCodes.RULE_OFFICIAL);

        Gate gate = gate();
        nameGate(com.jabiz.quizbuks.setup.QbParams.TREE_GATE_SCHOLAR, gate);
        String taker = newTaker(unique("t-levels"), "JP");
        // The pass that makes one a scholar does not count.
        light(gate, taker);
        evaluate(taker);
        assertThat(awardRows(taker, first)).isEmpty();
        assertThat(tallies(taker, official)).allSatisfy(row ->
            assertThat(((Number) row.get("passed")).intValue()).isZero());

        // Another Sponsor's quiz counts for the official Sponsor's rules.
        play(taker, livePublication(other, unique("Levels one")), true, true);
        evaluate(taker);
        assertThat(awardRows(taker, first)).hasSize(1);
        assertThat(awardRows(taker, level)).isEmpty();
        play(taker, livePublication(other, unique("Levels two")), true, true);
        evaluate(taker);
        assertThat(awardRows(taker, level)).hasSize(1);
        assertThat(only(tallies(taker, official))).containsEntry("scope_key", "all|scholar");
        deliverEvents();

        // A certificate for "First pass" only.
        assertThat(query("SELECT achievement_id FROM qb_certificate WHERE user_id = ? AND source = 'RECORD'", taker))
            .extracting(row -> String.valueOf(row.get("achievement_id"))).containsExactly(first);
        // Held, yet listed nowhere: neither the App's achievements nor the Sponsor's page.
        for (boolean held : List.of(true, false)) {
            assertThat(items("qb.app.achievements", taker(taker), Map.of("params", Map.of("held", held), "limit",
                100))).noneSatisfy(row -> assertThat(row).containsEntry("achievementId", level));
        }
        assertThat(items("qb.app.achievements", taker(taker), Map.of("params", Map.of("held", true), "limit", 100)))
            .anySatisfy(row -> assertThat(row).containsEntry("achievementId", first));
        assertThat(items("qb.app.sponsor-achievements", taker(taker), Map.of("params", Map.of("sponsorId", official),
            "limit", 100))).extracting(row -> row.get("achievementId")).contains(first).doesNotContain(level);
    }
}
