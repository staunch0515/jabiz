package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.asset.AssetProcesses;
import com.jabiz.quizbuks.play.VideoViews;
import com.jabiz.quizbuks.publishing.VideoPublications;
import com.jabiz.quizbuks.videoview.VideoViewRules;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Q127 E (docs/quizbuks/plans/impl/Q127.md §5.2, boards V3 and V6): a video publication in the Sponsor's lists. The
 * Sponsor app's list ({@code qb.sponsor.publications}) tells the three kinds apart and can be asked for one, with a
 * video's takers planned, those who watched and its video; the Taker app's row for a sponsor
 * ({@code qb.app.sponsor-publications}) carries the same counts and tells no end date for a video that gave none.
 */
class VideoPublicationListsIT extends PlayItSupport {

    /** A site mainland China plays (F-S11): the tests' unknown address counts as mainland China. */
    static final String VIDEO = "https://www.bilibili.com/video/BV1GJ411x7h7";

    @AfterEach
    void onlyInserted() {
        assertNothingUpdated();
    }

    Map<String, Object> draftOf(String sponsor, long viewsPlanned) {
        String assetId = (String) run(AssetProcesses.SAVE, sponsorToken(sponsor), body("kind", "VIDEO_LINK", "name",
            "Clip", "language", "en", "url", VIDEO, "durationSec", 95)).get("assetId");
        Map<String, Object> input = new LinkedHashMap<>();
        input.put("assetId", assetId);
        input.put("titles", Map.of("en", "How we roast", "zh", "我们怎样烘焙"));
        input.put("viewsPlanned", viewsPlanned);
        return input;
    }

    String live(String sponsor, Map<String, Object> input) {
        Map<String, Object> saved = run(VideoPublications.SAVE, sponsorToken(sponsor), input);
        assertThat((List<?>) saved.get("problems")).isEmpty();
        String publicationId = (String) saved.get("publicationId");
        assertThat(submit(sponsorToken(sponsor), publicationId).get("status")).isEqualTo("LIVE");
        return publicationId;
    }

    void watch(String publicationId, String name) {
        assertThat(run(VideoViews.REPORT, taker(newTaker(unique(name), "JP")), body("publicationId", publicationId,
            "surface", VideoViewRules.MODE, "seconds", 30, "timer", VideoViewRules.PLAYER)))
            .containsEntry("outcome", VideoViewRules.COUNTED);
    }

    List<Map<String, Object>> rows(String template, String token, Map<String, Object> params) {
        return items(template, token, Map.of("params", params, "limit", 200));
    }

    static Map<String, Object> filter(String field, String op, Object value) {
        return Map.of("field", field, "op", op, "value", value);
    }

    static Integer number(Object value) {
        return value == null ? null : new BigDecimal(String.valueOf(value)).intValueExact();
    }

    static Map<String, Object> rowOf(List<Map<String, Object>> rows, String publicationId) {
        return rows.stream().filter(row -> publicationId.equals(row.get("publicationId"))).findFirst().orElseThrow();
    }

    @Test
    void theSponsorsListTellsTheKindsApartAndCountsAVideosViewers() {
        String sponsor = newSponsor(unique("s-q127e-list"));
        String token = sponsorToken(sponsor);
        credit(sponsor, 10_000);
        String quiz = livePublication(sponsor, unique("Q127E quiz"));
        String draft = (String) run(VideoPublications.SAVE, token, draftOf(sponsor, 500)).get("publicationId");
        String video = live(sponsor, draftOf(sponsor, 300));
        watch(video, "t-q127e-a");
        watch(video, "t-q127e-b");

        List<Map<String, Object>> all = items("qb.sponsor.publications", token, Map.of("limit", 50));
        assertThat(all).hasSize(3);
        assertThat(rowOf(all, quiz)).containsEntry("kind", "QUIZ").containsEntry("views", null)
            .containsEntry("viewsPlanned", null).containsEntry("video", null);
        assertThat(rowOf(all, draft)).containsEntry("kind", "VIDEO").containsEntry("status", "DRAFT")
            .containsEntry("video", VIDEO).containsEntry("videoVertical", false).containsEntry("submittedAt", null)
            .satisfies(row -> {
                assertThat(number(row.get("viewsPlanned"))).isEqualTo(500);
                assertThat(number(row.get("views"))).isZero();
                assertThat(number(row.get("videoDurationSec"))).isEqualTo(95);
            });
        assertThat(rowOf(all, video)).containsEntry("kind", "VIDEO").containsEntry("status", "LIVE")
            .satisfies(row -> {
                assertThat(number(row.get("viewsPlanned"))).isEqualTo(300);
                assertThat(number(row.get("views"))).isEqualTo(2);
                assertThat(row.get("submittedAt")).isNotNull();
                // It gave no end date: the row says so; the end kept for it (the longest run) is no date to show.
                assertThat(row).containsEntry("openEnded", true).containsEntry("endedAt", null);
                assertThat(row.get("endAt")).isNotNull();
            });
        assertThat(rowOf(all, quiz)).containsEntry("openEnded", false);

        // 「所有种类 / 知识问答 / 调查问卷 / 曝光视频」: one kind asked for.
        assertThat(items("qb.sponsor.publications", token, Map.of("filters", List.of(filter("kind", "eq", "VIDEO")),
            "limit", 50))).extracting(row -> row.get("publicationId")).containsExactlyInAnyOrder(draft, video);
        assertThat(items("qb.sponsor.publications", token, Map.of("filters", List.of(filter("kind", "eq", "QUIZ")),
            "limit", 50))).extracting(row -> row.get("publicationId")).containsExactly(quiz);
        assertThat(items("qb.sponsor.publications", token, Map.of("filters", List.of(filter("kind", "eq", "SURVEY")),
            "limit", 50))).isEmpty();
        // Another sponsor's list has none of them.
        assertThat(items("qb.sponsor.publications", sponsorToken(sponsorB()), Map.of("filters",
            List.of(filter("kind", "eq", "VIDEO")), "limit", 200)))
            .extracting(row -> row.get("publicationId")).doesNotContain(draft, video);
    }

    @Test
    void theAppsRowOfAVideoCountsItsViewersAndTellsNoEndItDidNotGive() {
        String sponsor = newSponsor(unique("s-q127e-app"));
        String openEnded = live(sponsor, draftOf(sponsor, 100));
        Map<String, Object> dated = draftOf(sponsor, 40);
        dated.put("endAt", clock.instant().plus(Duration.ofDays(20)).toString());
        String withEnd = live(sponsor, dated);
        watch(openEnded, "t-q127e-app");

        List<Map<String, Object>> rows = rows("qb.app.sponsor-publications", taker(sponsor), Map.of());
        assertThat(rows).hasSize(2);
        assertThat(rowOf(rows, openEnded)).containsEntry("kind", "VIDEO").containsEntry("endAt", null)
            .satisfies(row -> {
                assertThat(number(row.get("viewsPlanned"))).isEqualTo(100);
                assertThat(number(row.get("views"))).isEqualTo(1);
            });
        assertThat(rowOf(rows, withEnd)).containsEntry("kind", "VIDEO").satisfies(row -> {
            assertThat(row.get("endAt")).isNotNull();
            assertThat(number(row.get("viewsPlanned"))).isEqualTo(40);
            assertThat(number(row.get("views"))).isZero();
        });

        // 「最近 7 天」 in the app (its token cannot read the console's template): the day's count, only of one's own.
        List<Map<String, Object>> days = rows("qb.app.sponsor-video-views-daily", taker(sponsor),
            Map.of("publicationId", openEnded));
        assertThat(days).hasSize(1);
        assertThat(number(days.get(0).get("views"))).isEqualTo(1);
        assertThat(days.get(0).get("day")).isNotNull();
        assertThat(rows("qb.app.sponsor-video-views-daily", taker(sponsor), Map.of("publicationId", withEnd))).isEmpty();

        // A quiz's row is a quiz's, with no viewers.
        String other = newSponsor(unique("s-q127e-app-quiz"));
        credit(other, 10_000);
        String quiz = livePublication(other, unique("Q127E app quiz"));
        assertThat(rowOf(rows("qb.app.sponsor-publications", taker(other), Map.of()), quiz))
            .containsEntry("kind", "QUIZ").containsEntry("views", null).containsEntry("viewsPlanned", null);
        // Another Sponsor asking for this one's publication finds nothing.
        assertThat(rows("qb.app.sponsor-video-views-daily", taker(other), Map.of("publicationId", openEnded))).isEmpty();
        // So does a Taker who is no Sponsor at all (the permission is every Taker's; the rows are the owner's only).
        assertThat(rows("qb.app.sponsor-video-views-daily", taker(newTaker(unique("t-q127e-daily"), "JP")),
            Map.of("publicationId", openEnded))).isEmpty();
        // Counts and days only: no column of money or of a person.
        assertThat(days.get(0).keySet()).containsExactlyInAnyOrder("day", "views");
    }
}
