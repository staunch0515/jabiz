package com.jabiz.quizbuks.videoview;

import java.util.Collection;
import java.util.List;

/**
 * When a taker's watching of a video publication counts (Q127, docs/quizbuks/plans/impl/Q127.md §4.2; the requester
 * 2026-12-26), pure Java; the App's {@code videoview/rules.ts} copies it and both run
 * {@code quizbuks-web/app/src/videoview/video-view-cases.json}. Watched: in the full-screen video mode or on the
 * video's own page, without a break for {@code qb.exposure.seconds} seconds, a shorter video all of it. The home
 * page's preview and autoplay never count, nor the publisher and their staff. Once a taker and publication.
 */
public final class VideoViewRules {

    /** The full-screen video mode. */
    public static final String MODE = "MODE";
    /** The video's own page. */
    public static final String PAGE = "PAGE";
    public static final List<String> SURFACES = List.of(MODE, PAGE);

    public static final String PLAYER = "PLAYER";
    public static final String SCREEN = "SCREEN";
    public static final List<String> TIMERS = List.of(PLAYER, SCREEN);

    public static final String COUNTED = "COUNTED";
    public static final String ALREADY = "ALREADY";
    public static final String EXCLUDED = "EXCLUDED";
    public static final String NOT_LIVE = "NOT_LIVE";
    public static final String NOT_VISIBLE = "NOT_VISIBLE";
    public static final String WRONG_SURFACE = "WRONG_SURFACE";
    public static final String TOO_SHORT = "TOO_SHORT";
    public static final String DAILY_CAP = "DAILY_CAP";
    public static final String NOT_VIDEO = "NOT_VIDEO";
    public static final List<String> OUTCOMES = List.of(COUNTED, ALREADY, EXCLUDED, NOT_LIVE, NOT_VISIBLE,
        WRONG_SURFACE, TOO_SHORT, DAILY_CAP, NOT_VIDEO);

    /** The most seconds a report says (as an exposure's). */
    public static final int MAX_REPORTED_SEC = 86_400;
    /** The most {@code qb.video-view.daily-cap-per-user} is read as. */
    public static final int MAX_DAILY_CAP = 10_000;

    /**
     * What the rules read of a card.
     *
     * @param video       whether it is a video publication
     * @param live        whether it is on now (live, within its time)
     * @param durationSec the video's length when known
     */
    public record Card(String publisherId, boolean video, boolean live, Integer durationSec) {}

    private VideoViewRules() {}

    /** Whether the viewer's watching never counts: nobody, the publisher, or one of the publisher's staff. */
    public static boolean excluded(String viewerId, Collection<String> staffOf, Card card) {
        if (viewerId == null || viewerId.equals(card.publisherId())) {
            return true;
        }
        return staffOf != null && staffOf.stream().anyMatch(sponsor -> sponsor != null
            && sponsor.equals(card.publisherId()));
    }

    /**
     * The seconds to watch: the parameter; of a shorter video all of it, less a second (the material's length is
     * rounded, and a player's clock stops a little short of it: a video registered as 10 seconds plays 9.9), at
     * least one.
     */
    public static int neededSec(int seconds, Integer durationSec) {
        return durationSec != null && durationSec > 0 ? Math.min(seconds, Math.max(1, durationSec - 1)) : seconds;
    }

    /** {@code qb.video-view.daily-cap-per-user} as read: none, zero or less is no limit (0). */
    public static int dailyCap(Integer parameter) {
        return parameter == null || parameter <= 0 ? 0 : Math.min(parameter, MAX_DAILY_CAP);
    }

    /**
     * What becomes of a report.
     *
     * @param visible        whether the viewer is among those who may see the publication, as a start decides it
     * @param reportedSec    the seconds watched without a break
     * @param seconds        {@code qb.exposure.seconds} as read
     * @param alreadyCounted whether this taker's watching of the publication counted before
     * @param countedToday   how many of this taker's counted this day (before this one)
     * @param cap            {@link #dailyCap}: 0 is no limit
     */
    public static String decide(Card card, String viewerId, Collection<String> staffOf, boolean visible,
        String surface, int reportedSec, int seconds, boolean alreadyCounted, int countedToday, int cap) {
        if (!card.video()) {
            return NOT_VIDEO;
        }
        if (excluded(viewerId, staffOf, card)) {
            return EXCLUDED;
        }
        if (alreadyCounted) {
            return ALREADY;
        }
        if (!card.live()) {
            return NOT_LIVE;
        }
        if (!visible) {
            return NOT_VISIBLE;
        }
        if (surface == null || !SURFACES.contains(surface)) {
            return WRONG_SURFACE;
        }
        if (reportedSec < neededSec(seconds, card.durationSec())) {
            return TOO_SHORT;
        }
        if (cap > 0 && countedToday >= cap) {
            return DAILY_CAP;
        }
        return COUNTED;
    }
}
