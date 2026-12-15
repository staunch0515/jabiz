package com.jabiz.quizbuks.it;

import static org.assertj.core.api.Assertions.assertThat;

import com.jabiz.quizbuks.achievement.AchievementProcesses;
import com.jabiz.quizbuks.achievement.AchievementRecords;
import com.jabiz.quizbuks.page.SponsorPageProcesses;
import com.jabiz.quizbuks.play.AttemptResults;
import com.jabiz.quizbuks.play.PlayCodes;
import com.jabiz.quizbuks.play.QbPlay;
import com.jabiz.quizbuks.setup.QbParams;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestMethodOrder;
import tools.jackson.databind.json.JsonMapper;

/**
 * Q126 (the requester's decisions of 2026-12-13, operations.md §7.67): a knowledge quiz of the official Sponsor that
 * gives nothing may be tried again after a fail; a fail tells only how many questions were right (the server returns
 * neither the correct answers nor the explanations, not even through the Taker's own dataset), counts in no record,
 * achievement or pass count, and the next round replaces it; a publication with any reward stays one attempt per Taker.
 */
// The tests share a schema, and so the official Sponsor's parameter.
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class OfficialRetakeIT extends TreeItSupport {

    private static final JsonMapper JSON = JsonMapper.builder().build();

    private Gate official;

    /** A free quiz bound to a platform map's node, whose publisher is named the official Sponsor. */
    private Gate official() {
        if (official == null) {
            official = gate();
            setControlledParam(QbParams.ACHIEVEMENT_OFFICIAL_OWNER, publisherOf(official.publicationId()),
                QbParams.ACHIEVEMENT_OFFICIAL_OWNER_KIND);
        }
        return official;
    }

    private static String publisherOf(String publicationId) {
        return String.valueOf(query("SELECT publisher_id FROM qb_publication_card WHERE publication_id = CAST(? AS uuid)",
            publicationId).getFirst().get("publisher_id"));
    }

    private static List<Map<String, Object>> attemptsOf(String userId, String publicationId) {
        return query("SELECT * FROM qb_attempt WHERE user_id = ? AND publication_id = CAST(? AS uuid)", userId,
            publicationId);
    }

    private static Map<String, Object> counts(String publicationId) {
        return query("SELECT * FROM qb_publication_counter WHERE publication_id = CAST(? AS uuid)", publicationId)
            .getFirst();
    }

    private Map<String, Object> page(String token, String publicationId) {
        return items("qb.app.publication", token, Map.of("params", Map.of("publicationId", publicationId, "at",
            clock.instant().toString(), "country", "JP")))
            .getFirst();
    }

    private List<Map<String, Object>> events(String token, String handle) {
        return items("qb.app.sponsor-events", token, Map.of("params", Map.of("handle", handle), "limit", 50));
    }

    private List<Map<String, Object>> past(String token, String handle) {
        return items("qb.app.sponsor-past-publications", token, Map.of("params", Map.of("handle", handle, "at",
            clock.instant().toString(), "language", "en"), "limit", 50));
    }

    private String newTaker(String name) {
        String taker = verifiedUser(unique(name));
        profile(taker, "JP");
        return taker;
    }

    /**
     * One source (the requester, 2026-12-15: 「如果那两个页面的 logo 不是来自一个地方，说明你的设计有问题」): the official
     * Sponsor's picture is its avatar, the same file on the home's post, the quiz's page (a quiz of the platform's map:
     * 「全部圆形（发起方）」) and its own page (the mini site). Only what the platform owns is its mark.
     */
    @Test
    @Order(0)
    @SuppressWarnings("unchecked")
    void theOfficialSponsorsPictureIsOneFileOnEveryPage() {
        Gate gate = official();
        String owner = publisherOf(gate.publicationId());
        String ownerToken = sponsorToken(owner);
        String avatar = (String) upload(com.jabiz.quizbuks.identity.QbAccounts.AVATAR_POLICY,
            com.jabiz.runtime.test.FileSamples.jpeg(256, 256), "avatar.jpg", "image/jpeg", ownerToken)
            .expectStatus().isCreated().expectBody(MAP).returnResult().getResponseBody().get("fileId");
        saveSponsorProfile(ownerToken, body("displayName", "Study", "company", "Study Well", "intro", "Hello",
            "avatar", avatar));
        String handle = "q126-pic-" + UUID.randomUUID().toString().substring(0, 8);
        run(SponsorPageProcesses.SAVE, ownerToken, body("handle", handle, "language", "en", "headline", "Learn",
            "website", "https://example.com"));
        Map<String, Object> submitted = run(SponsorPageProcesses.SUBMIT, ownerToken, body());
        run("APPROVAL_DECIDE", sponsorReviewer(), body("requestId", submitted.get("approvalRequestId"),
            "decision", "APPROVE"));
        deliverEvents();
        String taker = taker(newTaker("q126-picture"));

        Map<String, Object> post = items("qb.app.feed", taker, Map.of("params", Map.of("at",
            clock.instant().toString(), "country", "JP"), "limit", 200)).stream()
            .filter(row -> gate.publicationId().equals(row.get("publicationId"))).findFirst().orElseThrow();
        Map<String, Object> detail = page(taker, gate.publicationId());
        Map<String, Object> site = ((List<Map<String, Object>>) client.get()
            .uri("/api/public/queries/qb.public.sponsor-page?p.handle=" + handle).exchange()
            .expectStatus().isOk().expectBody(MAP).returnResult().getResponseBody().get("items")).getFirst();

        for (Map<String, Object> row : List.of(post, detail)) {
            assertThat(row).containsEntry("sponsorAvatar", avatar);
        }
        assertThat(site).containsEntry("logo", avatar);
    }

    @Test
    @Order(1)
    @SuppressWarnings("unchecked")
    void aFailTellsOnlyTheCountAndTheQuizIsTriedAgainUntilPassed() throws Exception {
        Gate gate = official();
        String taker = newTaker("q126-retake");
        String token = taker(taker);

        String first = (String) start(token, gate.publicationId()).get("attemptId");
        assertThat(((Number) attemptsOf(taker, gate.publicationId()).getFirst().get("round")).intValue()).isEqualTo(1);
        // One right of two, below the pass mark (3 points): a fail.
        Map<String, Object> failed = submit(token, first, answers(true, false));
        assertThat(failed).containsEntry("passed", false).containsEntry("retakeable", true).containsEntry("retakeOpen", true)
            .containsEntry("rightCount", 1).containsEntry("questions", List.of());
        assertThat(JSON.writeValueAsString(failed)).doesNotContain("\"correct\"").doesNotContain("explanation");
        // Not stored either: the Taker's own dataset returns the row.
        Map<String, Object> row = attemptsOf(taker, gate.publicationId()).getFirst();
        assertThat(row.get("result")).isNull();
        assertThat(((Number) row.get("right_count")).intValue()).isEqualTo(1);
        assertThat(rows(QbPlay.TAKER_ATTEMPTS, token)).singleElement().satisfies(mine -> {
            assertThat(mine.get("result")).isNull();
            assertThat(JSON.writeValueAsString(mine)).doesNotContain("\"correct\"");
        });
        // The result read again says the same and no more.
        Map<String, Object> result = run(AttemptResults.RESULT, token, body("attemptId", first));
        assertThat(result).containsEntry("passed", false).containsEntry("retakeable", true)
            .containsEntry("retakeOpen", true).containsEntry("rightCount", 1).containsEntry("questions", List.of()).containsEntry("result", List.of());
        assertThat(JSON.writeValueAsString(result)).doesNotContain("\"correct\"").doesNotContain("explanation");

        // The page offers another try ("再挑战"); the fail is in no record of the Taker's.
        assertThat(page(token, gate.publicationId())).containsEntry("myRetakeable", true).containsEntry("retakes", true)
            .containsEntry("canStart", true);
        assertThat(items("qb.app.history", token, Map.of())).isEmpty();
        assertThat(((Number) items("qb.app.activity", token, Map.of("params", Map.of("zone", "UTC", "at",
            clock.instant().toString()))).getFirst().get("answered")).intValue()).isZero();

        // Again: round 2 replaces the fail (shuffled anew by the round), and a pass shows everything.
        String second = (String) start(token, gate.publicationId()).get("attemptId");
        assertThat(second).isNotEqualTo(first);
        assertThat(attemptsOf(taker, gate.publicationId())).singleElement().satisfies(attempt -> {
            assertThat(attempt).containsEntry("attempt_id", second);
            assertThat(((Number) attempt.get("round")).intValue()).isEqualTo(2);
        });
        Map<String, Object> passed = submit(token, second, answers(true, true));
        assertThat(passed).containsEntry("passed", true).containsEntry("retakeable", false).containsEntry("retakeOpen", false)
            .containsEntry("rightCount", 2);
        assertThat((List<Map<String, Object>>) passed.get("questions")).hasSize(2)
            .allSatisfy(q -> assertThat(q.get("correct")).isNotNull());
        Map<String, Object> review = run(AttemptResults.RESULT, token, body("attemptId", second));
        assertThat(review).containsEntry("retakeable", false);
        assertThat((List<?>) review.get("result")).hasSize(2);
        assertThat(attemptsOf(taker, gate.publicationId()).getFirst().get("result")).isNotNull();

        // The pass is final: no third round.
        assertThat(String.valueOf(refused("QB_ATTEMPT_START", token, body("publicationId", gate.publicationId()), 422)
            .get("violations"))).contains(PlayCodes.ALREADY_TAKEN);
        assertThat(page(token, gate.publicationId())).containsEntry("myRetakeable", false)
            .containsEntry("canStart", false);
        assertThat(items("qb.app.history", token, Map.of())).singleElement()
            .satisfies(h -> assertThat(h).containsEntry("attemptId", second));
        // The publication's counters count every try (completions), the pass once.
        Map<String, Object> counts = counts(gate.publicationId());
        assertThat(((Number) counts.get("completions")).intValue()).isEqualTo(2);
        assertThat(((Number) counts.get("passes")).intValue()).isEqualTo(1);
    }

    @Test
    @Order(2)
    void aPublicationWithAReward_orAnotherSponsors_staysOneAttempt() {
        official();
        // Another Sponsor's free quiz bound to a map: not the official Sponsor's, so one attempt.
        Gate other = gate();
        String taker = newTaker("q126-other");
        String token = taker(taker);
        String attemptId = (String) start(token, other.publicationId()).get("attemptId");
        Map<String, Object> failed = submit(token, attemptId, answers(true, false));
        assertThat(failed).containsEntry("passed", false).containsEntry("retakeable", false)
            .containsEntry("retakeOpen", false);
        assertThat((List<?>) failed.get("questions")).hasSize(2);
        assertThat(attemptsOf(taker, other.publicationId()).getFirst().get("round")).isNull();
        assertThat(String.valueOf(refused("QB_ATTEMPT_START", token, body("publicationId", other.publicationId()), 422)
            .get("violations"))).contains(PlayCodes.ALREADY_TAKEN);
        assertThat(page(token, other.publicationId())).containsEntry("myRetakeable", false)
            .containsEntry("retakes", false).containsEntry("canStart", false);

        // The official Sponsor's quiz with a reward: one attempt as well.
        credit(publisherOf(official().publicationId()), 1_000);
        String rewarded = liveBound(publisherOf(official().publicationId()), unique("Rewarded"), official().treeId(),
            official().nodeId(), Map.of("tiers", List.of(body("fromScore", 0, "toScore", 2, "reward", 0),
                body("fromScore", 3, "toScore", 5, "reward", 10))));
        String second = newTaker("q126-rewarded");
        String secondToken = taker(second);
        String secondAttempt = (String) start(secondToken, rewarded).get("attemptId");
        assertThat(submit(secondToken, secondAttempt, answers(true, false))).containsEntry("passed", false)
            .containsEntry("retakeable", false);
        assertThat(String.valueOf(refused("QB_ATTEMPT_START", secondToken, body("publicationId", rewarded), 422)
            .get("violations"))).contains(PlayCodes.ALREADY_TAKEN);
        // The page's 机会 row: one per person (the template's rule is Retakes.retakeable's).
        assertThat(page(secondToken, rewarded)).containsEntry("retakes", false);
    }

    @Test
    @Order(3)
    void onlyThePassingAttemptCountsForAchievements() {
        Gate gate = official();
        String owner = publisherOf(gate.publicationId());
        Map<String, Object> input = new LinkedHashMap<>();
        input.put("name", Map.of("en", "First answer"));
        input.put("recordRule", Map.of("finished", 1));
        Map<String, Object> saved = run(AchievementProcesses.SAVE, sponsorToken(owner), input);
        String achievementId = (String) saved.get("achievementId");

        String taker = newTaker("q126-record");
        String token = taker(taker);
        String first = (String) start(token, gate.publicationId()).get("attemptId");
        assertThat(submit(token, first, answers(true, false))).containsEntry("passed", false);
        AchievementRecords.EvaluateOutput none = (AchievementRecords.EvaluateOutput) systemRun(
            AchievementRecords.EVALUATE, body("subjectKind", "USER", "subjectId", taker));
        assertThat(none.recordAwards()).isEmpty();

        String second = (String) start(token, gate.publicationId()).get("attemptId");
        assertThat(submit(token, second, answers(true, true))).containsEntry("passed", true);
        AchievementRecords.EvaluateOutput got = (AchievementRecords.EvaluateOutput) systemRun(
            AchievementRecords.EVALUATE, body("subjectKind", "USER", "subjectId", taker));
        assertThat(got.recordAwards()).containsExactly(achievementId);
        // The tally counts the one attempt that passed.
        assertThat(((Number) query("SELECT finished FROM qb_achievement_tally WHERE user_id = ? AND owner_id = ?",
            taker, owner).getFirst().get("finished")).intValue()).isEqualTo(1);
    }

    @Test
    @Order(4)
    void theSponsorsSiteShowsNoFailThatMayBeRetaken() {
        Gate gate = official();
        String owner = publisherOf(gate.publicationId());
        String ownerToken = sponsorToken(owner);
        saveSponsorProfile(ownerToken, body("displayName", "Study", "company", "Study Well", "intro", "Hello"));
        String handle = "q126-" + UUID.randomUUID().toString().substring(0, 8);
        run(SponsorPageProcesses.SAVE, ownerToken, body("handle", handle, "language", "en", "headline", "Learn",
            "website", "https://example.com"));
        Map<String, Object> submitted = run(SponsorPageProcesses.SUBMIT, ownerToken, body());
        run("APPROVAL_DECIDE", sponsorReviewer(), body("requestId", submitted.get("approvalRequestId"),
            "decision", "APPROVE"));
        deliverEvents();

        String failingId = newTaker("q126-site-fail");
        String failing = taker(failingId);
        String failed = (String) start(failing, gate.publicationId()).get("attemptId");
        assertThat(submit(failing, failed, answers(true, false))).containsEntry("passed", false);
        String passingId = newTaker("q126-site-pass");
        String passing = taker(passingId);
        String fail = (String) start(passing, gate.publicationId()).get("attemptId");
        submit(passing, fail, answers(true, false));
        String pass = (String) start(passing, gate.publicationId()).get("attemptId");
        assertThat(submit(passing, pass, answers(true, true))).containsEntry("passed", true);

        // 往来: no result of a fail; the passing round only.
        assertThat(events(failing, handle)).noneSatisfy(e -> assertThat(e).containsEntry("kind", "RESULT"));
        assertThat(events(passing, handle)).filteredOn(e -> "RESULT".equals(e.get("kind"))).singleElement()
            .satisfies(e -> assertThat(e).containsEntry("ref", pass).containsEntry("passed", true));
        // 已结束: once it has ended, the fail is not "answered", the pass is.
        clock.advance(java.time.Duration.ofDays(400));
        failing = taker(failingId);
        passing = taker(passingId);
        // Ended: the fail still shows no answers, and 再挑战 is no longer offered (the start refuses it anyway).
        assertThat(run(AttemptResults.RESULT, failing, body("attemptId", failed))).containsEntry("retakeable", true)
            .containsEntry("retakeOpen", false).containsEntry("result", List.of());
        refused("QB_ATTEMPT_START", failing, body("publicationId", gate.publicationId()), 422);
        assertThat(past(failing, handle)).filteredOn(p -> gate.publicationId().equals(p.get("publicationId")))
            .singleElement().satisfies(p -> assertThat(p).containsEntry("answered", false));
        assertThat(past(passing, handle)).filteredOn(p -> gate.publicationId().equals(p.get("publicationId")))
            .singleElement().satisfies(p -> assertThat(p).containsEntry("answered", true)
                .containsEntry("myPassed", true));
    }

    /**
     * The requester's rule (2026-12-15): once the interface language is chosen, everything follows it. A fail that
     * may be retaken no longer decides the language: the page, and so the next round, are in the language asked now;
     * only an attempt in progress keeps its own.
     */
    @Test
    // First: the last test ends the official publication.
    @Order(0)
    void aRetakeIsShownAndStartedInTheLanguageAskedNow_notTheFailedOnes() {
        Gate gate = official();
        String publicationId = gate.publicationId();
        String main = String.valueOf(query("SELECT language FROM qb_publication_card WHERE publication_id = CAST(? AS uuid)",
            publicationId).getFirst().get("language"));
        String other = "ja".equals(main) ? "en" : "ja";
        // Offered in two languages (the version's texts fall back to its base; only the choice matters here).
        execute("UPDATE qb_publication_card SET languages = ? WHERE publication_id = CAST(? AS uuid)",
            main + "," + other, publicationId);
        String taker = newTaker("retake-language");
        String token = taker(taker);

        String first = (String) run("QB_ATTEMPT_START", token, body("publicationId", publicationId, "language", other))
            .get("attemptId");
        // In progress: the attempt's own language, whatever the interface asks.
        assertThat(page(token, publicationId, main)).containsEntry("displayLanguage", other);
        assertThat(submit(token, first, answers(true, false))).containsEntry("passed", false);

        // Failed, the interface switched: the page is in the language asked now, as for someone who never answered.
        assertThat(page(token, publicationId, main)).containsEntry("myRetakeable", true)
            .containsEntry("displayLanguage", main);
        assertThat(page(token, publicationId, other)).containsEntry("displayLanguage", other);
        // 再挑战 starts in the language the page shows (the App sends it), and the page follows the new round.
        String second = (String) run("QB_ATTEMPT_START", token, body("publicationId", publicationId, "language", main))
            .get("attemptId");
        assertThat(attemptsOf(taker, publicationId)).singleElement().satisfies(attempt -> assertThat(attempt)
            .containsEntry("attempt_id", second).containsEntry("language", main));
        assertThat(page(token, publicationId, other)).containsEntry("displayLanguage", main);
        // Ended (passed), the page follows the interface again; the result itself is read in the round's language.
        assertThat(submit(token, second, answers(true, true))).containsEntry("passed", true);
        assertThat(page(token, publicationId, other)).containsEntry("displayLanguage", other);
    }

    /** The page for a taker whose interface is in {@code language} (the template reads it as :__language). */
    private Map<String, Object> page(String token, String publicationId, String language) {
        return itemsIn("qb.app.publication", token, Map.of("params", Map.of("publicationId", publicationId, "at",
            clock.instant().toString(), "country", "JP")), language)
            .getFirst();
    }
}
