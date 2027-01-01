package com.jabiz.quizbuks.publishing;

import com.jabiz.approval.ApprovalSubject;
import com.jabiz.entity.EntityDefinition;
import com.jabiz.entity.Rules;
import com.jabiz.entity.TemporalRole;
import com.jabiz.entity.Violation;
import com.jabiz.file.FileKind;
import com.jabiz.quizbuks.content.ContentLanguages;
import com.jabiz.quizbuks.content.ContentLimits;
import com.jabiz.quizbuks.content.QbContent;
import com.jabiz.quizbuks.country.Regions;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;

import static com.jabiz.quizbuks.publishing.PublicationStatus.DRAFT;
import static com.jabiz.quizbuks.publishing.PublicationStatus.ENDED;
import static com.jabiz.quizbuks.publishing.PublicationStatus.FUNDS_SHORT;
import static com.jabiz.quizbuks.publishing.PublicationStatus.LIVE;
import static com.jabiz.quizbuks.publishing.PublicationStatus.PAUSED;
import static com.jabiz.quizbuks.publishing.PublicationStatus.PENDING_REVIEW;
import static com.jabiz.quizbuks.publishing.PublicationStatus.SCHEDULED;

/**
 * The four entities of publishing (docs/quizbuks/02-design.md section 3.3, docs/quizbuks/plans/Q4-publishing.md):
 * the publication and its reward tiers, temporal and without scheduled versions, and the counters of a publication
 * that is on (two ordinary tables, Q10a4: the starts' side under the start lock, the completions' side under the
 * publication's lock; every attempt updates each once) and the schedule of a
 * submitted publication (an ordinary table the tick and the removal of a quiz read). Each publication and tier
 * carries its publisher ({@link PublisherKind}: kind and id, S0), so a sponsor's dataset is limited without a join. Only
 * the processes of
 * {@link PublicationProcesses} and {@link PublicationLifecycle} write them.
 */
public final class QbPublications {

    public static final String PUBLICATION = "QbPublication";
    public static final String TIER = "QbRewardTier";
    /** The completions' side of a publication's counters (written under {@code qb.pub:<publication>}). */
    public static final String COUNTER = "QbPublicationCounter";
    /** The starts' side of a publication's counters (written under {@code qb.pub-start:<publication>}, Q10a4). */
    public static final String START_COUNTER = "QbPublicationStartCounter";
    public static final String SCHEDULE = "QbPublicationSchedule";
    public static final String CARD = "QbPublicationCard";
    /** Q51: a version a publication ran on before it switched to another, whose files its attempts still need. */
    public static final String PAST_VERSION = "QbPublicationPastVersion";
    /** The live publications' cards that a share link shows to anybody (Q15): a whitelist of their fields. */
    public static final String PUBLIC_CARDS = "urn:jabiz:dataset:public:" + CARD;
    public static final String OWNER = "QbPublicationOwner";
    /** Q22: the reward methods a sponsor may publish with, set by an administrator. */
    public static final String SPONSOR_METHODS = "QbSponsorRewardMethods";
    /** The cards of the caller's own publications: the takers' templates leave them out of what can be started. */
    public static final String MY_OWNER_DATASET = "urn:jabiz:dataset:me:" + OWNER;

    public static final String STATUS_DICTIONARY = "urn:jabiz:dict:quizbuks:publication-status";
    public static final String END_REASON_DICTIONARY = "urn:jabiz:dict:quizbuks:publication-end-reason";

    /** The default (administrators' read-only) dataset of an entity. */
    public static String defaultDataset(String entity) {
        return QbContent.defaultDataset(entity);
    }

    /** The sponsor's dataset of an entity: their own rows only. */
    public static String sponsorDataset(String entity) {
        return QbContent.sponsorDataset(entity);
    }

    private static BigDecimal decimal(long value) {
        return BigDecimal.valueOf(value);
    }

    public static final EntityDefinition PUBLICATION_ENTITY = EntityDefinition.define(PUBLICATION, eb -> {
        eb.physicalTable("qb_publication_version");
        eb.primaryKey("publicationId");
        eb.field("publicationId", f -> f.physicalColumn("publication_id").immutable(true).required(true)
            .generated(true).asSemanticIdentity("urn:jabiz:entity:quizbuks:publication"));
        PublisherKind.declareSealed(eb, false);
        // The quiz of the version, kept with it: removing a quiz looks up the publications that use it.
        eb.field("quizId", f -> f.physicalColumn("quiz_id").asReference(QbContent.QUIZ));
        eb.field("versionId", f -> f.physicalColumn("version_id").asReference(QbContent.VERSION));
        eb.field("versionLabel", f -> f.physicalColumn("version_label").processOnly().asText(20));
        eb.field("name", f -> f.physicalColumn("name").required(true).asText(PublishingLimits.NAME_LENGTH)
            .apply(Rules.notBlank(PublishingCodes.NAME_BLANK)));
        // Q64: the publication's own cover (a file of the content images); the card shows it, else the version's.
        eb.field("cover", f -> f.physicalColumn("cover").kind(FileKind.of(QbContent.IMAGE_POLICY)));
        // Q98b: its own cover in each language it offers besides its base (PublicationCovers).
        eb.field("coverJa", f -> f.physicalColumn("cover_ja").kind(FileKind.of(QbContent.IMAGE_POLICY)));
        eb.field("coverZh", f -> f.physicalColumn("cover_zh").kind(FileKind.of(QbContent.IMAGE_POLICY)));
        eb.field("coverEn", f -> f.physicalColumn("cover_en").kind(FileKind.of(QbContent.IMAGE_POLICY)));
        eb.field("regions", f -> f.physicalColumn("regions").asText(Regions.MAX_LENGTH)
            .apply(Rules.pattern(PublishingCodes.REGIONS_FORMAT, Regions.TARGETS.pattern())));
        // IP-REGION: whether the request's address must be in the regions too, not only the profile's country, to start
        // and to open a digital prize (none: no; docs/quizbuks/plans/impl/IP-REGION.md).
        eb.field("regionsByAddress", f -> f.physicalColumn("regions_by_address").asBool());
        // Q25: everybody in the regions, or the invitation list only (then the regions are not asked).
        eb.field("audience", f -> f.physicalColumn("audience").required(true)
            .asCode(Audience.DICTIONARY, Audience.ALL.toArray(String[]::new)));
        // S11q: the feed and every list, or only its QR code and link (none: a row from before, the feed).
        eb.field("placement", f -> f.physicalColumn("placement")
            .asCode(Placement.DICTIONARY, Placement.ALL.toArray(String[]::new)));
        eb.field("startAt", f -> f.physicalColumn("start_at").asTemporal(TemporalRole.EVENT_TIME));
        eb.field("endAt", f -> f.physicalColumn("end_at").asTemporal(TemporalRole.EVENT_TIME));
        eb.field("timeLimitSec", f -> f.physicalColumn("time_limit_sec").asNumeric(5, 0)
            .apply(Rules.range(PublishingCodes.TIME_LIMIT_RANGE, decimal(PublishingLimits.MIN_TIME_LIMIT_SEC),
                decimal(PublishingLimits.MAX_TIME_LIMIT_SEC))));
        eb.field("passScore", f -> f.physicalColumn("pass_score").asNumeric(6, 0)
            .apply(Rules.range(PublishingCodes.SCORE_RANGE, BigDecimal.ZERO, decimal(PublishingLimits.MAX_SCORE))));
        // Q81 (D-Q81-1): how many of the version's questions each taker is given, drawn at the start; none is all of
        // them. Frozen with the policy; the full score is then this many times the common points (D-Q81-2).
        eb.field("pickCount", f -> f.physicalColumn("pick_count").asNumeric(4, 0)
            .apply(Rules.range(PublishingCodes.PICK_RANGE, BigDecimal.ONE, decimal(com.jabiz.quizbuks.play.PlayLimits.MAX_PER_ATTEMPT_TECH))));
        // F-S7: the draw by difficulty, how many of each ({@link com.jabiz.quizbuks.content.QuestionDifficulty}
        // JSON); pickCount is then their sum. None: the pick (if any) is from the whole version.
        eb.field("pickByDifficulty", f -> f.physicalColumn("pick_by_difficulty")
            .asText(com.jabiz.quizbuks.content.QuestionDifficulty.QUOTAS_LENGTH));
        // QB5: the draw by group, how many of each group (QuestionGroups JSON, keyed by the group's id); pickCount is
        // then their sum. Never with pickByDifficulty (QB0 rule 6).
        eb.field("pickByGroup", f -> f.physicalColumn("pick_by_group")
            .asText(com.jabiz.quizbuks.content.QuestionGroups.QUOTAS_LENGTH));
        // F-S2b1: the knowledge graph's node the publication is bound to (both or neither); a pass of it lights the
        // node, and the node's conditions before answering say who may start. Frozen with the policy.
        eb.field("treeId", f -> f.physicalColumn("tree_id").asText(com.jabiz.quizbuks.tree.QbTrees.ID_LENGTH));
        eb.field("treeNodeId", f -> f.physicalColumn("tree_node_id")
            .asText(com.jabiz.quizbuks.tree.QbTrees.ID_LENGTH));
        // F-S4a: bound to a node of a map Sponsors light (an operator's copy): a challenge Sponsors answer in the Sponsor
        // app, which no Taker sees. Set by the save from the node's map (null before F-S4: false).
        eb.field("forSponsors", f -> f.physicalColumn("for_sponsors").processOnly().asBool());
        eb.field("budgetCap", f -> f.physicalColumn("budget_cap").asMonetary("JPY", 0)
            .apply(Rules.range(PublishingCodes.BUDGET_RANGE, BigDecimal.ONE, PublishingLimits.MAX_MONEY)));
        eb.field("maxWinners", f -> f.physicalColumn("max_winners").asNumeric(9, 0)
            .apply(Rules.range(PublishingCodes.MAX_WINNERS_RANGE, BigDecimal.ONE,
                decimal(PublishingLimits.MAX_WINNERS))));
        // Q88b (D-Q88-9): the entry fee in Kudos a taker pays at the start (0: none); frozen with the policy.
        eb.field("entryFee", f -> f.physicalColumn("entry_fee").required(true).asMonetary("JPY", 0)
            .apply(Rules.range(PublishingCodes.ENTRY_FEE_RANGE, BigDecimal.ZERO, PublishingLimits.MAX_ENTRY_FEE)));
        // Q22: how the reward reaches the taker (RewardMethod), and for a prize collected at the sponsor's place what
        // it is and where; both frozen with the policy.
        eb.field("rewardMethod", f -> f.physicalColumn("reward_method").required(true)
            .asCode(RewardMethod.DICTIONARY, RewardMethod.CODES.toArray(String[]::new)));
        eb.field("redeemDescription", f -> f.physicalColumn("redeem_description")
            .asText(PublishingLimits.REDEEM_DESCRIPTION_LENGTH, true));
        // Q123e: the prize's name (a prize at the sponsor's place or a digital one), what the taker pages show.
        eb.field("prizeName", f -> f.physicalColumn("prize_name").asText(PrizeNames.LENGTH));
        // P25: the series the publication is an issue of (the publisher's publications of the same name) and its issue
        // number, both or neither; set on the draft, frozen on the card. "一叶一山 · 第 3 期" on the boards.
        eb.field("series", f -> f.physicalColumn("series").asText(PublishingLimits.SERIES_LENGTH));
        eb.field("issueNo", f -> f.physicalColumn("issue_no").asNumeric(3, 0)
            .apply(Rules.range(PublishingCodes.ISSUE_RANGE, BigDecimal.ONE, decimal(PublishingLimits.MAX_ISSUE))));
        // Q89b-1: the confirmed purchase of another sponsor's goods or services the prize is (none: the sponsor's own
        // prize); the benefit and purchase as the draft saw them (BenefitPublishing's JSON, what the review approves);
        // and who hands the prize over, the purchase's provider.
        eb.field("benefitPurchaseId", f -> f.physicalColumn("benefit_purchase_id").asText(36));
        eb.field("benefitSnapshot", f -> f.physicalColumn("benefit_snapshot").processOnly().asText(4000, true));
        eb.field("fulfillerId", f -> f.physicalColumn("fulfiller_id").processOnly().asText(128));
        // Q33: a digital prize's delivery, what it is (as the winner reads it), the days the sponsor has to send one
        // by hand, and the shared code or link sealed (sensitive: never read back, opened for a winner only).
        eb.field("digitalDelivery", f -> f.physicalColumn("digital_delivery")
            .asCode(DigitalDelivery.DICTIONARY, DigitalDelivery.ALL.toArray(String[]::new)));
        eb.field("digitalDescription", f -> f.physicalColumn("digital_description")
            .asText(PublishingLimits.REDEEM_DESCRIPTION_LENGTH, true));
        eb.field("digitalSendDays", f -> f.physicalColumn("digital_send_days").asNumeric(3, 0)
            .apply(Rules.range(PublishingCodes.DIGITAL_SEND_DAYS_RANGE, BigDecimal.ONE,
                decimal(PublishingLimits.MAX_DIGITAL_SEND_DAYS))));
        eb.field("sealedDigitalContent", f -> f.physicalColumn("sealed_digital_content").sensitive()
            .asText(PublishingLimits.SEALED_LENGTH));
        // Q70 (D-Q70-10): "referrals welcome", ReferralPolicy's JSON; none when not welcome. Frozen with the policy.
        eb.field("referral", f -> f.physicalColumn("referral").asText(PublishingLimits.REFERRAL_LENGTH));
        // Q73b: the languages offered (the first the main one; none is the version's base only) and the texts in each
        // other one, translated from the base's (PublicationLanguages). Frozen with the policy.
        eb.field("languages", f -> f.physicalColumn("languages").asText(ContentLanguages.LIST_LENGTH));
        eb.field("translations", f -> f.physicalColumn("translations").asText(PublicationLanguages.JSON_LENGTH));
        // F-S9: what the publication adds to and removes from its version's topics (TopicRules.Changes' JSON; none:
        // the version's as they are). Only QB_PUBLICATION_TOPICS_SET writes it; frozen with the policy.
        eb.field("topicChanges", f -> f.physicalColumn("topic_changes").processOnly()
            .asText(com.jabiz.quizbuks.topic.TopicRules.CHANGES_LENGTH));
        // F-S12: the video of another sponsor's it picked from the catalog (QbSharedVideo); none: its own videos only.
        // Only QB_PUBLICATION_SHARED_VIDEO_SET writes it; frozen with the policy (a withdrawal does not touch it).
        eb.field("sharedVideoId", f -> f.physicalColumn("shared_video_id").processOnly()
            .asText(com.jabiz.quizbuks.sharedvideo.QbSharedVideos.ID_LENGTH));
        // F-S13: the exposures bought for another's shared video (F-M8 buys them); none: unlimited, never ended for it.
        // Only the sub-process QB_EXPOSURE_PURCHASED_SET writes it (decision A of 2026-11-09).
        eb.field("exposurePurchased", f -> f.physicalColumn("exposure_purchased").processOnly().asNumeric(9, 0));
        // F-M11: the operator the publication's fees belong to, frozen at its submission (cleared when it goes back
        // to its draft); F-M5: what its submission set aside for its fees (none: nothing).
        eb.field("billingOperatorId", f -> f.physicalColumn("billing_operator_id").processOnly().asText(36));
        // As set aside at the submission (an exposure top-up, F-M8, raises the prepayment, not this).
        eb.field("prepaymentTotal", f -> f.physicalColumn("prepayment_total").processOnly().asMonetary("JPY", 0));
        // F-M6: the distribution fee's price per start, frozen at the submission (none: no distribution fee), and
        // whether it is the operator's floor.
        eb.field("distributionUnit", f -> f.physicalColumn("distribution_unit").processOnly().asNumeric(19, 4));
        eb.field("distributionAtFloor", f -> f.physicalColumn("distribution_at_floor").processOnly().asBool());
        // F-M8: the exposures the sponsor asks to buy on the draft (saved with it; read at the submission), and the price
        // per exposure frozen at the submission (none: nothing was bought; cleared with the draft).
        eb.field("exposureRequested", f -> f.physicalColumn("exposure_requested").asNumeric(9, 0));
        eb.field("exposureUnit", f -> f.physicalColumn("exposure_unit").processOnly().asNumeric(19, 4));
        // Q127 (docs/quizbuks/plans/impl/Q127.md): what the publication is. None: a quiz or a survey, as every one
        // before; VIDEO: one video and its title, no questions and no reward (VideoPublications). Written once.
        eb.field("form", f -> f.physicalColumn("form").immutable(true).processOnly()
            .asCode(PublicationForm.DICTIONARY, PublicationForm.QUIZ, PublicationForm.VIDEO));
        // A video publication's video, copied from the sponsor's library when it was picked, and the asset it came
        // from (text: the asset may be deleted later); how long it is and whether it is vertical.
        eb.field("video", f -> f.physicalColumn("video").processOnly().asText(ContentLimits.URL_LENGTH));
        eb.field("videoDurationSec", f -> f.physicalColumn("video_duration_sec").processOnly().asNumeric(5, 0));
        eb.field("videoVertical", f -> f.physicalColumn("video_vertical").processOnly().asBool());
        eb.field("videoAssetId", f -> f.physicalColumn("video_asset_id").processOnly().asText(36));
        // One line under a video publication's title, in its base language (the others in translations).
        eb.field("lead", f -> f.physicalColumn("lead").processOnly().asText(PublishingLimits.LEAD_LENGTH));
        // How many takers a video publication plans to reach: it ends when as many watched it.
        eb.field("viewsPlanned", f -> f.physicalColumn("views_planned").processOnly().asNumeric(9, 0));
        // The quiz draft made from a video publication ("add questions to this video").
        eb.field("questionsQuizId", f -> f.physicalColumn("questions_quiz_id").processOnly().asText(36));
        eb.field("fullScore", f -> f.physicalColumn("full_score").processOnly().asNumeric(7, 0));
        eb.field("maxReward", f -> f.physicalColumn("max_reward").processOnly().asMonetary("JPY", 0));
        eb.field("maxSpend", f -> f.physicalColumn("max_spend").processOnly().asMonetary("JPY", 0));
        eb.field("tierCount", f -> f.physicalColumn("tier_count").required(true).processOnly().asNumeric(2, 0));
        eb.field("status", f -> f.physicalColumn("status").required(true).processOnly()
            .asCode(STATUS_DICTIONARY, PublicationStatus.ALL.toArray(String[]::new)));
        eb.field("rejectReason", f -> f.physicalColumn("reject_reason").processOnly()
            .asText(PublishingLimits.REJECT_REASON_LENGTH, true));
        eb.field("rejectCode", f -> f.physicalColumn("reject_code").processOnly().asText(64));
        eb.field("approvalRequestId", f -> f.physicalColumn("approval_request_id").processOnly().asText(64));
        eb.field("submittedAt", f -> f.physicalColumn("submitted_at").processOnly()
            .asTemporal(TemporalRole.EVENT_TIME));
        eb.field("approvedAt", f -> f.physicalColumn("approved_at").processOnly()
            .asTemporal(TemporalRole.EVENT_TIME));
        eb.field("pausedAt", f -> f.physicalColumn("paused_at").processOnly().asTemporal(TemporalRole.EVENT_TIME));
        // Q10b (M2): who paused it (PublicationStatus.BY_SPONSOR / BY_ADMIN), and the reason an administrator gave for
        // pausing, resuming or ending it (the sponsor reads it).
        eb.field("pausedBy", f -> f.physicalColumn("paused_by").processOnly().asText(16));
        eb.field("adminReason", f -> f.physicalColumn("admin_reason").processOnly()
            .asText(PublishingLimits.REJECT_REASON_LENGTH, true));
        eb.field("endedAt", f -> f.physicalColumn("ended_at").processOnly().asTemporal(TemporalRole.EVENT_TIME));
        eb.field("endReason", f -> f.physicalColumn("end_reason").processOnly()
            .asCode(END_REASON_DICTIONARY, PublicationStatus.END_REASONS.toArray(String[]::new)));
        eb.field("revision", f -> f.physicalColumn("revision").required(true).processOnly().asNumeric(9, 0));
        eb.field("editedAt", f -> f.physicalColumn("edited_at").required(true).processOnly()
            .asTemporal(TemporalRole.EVENT_TIME));
        // The source's key, not a reference: a draft that was copied can still be deleted.
        eb.field("copiedFrom", f -> f.physicalColumn("copied_from").immutable(true).asText(36));
        // Q48a: the operator whose member took it down (paused or ended it as an administrator); null when
        // headquarters did, or nobody. An operator resumes only its own takedowns (D-Q48-5).
        eb.field("takedownOperatorId", f -> f.physicalColumn("takedown_operator_id").processOnly().asText(36));
        // Q51: a switch to another version of the quiz, in review while the publication runs on its version: the
        // version asked for, its label, the review's request and when it was asked. Cleared when the switch is made,
        // rejected or withdrawn; a rejection leaves its reason (or code) until the next switch is asked.
        eb.field("pendingVersionId", f -> f.physicalColumn("pending_version_id").processOnly()
            .asReference(QbContent.VERSION));
        eb.field("pendingVersionLabel", f -> f.physicalColumn("pending_version_label").processOnly().asText(20));
        eb.field("pendingRequestId", f -> f.physicalColumn("pending_request_id").processOnly().asText(64));
        eb.field("pendingSince", f -> f.physicalColumn("pending_since").processOnly()
            .asTemporal(TemporalRole.EVENT_TIME));
        eb.field("switchRejectReason", f -> f.physicalColumn("switch_reject_reason").processOnly()
            .asText(PublishingLimits.REJECT_REASON_LENGTH, true));
        eb.field("switchRejectCode", f -> f.physicalColumn("switch_reject_code").processOnly().asText(64));
        // D-Q4-1. A rejected or withdrawn publication goes back to its draft, so the first state is declared. A channel's
        // publication (S2, ChannelPublishing) is live as it is made: it has no draft and no review.
        eb.stateTransitions("status", st -> st
            .initial(DRAFT, LIVE)
            .from(DRAFT).to(PENDING_REVIEW, SCHEDULED, LIVE)
            .from(PENDING_REVIEW).to(DRAFT, SCHEDULED, LIVE)
            .from(SCHEDULED).to(LIVE, PAUSED, ENDED)
            .from(LIVE).to(PAUSED, FUNDS_SHORT, ENDED)
            .from(PAUSED).to(SCHEDULED, LIVE, ENDED)
            .from(FUNDS_SHORT).to(LIVE, PAUSED, ENDED));
        eb.check(PublishingCodes.TIME_ORDER, (state, ctx) -> timeOrder(state));
        eb.display("name");
        eb.temporal(t -> t.allowScheduled(false));
        eb.listView("default", lv -> lv
            .columns("name", "publisherKind", "publisherId", "versionLabel", "status", "rewardMethod", "audience",
                "regions", "startAt", "endAt", "maxReward", "maxSpend", "submittedAt", "editedAt")
            .filters("name", "publisherKind", "publisherId", "quizId", "versionId", "status", "rewardMethod",
                "startAt", "endAt", "editedAt")
            .sorts("publicationId", "name", "startAt", "endAt", "editedAt", "submittedAt")
            .defaultSort("editedAt", false));
    });

    /** When both times are given, the start comes before the end (D-Q4-6; drafts may lack either). */
    static List<Violation> timeOrder(Map<String, Object> state) {
        Instant start = instant(state.get("startAt"));
        Instant end = instant(state.get("endAt"));
        if (start != null && end != null && !start.isBefore(end)) {
            return List.of(new Violation("endAt", PublishingCodes.TIME_ORDER, "The end must come after the start",
                Map.of()));
        }
        return List.of();
    }

    static Instant instant(Object value) {
        return value == null ? null : value instanceof OffsetDateTime time ? time.toInstant()
            : value instanceof Instant time ? time : Instant.parse(value.toString());
    }

    public static final EntityDefinition TIER_ENTITY = EntityDefinition.define(TIER, eb -> {
        eb.physicalTable("qb_reward_tier_version");
        eb.primaryKey("tierId");
        eb.field("tierId", f -> f.physicalColumn("tier_id").immutable(true).required(true).generated(true)
            .asSemanticIdentity("urn:jabiz:entity:quizbuks:reward-tier"));
        eb.field("publicationId", f -> f.physicalColumn("publication_id").immutable(true).required(true)
            .asReference(PUBLICATION));
        PublisherKind.declareSealed(eb, false);
        eb.field("seq", f -> f.physicalColumn("seq").required(true).asNumeric(2, 0));
        eb.field("fromScore", f -> f.physicalColumn("from_score").required(true).asNumeric(6, 0)
            .apply(Rules.range(PublishingCodes.SCORE_RANGE, BigDecimal.ZERO, decimal(PublishingLimits.MAX_SCORE))));
        eb.field("toScore", f -> f.physicalColumn("to_score").required(true).asNumeric(6, 0)
            .apply(Rules.range(PublishingCodes.SCORE_RANGE, BigDecimal.ZERO, decimal(PublishingLimits.MAX_SCORE))));
        eb.field("reward", f -> f.physicalColumn("reward").required(true).asMonetary("JPY", 0)
            .apply(Rules.range(PublishingCodes.TIER_REWARD_RANGE, BigDecimal.ZERO, PublishingLimits.MAX_MONEY)));
        eb.temporal(t -> t.allowScheduled(false));
        eb.listView("default", lv -> lv
            .columns("publicationId", "seq", "fromScore", "toScore", "reward")
            .filters("publicationId", "publisherKind", "publisherId")
            .sorts("seq", "fromScore")
            .defaultSort("seq", true));
    });

    /**
     * The completions' side of the counters of a publication that went on (docs/quizbuks/plans/Q10-lock-split.md):
     * attempts completed and passed, winners (a reward above 0), the highest rewards their attempts had reserved and
     * now released ({@code released}: the card's {@code maxReward} each) and the Kudos spent. Inserted with zeros,
     * with {@link #START_COUNTER_ENTITY}, when the publication goes on; only a completion updates it, under the
     * publication's lock {@code qb.pub:<publication>}. Attempts in progress ({@code starts - completions}) and the
     * Kudos reserved ({@code reservedTotal - released}) need both sides, read in one statement (one snapshot: never
     * fewer starts than completions). Not temporal: each attempt would add a version.
     */
    public static final EntityDefinition COUNTER_ENTITY = EntityDefinition.define(COUNTER, eb -> {
        eb.physicalTable("qb_publication_counter");
        eb.primaryKey("publicationId");
        eb.field("publicationId", f -> f.physicalColumn("publication_id").immutable(true).required(true)
            .asReference(PUBLICATION));
        eb.field("completions", f -> f.physicalColumn("completions").required(true).asNumeric(9, 0));
        eb.field("passes", f -> f.physicalColumn("passes").required(true).asNumeric(9, 0));
        eb.field("winners", f -> f.physicalColumn("winners").required(true).asNumeric(9, 0));
        eb.field("released", f -> f.physicalColumn("released").required(true).asMonetary("JPY", 0));
        eb.field("spent", f -> f.physicalColumn("spent").required(true).asMonetary("JPY", 0));
        eb.field("version", f -> f.physicalColumn("version").asVersion());
        eb.listView("default", lv -> lv
            .columns("publicationId", "completions", "passes", "winners", "released", "spent")
            .filters("publicationId")
            .sorts("completions", "spent")
            .defaultSort("completions", false));
    });

    /**
     * The starts' side of the counters of a publication that went on (docs/quizbuks/plans/Q10-lock-split.md):
     * attempts started and the highest rewards they reserved ({@code reservedTotal}: the card's {@code maxReward}
     * each), ever. Inserted with zeros, with {@link #COUNTER_ENTITY}, when the publication goes on; only a start
     * updates it, under the start lock {@code qb.pub-start:<publication>}.
     */
    public static final EntityDefinition START_COUNTER_ENTITY = EntityDefinition.define(START_COUNTER, eb -> {
        eb.physicalTable("qb_publication_start_counter");
        eb.primaryKey("publicationId");
        eb.field("publicationId", f -> f.physicalColumn("publication_id").immutable(true).required(true)
            .asReference(PUBLICATION));
        eb.field("starts", f -> f.physicalColumn("starts").required(true).asNumeric(9, 0));
        eb.field("reservedTotal", f -> f.physicalColumn("reserved_total").required(true).asMonetary("JPY", 0));
        eb.field("version", f -> f.physicalColumn("version").asVersion());
        eb.listView("default", lv -> lv
            .columns("publicationId", "starts", "reservedTotal")
            .filters("publicationId")
            .sorts("starts", "reservedTotal")
            .defaultSort("starts", false));
    });

    /**
     * A publication that was submitted and is not a draft again: its version (so that removing its quiz keeps the
     * version's files) and when the minute's tick must next look at it ({@link PublicationRules#nextDue}; none once it
     * ended). An ordinary table, kept by the processes under the publication's lock, so that the tick and the removal
     * of a quiz find their publications through plain indexes ({@code next_due_at}, {@code quiz_id}) rather than
     * through the current versions of every publication. Removed when the publication goes back to its draft.
     */
    public static final EntityDefinition SCHEDULE_ENTITY = EntityDefinition.define(SCHEDULE, eb -> {
        eb.physicalTable("qb_publication_schedule");
        eb.primaryKey("publicationId");
        eb.field("publicationId", f -> f.physicalColumn("publication_id").immutable(true).required(true)
            .asReference(PUBLICATION));
        // Q127: none for a video publication, which has no quiz and no version.
        eb.field("quizId", f -> f.physicalColumn("quiz_id").immutable(true).asReference(QbContent.QUIZ));
        // The version the publication runs on: a switch (Q51) moves it; the earlier ones are past versions.
        eb.field("versionId", f -> f.physicalColumn("version_id").asReference(QbContent.VERSION));
        eb.field("nextDueAt", f -> f.physicalColumn("next_due_at").asTemporal(TemporalRole.EVENT_TIME));
        eb.field("version", f -> f.physicalColumn("version").asVersion());
        eb.listView("default", lv -> lv
            .columns("publicationId", "quizId", "versionId", "nextDueAt")
            .filters("publicationId", "quizId", "nextDueAt")
            .sorts("nextDueAt", "publicationId")
            .defaultSort("nextDueAt", true));
    });

    /**
     * A version a publication ran on before it switched to another (Q51): its attempts and their results still read it,
     * so the removal of the quiz keeps its files ({@code QuizProcesses.filesStillNeeded}). An ordinary row, inserted
     * once when the switch is made, by quiz (a plain index); never changed.
     */
    public static final EntityDefinition PAST_VERSION_ENTITY = EntityDefinition.define(PAST_VERSION, eb -> {
        eb.physicalTable("qb_publication_past_version");
        eb.primaryKey("pastId");
        eb.field("pastId", f -> f.physicalColumn("past_id").immutable(true).required(true).generated(true)
            .asSemanticIdentity("urn:jabiz:entity:quizbuks:publication-past-version"));
        eb.field("publicationId", f -> f.physicalColumn("publication_id").immutable(true).required(true)
            .asReference(PUBLICATION));
        eb.field("quizId", f -> f.physicalColumn("quiz_id").immutable(true).required(true)
            .asReference(QbContent.QUIZ));
        eb.field("versionId", f -> f.physicalColumn("version_id").immutable(true).required(true)
            .asReference(QbContent.VERSION));
        eb.field("replacedAt", f -> f.physicalColumn("replaced_at").immutable(true).required(true)
            .asTemporal(TemporalRole.EVENT_TIME));
        eb.field("version", f -> f.physicalColumn("version").asVersion());
        eb.listView("default", lv -> lv
            .columns("publicationId", "versionId", "replacedAt")
            .filters("publicationId", "quizId")
            .sorts("replacedAt")
            .defaultSort("replacedAt", true));
    });

    /**
     * The card of a publication that went on (docs/quizbuks/plans/Q5-answering.md, D-Q5-6): what the takers' feed,
     * the detail page and the answering processes need of it, in an ordinary row. Every field is frozen at submission
     * except the state, which the publication's processes keep in step under its lock ({@link PublicationEditing}),
     * and what a switch to another version of the quiz changes (Q51: the version, its title, cover, video and number of
     * questions; the full score and the kind are the same by the switch's rules; a publication's own cover, Q64, stays).
     * The feed filters on state, times and regions; on the temporal publications every such condition would read every
     * version. Inserted with the counters when the publication goes on; never deleted (the takers' history joins it).
     */
    public static final EntityDefinition CARD_ENTITY = EntityDefinition.define(CARD, eb -> {
        eb.physicalTable("qb_publication_card");
        eb.primaryKey("publicationId");
        eb.field("publicationId", f -> f.physicalColumn("publication_id").immutable(true).required(true)
            .asReference(PUBLICATION));
        PublisherKind.declare(eb, false);
        eb.field("status", f -> f.physicalColumn("status").required(true)
            .asCode(STATUS_DICTIONARY, PublicationStatus.ALL.toArray(String[]::new)));
        eb.field("regions", f -> f.physicalColumn("regions").immutable(true).required(true)
            .asText(Regions.MAX_LENGTH));
        // IP-REGION: the start and the opening of a digital prize also want the request's address in the regions.
        eb.field("regionsByAddress", f -> f.physicalColumn("regions_by_address").immutable(true).required(true)
            .asBool());
        // Q25: an invited publication is left out of the feed and the public page; only invitees start it.
        eb.field("audience", f -> f.physicalColumn("audience").immutable(true).required(true)
            .asCode(Audience.DICTIONARY, Audience.ALL.toArray(String[]::new)));
        // S11q: a link-only publication is in no list of the App or the public pages; its link opens it as ever.
        eb.field("placement", f -> f.physicalColumn("placement").immutable(true).required(true)
            .asCode(Placement.DICTIONARY, Placement.ALL.toArray(String[]::new)));
        eb.field("startAt", f -> f.physicalColumn("start_at").immutable(true).required(true)
            .asTemporal(TemporalRole.EVENT_TIME));
        eb.field("endAt", f -> f.physicalColumn("end_at").immutable(true).required(true)
            .asTemporal(TemporalRole.EVENT_TIME));
        eb.field("name", f -> f.physicalColumn("name").immutable(true).required(true)
            .asText(PublishingLimits.NAME_LENGTH));
        eb.field("quizTitle", f -> f.physicalColumn("quiz_title").required(true)
            .asText(ContentLimits.TITLE_LENGTH));
        // Q113b-1: the beginning of its version's introduction as plain text (IntroLeads), for the home's post; in the
        // other languages offered it is in translations. Follows a version switch, like the title.
        eb.field("introLead", f -> f.physicalColumn("intro_lead").asText(IntroLeads.LENGTH));
        // The cover: the publication's own when it has one (Q64), else the version's. Q115: a file field (it was the
        // file's key as text), so that the public card's whitelist makes the cover of a live public publication readable
        // anonymously (platform D17); the version's files and the publication keep the file as before.
        eb.field("cover", f -> f.physicalColumn("cover").kind(FileKind.of(QbContent.IMAGE_POLICY)));
        // Q98b: the cover of each language where it is not cover (PublicationCovers.card), likewise a file field.
        eb.field("coverJa", f -> f.physicalColumn("cover_ja").kind(FileKind.of(QbContent.IMAGE_POLICY)));
        eb.field("coverZh", f -> f.physicalColumn("cover_zh").kind(FileKind.of(QbContent.IMAGE_POLICY)));
        eb.field("coverEn", f -> f.physicalColumn("cover_en").kind(FileKind.of(QbContent.IMAGE_POLICY)));
        // Q19: the player of the version's video to watch (VideoEmbeds), shown on the App's home.
        // F-S15: a video file or another page plays at its own address, as long as a material's link (V86).
        eb.field("video", f -> f.physicalColumn("video").asText(ContentLimits.URL_LENGTH));
        // Q75: whether that video is the one to watch before answering (the start requires its watching, D-Q75-4), and
        // how long it is as the sponsor gave it (none on a card from before Q75: then only its end counts). P13: the
        // length of any card video the sponsor gave one for (the pages show it), filled for older cards by V165.
        eb.field("watchRequired", f -> f.physicalColumn("watch_required").required(true).asBool());
        eb.field("videoDurationSec", f -> f.physicalColumn("video_duration_sec").asNumeric(5, 0));
        // F-S11: whether the version on has a video mainland China cannot play (content.ForeignVideos); then a start
        // from a mainland address is refused unless headquarters allowed it. None (a card before its backfill) counts
        // as foreign.
        eb.field("foreignVideo", f -> f.physicalColumn("foreign_video").asBool());
        // F-S10: whether that video is vertical (a YouTube Shorts link, or marked so on its material); the App's home
        // shows such publications in its shelf of shorts and their full-screen vertical mode.
        eb.field("videoVertical", f -> f.physicalColumn("video_vertical").required(true).asBool());
        // F-S9: the publication's topics (its version's with its own changes, TopicRules.effective), when it goes on
        // and at a switch of version: codes of the word list (strict mode and the statistics read only these) and
        // custom words (a JSON array, for search only, F-S6).
        eb.field("topics", f -> f.physicalColumn("topics").asText(com.jabiz.quizbuks.topic.TopicRules.CODES_LENGTH));
        eb.field("customTopics", f -> f.physicalColumn("custom_topics")
            .asText(com.jabiz.quizbuks.topic.TopicRules.CUSTOM_LENGTH));
        // F-S12: the shared video it froze (none: its own videos) and that video's provider, for blocking (F-S8) and
        // the statistics; the card's video is that one unless a material's must be watched.
        eb.field("sharedVideoId", f -> f.physicalColumn("shared_video_id")
            .asText(com.jabiz.quizbuks.sharedvideo.QbSharedVideos.ID_LENGTH));
        eb.field("videoProviderId", f -> f.physicalColumn("video_provider_id")
            .asText(com.jabiz.quizbuks.identity.AccountLimits.USER_ID_LENGTH));
        // F-S13: the publication's purchased exposures (none: unlimited), copied when it goes on and kept with it by
        // QB_EXPOSURE_PURCHASED_SET: the job ending what used them up and the figures read it here.
        eb.field("exposurePurchased", f -> f.physicalColumn("exposure_purchased").asNumeric(9, 0));

        // Q127: none on a video publication's card.
        eb.field("versionId", f -> f.physicalColumn("version_id").asReference(QbContent.VERSION));
        // Q127: a video publication's planned viewers, copied when it goes on and kept with it by a top-up: the job
        // ending what reached them and the figures read it here.
        eb.field("viewsPlanned", f -> f.physicalColumn("views_planned").asNumeric(9, 0));
        // F-S8: the quiz of that version, frozen when it goes on (a switch stays within the quiz): blocking a quiz
        // covers its later publications. As text (no reference check on the way on); written on every card, null only on
        // one whose version row the migration did not find.
        eb.field("quizId", f -> f.physicalColumn("quiz_id").immutable(true).asText(36));
        eb.field("maxReward", f -> f.physicalColumn("max_reward").immutable(true).required(true)
            .asMonetary("JPY", 0));
        eb.field("fullScore", f -> f.physicalColumn("full_score").immutable(true).required(true).asNumeric(7, 0));
        eb.field("passScore", f -> f.physicalColumn("pass_score").immutable(true).required(true).asNumeric(6, 0));
        eb.field("timeLimitSec", f -> f.physicalColumn("time_limit_sec").immutable(true).required(true)
            .asNumeric(5, 0));
        eb.field("questionCount", f -> f.physicalColumn("question_count").required(true)
            .asNumeric(4, 0));
        // Q81: how many of them each taker is given (none: all); the feed and the page say "k of n".
        eb.field("pickCount", f -> f.physicalColumn("pick_count").immutable(true).asNumeric(4, 0));
        // F-S7: drawn by difficulty, how many of each (pickCount is their sum); none for a draw from the whole.
        eb.field("pickByDifficulty", f -> f.physicalColumn("pick_by_difficulty").immutable(true)
            .asText(com.jabiz.quizbuks.content.QuestionDifficulty.QUOTAS_LENGTH));
        // QB5: drawn by group, how many of each (pickCount is their sum).
        eb.field("pickByGroup", f -> f.physicalColumn("pick_by_group").immutable(true)
            .asText(com.jabiz.quizbuks.content.QuestionGroups.QUOTAS_LENGTH));
        // Q88b: the entry fee the start charges (0: none).
        eb.field("entryFee", f -> f.physicalColumn("entry_fee").immutable(true).required(true).asMonetary("JPY", 0));
        // F-S2b1: the node the publication is bound to, as submitted.
        eb.field("treeId", f -> f.physicalColumn("tree_id").immutable(true)
            .asText(com.jabiz.quizbuks.tree.QbTrees.ID_LENGTH));
        eb.field("treeNodeId", f -> f.physicalColumn("tree_node_id").immutable(true)
            .asText(com.jabiz.quizbuks.tree.QbTrees.ID_LENGTH));
        // F-S4a: a challenge Sponsors answer in the Sponsor app; Takers' lists leave it out, their start refuses it.
        eb.field("forSponsors", f -> f.physicalColumn("for_sponsors").immutable(true).required(true).asBool());
        eb.field("budgetCap", f -> f.physicalColumn("budget_cap").immutable(true).asMonetary("JPY", 0));
        eb.field("maxWinners", f -> f.physicalColumn("max_winners").immutable(true).asNumeric(9, 0));
        // CardTiers' JSON: the tiers are frozen at submission too.
        eb.field("tiers", f -> f.physicalColumn("tiers").immutable(true).required(true)
            .asText(PublishingLimits.CARD_TIERS_LENGTH));
        // The country of the sponsor's profile when the publication went on, for the feed's filter (U-13).
        eb.field("sponsorCountry", f -> f.physicalColumn("sponsor_country").immutable(true).asText(2));
        // A scored quiz or a survey (Q12), from the version's snapshot; Q127: or a video publication.
        eb.field("kind", f -> f.physicalColumn("kind").immutable(true).required(true)
            .asCode(PublicationForm.KIND_DICTIONARY, QbContent.KIND_QUIZ, QbContent.KIND_SURVEY,
                PublicationForm.VIDEO));
        // Q59a: the language of the version on (the feed shows a taker the languages they switched on); a switch to
        // another version (Q51) brings its language.
        eb.field("language", f -> f.physicalColumn("language").required(true)
            .asCode(QbContent.LANGUAGE_DICTIONARY, QbContent.LANGUAGES.toArray(String[]::new)));
        // Q22: the reward method and, for a prize at the sponsor's place, what it is: the feed filters on the method
        // and the detail page shows the prize.
        eb.field("rewardMethod", f -> f.physicalColumn("reward_method").immutable(true).required(true)
            .asCode(RewardMethod.DICTIONARY, RewardMethod.CODES.toArray(String[]::new)));
        eb.field("redeemDescription", f -> f.physicalColumn("redeem_description").immutable(true)
            .asText(PublishingLimits.REDEEM_DESCRIPTION_LENGTH, true));
        // Q123e: the prize's name, frozen with the policy.
        eb.field("prizeName", f -> f.physicalColumn("prize_name").immutable(true).asText(PrizeNames.LENGTH));
        // P25: the publication's series and issue number, as submitted (none: in no series).
        eb.field("series", f -> f.physicalColumn("series").immutable(true).asText(PublishingLimits.SERIES_LENGTH));
        eb.field("issueNo", f -> f.physicalColumn("issue_no").immutable(true).asNumeric(3, 0));
        // Q89b-1: the purchase the prizes come from and who hands them over (none: the publisher).
        eb.field("benefitPurchaseId", f -> f.physicalColumn("benefit_purchase_id").immutable(true).asText(36));
        eb.field("fulfillerId", f -> f.physicalColumn("fulfiller_id").immutable(true).asText(128));
        // Q33: the digital prize's delivery and description, and the shared content sealed (copied to each winner).
        eb.field("digitalDelivery", f -> f.physicalColumn("digital_delivery").immutable(true)
            .asCode(DigitalDelivery.DICTIONARY, DigitalDelivery.ALL.toArray(String[]::new)));
        eb.field("digitalDescription", f -> f.physicalColumn("digital_description").immutable(true)
            .asText(PublishingLimits.REDEEM_DESCRIPTION_LENGTH, true));
        eb.field("digitalSendDays", f -> f.physicalColumn("digital_send_days").immutable(true).asNumeric(3, 0));
        // Frozen with the card, but stored again under a new seal key (D78): mutable, sensitive, written by processes only.
        eb.field("sealedDigitalContent", f -> f.physicalColumn("sealed_digital_content")
            .sensitive().asText(PublishingLimits.SEALED_LENGTH));
        // Q70: the referral policy as submitted (ReferralPolicy's JSON), for the link, the claim and the reward.
        eb.field("referral", f -> f.physicalColumn("referral").immutable(true)
            .asText(PublishingLimits.REFERRAL_LENGTH));
        // Q73b: the languages offered, the main one first (as language), and the texts in each other one.
        eb.field("languages", f -> f.physicalColumn("languages").immutable(true).asText(ContentLanguages.LIST_LENGTH));
        eb.field("translations", f -> f.physicalColumn("translations").immutable(true)
            .asText(PublicationLanguages.JSON_LENGTH));
        eb.field("wentOnAt", f -> f.physicalColumn("went_on_at").immutable(true).required(true)
            .asTemporal(TemporalRole.EVENT_TIME));
        // Q48b: the sponsor's operator when it went on (null: headquarters'); the commission of its rewards is
        // settled to it.
        eb.field("operatorId", f -> f.physicalColumn("operator_id").immutable(true).asText(36));
        // When it ended, by whatever reason (its time, its winners, its budget): the statistics job counts a
        // publication for a month after this.
        eb.field("endedAt", f -> f.physicalColumn("ended_at").asTemporal(TemporalRole.EVENT_TIME));
        eb.field("version", f -> f.physicalColumn("version").asVersion());
        eb.listView("default", lv -> lv
            .columns("name", "quizTitle", "publisherKind", "publisherId", "status", "rewardMethod", "audience",
                "regions", "startAt", "endAt", "maxReward")
            .filters("publisherKind", "publisherId", "status", "rewardMethod", "startAt", "endAt", "endedAt")
            .sorts("startAt", "endAt", "wentOnAt", "publicationId")
            .defaultSort("wentOnAt", false));
    });

    /**
     * Who published a publication that went on: a read-only view of the cards' keys and sponsors
     * ({@code qb_publication_owner}). Read only through {@link #MY_OWNER_DATASET}, limited to the caller, so that a
     * template knows which publications are the caller's own without a parameter the caller could choose.
     */
    public static final EntityDefinition OWNER_ENTITY = EntityDefinition.define(OWNER, eb -> {
        eb.physicalTable("qb_publication_owner");
        eb.primaryKey("publicationId");
        eb.field("publicationId", f -> f.physicalColumn("publication_id").immutable(true).required(true)
            .asReference(PUBLICATION));
        PublisherKind.declare(eb, false);
        eb.listView("default", lv -> lv
            .columns("publicationId", "publisherKind", "publisherId")
            .filters("publicationId")
            .sorts("publicationId")
            .defaultSort("publicationId", true));
    });

    /**
     * The reward methods a sponsor may publish with (Q22, docs/quizbuks/plans/Q22-reward-methods.md): set by an
     * administrator with a note, one row per sponsor ({@code userId}, unique); a sponsor without one has
     * {@link RewardMethod#DEFAULT}. Temporal: its versions are the record of who allowed what when. Only
     * {@code QB_SPONSOR_REWARD_METHODS_SET} writes it; the sponsor reads their own through the templates.
     */
    public static final EntityDefinition SPONSOR_METHODS_ENTITY = EntityDefinition.define(SPONSOR_METHODS, eb -> {
        eb.physicalTable("qb_sponsor_reward_methods_version");
        eb.primaryKey("settingId");
        eb.field("settingId", f -> f.physicalColumn("setting_id").immutable(true).required(true).generated(true)
            .asSemanticIdentity("urn:jabiz:entity:quizbuks:sponsor-reward-methods"));
        eb.field("userId", f -> f.physicalColumn("user_id").immutable(true).required(true).asText(128));
        // The methods as RewardMethod.format writes them.
        eb.field("methods", f -> f.physicalColumn("methods").required(true).processOnly().asText(64)
            .apply(Rules.pattern(PublishingCodes.REWARD_METHODS_FORMAT,
                "(PLATFORM|SPONSOR_CASH|OFFLINE_REDEEM|DIGITAL_PRIZE)(,(PLATFORM|SPONSOR_CASH|OFFLINE_REDEEM|DIGITAL_PRIZE))*")));
        eb.field("note", f -> f.physicalColumn("note").processOnly()
            .asText(PublishingLimits.REJECT_REASON_LENGTH, true));
        eb.field("setBy", f -> f.physicalColumn("set_by").required(true).processOnly().asText(128));
        eb.field("setAt", f -> f.physicalColumn("set_at").required(true).processOnly()
            .asTemporal(TemporalRole.EVENT_TIME));
        eb.field("revision", f -> f.physicalColumn("revision").required(true).processOnly().asNumeric(9, 0));
        eb.unique("uk_qb_sponsor_reward_methods_user", "userId");
        eb.temporal(t -> t.allowScheduled(false));
        eb.listView("default", lv -> lv
            .columns("userId", "methods", "note", "setBy", "setAt")
            .filters("userId", "setAt")
            .sorts("setAt", "userId")
            .defaultSort("setAt", false));
    });

    /**
     * The approval subject of publications (D-Q4-4): the facts the rules test. The rule {@link
     * PublicationApprovals#RULE} asks for a review unless {@code autoApprove}.
     */
    public static ApprovalSubject approvalSubject() {
        return ApprovalSubject.define(PublicationApprovals.SUBJECT, s -> s.entity(PUBLICATION).bool("autoApprove")
            .bool("takenDown")
            .number("maxReward").number("maxSpend").text("publisherKind").text("publisherId").text("regions")
            .text("rewardMethod"));
    }

    private QbPublications() {}
}
