package com.jabiz.quizbuks.tree;

import com.jabiz.quizbuks.tree.TreeCondition.Achievement;
import com.jabiz.quizbuks.tree.TreeCondition.Group;
import com.jabiz.quizbuks.tree.TreeCondition.NodeLit;
import com.jabiz.quizbuks.tree.TreeCondition.Op;
import com.jabiz.quizbuks.tree.TreeCondition.Passed;
import com.jabiz.quizbuks.tree.TreeRules.Graph;
import com.jabiz.quizbuks.tree.TreeRules.Limits;
import com.jabiz.quizbuks.tree.TreeRules.Problem;
import com.jabiz.quizbuks.tree.TreeRules.Subject;
import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Q118a2-2: achievements as conditions (docs/quizbuks/plans/impl/Q118a2-2.md §1). */
class TreeAchievementRulesTest {

    private static final Limits LIMITS = new Limits(200, 20, 3);
    private static final TreeCondition PASSED = new Passed(false);

    private static TreeCondition all(TreeCondition... items) {
        return new Group(Op.ALL, 0, List.of(items));
    }

    private static TreeCondition any(TreeCondition... items) {
        return new Group(Op.ANY, 0, List.of(items));
    }

    private static TreeCondition has(String id) {
        return new Achievement(id, false);
    }

    private static TreeCondition before(String id) {
        return new Achievement(id, true);
    }

    private static TreeCondition node(String id) {
        return new NodeLit(id, false);
    }

    private static Map<String, TreeCondition> nodes(Object... pairs) {
        Map<String, TreeCondition> map = new LinkedHashMap<>();
        for (int i = 0; i < pairs.length; i += 2) {
            map.put((String) pairs[i], (TreeCondition) pairs[i + 1]);
        }
        return map;
    }

    private static Graph sponsorGraph(String id, Map<String, TreeCondition> nodes, Map<String, String> grants) {
        return new Graph(id, false, Subject.TAKER, nodes, grants);
    }

    private static List<String> codes(List<Problem> problems) {
        return problems.stream().map(Problem::code).toList();
    }

    @Test
    void anAchievementItemRoundTripsAndNamesItsAchievement() {
        TreeCondition condition = all(before("x"), any(has("y"), node("b")), PASSED);
        Map<String, Object> map = condition.toMap();
        assertThat(TreeCondition.parse(map)).isEqualTo(condition);
        assertThat(TreeRules.achievements(condition)).containsExactly("x", "y");
        assertThat(TreeRules.references(condition)).containsExactly("b");
        assertThat(TreeRules.beforeAnswer(condition)).containsExactly("a:x");
        assertThat(TreeRules.leaves(condition)).isEqualTo(4);
        assertThatThrownBy(() -> TreeCondition.parse(Map.of("achievement", " ")))
            .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void anAchievementBeforeAnsweringOnlyInTheOutermostAll() {
        Graph draft = sponsorGraph("g", nodes("a", all(any(before("x"), PASSED))), Map.of());
        assertThat(codes(TreeRules.check(draft, List.of(), LIMITS))).containsExactly(TreeRules.BEFORE_ANSWER_NESTED);
        Graph fine = sponsorGraph("g", nodes("a", all(before("x"), PASSED)), Map.of());
        assertThat(TreeRules.check(fine, List.of(), LIMITS)).isEmpty();
    }

    @Test
    void aConditionHoldsWithTheAchievementsHeld() {
        TreeCondition condition = all(has("x"), any(node("b"), has("y")), PASSED);
        assertThat(TreeRules.holds(condition, Set.of(), Set.of("x", "y"), true)).isTrue();
        assertThat(TreeRules.holds(condition, Set.of("b"), Set.of("x"), true)).isTrue();
        assertThat(TreeRules.holds(condition, Set.of("b"), Set.of(), true)).isFalse();
        assertThat(TreeRules.holds(condition, Set.of(), Set.of("x", "y"), false)).isFalse();
    }

    @Test
    void theAchievementsNamedMustBeUsableAndARetiredOneOnlyWhereItWasNamedAlready() {
        Graph draft = sponsorGraph("g", nodes("a", all(has("mine"), PASSED), "b", all(has("official"), PASSED),
            "c", all(has("others"), PASSED), "d", all(has("retired"), PASSED), "e", all(has("retired"), PASSED)),
            Map.of());
        Map<String, Boolean> usable = Map.of("mine", true, "official", true, "retired", false);
        // Node d named the retired achievement in the version in effect; e did not.
        Map<String, TreeCondition> inEffect = Map.of("d", all(has("retired"), PASSED));
        List<Problem> problems = TreeRules.conditionAchievementProblems(draft, usable, inEffect);
        assertThat(problems).extracting(Problem::nodeId).containsExactlyInAnyOrder("c", "e");
        assertThat(codes(problems)).containsOnly(TreeRules.CONDITION_ACHIEVEMENT_UNKNOWN);
        assertThat(problems).filteredOn(p -> "c".equals(p.nodeId())).first()
            .extracting(Problem::params).isEqualTo(Map.of("achievement", "others"));
    }

    @Test
    void aCycleThroughAnAchievementIsACycle() {
        // A's node a asks for Y, granted by B's node b, which asks for X, granted by A's node a.
        Graph a = sponsorGraph("A", nodes("a", all(has("Y"), PASSED)), Map.of("a", "X"));
        Graph b = sponsorGraph("B", nodes("b", all(has("X"), PASSED)), Map.of("b", "Y"));
        assertThat(codes(TreeRules.check(a, List.of(), List.of(b), LIMITS))).containsExactly(TreeRules.CYCLE);
        // A node asking for the achievement it grants itself.
        Graph self = sponsorGraph("S", nodes("s", all(has("Z"), PASSED)), Map.of("s", "Z"));
        assertThat(codes(TreeRules.check(self, List.of(), LIMITS))).containsExactly(TreeRules.CYCLE);
        // Without the way back there is none.
        Graph c = sponsorGraph("B", nodes("b", PASSED), Map.of("b", "Y"));
        assertThat(TreeRules.check(a, List.of(), List.of(c), LIMITS)).isEmpty();
    }

    @Test
    void theDepthCountsAcrossGraphsThroughAchievements() {
        Graph one = sponsorGraph("G1", nodes("n", PASSED), Map.of("n", "A1"));
        Graph two = sponsorGraph("G2", nodes("n", all(has("A1"), PASSED)), Map.of("n", "A2"));
        Graph three = sponsorGraph("G3", nodes("n", all(has("A2"), PASSED)), Map.of("n", "A3"));
        Graph four = sponsorGraph("G4", nodes("n", all(has("A3"), PASSED)), Map.of("n", "A4"));
        Graph draft = sponsorGraph("G5", nodes("n", all(has("A4"), PASSED)), Map.of());
        // The same node id in every graph: keyed by graph and node, they do not run into one another.
        assertThat(codes(TreeRules.check(draft, List.of(), List.of(one, two, three, four), LIMITS)))
            .containsExactly(TreeRules.TOO_DEEP);
        assertThat(TreeRules.check(draft, List.of(), List.of(two, three, four),
            new Limits(200, 20, 20))).isEmpty();
    }
}
