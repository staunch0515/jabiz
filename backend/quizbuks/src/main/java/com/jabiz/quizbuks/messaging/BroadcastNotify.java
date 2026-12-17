package com.jabiz.quizbuks.messaging;

import com.jabiz.entity.EntityDefinition;
import com.jabiz.entity.TemporalRole;
import com.jabiz.mail.MailCategory;
import com.jabiz.mail.MailRecipient;
import com.jabiz.mail.MailTemplate;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.push.PushTemplate;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.identity.QbAccounts;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.mail.SendMail;
import com.jabiz.runtime.process.steps.QueryEntities;
import com.jabiz.runtime.push.SendPush;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/**
 * Board ㉚ (T2): a taker's push notification and mail of a Sponsor's notice ({@value #SPONSOR_NEWS_NAME}, "答过的发起方")
 * and of the platform's announcements and promotions ({@value #PLATFORM_NEWS_NAME}, "平台消息"). As the board draws them,
 * every cell but the Sponsor's push is off until the taker turns it on (platform decision D90: {@code offByDefault});
 * the platform decides at delivery, so nothing here reads the preferences.
 * <p>
 * The notice itself stays one frozen row of the feed, matched when the inbox is read (Q7c). The job {@value #JOB}
 * selects, every minute, the takers a notice sent in the last day reaches and who were not told yet
 * ({@value #DUE_TEMPLATE}): a Sponsor's notice reaches its audience among the takers who answered one of that Sponsor's
 * publications; an announcement or a promotion (never a system message) its audience, a promotion not those who turned
 * promotions off. Each taker is told by {@value #NOTIFY} in a transaction of its own (decision D42), which records the
 * pair in {@code qb_broadcast_notified} (unique) before sending, so a taker is told of a notice once.
 * <p>
 * Neither text carries the notice's words (the Sponsor's plain text, in several languages): the push names the Sponsor,
 * the mail leads to the inbox.
 */
public final class BroadcastNotify {

    public static final String NOTIFIED = "QbBroadcastNotified";
    public static final String NOTIFY = "QB_BROADCAST_NOTIFY";
    public static final String JOB = "qb.broadcast-notify";
    public static final String DUE_TEMPLATE = "qb.system.broadcast-notify-due";
    /** At most this many takers a run; the next minute's run takes the rest. */
    public static final int BATCH = 2_000;

    static final String SPONSOR_NEWS_NAME = "qb.sponsor-news";
    static final String PLATFORM_NEWS_NAME = "qb.platform-news";
    /** What {@link NotifyInput#kind} names. */
    public static final String KIND_SPONSOR = "SPONSOR";
    public static final String KIND_PLATFORM = "PLATFORM";

    public static final MailTemplate SPONSOR_NEWS_MAIL = MailTemplate.define(SPONSOR_NEWS_NAME, t -> t
        .category(MailCategory.NOTIFICATION).param("sponsor").entries("app").offByDefault()
        .sample("sponsor", "云岭茶舍"));
    public static final MailTemplate PLATFORM_NEWS_MAIL = MailTemplate.define(PLATFORM_NEWS_NAME, t -> t
        .category(MailCategory.NOTIFICATION).entries("app").offByDefault());
    public static final PushTemplate SPONSOR_NEWS_PUSH = PushTemplate.define(SPONSOR_NEWS_NAME, t -> t
        .param("sponsor").entries("app"));
    public static final PushTemplate PLATFORM_NEWS_PUSH = PushTemplate.define(PLATFORM_NEWS_NAME, t -> t
        .entries("app").offByDefault());

    /** The page a tap opens: the inbox, where the notice is. */
    static final String LINK = "inbox";

    /** Who was told of which notice: one row per pair, written before the push and the mail. */
    public static final EntityDefinition NOTIFIED_ENTITY = EntityDefinition.define(NOTIFIED, eb -> {
        eb.physicalTable("qb_broadcast_notified");
        eb.primaryKey("notifiedId");
        eb.field("notifiedId", f -> f.physicalColumn("notified_id").immutable(true).required(true).generated(true)
            .asSemanticIdentity("urn:jabiz:entity:quizbuks:broadcast-notified"));
        eb.field("broadcastId", f -> f.physicalColumn("broadcast_id").immutable(true).required(true)
            .asReference(QbInbox.BROADCAST));
        eb.field("userId", f -> f.physicalColumn("user_id").immutable(true).required(true)
            .asText(QbInbox.USER_ID_LENGTH));
        eb.field("notifiedAt", f -> f.physicalColumn("notified_at").immutable(true).required(true)
            .asTemporal(TemporalRole.EVENT_TIME));
        eb.field("version", f -> f.physicalColumn("version").asVersion());
        eb.unique("uk_qb_broadcast_notified", "broadcastId", "userId");
        eb.listView("default", lv -> lv
            .columns("broadcastId", "userId", "notifiedAt")
            .filters("broadcastId", "userId")
            .sorts("notifiedAt")
            .defaultSort("notifiedAt", false));
    });

    /**
     * @param broadcastId the notice
     * @param userId      the taker
     * @param kind        {@value #KIND_SPONSOR} or {@value #KIND_PLATFORM}, as the selection found it
     */
    public record NotifyInput(@NotNull UUID broadcastId, @NotBlank String userId, @NotBlank String kind) {}

    public record NotifyOutput(boolean sent) {}

    private static final String INPUT = "notify.input";
    private static final String FEED = "notify.feed";
    private static final String DONE = "notify.done";
    private static final String STATE = "notify.state";
    private static final String SPONSOR = "notify.sponsor";
    private static final String SEND = "notify.send";
    private static final String USER = "notify.user";

    /** What to send, once decided. */
    private record Send(String kind, String userId, String sponsor) {}

    public static ProcessDefinition<NotifyInput, NotifyOutput, ProcessContext> notifyProcess() {
        return ProcessDefinition.define(NOTIFY, 1, NotifyInput.class, NotifyOutput.class, ProcessContext.class,
            pb -> pb
                .description("Tells one taker of a Sponsor's notice or the platform's announcement, by push and mail.")
                .permissions(QbPermissions.MESSAGING_SYSTEM)
                .internal()
                .contextFactory((start, input) -> {
                    ProcessContext ctx = new ProcessContext(start);
                    ctx.put(INPUT, input);
                    return ctx;
                })
                .outputMapper(ctx -> new NotifyOutput(ctx.contains(SEND)))
                .step("Load the notice, the record and the taker's state", QueryEntities.<ProcessContext>all(
                    QueryEntities.query(QbInbox.defaultDataset(QbInbox.FEED),
                        ctx -> MessageProcesses.byId("broadcastId", input(ctx).broadcastId()), FEED),
                    QueryEntities.query(QbInbox.defaultDataset(NOTIFIED), ctx -> EntityQuery.builder()
                        .where(new QueryPredicate.And(List.of(
                            new QueryPredicate.Eq("broadcastId", input(ctx).broadcastId()),
                            new QueryPredicate.Eq("userId", input(ctx).userId()))))
                        .limit(1).build(), DONE),
                    QueryEntities.query(QbInbox.defaultDataset(QbInbox.STATE),
                        ctx -> MessageProcesses.byId("userId", input(ctx).userId()), STATE)))
                // With the taker's language, which the push and the mail are written in (one statement).
                .step("Load the Sponsor's name", QueryEntities.<ProcessContext>all(
                    QueryEntities.query(QbAccounts.defaultDataset(QbAccounts.SPONSOR), ctx -> {
                        EntityInstance feed = MessageProcesses.first(ctx, FEED);
                        Object sender = feed != null && QbInbox.SENDER_SPONSOR.equals(feed.get("senderKind"))
                            ? feed.get("senderId") : null;
                        return MessageProcesses.byId("userId", sender);
                    }, SPONSOR),
                    QueryEntities.query(com.jabiz.runtime.security.SecurityEntities.USER_DATASET,
                        ctx -> MessageProcesses.byId("userId", UUID.fromString(input(ctx).userId())), USER)))
                .compute("Decide and record", (metadata, ctx) -> decide(ctx))
                .step("Push a Sponsor's notice", SendPush.<ProcessContext>when(ctx -> sending(ctx, KIND_SPONSOR),
                    SPONSOR_NEWS_PUSH, ctx -> send(ctx).userId(), Map.of("sponsor", ctx -> send(ctx).sponsor()),
                    ctx -> LINK))
                .step("Push the platform's news", SendPush.<ProcessContext>when(ctx -> sending(ctx, KIND_PLATFORM),
                    PLATFORM_NEWS_PUSH, ctx -> send(ctx).userId(), Map.of(), ctx -> LINK))
                .step("Mail a Sponsor's notice", SendMail.<ProcessContext>when(ctx -> sending(ctx, KIND_SPONSOR),
                    SPONSOR_NEWS_MAIL, ctx -> MailRecipient.user(send(ctx).userId()),
                    Map.of("sponsor", ctx -> send(ctx).sponsor())))
                .step("Mail the platform's news", SendMail.<ProcessContext>when(ctx -> sending(ctx, KIND_PLATFORM),
                    PLATFORM_NEWS_MAIL, ctx -> MailRecipient.user(send(ctx).userId()), Map.of())));
    }

    /**
     * Tells the taker only of a notice still live in the app's inbox, of the kind selected, once; a promotion not after
     * the taker turned promotions off meanwhile. The selection's other conditions (whom the notice reaches) are not
     * read again: a minute later the notice would still have reached them.
     */
    static void decide(ProcessContext ctx) {
        NotifyInput input = input(ctx);
        EntityInstance feed = MessageProcesses.first(ctx, FEED);
        if (feed == null || MessageProcesses.first(ctx, DONE) != null
            || !Boolean.TRUE.equals(feed.get("live")) || !QbInbox.AUDIENCE_APP.equals(feed.get("audience"))) {
            return;
        }
        String kind = kindOf(feed.get("senderKind"), feed.get("type"));
        if (kind == null || !kind.equals(input.kind())) {
            return;
        }
        EntityInstance state = MessageProcesses.first(ctx, STATE);
        if (QbInbox.BROADCAST_PROMO.equals(feed.get("type")) && state != null
            && Boolean.TRUE.equals(state.get("promoOff"))) {
            return;
        }
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("broadcastId", input.broadcastId());
        row.put("userId", input.userId());
        row.put("notifiedAt", ctx.opTime());
        ctx.changes().insert(NOTIFIED, row);
        EntityInstance sponsor = MessageProcesses.first(ctx, SPONSOR);
        // The company in the taker's language, else as the Sponsor wrote it (2026-12-16, every text a Taker sees).
        EntityInstance user = MessageProcesses.first(ctx, USER);
        Object locale = user == null ? null : user.get("locale");
        String reader = locale == null || locale.toString().isBlank() ? null
            : java.util.Locale.forLanguageTag(locale.toString()).getLanguage();
        ctx.put(SEND, new Send(kind, input.userId(), sponsor == null ? ""
            : Objects.toString(com.jabiz.quizbuks.identity.CompanyNames.shown(sponsor.get("company"),
                sponsor.get("companyTranslations"), sponsor.get("companyUntranslated"), reader), "")));
    }

    /**
     * Which of the two a notice is: a Sponsor's, or the platform's announcement or promotion; null for what neither
     * tells of (the platform's system messages).
     */
    static String kindOf(Object senderKind, Object type) {
        if (QbInbox.SENDER_SPONSOR.equals(senderKind)) {
            return KIND_SPONSOR;
        }
        return QbInbox.BROADCAST_NOTICE.equals(type) || QbInbox.BROADCAST_PROMO.equals(type) ? KIND_PLATFORM : null;
    }

    private static boolean sending(ProcessContext ctx, String kind) {
        return ctx.contains(SEND) && kind.equals(send(ctx).kind());
    }

    private static Send send(ProcessContext ctx) {
        return ctx.get(SEND, Send.class);
    }

    private static NotifyInput input(ProcessContext ctx) {
        return ctx.get(INPUT, NotifyInput.class);
    }

    private BroadcastNotify() {}
}
