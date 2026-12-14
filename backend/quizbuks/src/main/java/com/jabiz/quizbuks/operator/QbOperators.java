package com.jabiz.quizbuks.operator;

import com.jabiz.entity.EntityDefinition;
import com.jabiz.entity.TemporalRole;
import com.jabiz.runtime.security.SecurityEntities;
import com.jabiz.quizbuks.content.QbContent;

import java.util.List;

/**
 * Operators (docs/quizbuks/plans/Q48-operators.md, Q48a): the agents who run sponsors in a back office of their own,
 * {@code /operator/} (sign-in entry {@value #ENTRY}, role {@code QB_OPERATOR}). Four ordinary tables, written by the
 * processes only ({@link OperatorProcesses}, {@link OperatorActs}):
 * <ul>
 *   <li>{@value #OPERATOR}: who the operator is, how its money is collected and whether it runs;</li>
 *   <li>{@value #MEMBER}: its staff, one operator at a time per person; a removed member's row stays;</li>
 *   <li>{@value #ASSIGNMENT}: which operator a sponsor belongs to; every sponsor has one (F-S1), an operator's own
 *       sponsor's is fixed;</li>
 *   <li>{@value #SPOT_CHECK}: headquarters' check of a review an operator decided (D-Q48-5).</li>
 * </ul>
 * Lock order: {@code qb.operator:<operator>} → {@code qb.operator-member:<user>} → the account, publication and
 * other locks of the act (an operator's acts hold the caller's membership shared for the process, so a removal takes
 * effect at the next act).
 */
public final class QbOperators {

    public static final String OPERATOR = "QbOperator";
    public static final String MEMBER = "QbOperatorMember";
    public static final String ASSIGNMENT = "QbSponsorOperator";
    /**
     * Who made the assignment of a sponsor who applied on their own (F-S1): the platform, to the operator that takes
     * new sponsors ({@code defaultForNew}). A prospecting claim (Q48d) replaces it; a reassignment or a claim is never
     * replaced by it.
     */
    public static final String BY_DEFAULT = "auto:default";
    /** Who made the fixed assignment of an operator's own sponsor (F-S1): the operator's creation or its first lead. */
    public static final String BY_DIRECT = "auto:direct";
    /**
     * Who made the assignment of an operator's other sponsor the first launch makes (Q119m, the samples): the run, from
     * its configuration. Not fixed; a prospecting claim does not replace it (only {@link #BY_DEFAULT} is replaced).
     */
    public static final String BY_FIRST_LAUNCH = "auto:first-launch";
    /** Q124: the prefix of who assigned a Sponsor who passed the gate quiz by an operator's push code ({@code push:<code>}). */
    public static final String BY_PUSH_PREFIX = "push:";
    /**
     * Q124: who assigned a Sponsor to the platform's operator because the operator of the push code they passed by no
     * longer takes Sponsors (they are told). Not replaced by a prospecting claim.
     */
    public static final String BY_PUSH_FALLBACK = "auto:push-fallback";
    /** The kind of publisher a sponsor is ({@code PublisherKind.SPONSOR}); the only one operators take for now. */
    public static final String SPONSOR_KIND = "SPONSOR";
    public static final String SPOT_CHECK = "QbReviewSpotCheck";
    /** Q124: an operator's push code (the QR code and {@code /r/<code>}), {@link PushCodes}. */
    public static final String PUSH_CODE = "QbOperatorPushCode";

    /** The operators' sign-in entry ({@code jabiz.security.entries.operator}, {@code /operator/}). */
    public static final String ENTRY = "operator";

    public static final String STATUS_DICTIONARY = "urn:jabiz:dict:quizbuks:operator-status";
    public static final String COLLECTION_DICTIONARY = "urn:jabiz:dict:quizbuks:operator-collection";
    public static final String SPOT_CHECK_DICTIONARY = "urn:jabiz:dict:quizbuks:spot-check-result";

    /** The operator runs: its members sign in and act. */
    public static final String ACTIVE = "ACTIVE";
    /** The operator stopped (its contract ended, say): its members do not sign in; its sponsors stay its own. */
    public static final String SUSPENDED = "SUSPENDED";
    public static final List<String> STATUSES = List.of(ACTIVE, SUSPENDED);

    /** The platform collects the operator's sponsors' money and settles with it monthly (D-Q48-7). */
    public static final String PLATFORM = "PLATFORM";
    /** Later (D-Q48-8): the operator collects the money itself. Not offered yet. */
    public static final String DIRECT = "DIRECT";
    public static final List<String> COLLECTIONS = List.of(PLATFORM);

    /** Headquarters looked at the decision and found it right. */
    public static final String CHECK_OK = "OK";
    /** Headquarters found a problem: it acts itself (takes down, bans); the operator cannot undo that. */
    public static final String CHECK_PROBLEM = "PROBLEM";
    public static final List<String> CHECK_RESULTS = List.of(CHECK_OK, CHECK_PROBLEM);

    public static final int NAME_LENGTH = 200;
    public static final int CONTACT_NAME_LENGTH = 100;
    public static final int EMAIL_LENGTH = 254;
    public static final int NOTE_LENGTH = 2000;
    public static final int REASON_LENGTH = 500;
    public static final int INTRO_LENGTH = 1000;
    /** Members of one operator at most (they are few, like a sponsor's staff, D-Q48-3). */
    public static final int MAX_MEMBERS = 50;

    /**
     * The entry scope of the operators' sessions (Q59c-2, platform decision D64): the operator the member works for.
     * The data an operator's permissions read is limited to it ({@link OperatorScopes}).
     */
    public static final String SCOPE = "operator";

    /**
     * Taken exclusively by whoever creates an operator or changes which one takes new sponsors (F-S1): one at most
     * does ({@code defaultForNew}).
     */
    public static final String DEFAULT_LOCK = "qb.operator.default";

    /** The caller's own memberships (the operator's templates start from it). */
    public static final String OWN_MEMBERSHIP_DATASET = "urn:jabiz:dataset:operator:QbOperatorMember";
    /** Q124 (board O1): the gate quiz's first passes by the operator's own push codes (its entry scope). */
    public static final String RECRUIT_PASS_DATASET = "urn:jabiz:dataset:operator:QbBecomeSponsorPass";
    /** The Sponsor's own assignment, read only (F-S1b: "your operator" on the Sponsor app). */
    public static final String OWN_ASSIGNMENT_DATASET = "urn:jabiz:dataset:sponsor:QbSponsorOperator";

    public static String defaultDataset(String entity) {
        return "urn:jabiz:dataset:default:" + entity;
    }

    /** Taken exclusively by whoever changes the operator or its members. */
    public static String operatorLockName(Object operatorId) {
        return operatorId == null ? null : "qb.operator:" + operatorId;
    }

    /**
     * A person's membership: an operator's acts hold it shared for the process, adding and removing take it
     * exclusively, so a removal takes effect at the member's next act.
     */
    public static String memberLockName(Object userId) {
        return userId == null ? null : "qb.operator-member:" + userId;
    }

    /** Taken exclusively by the reassignment of a sponsor. */
    public static String assignmentLockName(Object sponsorId) {
        return sponsorId == null ? null : "qb.sponsor-operator:" + sponsorId;
    }

    /** Q119h: operators' names, for the public trial page only. */
    public static final String PUBLIC_DATASET = "urn:jabiz:dataset:public:" + OPERATOR;

    public static final EntityDefinition OPERATOR_ENTITY = EntityDefinition.define(OPERATOR, eb -> {
        eb.physicalTable("qb_operator");
        eb.primaryKey("operatorId");
        eb.field("operatorId", f -> f.physicalColumn("operator_id").immutable(true).required(true).generated(true)
            .asSemanticIdentity("urn:jabiz:entity:quizbuks:operator"));
        eb.field("name", f -> f.physicalColumn("name").required(true).asText(NAME_LENGTH));
        eb.field("contactName", f -> f.physicalColumn("contact_name").required(true).asText(CONTACT_NAME_LENGTH));
        eb.field("contactEmail", f -> f.physicalColumn("contact_email").required(true).asText(EMAIL_LENGTH));
        eb.field("collection", f -> f.physicalColumn("collection").required(true)
            .asCode(COLLECTION_DICTIONARY, PLATFORM, DIRECT));
        eb.field("status", f -> f.physicalColumn("status").required(true)
            .asCode(STATUS_DICTIONARY, STATUSES.toArray(String[]::new)));
        eb.field("note", f -> f.physicalColumn("note").asText(NOTE_LENGTH, true));
        // Q124 (board S5b "你的运营商"): what the operator tells the sponsors it looks after, in its own words.
        eb.field("intro", f -> f.physicalColumn("intro").asText(INTRO_LENGTH, true));
        // Three languages, package 2: the name in the other languages ({language: text}, NameTranslations).
        eb.field("nameTranslations", f -> f.physicalColumn("name_translations").asText(null, true));
        // Q59c: the operator's language, shown and used by prospecting; it no longer decides where sponsors go (F-S1).
        eb.field("language", f -> f.physicalColumn("language")
            .asCode(QbContent.LANGUAGE_DICTIONARY, QbContent.LANGUAGES.toArray(String[]::new)));
        // F-S1: whether naturally arriving sponsors go to it (one operator at most: the default operator).
        eb.field("defaultForNew", f -> f.physicalColumn("default_for_new").required(true).asBool());
        // F-S1: the kinds of publisher it takes, comma-separated (SPONSOR only in the first launch).
        eb.field("publisherKinds", f -> f.physicalColumn("publisher_kinds").required(true).asText(40));
        // F-S1: its own sponsor, the first lead's account; empty until the operator has a lead.
        eb.field("directSponsorId", f -> f.physicalColumn("direct_sponsor_id").asText(128));
        eb.field("createdAt", f -> f.physicalColumn("created_at").immutable(true).required(true)
            .asTemporal(TemporalRole.EVENT_TIME));
        eb.field("createdBy", f -> f.physicalColumn("created_by").immutable(true).required(true).asText(128));
        eb.field("revision", f -> f.physicalColumn("revision").required(true).asNumeric(9, 0));
        eb.field("version", f -> f.physicalColumn("version").asVersion());
        eb.display("name");
        eb.listView("default", lv -> lv
            .columns("name", "language", "defaultForNew", "directSponsorId", "contactName", "contactEmail",
                "collection", "status", "createdAt")
            .filters("name", "defaultForNew", "status", "createdAt")
            .sorts("name", "createdAt")
            .defaultSort("createdAt", false));
    });

    public static final EntityDefinition MEMBER_ENTITY = EntityDefinition.define(MEMBER, eb -> {
        eb.physicalTable("qb_operator_member");
        eb.primaryKey("memberId");
        eb.field("memberId", f -> f.physicalColumn("member_id").immutable(true).required(true).generated(true)
            .asSemanticIdentity("urn:jabiz:entity:quizbuks:operator-member"));
        eb.field("operatorId", f -> f.physicalColumn("operator_id").immutable(true).required(true).asText(36));
        // A platform user, as a reference: the sign-in guard's read binds the user id as a UUID (as QbUserBan's).
        eb.field("userId", f -> f.physicalColumn("user_id").immutable(true).required(true)
            .asReference(SecurityEntities.USER));
        eb.field("lead", f -> f.physicalColumn("lead").required(true).asBool());
        eb.field("operatorActive", f -> f.physicalColumn("operator_active").required(true).asBool());
        eb.field("addedAt", f -> f.physicalColumn("added_at").immutable(true).required(true)
            .asTemporal(TemporalRole.EVENT_TIME));
        eb.field("addedBy", f -> f.physicalColumn("added_by").immutable(true).required(true).asText(128));
        eb.field("removedAt", f -> f.physicalColumn("removed_at").asTemporal(TemporalRole.EVENT_TIME));
        eb.field("removedBy", f -> f.physicalColumn("removed_by").asText(128));
        eb.field("version", f -> f.physicalColumn("version").asVersion());
        eb.listView("default", lv -> lv
            .columns("operatorId", "userId", "lead", "addedAt", "removedAt")
            .filters("operatorId", "userId", "lead", "addedAt", "removedAt")
            .sorts("addedAt")
            .defaultSort("addedAt", false));
    });

    public static final EntityDefinition ASSIGNMENT_ENTITY = EntityDefinition.define(ASSIGNMENT, eb -> {
        eb.physicalTable("qb_sponsor_operator");
        eb.primaryKey("assignmentId");
        eb.field("assignmentId", f -> f.physicalColumn("assignment_id").immutable(true).required(true)
            .generated(true).asSemanticIdentity("urn:jabiz:entity:quizbuks:sponsor-operator"));
        eb.field("userId", f -> f.physicalColumn("user_id").immutable(true).required(true).asText(128));
        eb.field("operatorId", f -> f.physicalColumn("operator_id").required(true).asText(36));
        eb.field("assignedAt", f -> f.physicalColumn("assigned_at").required(true)
            .asTemporal(TemporalRole.EVENT_TIME));
        eb.field("assignedBy", f -> f.physicalColumn("assigned_by").required(true).asText(128));
        eb.field("reason", f -> f.physicalColumn("reason").required(true).asText(REASON_LENGTH));
        // F-S1: an operator's own sponsor's assignment, never reassigned (QB_DIRECT_SPONSOR_FIXED).
        eb.field("fixed", f -> f.physicalColumn("fixed").required(true).asBool());
        eb.field("version", f -> f.physicalColumn("version").asVersion());
        eb.unique("uk_qb_sponsor_operator_user", "userId");
        eb.listView("default", lv -> lv
            .columns("userId", "operatorId", "assignedAt", "assignedBy", "reason")
            .filters("userId", "operatorId", "assignedAt")
            .sorts("assignedAt")
            .defaultSort("assignedAt", false));
    });

    public static final EntityDefinition SPOT_CHECK_ENTITY = EntityDefinition.define(SPOT_CHECK, eb -> {
        eb.physicalTable("qb_review_spot_check");
        eb.primaryKey("checkId");
        eb.field("checkId", f -> f.physicalColumn("check_id").immutable(true).required(true).generated(true)
            .asSemanticIdentity("urn:jabiz:entity:quizbuks:review-spot-check"));
        eb.field("decisionId", f -> f.physicalColumn("decision_id").immutable(true).required(true).asText(36));
        eb.field("result", f -> f.physicalColumn("result").required(true)
            .asCode(SPOT_CHECK_DICTIONARY, CHECK_RESULTS.toArray(String[]::new)));
        eb.field("note", f -> f.physicalColumn("note").asText(NOTE_LENGTH, true));
        eb.field("checkedAt", f -> f.physicalColumn("checked_at").required(true).asTemporal(TemporalRole.EVENT_TIME));
        eb.field("checkedBy", f -> f.physicalColumn("checked_by").required(true).asText(128));
        eb.field("version", f -> f.physicalColumn("version").asVersion());
        eb.unique("uk_qb_review_spot_check_decision", "decisionId");
        eb.listView("default", lv -> lv
            .columns("decisionId", "result", "note", "checkedAt", "checkedBy")
            .filters("decisionId", "result", "checkedAt")
            .sorts("checkedAt")
            .defaultSort("checkedAt", false));
    });

    /**
     * Q124 (docs/quizbuks/plans/Q124-become-sponsor-push.md): an operator's push code. One in use per operator (a
     * partial unique index); stopping it keeps the row, so a link printed before is told it no longer works.
     */
    public static final EntityDefinition PUSH_CODE_ENTITY = EntityDefinition.define(PUSH_CODE, eb -> {
        eb.physicalTable("qb_operator_push_code");
        eb.primaryKey("codeId");
        eb.field("codeId", f -> f.physicalColumn("code_id").immutable(true).required(true).generated(true)
            .asSemanticIdentity("urn:jabiz:entity:quizbuks:operator-push-code"));
        eb.field("code", f -> f.physicalColumn("code").immutable(true).required(true).asText(PushCodes.LENGTH));
        eb.field("operatorId", f -> f.physicalColumn("operator_id").immutable(true).required(true).asText(36));
        eb.field("createdAt", f -> f.physicalColumn("created_at").immutable(true).required(true)
            .asTemporal(TemporalRole.EVENT_TIME));
        eb.field("createdBy", f -> f.physicalColumn("created_by").immutable(true).required(true).asText(128));
        eb.field("stoppedAt", f -> f.physicalColumn("stopped_at").asTemporal(TemporalRole.EVENT_TIME));
        eb.field("stoppedBy", f -> f.physicalColumn("stopped_by").asText(128));
        eb.field("version", f -> f.physicalColumn("version").asVersion());
        eb.unique("uk_qb_operator_push_code_code", "code");
        eb.listView("default", lv -> lv
            .columns("code", "operatorId", "createdAt", "stoppedAt")
            .filters("code", "operatorId", "createdAt", "stoppedAt")
            .sorts("createdAt")
            .defaultSort("createdAt", false));
    });

    private QbOperators() {}
}
