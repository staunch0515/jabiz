package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.achievement.AchievementProcesses;
import com.jabiz.quizbuks.audience.AudienceCodes;
import com.jabiz.quizbuks.tree.TreeProcesses;
import com.jabiz.quizbuks.tree.TreeRevocations;
import com.jabiz.quizbuks.tree.TreeRules;
import com.jabiz.runtime.test.TestTokens;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * P30 (board S11 「在我这里」): the five items about what a Taker did with the publication's own Sponsor. 答过 / 合格过某个知识问答
 * (their own submitted attempts on that Sponsor's publications, by quiz), 在这里答完几次 (how many they submitted), 是我的哪一层
 * (a level of that Sponsor's tier graph they lit, not revoked) and 有我的某个成就 (that Sponsor's achievement they hold).
 * The count template counts what the definitions say; the start (Java, {@code AudienceRows}), the page
 * ({@code qb.app.publication}) and the feed agree with it for every Taker; another Sponsor's records never count; the
 * save takes the Sponsor's own quizzes, tier levels and achievements only; the list's row names the levels (S10).
 */
class AudienceHereIT extends TreeItSupport {

    private static final Map<String, Object> FREE = Map.of("tiers", List.of(body("fromScore", 0, "toScore", 5,
        "reward", 0)));

    @Test
    void theItemsCountWhatTheTakerDidWithThisSponsorOnlyAndEveryPathAgrees() {
        String sponsor = newSponsor(unique("s-p30"));
        credit(sponsor, 100_000);
        String token = sponsorToken(sponsor);
        String other = newSponsor(unique("s-p30-other"));
        credit(other, 100_000);

        // The Sponsor's tier graph: 茶客 (its achievement 茶友 granted on lighting) and 高级茶客, each lit by a pass.
        String teaFriend = achievement(token, "Tea friend");
        Map<String, Object> guestNode = node(null, "guest", "Guest", all(passed()));
        guestNode.put("achievementId", teaFriend);
        Map<String, Object> tiers = tierGraph(token, "Tea levels", List.of(guestNode,
            node(null, "senior", "Senior", all(passed()))));
        String treeId = String.valueOf(tiers.get("treeId"));
        String guest = nodeIds(tiers).get("guest");
        String senior = nodeIds(tiers).get("senior");
        String guestPub = liveBound(sponsor, unique("P30 guest"), treeId, guest, FREE);
        String seniorPub = liveBound(sponsor, unique("P30 senior"), treeId, senior, FREE);
        String plainPub = liveWith(sponsor, "P30 plain");
        String otherPub = liveWith(other, "P30 elsewhere");
        String guestQuiz = quizOf(guestPub);
        String plainQuiz = quizOf(plainPub);

        // one: passed 茶客's. two: both levels, and failed the plain one. three: passed only the other Sponsor's, and
        // started the plain one without submitting it. four: both levels, 高级茶客's lighting then revoked.
        String one = verifiedTaker(unique("t-p30-one"));
        String two = verifiedTaker(unique("t-p30-two"));
        String three = verifiedTaker(unique("t-p30-three"));
        String four = verifiedTaker(unique("t-p30-four"));
        assertThat(play(one, guestPub, true, true)).containsEntry("passed", true);
        for (String taker : List.of(two, four)) {
            assertThat(play(taker, guestPub, true, true)).containsEntry("passed", true);
            assertThat(play(taker, seniorPub, true, true)).containsEntry("passed", true);
        }
        assertThat(play(two, plainPub, false, false)).containsEntry("passed", false);
        assertThat(play(three, otherPub, true, true)).containsEntry("passed", true);
        assertThat(start(taker(three), plainPub)).containsKey("attemptId");
        deliverEvents();
        deliverEvents();
        Object fourSenior = query("SELECT lit_id FROM qb_tree_lit_version WHERE subject_id = ? AND node_id = ?", four,
            senior).getFirst().get("lit_id");
        Map<String, Object> asked = run(TreeRevocations.REVOKE, platformOperatorMember(), body("litId", fourSenior,
            "reason", "Answers shared"));
        decide(platformOperatorMember(), asked.get("approvalRequestId"), "APPROVE", null);
        deliverEvents();
        // Who holds 茶友 now (a lighting's revocation may take its award with it): read, then expected of every path.
        Set<String> friends = holders(teaFriend, List.of(one, two, three, four));
        assertThat(friends).contains(one, two).doesNotContain(three);

        record Case(List<Map<String, Object>> criteria, Set<String> matched) {
        }
        List<Case> cases = List.of(
            new Case(List.of(condition("hereAnswered", List.of(plainQuiz), null, null)), Set.of(two)),
            new Case(List.of(condition("herePassed", List.of(plainQuiz), null, null)), Set.of()),
            new Case(List.of(condition("herePassed", List.of(guestQuiz), null, null)), Set.of(one, two, four)),
            new Case(List.of(condition("hereAnswers", null, 1, 1000)), Set.of(one, two, four)),
            new Case(List.of(condition("hereAnswers", null, 3, 1000)), Set.of(two)),
            new Case(List.of(condition("hereTier", List.of(senior), null, null)), Set.of(two)),
            new Case(List.of(condition("hereTier", List.of(guest, senior), null, null)), Set.of(one, two, four)),
            new Case(List.of(condition("hereAchievement", List.of(teaFriend), null, null)), friends),
            new Case(List.of(condition("hereTier", List.of(guest), null, null),
                condition("hereAnswers", null, 2, 1000)), Set.of(two, four)));
        String auditor = TestTokens.bearer(tokens, "p30-auditor", QbPermissions.AUDIENCE_SYSTEM);
        for (Case c : cases) {
            // The count template (no other Taker of this schema did anything with this Sponsor).
            String draft = draft(token, version(token, "Here quiz"), "Here");
            run("QB_PUBLICATION_AUDIENCE_SAVE", token, body("publicationId", draft, "criteria",
                new ArrayList<>(c.criteria())));
            Map<String, Object> params = new HashMap<>();
            params.put("publicationId", draft);
            params.put("at", clock.instant().toString());
            params.put("publisherId", sponsor);
            assertThat(((Number) items("qb.system.audience-count", auditor, Map.of("params", params)).getFirst()
                .get("takers")).longValue()).as("count " + c.criteria()).isEqualTo(c.matched().size());

            // The page, the feed and the start, Taker by Taker.
            String live = liveWith(sponsor, "Here live", c.criteria().toArray(Map[]::new));
            for (String taker : List.of(one, two, three, four)) {
                boolean expected = c.matched().contains(taker);
                Map<String, Object> pageParams = Map.of("publicationId", live, "at", clock.instant().toString(),
                    "country", "JP");
                assertThat(items("qb.app.publication", taker(taker), Map.of("params", pageParams))).singleElement()
                    .satisfies(row -> assertThat(row.get("matched")).as("page " + taker + " " + c.criteria())
                        .isEqualTo(expected));
                assertThat(items("qb.app.feed", taker(taker), Map.of("params", Map.of("at",
                    clock.instant().toString(), "country", "JP"), "limit", 500)))
                    .extracting(row -> row.get("publicationId")).as("feed " + taker + " " + c.criteria())
                    .matches(ids -> ids.contains(live) == expected);
                if (expected) {
                    assertThat(start(taker(taker), live)).as("start " + taker).containsKey("attemptId");
                } else {
                    assertThat(codes(refused("QB_ATTEMPT_START", taker(taker), body("publicationId", live), 422)))
                        .as("start " + taker + " " + c.criteria()).containsExactly(AudienceCodes.NOT_MATCHED);
                }
            }
        }

        // S10: the list's row names the levels its 是我的哪一层 names, in the graph's order.
        String forLevels = liveWith(sponsor, "For the senior", condition("hereTier", List.of(senior, guest), null,
            null));
        assertThat(items("qb.sponsor.publications", token, Map.of("limit", 200)).stream()
            .filter(row -> forLevels.equals(row.get("publicationId"))).findFirst().orElseThrow().get("tiers"))
            .asString().contains("Guest").contains("Senior")
            .satisfies(text -> assertThat(text.indexOf("Guest")).isLessThan(text.indexOf("Senior")));
        assertThat(items("qb.sponsor.publications", token, Map.of("limit", 200)).stream()
            .filter(row -> plainPub.equals(row.get("publicationId"))).findFirst().orElseThrow().get("tiers")).isNull();

        // What the editor offers: the Sponsor's own quizzes with a version, its tier levels and achievements.
        List<Map<String, Object>> offered = items("qb.sponsor.audience-here-values", token, Map.of("limit", 1000));
        assertThat(offered).filteredOn(row -> "TIER".equals(row.get("kind"))).extracting(row -> row.get("valueId"))
            .containsExactly(guest, senior);
        assertThat(offered).filteredOn(row -> "QUIZ".equals(row.get("kind"))).extracting(row -> row.get("valueId"))
            .contains(guestQuiz, plainQuiz).doesNotContain(quizOf(otherPub));
        assertThat(offered).filteredOn(row -> "ACHIEVEMENT".equals(row.get("kind")))
            .extracting(row -> row.get("valueId")).containsExactly(teaFriend);
    }

    @Test
    void theSaveTakesTheSponsorsOwnValuesOnly() {
        String sponsor = newSponsor(unique("s-p30-save"));
        credit(sponsor, 100_000);
        String token = sponsorToken(sponsor);
        String other = newSponsor(unique("s-p30-save-other"));
        credit(other, 100_000);
        String otherToken = sponsorToken(other);
        String theirQuiz = quizOf(liveWith(other, "Theirs"));
        String theirAchievement = achievement(otherToken, "Theirs");
        Map<String, Object> theirTiers = tierGraph(otherToken, "Their levels", List.of(node(null, "n", "Level",
            all(passed()))));
        // A knowledge map of the Sponsor's own: its nodes are no levels.
        Map<String, Object> knowledge = inEffect(token, "Knowledge", List.of(node(null, "k", "Basics", all(passed()))));
        Map<String, Object> mine = tierGraph(token, "My levels", List.of(node(null, "n", "Level", all(passed()))));
        String myQuiz = quizOf(liveWith(sponsor, "Mine"));
        String myAchievement = achievement(token, "Mine");

        for (Map<String, Object> wrong : List.of(
            condition("hereAnswered", List.of(theirQuiz), null, null),
            condition("herePassed", List.of(theirQuiz), null, null),
            condition("hereAchievement", List.of(theirAchievement), null, null),
            condition("hereTier", List.of(nodeIds(theirTiers).get("n")), null, null),
            condition("hereTier", List.of(nodeIds(knowledge).get("k")), null, null))) {
            String draft = draft(token, version(token, "Wrong"), "Wrong");
            assertThat(codes(refused("QB_PUBLICATION_AUDIENCE_SAVE", token, body("publicationId", draft, "criteria",
                new ArrayList<>(List.of(wrong))), 422))).as(String.valueOf(wrong))
                .containsExactly(AudienceCodes.OPTION);
        }
        String draft = draft(token, version(token, "Right"), "Right");
        run("QB_PUBLICATION_AUDIENCE_SAVE", token, body("publicationId", draft, "criteria", new ArrayList<>(List.of(
            condition("hereAnswered", List.of(myQuiz), null, null),
            condition("herePassed", List.of(myQuiz), null, null),
            condition("hereAnswers", null, 2, 1000),
            condition("hereTier", List.of(nodeIds(mine).get("n")), null, null),
            condition("hereAchievement", List.of(myAchievement), null, null)))));
        assertThat(query("SELECT criterion_key FROM qb_publication_criterion WHERE publication_id = ?::uuid", draft))
            .extracting(row -> row.get("criterion_key")).containsExactlyInAnyOrder("hereAnswered", "herePassed",
                "hereAnswers", "hereTier", "hereAchievement");
        // 在这里答完几次 is at least once: 0 is every Taker, as no condition.
        assertThat(codes(refused("QB_PUBLICATION_AUDIENCE_SAVE", token, body("publicationId", draft, "criteria",
            new ArrayList<>(List.of(condition("hereAnswers", null, 0, 1000)))), 422))).isNotEmpty();
    }

    /** A Taker in Japan whose address is verified (the count counts only those, as every QuizBuks write needs). */
    private String verifiedTaker(String name) {
        String userId = newTaker(name, "JP");
        List<String> columns = query("SELECT column_name FROM information_schema.columns WHERE table_schema = "
            + "current_schema() AND table_name = 'sec_user_version' AND column_name NOT IN ('row_id', 'version_no', "
            + "'verified_email') ORDER BY ordinal_position").stream().map(row -> (String) row.get("column_name"))
            .toList();
        String list = String.join(", ", columns);
        execute("INSERT INTO sec_user_version (" + list + ", version_no, verified_email) SELECT " + list
            + ", version_no + 1, email FROM sec_user_version WHERE user_id = ?::uuid ORDER BY version_no DESC LIMIT 1",
            userId);
        return userId;
    }

    private Set<String> holders(String achievementId, List<String> takers) {
        Set<String> held = new java.util.HashSet<>();
        for (String taker : takers) {
            List<String> revoked = revokedAwards("USER", taker);
            boolean holds = query("SELECT CAST(award_id AS text) AS a FROM qb_achievement_award_version "
                + "WHERE subject_kind = 'USER' AND subject_id = ? AND achievement_id = ?", taker, achievementId).stream()
                .anyMatch(row -> !revoked.contains((String) row.get("a")));
            if (holds) {
                held.add(taker);
            }
        }
        return held;
    }

    private String quizOf(String publicationId) {
        return String.valueOf(card(publicationId).get("quiz_id"));
    }

    @SuppressWarnings("unchecked")
    private static Map<String, String> nodeIds(Map<String, Object> saved) {
        return (Map<String, String>) saved.get("nodeIds");
    }

    private String achievement(String token, String name) {
        Map<String, Object> input = new LinkedHashMap<>();
        input.put("name", Map.of("en", name));
        return (String) run(AchievementProcesses.SAVE, token, input).get("achievementId");
    }

    /** A tier graph (kind TIERS) of the Sponsor's, in effect. */
    private Map<String, Object> tierGraph(String token, String name, List<Map<String, Object>> nodes) {
        Map<String, Object> tree = run(TreeProcesses.CREATE, token, body("ownerKind", "SPONSOR", "name", name(name)));
        Map<String, Object> input = new LinkedHashMap<>();
        input.put("treeId", tree.get("treeId"));
        input.put("baseRevision", tree.get("revision"));
        input.put("name", name(name));
        input.put("kind", TreeRules.KIND_TIERS);
        input.put("nodes", nodes);
        Map<String, Object> saved = run(TreeProcesses.SAVE, token, input);
        assertThat((List<?>) saved.get("problems")).isEmpty();
        decide(platformOperatorMember(), submit(token, saved).get("approvalRequestId"), "APPROVE", null);
        return saved;
    }

    private Map<String, Object> inEffect(String token, String name, List<Map<String, Object>> nodes) {
        Map<String, Object> tree = run(TreeProcesses.CREATE, token, body("ownerKind", "SPONSOR", "name", name(name)));
        Map<String, Object> saved = save(token, tree, nodes);
        assertThat((List<?>) saved.get("problems")).isEmpty();
        decide(platformOperatorMember(), submit(token, saved).get("approvalRequestId"), "APPROVE", null);
        return saved;
    }

    @SafeVarargs
    private String liveWith(String sponsorId, String name, Map<String, Object>... criteria) {
        String token = sponsorToken(sponsorId);
        String versionId = version(token, name + " quiz");
        Instant now = clock.instant();
        Map<String, Object> save = complete(versionId, name, now, now.plus(Duration.ofDays(7)));
        save.put("maxWinners", 1000);
        save.put("regions", List.of("GLOBAL"));
        String publicationId = (String) run("QB_PUBLICATION_SAVE", token, save).get("publicationId");
        if (criteria.length > 0) {
            run("QB_PUBLICATION_AUDIENCE_SAVE", token, body("publicationId", publicationId, "criteria",
                new ArrayList<>(List.of(criteria))));
        }
        assertThat(run("QB_PUBLICATION_SUBMIT", token, body("publicationId", publicationId)).get("status"))
            .isIn("LIVE", "SCHEDULED");
        return publicationId;
    }

    private static Map<String, Object> condition(String key, List<String> options, Integer min, Integer max) {
        Map<String, Object> condition = new HashMap<>();
        condition.put("key", key);
        condition.put("options", options);
        condition.put("min", min);
        condition.put("max", max);
        return condition;
    }
}
