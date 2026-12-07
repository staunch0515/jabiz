package com.jabiz.quizbuks.audience;

import com.jabiz.quizbuks.audience.AudienceMatch.ConditionRow;
import com.jabiz.quizbuks.audience.AudienceMatch.ProfileRow;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class AudienceMatchTest {

    private static final int YEAR = 2026;

    @Test
    void noConditionMatchesEverybody() {
        assertThat(AudienceMatch.matches(List.of(), List.of(), YEAR)).isTrue();
    }

    @Test
    void anyOptionOfACriterionIsEnough() {
        List<ConditionRow> conditions = List.of(new ConditionRow("gender", "FEMALE", null, null),
            new ConditionRow("gender", "OTHER", null, null));
        assertThat(AudienceMatch.matches(conditions, List.of(new ProfileRow("gender", "OTHER", null)), YEAR)).isTrue();
        assertThat(AudienceMatch.matches(conditions, List.of(new ProfileRow("gender", "MALE", null)), YEAR)).isFalse();
    }

    @Test
    void everyCriterionMustHold() {
        List<ConditionRow> conditions = List.of(new ConditionRow("gender", "FEMALE", null, null),
            new ConditionRow("interest", "FOOD", null, null));
        List<ProfileRow> both = List.of(new ProfileRow("gender", "FEMALE", null),
            new ProfileRow("interest", "TRAVEL", null), new ProfileRow("interest", "FOOD", null));
        assertThat(AudienceMatch.matches(conditions, both, YEAR)).isTrue();
        assertThat(AudienceMatch.matches(conditions, both.subList(0, 2), YEAR)).isFalse();
    }

    @Test
    void anUnansweredCriterionDoesNotHold() {
        assertThat(AudienceMatch.matches(List.of(new ConditionRow("occupation", "STUDENT", null, null)), List.of(),
            YEAR)).isFalse();
    }

    @Test
    void anAgeIsTheYearsSinceTheBirthYearWithItsBoundsIncluded() {
        List<ConditionRow> twenties = List.of(new ConditionRow("age", null, 20, 29));
        assertThat(AudienceMatch.matches(twenties, List.of(new ProfileRow("age", null, 2006)), YEAR)).isTrue();
        assertThat(AudienceMatch.matches(twenties, List.of(new ProfileRow("age", null, 1997)), YEAR)).isTrue();
        assertThat(AudienceMatch.matches(twenties, List.of(new ProfileRow("age", null, 2007)), YEAR)).isFalse();
        assertThat(AudienceMatch.matches(twenties, List.of(new ProfileRow("age", null, 1996)), YEAR)).isFalse();
        // The same birth year is a year older a year later.
        assertThat(AudienceMatch.matches(twenties, List.of(new ProfileRow("age", null, 1997)), YEAR + 1)).isFalse();
    }

    @Test
    void q119rMonthsSinceReadsTheMonthNumberAtTheMonth() {
        // Became a scholar in 2026-06: in 2026-12 that is 6 months.
        int june = AudienceCriterion.monthNumber(java.time.YearMonth.of(2026, 6));
        List<ConditionRow> atLeastSix = List.of(new ConditionRow("tenure", null, 6, AudienceCriteria.MAX_TENURE_MONTHS));
        List<ProfileRow> taker = List.of(new ProfileRow("tenure", null, june));
        assertThat(AudienceMatch.matches(atLeastSix, taker, java.time.YearMonth.of(2026, 12))).isTrue();
        assertThat(AudienceMatch.matches(atLeastSix, taker, java.time.YearMonth.of(2026, 11))).isFalse();
        // Across a year.
        assertThat(AudienceMatch.matches(List.of(new ConditionRow("tenure", null, 7, 7)), taker,
            java.time.YearMonth.of(2027, 1))).isTrue();
        // Past the top (120 months): counts as 120, so 「至少 N」 (N to 120) keeps holding.
        assertThat(AudienceMatch.matches(atLeastSix, taker, java.time.YearMonth.of(2040, 1))).isTrue();
        assertThat(AudienceMatch.matches(List.of(new ConditionRow("tenure", null, 120, 120)), taker,
            java.time.YearMonth.of(2040, 1))).isTrue();
    }
}
