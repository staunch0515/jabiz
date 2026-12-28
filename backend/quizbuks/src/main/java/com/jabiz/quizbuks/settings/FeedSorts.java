package com.jabiz.quizbuks.settings;

import java.util.List;

/**
 * Q127 package H (boards ①s, ①s2): the orders a scholar can choose for the home feed. The choice is kept on their
 * settings ({@code QbUserSettings.feedSort}) and the App asks the feed's template ({@code qb.app.feed}) for the columns
 * of that order; one who never chose has {@link #DEFAULT}. The App's {@code qb/play.ts} ({@code FEED_SORTS}) holds the
 * same codes with each one's columns.
 */
public final class FeedSorts {

    /** The highest reward first; a video publication (no reward) after what has one. */
    public static final String REWARD = "REWARD";
    /** The newest first: quizzes and videos together by their start. */
    public static final String NEWEST = "NEWEST";
    /** What ends soonest first. */
    public static final String ENDING = "ENDING";
    /** The most scholars passed first. */
    public static final String PASSED = "PASSED";

    /** The order of one who never chose (the requester, 2026-12-26). */
    public static final String DEFAULT = REWARD;

    public static final List<String> ALL = List.of(REWARD, NEWEST, ENDING, PASSED);

    public static final int LENGTH = 10;

    /** The refusal of an order that is none of {@link #ALL}. */
    public static final String UNKNOWN = "QB_FEED_SORT_UNKNOWN";

    /** The stored choice read as an order: the default for none, and for a value no longer offered. */
    public static String of(Object stored) {
        return stored instanceof String code && ALL.contains(code) ? code : DEFAULT;
    }

    private FeedSorts() {
    }
}
