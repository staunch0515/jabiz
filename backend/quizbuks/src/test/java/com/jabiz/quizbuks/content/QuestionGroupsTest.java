package com.jabiz.quizbuks.content;

import com.jabiz.entity.Violation;
import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** QB0: a quiz's question groups, as stored, named and drawn from. */
class QuestionGroupsTest {

    static final List<QuestionGroups.Group> GROUPS = List.of(new QuestionGroups.Group("g-1", "制茶工艺"),
        new QuestionGroups.Group("g-2", "冲泡与品鉴"));

    @Test
    void theGroupsSurviveTheirTextInTheirOrder() {
        String text = QuestionGroups.format(GROUPS);
        assertThat(QuestionGroups.parse(text)).containsExactlyElementsOf(GROUPS);
        assertThat(QuestionGroups.format(List.of())).isNull();
        assertThat(QuestionGroups.parse(null)).isEmpty();
        assertThat(QuestionGroups.find(GROUPS, "g-2").name()).isEqualTo("冲泡与品鉴");
        assertThat(QuestionGroups.find(GROUPS, "g-3")).isNull();
    }

    /** Rule 3: one name, not blank, at most the length, not another group's (ignoring case). */
    @Test
    void aNameIsGivenShortAndNotAnothersGroups() {
        assertThat(codes(QuestionGroups.nameProblems("  ", GROUPS, null)))
            .containsExactly(ContentCodes.GROUP_NAME_BLANK);
        assertThat(codes(QuestionGroups.nameProblems("x".repeat(ContentLimits.GROUP_NAME_LENGTH + 1), GROUPS, null)))
            .containsExactly(ContentCodes.GROUP_NAME_TOO_LONG);
        assertThat(codes(QuestionGroups.nameProblems(" 制茶工艺 ", GROUPS, null)))
            .containsExactly(ContentCodes.GROUP_NAME_TAKEN);
        // Renaming a group to its own name is no clash.
        assertThat(QuestionGroups.nameProblems("制茶工艺", GROUPS, "g-1")).isEmpty();
        assertThat(QuestionGroups.nameProblems("茶的历史", GROUPS, null)).isEmpty();
    }

    @Test
    void aNewGroupsIdIsTheSameForTheSameQuizRevisionAndPlace() {
        UUID quiz = UUID.fromString("0190a000-0000-7000-8000-000000000001");
        assertThat(QuestionGroups.newId(quiz, 3, 0)).isEqualTo(QuestionGroups.newId(quiz, 3, 0))
            .isNotEqualTo(QuestionGroups.newId(quiz, 4, 0)).isNotEqualTo(QuestionGroups.newId(quiz, 3, 1));
        assertThat(UUID.fromString(QuestionGroups.newId(quiz, 3, 0))).isNotNull();
    }

    /** Rule 6, 7: a draw by group keeps the order given, leaves out the groups drawn none, sums the rest. */
    @Test
    void aDrawByGroupIsStoredWithoutTheGroupsDrawnNone() {
        Map<String, Integer> quotas = new LinkedHashMap<>();
        quotas.put("g-2", 5);
        quotas.put("g-1", 0);
        quotas.put(QuestionGroups.UNGROUPED, 15);
        String text = QuestionGroups.formatQuotas(quotas);
        assertThat(QuestionGroups.parseQuotas(text)).containsExactly(Map.entry("g-2", 5),
            Map.entry(QuestionGroups.UNGROUPED, 15));
        assertThat(QuestionGroups.total(QuestionGroups.parseQuotas(text))).isEqualTo(20);
        assertThat(QuestionGroups.formatQuotas(Map.of("g-1", 0))).isNull();
        assertThat(QuestionGroups.keyOf(null)).isEqualTo(QuestionGroups.UNGROUPED);
        assertThat(QuestionGroups.keyOf("g-1")).isEqualTo("g-1");
    }

    /** Rule 2: groups are saved with the version; a version without groups has the text (and hash) it had before. */
    @Test
    void theVersionCarriesItsGroupsAndOnlyThen() {
        QuizSnapshot.Option right = new QuizSnapshot.Option(1, "a", null, true);
        QuizSnapshot.Option wrong = new QuizSnapshot.Option(2, "b", null, false);
        QuizSnapshot plain = new QuizSnapshot("T", null, null, null, false, List.of(), List.of(
            new QuizSnapshot.Question(1, "q1", null, 5, List.of(right, wrong), null, null, null),
            new QuizSnapshot.Question(2, "q2", null, 5, List.of(right, wrong), null, null, null)));
        String before = QuizSnapshots.toJson(plain);
        assertThat(before).doesNotContain("\"groups\"").doesNotContain("\"group\"");

        QuizSnapshot grouped = new QuizSnapshot("T", null, null, null, false, List.of(), List.of(
            new QuizSnapshot.Question(1, "q1", null, 5, List.of(right, wrong), null, null, null, "g-1"),
            new QuizSnapshot.Question(2, "q2", null, 5, List.of(right, wrong), null, null, null, null)))
            .withGroups(GROUPS);
        QuizSnapshot back = QuizSnapshots.fromJson(QuizSnapshots.toJson(grouped));
        assertThat(back.groups()).containsExactlyElementsOf(GROUPS);
        assertThat(back.questions()).extracting(QuizSnapshot.Question::group).containsExactly("g-1", null);
        assertThat(QuizSnapshots.hash(grouped)).isNotEqualTo(QuizSnapshots.hash(plain));
    }

    private static List<String> codes(List<Violation> violations) {
        return violations.stream().map(Violation::ruleCode).toList();
    }
}
