package com.jabiz.quizbuks.achievement;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** Q118d: which attempts a rule counts, what they add up to, and whether the rule is met. */
class RecordRulesTest {

    private static final Instant DEC_1 = Instant.parse("2026-12-01T00:00:00Z");
    private static final RecordRule ANY = new RecordRule(1, null, null, null, null, null, null, null);

    private static RecordRules.Attempt attempt(String score, boolean passed, String status, String reward) {
        return new RecordRules.Attempt("owner", false, "t1", null, DEC_1.plusSeconds(60),
            score == null ? null : new BigDecimal(score), new BigDecimal("10"), passed, status,
            reward == null ? null : new BigDecimal(reward));
    }

    @Test
    void onlyFinishedScoredAnswersToTheOwnersOwnCount() {
        RecordRules.Attempt counted = attempt("7", true, null, null);
        assertThat(RecordRules.counts(counted, "owner", ANY)).isTrue();
        assertThat(RecordRules.counts(counted, "another", ANY)).as("another owner's").isFalse();
        assertThat(RecordRules.counts(counted, null, ANY)).isFalse();
        assertThat(RecordRules.counts(attempt(null, false, null, null), "owner", ANY)).as("not scored").isFalse();
        assertThat(RecordRules.counts(new RecordRules.Attempt("owner", true, "t1", null, DEC_1,
            BigDecimal.ONE, BigDecimal.TEN, true, null, null), "owner", ANY)).as("a survey").isFalse();
        assertThat(RecordRules.counts(new RecordRules.Attempt("owner", false, "t1", "sponsor", DEC_1,
            BigDecimal.ONE, BigDecimal.TEN, true, null, null), "owner", ANY)).as("for a Sponsor").isFalse();
        assertThat(RecordRules.counts(new RecordRules.Attempt("owner", false, "t1", null, null,
            BigDecimal.ONE, BigDecimal.TEN, true, null, null), "owner", ANY)).as("not submitted").isFalse();
        assertThat(RecordRules.counts(new RecordRules.Attempt("owner", false, "t1", null, DEC_1,
            BigDecimal.ZERO, BigDecimal.ZERO, true, null, null), "owner", ANY)).as("no full score").isFalse();
    }

    @Test
    void theScopeLimitsByMapAndTime() {
        RecordRules.Attempt onT1 = attempt("7", true, null, null);
        assertThat(RecordRules.counts(onT1, "owner", new RecordRule(1, null, null, null, null, null, "t1", null)))
            .isTrue();
        assertThat(RecordRules.counts(onT1, "owner", new RecordRule(1, null, null, null, null, null, "t2", null)))
            .isFalse();
        assertThat(RecordRules.counts(onT1, "owner", new RecordRule(1, null, null, null, null, null, null,
            DEC_1.plusSeconds(60)))).as("submitted at the start").isTrue();
        assertThat(RecordRules.counts(onT1, "owner", new RecordRule(1, null, null, null, null, null, null,
            DEC_1.plusSeconds(61)))).as("before it").isFalse();
    }

    @Test
    void theTallyAddsUpWhatCounts() {
        List<RecordRules.Attempt> attempts = List.of(attempt("10", true, "PAID", "30"),
            attempt("5", false, null, null), attempt("8", true, "PENDING", "20"), attempt("9", true, "REDEEM", "5"),
            new RecordRules.Attempt("other", false, "t1", null, DEC_1, BigDecimal.TEN, BigDecimal.TEN, true, "PAID",
                new BigDecimal("1000")));
        RecordRules.Tally tally = RecordRules.tally(attempts, "owner", ANY);
        assertThat(tally.finished()).isEqualTo(4);
        assertThat(tally.passed()).isEqualTo(3);
        assertThat(tally.perfect()).isEqualTo(1);
        assertThat(tally.percentSum()).isEqualByComparingTo("320");
        assertThat(tally.average()).isEqualTo(80);
        assertThat(tally.kudos()).as("a pending reward is not got yet").isEqualByComparingTo("35");
        assertThat(RecordRules.Tally.NONE.average()).isZero();
    }

    @Test
    void theAverageRoundsDown() {
        RecordRules.Tally tally = RecordRules.tally(List.of(attempt("10", true, null, null),
            attempt("7", true, null, null), attempt("6", true, null, null)), "owner", ANY);
        assertThat(tally.average()).as("230 / 3").isEqualTo(76);
    }

    @Test
    void progressListsEachItemAndTheRuleIsMetWhenAllAre() {
        RecordRule rule = new RecordRule(3, 2, 1, 80, 3, new BigDecimal("50"), null, null);
        RecordRules.Tally tally = new RecordRules.Tally(3, 2, 0, new BigDecimal("255"), new BigDecimal("50"));
        assertThat(RecordRules.progress(rule, tally)).containsExactly(
            new RecordRules.Item(RecordRule.FINISHED, 3, 3), new RecordRules.Item(RecordRule.PASSED, 2, 2),
            new RecordRules.Item(RecordRule.PERFECT, 0, 1), new RecordRules.Item(RecordRule.AVERAGE_MIN, 3, 3),
            new RecordRules.Item(RecordRule.AVERAGE_PERCENT, 85, 80), new RecordRules.Item(RecordRule.KUDOS, 50, 50));
        assertThat(RecordRules.met(rule, tally)).isFalse();
        assertThat(RecordRules.met(rule, new RecordRules.Tally(3, 2, 1, new BigDecimal("255"),
            new BigDecimal("50")))).isTrue();
    }

    @Test
    void anAverageNeedsItsAttempts() {
        RecordRule rule = new RecordRule(null, null, null, 80, 5, null, null, null);
        assertThat(RecordRules.met(rule, new RecordRules.Tally(4, 4, 4, new BigDecimal("400"), BigDecimal.ZERO)))
            .isFalse();
        assertThat(RecordRules.met(rule, new RecordRules.Tally(5, 5, 5, new BigDecimal("500"), BigDecimal.ZERO)))
            .isTrue();
        assertThat(RecordRules.progress(rule, RecordRules.Tally.NONE)).contains(
            new RecordRules.Item(RecordRule.AVERAGE_PERCENT, 0, 80));
    }

    @Test
    void theOfficialRulesCountEveryPublisherSinceBecomingAScholar() {
        // The levels (the requester, 2026-12-13): any Sponsor's quiz counts, and only once one is a scholar.
        RecordRule everyone = RecordRule.parse(java.util.Map.of("passed", 1, "allPublishers", true));
        RecordRule sinceScholar = RecordRule.parse(java.util.Map.of("passed", 1, "allPublishers", true,
            "sinceScholar", true));
        RecordRules.Attempt anothers = new RecordRules.Attempt("another", false, null, null, DEC_1.plusSeconds(60),
            BigDecimal.ONE, BigDecimal.TEN, true, null, null);
        assertThat(RecordRules.counts(anothers, "official", ANY)).as("another publisher's, own rule").isFalse();
        assertThat(RecordRules.counts(anothers, "official", everyone)).isTrue();
        assertThat(RecordRules.counts(anothers, "official", sinceScholar, null)).as("not a scholar").isFalse();
        assertThat(RecordRules.counts(anothers, "official", sinceScholar, DEC_1)).isTrue();
        assertThat(RecordRules.counts(anothers, "official", sinceScholar, DEC_1.plusSeconds(61)))
            .as("before becoming one").isFalse();
        assertThat(RecordRules.tally(List.of(anothers, attempt("7", true, null, null)), "official", sinceScholar,
            DEC_1).passed()).isEqualTo(2);
    }
}
