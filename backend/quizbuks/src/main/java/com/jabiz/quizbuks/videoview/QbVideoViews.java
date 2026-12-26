package com.jabiz.quizbuks.videoview;

import com.jabiz.entity.EntityDefinition;
import com.jabiz.entity.TemporalRole;

/**
 * The video publications a taker watched (Q127, docs/quizbuks/plans/impl/Q127.md §3.3): {@value #VIEW}, one row per
 * publication and taker (unique), made when their watching first counted: when, where, how long and timed how. It is
 * what the distribution fee of a video publication is charged by (once a taker), what takes the publication off that
 * taker's lists and what their record shows as watched. An ordinary table written by {@code QB_VIDEO_VIEW_REPORT} only
 * ({@code processOnlyWrites}), never under a publication's, start or wallet lock. It holds ids only: it stays when a
 * taker's account is deleted, as the attempts and the exposures do (platform decision D62 item 4).
 */
public final class QbVideoViews {

    public static final String VIEW = "QbVideoView";
    public static final String DEFAULT_DATASET = "urn:jabiz:dataset:default:" + VIEW;
    /** The caller's own rows: the feed leaves out what they watched, their record lists it. */
    public static final String MY_DATASET = "urn:jabiz:dataset:me:" + VIEW;

    public static final int ID_LENGTH = 128;

    /** A taker's lock: their reports are handled one after another (the daily cap is counted under it). */
    public static String lockName(Object userId) {
        return "qb.video-view:" + userId;
    }

    public static final EntityDefinition ENTITY = EntityDefinition.define(VIEW, eb -> {
        eb.physicalTable("qb_video_view");
        eb.primaryKey("viewId");
        eb.field("viewId", f -> f.physicalColumn("view_id").immutable(true).required(true).generated(true)
            .asSemanticIdentity("urn:jabiz:entity:quizbuks:video-view"));
        // Text, as an exposure's: no reference check per insert (the card was read in the same process).
        eb.field("publicationId", f -> f.physicalColumn("publication_id").immutable(true).required(true)
            .processOnly().asText(36));
        eb.field("userId", f -> f.physicalColumn("user_id").immutable(true).required(true).processOnly()
            .asText(ID_LENGTH));
        // The card's publisher, copied: the sponsors' figures and the operators' scope go by it without a join.
        eb.field("publisherId", f -> f.physicalColumn("publisher_id").immutable(true).required(true).processOnly()
            .asText(ID_LENGTH));
        eb.field("viewedAt", f -> f.physicalColumn("viewed_at").immutable(true).required(true).processOnly()
            .asTemporal(TemporalRole.EVENT_TIME));
        eb.field("surface", f -> f.physicalColumn("surface").immutable(true).required(true).processOnly()
            .asText(10));
        eb.field("countedSec", f -> f.physicalColumn("counted_sec").immutable(true).required(true).processOnly()
            .asNumeric(6, 0));
        eb.field("timer", f -> f.physicalColumn("timer").immutable(true).processOnly().asText(10));
        eb.field("createdAt", f -> f.physicalColumn("created_at").immutable(true).required(true).processOnly()
            .asTemporal(TemporalRole.EVENT_TIME));
        eb.field("version", f -> f.physicalColumn("version").asVersion());
        eb.listView("default", lv -> lv
            .columns("publicationId", "userId", "viewedAt", "surface", "countedSec")
            .filters("publicationId", "userId", "publisherId", "viewedAt", "surface")
            .sorts("viewedAt")
            .defaultSort("viewedAt", false));
    });

    private QbVideoViews() {}
}
