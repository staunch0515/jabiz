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
        eb.temporal(t -> t.allowScheduled(false).writeOnce());
        eb.listView("default", lv -> lv
            .columns("awardId", "subjectKind", "subjectId", "revokedAt")
            .filters("awardId", "subjectKind", "subjectId", "litId")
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

    private QbAchievements() {
    }
}
