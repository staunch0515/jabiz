package com.jabiz.quizbuks.publishing;

import com.jabiz.approval.ApprovalSubject;
import com.jabiz.context.RequestContext;
import com.jabiz.dataset.DatasetDefinition;
import com.jabiz.dictionary.StaticDictionary;
import com.jabiz.entity.EntityDefinition;
import com.jabiz.event.EventSubscription;
import com.jabiz.i18n.MessageCatalog;
import com.jabiz.job.JobDefinition;
import com.jabiz.job.JobItems;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.wallet.QbWallets;
import com.jabiz.quizbuks.operator.OperatorScopes;
import com.jabiz.quizbuks.setup.FirstLaunchSwitches;
import com.jabiz.runtime.approval.ApprovalProcesses;
import com.jabiz.runtime.web.JabizWebProperties;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.time.ZoneOffset;
import java.util.Map;
import java.util.UUID;

/**
 * Registers publishing (docs/quizbuks/plans/Q4-publishing.md): the four entities, their datasets, the two
 * dictionaries, the approval subject, the ten processes, the minute's job and the two subscriptions to the approval
 * events.
 *
 * <p>Each entity has a default dataset, read only by administrators ({@code qb.admin.publication.read}) and written
 * by the processes only ({@code processOnlyWrites}; its write permission is one no role holds). A sponsor reads their own publications and tiers through the
 * sponsor datasets (published as a sponsor, {@code publisherId} = the caller, S0), read only and without history;
 * counters through the templates.
 */
@Configuration
public class PublishingConfig {

    private final String poolRef;

    PublishingConfig(@Value("${jabiz.storage.default-pool-ref:default}") String poolRef) {
        this.poolRef = poolRef;
    }

    private DatasetDefinition defaultDataset(String entity, int maxWriteBatch) {
        return DatasetDefinition.define(QbPublications.defaultDataset(entity), d -> d
            .targetEntityType(entity)
            .asDefault()
            // Q59c-2: an operator's session sees its sponsors' rows only (platform decision D64).
            .scope(OperatorScopes.of(entity))
            .permissions(QbPermissions.ADMIN_PUBLICATION_READ, QbPermissions.SPONSOR_VIEW_WRITE)
            .policy(p -> p.processOnlyWrites().maxWriteBatchSize(maxWriteBatch))
            .storage(s -> s.driver("r2dbc-postgresql").connectionPoolRef(poolRef)));
    }

    private DatasetDefinition sponsorDataset(String entity) {
        // Read only: the write permission is one no role holds, so making it writable later grants nothing.
        return DatasetDefinition.define(QbPublications.sponsorDataset(entity), d -> d
            .targetEntityType(entity)
            .permissions(QbPermissions.PUBLICATION_WRITE, QbPermissions.SPONSOR_VIEW_WRITE)
            .policy(p -> p.readOnly(true).allowTimeTravel(false))
            .storage(s -> s.driver("r2dbc-postgresql").connectionPoolRef(poolRef))
            .scope(s -> s.fromContext("publisherId", "actorId", RequestContext::actorId)
                .fixed("publisherKind", PublisherKind.SPONSOR)));
    }

    /** Who may publish (S0, D-S0-1): the merchant systems a publication's owner can belong to. */
    @Bean
    StaticDictionary qbPublisherKindDictionary() {
        return StaticDictionary.define(PublisherKind.DICTIONARY, d -> d
            .item(PublisherKind.SPONSOR, "en", "Sponsor", "zh", "发起方", "ja", "主催者")
            .item(PublisherKind.SHOPIFY_SHOP, "en", "Shopify shop", "zh", "Shopify 店铺", "ja", "Shopify ストア"));
    }

    @Bean
    EntityDefinition qbPublicationEntity() {
        return QbPublications.PUBLICATION_ENTITY;
    }

    @Bean
    EntityDefinition qbRewardTierEntity() {
        return QbPublications.TIER_ENTITY;
    }

    @Bean
    EntityDefinition qbPublicationCounterEntity() {
        return QbPublications.COUNTER_ENTITY;
    }

    @Bean
    DatasetDefinition qbPublicationDataset() {
        return defaultDataset(QbPublications.PUBLICATION, 100);
    }

    @Bean
    DatasetDefinition qbRewardTierDataset() {
        // Saving replaces at most every tier: as many deletes and inserts.
        return defaultDataset(QbPublications.TIER, 2 * PublishingLimits.MAX_TIERS);
    }

    @Bean
    DatasetDefinition qbPublicationCounterDataset() {
        return defaultDataset(QbPublications.COUNTER, 100);
    }

    @Bean
    EntityDefinition qbPublicationStartCounterEntity() {
        return QbPublications.START_COUNTER_ENTITY;
    }

    @Bean
    DatasetDefinition qbPublicationStartCounterDataset() {
        return defaultDataset(QbPublications.START_COUNTER, 100);
    }

    @Bean
    EntityDefinition qbPublicationScheduleEntity() {
        return QbPublications.SCHEDULE_ENTITY;
    }

    @Bean
    DatasetDefinition qbPublicationScheduleDataset() {
        return defaultDataset(QbPublications.SCHEDULE, 100);
    }

    @Bean
    EntityDefinition qbPublicationPastVersionEntity() {
        return QbPublications.PAST_VERSION_ENTITY;
    }

    @Bean
    DatasetDefinition qbPublicationPastVersionDataset() {
        return defaultDataset(QbPublications.PAST_VERSION, 1000);
    }

    @Bean
    EntityDefinition qbPublicationCardEntity() {
        return QbPublications.CARD_ENTITY;
    }

    /** Read by administrators; the takers read cards through the templates only (Q5). */
    @Bean
    DatasetDefinition qbPublicationCardDataset() {
        return defaultDataset(QbPublications.CARD, PublicationFunds.BATCH);
    }

    /**
     * The cards of live publications, for a share link's page (Q15, template {@code qb.public.publication}): what the
     * app's page shows anybody before signing in, never the regions, the budget or the tiers (Q115: with its covers; the sponsor's id only to
     * join the sponsor's company; the template does not return it). A
     * paused, ended or not yet started publication is outside the fixed scope.
     */
    @Bean
    DatasetDefinition qbPublicPublicationCardDataset() {
        return DatasetDefinition.define(QbPublications.PUBLIC_CARDS, d -> d
            .targetEntityType(QbPublications.CARD)
            // Q25: an invited publication has no public page; its link carries the invitee's sign-in.
            // S0 (D-S0-4): the share page is the sponsors' system's; a shop's publication (S2) has its own storefront.
            // F-S4a: a challenge is for the operator's Sponsors, never on a public page.
            .scope(s -> s.fixed("status", PublicationStatus.LIVE).fixed("audience", Audience.PUBLIC)
                .fixed("publisherKind", PublisherKind.SPONSOR).fixed("forSponsors", false))
            // Q60b: the version, for the template of the products its quiz shows (no template returns it).
            .publicRead(p -> p.fields("publicationId", "publisherId", "versionId", "name", "quizTitle", "kind",
                "startAt", "endAt", "timeLimitSec", "questionCount", "pickCount", "fullScore", "passScore", "maxReward",
                "rewardMethod", "redeemDescription", "prizeName", "digitalDelivery", "digitalDescription",
                // Package 3: the same texts in the card's other languages, for a visitor reading one of them.
                "translations",
                // Q75: the share page says the video must be watched first, and how long it is.
                "watchRequired", "videoDurationSec",
                // Q127 (board ②v): a video publication's share page plays it before signing in; the template gives
                // the three of a video publication only.
                "introLead", "video", "videoVertical",
                // F-S11: whether mainland China may answer it (the page passes where the visitor is).
                "foreignVideo",
                // F-S2d: the node it is bound to, whose prerequisites keep it off the public pages.
                "treeId", "treeNodeId",
                // Q115 (the requester, 2026-11-29): the covers, so that anybody sees a live public quiz's picture; a
                // file is public exactly while a row of this scope names it through one of these.
                "cover", "coverJa", "coverZh", "coverEn",
                // S11q: a link-only publication keeps its share page but no public list shows it.
                "placement"))
            // Read anonymously through the public template only, which projects the whitelist. The dataset API, which
            // does not, is closed to everybody (no role holds the permission): an operator's session would read every
            // live card with its budget and operator (Q59c-2); headquarters reads the cards' own dataset.
            .permissions(QbPermissions.SPONSOR_VIEW_WRITE, QbPermissions.SPONSOR_VIEW_WRITE)
            .policy(p -> p.readOnly(true).allowTimeTravel(false))
            .storage(s -> s.driver("r2dbc-postgresql").connectionPoolRef(poolRef)));
    }

    /** F-S9: what a draft adds to and removes from its version's topics. */
    @Bean
    ProcessDefinition<PublicationTopics.TopicsInput, PublicationOutput, ProcessContext> qbPublicationTopicsSet() {
        return PublicationTopics.set();
    }


    /** F-S12: the video of another sponsor's a draft picks from the catalog. */
    @Bean
    ProcessDefinition<PublicationSharedVideos.SharedVideoInput, PublicationOutput, ProcessContext>
        qbPublicationSharedVideoSet() {
        return PublicationSharedVideos.set();
    }

    private static final ProcessDefinition<PublicationSharedVideos.EndInput, PublicationOutput, ProcessContext>
        SHARED_VIDEO_END = PublicationSharedVideos.end();

    @Bean
    ProcessDefinition<PublicationSharedVideos.EndInput, PublicationOutput, ProcessContext>
        qbPublicationSharedVideoEnd() {
        return SHARED_VIDEO_END;
    }

    /**
     * F-S12: every minute, each publication on whose shared video was taken down ends, in a transaction of its own
     * (platform decision D42): a takedown takes no publication's lock, and a publication that went on with it after the
     * takedown read its users (a review approved meanwhile) is found by the next run.
     */
    @Bean
    JobDefinition<PublicationSharedVideos.EndInput> qbSharedVideoEndsJob() {
        return JobDefinition.forEach(com.jabiz.quizbuks.sharedvideo.SharedVideoProcesses.END_JOB, "0 * * * * *",
                ZoneOffset.UTC, JobItems.template(PublicationSharedVideos.ENDS_TEMPLATE, scheduledTime -> Map.of(),
                    "publicationId"),
                SHARED_VIDEO_END, (scheduledTime, row) -> new PublicationSharedVideos.EndInput(
                    UUID.fromString(String.valueOf(row.get("publicationId")))))
            .maxItems(PublishingLimits.TICK_BATCH);
    }

    @Bean
    EntityDefinition qbPublicationOwnerEntity() {
        return QbPublications.OWNER_ENTITY;
    }

    /** The caller's own publications, read only (a view over the cards); its write permission is no role's. */
    @Bean
    DatasetDefinition qbMyPublicationOwnerDataset() {
        return DatasetDefinition.define(QbPublications.MY_OWNER_DATASET, d -> d
            .targetEntityType(QbPublications.OWNER)
            .asDefault()
            .permissions(QbPermissions.PLAY, QbPermissions.SPONSOR_VIEW_WRITE)
            .policy(p -> p.readOnly(true).allowTimeTravel(false))
            .storage(s -> s.driver("r2dbc-postgresql").connectionPoolRef(poolRef))
            .scope(s -> s.fromContext("publisherId", "actorId", RequestContext::actorId)
                .fixed("publisherKind", PublisherKind.SPONSOR)));
    }

    @Bean
    ProcessDefinition<QbWallets.SponsorRef, PublicationFunds.RestoredOutput, ProcessContext>
        qbPublicationFundsRestored() {
        return FUNDS_RESTORED;
    }

    @Bean
    ProcessDefinition<PublicationMoves.MoveInput, PublicationMoves.MoveOutput, ProcessContext>
        qbPublicationCompletionMove() {
        return PublicationMoves.move();
    }

    @Bean
    ProcessDefinition<PublicationLifecycle.PublicationRef, PublicationOutput, ProcessContext> qbPublicationFunded() {
        return PublicationFunds.funded();
    }

    private static final ProcessDefinition<QbWallets.SponsorRef, PublicationFunds.RestoredOutput, ProcessContext>
        FUNDS_RESTORED = PublicationFunds.fundsRestored();

    /** A sponsor's pending rewards are all paid: their underfunded publications go back on (Q5, D-Q5-5). */
    @Bean
    EventSubscription<QbWallets.SponsorRef> qbFundsRestoredSubscription() {
        return EventSubscription.of(PublicationFunds.SUBSCRIPTION, QbWallets.FUNDS_RESTORED_EVENT, FUNDS_RESTORED,
            PublicationFunds::input);
    }

    @Bean
    DatasetDefinition qbSponsorPublicationDataset() {
        return sponsorDataset(QbPublications.PUBLICATION);
    }

    @Bean
    DatasetDefinition qbSponsorRewardTierDataset() {
        return sponsorDataset(QbPublications.TIER);
    }

    @Bean
    StaticDictionary qbPublicationStatusDictionary() {
        return StaticDictionary.define(QbPublications.STATUS_DICTIONARY, d -> d
            .item(PublicationStatus.DRAFT, "en", "Draft", "zh", "草稿", "ja", "下書き")
            .item(PublicationStatus.PENDING_REVIEW, "en", "In review", "zh", "待审核", "ja", "審査待ち")
            .item(PublicationStatus.SCHEDULED, "en", "Scheduled", "zh", "待开始", "ja", "開始待ち")
            .item(PublicationStatus.LIVE, "en", "Live", "zh", "进行中", "ja", "公開中")
            .item(PublicationStatus.PAUSED, "en", "Paused", "zh", "已暂停", "ja", "一時停止中")
            .item(PublicationStatus.FUNDS_SHORT, "en", "Funds short", "zh", "预算不足", "ja", "残高不足")
            .item(PublicationStatus.ENDED, "en", "Ended", "zh", "已结束", "ja", "終了"));
    }

    /** Q127: what a publication is. */
    @Bean
    StaticDictionary qbPublicationFormDictionary() {
        return StaticDictionary.define(PublicationForm.DICTIONARY, d -> d
            .item(PublicationForm.QUIZ, "en", "Quiz", "zh", "知识问答", "ja", "クイズ")
            // The Sponsor's name for it (the requester, 2026-12-26); a Taker reads "Video" (the card's kind below).
            .item(PublicationForm.VIDEO, "en", "Exposure video", "zh", "曝光视频", "ja", "露出動画"));
    }

    /** Q127: what a card shows: a quiz, a survey or a video. */
    @Bean
    StaticDictionary qbPublicationKindDictionary() {
        return StaticDictionary.define(PublicationForm.KIND_DICTIONARY, d -> d
            .item(PublicationForm.QUIZ, "en", "Quiz", "zh", "知识问答", "ja", "クイズ")
            .item("SURVEY", "en", "Survey", "zh", "问卷", "ja", "アンケート")
            .item(PublicationForm.VIDEO, "en", "Video", "zh", "视频", "ja", "動画"));
    }

    @Bean
    StaticDictionary qbPublicationEndReasonDictionary() {
        return StaticDictionary.define(QbPublications.END_REASON_DICTIONARY, d -> d
            .item(PublicationStatus.EXPIRED, "en", "End time reached", "zh", "到达结束时间", "ja", "終了時刻に到達")
            .item(PublicationStatus.QUOTA, "en", "All winners rewarded", "zh", "名额已满", "ja", "当選枠に到達")
            .item(PublicationStatus.BUDGET, "en", "Budget spent", "zh", "预算已用完", "ja", "予算を使い切り")
            .item(PublicationStatus.ADMIN, "en", "Ended by an administrator", "zh", "已被管理员结束",
                "ja", "管理者が終了")
            .item(PublicationStatus.PUBLISHER, "en", "Ended by its publisher", "zh", "已被发布方结束",
                "ja", "公開者が終了")
            .item(PublicationStatus.TREE, "en", "Its knowledge map was retired", "zh", "所绑定的知识结构图已停用",
                "ja", "結び付いた知識マップの使用停止")
            .item(PublicationStatus.SHARED_VIDEO, "en", "Its shared video was taken down", "zh", "所用的共享视频已下架",
                "ja", "使用中の共有動画が公開停止")
            .item(PublicationStatus.EXPOSURE, "en", "Exposures used up", "zh", "曝光已用完", "ja", "表示回数を使い切り")
            .item(PublicationStatus.VIEWS, "en", "The planned viewers have all watched",
                "zh", "预定的人数看满了", "ja", "予定人数に達しました"));
    }

    /** Q22: how a reward reaches the taker. */
    @Bean
    StaticDictionary qbPublicationAudienceDictionary() {
        return StaticDictionary.define(Audience.DICTIONARY, d -> d
            .item(Audience.PUBLIC, "en", "Everyone in the regions", "zh", "地区内的所有人", "ja", "地域内の全員")
            .item(Audience.INVITED, "en", "Invited e-mail addresses only", "zh", "只许指定的邮箱",
                "ja", "招待したメールアドレスのみ"));
    }

    /** S11q: where a publication appears. */
    @Bean
    StaticDictionary qbPublicationPlacementDictionary() {
        return StaticDictionary.define(Placement.DICTIONARY, d -> d
            .item(Placement.FEED, "en", "Home, search and maps", "zh", "首页、搜索和地图", "ja", "ホーム・検索・マップ")
            .item(Placement.LINK_ONLY, "en", "Only by QR code or link", "zh", "只凭扫码或链接",
                "ja", "QR コードかリンクからのみ"));
    }

    @Bean
    StaticDictionary qbRewardMethodDictionary() {
        return StaticDictionary.define(RewardMethod.DICTIONARY, d -> d
            .item(RewardMethod.PLATFORM, "en", "Kudos paid by the platform", "zh", "平台支付学分",
                "ja", "プラットフォームがクドスを支払う")
            .item(RewardMethod.SPONSOR_CASH, "en", "Cash from the Sponsor", "zh", "发起方直接付现金",
                "ja", "主催者が現金で支払う")
            .item(RewardMethod.OFFLINE_REDEEM, "en", "In-store prize", "zh", "发起方线下兑付",
                "ja", "主催者の店頭で引き換え")
            .item(RewardMethod.DIGITAL_PRIZE, "en", "Digital prize (a code or link)", "zh", "电子奖品（兑换码或链接）",
                "ja", "デジタル賞品（コードまたはリンク）")
            .item(RewardMethod.CHANNEL, "en", "Given by the channel (a shop's discount code)", "zh",
                "由渠道发放（店铺的折扣码）", "ja", "チャネルが付与（ストアの割引コード）")
            .item(RewardMethod.NONE, "en", "None (a video)", "zh", "无（视频）", "ja", "なし（動画）"));
    }

    @Bean
    EntityDefinition qbSponsorRewardMethodsEntity() {
        return QbPublications.SPONSOR_METHODS_ENTITY;
    }

    /** Read by the administrators and the processes; written by {@code QB_SPONSOR_REWARD_METHODS_SET} only. */
    @Bean
    DatasetDefinition qbSponsorRewardMethodsDataset() {
        return defaultDataset(QbPublications.SPONSOR_METHODS, 10);
    }

    /** The sponsor's own setting (the wizard offers only the methods it allows); none means the platform's only. */
    @Bean
    DatasetDefinition qbSponsorOwnRewardMethodsDataset() {
        return DatasetDefinition.define(QbPublications.sponsorDataset(QbPublications.SPONSOR_METHODS), d -> d
            .targetEntityType(QbPublications.SPONSOR_METHODS)
            .permissions(QbPermissions.PUBLICATION_WRITE, QbPermissions.SPONSOR_VIEW_WRITE)
            .policy(p -> p.readOnly(true).allowTimeTravel(false))
            .storage(s -> s.driver("r2dbc-postgresql").connectionPoolRef(poolRef))
            .scope(s -> s.fromContext("userId", "actorId", RequestContext::actorId)));
    }

    @Bean
    ProcessDefinition<RewardMethodProcesses.SetInput, RewardMethodProcesses.SetOutput, ProcessContext>
        qbSponsorRewardMethodsSet() {
        return RewardMethodProcesses.set();
    }

    @Bean
    ApprovalSubject qbPublicationApprovalSubject() {
        return QbPublications.approvalSubject();
    }

    @Bean
    ProcessDefinition<PublicationProcesses.SaveInput, SaveOutput, ProcessContext> qbPublicationSave(
        MessageCatalog messages, JabizWebProperties web) {
        return PublicationProcesses.save(messages, FirstLaunchSwitches.appliesTo(web.environment()));
    }

    @Bean
    ProcessDefinition<PublicationProcesses.PublicationRef, PublicationOutput, ProcessContext> qbPublicationDelete() {
        return PublicationProcesses.delete();
    }

    /** S2: a channel's publisher publishes, pauses, resumes and ends (sub-processes of the channel's module). */
    @Bean
    ProcessDefinition<com.jabiz.quizbuks.channel.Channel.PublishInput,
        com.jabiz.quizbuks.channel.Channel.PublishOutput, ProcessContext> qbChannelPublish() {
        return ChannelPublishing.publish();
    }

    @Bean
    ProcessDefinition<com.jabiz.quizbuks.channel.Channel.MoveInput, com.jabiz.quizbuks.channel.Channel.MoveOutput,
        ProcessContext> qbChannelPublicationMove() {
        return ChannelPublishing.move();
    }

    @Bean
    ProcessDefinition<PublicationProcesses.CheckInput, SaveOutput, ProcessContext> qbPublicationCheck(
        MessageCatalog messages, JabizWebProperties web) {
        return PublicationProcesses.check(messages, FirstLaunchSwitches.appliesTo(web.environment()));
    }

    @Bean
    ProcessDefinition<PublicationProcesses.CopyInput, SaveOutput, ProcessContext> qbPublicationCopy(
        MessageCatalog messages, JabizWebProperties web) {
        return PublicationProcesses.copy(messages, FirstLaunchSwitches.appliesTo(web.environment()));
    }

    @Bean
    ProcessDefinition<PublicationProcesses.PublicationRef, PublicationPrepayments.CheckOutput, ProcessContext>
        qbPublicationFundsCheck() {
        return PublicationPrepayments.check();
    }

    @Bean
    ProcessDefinition<PublicationProcesses.PublicationRef, PublicationOutput, ProcessContext> qbPublicationSubmit(
        JabizWebProperties web) {
        return PublicationLifecycle.submit(FirstLaunchSwitches.appliesTo(web.environment()));
    }

    @Bean
    ProcessDefinition<PublicationLifecycle.PublicationRef, PublicationOutput, ProcessContext> qbPublicationWithdraw() {
        return PublicationLifecycle.withdraw();
    }

    @Bean
    ProcessDefinition<PublicationVersions.SwitchInput, PublicationOutput, ProcessContext> qbPublicationSwitchVersion() {
        return PublicationVersions.switchVersion();
    }

    @Bean
    ProcessDefinition<PublicationVersions.WithdrawInput, PublicationOutput, ProcessContext>
        qbPublicationSwitchWithdraw() {
        return PublicationVersions.withdraw();
    }

    @Bean
    ProcessDefinition<PublicationLifecycle.PublicationRef, PublicationOutput, ProcessContext> qbPublicationPause() {
        return PublicationLifecycle.pause();
    }

    @Bean
    ProcessDefinition<PublicationLifecycle.PublicationRef, PublicationOutput, ProcessContext> qbPublicationResume() {
        return PublicationLifecycle.resume();
    }

    @Bean
    ProcessDefinition<PublicationAdmin.AdminInput, PublicationOutput, ProcessContext> qbPublicationAdminPause() {
        return PublicationAdmin.pause();
    }

    @Bean
    ProcessDefinition<PublicationAdmin.AdminInput, PublicationOutput, ProcessContext> qbPublicationAdminResume() {
        return PublicationAdmin.resume();
    }

    @Bean
    ProcessDefinition<PublicationAdmin.AdminInput, PublicationOutput, ProcessContext> qbPublicationAdminEnd() {
        return PublicationAdmin.end();
    }

    @Bean
    ProcessDefinition<PublicationAdmin.BanPauseInput, PublicationOutput, ProcessContext> qbPublicationBanPause() {
        return PublicationAdmin.banPause();
    }

    @Bean
    ProcessDefinition<PublicationAdmin.BanPauseInput, PublicationOutput, ProcessContext> qbPublicationErasedEnd() {
        return PublicationAdmin.erasedEnd();
    }

    @Bean
    ProcessDefinition<PublicationAdmin.BanPauseInput, PublicationOutput, ProcessContext> qbPublicationTreeEnd() {
        return PublicationAdmin.treeEnd();
    }

    @Bean
    ProcessDefinition<PublicationLifecycle.ApprovalResultInput, PublicationOutput, ProcessContext>
        qbPublicationApprovalResult() {
        return APPROVAL_RESULT;
    }

    @Bean
    ProcessDefinition<PublicationLifecycle.PublicationRef, PublicationOutput, ProcessContext> qbPublicationAdvance() {
        return ADVANCE;
    }

    private static final ProcessDefinition<PublicationLifecycle.ApprovalResultInput, PublicationOutput,
        ProcessContext> APPROVAL_RESULT = PublicationLifecycle.approvalResult();

    private static final ProcessDefinition<PublicationLifecycle.PublicationRef, PublicationOutput, ProcessContext>
        ADVANCE = PublicationLifecycle.advance();

    /**
     * Every minute (D-Q4-7): every publication due by the scheduled time ({@code qb.system.publications-due}, from
     * the schedule) is moved on by {@code QB_PUBLICATION_ADVANCE}, each in a transaction of its own (Q5b; platform
     * decision D42), at most {@code maxItems} by due time per run. A run finds everything due, so the minutes missed
     * while down are made up; an item that fails is left alone and tried again with back-off, one whose lock is held
     * waits for the next minute (busy). Neither holds up the others.
     *
     * @param maxItems publications one run moves on ({@code quizbuks.publication-tick.max-items}, default
     *                 {@link PublishingLimits#TICK_BATCH})
     */
    @Bean
    ProcessDefinition<VideoPublications.SaveInput, VideoPublications.VideoSaveOutput, ProcessContext>
        qbVideoPublicationSave(MessageCatalog messages) {
        return VideoPublications.save(messages);
    }

    @Bean
    ProcessDefinition<VideoQuestions.Input, VideoQuestions.Output, ProcessContext> qbVideoPublicationAddQuestions() {
        return VideoQuestions.add();
    }

    @Bean
    ProcessDefinition<VideoPublications.EndInput, PublicationOutput, ProcessContext> qbPublicationEnd() {
        return VideoPublications.end();
    }

    @Bean
    ProcessDefinition<VideoPublications.EndInput, PublicationOutput, ProcessContext> qbPublicationViewsEnd() {
        return VideoPublications.viewsEnd();
    }

    /**
     * Q127: every minute, each video publication on whose viewers reached the takers planned
     * ({@code qb.system.video-ends}) is ended by {@code QB_PUBLICATION_VIEWS_END}, each in a transaction of its own.
     */
    @Bean
    JobDefinition<VideoPublications.EndInput> qbVideoEndsJob(
        ProcessDefinition<VideoPublications.EndInput, PublicationOutput, ProcessContext> qbPublicationViewsEnd,
        @Value("${quizbuks.video-ends.max-items:" + PublishingLimits.TICK_BATCH + "}") int maxItems) {
        return JobDefinition.forEach(VideoPublications.ENDS_JOB, "30 * * * * *", ZoneOffset.UTC,
                JobItems.template(VideoPublications.ENDS_TEMPLATE, scheduledTime -> Map.of(), "publicationId"),
                qbPublicationViewsEnd, (scheduledTime, row) -> new VideoPublications.EndInput(
                    UUID.fromString(String.valueOf(row.get("publicationId")))))
            .maxItems(maxItems);
    }

    @Bean
    JobDefinition<PublicationLifecycle.PublicationRef> qbPublicationTickJob(
        @Value("${quizbuks.publication-tick.max-items:" + PublishingLimits.TICK_BATCH + "}") int maxItems) {
        return JobDefinition.forEach(PublicationLifecycle.TICK_JOB, "0 * * * * *", ZoneOffset.UTC,
                JobItems.template(PublicationLifecycle.DUE_TEMPLATE, scheduledTime -> Map.of("at", scheduledTime),
                    "publicationId"),
                ADVANCE, (scheduledTime, row) -> new PublicationLifecycle.PublicationRef(
                    UUID.fromString(String.valueOf(row.get("publicationId")))))
            .maxItems(maxItems);
    }

    @Bean
    EventSubscription<PublicationLifecycle.ApprovalResultInput> qbPublicationApprovedSubscription() {
        return EventSubscription.of("qb.publication-approved", ApprovalProcesses.APPROVED_EVENT, APPROVAL_RESULT,
            PublicationLifecycle::resultInput);
    }

    @Bean
    EventSubscription<PublicationLifecycle.ApprovalResultInput> qbPublicationRejectedSubscription() {
        return EventSubscription.of("qb.publication-rejected", ApprovalProcesses.REJECTED_EVENT, APPROVAL_RESULT,
            PublicationLifecycle::resultInput);
    }
}
