package com.jabiz.quizbuks.play;

import java.util.List;

/**
 * The refusal and message codes of answering (docs/quizbuks/plans/Q5-answering.md, 流程), each with a message in the
 * three languages. The processes refuse with 422; another taker's attempt, or a publication that never went on, is
 * 404 without saying which.
 */
public final class PlayCodes {

    // Starting an attempt.
    public static final String NOT_OPEN = "QB_PUBLICATION_NOT_OPEN";
    public static final String NOT_VISIBLE = "QB_PUBLICATION_NOT_VISIBLE";
    /** Q25: the publication is for its invitation list and the caller is not on it. */
    public static final String NOT_INVITED = com.jabiz.quizbuks.invitation.InvitationCodes.NOT_INVITED;
    public static final String BUDGET_FULL = "QB_PUBLICATION_BUDGET_FULL";
    public static final String QUOTA_FULL = "QB_PUBLICATION_QUOTA_FULL";
    public static final String FUNDS_SHORT = "QB_SPONSOR_FUNDS_SHORT";
    public static final String ALREADY_TAKEN = "QB_ATTEMPT_ALREADY_TAKEN";
    /**
     * The publication switched to another version of its quiz while this start read it (Q51): nothing is started, and
     * starting again reads the new version.
     */
    public static final String VERSION_CHANGED = "QB_ATTEMPT_VERSION_CHANGED";
    public static final String OWN_PUBLICATION = "QB_ATTEMPT_OWN_PUBLICATION";

    // Saving and submitting.
    public static final String EXPIRED = "QB_ATTEMPT_EXPIRED";
    public static final String NOT_IN_PROGRESS = "QB_ATTEMPT_NOT_IN_PROGRESS";
    public static final String FINISHED = "QB_ATTEMPT_FINISHED";
    public static final String ANSWER_INVALID = "QB_ANSWER_INVALID";
    /** A survey submitted with questions unanswered (Q12, D-Q12-5). */
    public static final String INCOMPLETE = "QB_ATTEMPT_INCOMPLETE";
    /** A survey's single-choice question answered with several options (Q12, D-Q12-5). */
    public static final String SINGLE_CHOICE = "QB_ANSWER_SINGLE_CHOICE";

    /**
     * A submission (or expiry) names another publication than its attempt's: the publication is its queue's key
     * (platform decision D45), checked before the lock.
     */
    public static final String PUBLICATION_MISMATCH = "QB_ATTEMPT_PUBLICATION_MISMATCH";

    /** Paying a reward: the commission rate in effect is not from 0 to below 1 (a misconfigured parameter). */
    public static final String FEE_RATE_INVALID = "QB_FEE_RATE_INVALID";

    /** Not a refusal: the result page's notice that the reward waits for the sponsor's top-up (U-34). */
    public static final String REWARD_PENDING = "QB_REWARD_PENDING";
    /** Q22: the notice that the sponsor pays the reward in cash, with its code. */
    public static final String REWARD_CASH = "QB_REWARD_CASH";
    /** Q22: the notice that the prize is collected at the sponsor's place. */
    public static final String REWARD_REDEEM = "QB_REWARD_REDEEM";
    /** Q33: the reward is a digital prize, delivered or to be sent by the sponsor. */
    public static final String REWARD_DIGITAL = "QB_REWARD_DIGITAL";
    /** Q33: the digital prize will be sent by the sponsor. */
    public static final String REWARD_DIGITAL_DUE = "QB_REWARD_DIGITAL_DUE";

    /** S2: a channel's taker submits sooner after starting than anybody can answer ({@link PlayLimits#CHANNEL_MIN_ANSWER}). */
    public static final String TOO_FAST = "QB_ATTEMPT_TOO_FAST";
    /** Q73b: the language asked for is not one the publication offers. */
    public static final String LANGUAGE = "QB_ATTEMPT_LANGUAGE";
    /** Q88b (D-Q88-10): the taker's transferable Kudos do not cover the publication's entry fee. */
    public static final String ENTRY_FEE_SHORT = "QB_ENTRY_FEE_SHORT";
    /** F-S2b1: a node to be lit before answering the publication's node is not lit by the taker. */
    public static final String TREE_NOT_UNLOCKED = "QB_TREE_NOT_UNLOCKED";
    /** F-S2b1: the node the publication is bound to is no longer in effect. */
    public static final String TREE_NODE_CLOSED = "QB_TREE_NODE_CLOSED";
    /** F-S4a: a challenge (bound to a node Sponsors light) is answered by the operator's Sponsors, not by Takers. */
    public static final String FOR_SPONSORS = "QB_ATTEMPT_FOR_SPONSORS";
    /**
     * Q123a (board ㊹e): the scholar gate ({@code qb.tree.gate.scholar-node}) is set and the caller has not lit its
     * node: a new start of a Sponsor's quiz is refused until they become a scholar (the platform map's own quizzes are not).
     */
    public static final String NOT_SCHOLAR = "QB_NOT_SCHOLAR";
    /** Q127: the publication is a video with no questions: there is nothing to start. */
    public static final String VIDEO_ONLY = "QB_ATTEMPT_VIDEO_ONLY";

    public static final List<String> ALL = List.of(TOO_FAST, NOT_OPEN, NOT_VISIBLE, BUDGET_FULL, QUOTA_FULL, FUNDS_SHORT,
        ALREADY_TAKEN, VERSION_CHANGED, OWN_PUBLICATION, EXPIRED, NOT_IN_PROGRESS, FINISHED, ANSWER_INVALID, INCOMPLETE, SINGLE_CHOICE, PUBLICATION_MISMATCH,
        FEE_RATE_INVALID, REWARD_PENDING, REWARD_CASH, REWARD_REDEEM, REWARD_DIGITAL,
        REWARD_DIGITAL_DUE, LANGUAGE, ENTRY_FEE_SHORT, TREE_NOT_UNLOCKED,
        TREE_NODE_CLOSED, FOR_SPONSORS, NOT_SCHOLAR, VIDEO_ONLY);

    private PlayCodes() {}
}
