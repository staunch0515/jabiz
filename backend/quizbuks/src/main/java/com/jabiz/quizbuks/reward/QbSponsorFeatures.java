package com.jabiz.quizbuks.reward;

import com.jabiz.entity.EntityDefinition;
import com.jabiz.entity.TemporalRole;
import com.jabiz.quizbuks.identity.AccountLimits;
import com.jabiz.quizbuks.publishing.RewardMethod;

import java.util.List;

/**
 * Q125 (the requester 2026-12-13): the reward methods and features a Sponsor applies for and their operator opens
 * ({@code qb_sponsor_feature}, one row per Sponsor and item, V174), and the Sponsors whose features were carried over
 * from the gates when this went in ({@code qb_sponsor_feature_carry}). Both are ordinary tables the processes alone
 * write ({@link SponsorFeatureProcesses}); the history is the platform's audit.
 */
public final class QbSponsorFeatures {

    public static final String FEATURE = "QbSponsorFeature";
    public static final String CARRY = "QbSponsorFeatureCarry";

    public static final String DEFAULT_DATASET = "urn:jabiz:dataset:default:" + FEATURE;
    /** The caller's own rows (as a Sponsor), read only. */
    public static final String MY_DATASET = "urn:jabiz:dataset:me:" + FEATURE;
    public static final String CARRY_DATASET = "urn:jabiz:dataset:default:" + CARRY;

    public static final String FEATURE_DICTIONARY = "urn:jabiz:dict:quizbuks:sponsor-feature";
    public static final String STATUS_DICTIONARY = "urn:jabiz:dict:quizbuks:sponsor-feature-status";

    /** The two benefit roles (Q89) and AI question writing, besides the four reward methods. */
    public static final String BENEFIT_SPONSOR = "BENEFIT_SPONSOR";
    public static final String BENEFIT_PROVIDER = "BENEFIT_PROVIDER";
    public static final String AI = "AI";

    /** Every item, in the order of the console's list (board S30–32). */
    public static final List<String> FEATURES = List.of(RewardMethod.PLATFORM, RewardMethod.OFFLINE_REDEEM,
        RewardMethod.DIGITAL_PRIZE, RewardMethod.SPONSOR_CASH, BENEFIT_SPONSOR, BENEFIT_PROVIDER, AI);

    public static final String PENDING = "PENDING";
    public static final String GRANTED = "GRANTED";
    public static final String REJECTED = "REJECTED";
    public static final List<String> STATUSES = List.of(PENDING, GRANTED, REJECTED);
    /** Q125b2: the states of a change to an open item (cash's limit): in review, or sent back. */
    public static final List<String> CHANGE_STATUSES = List.of(PENDING, REJECTED);

    /** Applied for and reviewed. */
    public static final String APPLICATION = "APPLICATION";
    /** Usable when Q125 went in, carried over from the gates (decision 3 of 2026-12-13). */
    public static final String CARRIED = "CARRIED";

    public static final String CARRY_PENDING = "PENDING";
    public static final String CARRY_DONE = "DONE";

    public static final int NOTE_LENGTH = 500;
    public static final int REASON_LENGTH = 500;

    public static final EntityDefinition FEATURE_ENTITY = EntityDefinition.define(FEATURE, eb -> {
        eb.physicalTable("qb_sponsor_feature");
        eb.primaryKey("featureRowId");
        eb.field("featureRowId", f -> f.physicalColumn("feature_row_id").immutable(true).required(true)
            .generated(true).asSemanticIdentity("urn:jabiz:entity:quizbuks:sponsor-feature"));
        eb.field("userId", f -> f.physicalColumn("user_id").immutable(true).required(true)
            .asText(AccountLimits.USER_ID_LENGTH));
        eb.field("feature", f -> f.physicalColumn("feature").immutable(true).required(true)
            .asCode(FEATURE_DICTIONARY, FEATURES.toArray(String[]::new)));
        eb.field("status", f -> f.physicalColumn("status").required(true).processOnly()
            .asCode(STATUS_DICTIONARY, STATUSES.toArray(String[]::new)));
        eb.field("source", f -> f.physicalColumn("source").required(true).processOnly().asText(16));
        // What the Sponsor wrote to their operator (optional, board S30–32).
        eb.field("note", f -> f.physicalColumn("note").processOnly().asText(NOTE_LENGTH, true));
        // When the Sponsor ticked "I have read the rules of this item".
        eb.field("rulesReadAt", f -> f.physicalColumn("rules_read_at").processOnly()
            .asTemporal(TemporalRole.EVENT_TIME));
        eb.field("appliedAt", f -> f.physicalColumn("applied_at").processOnly().asTemporal(TemporalRole.EVENT_TIME));
        eb.field("approvalRequestId", f -> f.physicalColumn("approval_request_id").processOnly().asText(64));
        // SPONSOR_CASH only: the most one attempt may win in cash, set by the operator while reviewing and frozen when
        // opened; none: qb.reward.max-per-attempt alone.
        eb.field("cashLimit", f -> f.physicalColumn("cash_limit").processOnly().asMonetary("JPY", 0));
        // Q125b2, SPONSOR_CASH open only: a change of the limit applied for (PENDING) or sent back (REJECTED); none
        // when there is none. Cash stays open with cashLimit throughout; the latest application's note, times,
        // request and reason are the row's own fields.
        eb.field("changeStatus", f -> f.physicalColumn("change_status").processOnly()
            .asCode(STATUS_DICTIONARY, CHANGE_STATUSES.toArray(String[]::new)));
        // The limit the operator sets for the change in review; it replaces cashLimit when the change is approved.
        eb.field("proposedCashLimit", f -> f.physicalColumn("proposed_cash_limit").processOnly()
            .asMonetary("JPY", 0));
        // What the Sponsor would like the limit changed to (optional, board S32b); only for the operator to read.
        eb.field("requestedCashLimit", f -> f.physicalColumn("requested_cash_limit").processOnly()
            .asMonetary("JPY", 0));
        // When the limit in force was set (opened with it, or a change approved); boards S32b / O2b name the day.
        eb.field("cashLimitSetAt", f -> f.physicalColumn("cash_limit_set_at").processOnly()
            .asTemporal(TemporalRole.EVENT_TIME));
        eb.field("decidedAt", f -> f.physicalColumn("decided_at").processOnly().asTemporal(TemporalRole.EVENT_TIME));
        eb.field("rejectReason", f -> f.physicalColumn("reject_reason").processOnly().asText(REASON_LENGTH, true));
        eb.field("revision", f -> f.physicalColumn("revision").required(true).processOnly().asNumeric(9, 0));
        eb.field("version", f -> f.physicalColumn("version").asVersion());
        eb.unique("uk_qb_sponsor_feature_user", "userId", "feature");
        eb.listView("default", lv -> lv
            .columns("userId", "feature", "status", "source", "appliedAt", "decidedAt", "cashLimit")
            .filters("userId", "feature", "status", "source", "appliedAt")
            .sorts("appliedAt", "decidedAt", "userId")
            .defaultSort("appliedAt", false));
    });

    public static final EntityDefinition CARRY_ENTITY = EntityDefinition.define(CARRY, eb -> {
        eb.physicalTable("qb_sponsor_feature_carry");
        eb.primaryKey("userId");
        eb.field("userId", f -> f.physicalColumn("user_id").immutable(true).required(true)
            .asText(AccountLimits.USER_ID_LENGTH));
        eb.field("status", f -> f.physicalColumn("status").required(true).processOnly().asText(8));
        eb.field("carried", f -> f.physicalColumn("carried").processOnly().asNumeric(9, 0));
        eb.field("doneAt", f -> f.physicalColumn("done_at").processOnly().asTemporal(TemporalRole.EVENT_TIME));
        eb.field("version", f -> f.physicalColumn("version").asVersion());
        eb.listView("default", lv -> lv
            .columns("userId", "status", "carried", "doneAt")
            .filters("userId", "status")
            .sorts("userId", "doneAt")
            .defaultSort("userId", true));
    });

    /** Whether an item is one of the four reward methods (the others are features). */
    public static boolean isMethod(String feature) {
        return RewardMethod.ALL.contains(feature);
    }

    private QbSponsorFeatures() {}
}
