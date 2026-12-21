package com.jabiz.quizbuks.publishing;

import com.jabiz.entity.Violation;
import com.jabiz.quizbuks.content.QuestionGroups;
import com.jabiz.quizbuks.content.QuizSnapshot;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/** QB5 (QB0 rules 2, 6 and 7): what keeps a publication from drawing by group. */
class PublicationGroupDrawTest {

    /** 4 questions in g-1, 2 in g-2, 3 in none. */
    static QuizSnapshot version(boolean survey) {
        QuizSnapshot.Option right = new QuizSnapshot.Option(1, "a", null, true);
        QuizSnapshot.Option wrong = new QuizSnapshot.Option(2, "b", null, false);
        List<QuizSnapshot.Question> questions = new ArrayList<>();
        for (int no = 1; no <= 9; no++) {
            String group = no <= 4 ? "g-1" : no <= 6 ? "g-2" : null;
            questions.add(new QuizSnapshot.Question(no, "q" + no, null, 5, List.of(right, wrong), null, null, null,
                group));
        }
        return new QuizSnapshot("t", null, null, null, false, List.of(), questions, survey)
            .withGroups(List.of(new QuestionGroups.Group("g-1", "A"), new QuestionGroups.Group("g-2", "B")));
    }

    @Test
    void eachGroupGivesNoMoreThanItHas() {
        assertThat(PublicationReadiness.groupProblems(Map.of("g-1", 4, "g-2", 2, QuestionGroups.UNGROUPED, 3),
            Map.of(), version(false))).isEmpty();
        assertThat(codes(PublicationReadiness.groupProblems(Map.of("g-2", 3), Map.of(), version(false))))
            .containsExactly(PublishingCodes.PICK_GROUP_SHORT);
        assertThat(PublicationReadiness.groupProblems(Map.of("g-2", 3), Map.of(), version(false)).getFirst().params())
            .containsEntry("available", 2L).containsEntry("count", 3);
    }

    /** Rule 2: a group the version has not (the groups changed with the version) is to be filled again. */
    @Test
    void aGroupTheVersionHasNotIsReported() {
        assertThat(codes(PublicationReadiness.groupProblems(Map.of("gone", 1), Map.of(), version(false))))
            .containsExactly(PublishingCodes.PICK_GROUP_UNKNOWN);
    }

    /** Rule 6: by group or by difficulty, never both. */
    @Test
    void neverWithADrawByDifficulty() {
        assertThat(codes(PublicationReadiness.groupProblems(Map.of("g-1", 1), Map.of("EASY", 1), version(false))))
            .containsExactly(PublishingCodes.PICK_GROUP_AND_DIFFICULTY);
    }

    @Test
    void aNegativeCountOrASurveyIsNoDraw() {
        assertThat(codes(PublicationReadiness.groupProblems(Map.of("g-1", -1), Map.of(), version(false))))
            .containsExactly(PublishingCodes.PICK_GROUP_INVALID);
        assertThat(codes(PublicationReadiness.groupProblems(Map.of("g-1", 1), Map.of(), version(true))))
            .containsExactly(PublishingCodes.PICK_SURVEY);
        assertThat(PublicationReadiness.groupProblems(Map.of(), Map.of(), version(false))).isEmpty();
    }

    /** QB5's 「这组有 N 题」: the version's groups in order, the ungrouped last. */
    @Test
    void theGroupsCountInTheVersionsOrderAndTheUngroupedLast() {
        assertThat(PublicationReadiness.groupCounts(version(false))).containsExactly(Map.entry("g-1", 4L),
            Map.entry("g-2", 2L), Map.entry(QuestionGroups.UNGROUPED, 3L));
    }

    private static List<String> codes(List<Violation> violations) {
        return violations.stream().map(Violation::ruleCode).toList();
    }
}
