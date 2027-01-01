package com.jabiz.quizbuks.audience;

import com.jabiz.entity.Violation;
import com.jabiz.quizbuks.audience.AudienceCriteria.AnswerInput;
import com.jabiz.quizbuks.audience.AudienceCriteria.ConditionInput;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class AudienceCriteriaTest {

    @Test
    void validConditionsHaveNoProblem() {
        assertThat(AudienceCriteria.conditionProblems(List.of(
            new ConditionInput("gender", List.of("FEMALE", "NO_ANSWER"), null, null),
            new ConditionInput("age", null, 20, 39),
            new ConditionInput("interest", List.of("FOOD", "TRAVEL"), null, null)))).isEmpty();
        assertThat(AudienceCriteria.conditionProblems(List.of())).isEmpty();
    }

    @Test
    void everyProblemOfTheConditionsAtOnceWithItsPath() {
        List<Violation> problems = AudienceCriteria.conditionProblems(List.of(
            new ConditionInput("religion", List.of("X"), null, null),
            new ConditionInput("gender", List.of(), null, null),
            new ConditionInput("occupation", List.of("ASTRONAUT"), null, null),
            new ConditionInput("age", null, 20, null),
            new ConditionInput("occupation", List.of("STUDENT"), null, null)));
        assertThat(problems).extracting(Violation::field, Violation::ruleCode).contains(
            org.assertj.core.groups.Tuple.tuple("criteria[0].key", AudienceCodes.UNKNOWN),
            org.assertj.core.groups.Tuple.tuple("criteria[1].options", AudienceCodes.OPTIONS_REQUIRED),
            org.assertj.core.groups.Tuple.tuple("criteria[2].options", AudienceCodes.OPTION),
            org.assertj.core.groups.Tuple.tuple("criteria[3].min", AudienceCodes.RANGE_REQUIRED),
            org.assertj.core.groups.Tuple.tuple("criteria[4].key", AudienceCodes.REPEATED));
    }

    @Test
    void aRangeStaysWithinTheCriterionLowestFirst() {
        assertThat(AudienceCriteria.conditionProblems(List.of(new ConditionInput("age", null, 12, 30))))
            .extracting(Violation::ruleCode).containsExactly(AudienceCodes.RANGE);
        assertThat(AudienceCriteria.conditionProblems(List.of(new ConditionInput("age", null, 40, 30))))
            .extracting(Violation::ruleCode).containsExactly(AudienceCodes.RANGE);
        assertThat(AudienceCriteria.conditionProblems(List.of(new ConditionInput("age", null, 13, 100)))).isEmpty();
    }

    @Test
    void validAnswersHaveNoProblem() {
        assertThat(AudienceCriteria.answerProblems(List.of(
            new AnswerInput("gender", List.of("NO_ANSWER"), null),
            new AnswerInput("age", null, 1990),
            new AnswerInput("interest", List.of("FOOD", "PETS"), null)), 2026)).isEmpty();
    }

    @Test
    void anAnswerTakesOneOptionUnlessMultipleAndABirthYearInRange() {
        List<Violation> problems = AudienceCriteria.answerProblems(List.of(
            new AnswerInput("gender", List.of("FEMALE", "MALE"), null),
            new AnswerInput("age", null, 2014),
            new AnswerInput("occupation", List.of("ASTRONAUT"), null),
            new AnswerInput("gender", List.of("FEMALE"), null)), 2026);
        assertThat(problems).extracting(Violation::field, Violation::ruleCode).contains(
            org.assertj.core.groups.Tuple.tuple("profileAnswers[0].options", AudienceCodes.ONE_OPTION),
            org.assertj.core.groups.Tuple.tuple("profileAnswers[1].number", AudienceCodes.BIRTH_YEAR),
            org.assertj.core.groups.Tuple.tuple("profileAnswers[2].options", AudienceCodes.OPTION),
            org.assertj.core.groups.Tuple.tuple("profileAnswers[3].key", AudienceCodes.REPEATED));
        assertThat(AudienceCriteria.answerProblems(List.of(new AnswerInput("age", null, 2013)), 2026)).isEmpty();
        assertThat(AudienceCriteria.answerProblems(List.of(new AnswerInput("age", null, 1899)), 2026))
            .extracting(Violation::ruleCode).containsExactly(AudienceCodes.BIRTH_YEAR);
        // An age is told by its birth year only; a null option is reported, not thrown.
        assertThat(AudienceCriteria.answerProblems(List.of(new AnswerInput("age", List.of("X"), null)), 2026))
            .extracting(Violation::ruleCode).containsExactly(AudienceCodes.BIRTH_YEAR);
        assertThat(AudienceCriteria.answerProblems(List.of(new AnswerInput("interest",
            java.util.Arrays.asList("FOOD", null), null)), 2026)).extracting(Violation::ruleCode)
            .containsExactly(AudienceCodes.OPTION);
    }

    @Test
    void theCriteriaHaveDistinctKeysAndBillingKeys() {
        assertThat(AudienceCriteria.ALL).extracting(AudienceCriterion::key).doesNotHaveDuplicates()
            .containsExactly("gender", "age", "occupation", "interest", "city", "postal", "language", "tenure", "passes",
                "platformAchievement", "hereAnswered", "herePassed", "hereAnswers", "hereTier", "hereAchievement");
        assertThat(AudienceCriteria.ALL).extracting(AudienceCriterion::billingKey).doesNotHaveDuplicates()
            .allMatch(key -> key.startsWith("audience."));
        // Each is a rule of its own (priced and opened apart), the custom items one more.
        // In board S11's order (Q119r): the default one until headquarters set theirs; every criterion is one.
        assertThat(AudienceCriteria.RULE_KEYS).containsExactly("city", "postal", "age", "gender", "language", "occupation",
            "interest", "hereAnswered", "herePassed", "hereAnswers", "hereTier", "hereAchievement", "tenure", "passes", "platformAchievement",
            "custom");
        assertThat(AudienceCriteria.RULE_KEYS).containsAll(AudienceCriteria.ALL.stream().map(AudienceCriterion::key).toList());
        assertThat(AudienceCriteria.ANSWERED_KEYS).containsExactly("gender", "age", "occupation", "interest");
    }

    @Test
    void q119rTeaIsAnInterest() {
        assertThat(AudienceCriteria.conditionProblems(List.of(new ConditionInput("interest", List.of("TEA", "TRAVEL"),
            null, null)))).isEmpty();
    }

    @Test
    void q119rACityIsOfTheListsFormAndAnAchievementAnId() {
        assertThat(AudienceCriteria.conditionProblems(List.of(
            new ConditionInput("city", List.of("CN:上海", "JP:东京"), null, null),
            new ConditionInput("platformAchievement", List.of("0190a5b2-7c3d-7e8f-9a0b-1c2d3e4f5a6b"), null, null),
            new ConditionInput("language", List.of("zh", "ja"), null, null),
            new ConditionInput("tenure", null, 6, AudienceCriteria.MAX_TENURE_MONTHS),
            new ConditionInput("passes", null, 3, AudienceCriteria.MAX_PASSES)))).isEmpty();
        assertThat(AudienceCriteria.conditionProblems(List.of(
            new ConditionInput("city", List.of("Shanghai", "cn:Shanghai", "CN:a,b"), null, null),
            new ConditionInput("platformAchievement", List.of("not-an-id"), null, null),
            new ConditionInput("language", List.of("fr"), null, null),
            new ConditionInput("passes", null, 3, AudienceCriteria.MAX_PASSES + 1),
            new ConditionInput("tenure", null, 6, 121))))
            .extracting(Violation::field, Violation::ruleCode).containsExactly(
                org.assertj.core.groups.Tuple.tuple("criteria[0].options", AudienceCodes.OPTION),
                org.assertj.core.groups.Tuple.tuple("criteria[0].options", AudienceCodes.OPTION),
                org.assertj.core.groups.Tuple.tuple("criteria[0].options", AudienceCodes.OPTION),
                org.assertj.core.groups.Tuple.tuple("criteria[1].options", AudienceCodes.OPTION),
                org.assertj.core.groups.Tuple.tuple("criteria[2].options", AudienceCodes.OPTION),
                org.assertj.core.groups.Tuple.tuple("criteria[3].min", AudienceCodes.RANGE),
                org.assertj.core.groups.Tuple.tuple("criteria[4].min", AudienceCodes.RANGE));
        // 成为学者多久 goes up to 120 months (ten years).
        assertThat(AudienceCriteria.MAX_TENURE_MONTHS).isEqualTo(120);
    }

    @Test
    void aPostalCodeIsItsCountryAndTheCodeInOneForm() {
        assertThat(AudienceCriteria.conditionProblems(List.of(new ConditionInput("postal",
            List.of("US:98122", "JP:1500001", "CN:200001", "GB:SW1A1AA", "TW:100"), null, null)))).isEmpty();
        assertThat(AudienceCriteria.conditionProblems(List.of(new ConditionInput("postal",
            List.of("98122", "US:9812", "US:98122-1234", "JP:150-0001", "GB:SW1A 1AA", "GB:sw1a1aa"), null, null))))
            .extracting(Violation::ruleCode).hasSize(6).containsOnly(AudienceCodes.OPTION);
    }

    @Test
    void q119rOnlyTheAllowedAchievementsMayBeNamed() {
        String ours = "0190a5b2-7c3d-7e8f-9a0b-1c2d3e4f5a6b";
        String other = "0190a5b2-7c3d-7e8f-9a0b-1c2d3e4f5a6c";
        assertThat(AudienceCriteria.conditionProblems(List.of(new ConditionInput("platformAchievement",
            List.of(ours, other), null, null)), java.util.Map.of(),
            java.util.Map.of("platformAchievement", java.util.Set.of(ours))))
            .extracting(Violation::ruleCode).containsExactly(AudienceCodes.OPTION);
    }

    @Test
    void q119rTheCityAndTheDerivedCriteriaAreNeverToldAsAnswers() {
        assertThat(AudienceCriteria.answerProblems(List.of(
            new AnswerInput("city", List.of("CN:上海"), null),
            new AnswerInput("postal", List.of("US:98122"), null),
            new AnswerInput("language", List.of("zh"), null),
            new AnswerInput("passes", null, 3)), 2026))
            .extracting(Violation::ruleCode).containsOnly(AudienceCodes.UNKNOWN).hasSize(4);
    }
}
