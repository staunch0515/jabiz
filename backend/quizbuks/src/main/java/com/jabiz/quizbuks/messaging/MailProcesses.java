package com.jabiz.quizbuks.messaging;

import com.jabiz.event.DomainEvent;
import com.jabiz.i18n.MessageCatalog;
import com.jabiz.mail.MailRecipient;
import com.jabiz.mail.MailTemplate;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.process.ProcessDefinitionBuilder;
import com.jabiz.process.StepSpec;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.publishing.PublicationLanguages;
import com.jabiz.quizbuks.publishing.PublisherKind;
import com.jabiz.quizbuks.identity.BanRules;
import com.jabiz.quizbuks.identity.QbAccounts;
import com.jabiz.quizbuks.publishing.PublicationAdmin;
import com.jabiz.quizbuks.publishing.PublicationNotices;
import com.jabiz.quizbuks.publishing.PublicationStatus;
import com.jabiz.quizbuks.publishing.QbPublications;
import com.jabiz.quizbuks.wallet.PayoutAccountStatus;
import com.jabiz.quizbuks.wallet.QbPayouts;
import com.jabiz.quizbuks.wallet.QbTopUps;
import com.jabiz.quizbuks.wallet.TopUpTargets;
import com.jabiz.quizbuks.wallet.QbWallets;
import com.jabiz.quizbuks.wallet.TransferRules;
import com.jabiz.quizbuks.wallet.TransferStatus;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.mail.SendMail;
import com.jabiz.runtime.process.steps.HoldLock;
import com.jabiz.runtime.process.steps.QueryEntities;
import com.jabiz.runtime.security.SecurityEntities;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;

/**
 * The processes that mail QuizBuks's events (Q7a, docs/quizbuks/plans/Q7-messages-legal.md D-Q7-1, D-Q7-2): each is
 * the consumer of one or two events (or the item of a job), {@code internal()} (platform decision D41: only the system
 * runs it), with the permission {@value QbPermissions#MESSAGING_SYSTEM} that no role holds. Each reads the record the
 * event names (never the event's own figures, which only point at it) and checks that what the mail says still holds,
 * reads the recipient's address and language, and sends through the platform's {@link SendMail}: in the consumer's
 * transaction, so the mail is recorded once per event; delivery and unsubscribing are the platform's (a notification
 * the recipient turned off is recorded as skipped, mail switched off by {@code jabiz.mail.enabled} likewise).
 *
 * <ul>
 *   <li>{@value #TRANSFER}: {@code qb.transfer.sent} and {@code qb.transfer.failed}, to the taker, while the transfer
 *       is still so;</li>
 *   <li>{@value #PAYOUT_ACCOUNT}: {@code qb.payout-account.restricted}, to the taker while the account is still held
 *       back, at most once per user in {@link NotificationMails#NOTICE_INTERVAL};</li>
 *   <li>{@value #TOPUP}: {@code qb.topup.paid}, to the sponsor;</li>
 *   <li>{@value #PUBLICATION}: {@code qb.publication.status}, to the sponsor, the template by the kind of move; short
 *       of funds at most once per sponsor per {@link NotificationMails#NOTICE_INTERVAL}, naming every publication
 *       still short, one that comes sooner deferred (the notice is marked pending) to {@value #FUNDS_SHORT_DUE}; no
 *       "ended" for a publication an administrator took down or a banned sponsor;</li>
 *   <li>{@value #FUNDS_SHORT_DUE}: the item of the hourly job {@value #FUNDS_SHORT_JOB}, a sponsor whose deferred
 *       short-of-funds mail is due: sent when a publication is still short, otherwise only the mark cleared.</li>
 * </ul>
 * The throttled mail is kept in {@link QbMessaging#NOTICE} under the recipient's {@link QbMessaging#noticeLock}: never
 * a publication's lock, and no answering or payment process takes it. Nothing is sent to a user without an address,
 * for an event older than {@link NotificationMails#MAX_AGE} (transactional mail: {@link
 * NotificationMails#TRANSACTIONAL_MAX_AGE}), or for a record that is not there: the process ends without a mail and
 * without failing (a failing consumer would be retried for ever). Texts that depend on the language (why a transfer
 * failed, a publication ended, when it starts) are taken from the messages in the recipient's language, the one the
 * platform renders the mail in.
 */
public final class MailProcesses {

    public static final String TRANSFER = "QB_MAIL_TRANSFER";
    public static final String PAYOUT_ACCOUNT = "QB_MAIL_PAYOUT_ACCOUNT";
    public static final String TOPUP = "QB_MAIL_TOPUP";
    public static final String PUBLICATION = "QB_PUBLICATION_NOTIFY";
    public static final String FUNDS_SHORT_DUE = "QB_MAIL_FUNDS_SHORT_DUE";

    public static final String TRANSFER_SENT_CONSUMER = "qb.mail-transfer-sent";
    public static final String TRANSFER_FAILED_CONSUMER = "qb.mail-transfer-failed";
    public static final String PAYOUT_RESTRICTED_CONSUMER = "qb.mail-payout-restricted";
    public static final String TOPUP_PAID_CONSUMER = "qb.mail-topup-paid";
    /** Q87: the platform fee invoices, issued and overdue. */
    public static final String FEE_INVOICE = "QB_MAIL_FEE_INVOICE";
    public static final String FEE_INVOICE_ISSUED_CONSUMER = "qb.mail-fee-invoice-issued";
    public static final String FEE_INVOICE_OVERDUE_CONSUMER = "qb.mail-fee-invoice-overdue";
    public static final String PUBLICATION_CONSUMER = "qb.publication-notify";
    /** F-M2: a sponsor's platform fee Kudos expire soon. */
    public static final String FEE_AUTO_PAID = "QB_MAIL_FEE_AUTO_PAID";
    public static final String FEE_AUTO_PAID_CONSUMER = "qb.mail-fee-auto-paid";
    /** The mail of the invoices paid from the account, one a sponsor and window ({@value #FEE_PAID_NOTICE}'s row). */
    public static final String FEE_PAID_DUE = "QB_MAIL_FEE_PAID_DUE";
    public static final String FEE_PAID_JOB = "qb.mail-fee-paid-due";
    public static final String FEE_PAID_DUE_TEMPLATE = "qb.system.mail-fee-paid-due";
    public static final String FEE_PAID_NOTICE = "FEE_AUTO_PAID";
    public static final String FEE_INVOICE_VOIDED = "QB_MAIL_FEE_INVOICE_VOIDED";
    public static final String FEE_INVOICE_VOIDED_CONSUMER = "qb.mail-fee-invoice-voided";
    public static final String FEE_CREDIT = "QB_MAIL_FEE_CREDIT";
    public static final String FEE_CREDIT_EXPIRING_CONSUMER = "qb.mail-fee-credit-expiring";
    /** Q125: the operator opened a Sponsor's reward method or feature, or sent the application back. */
    public static final String SPONSOR_FEATURE = "QB_MAIL_SPONSOR_FEATURE";
    public static final String SPONSOR_FEATURE_CONSUMER = "qb.mail-sponsor-feature";

    /** The hourly per-sponsor job that sends the deferred short-of-funds mail once their window has passed. */
    public static final String FUNDS_SHORT_JOB = "qb.mail-funds-short-due";
    /** The sponsors whose deferred short-of-funds mail is due by a time. */
    public static final String FUNDS_SHORT_DUE_TEMPLATE = "qb.system.mail-funds-short-due";

    /** The two outcomes of a transfer that are mailed. */
    public static final String SENT = "SENT";
    public static final String FAILED = "FAILED";

    /** Q119v (R2): the two "something waits for you" mails of a Sponsor, and the job of the deferred ones. */
    public static final String PRIZE_CLAIM = "QB_MAIL_PRIZE_CLAIM";
    public static final String CONVERSATION = "QB_MAIL_CONVERSATION";
    public static final String WAITING_DUE = "QB_MAIL_WAITING_DUE";
    public static final String PRIZE_CLAIM_CONSUMER = "qb.mail-prize-claim";
    public static final String CONVERSATION_CONSUMER = "qb.mail-conversation";
    public static final String WAITING_JOB = "qb.mail-waiting-due";
    public static final String WAITING_DUE_TEMPLATE = "qb.system.mail-waiting-due";
    public static final String PRIZE_CLAIM_NOTICE = "PRIZE_CLAIM";
    public static final String CONVERSATION_NOTICE = "CONVERSATION";

    /** The kinds of throttled notice ({@link QbMessaging#NOTICE}'s {@code kind}). */
    public static final String FUNDS_SHORT_NOTICE = PublicationNotices.FUNDS_SHORT;
    public static final String PAYOUT_NOTICE = "PAYOUT_ACTION_NEEDED";

    /**
     * @param kind       {@value #SENT} or {@value #FAILED}
     * @param occurredAt when the event was published
     */
    public record TransferMailInput(@NotBlank String transferId, @NotBlank String kind, @NotNull Instant occurredAt) {}

    public record PayoutMailInput(@NotBlank String userId, @NotNull Instant occurredAt) {}

    public record TopUpMailInput(@NotBlank String topUpId, @NotNull Instant occurredAt) {}

    /** @param reminder which reminder of an overdue invoice (1 – 3); null for an invoice issued */
    public record FeeInvoiceMailInput(@NotBlank String invoiceId, @NotNull Instant occurredAt, Integer reminder) {}

    /**
     * @param transactionIds the payments the automatic payment made (what is said is read from them again)
     * @param invoiceIds     the invoices they were of
     */
    /** @param invoiceId the invoice voided (the amounts are read again) */
    public record FeeVoidedMailInput(@NotBlank String invoiceId, @NotNull java.time.Instant occurredAt) {
    }

    /** An invoice was paid from the account (the event of {@code FeeAutoPay.PAID_EVENT}): the sponsor, and when. */
    public record FeeAutoPaidMailInput(@NotBlank String sponsorId, @NotNull Instant occurredAt) {}

    /** The input of {@value #FEE_PAID_DUE}: the sponsor and the instant up to which their payments are told. */
    public record FeePaidDueInput(@NotBlank @Size(max = 128) String sponsorId, @NotNull Instant cut) {}

    /**
     * The payload of {@code qb.fee-credit.expiring} (F-M2), and when it was published.
     *
     * @param amount    what is left of the lots expiring, in yen
     * @param count     how many lots
     * @param expiresAt when the first of them expires
     */
    /** Q125: an application decided; the row is read again (the event only names it). */
    /**
     * @param change            {@code CASH_LIMIT} for a change of open cash's limit (Q125b2), empty or none otherwise
     * @param previousCashLimit the limit in force before the decision (empty: none)
     */
    public record SponsorFeatureMailInput(@NotBlank String featureRowId, String change, String previousCashLimit,
        @NotNull Instant occurredAt) {}

    public record FeeCreditMailInput(@NotBlank String sponsorId, @NotBlank String amount, @NotNull Integer count,
        @NotBlank String expiresAt, String inAiCredit, @NotNull Instant occurredAt) {}

    /**
     * The payload of {@link PublicationNotices#EVENT}, and when it was published. The publisher is not validated: an
     * event of another publisher kind, or one from before S0 without a publisher, mails nobody rather than fail.
     */
    public record PublicationMailInput(@NotBlank String publicationId, String publisherKind, String publisherId,
        @NotBlank String kind, String reason, String name, String startAt, @NotNull Instant occurredAt) {}

    /** The input of {@value #FUNDS_SHORT_DUE}: the sponsor, from the job's template. */
    public record SponsorRef(@NotBlank @Size(max = 128) String sponsorId) {}

    /** Q119v: {@code qb.redemption.claimed}: the redemption claimed, and when. */
    public record PrizeClaimMailInput(@NotBlank String redemptionId, @NotNull Instant occurredAt) {}

    /** Q119v: {@link com.jabiz.quizbuks.conversation.QbConversations#OPENED_EVENT}: the conversation, and when. */
    public record ConversationMailInput(@NotBlank String conversationId, @NotNull Instant occurredAt) {}

    /**
     * The input of {@value #WAITING_DUE}: the Sponsor and the kind of the deferred mail ({@value #PRIZE_CLAIM_NOTICE}
     * or {@value #CONVERSATION_NOTICE}), from the job's template.
     */
    public record WaitingDueInput(@NotBlank @Size(max = 128) String sponsorId, @NotBlank @Size(max = 30) String kind) {}

    /** @param template the template mailed; null when none was */
    public record MailOutput(String template) {}

    static final String INPUT = "input";
    static final String OCCURRED = "occurredAt";
    static final String RECORD = "record";
    static final String USER = "user";
    static final String WALLET = "wallet";
    static final String COUNTER = "counter";
    static final String CARD = "card";
    static final String BAN = "ban";
    static final String NOTICE = "notice";
    /** The template to send and its parameters, once decided. */
    static final String SEND = "send";
    static final String PARAMS = "params";
    static final String LOCALE = "locale";

    /** At most this many publications are named in one short-of-funds mail; more are shown as "…". */
    static final int MAX_LISTED = 10;

    private MailProcesses() {}

    // ---- transfers -------------------------------------------------------------------------------------------------

    public static ProcessDefinition<TransferMailInput, MailOutput, ProcessContext> transfer(MessageCatalog messages) {
        return define(TRANSFER, "Mails a taker that their transfer was sent or failed.", TransferMailInput.class,
            TransferMailInput::occurredAt, pb -> pb
                .step("Load the transfer", QueryEntities.<ProcessContext>of(
                    QbPayouts.defaultDataset(QbPayouts.TRANSFER), ctx -> byId("transferId",
                        input(ctx, TransferMailInput.class).transferId()), RECORD))
                .step("Load the taker", loadUser(ctx -> record(ctx) == null ? null : record(ctx).get("userId"))),
            ctx -> {
                EntityInstance transfer = record(ctx);
                if (transfer == null) {
                    return;
                }
                String kind = input(ctx, TransferMailInput.class).kind();
                Map<String, Object> params = new LinkedHashMap<>();
                params.put("amount", MailValues.amount(transfer.get("amount")));
                // Only what is still true: after a long backlog the transfer may have been reversed since.
                if (SENT.equals(kind) && TransferStatus.SENT.equals(transfer.get("status"))) {
                    params.put("fee", MailValues.amount(transfer.get("fee")));
                    params.put("net", MailValues.amount(transfer.get("net")));
                    decide(ctx, NotificationMails.TRANSFER_SENT, params);
                } else if (FAILED.equals(kind) && TransferStatus.FAILED.equals(transfer.get("status"))) {
                    // Whether the taker can do something about it, never Stripe's own words (D-Q7-1).
                    String reason = TransferRules.ACCOUNT_FAILURES.contains(transfer.get("failureCode"))
                        ? "ACCOUNT" : "OTHER";
                    params.put("reason", text(messages, ctx, "qb.mail.transfer-failure." + reason));
                    decide(ctx, NotificationMails.TRANSFER_FAILED, params);
                }
            }, messages, NotificationMails.TRANSFER_SENT, NotificationMails.TRANSFER_FAILED);
    }

    static TransferMailInput transferInput(DomainEvent event, String kind) {
        return new TransferMailInput(text(event, "transferId"), kind, event.createdTime());
    }

    // ---- payout accounts -------------------------------------------------------------------------------------------

    public static ProcessDefinition<PayoutMailInput, MailOutput, ProcessContext> payoutAccount(
        MessageCatalog messages) {
        return define(PAYOUT_ACCOUNT, "Mails a taker that Stripe needs more from them to pay out.",
            PayoutMailInput.class, PayoutMailInput::occurredAt, pb -> pb
                .step("Lock the taker's notices", HoldLock.<ProcessContext>exclusive(
                    ctx -> QbMessaging.noticeLock(input(ctx, PayoutMailInput.class).userId())))
                .step("Load the last notice", loadNotice(ctx -> input(ctx, PayoutMailInput.class).userId(),
                    PAYOUT_NOTICE))
                .step("Load the payout account", QueryEntities.<ProcessContext>of(
                    QbPayouts.defaultDataset(QbPayouts.ACCOUNT), ctx -> byId("userId",
                        input(ctx, PayoutMailInput.class).userId()), RECORD))
                .step("Load the taker", loadUser(ctx -> record(ctx) == null ? null : record(ctx).get("userId"))),
            ctx -> {
                EntityInstance account = record(ctx);
                // Only while Stripe still holds it back: the taker may have given the details meanwhile. An account
                // that flips between enabled and held back is mailed at most once a day: the first mail says it all.
                if (account == null || !PayoutAccountStatus.RESTRICTED.equals(account.get("status"))
                    || !addressed(ctx) || withinWindow(ctx)) {
                    return;
                }
                sent(ctx, String.valueOf((Object) account.get("userId")), PAYOUT_NOTICE);
                decide(ctx, NotificationMails.PAYOUT_ACTION_NEEDED, Map.of());
            }, messages, NotificationMails.PAYOUT_ACTION_NEEDED);
    }

    static PayoutMailInput payoutInput(DomainEvent event) {
        return new PayoutMailInput(text(event, "userId"), event.createdTime());
    }

    // ---- top-ups ---------------------------------------------------------------------------------------------------

    public static ProcessDefinition<TopUpMailInput, MailOutput, ProcessContext> topUp(MessageCatalog messages) {
        return define(TOPUP, "Mails a sponsor that their top-up is on their wallet.", TopUpMailInput.class,
            TopUpMailInput::occurredAt, pb -> pb
                .step("Load the top-up", QueryEntities.<ProcessContext>of(QbTopUps.defaultDataset(QbTopUps.TOPUP),
                    ctx -> byId("topUpId", input(ctx, TopUpMailInput.class).topUpId()), RECORD))
                .step("Load the sponsor", loadUser(ctx -> record(ctx) == null ? null
                    : record(ctx).get("sponsorId"))),
            ctx -> {
                EntityInstance topUp = record(ctx);
                if (topUp != null && topUp.get("paidAt") != null) {
                    // Kudos granted by hand (Q18b) are no payment received; money into the cash account (Q87) is no Kudos.
                    decide(ctx, QbTopUps.GRANT.equals(topUp.get("manualKind")) ? NotificationMails.TOPUP_GRANTED
                        : TopUpTargets.CASH.equals(topUp.get("target")) ? NotificationMails.TOPUP_PAID_CASH
                        : NotificationMails.TOPUP_PAID, Map.of("amount", MailValues.amount(topUp.get("amount"))));
                }
            }, messages, NotificationMails.TOPUP_PAID, NotificationMails.TOPUP_PAID_CASH, NotificationMails.TOPUP_GRANTED);
    }

    static TopUpMailInput topUpInput(DomainEvent event) {
        return new TopUpMailInput(text(event, "topUpId"), event.createdTime());
    }

    // ---- platform fee invoices (Q87) ---------------------------------------------------------------------------------

    public static ProcessDefinition<FeeInvoiceMailInput, MailOutput, ProcessContext> feeInvoice(
        MessageCatalog messages) {
        return define(FEE_INVOICE, "Mails a sponsor their platform fee invoice, or a reminder of one overdue.",
            FeeInvoiceMailInput.class, FeeInvoiceMailInput::occurredAt, pb -> pb
                .step("Load the invoice", QueryEntities.<ProcessContext>of(
                    com.jabiz.quizbuks.fee.QbFees.defaultDataset(com.jabiz.quizbuks.fee.QbFees.INVOICE),
                    ctx -> byId("invoiceId", input(ctx, FeeInvoiceMailInput.class).invoiceId()), RECORD))
                .step("Load the sponsor", loadUser(ctx -> record(ctx) == null ? null
                    : record(ctx).get("sponsorId"))),
            ctx -> {
                EntityInstance invoice = record(ctx);
                boolean reminder = input(ctx, FeeInvoiceMailInput.class).reminder() != null;
                // A paid or voided invoice needs no mail; an issued one that is paid already (prepaid, covered) neither.
                if (invoice != null && com.jabiz.quizbuks.fee.QbFees.UNPAID.contains(
                    String.valueOf((Object) invoice.get("status")))) {
                    decide(ctx, reminder ? NotificationMails.FEE_INVOICE_OVERDUE : NotificationMails.FEE_INVOICE_ISSUED,
                        Map.of("invoiceNo", String.valueOf((Object) invoice.get("invoiceNo")),
                            // What is still owed (F-M1: an invoice may be paid in part).
                            // F-M7: less what credit notes paid of it (QbFees.owed, the one definition).
                            "total", MailValues.amount(com.jabiz.quizbuks.fee.QbFees.owed(invoice)),
                            "dueOn", String.valueOf((Object) invoice.get("dueOn"))));
                }
            }, messages, NotificationMails.FEE_INVOICE_ISSUED, NotificationMails.FEE_INVOICE_OVERDUE);
    }

    static FeeInvoiceMailInput feeInvoiceIssuedInput(DomainEvent event) {
        return new FeeInvoiceMailInput(text(event, "invoiceId"), event.createdTime(), null);
    }

    static FeeInvoiceMailInput feeInvoiceOverdueInput(DomainEvent event) {
        Object reminder = event.payload().get("reminder");
        return new FeeInvoiceMailInput(text(event, "invoiceId"), event.createdTime(),
            reminder == null ? 1 : Integer.valueOf(String.valueOf(reminder)));
    }

    // ---- platform fee invoices paid from the account (F-M13b, c) ----------------------------------------------------

    static final String PAID_PAYMENTS = "paidPayments";
    static final String PAID_INVOICES = "paidInvoices";
    static final String PAID_LATER = "paidLater";

    /**
     * Every payment publishes an event in its own transaction; this consumer only marks the sponsor's notice
     * {@value #FEE_PAID_NOTICE} pending (a new row starts just before the payment, so the payment is inside the
     * first window). The mail is {@value #FEE_PAID_DUE}'s: one a sponsor and window, listing everything paid since the
     * last mail, so a chain of runs, a job and an event chain at once, or an event delivered twice, tell each payment
     * once. The notice's lock is the sponsor's notices' (the payment holds the wallet's, never this one).
     */
    public static ProcessDefinition<FeeAutoPaidMailInput, MailOutput, ProcessContext> feeAutoPaid(
        MessageCatalog messages, Duration grace) {
        return define(FEE_AUTO_PAID, "Marks that a sponsor has platform fee invoices paid from their account to be told.",
            FeeAutoPaidMailInput.class, input -> null, pb -> pb
                .step("Lock the sponsor's notices", HoldLock.<ProcessContext>exclusive(
                    ctx -> QbMessaging.noticeLock(input(ctx, FeeAutoPaidMailInput.class).sponsorId())))
                .step("Load the notice", loadNotice(ctx -> input(ctx, FeeAutoPaidMailInput.class).sponsorId(),
                    FEE_PAID_NOTICE)),
            ctx -> {
                FeeAutoPaidMailInput input = input(ctx, FeeAutoPaidMailInput.class);
                EntityInstance notice = first(ctx, NOTICE);
                if (notice == null) {
                    Map<String, Object> row = new LinkedHashMap<>();
                    row.put("recipientId", input.sponsorId());
                    row.put("kind", FEE_PAID_NOTICE);
                    // A microsecond before the payment (the event is made at its time): inside the first window.
                    row.put("lastSentAt", input.occurredAt().minus(java.time.Duration.ofNanos(1_000)));
                    row.put("pending", true);
                    ctx.changes().insert(QbMessaging.NOTICE, row);
                } else if (!Boolean.TRUE.equals(notice.get("pending"))) {
                    // Nothing was waiting: the window starts at this payment (less the grace a payment may take to be
                    // committed), so what was paid by hand since the last mail is not listed with it.
                    Instant last = instant(notice.get("lastSentAt"));
                    Instant from = input.occurredAt().minus(grace);
                    Map<String, Object> values = new LinkedHashMap<>();
                    values.put("pending", true);
                    values.put("lastSentAt", last != null && last.isAfter(from) ? last : from);
                    ctx.changes().update(QbMessaging.NOTICE, notice.id(), notice.version(), values);
                }
            }, messages);
    }

    /**
     * {@value #FEE_PAID_DUE}, one sponsor of the job {@value #FEE_PAID_JOB}: under the sponsor's notices' lock, the
     * payments from the notice's last time (exclusive) to {@code cut} (inclusive) are mailed as one, then the notice's
     * time is {@code cut} (the windows meet, so each payment is in one mail), pending only while there are payments
     * after it (those still being committed when the job ran: the cut is behind the clock by a grace). A banned
     * sponsor or one without an address is told nothing, the time moves on all the same. What went back (negative) is
     * the void notice's. Paid by hand or by itself is not recorded on a payment: the text says what was paid.
     */
    public static ProcessDefinition<FeePaidDueInput, MailOutput, ProcessContext> feePaidDue(MessageCatalog messages) {
        return define(FEE_PAID_DUE, "Mails a sponsor the platform fee invoices paid from their account since the last mail.",
            FeePaidDueInput.class, input -> null, pb -> pb
                .step("Lock the sponsor's notices", HoldLock.<ProcessContext>exclusive(
                    ctx -> QbMessaging.noticeLock(input(ctx, FeePaidDueInput.class).sponsorId())))
                .step("Load the notice, the ban and the sponsor", QueryEntities.<ProcessContext>all(
                    QueryEntities.query(QbMessaging.defaultDataset(QbMessaging.NOTICE), ctx -> EntityQuery.builder()
                        .where(new QueryPredicate.And(List.of(
                            new QueryPredicate.Eq("recipientId", input(ctx, FeePaidDueInput.class).sponsorId()),
                            new QueryPredicate.Eq("kind", FEE_PAID_NOTICE)))).limit(1).build(), NOTICE),
                    QueryEntities.query(QbAccounts.defaultDataset(QbAccounts.BAN), ctx -> byId("userId",
                        uuid(input(ctx, FeePaidDueInput.class).sponsorId())), BAN),
                    QueryEntities.query(SecurityEntities.USER_DATASET, ctx -> byId("userId",
                        uuid(input(ctx, FeePaidDueInput.class).sponsorId())), USER)))
                .step("Load the payments of the window", QueryEntities.<ProcessContext>all(
                    QueryEntities.query(com.jabiz.quizbuks.fee.QbFeeAccount.defaultDataset(
                        com.jabiz.quizbuks.fee.QbFeeAccount.PAYMENT), ctx -> paymentsAfter(ctx, true),
                        PAID_PAYMENTS),
                    QueryEntities.query(com.jabiz.quizbuks.fee.QbFeeAccount.defaultDataset(
                        com.jabiz.quizbuks.fee.QbFeeAccount.PAYMENT), ctx -> paymentsAfter(ctx, false), PAID_LATER)))
                .step("Load the invoices", QueryEntities.<ProcessContext>of(
                    com.jabiz.quizbuks.fee.QbFees.defaultDataset(com.jabiz.quizbuks.fee.QbFees.INVOICE),
                    ctx -> EntityQuery.builder().where(new QueryPredicate.And(List.of(
                        new QueryPredicate.In("invoiceId", new ArrayList<Object>(list(ctx, PAID_PAYMENTS).stream()
                            .map(payment -> (Object) String.valueOf((Object) payment.get("targetId"))).distinct().toList())),
                        new QueryPredicate.Eq("sponsorId", input(ctx, FeePaidDueInput.class).sponsorId()))))
                        .limit(INVOICE_ROWS).build(), PAID_INVOICES)),
            ctx -> {
                EntityInstance notice = first(ctx, NOTICE);
                Instant cut = input(ctx, FeePaidDueInput.class).cut();
                Instant last = notice == null ? null : instant(notice.get("lastSentAt"));
                if (notice == null || !Boolean.TRUE.equals(notice.get("pending")) || last == null || !last.isBefore(cut)) {
                    return;
                }
                EntityInstance ban = first(ctx, BAN);
                List<String> lines = new ArrayList<>();
                java.math.BigDecimal total = java.math.BigDecimal.ZERO;
                java.math.BigDecimal owed = java.math.BigDecimal.ZERO;
                // Read again, not taken from the events: what the payments of the window paid of each invoice, and
                // what is owed now (a payment may be partial: the text then says what is still owed).
                java.util.Map<String, java.math.BigDecimal> paid = new java.util.LinkedHashMap<>();
                for (EntityInstance payment : list(ctx, PAID_PAYMENTS)) {
                    paid.merge(String.valueOf((Object) payment.get("targetId")),
                        new java.math.BigDecimal(String.valueOf((Object) payment.get("amount"))), java.math.BigDecimal::add);
                }
                for (EntityInstance invoice : list(ctx, PAID_INVOICES)) {
                    if (com.jabiz.quizbuks.fee.QbFees.VOID.equals(invoice.get("status"))) {
                        continue;
                    }
                    java.math.BigDecimal part = paid.getOrDefault(String.valueOf(invoice.id()), java.math.BigDecimal.ZERO);
                    if (part.signum() <= 0) {
                        continue;
                    }
                    java.math.BigDecimal left = com.jabiz.quizbuks.fee.QbFees.owed(invoice);
                    lines.add("- " + invoice.get("invoiceNo") + ": " + MailValues.amount(part) + " / "
                        + MailValues.amount(left));
                    total = total.add(part);
                    owed = owed.add(left);
                }
                if (!lines.isEmpty() && (ban == null || !BanRules.banned(ban.attributes()))) {
                    List<String> shown = lines.size() > MAX_LISTED ? new ArrayList<>(lines.subList(0, MAX_LISTED)) : lines;
                    if (lines.size() > MAX_LISTED || list(ctx, PAID_INVOICES).size() >= INVOICE_ROWS) {
                        shown.add("...");
                    }
                    decide(ctx, NotificationMails.FEE_AUTO_PAID, Map.of("lines", String.join("\n", shown),
                        "count", MailValues.count(lines.size()), "paid", MailValues.amount(total),
                        "owed", MailValues.amount(owed)));
                }
                // The window moves on whether or not the mail goes (banned, no address, nothing of an invoice left).
                Map<String, Object> values = new LinkedHashMap<>();
                values.put("lastSentAt", cut);
                values.put("pending", !list(ctx, PAID_LATER).isEmpty());
                ctx.changes().update(QbMessaging.NOTICE, notice.id(), notice.version(), values);
            }, messages, NotificationMails.FEE_AUTO_PAID);
    }

    /** The sponsor's invoice payments (not what went back) after the notice's time: up to the cut, or after it. */
    private static EntityQuery paymentsAfter(ProcessContext ctx, boolean upToCut) {
        FeePaidDueInput input = input(ctx, FeePaidDueInput.class);
        EntityInstance notice = first(ctx, NOTICE);
        Instant last = notice == null ? null : instant(notice.get("lastSentAt"));
        if (last == null || !last.isBefore(input.cut())) {
            // Nothing to tell: a query that finds nothing.
            return EntityQuery.builder().where(new QueryPredicate.In("transactionId", List.of())).limit(1).build();
        }
        List<QueryPredicate> where = new ArrayList<>(List.of(
            new QueryPredicate.Eq("sponsorId", input.sponsorId()),
            new QueryPredicate.Eq("targetEntity", com.jabiz.quizbuks.fee.QbFees.INVOICE),
            new QueryPredicate.Gt("amount", java.math.BigDecimal.ZERO)));
        if (upToCut) {
            where.add(new QueryPredicate.Gt("paidAt", last));
            where.add(new QueryPredicate.Lte("paidAt", input.cut()));
        } else {
            where.add(new QueryPredicate.Gt("paidAt", input.cut()));
        }
        return EntityQuery.builder().where(new QueryPredicate.And(where)).limit(upToCut ? PAYMENT_ROWS : 1).build();
    }

    static final String VOIDED_INVOICE = "voidedInvoice";
    static final String VOIDED_PAYMENTS = "voidedPayments";
    static final String VOIDED_GRANTS = "voidedGrants";

    /** The sponsor is told an invoice was voided and what went back to their account (never the reason). */
    public static ProcessDefinition<FeeVoidedMailInput, MailOutput, ProcessContext> feeInvoiceVoided(
        MessageCatalog messages) {
        return define(FEE_INVOICE_VOIDED, "Mails a sponsor that a platform fee invoice was voided.",
            FeeVoidedMailInput.class, FeeVoidedMailInput::occurredAt, pb -> pb
                .step("Load the invoice", QueryEntities.<ProcessContext>of(
                    com.jabiz.quizbuks.fee.QbFees.defaultDataset(com.jabiz.quizbuks.fee.QbFees.INVOICE),
                    ctx -> byId("invoiceId", input(ctx, FeeVoidedMailInput.class).invoiceId()), VOIDED_INVOICE))
                // What was paid is given back on the invoice's own parts and, for an invoice of one charge, the charge's.
                .step("Load the payments, the ban and the sponsor", QueryEntities.<ProcessContext>all(
                    QueryEntities.query(com.jabiz.quizbuks.fee.QbFeeAccount.defaultDataset(
                        com.jabiz.quizbuks.fee.QbFeeAccount.PAYMENT), ctx -> EntityQuery.builder().where(
                        new QueryPredicate.And(List.of(new QueryPredicate.In("targetId", paidTargets(ctx)),
                            new QueryPredicate.Eq("sponsorId", sponsorOf(ctx))))).limit(PAYMENT_ROWS).build(),
                        VOIDED_PAYMENTS),
                    QueryEntities.query(QbAccounts.defaultDataset(QbAccounts.BAN), ctx -> byId("userId",
                        uuid(sponsorOf(ctx))), BAN),
                    QueryEntities.query(SecurityEntities.USER_DATASET, ctx -> byId("userId",
                        uuid(sponsorOf(ctx))), USER)))
                // The grants the payments came from: what went back to one that has expired is not back in the account.
                .step("Load the grants", QueryEntities.<ProcessContext>of(
                    com.jabiz.quizbuks.fee.QbFeeAccount.defaultDataset(com.jabiz.quizbuks.fee.QbFeeAccount.GRANT),
                    ctx -> EntityQuery.builder().where(new QueryPredicate.In("grantId", new ArrayList<Object>(
                        list(ctx, VOIDED_PAYMENTS).stream().map(payment -> payment.get("grantId")).filter(java.util.Objects::nonNull)
                            .map(id -> (Object) String.valueOf(id)).distinct().toList()))).limit(INVOICE_ROWS).build(),
                    VOIDED_GRANTS)),
            ctx -> {
                EntityInstance invoice = first(ctx, VOIDED_INVOICE);
                EntityInstance ban = first(ctx, BAN);
                // Stale (not voided as the event says) or a banned sponsor: nothing is said.
                if (invoice == null || !com.jabiz.quizbuks.fee.QbFees.VOID.equals(invoice.get("status"))
                    || ban != null && BanRules.banned(ban.attributes())) {
                    return;
                }
                // What went back is read from the payment rows given back (negative) of the sponsor's, not from the event; an
                // invoice paid before the parts existed has none and went back as it was paid. Unpaid when voided: nothing
                // is said of money.
                java.math.BigDecimal refunded = java.math.BigDecimal.ZERO;
                java.math.BigDecimal given = java.math.BigDecimal.ZERO;
                boolean parts = false;
                java.util.Set<String> expired = new java.util.HashSet<>();
                for (EntityInstance grant : list(ctx, VOIDED_GRANTS)) {
                    if (grant.get("voidedAt") != null) {
                        expired.add(String.valueOf(grant.id()));
                    }
                }
                for (EntityInstance payment : list(ctx, VOIDED_PAYMENTS)) {
                    parts = true;
                    java.math.BigDecimal amount = new java.math.BigDecimal(String.valueOf((Object) payment.get("amount")));
                    if (amount.signum() < 0) {
                        given = given.add(amount.negate());
                        // Back to a grant that has expired: not back in the account.
                        if (payment.get("grantId") == null || !expired.contains(String.valueOf((Object) payment.get("grantId")))) {
                            refunded = refunded.add(amount.negate());
                        }
                    }
                }
                if (!parts && invoice.get("paidAmount") != null) {
                    refunded = new java.math.BigDecimal(String.valueOf((Object) invoice.get("paidAmount")));
                    given = refunded;
                }
                String detail = refunded.signum() > 0
                    ? text(messages, ctx, "qb.mail.invoice-voided.refunded").replace("{refunded}", MailValues.amount(refunded))
                    : given.signum() > 0 ? text(messages, ctx, "qb.mail.invoice-voided.expired")
                    : text(messages, ctx, "qb.mail.invoice-voided.unpaid");
                decide(ctx, NotificationMails.FEE_INVOICE_VOIDED, Map.of("invoiceNo",
                    String.valueOf((Object) invoice.get("invoiceNo")), "detail", detail));
            }, messages, NotificationMails.FEE_INVOICE_VOIDED);
    }

    private static List<Object> paidTargets(ProcessContext ctx) {
        List<Object> ids = new ArrayList<>(List.of(input(ctx, FeeVoidedMailInput.class).invoiceId()));
        EntityInstance invoice = first(ctx, VOIDED_INVOICE);
        if (invoice != null && invoice.get("chargeId") != null) {
            ids.add(String.valueOf((Object) invoice.get("chargeId")));
        }
        return ids;
    }

    /** The sponsor is read from the invoice the first query found: the second step looks the person up with it. */
    private static String sponsorOf(ProcessContext ctx) {
        EntityInstance invoice = first(ctx, VOIDED_INVOICE);
        return invoice == null ? "00000000-0000-0000-0000-000000000000" : String.valueOf((Object) invoice.get("sponsorId"));
    }

    static FeeVoidedMailInput feeVoidedInput(DomainEvent event) {
        return new FeeVoidedMailInput(text(event, "invoiceId"), event.createdTime());
    }

    private static final int PAYMENT_ROWS = 1_000;
    private static final int INVOICE_ROWS = 50;

    static FeeAutoPaidMailInput feeAutoPaidInput(DomainEvent event) {
        return new FeeAutoPaidMailInput(text(event, "sponsorId"), event.createdTime());
    }

    private static List<String> strings(DomainEvent event, String key) {
        return event.payload().get(key) instanceof List<?> list ? list.stream().map(String::valueOf).toList() : List.of();
    }

    // ---- platform fee Kudos (F-M2) -----------------------------------------------------------------------------------

    public static ProcessDefinition<FeeCreditMailInput, MailOutput, ProcessContext> feeCredit(MessageCatalog messages,
        MailValues values) {
        return define(FEE_CREDIT, "Mails a sponsor that some of their platform fee Kudos expire soon.",
            FeeCreditMailInput.class, FeeCreditMailInput::occurredAt, pb -> pb
                .step("Load the sponsor", loadUser(ctx -> input(ctx, FeeCreditMailInput.class).sponsorId())),
            ctx -> {
                FeeCreditMailInput input = input(ctx, FeeCreditMailInput.class);
                // The reminder decided under the wallet lock (each lot once, once in 24 hours); the mail only says it.
                decide(ctx, NotificationMails.FEE_CREDIT_EXPIRING, Map.of(
                    "amount", MailValues.amount(new java.math.BigDecimal(input.amount())),
                    "count", MailValues.count(input.count()),
                    "expiresAt", values.time(Instant.parse(input.expiresAt())),
                    // F-M9c: how much of it is in the AI credit (none in an event from before: 0).
                    "inAiCredit", MailValues.amount(new java.math.BigDecimal(
                        input.inAiCredit() == null ? "0" : input.inAiCredit()))));
            }, messages, NotificationMails.FEE_CREDIT_EXPIRING);
    }

    static FeeCreditMailInput feeCreditInput(DomainEvent event) {
        Object count = event.payload().get("count");
        return new FeeCreditMailInput(text(event, "sponsorId"), text(event, "amount"),
            count == null ? null : Integer.valueOf(String.valueOf(count)), text(event, "expiresAt"),
            text(event, "inAiCredit"), event.createdTime());
    }

    // ---- Q125: reward methods and features ------------------------------------------------------------------------

    /**
     * Mails a Sponsor that their operator opened the item they applied for, or sent it back with the reason (board S30–32:
     * 「结果也寄邮件给你」). The outcome, the item and the reason come from the row as it is now, not from the event: a row
     * applied for again since is mailed for nothing (PENDING).
     */
    public static ProcessDefinition<SponsorFeatureMailInput, MailOutput, ProcessContext> sponsorFeature(
        MessageCatalog messages) {
        return define(SPONSOR_FEATURE, "Mails a Sponsor that the reward method or feature they applied for was opened, "
                + "or why not.", SponsorFeatureMailInput.class, SponsorFeatureMailInput::occurredAt, pb -> pb
                .step("Load the application", QueryEntities.<ProcessContext>of(
                    com.jabiz.quizbuks.reward.QbSponsorFeatures.DEFAULT_DATASET, ctx -> byId("featureRowId",
                        input(ctx, SponsorFeatureMailInput.class).featureRowId()), RECORD))
                .step("Load the Sponsor", loadUser(ctx -> record(ctx) == null ? null : record(ctx).get("userId"))),
            ctx -> {
                EntityInstance row = record(ctx);
                if (row == null) {
                    return;
                }
                String feature = text(messages, ctx, "qb.sponsor-feature.name." + row.get("feature"));
                if (com.jabiz.quizbuks.reward.SponsorFeatureProcesses.CASH_LIMIT_CHANGE.equals(
                    input(ctx, SponsorFeatureMailInput.class).change())) {
                    // Q125b2: the change's outcome as the row is now; a change applied for again since is mailed for
                    // nothing (PENDING). No limit in force: the platform's own (unlimited) is never named here.
                    Object change = row.get("changeStatus");
                    String limit = row.get("cashLimit") == null ? "" : MailValues.amount(row.get("cashLimit"));
                    String previous = input(ctx, SponsorFeatureMailInput.class).previousCashLimit();
                    if (change == null && !limit.isEmpty()) {
                        decide(ctx, NotificationMails.SPONSOR_FEATURE_LIMIT_CHANGED, Map.of("feature", feature,
                            "limit", limit, "previous", previous == null || previous.isBlank() ? "—"
                                : MailValues.amount(new java.math.BigDecimal(previous))));
                    } else if (com.jabiz.quizbuks.reward.QbSponsorFeatures.REJECTED.equals(change)) {
                        Object reason = row.get("rejectReason");
                        decide(ctx, NotificationMails.SPONSOR_FEATURE_LIMIT_REJECTED, Map.of("feature", feature,
                            "reason", reason == null ? "" : String.valueOf(reason), "limit",
                            limit.isEmpty() ? "—" : limit));
                    }
                } else if (com.jabiz.quizbuks.reward.QbSponsorFeatures.GRANTED.equals(row.get("status"))) {
                    decide(ctx, NotificationMails.SPONSOR_FEATURE_GRANTED, Map.of("feature", feature));
                } else if (com.jabiz.quizbuks.reward.QbSponsorFeatures.REJECTED.equals(row.get("status"))) {
                    Object reason = row.get("rejectReason");
                    decide(ctx, NotificationMails.SPONSOR_FEATURE_REJECTED, Map.of("feature", feature,
                        "reason", reason == null ? "" : String.valueOf(reason)));
                }
            }, messages, NotificationMails.SPONSOR_FEATURE_GRANTED, NotificationMails.SPONSOR_FEATURE_REJECTED,
            NotificationMails.SPONSOR_FEATURE_LIMIT_CHANGED, NotificationMails.SPONSOR_FEATURE_LIMIT_REJECTED);
    }

    static SponsorFeatureMailInput sponsorFeatureInput(DomainEvent event) {
        return new SponsorFeatureMailInput(text(event, "featureRowId"), text(event, "change"),
            text(event, "previousCashLimit"), event.createdTime());
    }

    // ---- publications ----------------------------------------------------------------------------------------------

    public static ProcessDefinition<PublicationMailInput, MailOutput, ProcessContext> publication(
        MessageCatalog messages, MailValues values) {
        return define(PUBLICATION, "Mails a sponsor that their publication was approved, sent back, taken down, is "
                + "short of funds or ended.", PublicationMailInput.class, PublicationMailInput::occurredAt, pb -> pb
                // Only the throttled kind needs the lock and its row, both the sponsor's (one mail a day for all their
                // publications): the others are mailed once per event. Never a publication's lock.
                .step("Lock the sponsor's notices", HoldLock.<ProcessContext>exclusive(ctx -> fundsShort(ctx)
                    ? QbMessaging.noticeLock(input(ctx, PublicationMailInput.class).publisherId()) : null))
                .step("Load the last notice", loadNotice(ctx -> fundsShort(ctx)
                    ? input(ctx, PublicationMailInput.class).publisherId() : null, FUNDS_SHORT_NOTICE))
                // The recipient, the name and the start come from the publication itself, not from the event.
                .step("Load the publication", QueryEntities.<ProcessContext>of(
                    QbPublications.defaultDataset(QbPublications.PUBLICATION), ctx -> byId("publicationId",
                        uuid(input(ctx, PublicationMailInput.class).publicationId())), RECORD))
                .step("Load the short publications", loadShort(ctx -> fundsShort(ctx)
                    ? input(ctx, PublicationMailInput.class).publisherId() : null))
                .step("Load the wallet", loadWallet(ctx -> fundsShort(ctx) && record(ctx) != null
                    ? record(ctx).get("publisherId") : null))
                .step("Load the counter", QueryEntities.<ProcessContext>of(
                    QbPublications.defaultDataset(QbPublications.COUNTER), ctx -> byId("publicationId",
                        ended(ctx) ? uuid(input(ctx, PublicationMailInput.class).publicationId()) : null), COUNTER))
                .step("Load the sponsor's ban", QueryEntities.<ProcessContext>of(
                    QbAccounts.defaultDataset(QbAccounts.BAN), ctx -> byId("userId", ended(ctx)
                        ? uuid(input(ctx, PublicationMailInput.class).publisherId()) : null), BAN))
                .step("Load the sponsor", loadUser(ctx -> record(ctx) == null ? null
                    : record(ctx).get("publisherId"))),
            ctx -> publicationMail(ctx, messages, values), messages, NotificationMails.PUBLICATION_APPROVED,
            NotificationMails.PUBLICATION_REJECTED, NotificationMails.PUBLICATION_TAKEN_DOWN,
            NotificationMails.PUBLICATION_FUNDS_SHORT, NotificationMails.PUBLICATION_ENDED,
            NotificationMails.PUBLICATION_EXPOSURE_LOW, NotificationMails.PUBLICATION_VIEWERS_LOW, com.jabiz.quizbuks.sharedvideo.SharedVideoMails.PUBLICATION_ENDED);
    }

    /** Whether the event names a sponsor's publication (S0): only sponsors have a mailbox with the platform. */
    private static boolean sponsors(PublicationMailInput input) {
        return input.publisherId() != null && PublisherKind.sponsor(input.publisherKind());
    }

    private static boolean fundsShort(ProcessContext ctx) {
        return PublicationNotices.FUNDS_SHORT.equals(input(ctx, PublicationMailInput.class).kind());
    }

    private static boolean ended(ProcessContext ctx) {
        return PublicationNotices.ENDED.equals(input(ctx, PublicationMailInput.class).kind());
    }

    static void publicationMail(ProcessContext ctx, MessageCatalog messages, MailValues values) {
        PublicationMailInput input = input(ctx, PublicationMailInput.class);
        EntityInstance publication = record(ctx);
        if (publication == null || !sponsors(input) || !PublisherKind.sponsor(publication.get("publisherKind"))
            || !String.valueOf((Object) publication.get("publisherId")).equals(input.publisherId())) {
            return;
        }
        Map<String, Object> params = new LinkedHashMap<>();
        params.put("name", PublicationLanguages.textIn(publication, readerLanguage(ctx), PublicationLanguages.NAME));
        switch (input.kind()) {
            case PublicationNotices.APPROVED -> {
                // Live at once when its start had come by the approval; the start as the publication has it.
                Instant startAt = instant(publication.get("startAt"));
                params.put("start", startAt == null || !startAt.isAfter(input.occurredAt())
                    ? text(messages, ctx, "qb.mail.approved.live")
                    : text(messages, ctx, "qb.mail.approved.from").replace("{startAt}", values.time(startAt)));
                decide(ctx, NotificationMails.PUBLICATION_APPROVED, params);
            }
            case PublicationNotices.REJECTED -> {
                // F-S12: a code (its shared video taken down in review) is read in the sponsor's language.
                params.put("reason", input.reason() == null ? ""
                    : com.jabiz.quizbuks.sharedvideo.SharedVideoCodes.TAKEN_DOWN.equals(input.reason())
                        ? text(messages, ctx, input.reason()) : input.reason());
                decide(ctx, NotificationMails.PUBLICATION_REJECTED, params);
            }
            case PublicationNotices.TAKEN_DOWN -> {
                params.put("reason", input.reason() == null ? "" : input.reason());
                decide(ctx, NotificationMails.PUBLICATION_TAKEN_DOWN, params);
            }
            // F-S12: the shared video it used was taken down (transactional: not the sponsor's breach, and they must
            // know their publication stopped).
            case PublicationNotices.SHARED_VIDEO_ENDED ->
                decide(ctx, com.jabiz.quizbuks.sharedvideo.SharedVideoMails.PUBLICATION_ENDED, params);
            // F-M8: the reason is "left/bought" (the job's item decided; the mail only says it).
            case PublicationNotices.EXPOSURE_LOW -> {
                String[] parts = input.reason() == null ? new String[0] : input.reason().split("/");
                if (parts.length == 2) {
                    params.put("left", MailValues.count(Long.parseLong(parts[0])));
                    params.put("purchased", MailValues.count(Long.parseLong(parts[1])));
                    // Q127: a video publication's are the takers it planned.
                    decide(ctx, com.jabiz.quizbuks.publishing.PublicationForm.video(publication)
                        ? NotificationMails.PUBLICATION_VIEWERS_LOW : NotificationMails.PUBLICATION_EXPOSURE_LOW, params);
                }
            }
            case PublicationNotices.FUNDS_SHORT -> {
                if (freshNotification(ctx) && addressed(ctx)) {
                    fundsShortMail(ctx, input.publisherId());
                }
            }
            case PublicationNotices.ENDED -> {
                // A publication an administrator took down (also by a ban, also once it ran out of time later) or
                // of a banned sponsor: the takedown mail said what there is to say.
                EntityInstance ban = first(ctx, BAN);
                if (PublicationAdmin.takenDown(publication) || ban != null && BanRules.banned(ban.attributes())) {
                    return;
                }
                params.put("reason", text(messages, ctx, "qb.mail.end-reason." + input.reason()));
                EntityInstance counter = first(ctx, COUNTER);
                params.put("completions", MailValues.count(counter == null ? null : counter.get("completions")));
                decide(ctx, NotificationMails.PUBLICATION_ENDED, params);
            }
            default -> { }
        }
    }

    /**
     * The short-of-funds mail of a sponsor, under their notices' lock: at most once per
     * {@link NotificationMails#NOTICE_INTERVAL}. Within the window the notice is marked pending and the job
     * {@value #FUNDS_SHORT_JOB} sends it once the window has passed, if a publication is still short then. The mail
     * names every publication of the sponsor short of funds when it is sent; none left (topped up meanwhile): no mail.
     * The row is kept whether the mail is then sent or skipped as unsubscribed.
     */
    private static void fundsShortMail(ProcessContext ctx, String sponsorId) {
        List<EntityInstance> shortOnes = list(ctx, CARD);
        if (shortOnes.isEmpty()) {
            return;
        }
        if (withinWindow(ctx)) {
            EntityInstance notice = first(ctx, NOTICE);
            if (!Boolean.TRUE.equals(notice.get("pending"))) {
                ctx.changes().update(QbMessaging.NOTICE, notice.id(), notice.version(), Map.of("pending", true));
            }
            return;
        }
        sent(ctx, sponsorId, FUNDS_SHORT_NOTICE);
        decide(ctx, NotificationMails.PUBLICATION_FUNDS_SHORT, fundsShortParams(ctx, shortOnes));
    }

    private static Map<String, Object> fundsShortParams(ProcessContext ctx, List<EntityInstance> shortOnes) {
        EntityInstance wallet = first(ctx, WALLET);
        Map<String, Object> params = new LinkedHashMap<>();
        String language = readerLanguage(ctx);
        params.put("publications", MailValues.names(shortOnes.stream().map(card -> (Object) PublicationLanguages
            .textIn(card, language, PublicationLanguages.NAME)).toList(), MAX_LISTED));
        params.put("pendingCount", MailValues.count(wallet == null ? null : wallet.get("pendingCount")));
        params.put("pendingAmount", MailValues.amount(wallet == null ? null : wallet.get("pendingAmount")));
        return params;
    }

    static PublicationMailInput publicationInput(DomainEvent event) {
        return new PublicationMailInput(text(event, "publicationId"), text(event, "publisherKind"),
            text(event, "publisherId"), text(event, "kind"),
            text(event, "reason"), text(event, "name"), text(event, "startAt"), event.createdTime());
    }

    // ---- the deferred short-of-funds mail --------------------------------------------------------------------------

    /**
     * {@value #FUNDS_SHORT_DUE}, one sponsor of the job {@value #FUNDS_SHORT_JOB}: under the sponsor's notices' lock,
     * the notice read again; when it is still pending and its window has passed, the publications short of funds now
     * are mailed (and the window starts again), or, none being short any more, only the mark is cleared.
     */
    public static ProcessDefinition<SponsorRef, MailOutput, ProcessContext> fundsShortDue(MessageCatalog messages) {
        return define(FUNDS_SHORT_DUE, "Mails a sponsor the short-of-funds notice deferred within the day.",
            SponsorRef.class, input -> null, pb -> pb
                .step("Lock the sponsor's notices", HoldLock.<ProcessContext>exclusive(
                    ctx -> QbMessaging.noticeLock(input(ctx, SponsorRef.class).sponsorId())))
                .step("Load the last notice", loadNotice(ctx -> input(ctx, SponsorRef.class).sponsorId(),
                    FUNDS_SHORT_NOTICE))
                .step("Load the short publications", loadShort(ctx -> input(ctx, SponsorRef.class).sponsorId()))
                .step("Load the wallet", loadWallet(ctx -> input(ctx, SponsorRef.class).sponsorId()))
                .step("Load the sponsor", loadUser(ctx -> input(ctx, SponsorRef.class).sponsorId())),
            ctx -> {
                EntityInstance notice = first(ctx, NOTICE);
                if (notice == null || !Boolean.TRUE.equals(notice.get("pending")) || withinWindow(ctx)) {
                    return;
                }
                List<EntityInstance> shortOnes = list(ctx, CARD);
                if (shortOnes.isEmpty() || !addressed(ctx)) {
                    ctx.changes().update(QbMessaging.NOTICE, notice.id(), notice.version(), Map.of("pending", false));
                    return;
                }
                sent(ctx, input(ctx, SponsorRef.class).sponsorId(), FUNDS_SHORT_NOTICE);
                decide(ctx, NotificationMails.PUBLICATION_FUNDS_SHORT, fundsShortParams(ctx, shortOnes));
            }, messages, NotificationMails.PUBLICATION_FUNDS_SHORT);
    }

    // ---- what waits for a Sponsor (Q119v, ruling R2) ---------------------------------------------------------------

    static final String WAITING = "waiting";
    static final String WAITING_HANDLED = "waitingHandled";

    /**
     * {@value #PRIZE_CLAIM}: {@code qb.redemption.claimed}, to whoever hands the prize over ({@code QbRewards#handlerOf}:
     * the Sponsor, or the provider of another Sponsor's benefit) while the claim still waits ({@code CLAIMED}): at most
     * one in {@link NotificationMails#WAITING_INTERVAL} under their notices' lock, one within it deferred to
     * {@value #WAITING_DUE}.
     */
    public static ProcessDefinition<PrizeClaimMailInput, MailOutput, ProcessContext> prizeClaim(MessageCatalog messages) {
        return define(PRIZE_CLAIM, "Mails a Sponsor that a Scholar waits for them to confirm a prize claim.",
            PrizeClaimMailInput.class, PrizeClaimMailInput::occurredAt, pb -> pb
                // The handler is immutable: read before the lock, read again by nothing else.
                .step("Load the redemption", QueryEntities.<ProcessContext>of(
                    com.jabiz.quizbuks.reward.QbRewards.defaultDataset(com.jabiz.quizbuks.reward.QbRewards.REDEMPTION),
                    ctx -> byId("redemptionId", uuid(input(ctx, PrizeClaimMailInput.class).redemptionId())), RECORD))
                .step("Lock the sponsor's notices", HoldLock.<ProcessContext>exclusive(
                    ctx -> QbMessaging.noticeLock(claimHandler(ctx))))
                .step("Load the last notice", loadNotice(MailProcesses::claimHandler, PRIZE_CLAIM_NOTICE))
                .step("Load the sponsor", loadUser(MailProcesses::claimHandler)),
            ctx -> {
                EntityInstance redemption = record(ctx);
                if (redemption == null || !"CLAIMED".equals(redemption.get("status"))) {
                    return;
                }
                waitingMail(ctx, claimHandler(ctx), PRIZE_CLAIM_NOTICE, NotificationMails.PRIZE_CLAIM_WAITING);
            }, messages, NotificationMails.PRIZE_CLAIM_WAITING);
    }

    private static Object claimHandler(ProcessContext ctx) {
        EntityInstance redemption = record(ctx);
        return redemption == null || !PublisherKind.sponsor(redemption.get(PublisherKind.KIND_FIELD)) ? null
            : com.jabiz.quizbuks.reward.QbRewards.handlerOf(redemption.attributes());
    }

    static PrizeClaimMailInput prizeClaimInput(DomainEvent event) {
        return new PrizeClaimMailInput(text(event, "redemptionId"), event.createdTime());
    }

    /**
     * {@value #CONVERSATION}: {@code qb.conversation.opened}, to the Sponsor of the conversation while it is open and
     * the Scholar's message the last: at most one in {@link NotificationMails#WAITING_INTERVAL}, as {@link #prizeClaim}.
     */
    public static ProcessDefinition<ConversationMailInput, MailOutput, ProcessContext> conversation(
        MessageCatalog messages) {
        return define(CONVERSATION, "Mails a Sponsor that a Scholar started a conversation with them.",
            ConversationMailInput.class, ConversationMailInput::occurredAt, pb -> pb
                .step("Load the conversation", QueryEntities.<ProcessContext>of(
                    com.jabiz.quizbuks.conversation.QbConversations.defaultDataset(
                        com.jabiz.quizbuks.conversation.QbConversations.CONVERSATION),
                    ctx -> byId("conversationId", input(ctx, ConversationMailInput.class).conversationId()), RECORD))
                .step("Lock the sponsor's notices", HoldLock.<ProcessContext>exclusive(
                    ctx -> QbMessaging.noticeLock(conversationSponsor(ctx))))
                .step("Load the last notice", loadNotice(MailProcesses::conversationSponsor, CONVERSATION_NOTICE))
                .step("Load the sponsor", loadUser(MailProcesses::conversationSponsor)),
            ctx -> {
                EntityInstance conversation = record(ctx);
                if (conversation == null || !waitsForSponsor(conversation)) {
                    return;
                }
                waitingMail(ctx, conversationSponsor(ctx), CONVERSATION_NOTICE, NotificationMails.CONVERSATION_NEW);
            }, messages, NotificationMails.CONVERSATION_NEW);
    }

    private static Object conversationSponsor(ProcessContext ctx) {
        EntityInstance conversation = record(ctx);
        return conversation == null || !PublisherKind.sponsor(conversation.get(PublisherKind.KIND_FIELD)) ? null
            : conversation.get(PublisherKind.ID_FIELD);
    }

    private static boolean waitsForSponsor(EntityInstance conversation) {
        return com.jabiz.quizbuks.conversation.QbConversations.OPEN.equals(conversation.get("status"))
            && com.jabiz.quizbuks.conversation.QbConversations.TAKER.equals(conversation.get("lastSender"));
    }

    static ConversationMailInput conversationInput(DomainEvent event) {
        return new ConversationMailInput(text(event, "conversationId"), event.createdTime());
    }

    /**
     * The mail of something waiting for the Sponsor, under their notices' lock: sent when none of its kind went within
     * {@link NotificationMails#WAITING_INTERVAL}, otherwise the notice is marked pending for {@value #WAITING_DUE}.
     */
    private static void waitingMail(ProcessContext ctx, Object sponsorId, String kind, MailTemplate template) {
        if (sponsorId == null || !freshNotification(ctx) || !addressed(ctx)) {
            return;
        }
        if (withinWindow(ctx, NotificationMails.WAITING_INTERVAL)) {
            EntityInstance notice = first(ctx, NOTICE);
            if (!Boolean.TRUE.equals(notice.get("pending"))) {
                ctx.changes().update(QbMessaging.NOTICE, notice.id(), notice.version(), Map.of("pending", true));
            }
            return;
        }
        sent(ctx, String.valueOf(sponsorId), kind);
        decide(ctx, template, Map.of());
    }

    /**
     * {@value #WAITING_DUE}, one Sponsor and kind of the job {@value #WAITING_JOB}: under the Sponsor's notices' lock,
     * the notice read again; when it is still pending and its hour has passed, the mail goes if something of its kind
     * still waits for them (a claim not handled yet; a conversation open whose last message is the Scholar's), else
     * only the mark is cleared.
     */
    public static ProcessDefinition<WaitingDueInput, MailOutput, ProcessContext> waitingDue(MessageCatalog messages) {
        return define(WAITING_DUE, "Mails a Sponsor the reminder of what waits for them deferred within the hour.",
            WaitingDueInput.class, input -> null, pb -> pb
                .step("Lock the sponsor's notices", HoldLock.<ProcessContext>exclusive(
                    ctx -> QbMessaging.noticeLock(input(ctx, WaitingDueInput.class).sponsorId())))
                .step("Load the last notice", loadNotice(ctx -> input(ctx, WaitingDueInput.class).sponsorId(),
                    ctx -> input(ctx, WaitingDueInput.class).kind()))
                .step("Load what still waits and the sponsor", QueryEntities.<ProcessContext>all(
                    QueryEntities.query(com.jabiz.quizbuks.reward.QbRewards.defaultDataset(
                        com.jabiz.quizbuks.reward.QbRewards.REDEMPTION), ctx -> waitingClaims(ctx, false), WAITING),
                    QueryEntities.query(com.jabiz.quizbuks.reward.QbRewards.defaultDataset(
                        com.jabiz.quizbuks.reward.QbRewards.REDEMPTION), ctx -> waitingClaims(ctx, true),
                        WAITING_HANDLED),
                    QueryEntities.query(com.jabiz.quizbuks.conversation.QbConversations.defaultDataset(
                        com.jabiz.quizbuks.conversation.QbConversations.CONVERSATION), MailProcesses::waitingConversations,
                        CARD),
                    QueryEntities.query(SecurityEntities.USER_DATASET, ctx -> byId("userId",
                        uuid(input(ctx, WaitingDueInput.class).sponsorId())), USER))),
            ctx -> {
                WaitingDueInput input = input(ctx, WaitingDueInput.class);
                EntityInstance notice = first(ctx, NOTICE);
                if (notice == null || !Boolean.TRUE.equals(notice.get("pending"))
                    || withinWindow(ctx, NotificationMails.WAITING_INTERVAL)) {
                    return;
                }
                boolean prize = PRIZE_CLAIM_NOTICE.equals(input.kind());
                boolean waits = prize ? !list(ctx, WAITING).isEmpty() || !list(ctx, WAITING_HANDLED).isEmpty()
                    : !list(ctx, CARD).isEmpty();
                if (!waits || !addressed(ctx)) {
                    ctx.changes().update(QbMessaging.NOTICE, notice.id(), notice.version(), Map.of("pending", false));
                    return;
                }
                sent(ctx, input.sponsorId(), input.kind());
                decide(ctx, prize ? NotificationMails.PRIZE_CLAIM_WAITING : NotificationMails.CONVERSATION_NEW,
                    Map.of());
            }, messages, NotificationMails.PRIZE_CLAIM_WAITING, NotificationMails.CONVERSATION_NEW);
    }

    /**
     * One claim still waiting for the Sponsor of {@value #WAITING_DUE} (none when the kind is not a claim): of their own
     * publications without a provider ({@code fulfilled = false}), or of another Sponsor's that they provide.
     */
    private static EntityQuery waitingClaims(ProcessContext ctx, boolean fulfilled) {
        WaitingDueInput input = input(ctx, WaitingDueInput.class);
        List<Object> sponsors = new ArrayList<>();
        if (PRIZE_CLAIM_NOTICE.equals(input.kind())) {
            sponsors.add(input.sponsorId());
        }
        List<QueryPredicate> where = new ArrayList<>(List.of(
            new QueryPredicate.Eq("status", "CLAIMED"),
            new QueryPredicate.Gt("confirmBy", ctx.opTime())));
        if (fulfilled) {
            where.add(new QueryPredicate.In("fulfillerId", sponsors));
        } else {
            where.add(new QueryPredicate.Eq(PublisherKind.KIND_FIELD, PublisherKind.SPONSOR));
            where.add(new QueryPredicate.In(PublisherKind.ID_FIELD, sponsors));
            where.add(new QueryPredicate.IsNull("fulfillerId"));
        }
        return EntityQuery.builder().where(new QueryPredicate.And(where)).limit(1).build();
    }

    /** One conversation still waiting for the Sponsor of {@value #WAITING_DUE} (none when the kind is not one). */
    private static EntityQuery waitingConversations(ProcessContext ctx) {
        WaitingDueInput input = input(ctx, WaitingDueInput.class);
        List<Object> sponsors = new ArrayList<>();
        if (CONVERSATION_NOTICE.equals(input.kind())) {
            sponsors.add(input.sponsorId());
        }
        return EntityQuery.builder().where(new QueryPredicate.And(List.of(
            new QueryPredicate.Eq(PublisherKind.KIND_FIELD, PublisherKind.SPONSOR),
            new QueryPredicate.In(PublisherKind.ID_FIELD, sponsors),
            new QueryPredicate.Eq("status", com.jabiz.quizbuks.conversation.QbConversations.OPEN),
            new QueryPredicate.Eq("lastSender", com.jabiz.quizbuks.conversation.QbConversations.TAKER))))
            .limit(1).build();
    }

    // ---- shared ----------------------------------------------------------------------------------------------------

    /**
     * A mail process: its reads, the decision (which puts {@link #SEND} and {@link #PARAMS} through {@link #decide}),
     * and a {@link SendMail} step per template it may send, of which at most one sends.
     *
     * @param occurredAt when the event was published; null for a job's item (now)
     */
    @SafeVarargs
    private static <I> ProcessDefinition<I, MailOutput, ProcessContext> define(String name, String description,
        Class<I> inputType, Function<I, Instant> occurredAt,
        java.util.function.Consumer<ProcessDefinitionBuilder<I, MailOutput, ProcessContext>> reads,
        java.util.function.Consumer<ProcessContext> decision, MessageCatalog messages, MailTemplate... templates) {
        return ProcessDefinition.define(name, 1, inputType, MailOutput.class, ProcessContext.class, pb -> {
            pb.description(description)
                .permissions(QbPermissions.MESSAGING_SYSTEM)
                .internal()
                .contextFactory((start, input) -> {
                    ProcessContext ctx = new ProcessContext(start);
                    ctx.put(INPUT, input);
                    Instant at = occurredAt.apply(input);
                    ctx.put(OCCURRED, at == null ? start.opTime() : at);
                    return ctx;
                })
                .outputMapper(ctx -> new MailOutput(ctx.contains(SEND) ? (String) ctx.get(SEND) : null));
            reads.accept(pb);
            pb.compute("Decide on the mail", (metadata, ctx) -> {
                if (!fresh(ctx, NotificationMails.TRANSACTIONAL_MAX_AGE)) {
                    return;
                }
                decision.accept(ctx);
                if (ctx.contains(SEND) && (!addressed(ctx) || !fresh(ctx, maxAge(ctx.get(SEND))))) {
                    ctx.put(SEND, null);
                }
                if (ctx.contains(SEND)) {
                    ctx.put(LOCALE, locale(messages, first(ctx, USER)));
                }
            });
            for (MailTemplate template : templates) {
                Map<String, Function<ProcessContext, ?>> params = new LinkedHashMap<>();
                for (String param : template.params()) {
                    params.put(param, ctx -> params(ctx).get(param));
                }
                pb.step("Mail " + template.name(), SendMail.<ProcessContext>when(
                    ctx -> template.name().equals(ctx.contains(SEND) ? ctx.get(SEND) : null), template,
                    ctx -> MailRecipient.user(first(ctx, USER).get("userId"), null, (Locale) ctx.get(LOCALE)),
                    params));
            }
        });
    }

    /** How old an event may be for a template: notifications go stale sooner than transactional mail. */
    private static Duration maxAge(Object template) {
        return NotificationMails.ALL.stream().filter(t -> t.name().equals(template)).findFirst()
            .filter(MailTemplate::unsubscribable).map(t -> NotificationMails.MAX_AGE)
            .orElse(NotificationMails.TRANSACTIONAL_MAX_AGE);
    }

    /** Decides to send {@code template} with {@code params} (each declared parameter, as text). */
    static void decide(ProcessContext ctx, MailTemplate template, Map<String, Object> params) {
        ctx.put(SEND, template.name());
        ctx.put(PARAMS, Map.copyOf(params));
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> params(ProcessContext ctx) {
        return (Map<String, Object>) ctx.get(PARAMS);
    }

    /** Whether the event is recent enough for a mail that goes stale after {@code maxAge}. */
    static boolean fresh(ProcessContext ctx, Duration maxAge) {
        Instant occurredAt = (Instant) ctx.get(OCCURRED);
        return !ctx.opTime().isAfter(occurredAt.plus(maxAge));
    }

    /** Whether the event is recent enough for a notification (before the notice row is written). */
    private static boolean freshNotification(ProcessContext ctx) {
        return fresh(ctx, NotificationMails.MAX_AGE);
    }

    /** Whether the recipient was found and has an address. */
    static boolean addressed(ProcessContext ctx) {
        EntityInstance user = first(ctx, USER);
        Object email = user == null ? null : user.get("email");
        return email != null && !email.toString().isBlank();
    }

    /** Whether the last throttled notice ({@link #NOTICE}) went within {@link NotificationMails#NOTICE_INTERVAL}. */
    private static boolean withinWindow(ProcessContext ctx) {
        return withinWindow(ctx, NotificationMails.NOTICE_INTERVAL);
    }

    /** Whether the last throttled notice ({@link #NOTICE}) went within {@code interval}. */
    private static boolean withinWindow(ProcessContext ctx, Duration interval) {
        EntityInstance notice = first(ctx, NOTICE);
        Instant last = notice == null ? null : instant(notice.get("lastSentAt"));
        return last != null && ctx.opTime().isBefore(last.plus(interval));
    }

    /** Records that a throttled notice goes now: the window starts again, nothing pending. */
    private static void sent(ProcessContext ctx, String recipientId, String kind) {
        EntityInstance notice = first(ctx, NOTICE);
        if (notice == null) {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("recipientId", recipientId);
            row.put("kind", kind);
            row.put("lastSentAt", ctx.opTime());
            row.put("pending", false);
            ctx.changes().insert(QbMessaging.NOTICE, row);
        } else {
            Map<String, Object> values = new LinkedHashMap<>();
            values.put("lastSentAt", ctx.opTime());
            values.put("pending", false);
            ctx.changes().update(QbMessaging.NOTICE, notice.id(), notice.version(), values);
        }
    }

    /** The recipient's throttled notice of {@code kind}; none when there is no recipient. */
    private static StepSpec<QueryEntities.Metadata<ProcessContext>, ProcessContext> loadNotice(
        Function<ProcessContext, Object> recipientId, String kind) {
        return loadNotice(recipientId, ctx -> kind);
    }

    private static StepSpec<QueryEntities.Metadata<ProcessContext>, ProcessContext> loadNotice(
        Function<ProcessContext, Object> recipientId, Function<ProcessContext, String> kindOf) {
        return QueryEntities.<ProcessContext>of(QbMessaging.defaultDataset(QbMessaging.NOTICE), ctx -> {
            String kind = kindOf.apply(ctx);
            List<Object> ids = new ArrayList<>();
            Object id = recipientId.apply(ctx);
            if (id != null) {
                ids.add(String.valueOf(id));
            }
            return EntityQuery.builder().where(new QueryPredicate.And(List.of(
                new QueryPredicate.In("recipientId", ids), new QueryPredicate.Eq("kind", kind)))).limit(1).build();
        }, NOTICE);
    }

    /** Every publication of the sponsor short of funds now, by name (none without a sponsor). */
    private static StepSpec<QueryEntities.Metadata<ProcessContext>, ProcessContext> loadShort(
        Function<ProcessContext, Object> sponsorId) {
        return QueryEntities.<ProcessContext>of(QbPublications.defaultDataset(QbPublications.CARD), ctx -> {
            List<Object> sponsors = new ArrayList<>();
            Object id = sponsorId.apply(ctx);
            if (id != null) {
                sponsors.add(String.valueOf(id));
            }
            return EntityQuery.builder().where(new QueryPredicate.And(List.of(
                    new QueryPredicate.Eq("publisherKind", PublisherKind.SPONSOR),
                    new QueryPredicate.In("publisherId", sponsors),
                    new QueryPredicate.Eq("status", PublicationStatus.FUNDS_SHORT))))
                .orderBy("name", true).limit(MAX_LISTED + 1).build();
        }, CARD);
    }

    private static StepSpec<QueryEntities.Metadata<ProcessContext>, ProcessContext> loadWallet(
        Function<ProcessContext, Object> sponsorId) {
        return QueryEntities.<ProcessContext>of(QbWallets.defaultDataset(QbWallets.WALLET), ctx -> {
            Object id = sponsorId.apply(ctx);
            return id != null ? QbWallets.query(QbWallets.SPONSOR, id) : byId("ownerId", null);
        }, WALLET);
    }

    /**
     * The language the platform renders the mail in: the user's, else the default, as supported ({@link SendMail}
     * resolves it the same way); given to the recipient so that the texts the process adds are in the same language.
     */
    static Locale locale(MessageCatalog messages, EntityInstance user) {
        Object locale = user == null ? null : user.get("locale");
        return messages.supported(locale == null || locale.toString().isBlank() ? messages.defaultLocale()
            : Locale.forLanguageTag(locale.toString()));
    }

    /**
     * The recipient's language for the texts the sponsor wrote (Q73b): a publication's name in it when the publication
     * offers it, else in its main language (`PublicationLanguages.textIn` falls back); null without a user.
     */
    static String readerLanguage(ProcessContext ctx) {
        EntityInstance user = first(ctx, USER);
        Object locale = user == null ? null : user.get("locale");
        return locale == null || locale.toString().isBlank() ? null
            : Locale.forLanguageTag(locale.toString()).getLanguage();
    }

    /** A message in the recipient's language. */
    private static String text(MessageCatalog messages, ProcessContext ctx, String code) {
        Locale locale = locale(messages, first(ctx, USER));
        return messages.find(code, locale).or(() -> messages.find(code, messages.defaultLocale())).orElse("");
    }

    private static StepSpec<QueryEntities.Metadata<ProcessContext>, ProcessContext> loadUser(
        Function<ProcessContext, Object> userId) {
        return QueryEntities.<ProcessContext>of(SecurityEntities.USER_DATASET, ctx -> byId("userId",
            uuid(userId.apply(ctx))), USER);
    }

    /** At most one row whose {@code field} is {@code id}; none when there is no id. */
    private static EntityQuery byId(String field, Object id) {
        List<Object> ids = new ArrayList<>();
        if (id != null) {
            ids.add(id);
        }
        return EntityQuery.builder().where(new QueryPredicate.In(field, ids)).limit(1).build();
    }

    private static UUID uuid(Object id) {
        if (id == null) {
            return null;
        }
        try {
            return id instanceof UUID uuid ? uuid : UUID.fromString(id.toString());
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private static Instant instant(Object value) {
        return value == null ? null : value instanceof java.time.OffsetDateTime time ? time.toInstant()
            : value instanceof Instant time ? time : Instant.parse(value.toString());
    }

    private static <T> T input(ProcessContext ctx, Class<T> type) {
        return ctx.get(INPUT, type);
    }

    private static EntityInstance record(ProcessContext ctx) {
        return first(ctx, RECORD);
    }

    @SuppressWarnings("unchecked")
    private static List<EntityInstance> list(ProcessContext ctx, String key) {
        List<EntityInstance> rows = ctx.contains(key) ? (List<EntityInstance>) ctx.get(key) : null;
        return rows == null ? List.of() : rows;
    }

    @SuppressWarnings("unchecked")
    private static EntityInstance first(ProcessContext ctx, String key) {
        if (!ctx.contains(key)) {
            return null;
        }
        List<EntityInstance> rows = (List<EntityInstance>) ctx.get(key);
        return rows == null || rows.isEmpty() ? null : rows.getFirst();
    }

    private static String text(DomainEvent event, String key) {
        Object value = event.payload().get(key);
        return value == null ? null : String.valueOf(value);
    }
}
