package com.jabiz.quizbuks.operator;

import java.util.List;

/**
 * The refusal codes of operators (docs/quizbuks/plans/Q48-operators.md, Q48a), each with a message in the three
 * languages. The processes refuse with 422; another operator's member or record is 404 without saying which.
 */
public final class OperatorCodes {

    /** The caller is no member of an operator (removed, or never named). */
    public static final String NOT_MEMBER = "QB_OPERATOR_NOT_MEMBER";
    /** The caller's operator is suspended: its members act no more. */
    public static final String SUSPENDED = "QB_OPERATOR_SUSPENDED";
    /** Only the operator's lead removes its members. */
    public static final String NOT_LEAD = "QB_OPERATOR_NOT_LEAD";
    /** A blank or overlong name, contact or address of an operator. */
    public static final String FIELD = "QB_OPERATOR_FIELD";
    /** An unknown status or collection of an operator. */
    public static final String CODE = "QB_OPERATOR_CODE";
    /** The operator was changed since the page read it: read it again. */
    public static final String CHANGED = "QB_OPERATOR_CHANGED";
    /** The person is a member of another operator already. */
    public static final String MEMBER_ELSEWHERE = "QB_OPERATOR_MEMBER_ELSEWHERE";
    /** The person runs a sponsor account: a member reviews sponsors, so they are not one. */
    public static final String MEMBER_IS_SPONSOR = "QB_OPERATOR_MEMBER_IS_SPONSOR";
    /** The person's e-mail address is not verified (every QuizBuks write needs one). */
    public static final String MEMBER_UNVERIFIED = "QB_OPERATOR_MEMBER_UNVERIFIED";
    /** The operator has its most members already. */
    public static final String MEMBERS_FULL = "QB_OPERATOR_MEMBERS_FULL";
    /** A lead does not remove themself (headquarters does, or names another lead first). */
    public static final String LEAD_SELF = "QB_OPERATOR_LEAD_SELF";
    /** The user an operator acts on runs no sponsor account (an operator bans sponsors only). */
    public static final String NOT_A_SPONSOR = "QB_OPERATOR_NOT_A_SPONSOR";
    /** Headquarters took the publication down, or another operator did: the operator does not resume it. */
    public static final String HQ_TAKEDOWN = "QB_OPERATOR_HQ_TAKEDOWN";
    /** Headquarters banned the user, or another operator did: the operator does not lift the ban. */
    public static final String HQ_BAN = "QB_OPERATOR_HQ_BAN";
    /** F-S1: a new operator is created with its lead. */
    public static final String LEAD_REQUIRED = "QB_OPERATOR_LEAD_REQUIRED";
    /** F-S1: an operator's own sponsor is never reassigned. */
    public static final String DIRECT_SPONSOR_FIXED = "QB_DIRECT_SPONSOR_FIXED";
    /** F-S1: the operator does not take this kind of publisher. */
    public static final String KIND_NOT_TAKEN = "QB_OPERATOR_KIND_NOT_TAKEN";
    /** F-S1: a sponsor with reviews pending is not moved until the platform can move the reviews with them. */
    public static final String REVIEW_PENDING = "QB_SPONSOR_REVIEW_PENDING";
    /** F-C10: the sponsor has more AI help conversations with a person than one move takes. */
    public static final String HELP_PENDING = "QB_SPONSOR_HELP_PENDING";
    /** F-S1: no default operator takes new sponsors yet (the platform's administrator creates it after installing). */
    public static final String DEFAULT_MISSING = "QB_OPERATOR_DEFAULT_MISSING";
    /** The default operator stops being it only when another becomes it (F-S1). */
    public static final String DEFAULT_KEEP = "QB_OPERATOR_DEFAULT_KEEP";
    /** The default operator must be active (F-S1). */
    public static final String DEFAULT_INACTIVE = "QB_OPERATOR_DEFAULT_INACTIVE";
    /** The decision is not one an operator's member made on a review (a sponsor's or a publication's). */
    public static final String NOT_AN_OPERATOR_DECISION = "QB_OPERATOR_NOT_AN_OPERATOR_DECISION";
    /** A problem found by a spot check needs a note saying what it is. */
    public static final String SPOT_CHECK_NOTE = "QB_OPERATOR_SPOT_CHECK_NOTE";
    /** The sponsor is assigned to this operator already (or to headquarters, when moving them back). */
    public static final String SAME_OPERATOR = "QB_OPERATOR_SAME";

    /** Q48b: a month is settled only once it has ended (in Japan). */
    public static final String MONTH_OPEN = "QB_OPERATOR_MONTH_OPEN";
    /**
     * Q48b: the platform's share of the operator's plan ({@code qb.operator.plan.<n>.share}) is not published, or not
     * a fraction from 0 to 1.
     */
    public static final String NO_SHARE = "QB_OPERATOR_NO_SHARE";
    /** Q48d: the month has prospecting costs and the yen of a dollar (qb.prospect.usd-jpy) is not published. */
    public static final String NO_RATE = "QB_OPERATOR_NO_RATE";
    /** F-M12: a setting of the operators' share is not published (param {@code param}); none is assumed. */
    public static final String NO_SHARE_SETTING = "QB_OPERATOR_NO_SHARE_SETTING";
    /** F-M12: a setting of the operators' share is not valid (params {@code param}, {@code value}). */
    public static final String SHARE_SETTING_INVALID = "QB_OPERATOR_SHARE_SETTING_INVALID";
    /** Q48b: only an issued settlement is paid (one being approved, or paid, is not again). */
    public static final String SETTLEMENT_STATE = "QB_OPERATOR_SETTLEMENT_STATE";
    /** Q48b: the settlement has nothing payable. */
    public static final String SETTLEMENT_NOTHING = "QB_OPERATOR_SETTLEMENT_NOTHING";
    /** Q48b: no approval rule asks for a second person on the operators' payments. */
    public static final String SETTLEMENT_NO_REVIEW = "QB_OPERATOR_SETTLEMENT_NO_REVIEW";
    /** Q48e-2: a plan changes from a later month (param {@code month}, the current one). */
    public static final String PLAN_MONTH = "QB_OPERATOR_PLAN_MONTH";
    /** Q48e-2: a change of the operator's plan is waiting for its approval. */
    public static final String PLAN_PENDING = "QB_OPERATOR_PLAN_PENDING";
    /** Q48e-2: no approval rule asks for a second person on the operators' plans. */
    public static final String PLAN_NO_REVIEW = "QB_OPERATOR_PLAN_NO_REVIEW";
    /** Q48e-2: the plan's terms are not set (param {@code plan}). */
    public static final String NO_PLAN = "QB_OPERATOR_NO_PLAN";
    /** Q48e-2: the bank account as typed is not valid (field by field). */
    public static final String BANK_ACCOUNT = "QB_OPERATOR_BANK_ACCOUNT";
    /** Q48e-2: the operator has no bank account to withdraw to. */
    public static final String WITHDRAWAL_NO_ACCOUNT = "QB_OPERATOR_WITHDRAWAL_NO_ACCOUNT";
    /** Q48e-2: the bank account changed lately (param {@code from}, when withdrawals are possible again). */
    public static final String WITHDRAWAL_COOLDOWN = "QB_OPERATOR_WITHDRAWAL_COOLDOWN";
    /** Q48e-2: the amount is below the least (param {@code min}) or above the balance (param {@code balance}). */
    public static final String WITHDRAWAL_AMOUNT = "QB_OPERATOR_WITHDRAWAL_AMOUNT";
    /** Q48e-2: a withdrawal is open already. */
    public static final String WITHDRAWAL_OPEN = "QB_OPERATOR_WITHDRAWAL_OPEN";
    /** F-M12 (question 6): the platform operator (the default one, {@code defaultForNew}) does not withdraw. */
    public static final String WITHDRAWAL_PLATFORM = "QB_OPERATOR_WITHDRAWAL_PLATFORM";
    /** Q48e-2: the withdrawal is not in a state for this (param {@code status}). */
    public static final String WITHDRAWAL_STATE = "QB_OPERATOR_WITHDRAWAL_STATE";
    /** F-M4: the amount is not whole yen from 1 to the account's balance (param {@code balance}). */
    public static final String TRANSFER_AMOUNT = "QB_OPERATOR_TRANSFER_AMOUNT";
    /** F-M4: the operator has no direct Sponsor, or its onboarding is not approved. */
    public static final String TRANSFER_NO_DIRECT = "QB_OPERATOR_TRANSFER_NO_DIRECT";
    /** F-M4: the operator's direct Sponsor is banned: nothing is transferred to it (the controller, 2026-11-10). */
    public static final String TRANSFER_DIRECT_BANNED = "QB_OPERATOR_TRANSFER_DIRECT_BANNED";
    /** A transfer with a request key the operator already used (a submission made twice without its replay). */
    public static final String TRANSFER_REPEATED = "QB_OPERATOR_TRANSFER_REPEATED";
    /** Q48e-2: no approval rule asks for a second person on the operators' withdrawals. */
    public static final String WITHDRAWAL_NO_REVIEW = "QB_OPERATOR_WITHDRAWAL_NO_REVIEW";

    public static final List<String> ALL = List.of(NOT_MEMBER, SUSPENDED, NOT_LEAD, FIELD, CODE, CHANGED,
        MEMBER_ELSEWHERE, MEMBER_IS_SPONSOR, MEMBER_UNVERIFIED, MEMBERS_FULL, LEAD_SELF, NOT_A_SPONSOR, HQ_TAKEDOWN,
        HQ_BAN, LEAD_REQUIRED, DIRECT_SPONSOR_FIXED, KIND_NOT_TAKEN, REVIEW_PENDING, HELP_PENDING, DEFAULT_MISSING, DEFAULT_KEEP,
        DEFAULT_INACTIVE,
        NOT_AN_OPERATOR_DECISION, SPOT_CHECK_NOTE, SAME_OPERATOR, MONTH_OPEN, NO_SHARE, SETTLEMENT_STATE,
        SETTLEMENT_NOTHING, SETTLEMENT_NO_REVIEW, NO_RATE, PLAN_MONTH, PLAN_PENDING, PLAN_NO_REVIEW, NO_PLAN,
        NO_SHARE_SETTING, SHARE_SETTING_INVALID, BANK_ACCOUNT, WITHDRAWAL_NO_ACCOUNT, WITHDRAWAL_COOLDOWN, WITHDRAWAL_AMOUNT, WITHDRAWAL_OPEN, WITHDRAWAL_STATE,
        TRANSFER_AMOUNT, TRANSFER_NO_DIRECT, TRANSFER_DIRECT_BANNED, TRANSFER_REPEATED,
        WITHDRAWAL_NO_REVIEW,
        // Q124: a push code no longer in use (the start of the gate quiz by it, board ㉕+c).
        PushCodes.STOPPED);

    private OperatorCodes() {}
}
