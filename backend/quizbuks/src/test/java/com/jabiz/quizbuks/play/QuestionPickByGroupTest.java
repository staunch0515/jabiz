package com.jabiz.quizbuks.play;

import com.jabiz.quizbuks.content.QuestionGroups;
import com.jabiz.quizbuks.content.QuizSnapshot;
import net.jqwik.api.ForAll;
import net.jqwik.api.Property;
import net.jqwik.api.constraints.AlphaChars;
import net.jqwik.api.constraints.IntRange;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** QB5 (QB0 rules 6 and 7): an attempt drawn by group takes each group's count from that group only. */
class QuestionPickByGroupTest {

    static final QuestionPick PICK = QuestionPickTest.PICK;

    /** Questions 1..10 in g-1, 11..20 in g-2, 21..25 in none (26..27 name a group the version has not). */
    static QuizSnapshot version() {
        List<QuizSnapshot.Question> questions = new ArrayList<>();
        for (QuizSnapshot.Question q : OptionShuffleTest.questions(27, 2)) {
            String group = q.no() <= 10 ? "g-1" : q.no() <= 20 ? "g-2" : q.no() <= 25 ? null : "gone";
            questions.add(new QuizSnapshot.Question(q.no(), q.stem(), q.image(), q.points(), q.options(), null, null,
                null, group));
        }
        return new QuizSnapshot("t", null, null, null, false, List.of(), questions)
            .withGroups(List.of(new QuestionGroups.Group("g-1", "A"), new QuestionGroups.Group("g-2", "B")));
    }

    @Property(tries = 200)
    void eachGroupGivesItsCountOfItsOwn(@ForAll @AlphaChars String user, @ForAll @IntRange(min = 0, max = 10) int a,
        @ForAll @IntRange(min = 0, max = 10) int b, @ForAll @IntRange(min = 0, max = 7) int none) {
        Map<String, Integer> quotas = new LinkedHashMap<>();
        quotas.put("g-1", a);
        quotas.put("g-2", b);
        quotas.put(QuestionGroups.UNGROUPED, none);
        quotas = QuestionGroups.canonical(quotas);
        List<Integer> drawn = PICK.pickByGroup(user, "pub", version(), quotas);
        assertThat(drawn).hasSize(a + b + none).doesNotHaveDuplicates().isSorted();
        assertThat(drawn.stream().filter(no -> no <= 10)).hasSize(a);
        assertThat(drawn.stream().filter(no -> no > 10 && no <= 20)).hasSize(b);
        // A question naming a group the version has not is ungrouped.
        assertThat(drawn.stream().filter(no -> no > 20)).hasSize(none);
        assertThat(PICK.pickByGroup(user, "pub", version(), quotas)).isEqualTo(drawn);
    }

    @Test
    void aGroupOfFewerQuestionsThanItsCountOrNotTheVersionsIsNoDraw() {
        assertThatThrownBy(() -> PICK.pickByGroup("user", "pub", version(), Map.of("g-1", 11)))
            .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> PICK.pickByGroup("user", "pub", version(), Map.of("gone", 1)))
            .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void theSetDrawsByGroupWhenTheCardSaysSo() {
        List<Integer> set = PICK.set("user", "pub", version(), 3, Map.of(), Map.of("g-2", 3));
        assertThat(set).hasSize(3).allSatisfy(no -> assertThat(no).isBetween(11, 20));
    }
}
