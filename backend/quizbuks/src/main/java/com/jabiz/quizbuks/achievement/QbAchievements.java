package com.jabiz.quizbuks.achievement;

import com.jabiz.entity.EntityDefinition;
import com.jabiz.entity.TemporalRole;
import com.jabiz.entity.i18n.I18nText;
import java.util.List;

/**
 * A Sponsor's catalog of achievements (Q118a2, docs/quizbuks/plans/Q118-multiple-trees.md §2.1): {@value #ACHIEVEMENT},
 * one row an achievement, its name and description by language. A node of one of the Sponsor's own graphs may grant one
 * (several nodes of any of their graphs may grant the same); its name is then the certificate's, so that the
 * achievement's content is the certificate. Achievements are shared by the Sponsor's graphs: the conditions that name
 * them (Q118a2, part 2) are the only link between graphs. An ordinary table written by the {@code QB_ACHIEVEMENT_*}
 * processes only ({@code processOnlyWrites}); an achievement is retired, never deleted.
 */
public final class QbAchievements {

    public static final String ACHIEVEMENT = "QbAchievement";
    public static final String DEFAULT_DATASET = "urn:jabiz:dataset:default:" + ACHIEVEMENT;
    /** The caller's own catalog (a Sponsor's), read only, for the templates. */
    public static final String SPONSOR_DATASET = "urn:jabiz:dataset:sponsor:" + ACHIEVEMENT;
    /**
     * Who the official Sponsor is (the parameter {@code qb.achievement.official-owner}), for anybody, signed in or not:
     * a public certificate of the platform's map names the official Sponsor as its issuer (its logo and page).
     */
    public static final String PUBLIC_OFFICIAL_SPONSOR = "urn:jabiz:dataset:public:SysParam";

    /**
     * Q118d: an achievement got, written once whatever the way ({@value #NODE}: a node lit that grants it, the lit record
     * named; {@value #RECORD}: the owner's rule on the answers met). Holding an achievement is an award without a
     * revocation ({@code tree.TreeLights#held}).
     */
    public static final String AWARD = "QbAchievementAward";
    public static final String AWARD_REVOCATION = "QbAchievementAwardRevocation";
    /** Q118d: what an owner's rules last counted of a person's answers (read by the pages for the progress). */
    public static final String TALLY = "QbAchievementTally";
    public static final String MY_AWARDS = "urn:jabiz:dataset:me:" + AWARD;
    public static final String MY_AWARD_REVOCATIONS = "urn:jabiz:dataset:me:" + AWARD_REVOCATION;
    public static final String MY_TALLIES = "urn:jabiz:dataset:me:" + TALLY;
    /** Q118d-2: a request to revoke one award by hand (another member approves it). */
    public static final String REVOKE_REQUEST = "QbAchievementRevokeRequest";
    /** Q118d-2: an owner asking to judge now, by an achievement's current rule, everyone who answered them. */
    public static final String REAWARD = "QbAchievementReaward";
    /** Q118d-2: a person judged by a reaward (one row a person). */
    public static final String REAWARD_ITEM = "QbAchievementReawardItem";
    /** Q118d-2: why an award was revoked: its lit record was ({@value #LIT}), or by hand ({@value #MANUAL}, a bar). */
    public static final String LIT = "LIT";
    public static final String MANUAL = "MANUAL";
    public static final List<String> REVOCATION_KINDS = List.of(LIT, MANUAL);
    public static final String REVOCATION_KIND_DICTIONARY = "urn:jabiz:dict:quizbuks:achievement-revocation-kind";
    public static final String REVOKE_STATUS_DICTIONARY = "urn:jabiz:dict:quizbuks:achievement-revoke-status";
    public static final String REVOKE_REVIEW = "REVIEW";
    public static final String REVOKE_DONE = "REVOKED";
    public static final String REVOKE_REJECTED = "REJECTED";
    public static final String REAWARD_STATUS_DICTIONARY = "urn:jabiz:dict:quizbuks:achievement-reaward-status";
    public static final String RUNNING = "RUNNING";
    public static final String DONE = "DONE";
    /** A Sponsor's own awards (the subject is the caller as a Sponsor: challenges). */
    public static final String MY_SPONSOR_AWARDS = "urn:jabiz:dataset:me-sponsor:" + AWARD;
    public static final String MY_SPONSOR_AWARD_REVOCATIONS = "urn:jabiz:dataset:me-sponsor:" + AWARD_REVOCATION;
    public static final String NODE = "NODE";
    public static final String RECORD = "RECORD";
    public static final List<String> SOURCES = List.of(NODE, RECORD);
    public static final String SOURCE_DICTIONARY = "urn:jabiz:dict:quizbuks:achievement-source";
    /** The longest rule on the answers, as JSON. */
    public static final int RULE_LENGTH = 1000;
    public static final int SCOPE_LENGTH = 200;
    public static final int REASON_LENGTH = 500;

    /** The default dataset of one of the achievements' entities. */
    public static String defaultDataset(String entity) {
        return "urn:jabiz:dataset:default:" + entity;
    }

    public static final String ACTIVE = "ACTIVE";
    public static final String RETIRED = "RETIRED";
    public static final List<String> STATUSES = List.of(ACTIVE, RETIRED);
    public static final String STATUS_DICTIONARY = "urn:jabiz:dict:quizbuks:achievement-status";

    /** The longest name, by language (the certificate's names are the same, QbTrees.NAME_LENGTH). */
    public static final int NAME_LENGTH = 120;
    public static final int DESCRIPTION_LENGTH = 1000;
    public static final int ID_LENGTH = 36;
    public static final int OWNER_LENGTH = 128;

    /** An owner's catalog: its changes one after another (its size is limited). */
    public static String lockName(Object ownerId) {
        return "qb.achievements:" + ownerId;
    }

    public static final EntityDefinition ENTITY = EntityDefinition.define(ACHIEVEMENT, eb -> {
        eb.physicalTable("qb_achievement");
        eb.primaryKey("achievementId");
        eb.field("achievementId", f -> f.physicalColumn("achievement_id").immutable(true).required(true)
            .generated(true).asSemanticIdentity("urn:jabiz:entity:quizbuks:achievement"));
        // The Sponsor's user id (the official Sponsor's too: their achievements are the platform's).
        eb.field("ownerId", f -> f.physicalColumn("owner_id").immutable(true).required(true).asText(OWNER_LENGTH));
        eb.field("name", f -> f.physicalColumn("name").required(true).apply(I18nText.of(NAME_LENGTH)));
        eb.field("description", f -> f.physicalColumn("description").apply(I18nText.of(DESCRIPTION_LENGTH)));
        // S13bt: the translations of the name and description with their originals' hashes (tree.SkillTexts; name and
        // description hold what Takers read).
        eb.field("translations", f -> f.physicalColumn("translations").processOnly()
            .asText(com.jabiz.quizbuks.publishing.PublicationLanguages.JSON_LENGTH));
        eb.field("status", f -> f.physicalColumn("status").required(true).processOnly()
            .asCode(STATUS_DICTIONARY, STATUSES.toArray(String[]::new)));
        eb.field("createdAt", f -> f.physicalColumn("created_at").immutable(true).required(true)
            .asTemporal(TemporalRole.EVENT_TIME));
        eb.field("changedAt", f -> f.physicalColumn("changed_at").required(true).asTemporal(TemporalRole.EVENT_TIME));
        eb.field("revision", f -> f.physicalColumn("revision").required(true).processOnly().asNumeric(9, 0));
        // Q118d: the rule on the answers to the owner's publications that gets it (JSON, RecordRule); none for none.
        eb.field("recordRule", f -> f.physicalColumn("record_rule").processOnly().asText(RULE_LENGTH, true));
        // Q118d: counts the rule's changes (an award names the revision it met).
        eb.field("ruleRevision", f -> f.physicalColumn("rule_revision").required(true).processOnly().asNumeric(9, 0));
        eb.field("version", f -> f.physicalColumn("version").asVersion());
        eb.display("name");
        eb.listView("default", lv -> lv
            .columns("achievementId", "ownerId", "name", "status", "createdAt", "changedAt")
            .filters("ownerId", "status")
            .sorts("createdAt", "changedAt")
            .defaultSort("createdAt", true));
    });

    /** Q118d: an achievement got (append-only, written once). */
    public static final EntityDefinition AWARD_ENTITY = EntityDefinition.define(AWARD, eb -> {
        eb.physicalTable("qb_achievement_award_version");
        eb.primaryKey("awardId");
        eb.field("awardId", f -> f.physicalColumn("award_id").immutable(true).required(true).generated(true)
            .asSemanticIdentity("urn:jabiz:entity:quizbuks:achievement-award"));
        eb.field("subjectKind", f -> f.physicalColumn("subject_kind").immutable(true).required(true)
            .asCode(com.jabiz.quizbuks.tree.QbTrees.LIT_SUBJECT_DICTIONARY,
                com.jabiz.quizbuks.tree.QbTrees.LIT_SUBJECTS.toArray(String[]::new)));
        eb.field("subjectId", f -> f.physicalColumn("subject_id").immutable(true).required(true)
            .asText(OWNER_LENGTH));
        eb.field("achievementId", f -> f.physicalColumn("achievement_id").immutable(true).required(true)
            .asText(ID_LENGTH));
        // The achievement's owner, frozen (who issues it; the record rules count the owner's publications).
        eb.field("ownerId", f -> f.physicalColumn("owner_id").immutable(true).required(true).asText(OWNER_LENGTH));
        eb.field("awardedAt", f -> f.physicalColumn("awarded_at").immutable(true).required(true)
            .asTemporal(TemporalRole.EVENT_TIME));
        eb.field("source", f -> f.physicalColumn("source").immutable(true).required(true)
            .asCode(SOURCE_DICTIONARY, SOURCES.toArray(String[]::new)));
        // NODE: the lit record that got it.
        eb.field("litId", f -> f.physicalColumn("lit_id").immutable(true).asText(ID_LENGTH));
        // RECORD: the rule's revision met, and what was counted then (JSON).
        eb.field("ruleRevision", f -> f.physicalColumn("rule_revision").immutable(true).asNumeric(9, 0));
        eb.field("basis", f -> f.physicalColumn("basis").immutable(true).asText(null, true));
        eb.temporal(t -> t.allowScheduled(false).writeOnce());
        eb.listView("default", lv -> lv
            .columns("subjectKind", "subjectId", "achievementId", "ownerId", "awardedAt", "source")
            .filters("subjectKind", "subjectId", "achievementId", "ownerId", "source", "litId")
            .sorts("awardedAt")
            .defaultSort("awardedAt", false));
    });

    /** Q118d: an award revoked (append-only, written once; an award at most once). */
    public static final EntityDefinition AWARD_REVOCATION_ENTITY = EntityDefinition.define(AWARD_REVOCATION, eb -> {
        eb.physicalTable("qb_achievement_award_revocation_version");
        eb.primaryKey("revocationId");
        eb.field("revocationId", f -> f.physicalColumn("revocation_id").immutable(true).required(true)
            .generated(true).asSemanticIdentity("urn:jabiz:entity:quizbuks:achievement-award-revocation"));
        eb.field("awardId", f -> f.physicalColumn("award_id").immutable(true).required(true).asText(ID_LENGTH));
        // The award's subject again, so that a start reads a person's awards and revocations at once.
        eb.field("subjectKind", f -> f.physicalColumn("subject_kind").immutable(true).required(true)
            .asCode(com.jabiz.quizbuks.tree.QbTrees.LIT_SUBJECT_DICTIONARY,
                com.jabiz.quizbuks.tree.QbTrees.LIT_SUBJECTS.toArray(String[]::new)));
        eb.field("subjectId", f -> f.physicalColumn("subject_id").immutable(true).required(true)
            .asText(OWNER_LENGTH));
        // The lit record whose revocation revoked it (a NODE award); none for another reason.
        eb.field("litId", f -> f.physicalColumn("lit_id").immutable(true).asText(ID_LENGTH));
        eb.field("reason", f -> f.physicalColumn("reason").immutable(true).required(true)
            .asText(REASON_LENGTH, true));
        eb.field("revokedAt", f -> f.physicalColumn("revoked_at").immutable(true).required(true)
            .asTemporal(TemporalRole.EVENT_TIME));
        // Q118d-2: LIT or MANUAL (a bar, AchievementBars); none before Q118d-2, read as LIT. A MANUAL one names the
        // achievement barred and the request approved.
        eb.field("kind", f -> f.physicalColumn("kind").immutable(true)
            .asCode(REVOCATION_KIND_DICTIONARY, REVOCATION_KINDS.toArray(String[]::new)));
        eb.field("achievementId", f -> f.physicalColumn("achievement_id").immutable(true).asText(ID_LENGTH));
        eb.field("requestId", f -> f.physicalColumn("request_id").immutable(true).asText(ID_LENGTH));
        eb.temporal(t -> t.allowScheduled(false).writeOnce());
        eb.listView("default", lv -> lv
            .columns("awardId", "subjectKind", "subjectId", "kind", "revokedAt")
            .filters("awardId", "subjectKind", "subjectId", "litId", "kind", "achievementId")
            .sorts("revokedAt")
            .defaultSort("revokedAt", false));
    });

    /** Q118d: what an owner's rules last counted of a person's answers, by scope (an ordinary table). */
    public static final EntityDefinition TALLY_ENTITY = EntityDefinition.define(TALLY, eb -> {
        eb.physicalTable("qb_achievement_tally");
        eb.primaryKey("tallyId");
        eb.field("tallyId", f -> f.physicalColumn("tally_id").immutable(true).required(true).generated(true)
            .asSemanticIdentity("urn:jabiz:entity:quizbuks:achievement-tally"));
        // The person (a Taker: the rules count answers).
        eb.field("subjectId", f -> f.physicalColumn("user_id").immutable(true).required(true).asText(OWNER_LENGTH));
        eb.field("ownerId", f -> f.physicalColumn("owner_id").immutable(true).required(true).asText(OWNER_LENGTH));
        // '' for all the owner's publications; otherwise the rule's scope (RecordRule#scopeKey).
        eb.field("scopeKey", f -> f.physicalColumn("scope_key").immutable(true).required(true)
            .asText(SCOPE_LENGTH));
        eb.field("finished", f -> f.physicalColumn("finished").required(true).processOnly().asNumeric(9, 0));
        eb.field("passed", f -> f.physicalColumn("passed").required(true).processOnly().asNumeric(9, 0));
        eb.field("perfect", f -> f.physicalColumn("perfect").required(true).processOnly().asNumeric(9, 0));
        eb.field("percentSum", f -> f.physicalColumn("percent_sum").required(true).processOnly().asNumeric(14, 4));
        eb.field("kudos", f -> f.physicalColumn("kudos").required(true).processOnly().asNumeric(14, 0));
        eb.field("countedAt", f -> f.physicalColumn("counted_at").required(true).processOnly()
            .asTemporal(TemporalRole.EVENT_TIME));
        eb.field("version", f -> f.physicalColumn("version").asVersion());
        eb.unique("uk_qb_achievement_tally", "subjectId", "ownerId", "scopeKey");
        eb.listView("default", lv -> lv
            .columns("subjectId", "ownerId", "scopeKey", "finished", "passed", "perfect", "countedAt")
            .filters("subjectId", "ownerId", "scopeKey")
            .sorts("countedAt")
            .defaultSort("countedAt", false));
    });

    /** Q118d-2: a request to revoke one award (an ordinary table), as the lit records' (QbTreeLitRevokeRequest). */
    public static final EntityDefinition REVOKE_REQUEST_ENTITY = EntityDefinition.define(REVOKE_REQUEST, eb -> {
        eb.physicalTable("qb_achievement_revoke_request");
        eb.primaryKey("requestId");
        eb.field("requestId", f -> f.physicalColumn("request_id").immutable(true).required(true).generated(true)
            .asSemanticIdentity("urn:jabiz:entity:quizbuks:achievement-revoke-request"));
        eb.field("awardId", f -> f.physicalColumn("award_id").immutable(true).required(true).processOnly()
            .asText(ID_LENGTH));
        eb.field("achievementId", f -> f.physicalColumn("achievement_id").immutable(true).required(true)
            .processOnly().asText(ID_LENGTH));
        eb.field("ownerId", f -> f.physicalColumn("owner_id").immutable(true).required(true).processOnly()
            .asText(OWNER_LENGTH));
        eb.field("subjectKind", f -> f.physicalColumn("subject_kind").immutable(true).required(true).processOnly()
            .asCode(com.jabiz.quizbuks.tree.QbTrees.LIT_SUBJECT_DICTIONARY,
                com.jabiz.quizbuks.tree.QbTrees.LIT_SUBJECTS.toArray(String[]::new)));
        eb.field("subjectId", f -> f.physicalColumn("subject_id").immutable(true).required(true).processOnly()
            .asText(OWNER_LENGTH));
        // The operator whose members review it (the owner's); none: the platform's (the official Sponsor's).
        eb.field("operatorId", f -> f.physicalColumn("operator_id").immutable(true).processOnly()
            .asText(ID_LENGTH));
        eb.field("reason", f -> f.physicalColumn("reason").immutable(true).required(true).processOnly()
            .asText(REASON_LENGTH, true));
        eb.field("status", f -> f.physicalColumn("status").required(true).processOnly()
            .asCode(REVOKE_STATUS_DICTIONARY, REVOKE_REVIEW, REVOKE_DONE, REVOKE_REJECTED));
        eb.field("requestedBy", f -> f.physicalColumn("requested_by").immutable(true).required(true).processOnly()
            .asText(OWNER_LENGTH));
        eb.field("requestedAt", f -> f.physicalColumn("requested_at").immutable(true).required(true).processOnly()
            .asTemporal(TemporalRole.EVENT_TIME));
        eb.field("approvalRequestId", f -> f.physicalColumn("approval_request_id").processOnly().asText(ID_LENGTH));
        eb.field("decidedAt", f -> f.physicalColumn("decided_at").processOnly().asTemporal(TemporalRole.EVENT_TIME));
        eb.field("rejectReason", f -> f.physicalColumn("reject_reason").processOnly().asText(REASON_LENGTH, true));
        eb.field("version", f -> f.physicalColumn("version").asVersion());
        eb.stateTransitions("status", st -> st
            .initial(REVOKE_REVIEW)
            .from(REVOKE_REVIEW).to(REVOKE_DONE, REVOKE_REJECTED));
        eb.listView("default", lv -> lv
            .columns("subjectId", "achievementId", "status", "requestedBy", "requestedAt")
            .filters("subjectId", "achievementId", "awardId", "ownerId", "status", "operatorId", "requestedAt")
            .sorts("requestedAt")
            .defaultSort("requestedAt", false));
    });

    /** Q118d-2: a reaward (an ordinary table): RUNNING until no one is left to judge, then DONE. */
    public static final EntityDefinition REAWARD_ENTITY = EntityDefinition.define(REAWARD, eb -> {
        eb.physicalTable("qb_achievement_reaward");
        eb.primaryKey("reawardId");
        eb.field("reawardId", f -> f.physicalColumn("reaward_id").immutable(true).required(true).generated(true)
            .asSemanticIdentity("urn:jabiz:entity:quizbuks:achievement-reaward"));
        eb.field("achievementId", f -> f.physicalColumn("achievement_id").immutable(true).required(true)
            .processOnly().asText(ID_LENGTH));
        eb.field("ownerId", f -> f.physicalColumn("owner_id").immutable(true).required(true).processOnly()
            .asText(OWNER_LENGTH));
        // The rule's revision when asked (the judging reads the rule in force: a newer one if it changed since).
        eb.field("ruleRevision", f -> f.physicalColumn("rule_revision").immutable(true).required(true)
            .processOnly().asNumeric(9, 0));
        eb.field("status", f -> f.physicalColumn("status").required(true).processOnly()
            .asCode(REAWARD_STATUS_DICTIONARY, RUNNING, DONE));
        eb.field("requestedBy", f -> f.physicalColumn("requested_by").immutable(true).required(true).processOnly()
            .asText(OWNER_LENGTH));
        eb.field("requestedAt", f -> f.physicalColumn("requested_at").immutable(true).required(true).processOnly()
            .asTemporal(TemporalRole.EVENT_TIME));
        eb.field("finishedAt", f -> f.physicalColumn("finished_at").processOnly()
            .asTemporal(TemporalRole.EVENT_TIME));
        // When DONE: the people judged, and those who got it then.
        eb.field("judged", f -> f.physicalColumn("judged").processOnly().asNumeric(9, 0));
        eb.field("awarded", f -> f.physicalColumn("awarded").processOnly().asNumeric(9, 0));
        eb.field("version", f -> f.physicalColumn("version").asVersion());
        eb.stateTransitions("status", st -> st.initial(RUNNING).from(RUNNING).to(DONE));
        eb.listView("default", lv -> lv
            .columns("achievementId", "ownerId", "status", "requestedAt", "finishedAt", "judged", "awarded")
            .filters("achievementId", "ownerId", "status", "requestedAt")
            .sorts("requestedAt")
            .defaultSort("requestedAt", false));
    });

    /** Q118d-2: a person judged by a reaward (written once; one a person and reaward). */
    public static final EntityDefinition REAWARD_ITEM_ENTITY = EntityDefinition.define(REAWARD_ITEM, eb -> {
        eb.physicalTable("qb_achievement_reaward_item");
        eb.primaryKey("itemId");
        eb.field("itemId", f -> f.physicalColumn("item_id").immutable(true).required(true).generated(true)
            .asSemanticIdentity("urn:jabiz:entity:quizbuks:achievement-reaward-item"));
        eb.field("reawardId", f -> f.physicalColumn("reaward_id").immutable(true).required(true).processOnly()
            .asText(ID_LENGTH));
        eb.field("subjectId", f -> f.physicalColumn("subject_id").immutable(true).required(true).processOnly()
            .asText(OWNER_LENGTH));
        // Whether this judging gave them the achievement.
        eb.field("awarded", f -> f.physicalColumn("awarded").immutable(true).required(true).processOnly()
            .asBool());
        eb.field("judgedAt", f -> f.physicalColumn("judged_at").immutable(true).required(true).processOnly()
            .asTemporal(TemporalRole.EVENT_TIME));
        eb.field("version", f -> f.physicalColumn("version").asVersion());
        eb.unique("uk_qb_achievement_reaward_item", "reawardId", "subjectId");
        eb.listView("default", lv -> lv
            .columns("reawardId", "subjectId", "awarded", "judgedAt")
            .filters("reawardId", "subjectId", "awarded")
            .sorts("judgedAt")
            .defaultSort("judgedAt", false));
    });

    private QbAchievements() {
    }
}
