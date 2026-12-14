package com.jabiz.quizbuks.reward;

/**
 * Q125: the refusal codes of a Sponsor's applications for reward methods and features, each with a message in the
 * three languages ({@code messages_*.properties}).
 */
public final class SponsorFeatureCodes {

    /** Not one of the items a Sponsor applies for ({@link QbSponsorFeatures#FEATURES}). */
    public static final String UNKNOWN = "QB_SPONSOR_FEATURE_UNKNOWN";
    /** The Sponsor did not tick that they read the item's rules. */
    public static final String RULES_NOT_READ = "QB_SPONSOR_FEATURE_RULES_NOT_READ";
    /** The item is open to the Sponsor already. */
    public static final String GRANTED = "QB_SPONSOR_FEATURE_GRANTED";
    /** An application for the item is in review: one at a time. */
    public static final String PENDING = "QB_SPONSOR_FEATURE_PENDING";
    /**
     * The Sponsor's carry-over has not run yet (the first minutes after Q125 is deployed): an application now could
     * leave an item they already use in review, so they apply once it has run.
     */
    public static final String CARRY_PENDING = "QB_SPONSOR_FEATURE_CARRY_PENDING";
    /** Only an approved Sponsor applies (the onboarding's review first). */
    public static final String NOT_APPROVED = "QB_SPONSOR_FEATURE_SPONSOR_NOT_APPROVED";
    /** The cash limit is set only on an application for cash in review, and is a whole positive number. */
    public static final String LIMIT_NOT_APPLICABLE = "QB_SPONSOR_FEATURE_LIMIT_NOT_APPLICABLE";
    public static final String LIMIT_INVALID = "QB_SPONSOR_FEATURE_LIMIT_INVALID";

    private SponsorFeatureCodes() {}
}
