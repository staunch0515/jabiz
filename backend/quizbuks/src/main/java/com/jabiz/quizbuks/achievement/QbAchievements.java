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
        eb.field("version", f -> f.physicalColumn("version").asVersion());
        eb.display("name");
        eb.listView("default", lv -> lv
            .columns("achievementId", "ownerId", "name", "status", "createdAt", "changedAt")
            .filters("ownerId", "status")
            .sorts("createdAt", "changedAt")
            .defaultSort("createdAt", true));
    });

    private QbAchievements() {
    }
}
