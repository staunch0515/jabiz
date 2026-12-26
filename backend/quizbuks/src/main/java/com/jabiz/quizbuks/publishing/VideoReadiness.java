package com.jabiz.quizbuks.publishing;

import com.jabiz.entity.Violation;
import com.jabiz.quizbuks.content.VideoEmbeds;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * What a video publication (Q127, docs/quizbuks/plans/impl/Q127.md) must have to be submitted: a video the App plays,
 * a title in at least one language, the planned viewers within the limit, and an end, when it gives one, that is
 * still to come and at most {@link PublishingLimits#MAX_RUNNING} away. The save shows every problem at once
 * ({@code VideoSaveOutput.problems}); the submission refuses for the same list. Pure Java.
 *
 * <p>Not here, since they need more than the draft: the sponsor's standing and unpaid fees, the funds, and the end
 * that conditions charged by the day ask for ({@code QB_PUBLICATION_END_REQUIRED}, said by the funds' check).
 */
public final class VideoReadiness {

    /**
     * A video publication's draft as it stands; any part may be missing.
     *
     * @param video        the link copied from the library
     * @param titled       the languages with a title, the base first
     * @param endAt        when it ends at the latest; none: after {@link PublishingLimits#MAX_RUNNING}
     * @param viewsPlanned how many takers it plans to reach
     */
    public record Draft(String video, List<String> titled, Instant endAt, Long viewsPlanned) {
        public Draft {
            titled = titled == null ? List.of() : List.copyOf(titled);
        }
    }

    /**
     * @param now      the operation time
     * @param maxViews {@code qb.video.views.max} as read ({@link #maxViews})
     */
    public static List<Violation> check(Draft draft, Instant now, long maxViews) {
        List<Violation> problems = new ArrayList<>();
        if (draft.video() == null || draft.video().isBlank()) {
            problems.add(new Violation("assetId", PublishingCodes.VIDEO_REQUIRED, "Pick the video", Map.of()));
        } else if (VideoEmbeds.player(draft.video()).isEmpty()) {
            problems.add(new Violation("assetId", PublishingCodes.VIDEO_NOT_PLAYABLE, "This link is no video the App "
                + "plays", Map.of()));
        }
        if (draft.titled().isEmpty()) {
            problems.add(new Violation("titles", PublishingCodes.TITLE_REQUIRED, "Write the title in at least one "
                + "language", Map.of()));
        }
        if (draft.viewsPlanned() == null) {
            problems.add(new Violation("viewsPlanned", PublishingCodes.VIEWS_REQUIRED, "Give the number of takers "
                + "planned", Map.of()));
        } else if (draft.viewsPlanned() < 1 || draft.viewsPlanned() > maxViews) {
            problems.add(new Violation("viewsPlanned", PublishingCodes.VIEWS_RANGE, "The takers planned must be "
                + "between 1 and " + maxViews, Map.of("min", 1, "max", maxViews)));
        }
        if (draft.endAt() != null) {
            if (!draft.endAt().isAfter(now)) {
                problems.add(new Violation("endAt", PublishingCodes.END_PASSED, "The end time has passed",
                    Map.of("endAt", draft.endAt().toString())));
            } else if (Duration.between(now, draft.endAt()).compareTo(PublishingLimits.MAX_RUNNING) > 0) {
                problems.add(new Violation("endAt", PublishingCodes.TOO_LONG, "A publication runs at most "
                    + PublishingLimits.MAX_RUNNING.toDays() + " days",
                    Map.of("days", PublishingLimits.MAX_RUNNING.toDays())));
            }
        }
        return List.copyOf(problems);
    }

    /** {@code qb.video.views.max} as read (null: not there yet), within 1 and {@link PublishingLimits#MAX_VIEWS}. */
    public static long maxViews(Long parameter) {
        return Math.clamp(parameter == null ? PublishingLimits.MAX_VIEWS : parameter, 1L, PublishingLimits.MAX_VIEWS);
    }

    /**
     * When a video publication going on at {@code now} ends at the latest: the end it gave, else
     * {@link PublishingLimits#MAX_RUNNING} from now.
     */
    public static Instant endOf(Instant endAt, Instant now) {
        return endAt != null ? endAt : now.plus(PublishingLimits.MAX_RUNNING);
    }

    private VideoReadiness() {}
}
