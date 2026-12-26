package com.jabiz.quizbuks.publishing;

import com.jabiz.entity.Violation;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** Q127: what a video publication must have to be submitted. */
class VideoReadinessTest {

    private static final Instant NOW = Instant.parse("2026-12-26T05:00:00Z");
    private static final String VIDEO = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";

    private static List<String> codes(VideoReadiness.Draft draft, long max) {
        return VideoReadiness.check(draft, NOW, max).stream().map(Violation::ruleCode).toList();
    }

    @Test
    void aCompleteDraftHasNoProblems() {
        assertThat(codes(new VideoReadiness.Draft(VIDEO, List.of("zh"), null, 100L), 1000)).isEmpty();
        assertThat(codes(new VideoReadiness.Draft(VIDEO, List.of("en", "ja"), NOW.plus(Duration.ofDays(366)), 1000L),
            1000)).isEmpty();
    }

    @Test
    void everyMissingPartIsSaidAtOnce() {
        List<Violation> problems = VideoReadiness.check(new VideoReadiness.Draft(null, null, null, null), NOW, 1000);
        assertThat(problems).extracting(Violation::ruleCode).containsExactly(PublishingCodes.VIDEO_REQUIRED,
            PublishingCodes.TITLE_REQUIRED, PublishingCodes.VIEWS_REQUIRED);
        assertThat(problems).extracting(Violation::field).containsExactly("assetId", "titles", "viewsPlanned");
    }

    @Test
    void aLinkTheAppDoesNotPlayIsNoVideo() {
        assertThat(codes(new VideoReadiness.Draft("ftp://example.com/clip", List.of("zh"), null, 1L), 1000))
            .containsExactly(PublishingCodes.VIDEO_NOT_PLAYABLE);
        assertThat(codes(new VideoReadiness.Draft(" ", List.of("zh"), null, 1L), 1000))
            .containsExactly(PublishingCodes.VIDEO_REQUIRED);
    }

    @Test
    void thePlannedViewersStayWithinTheLimit() {
        assertThat(codes(new VideoReadiness.Draft(VIDEO, List.of("zh"), null, 0L), 1000))
            .containsExactly(PublishingCodes.VIEWS_RANGE);
        assertThat(codes(new VideoReadiness.Draft(VIDEO, List.of("zh"), null, 1001L), 1000))
            .containsExactly(PublishingCodes.VIEWS_RANGE);
        assertThat(VideoReadiness.check(new VideoReadiness.Draft(VIDEO, List.of("zh"), null, 1001L), NOW, 1000)
            .getFirst().params()).containsEntry("min", 1).containsEntry("max", 1000L);
        assertThat(VideoReadiness.maxViews(null)).isEqualTo(PublishingLimits.MAX_VIEWS);
        assertThat(VideoReadiness.maxViews(0L)).isEqualTo(1);
        assertThat(VideoReadiness.maxViews(Long.MAX_VALUE)).isEqualTo(PublishingLimits.MAX_VIEWS);
        assertThat(VideoReadiness.maxViews(500L)).isEqualTo(500);
    }

    @Test
    void anEndOfItsOwnIsStillToComeAndNotTooFar() {
        assertThat(codes(new VideoReadiness.Draft(VIDEO, List.of("zh"), NOW, 1L), 1000))
            .containsExactly(PublishingCodes.END_PASSED);
        assertThat(codes(new VideoReadiness.Draft(VIDEO, List.of("zh"), NOW.plus(Duration.ofDays(366)).plusSeconds(1),
            1L), 1000)).containsExactly(PublishingCodes.TOO_LONG);
        assertThat(VideoReadiness.endOf(null, NOW)).isEqualTo(NOW.plus(PublishingLimits.MAX_RUNNING));
        assertThat(VideoReadiness.endOf(NOW.plusSeconds(60), NOW)).isEqualTo(NOW.plusSeconds(60));
    }
}
