package com.jabiz.quizbuks.audience;

import com.jabiz.entity.Violation;
import com.jabiz.quizbuks.audience.AudienceCriteria.AnswerInput;
import com.jabiz.quizbuks.audience.AudienceCriteria.ConditionInput;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import static com.jabiz.quizbuks.audience.AudienceCriterion.Source.ANSWER;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.groups.Tuple.tuple;

class AudienceCriteriaTest {

    private static final Map<AudienceCriterion.Values, Set<String>> LISTED = Map.of(
        new AudienceCriterion.Values("qb.sponsor.platform-achievements", "PLATFORM_ACHIEVEMENT"),
        Set.of("0190a5b2-7c3d-7e8f-9a0b-1c2d3e4f5a6b"),
        new AudienceCriterion.Values("qb.sponsor.audience-topics", "TOPIC"), Set.of("tea"));

    /** Conditions kept as data, as their rows make them. */
    private static final List<AudienceCriterion> DATA = List.of(
        AudienceCriterion.options("gender", ANSWER, false, List.of("FEMALE", "MALE", "OTHER", "NO_ANSWER")),
        AudienceCriterion.range("age", ANSWER, 13, 100, AudienceCriterion.Measure.YEARS_SINCE),
        AudienceCriterion.options("occupation", ANSWER, false, List.of("STUDENT", "RETIRED")),
        AudienceCriterion.options("interest", ANSWER, true, List.of("FOOD", "TRAVEL", "PETS")),
        AudienceCriterion.range("children", ANSWER, 0, 10, AudienceCriterion.Measure.VALUE),
        AudienceCriterion.open("member", ANSWER, false, "[0-9]{5,5}"));

    private static Optional<AudienceCriterion> find(String key) {
        return DATA.stream().filter(criterion -> criterion.key().equals(key)).findFirst()
            .or(() -> AudiencePlugins.ALL.stream().filter(plugin -> plugin.key().equals(key)).findFirst()
                .flatMap(AudiencePlugins.Plugin::criterion));
    }

    private static List<Violation> problems(List<ConditionInput> conditions) {
        return AudienceCriteria.conditionProblems(conditions, AudienceCriteriaTest::find, LISTED);
    }

    private static List<Violation> answerProblems(List<AnswerInput> answers) {
        return AudienceCriteria.answerProblems(answers, AudienceCriteriaTest::find, 2026);
    }

    private static ConditionInput params(String key, Map<String, Object> params) {
        return new ConditionInput(key, null, null, null, params);
    }

    @Test
    void validConditionsHaveNoProblem() {
        assertThat(problems(List.of(
            new ConditionInput("gender", List.of("FEMALE", "NO_ANSWER"), null, null),
            new ConditionInput("age", null, 20, 39),
            new ConditionInput("interest", List.of("FOOD", "TRAVEL"), null, null)))).isEmpty();
        assertThat(problems(List.of())).isEmpty();
    }

    @Test
    void everyProblemOfTheConditionsAtOnceWithItsPath() {
        List<Violation> problems = problems(List.of(
            new ConditionInput("religion", List.of("X"), null, null),
            new ConditionInput("gender", List.of(), null, null),
            new ConditionInput("occupation", List.of("ASTRONAUT"), null, null),
            new ConditionInput("age", null, 20, null),
            new ConditionInput("occupation", List.of("STUDENT"), null, null)));
        assertThat(problems).extracting(Violation::field, Violation::ruleCode).contains(
            tuple("criteria[0].key", AudienceCodes.UNKNOWN),
            tuple("criteria[1].options", AudienceCodes.OPTIONS_REQUIRED),
            tuple("criteria[2].options", AudienceCodes.OPTION),
            tuple("criteria[3].min", AudienceCodes.RANGE_REQUIRED),
            tuple("criteria[4].key", AudienceCodes.REPEATED));
    }

    @Test
    void aRangeStaysWithinTheCriterionLowestFirst() {
        assertThat(problems(List.of(new ConditionInput("age", null, 12, 30))))
            .extracting(Violation::ruleCode).containsExactly(AudienceCodes.RANGE);
        assertThat(problems(List.of(new ConditionInput("age", null, 40, 30))))
            .extracting(Violation::ruleCode).containsExactly(AudienceCodes.RANGE);
        assertThat(problems(List.of(new ConditionInput("age", null, 13, 100)))).isEmpty();
    }

    @Test
    void validAnswersHaveNoProblem() {
        assertThat(answerProblems(List.of(
            new AnswerInput("gender", List.of("NO_ANSWER"), null),
            new AnswerInput("age", null, 1990),
            new AnswerInput("interest", List.of("FOOD", "PETS"), null)))).isEmpty();
    }

    @Test
    void anAnswerTakesOneOptionUnlessMultipleAndABirthYearInRange() {
        List<Violation> problems = answerProblems(List.of(
            new AnswerInput("gender", List.of("FEMALE", "MALE"), null),
            new AnswerInput("age", null, 2014),
            new AnswerInput("occupation", List.of("ASTRONAUT"), null),
            new AnswerInput("gender", List.of("FEMALE"), null)));
        assertThat(problems).extracting(Violation::field, Violation::ruleCode).contains(
            tuple("profileAnswers[0].options", AudienceCodes.ONE_OPTION),
            tuple("profileAnswers[1].number", AudienceCodes.BIRTH_YEAR),
            tuple("profileAnswers[2].options", AudienceCodes.OPTION),
            tuple("profileAnswers[3].key", AudienceCodes.REPEATED));
        assertThat(answerProblems(List.of(new AnswerInput("age", null, 2013)))).isEmpty();
        assertThat(answerProblems(List.of(new AnswerInput("age", null, 1899))))
            .extracting(Violation::ruleCode).containsExactly(AudienceCodes.BIRTH_YEAR);
        // An age is told by its birth year only; a null option is reported, not thrown.
        assertThat(answerProblems(List.of(new AnswerInput("age", List.of("X"), null))))
            .extracting(Violation::ruleCode).containsExactly(AudienceCodes.BIRTH_YEAR);
        assertThat(answerProblems(List.of(new AnswerInput("interest",
            java.util.Arrays.asList("FOOD", null), null)))).extracting(Violation::ruleCode)
            .containsExactly(AudienceCodes.OPTION);
    }

    @Test
    void thePluginsAreInTheirOrderAndNeverAnswered() {
        assertThat(AudiencePlugins.ALL).extracting(AudiencePlugins.Plugin::key).doesNotHaveDuplicates().startsWith("city",
            "postal").endsWith("custom");
        assertThat(AudiencePlugins.ALL).extracting(AudiencePlugins.Plugin::order).isSorted();
        assertThat(AudiencePlugins.ALL).filteredOn(plugin -> plugin.criterion().isEmpty())
            .extracting(AudiencePlugins.Plugin::key).containsExactly("custom");
        assertThat(AudiencePlugins.ALL).allMatch(plugin -> plugin.criterion().stream()
            .allMatch(criterion -> criterion.source() != AudienceCriterion.Source.ANSWER));
    }

    @Test
    void parametersAreGivenOnceEachInTheirBounds() {
        Map<String, Object> good = Map.of("topic", "tea", "days", 90, "passed", 3, "average", 80);
        assertThat(problems(List.of(params("topicLevel", good)))).isEmpty();
        Map<String, Object> wrong = Map.of("topic", "not-a-topic", "days", 6, "passed", "3", "extra", 1);
        assertThat(problems(List.of(params("topicLevel", wrong)))).extracting(Violation::field, Violation::ruleCode)
            .containsExactlyInAnyOrder(tuple("criteria[0].params.topic", AudienceCodes.PARAM),
                tuple("criteria[0].params.days", AudienceCodes.PARAM), tuple("criteria[0].params.passed", AudienceCodes.PARAM),
                tuple("criteria[0].params.average", AudienceCodes.PARAM), tuple("criteria[0].params", AudienceCodes.PARAM));
        // No parameter for another kind.
        assertThat(problems(List.of(new ConditionInput("gender", List.of("FEMALE"), null, null, Map.of("days", 9)))))
            .extracting(Violation::ruleCode).containsExactly(AudienceCodes.PARAM);
    }

    @Test
    void aNumberAndACodeAreToldWithinTheirForm() {
        assertThat(answerProblems(List.of(new AnswerInput("children", null, 2), new AnswerInput("member",
            List.of("12345"), null)))).isEmpty();
        assertThat(answerProblems(List.of(new AnswerInput("children", null, 11), new AnswerInput("member",
            List.of("12a45"), null)))).extracting(Violation::ruleCode)
            .containsExactly(AudienceCodes.NUMBER, AudienceCodes.OPTION);
    }

    @Test
    void q119rACityIsOfTheListsFormAndAnAchievementAnId() {
        assertThat(problems(List.of(
            new ConditionInput("city", List.of("CN:上海", "JP:东京"), null, null),
            new ConditionInput("platformAchievement", List.of("0190a5b2-7c3d-7e8f-9a0b-1c2d3e4f5a6b"), null, null),
            new ConditionInput("language", List.of("zh", "ja"), null, null),
            new ConditionInput("tenure", null, 6, 120),
            new ConditionInput("passes", null, 3, 1000)))).isEmpty();
        assertThat(problems(List.of(
            new ConditionInput("city", List.of("Shanghai", "cn:Shanghai", "CN:a,b"), null, null),
            new ConditionInput("platformAchievement", List.of("not-an-id"), null, null),
            new ConditionInput("language", List.of("fr"), null, null),
            new ConditionInput("passes", null, 3, 1000 + 1),
            new ConditionInput("tenure", null, 6, 121))))
            .extracting(Violation::field, Violation::ruleCode).containsExactly(
                tuple("criteria[0].options", AudienceCodes.OPTION),
                tuple("criteria[0].options", AudienceCodes.OPTION),
                tuple("criteria[0].options", AudienceCodes.OPTION),
                tuple("criteria[1].options", AudienceCodes.OPTION),
                tuple("criteria[2].options", AudienceCodes.OPTION),
                tuple("criteria[3].min", AudienceCodes.RANGE),
                tuple("criteria[4].min", AudienceCodes.RANGE));
    }

    @Test
    void aPostalCodeIsItsCountryAndTheCodeInOneForm() {
        assertThat(problems(List.of(new ConditionInput("postal",
            List.of("US:98122", "JP:1500001", "CN:200001", "GB:SW1A1AA", "TW:100"), null, null)))).isEmpty();
        assertThat(problems(List.of(new ConditionInput("postal",
            List.of("98122", "US:9812", "US:98122-1234", "JP:150-0001", "GB:SW1A 1AA", "GB:sw1a1aa"), null, null))))
            .extracting(Violation::ruleCode).hasSize(6).containsOnly(AudienceCodes.OPTION);
    }

    @Test
    void q119rOnlyTheAllowedAchievementsMayBeNamed() {
        String ours = "0190a5b2-7c3d-7e8f-9a0b-1c2d3e4f5a6b";
        String other = "0190a5b2-7c3d-7e8f-9a0b-1c2d3e4f5a6c";
        assertThat(problems(List.of(new ConditionInput("platformAchievement",
            List.of(ours, other), null, null))))
            .extracting(Violation::ruleCode).containsExactly(AudienceCodes.OPTION);
    }

    @Test
    void q119rTheCityAndTheDerivedCriteriaAreNeverToldAsAnswers() {
        assertThat(answerProblems(List.of(
            new AnswerInput("city", List.of("CN:上海"), null),
            new AnswerInput("postal", List.of("US:98122"), null),
            new AnswerInput("language", List.of("zh"), null),
            new AnswerInput("passes", null, 3))))
            .extracting(Violation::ruleCode).containsOnly(AudienceCodes.UNKNOWN).hasSize(4);
    }
}
