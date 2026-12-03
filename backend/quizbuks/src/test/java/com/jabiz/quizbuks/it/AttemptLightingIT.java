package com.jabiz.quizbuks.it;

import static org.assertj.core.api.Assertions.assertThat;

import com.jabiz.quizbuks.achievement.AchievementProcesses;
import com.jabiz.quizbuks.play.AttemptResults;
import com.jabiz.quizbuks.tree.TreeProcesses;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/**
 * Q121c (docs/quizbuks/plans/impl/Q121c.md §2, §2a, §4): the result says when the attempt started and was submitted,
 * and what the pass lit: the bound node only, pending until the lighting's event is handled, none when it was lit
 * before; and the feed lists the other publications of the same Sponsor by one of theirs.
 */
class AttemptLightingIT extends NodeCertificateItSupport {

    private record Bound(String owner, String treeId, String nodeId, String achievementId) {}

    @SuppressWarnings("unchecked")
    private Bound mapWithAnAchievement() {
        String owner = newSponsor(unique("s-q121c"));
        credit(owner, 10_000);
        String token = sponsorToken(owner);
        Map<String, Object> made = new LinkedHashMap<>();
        made.put("name", Map.of("en", "Old-tree explorer", "zh", "古树茶寻访者"));
        String achievement = (String) run(AchievementProcesses.SAVE, token, made).get("achievementId");
        Map<String, Object> tree = run(TreeProcesses.CREATE, token, body("ownerKind", "SPONSOR", "name",
            name("Tea mountain")));
        Map<String, Object> node = node(null, "trees", "Old tea trees", all(passed()));
        node.put("achievementId", achievement);
        Map<String, Object> saved = save(token, tree, List.of(node));
        String nodeId = ((Map<String, String>) saved.get("nodeIds")).get("trees");
        decide(platformOperatorMember(), submit(token, saved).get("approvalRequestId"), "APPROVE", null);
        return new Bound(owner, String.valueOf(tree.get("treeId")), nodeId, achievement);
    }

    private Map<String, Object> result(String userId, Object attemptId) {
        return run(AttemptResults.RESULT, taker(userId), body("attemptId", attemptId));
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> lighting(Map<String, Object> result) {
        return (Map<String, Object>) result.get("lighting");
    }

    @Test
    void aPassIsPendingUntilItsNodeIsLitThenDoneWithTheNodeAndTheAchievement() {
        Bound map = mapWithAnAchievement();
        Map<String, Object> free = Map.of("tiers", List.of(body("fromScore", 0, "toScore", 5, "reward", 0)));
        String first = liveBound(map.owner(), unique("Trees"), map.treeId(), map.nodeId(), free);
        String second = liveBound(map.owner(), unique("Trees again"), map.treeId(), map.nodeId(), free);
        String taker = newTaker(unique("t-q121c"), "JP");

        Map<String, Object> passed = play(taker, first, true, true);
        assertThat(passed).containsEntry("passed", true);
        Map<String, Object> before = result(taker, passed.get("attemptId"));
        assertThat(before.get("startedAt")).isNotNull();
        assertThat(before.get("submittedAt")).isNotNull();
        assertThat(lighting(before)).containsEntry("state", "PENDING").containsEntry("nodeId", map.nodeId())
            .containsEntry("treeId", map.treeId());
        assertThat(String.valueOf(lighting(before).get("nodeName"))).contains("Old tea trees");

        deliverEvents();
        Map<String, Object> after = lighting(result(taker, passed.get("attemptId")));
        assertThat(after).containsEntry("state", "DONE").containsEntry("achievementId", map.achievementId());
        assertThat(String.valueOf(after.get("achievementName"))).contains("古树茶寻访者");

        // A second pass of the same node: lit before, so the result shows no lighting.
        Map<String, Object> again = play(taker, second, true, true);
        deliverEvents();
        assertThat(lighting(result(taker, again.get("attemptId")))).containsEntry("state", "NONE");

        // A failed attempt lights nothing.
        String failer = newTaker(unique("t-q121c-fail"), "JP");
        Map<String, Object> failed = play(failer, first, true, false);
        assertThat(failed).containsEntry("passed", false);
        assertThat(lighting(result(failer, failed.get("attemptId")))).containsEntry("state", "NONE");
    }

    @Test
    void anOrdinaryPublicationsPassLightsNothing() {
        String sponsor = newSponsor(unique("s-q121c-plain"));
        credit(sponsor, 10_000);
        String plain = livePublication(sponsor, unique("Plain"));
        String taker = newTaker(unique("t-q121c-plain"), "JP");
        Map<String, Object> passed = play(taker, plain, true, true);
        assertThat(lighting(result(taker, passed.get("attemptId")))).containsEntry("state", "NONE");
    }

    @Test
    void theFeedListsTheOtherPublicationsOfTheSameSponsor() {
        String sponsor = newSponsor(unique("s-q121c-feed"));
        credit(sponsor, 10_000);
        String one = livePublication(sponsor, unique("One"));
        String two = livePublication(sponsor, unique("Two"));
        String other = newSponsor(unique("s-q121c-other"));
        credit(other, 10_000);
        String theirs = livePublication(other, unique("Theirs"));
        String taker = taker(newTaker(unique("t-q121c-feed"), "JP"));

        List<String> ids = feed(taker, "JP", Map.of("sameSponsorAs", one)).stream()
            .map(row -> String.valueOf(row.get("publicationId"))).toList();
        assertThat(ids).contains(two).doesNotContain(one, theirs);
    }
}
