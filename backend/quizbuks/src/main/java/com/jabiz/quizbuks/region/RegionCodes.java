package com.jabiz.quizbuks.region;

import java.util.List;

/** The error codes of the rules on the request's address (F-S11, IP-REGION); each has its three-language message. */
public final class RegionCodes {

    /** A start from mainland China of a publication with a foreign video and no exception (422). */
    public static final String REGION_VIDEO = "QB_PUBLICATION_REGION_VIDEO";
    /** An exception names neither one publication nor one sponsor, or both. */
    public static final String EXCEPTION_TARGET = "QB_REGION_EXCEPTION_TARGET";
    /** An exception's reason (and a revocation's) is required. */
    public static final String EXCEPTION_REASON = "QB_REGION_EXCEPTION_REASON";
    /** An exception's last day is before today. */
    public static final String EXCEPTION_EXPIRY_PAST = "QB_REGION_EXCEPTION_EXPIRY_PAST";
    /** The exception was revoked: nothing more changes it. */
    public static final String EXCEPTION_REVOKED = "QB_REGION_EXCEPTION_REVOKED";
    /** The publication or sponsor an exception names does not exist. */
    public static final String EXCEPTION_UNKNOWN_TARGET = "QB_REGION_EXCEPTION_UNKNOWN_TARGET";

    /** IP-REGION: a start from an address outside the regions of a publication that looks at it, or unknown (422). */
    public static final String ADDRESS = "QB_PUBLICATION_REGION_ADDRESS";
    /** IP-REGION: the same for the first opening of its digital prize (422). */
    public static final String PRIZE_ADDRESS = "QB_DIGITAL_PRIZE_REGION_ADDRESS";

    public static final List<String> ALL = List.of(ADDRESS, PRIZE_ADDRESS, REGION_VIDEO, EXCEPTION_TARGET, EXCEPTION_REASON,
        EXCEPTION_EXPIRY_PAST, EXCEPTION_REVOKED, EXCEPTION_UNKNOWN_TARGET);

    private RegionCodes() {}
}
