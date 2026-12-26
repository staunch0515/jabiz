package com.jabiz.quizbuks.publishing;

import com.jabiz.quizbuks.identity.AccountCodes;
import com.jabiz.quizbuks.setup.ReviewCodes;

import java.util.List;

/**
 * The rule and error codes of publishing (docs/quizbuks/plans/Q4-publishing.md), each with a message in the three
 * languages. Field rules are refused with 400; the entity check and the processes' own refusals with 422.
 */
public final class PublishingCodes {

    // Field rules (400).
    public static final String NAME_BLANK = "QB_PUBLICATION_NAME_BLANK";
    public static final String REGIONS_FORMAT = "QB_PUBLICATION_REGIONS_FORMAT";
    /** Q25: an audience that is neither {@code PUBLIC} nor {@code INVITED}. */
    public static final String AUDIENCE_INVALID = "QB_PUBLICATION_AUDIENCE_INVALID";
    /** S11q: a placement that is neither {@code FEED} nor {@code LINK_ONLY}. */
    public static final String PLACEMENT_INVALID = "QB_PUBLICATION_PLACEMENT_INVALID";
    public static final String TIME_LIMIT_RANGE = "QB_PUBLICATION_TIME_LIMIT_RANGE";
    public static final String SCORE_RANGE = "QB_PUBLICATION_SCORE_RANGE";
    public static final String BUDGET_RANGE = "QB_PUBLICATION_BUDGET_RANGE";
    public static final String MAX_WINNERS_RANGE = "QB_PUBLICATION_MAX_WINNERS_RANGE";
    public static final String TIER_REWARD_RANGE = "QB_TIER_REWARD_RANGE";

    // The entity check (422): when both times are given, the start comes before the end.
    public static final String TIME_ORDER = "QB_PUBLICATION_TIME_ORDER";

    // Editing and moving a publication (422).
    public static final String NOT_DRAFT = "QB_PUBLICATION_NOT_DRAFT";
    public static final String CHANGED = "QB_PUBLICATION_CHANGED";
    public static final String QUIZ_REMOVED = "QB_PUBLICATION_QUIZ_REMOVED";
    public static final String TIER_NOT_IN_PUBLICATION = "QB_TIER_NOT_IN_PUBLICATION";
    /** Shared with sponsor onboarding: {@link ReviewCodes}. */
    public static final String REVIEW_NOT_CONFIGURED = ReviewCodes.REVIEW_NOT_CONFIGURED;
    /** An account code ({@link AccountCodes}): submitting checks the onboarding ({@link SponsorChecks}). */
    public static final String SPONSOR_NOT_APPROVED = AccountCodes.SPONSOR_NOT_APPROVED;
    /** Not a refusal: why a publication went back to its draft when its end passed while it was reviewed. */
    public static final String EXPIRED_IN_REVIEW = "QB_PUBLICATION_EXPIRED_IN_REVIEW";

    // Switching a publication that went on to another version of its quiz (Q51, 422).
    public static final String SWITCH_NOT_RUNNING = "QB_PUBLICATION_SWITCH_NOT_RUNNING";
    public static final String SWITCH_TAKEN_DOWN = "QB_PUBLICATION_SWITCH_TAKEN_DOWN";
    public static final String SWITCH_PENDING = "QB_PUBLICATION_SWITCH_PENDING";
    public static final String SWITCH_SAME_VERSION = "QB_PUBLICATION_SWITCH_SAME_VERSION";
    public static final String SWITCH_OTHER_QUIZ = "QB_PUBLICATION_SWITCH_OTHER_QUIZ";
    public static final String SWITCH_FULL_SCORE = "QB_PUBLICATION_SWITCH_FULL_SCORE";
    /** Q81: the new version cannot give each taker the publication's k questions (unequal points, or not more than k). */
    public static final String SWITCH_PICK = "QB_PUBLICATION_SWITCH_PICK";
    /** Q81 (D-Q81-1): the pick is 1..n-1 of the version's n questions; all of them is left empty. */
    public static final String PICK_RANGE = "QB_PUBLICATION_PICK_RANGE";
    /** F-S6: a version of more questions than one attempt gives must be drawn from. */
    public static final String PICK_REQUIRED = "QB_PUBLICATION_PICK_REQUIRED";
    /** F-S6: a pick gives at most as many questions as one attempt holds. */
    public static final String PICK_TOO_MANY = "QB_PUBLICATION_PICK_TOO_MANY";
    /** Q88b: the entry fee (D-Q88-9, D-Q88-14): its range, a survey or a channel's publication cannot charge one, the switch is off. */
    public static final String ENTRY_FEE_RANGE = "QB_ENTRY_FEE_RANGE";
    public static final String ENTRY_FEE_NOT_ALLOWED = "QB_ENTRY_FEE_NOT_ALLOWED";
    public static final String ENTRY_FEE_OFF = "QB_ENTRY_FEE_OFF";
    /** Q81 (D-Q81-2): a pick needs every question of the version to score the same. */
    public static final String PICK_UNEQUAL_POINTS = "QB_PUBLICATION_PICK_UNEQUAL_POINTS";
    /** Q81 (D-Q81-2): a survey is answered whole. */
    public static final String PICK_SURVEY = "QB_PUBLICATION_PICK_SURVEY";
    /** F-S7: a level is drawn more questions than the version has of it. */
    public static final String PICK_DIFFICULTY_SHORT = "QB_PUBLICATION_PICK_DIFFICULTY_SHORT";
    /** F-S7: drawing by difficulty needs every question of the version to have one. */
    public static final String PICK_DIFFICULTY_UNSET = "QB_PUBLICATION_PICK_DIFFICULTY_UNSET";
    /** F-S7: a draw by difficulty names levels that are not EASY, MEDIUM or HARD, or a count below 0. */
    public static final String PICK_DIFFICULTY_INVALID = "QB_PUBLICATION_PICK_DIFFICULTY_INVALID";
    /** QB0 rule 6: a publication draws by group or by difficulty, never both. */
    public static final String PICK_GROUP_AND_DIFFICULTY = "QB_PUBLICATION_PICK_GROUP_AND_DIFFICULTY";
    /** QB5: a draw by group gives a group a count below 0. */
    public static final String PICK_GROUP_INVALID = "QB_PUBLICATION_PICK_GROUP_INVALID";
    /** QB0 rule 2: a draw by group names a group the version has not (the groups changed with the version). */
    public static final String PICK_GROUP_UNKNOWN = "QB_PUBLICATION_PICK_GROUP_UNKNOWN";
    /** QB0 rule 7: a group is drawn more questions than the version has in it. */
    public static final String PICK_GROUP_SHORT = "QB_PUBLICATION_PICK_GROUP_SHORT";
    public static final String SWITCH_NOT_PENDING = "QB_PUBLICATION_SWITCH_NOT_PENDING";
    /** Not a refusal: why a switch in review was dropped when its publication ended first. */
    public static final String SWITCH_ENDED = "QB_PUBLICATION_SWITCH_ENDED";

    // Submitting (422): every rule of PublicationReadiness, reported at once.
    public static final String NO_VERSION = "QB_PUBLICATION_NO_VERSION";
    public static final String FIELD_REQUIRED = "QB_PUBLICATION_FIELD_REQUIRED";
    public static final String END_PASSED = "QB_PUBLICATION_END_PASSED";
    public static final String TOO_LONG = "QB_PUBLICATION_TOO_LONG";
    public static final String PASS_SCORE_RANGE = "QB_PASS_SCORE_RANGE";
    public static final String BUDGET_BELOW_MAX_REWARD = "QB_BUDGET_BELOW_MAX_REWARD";
    public static final String SPEND_RANGE = "QB_PUBLICATION_SPEND_RANGE";
    public static final String TIER_NOT_FROM_ZERO = "QB_TIER_NOT_FROM_ZERO";
    public static final String TIER_RANGE = "QB_TIER_RANGE";
    public static final String TIER_GAP = "QB_TIER_GAP";
    public static final String TIER_OVERLAP = "QB_TIER_OVERLAP";
    public static final String TIER_NOT_TO_FULL = "QB_TIER_NOT_TO_FULL";
    public static final String TIER_NO_REWARD = "QB_TIER_NO_REWARD";
    /** A survey's pass mark that is not its number of questions (Q12, D-Q12-4). */
    public static final String SURVEY_PASS_SCORE = "QB_PUBLICATION_SURVEY_PASS_SCORE";
    /** A survey's tier that rewards an incomplete response (Q12, D-Q12-4). */
    public static final String SURVEY_TIERS = "QB_PUBLICATION_SURVEY_TIERS";

    /** The sponsor tries to resume a publication an administrator paused (Q10b, M2). */
    public static final String ADMIN_PAUSED = "QB_PUBLICATION_ADMIN_PAUSED";
    /** An administrator tries to resume a publication that no administrator paused (Q10b, M2). */
    public static final String NOT_ADMIN_PAUSED = "QB_PUBLICATION_NOT_ADMIN_PAUSED";
    /** An administrator tries to resume a publication of a banned sponsor (Q10b, review L9). */
    public static final String SPONSOR_BANNED = "QB_PUBLICATION_SPONSOR_BANNED";
    /** The sponsor copies a publication an administrator took down (Q10b, review M-d). */
    public static final String TAKEN_DOWN = "QB_PUBLICATION_TAKEN_DOWN";
    /**
     * A publication of a quiz an administrator took a publication of down goes on only after a person's review, and
     * none is asked for (no rule applies, or an earlier approval would let it through; Q10b, review M-d).
     */
    public static final String REVIEW_REQUIRED = "QB_PUBLICATION_REVIEW_REQUIRED";

    /** Q22: the publication's reward method is not one the sponsor may publish with. */
    public static final String REWARD_METHOD_NOT_ALLOWED = "QB_REWARD_METHOD_NOT_ALLOWED";
    /** F-F10a: the platform's Kudos reward is not open yet (the switch {@code qb.reward.kudos.enabled}). */
    public static final String REWARD_KUDOS_DISABLED = "QB_REWARD_KUDOS_DISABLED";
    /** Q33: a digital prize names no delivery, or one that is unknown. */
    public static final String DIGITAL_DELIVERY_INVALID = "QB_DIGITAL_DELIVERY_INVALID";
    /** Q33: the days a sponsor has to send a digital prize are not within 1 and the limit. */
    public static final String DIGITAL_SEND_DAYS_RANGE = "QB_DIGITAL_SEND_DAYS_RANGE";
    /** Q33: a pool-delivered publication's winners are not covered by its codes, or too many for a pool. */
    public static final String DIGITAL_POOL_SHORT = "QB_DIGITAL_POOL_SHORT";
    /** Q22: a setting's methods are not written as {@code RewardMethod.format} writes them (400). */
    public static final String REWARD_METHODS_FORMAT = "QB_REWARD_METHODS_FORMAT";
    /** A tier pays more than the highest reward one attempt may win (Q28). */
    public static final String REWARD_ABOVE_MAX = "QB_REWARD_ABOVE_MAX";
    /** S2: a channel's publication names a sponsor (or no known kind) as its publisher. */
    public static final String CHANNEL_PUBLISHER = "QB_CHANNEL_PUBLISHER";
    /** S2: a channel's video to watch is not a YouTube or Vimeo link. */
    public static final String CHANNEL_VIDEO = "QB_CHANNEL_VIDEO";
    /** S2: a channel's quiz is too large to keep as a version. */
    public static final String CHANNEL_TOO_LARGE = "QB_CHANNEL_TOO_LARGE";
    /** Q70 (D-Q70-11): an invited publication welcomes no referrals. */
    public static final String REFERRAL_INVITED = "QB_REFERRAL_INVITED";
    public static final String REFERRAL_QUOTA_RANGE = "QB_REFERRAL_QUOTA_RANGE";
    public static final String REFERRAL_DAYS_RANGE = "QB_REFERRAL_DAYS_RANGE";
    public static final String REFERRAL_AMOUNT_RANGE = "QB_REFERRAL_AMOUNT_RANGE";
    public static final String REFERRAL_METHOD_INVALID = "QB_REFERRAL_METHOD_INVALID";
    public static final String REFERRAL_REQUIREMENT_INVALID = "QB_REFERRAL_REQUIREMENT_INVALID";
    /** Q70 (D-Q70-11): a survey has no pass, so its referrer cannot be required to have passed. */
    public static final String REFERRAL_SURVEY_PASS = "QB_REFERRAL_SURVEY_PASS";
    public static final String REFERRAL_RULE_INVALID = "QB_REFERRAL_RULE_INVALID";
    /** Q70 (D-Q70-19): the pool covers the attempts that may win and the referral quota too. */
    public static final String REFERRAL_POOL_SHORT = "QB_REFERRAL_POOL_SHORT";
    /** Q73b: the languages a publication offers and its texts in them. */
    public static final String LANGUAGES_INVALID = "QB_PUBLICATION_LANGUAGES_INVALID";
    public static final String LANGUAGE_NOT_IN_VERSION = "QB_PUBLICATION_LANGUAGE_NOT_IN_VERSION";
    public static final String TEXT_MISSING = "QB_PUBLICATION_TEXT_MISSING";
    public static final String TEXT_STALE = "QB_PUBLICATION_TEXT_STALE";
    public static final String TEXT_TOO_LONG = "QB_PUBLICATION_TEXT_TOO_LONG";
    public static final String SWITCH_LANGUAGES = "QB_PUBLICATION_VERSION_LANGUAGES";
    /** Q98b: a cover of its own for a language the publication does not offer, or for its base. */
    public static final String COVER_LANGUAGE = "QB_PUBLICATION_COVER_LANGUAGE";
    /** F-S2b1: the node to bind is not one in effect of a graph the publisher may bind to. */
    public static final String NODE_UNKNOWN = "QB_PUBLICATION_NODE_UNKNOWN";
    /** F-S2b1: the node's condition asks for no pass: no publication lights it. */
    public static final String NODE_NOT_BINDABLE = "QB_PUBLICATION_NODE_NOT_BINDABLE";
    /** F-S2b1: Sponsors light the graph's nodes, which they cannot answer yet (F-S4). */
    public static final String NODE_SPONSOR_LIT = "QB_PUBLICATION_NODE_SPONSOR_LIT";
    /** F-S4a: a challenge (bound to a node Sponsors light) pays nothing, invites nobody, has no referrals, no entry fee. */
    public static final String CHALLENGE_REWARD = "QB_PUBLICATION_CHALLENGE_REWARD";
    public static final String CHALLENGE_INVITED = "QB_PUBLICATION_CHALLENGE_INVITED";
    public static final String CHALLENGE_REFERRAL = "QB_PUBLICATION_CHALLENGE_REFERRAL";
    public static final String CHALLENGE_ENTRY_FEE = "QB_PUBLICATION_CHALLENGE_ENTRY_FEE";
    public static final String CHALLENGE_SHARED_VIDEO = "QB_PUBLICATION_CHALLENGE_SHARED_VIDEO";
    /** P25: a series and its issue number go together (both or neither). */
    public static final String SERIES_PAIR = "QB_PUBLICATION_SERIES_PAIR";
    /** P25: the issue number is out of 1..{@link PublishingLimits#MAX_ISSUE}. */
    public static final String ISSUE_RANGE = "QB_PUBLICATION_ISSUE_RANGE";
    /** P25: another submitted publication of the publisher has the same issue of the series. */
    public static final String ISSUE_TAKEN = "QB_PUBLICATION_ISSUE_TAKEN";
    /** Q127: a process of quizzes only was asked of a video publication. */
    public static final String IS_VIDEO = "QB_PUBLICATION_IS_VIDEO";
    /** Q127: a process of video publications only was asked of a quiz's. */
    public static final String NOT_VIDEO = "QB_PUBLICATION_NOT_VIDEO";
    /** Q127: a video publication has no video yet. */
    public static final String VIDEO_REQUIRED = "QB_PUBLICATION_VIDEO_REQUIRED";
    /** Q127: the link picked is none the App plays. */
    public static final String VIDEO_NOT_PLAYABLE = "QB_PUBLICATION_VIDEO_NOT_PLAYABLE";
    /** Q127: a video publication has a title in no language. */
    public static final String TITLE_REQUIRED = "QB_PUBLICATION_TITLE_REQUIRED";
    /** Q127: a lead is written in a language without a title (parameter {@code language}). */
    public static final String LEAD_WITHOUT_TITLE = "QB_PUBLICATION_LEAD_WITHOUT_TITLE";
    /** Q127: the planned viewers are not given. */
    public static final String VIEWS_REQUIRED = "QB_PUBLICATION_VIEWS_REQUIRED";
    /** Q127: the planned viewers are out of 1..{@code qb.video.views.max} (parameters {@code min}, {@code max}). */
    public static final String VIEWS_RANGE = "QB_PUBLICATION_VIEWS_RANGE";
    /** Q127: a top-up named a plan that is not the publication's now. */
    public static final String VIEWS_CHANGED = "QB_VIDEO_VIEWS_CHANGED";
    /** Q127: the Sponsor's operator has no price the video's exposure fee is the amount of (its distribution floor). */
    public static final String VIDEO_PRICE_MISSING = "QB_PUBLICATION_VIDEO_PRICE_MISSING";
    /** Q127: conditions charged by the day need an end. */
    public static final String END_REQUIRED = "QB_PUBLICATION_END_REQUIRED";
    /** Q127: ended (or topped up) while neither on nor paused. */
    public static final String NOT_RUNNING = "QB_PUBLICATION_NOT_RUNNING";
    /** Q127 G: questions are added to a video publication only once it is submitted. */
    public static final String VIDEO_NOT_SUBMITTED = "QB_PUBLICATION_VIDEO_NOT_SUBMITTED";
    /** Every code above that is publishing's own (not the shared review and account codes). */

    public static final List<String> ALL = List.of(NAME_BLANK, REGIONS_FORMAT, AUDIENCE_INVALID, PLACEMENT_INVALID, TIME_LIMIT_RANGE, SCORE_RANGE,
        BUDGET_RANGE, MAX_WINNERS_RANGE, TIER_REWARD_RANGE, TIME_ORDER, NOT_DRAFT, CHANGED, QUIZ_REMOVED,
        TIER_NOT_IN_PUBLICATION, EXPIRED_IN_REVIEW, NO_VERSION,
        FIELD_REQUIRED, END_PASSED, TOO_LONG, PASS_SCORE_RANGE, BUDGET_BELOW_MAX_REWARD, SPEND_RANGE, TIER_NOT_FROM_ZERO,
        TIER_RANGE, TIER_GAP, TIER_OVERLAP, TIER_NOT_TO_FULL, TIER_NO_REWARD, SURVEY_PASS_SCORE, SURVEY_TIERS,
        ADMIN_PAUSED, NOT_ADMIN_PAUSED, SPONSOR_BANNED, TAKEN_DOWN, REVIEW_REQUIRED, REWARD_METHOD_NOT_ALLOWED, REWARD_KUDOS_DISABLED, DIGITAL_DELIVERY_INVALID,
        DIGITAL_SEND_DAYS_RANGE, DIGITAL_POOL_SHORT,
        REWARD_METHODS_FORMAT, REWARD_ABOVE_MAX, CHANNEL_PUBLISHER, CHANNEL_VIDEO, CHANNEL_TOO_LARGE, SWITCH_NOT_RUNNING,
        SWITCH_TAKEN_DOWN, SWITCH_PENDING, SWITCH_SAME_VERSION, SWITCH_OTHER_QUIZ, SWITCH_FULL_SCORE, SWITCH_NOT_PENDING,
        SWITCH_ENDED, REFERRAL_INVITED, REFERRAL_QUOTA_RANGE, REFERRAL_DAYS_RANGE, REFERRAL_AMOUNT_RANGE,
        REFERRAL_METHOD_INVALID, REFERRAL_REQUIREMENT_INVALID, REFERRAL_SURVEY_PASS, REFERRAL_RULE_INVALID,
        REFERRAL_POOL_SHORT, LANGUAGES_INVALID, LANGUAGE_NOT_IN_VERSION, TEXT_MISSING, TEXT_STALE, TEXT_TOO_LONG,
        SWITCH_LANGUAGES, COVER_LANGUAGE,
        SWITCH_PICK, PICK_RANGE, PICK_UNEQUAL_POINTS, PICK_SURVEY,
        ENTRY_FEE_RANGE, ENTRY_FEE_NOT_ALLOWED, ENTRY_FEE_OFF, NODE_UNKNOWN, NODE_NOT_BINDABLE, NODE_SPONSOR_LIT,
        CHALLENGE_REWARD, CHALLENGE_INVITED, CHALLENGE_REFERRAL, CHALLENGE_ENTRY_FEE, CHALLENGE_SHARED_VIDEO,
        PICK_REQUIRED, PICK_TOO_MANY, PICK_DIFFICULTY_SHORT, PICK_DIFFICULTY_UNSET, PICK_DIFFICULTY_INVALID,
        PICK_GROUP_AND_DIFFICULTY, PICK_GROUP_INVALID, PICK_GROUP_UNKNOWN, PICK_GROUP_SHORT,
        SERIES_PAIR, ISSUE_RANGE, ISSUE_TAKEN,
        IS_VIDEO, NOT_VIDEO, VIDEO_REQUIRED, VIDEO_NOT_PLAYABLE, TITLE_REQUIRED, LEAD_WITHOUT_TITLE, VIEWS_REQUIRED,
        VIEWS_RANGE, VIEWS_CHANGED, VIDEO_PRICE_MISSING, END_REQUIRED, NOT_RUNNING, VIDEO_NOT_SUBMITTED);

    private PublishingCodes() {}
}
