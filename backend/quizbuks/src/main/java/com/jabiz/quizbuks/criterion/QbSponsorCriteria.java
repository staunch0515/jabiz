package com.jabiz.quizbuks.criterion;

import com.jabiz.entity.EntityDefinition;
import com.jabiz.entity.TemporalRole;
import com.jabiz.entity.i18n.I18nText;
import java.util.List;

/**
 * A Sponsor's own questions, "custom items" (Q119d, docs/quizbuks/plans/Q119-sponsor-pages.md §3.1): takers answer them
 * once for that Sponsor, and the answers serve matching only (who sees and who answers a publication). Each item has a
 * key of its own ({@value #KEY_PREFIX} and 32 random hex digits): a taker's answers are ordinary {@code
 * QbProfileAttribute} rows under that key, and a publication's conditions ordinary {@code QbPublicationCriterion} rows,
 * so that {@code AudienceMatch} and the three templates that match read them as any criterion.
 *
 * <ul>
 *   <li>{@value #ITEM}: the item (the question, how it is answered, its options as JSON, the breaks its numbers are
 *       counted by), written by the {@code QB_SPONSOR_CRITERION_*} processes only;</li>
 *   <li>{@value #STAT}: what the Sponsor is shown of its answers, counted once a day (job {@code qb.criterion-stats});
 *       a number under {@link CriterionRules#MIN_SHOWN} is kept as none.</li>
 * </ul>
 */
public final class QbSponsorCriteria {

    public static final String ITEM = "QbSponsorCriterion";
    public static final String STAT = "QbSponsorCriterionStat";
    public static final String ITEM_DATASET = "urn:jabiz:dataset:default:" + ITEM;
    public static final String STAT_DATASET = "urn:jabiz:dataset:default:" + STAT;
    /** The caller's own items and figures (a Sponsor's), read only, for the templates. */
    public static final String SPONSOR_ITEM_DATASET = "urn:jabiz:dataset:sponsor:" + ITEM;
    public static final String SPONSOR_STAT_DATASET = "urn:jabiz:dataset:sponsor:" + STAT;

    /** What a custom item's key starts with; the built-in criteria's keys never do. */
    public static final String KEY_PREFIX = "c-";
    /** The billing rule every custom item is charged as: one rule however many a publication uses. */
    public static final String RULE_KEY = "custom";

    public static final String SINGLE = "SINGLE";
    public static final String MULTI = "MULTI";
    public static final String NUMBER = "NUMBER";
    public static final List<String> KINDS = List.of(SINGLE, MULTI, NUMBER);
    public static final String KIND_DICTIONARY = "urn:jabiz:dict:quizbuks:criterion-kind";

    public static final String ACTIVE = "ACTIVE";
    public static final String DISABLED = "DISABLED";
    public static final List<String> STATUSES = List.of(ACTIVE, DISABLED);
    public static final String STATUS_DICTIONARY = "urn:jabiz:dict:quizbuks:criterion-status";

    public static final int ID_LENGTH = 36;
    public static final int KEY_LENGTH = 40;
    public static final int OWNER_LENGTH = 128;
    public static final int QUESTION_LENGTH = 200;
    /** A short name the Sponsor knows the item by (Q119q, board S19c: 「每周喝几次茶」), by language. */
    public static final int NAME_LENGTH = 30;
    public static final int UNIT_LENGTH = 20;
    public static final int OPTION_LENGTH = 60;
    /** The JSON of the options: at most {@link CriterionRules#MAX_OPTIONS} with three languages each. */
    public static final int OPTIONS_LENGTH = 20_000;
    public static final int BREAKS_LENGTH = 200;
    public static final int BUCKET_LENGTH = 16;

    /** An owner's items: their changes one after another (the count is limited, the keys unique). */
    public static String lockName(Object ownerId) {
        return "qb.criteria:" + ownerId;
    }

    /** Whether a criterion key is a custom item's. */
    public static boolean custom(String key) {
        return key != null && key.startsWith(KEY_PREFIX);
    }

    public static final EntityDefinition ITEM_ENTITY = EntityDefinition.define(ITEM, eb -> {
        eb.physicalTable("qb_sponsor_criterion");
        eb.primaryKey("itemId");
        eb.field("itemId", f -> f.physicalColumn("item_id").immutable(true).required(true).generated(true)
            .asSemanticIdentity("urn:jabiz:entity:quizbuks:sponsor-criterion"));
        eb.field("ownerId", f -> f.physicalColumn("owner_id").immutable(true).required(true).asText(OWNER_LENGTH));
        eb.field("criterionKey", f -> f.physicalColumn("criterion_key").immutable(true).required(true)
            .asText(KEY_LENGTH));
        // Q119q: one option ↔ several may change (CriterionRules.kindChange); a number never becomes options or back.
        eb.field("answerKind", f -> f.physicalColumn("answer_kind").required(true).processOnly()
            .asCode(KIND_DICTIONARY, KINDS.toArray(String[]::new)));
        eb.field("name", f -> f.physicalColumn("name").required(true).apply(I18nText.of(NAME_LENGTH)));
        eb.field("question", f -> f.physicalColumn("question").required(true).apply(I18nText.of(QUESTION_LENGTH)));
        eb.field("unit", f -> f.physicalColumn("unit").apply(I18nText.of(UNIT_LENGTH)));
        eb.field("options", f -> f.physicalColumn("options").required(true).processOnly().asText(OPTIONS_LENGTH));
        eb.field("minValue", f -> f.physicalColumn("min_value").immutable(true).asNumeric(6, 0));
        eb.field("maxValue", f -> f.physicalColumn("max_value").immutable(true).asNumeric(6, 0));
        eb.field("breaks", f -> f.physicalColumn("breaks").processOnly().asText(BREAKS_LENGTH));
        eb.field("status", f -> f.physicalColumn("status").required(true).processOnly()
            .asCode(STATUS_DICTIONARY, STATUSES.toArray(String[]::new)));
        eb.field("sortOrder", f -> f.physicalColumn("sort_order").required(true).processOnly().asNumeric(4, 0));
        eb.field("createdAt", f -> f.physicalColumn("created_at").immutable(true).required(true)
            .asTemporal(TemporalRole.EVENT_TIME));
        eb.field("changedAt", f -> f.physicalColumn("changed_at").required(true).asTemporal(TemporalRole.EVENT_TIME));
        eb.field("revision", f -> f.physicalColumn("revision").required(true).processOnly().asNumeric(9, 0));
        eb.field("version", f -> f.physicalColumn("version").asVersion());
        eb.unique("uk_qb_sponsor_criterion_key", "criterionKey");
        eb.display("question");
        eb.listView("default", lv -> lv
            .columns("itemId", "ownerId", "criterionKey", "answerKind", "question", "status", "sortOrder", "changedAt")
            .filters("ownerId", "criterionKey", "status")
            .sorts("sortOrder", "createdAt", "changedAt")
            .defaultSort("sortOrder", true));
    });

    public static final EntityDefinition STAT_ENTITY = EntityDefinition.define(STAT, eb -> {
        eb.physicalTable("qb_sponsor_criterion_stat");
        eb.primaryKey("statId");
        eb.field("statId", f -> f.physicalColumn("stat_id").immutable(true).required(true).generated(true)
            .asSemanticIdentity("urn:jabiz:entity:quizbuks:sponsor-criterion-stat"));
        eb.field("ownerId", f -> f.physicalColumn("owner_id").immutable(true).required(true).asText(OWNER_LENGTH));
        eb.field("itemId", f -> f.physicalColumn("item_id").immutable(true).required(true).asText(ID_LENGTH));
        // An option's code, a range of the breaks (b0, b1…), or * for everybody who answered.
        eb.field("bucket", f -> f.physicalColumn("bucket").immutable(true).required(true).asText(BUCKET_LENGTH));
        eb.field("takers", f -> f.physicalColumn("takers").asNumeric(9, 0));
        eb.field("countedAt", f -> f.physicalColumn("counted_at").required(true).asTemporal(TemporalRole.EVENT_TIME));
        eb.field("version", f -> f.physicalColumn("version").asVersion());
        eb.unique("uk_qb_sponsor_criterion_stat", "itemId", "bucket");
        eb.listView("default", lv -> lv
            .columns("ownerId", "itemId", "bucket", "takers", "countedAt")
            .filters("ownerId", "itemId")
            .sorts("bucket")
            .defaultSort("bucket", true));
    });

    private QbSponsorCriteria() {
    }
}
