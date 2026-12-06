package com.jabiz.quizbuks.criterion;

import com.jabiz.entity.Violation;
import com.jabiz.quizbuks.audience.AudienceCriterion;
import com.jabiz.quizbuks.audience.AudienceMatch;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class CriterionRulesTest {

    private static final Map<String, String> Q = Map.of("zh", "常买的茶");

    private static List<String> codes(List<Violation> problems) {
        return problems.stream().map(Violation::ruleCode).toList();
    }

    private static CriterionRules.OptionInput option(String code, String name) {
        return new CriterionRules.OptionInput(code, Map.of("zh", name));
    }

    @Test
    void aNewItemOfOptionsCodesItsOptionsInOrder() {
        CriterionRules.Saved saved = CriterionRules.save(QbSponsorCriteria.MULTI, Q,
            List.of(option(null, "绿茶"), option(null, "红茶")), null, null, null, null, null, false);
        assertThat(saved.problems()).isEmpty();
        assertThat(saved.options()).extracting(CriterionRules.Option::code).containsExactly("o1", "o2");
    }

    @Test
    void reportsEveryProblemOfANewItemAtOnce() {
        CriterionRules.Saved saved = CriterionRules.save(QbSponsorCriteria.SINGLE, Map.of("zh", " "),
            List.of(option(null, "")), 1, null, null, null, null, false);
        assertThat(codes(saved.problems())).containsExactlyInAnyOrder(CriterionCodes.QUESTION_REQUIRED,
            CriterionCodes.BOUNDS, CriterionCodes.OPTIONS, CriterionCodes.OPTION_TEXT);
        assertThat(codes(CriterionRules.save("TEXT", Q, List.of(), null, null, null, null, null, false).problems()))
            .containsExactly(CriterionCodes.KIND);
    }

    @Test
    void anItemChangesKindOnlyWhereEveryAnswerStaysValid() {
        String single = QbSponsorCriteria.SINGLE;
        String multi = QbSponsorCriteria.MULTI;
        String number = QbSponsorCriteria.NUMBER;
        assertThat(CriterionRules.kindChange(single, multi, true)).isTrue();
        assertThat(CriterionRules.kindChange(multi, single, false)).isTrue();
        assertThat(CriterionRules.kindChange(multi, single, true)).isFalse();
        assertThat(CriterionRules.kindChange(number, single, false)).isFalse();
        assertThat(CriterionRules.kindChange(multi, number, false)).isFalse();
        assertThat(CriterionRules.kindChange(number, number, true)).isTrue();
        CriterionRules.Item answered = new CriterionRules.Item("c-1", multi,
            List.of(new CriterionRules.Option("o1", Q), new CriterionRules.Option("o2", Q)), null, null, null,
            QbSponsorCriteria.ACTIVE);
        assertThat(codes(CriterionRules.save(single, Q, List.of(option("o1", "a"), option("o2", "b")), null, null,
            null, null, answered, true).problems())).containsExactly(CriterionCodes.KIND);
        assertThat(CriterionRules.save(single, Q, List.of(option("o1", "a"), option("o2", "b")), null, null,
            null, null, answered, false).problems()).isEmpty();
    }

    @Test
    void theShortNameIsRequiredAndShort() {
        assertThat(CriterionRules.name(Map.of("zh", "常买的茶"))).isNull();
        assertThat(CriterionRules.name(null).ruleCode()).isEqualTo(CriterionCodes.NAME_REQUIRED);
        assertThat(CriterionRules.name(Map.of("zh", "  ")).ruleCode()).isEqualTo(CriterionCodes.NAME_REQUIRED);
        assertThat(CriterionRules.name(Map.of("en", "x".repeat(31))).ruleCode())
            .isEqualTo(CriterionCodes.NAME_REQUIRED);
        assertThat(CriterionRules.name(Map.of("en", "x".repeat(30)))).isNull();
    }

    @Test
    void anAnsweredItemOnlyAddsOptionsAndKeepsItsCodes() {
        CriterionRules.Item item = new CriterionRules.Item("c-1", QbSponsorCriteria.SINGLE,
            List.of(new CriterionRules.Option("o1", Map.of("zh", "绿茶")), new CriterionRules.Option("o2",
                Map.of("zh", "红茶"))), null, null, null, QbSponsorCriteria.ACTIVE);
        CriterionRules.Saved added = CriterionRules.save(QbSponsorCriteria.SINGLE, Q,
            List.of(option("o2", "红茶"), option("o1", "綠茶"), option(null, "普洱")), null, null, null, null, item, true);
        assertThat(added.problems()).isEmpty();
        assertThat(added.options()).extracting(CriterionRules.Option::code).containsExactly("o2", "o1", "o3");
        CriterionRules.Saved removed = CriterionRules.save(QbSponsorCriteria.SINGLE, Q,
            List.of(option("o1", "绿茶"), option(null, "普洱")), null, null, null, null, item, true);
        assertThat(codes(removed.problems())).containsExactly(CriterionCodes.OPTION_IN_USE);
        // Nobody answered: an option may go; a code the item never had is refused.
        assertThat(CriterionRules.save(QbSponsorCriteria.SINGLE, Q, List.of(option("o1", "绿茶"),
            option(null, "普洱")), null, null, null, null, item, false).problems()).isEmpty();
        assertThat(codes(CriterionRules.save(QbSponsorCriteria.SINGLE, Q, List.of(option("o9", "x"),
            option(null, "y")), null, null, null, null, item, false).problems()))
            .containsExactly(CriterionCodes.OPTION_UNKNOWN);
        // Q119q: one option becomes several, answered or not; options never become a number.
        assertThat(CriterionRules.save(QbSponsorCriteria.MULTI, Q, List.of(option("o1", "a"),
            option("o2", "b")), null, null, null, null, item, true).problems()).isEmpty();
        assertThat(codes(CriterionRules.save(QbSponsorCriteria.NUMBER, Q, List.of(), 0, 10, List.of(), null, item,
            false).problems())).containsExactly(CriterionCodes.KIND);
    }

    @Test
    void aNumberHasFixedBoundsAndAscendingBreaksWithin() {
        assertThat(CriterionRules.save(QbSponsorCriteria.NUMBER, Q, List.of(), 0, 50, List.of(3, 7), null, null,
            false).problems()).isEmpty();
        assertThat(codes(CriterionRules.save(QbSponsorCriteria.NUMBER, Q, List.of(), 5, 5, List.of(), null, null,
            false).problems())).containsExactly(CriterionCodes.BOUNDS);
        assertThat(codes(CriterionRules.save(QbSponsorCriteria.NUMBER, Q, List.of(), 0, 50, List.of(7, 3), null,
            null, false).problems())).containsExactly(CriterionCodes.BREAKS);
        assertThat(codes(CriterionRules.save(QbSponsorCriteria.NUMBER, Q, List.of(), 0, 50, List.of(0), null, null,
            false).problems())).containsExactly(CriterionCodes.BREAKS);
        CriterionRules.Item number = new CriterionRules.Item("c-2", QbSponsorCriteria.NUMBER, List.of(), 0, 50,
            List.of(), QbSponsorCriteria.ACTIVE);
        assertThat(codes(CriterionRules.save(QbSponsorCriteria.NUMBER, Q, List.of(), 0, 60, List.of(), null, number,
            false).problems())).containsExactly(CriterionCodes.BOUNDS_FIXED);
    }

    @Test
    void anItemMatchesAsAnyCriterionByItsKey() {
        CriterionRules.Item teas = new CriterionRules.Item("c-ab", QbSponsorCriteria.MULTI,
            List.of(new CriterionRules.Option("o1", Map.of()), new CriterionRules.Option("o2", Map.of())), null,
            null, null, QbSponsorCriteria.ACTIVE);
        AudienceCriterion criterion = CriterionRules.criterion(teas);
        assertThat(criterion.options()).containsExactly("o1", "o2");
        assertThat(criterion.billingKey()).isEqualTo("audience.custom");
        List<AudienceMatch.ConditionRow> conditions = List.of(new AudienceMatch.ConditionRow("c-ab", "o2", null,
            null), new AudienceMatch.ConditionRow("c-cups", null, 3, 50));
        assertThat(AudienceMatch.matches(conditions, List.of(new AudienceMatch.ProfileRow("c-ab", "o2", null),
            new AudienceMatch.ProfileRow("c-cups", null, 4)), 2026)).isTrue();
        // An item not answered is not met; a number read as it is (not as years since).
        assertThat(AudienceMatch.matches(conditions, List.of(new AudienceMatch.ProfileRow("c-ab", "o2", null)),
            2026)).isFalse();
        assertThat(AudienceMatch.matches(conditions, List.of(new AudienceMatch.ProfileRow("c-ab", "o2", null),
            new AudienceMatch.ProfileRow("c-cups", null, 2)), 2026)).isFalse();
    }

    @Test
    void checksATakersAnswersAgainstTheSponsorsActiveItems() {
        Map<String, CriterionRules.Item> items = Map.of(
            "c-1", new CriterionRules.Item("c-1", QbSponsorCriteria.SINGLE, List.of(new CriterionRules.Option("o1",
                Map.of()), new CriterionRules.Option("o2", Map.of())), null, null, null, QbSponsorCriteria.ACTIVE),
            "c-2", new CriterionRules.Item("c-2", QbSponsorCriteria.NUMBER, List.of(), 0, 50, List.of(),
                QbSponsorCriteria.ACTIVE),
            "c-3", new CriterionRules.Item("c-3", QbSponsorCriteria.MULTI, List.of(new CriterionRules.Option("o1",
                Map.of())), null, null, null, QbSponsorCriteria.DISABLED));
        assertThat(CriterionRules.answerProblems(List.of(new CriterionRules.AnswerInput("c-1", List.of("o2"), null),
            new CriterionRules.AnswerInput("c-2", null, 7)), items)).isEmpty();
        assertThat(codes(CriterionRules.answerProblems(List.of(
            new CriterionRules.AnswerInput("c-1", List.of("o1", "o2"), null),
            new CriterionRules.AnswerInput("c-2", null, 51),
            new CriterionRules.AnswerInput("c-3", List.of("o1"), null),
            new CriterionRules.AnswerInput("c-9", List.of("o1"), null)), items)))
            .containsExactly(CriterionCodes.ANSWER, CriterionCodes.ANSWER, CriterionCodes.DISABLED,
                CriterionCodes.UNKNOWN);
    }

    @Test
    void countsNumbersByTheirBreaksAndHidesSmallFigures() {
        assertThat(CriterionRules.bucketOf(List.of(3, 7), 2)).isEqualTo("b0");
        assertThat(CriterionRules.bucketOf(List.of(3, 7), 3)).isEqualTo("b1");
        assertThat(CriterionRules.bucketOf(List.of(3, 7), 9)).isEqualTo("b2");
        assertThat(CriterionRules.shown(4)).isNull();
        assertThat(CriterionRules.shown(5)).isEqualTo(5L);
        List<CriterionRules.Option> options = List.of(new CriterionRules.Option("o1", Map.of("zh", "绿茶")));
        assertThat(CriterionRules.options(CriterionRules.optionsJson(options))).isEqualTo(options);
        assertThat(CriterionRules.breaks(CriterionRules.breaksJson(List.of(3, 7)))).containsExactly(3, 7);
    }
}
