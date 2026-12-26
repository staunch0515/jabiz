package com.jabiz.quizbuks.publishing;

import java.util.List;

/**
 * The states of a publication (docs/quizbuks/plans/Q4-publishing.md, D-Q4-1). The states hold the switches people
 * and money throw (review, pause, funds, end); start and end times are the time fields themselves, and whether a
 * publication takes new attempts is decided by {@link PublicationRules#acceptsNewAttempts} alone.
 */
public final class PublicationStatus {

    public static final String DRAFT = "DRAFT";
    public static final String PENDING_REVIEW = "PENDING_REVIEW";
    public static final String SCHEDULED = "SCHEDULED";
    public static final String LIVE = "LIVE";
    public static final String PAUSED = "PAUSED";
    /** The sponsor's wallet cannot pay a reward (Q5, Q6). */
    public static final String FUNDS_SHORT = "FUNDS_SHORT";
    public static final String ENDED = "ENDED";

    public static final List<String> ALL = List.of(DRAFT, PENDING_REVIEW, SCHEDULED, LIVE, PAUSED, FUNDS_SHORT,
        ENDED);

    /** The states that end when the end time comes. */
    public static final List<String> RUNNING = List.of(SCHEDULED, LIVE, PAUSED, FUNDS_SHORT);

    /** Why a publication ended: its end time came. */
    public static final String EXPIRED = "EXPIRED";
    /** Its maximum number of winners is reached (Q5). */
    public static final String QUOTA = "QUOTA";
    /** Its budget is spent (Q5). */
    public static final String BUDGET = "BUDGET";

    /** An administrator ended it (Q10b, review M2). */
    public static final String ADMIN = "ADMIN";

    /** Its publisher ended it: a channel's publisher (S2), which ends a publication rather than withdrawing it. */
    public static final String PUBLISHER = "PUBLISHER";

    /** F-S2b2: the knowledge map whose node it is bound to was retired. */
    public static final String TREE = "TREE";

    /**
     * F-S12: the shared video it used was taken down (illegal or infringing): not the sponsor's breach, so not a
     * takedown of the publication ({@code PublicationAdmin.takenDown} stays false: its quiz is reviewed as before).
     */
    public static final String SHARED_VIDEO = "SHARED_VIDEO";

    /**
     * F-S13: the exposures purchased for another's shared video are used up (F-M8 buys them): not the sponsor's breach,
     * an end as any other ({@code PublicationAdmin.takenDown} stays false).
     */
    public static final String EXPOSURE = "EXPOSURE";

    /**
     * Q127: as many takers watched a video publication as its sponsor planned: an end as any other (not the sponsor's
     * breach).
     */
    public static final String VIEWS = "VIEWS";

    public static final List<String> END_REASONS = List.of(EXPIRED, QUOTA, BUDGET, ADMIN, PUBLISHER, TREE, SHARED_VIDEO,
        EXPOSURE, VIEWS);

    /**
     * Who paused a paused publication ({@code pausedBy}, Q10b, review M2): its sponsor, who may resume it, or an
     * administrator, whom alone may resume it.
     */
    public static final String BY_SPONSOR = "SPONSOR";
    public static final String BY_ADMIN = "ADMIN";

    private PublicationStatus() {}
}
