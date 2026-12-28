package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.settings.FeedSorts;
import com.jabiz.quizbuks.settings.QbSettings;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Q127 package H (boards ①s, ①s2): the four orders of the home feed, each as the App asks for it (the columns of
 * {@code FEED_SORTS} in {@code quizbuks-web/app/src/qb/play.ts}, written again here), over quizzes and a video
 * publication together; and the choice remembered on the scholar's settings.
 */
class FeedSortIT extends VideoAudienceItSupport {

    /** The columns of each order, as the App's {@code FEED_SORTS} has them. */
    static final Map<String, List<Map<String, Object>>> SORTS = Map.of(
        FeedSorts.REWARD, List.of(by("maxReward", false), by("videoLast", true), by("startAt", false)),
        FeedSorts.NEWEST, List.of(by("startAt", false)),
        FeedSorts.ENDING, List.of(by("endAt", true), by("startAt", false)),
        FeedSorts.PASSED, List.of(by("passes", false), by("videoLast", true), by("startAt", false)));

    static Map<String, Object> by(String field, boolean asc) {
        return Map.of("field", field, "asc", asc);
    }

    /** The home in an order, of the publications named only. */
    List<Object> home(String token, String sort, Set<String> mine) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("params", Map.of("at", clock.instant().toString(), "country", "JP"));
        body.put("sorts", SORTS.get(sort));
        body.put("limit", 200);
        return items("qb.app.feed", token, body).stream().map(row -> row.get("publicationId"))
            .filter(mine::contains).toList();
    }

    @Test
    void eachOrderOfTheHomeOverQuizzesAndAVideo() {
        assertThat(SORTS.keySet()).containsExactlyInAnyOrderElementsOf(FeedSorts.ALL);
        String sponsor = newSponsor(unique("s-q127h"));
        credit(sponsor, 100_000);
        Instant now = clock.instant();
        // The highest reward (100), started two days ago, a week to go.
        String rich = livePublication(sponsor, unique("Q127h rich"), Map.of("startAt",
            now.minus(Duration.ofDays(2)).toString()));
        // No reward, the oldest; one scholar passed it.
        Map<String, Object> freeOf = new LinkedHashMap<>(FREE);
        freeOf.put("startAt", now.minus(Duration.ofDays(3)).toString());
        String free = livePublication(sponsor, unique("Q127h free"), freeOf);
        // 20 at most, the newest quiz, the first to end.
        String cheap = livePublication(sponsor, unique("Q127h cheap"), Map.of("endAt",
            now.plus(Duration.ofDays(1)).toString(), "tiers", List.of(body("fromScore", 0, "toScore", 4, "reward", 0),
                body("fromScore", 5, "toScore", 5, "reward", 20))));
        play(newTaker(unique("t-q127h-passed"), "JP"), free, true, true);
        // The video: newer than every quiz, no reward, nobody passes it, the last to end.
        advance(Duration.ofMinutes(1));
        String video = liveVideo(sponsor);
        advance(Duration.ofMinutes(1));
        Set<String> mine = Set.of(rich, free, cheap, video);
        String token = taker(newTaker(unique("t-q127h"), "JP"));

        // ①s: the highest reward first; a quiz without a reward still before the video, which has none to give.
        assertThat(home(token, FeedSorts.REWARD, mine)).containsExactly(rich, cheap, free, video);
        // ①s2: quizzes and videos together by their start.
        assertThat(home(token, FeedSorts.NEWEST, mine)).containsExactly(video, cheap, rich, free);
        // The soonest to end; of the two ending together the newer first.
        assertThat(home(token, FeedSorts.ENDING, mine)).containsExactly(cheap, rich, free, video);
        // The most passed; the video after the quizzes nobody passed.
        assertThat(home(token, FeedSorts.PASSED, mine)).containsExactly(free, cheap, rich, video);

        // The same list whatever the order: the order is no filter (the audience and the language rules are as before).
        assertThat(home(token, FeedSorts.NEWEST, mine)).containsExactlyInAnyOrderElementsOf(
            home(token, FeedSorts.REWARD, mine));
        // A watched video leaves the home in every order.
        watch(token, video);
        for (String sort : FeedSorts.ALL) {
            assertThat(home(token, sort, mine)).as(sort).doesNotContain(video).hasSize(3);
        }
    }

    @Test
    void theOrderChosenIsRememberedOnTheAccount() {
        String takerId = newTaker(unique("t-q127h-choice"), "JP");
        String token = taker(takerId);
        // Never chosen: no row; a save of something else says the default and stores none.
        assertThat(rows(QbSettings.MY_DATASET, token)).isEmpty();
        assertThat(run("QB_SETTINGS_SAVE", token, body("soundOn", false)))
            .containsEntry("feedSort", FeedSorts.DEFAULT).containsEntry("soundOn", false);
        assertThat(rows(QbSettings.MY_DATASET, token)).singleElement()
            .satisfies(row -> assertThat(row.get("feedSort")).isNull());

        for (String sort : FeedSorts.ALL) {
            assertThat(run("QB_SETTINGS_SAVE", token, body("feedSort", sort))).as(sort).containsEntry("feedSort", sort)
                .containsEntry("soundOn", false);
            // Read again as a new sign-in reads it (another token of the same account).
            assertThat(rows(QbSettings.MY_DATASET, taker(takerId))).singleElement()
                .satisfies(row -> assertThat(row).containsEntry("feedSort", sort));
        }
        // The other settings' saves leave it.
        assertThat(run("QB_SETTINGS_SAVE", token, body("soundOn", true)))
            .containsEntry("feedSort", FeedSorts.PASSED).containsEntry("soundOn", true);
        // Not an order: refused, the choice as it was.
        assertThat(codes(refused("QB_SETTINGS_SAVE", token, body("feedSort", "OLDEST"), 422)))
            .containsExactly(FeedSorts.UNKNOWN);
        assertThat(rows(QbSettings.MY_DATASET, token)).singleElement()
            .satisfies(row -> assertThat(row).containsEntry("feedSort", FeedSorts.PASSED));
        // Another scholar's choice is their own.
        String other = taker(newTaker(unique("t-q127h-other"), "JP"));
        assertThat(run("QB_SETTINGS_SAVE", other, body("feedSort", FeedSorts.NEWEST)))
            .containsEntry("feedSort", FeedSorts.NEWEST);
        assertThat(rows(QbSettings.MY_DATASET, token)).singleElement()
            .satisfies(row -> assertThat(row).containsEntry("feedSort", FeedSorts.PASSED));
    }
}
