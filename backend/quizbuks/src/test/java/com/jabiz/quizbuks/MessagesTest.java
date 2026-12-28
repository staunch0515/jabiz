package com.jabiz.quizbuks;

import com.jabiz.quizbuks.content.ContentCodes;
import com.jabiz.quizbuks.identity.AccountCodes;
import com.jabiz.quizbuks.play.PlayCodes;
import com.jabiz.quizbuks.setup.ReviewCodes;
import com.jabiz.quizbuks.publishing.PublishingCodes;
import com.jabiz.quizbuks.wallet.RefundMath;
import com.jabiz.quizbuks.wallet.TopUpChecks;
import com.jabiz.quizbuks.wallet.WalletCodes;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.io.InputStreamReader;
import java.io.Reader;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Objects;
import java.util.Properties;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The three languages have the same texts (backend/quizbuks/CLAUDE.md section 4): the platform's startup check covers
 * the rule codes; this covers every key, and the content codes of processes as well.
 */
class MessagesTest {

    private static Properties load(String language) throws IOException {
        Properties properties = new Properties();
        try (Reader reader = new InputStreamReader(Objects.requireNonNull(MessagesTest.class.getResourceAsStream(
            "/messages_" + language + ".properties")), StandardCharsets.UTF_8)) {
            properties.load(reader);
        }
        return properties;
    }

    @Test
    void everyLanguageHasEveryText() throws IOException {
        Properties en = load("en");
        for (String language : List.of("zh", "ja")) {
            assertThat(load(language).stringPropertyNames()).as(language)
                .containsExactlyInAnyOrderElementsOf(en.stringPropertyNames());
        }
        assertThat(en.stringPropertyNames()).containsAll(ContentCodes.ALL).containsAll(PublishingCodes.ALL)
            .contains("approval.subject.qb.publication", "qb.publication.copy-name")
            .containsAll(AccountCodes.ALL).containsAll(ReviewCodes.ALL)
            // Q114: the avatar.
            .containsAll(com.jabiz.quizbuks.avatar.AvatarCodes.ALL)
            .contains("entity.QbTakerAvatar", "process.QB_AVATAR_SET")
            .containsAll(com.jabiz.quizbuks.page.SponsorPageCodes.ALL)
            .containsAll(com.jabiz.quizbuks.asset.AssetCodes.ALL)
            .containsAll(com.jabiz.quizbuks.tree.TreeCodes.ALL).containsAll(com.jabiz.quizbuks.tree.TreeRules.CODES)
            .containsAll(com.jabiz.quizbuks.sharedvideo.SharedVideoCodes.ALL)
            // F-C10: the AI help.
            .containsAll(com.jabiz.quizbuks.help.HelpCodes.ALL)
            .contains("entity.QbHelpThread", "entity.QbHelpMessage", "entity.QbHelpUsage", "process.QB_HELP_ASK",
                "param.qb.help.enabled", "task.qb.help.escalated.app", "task.qb.help.escalated.sponsor",
                "task.qb.help.remind", "query.qb.admin.help-gaps", "qb.msg.HELP_REPLY.title", "qb.help.quiz-refusal")
            // F-S14: the ledger of shared videos' uses.
            .containsAll(com.jabiz.quizbuks.videouse.VideoUseCodes.ALL)
            .contains("entity.QbVideoUse", "entity.QbVideoUseFigures", "process.QB_VIDEO_USE_SAVE",
                "param.qb.video-use.remind-days", "task.qb.video-use.confirm", "query.qb.sponsor.video-uses")
            .contains("process.QB_ASSET_SAVE", "process.QB_ASSET_DELETE", "process.QB_ASSET_COLLECT",
                "param.qb.assets.max-count", "param.qb.assets.max-tags", "param.qb.assets.tag-length",
                "param.qb.products.max", "query.qb.sponsor.product-limit", "query.qb.sponsor.product-limit.max",
                "query.qb.sponsor.asset-candidates", "entity.QbAsset", "entity.QbAssetUse")
            // F-C2: the usage metering.
            .contains("entity.QbUsageDay", "process.QB_USAGE_SNAPSHOT_ITEM", "param.qb.usage.storage.free-bytes",
                "param.qb.usage.retention-days", "query.qb.sponsor.usage", "query.qb.sponsor.asset-stats",
                "query.qb.admin.usage", "qb.msg.USAGE_OVER_FREE.title", "qb.msg.USAGE_OVER_FREE.body")
            .containsAll(com.jabiz.quizbuks.page.ProfilePackage.CODES)
            .containsAll(com.jabiz.quizbuks.page.ProfileTransferProcesses.CODES)
            .contains("process.QB_PROFILE_IMPORT_CHECK", "process.QB_PROFILE_IMPORT")
            .contains("approval.subject.qb.sponsor", "task.qb.sponsor.resubmit", "process.QB_PROFILE_SAVE",
                "process.QB_SPONSOR_APPLY", "process.QB_SPONSOR_PROFILE_SAVE", "process.QB_SPONSOR_APPROVAL_RESULT",
                "process.QB_USER_BAN", "process.QB_USER_UNBAN", "mail.qb.welcome.subject", "mail.qb.welcome.body",
                "mail.qb.sponsor.approved.subject", "mail.qb.sponsor.approved.body",
                "mail.qb.sponsor.rejected.subject", "mail.qb.sponsor.rejected.body", "query.qb.me.sign-ins",
                "query.qb.admin.users", "query.qb.admin.sponsors", "entity.QbProfile", "entity.QbSponsor",
                "entity.QbUserBan", "param.qb.review.sponsor.auto");
        assertThat(en.stringPropertyNames()).containsAll(PlayCodes.ALL)
            .contains("process.QB_VIEW", "process.QB_ATTEMPT_START", "process.QB_ATTEMPT_SAVE",
                "process.QB_ATTEMPT_SUBMIT", "process.QB_ATTEMPT_EXPIRE", "process.QB_PENDING_SETTLE",
                "process.QB_PENDING_PAY", "process.QB_PUBLICATION_FUNDS_RESTORED", "process.QB_PUBLICATION_FUNDED",
                "process.QB_PUBLICATION_STATS_REFRESH", "process.QB_WALLET_DEV_CREDIT", "entity.QbAttempt",
                "entity.QbPublicationCard", "entity.QbPublicationView", "entity.QbPublicationStats",
                "entity.QbWallet", "query.qb.app.feed", "query.qb.app.publication",
                "query.qb.app.publication-tiers", "query.qb.app.history", "query.qb.admin.attempts",
                "query.qb.admin.wallets", "query.qb.system.publication-stats");
        // Q6a: top-ups, refunds, disputes and the reconciliation; one task title per reason.
        assertThat(en.stringPropertyNames()).containsAll(WalletCodes.ALL)
            .containsAll(TopUpChecks.REASONS.stream().map(r -> "task.qb.topup-check." + r).toList())
            .containsAll(RefundMath.REASONS.stream().map(r -> "task.qb.refund-check." + r).toList())
            .contains("task.qb.recon-diff", "param.qb.topup.min", "param.qb.topup.max", "entity.QbTopUp",
                "entity.QbReconRun", "entity.QbReconItem", "process.QB_TOPUP_START", "process.QB_TOPUP_OPENED",
                "process.QB_TOPUP_OPEN_FAILED", "process.QB_TOPUP_CONFIRM", "process.QB_TOPUP_EXPIRE",
                "process.QB_TOPUP_CHECK", "process.QB_TOPUP_CHECKED", "process.QB_TOPUP_CHECK_FAILED",
                "process.QB_TOPUP_FEE_RECORD", "process.QB_TOPUP_FEE_FAILED", "process.QB_TOPUP_REFUNDED",
                "process.QB_TOPUP_DISPUTE_OPENED", "process.QB_TOPUP_DISPUTE_CLOSED", "process.QB_RECONCILE_RUN",
                "query.qb.sponsor.wallet", "query.qb.sponsor.topups", "query.qb.app.wallet", "query.qb.app.ledger",
                "query.qb.admin.topups", "query.qb.admin.recon-runs", "query.qb.admin.recon-items");
        // Q6b: payout accounts, transfers and the bank payouts.
        assertThat(en.stringPropertyNames())
            .containsAll(com.jabiz.quizbuks.wallet.PayoutChecks.ACCOUNT_REASONS.stream()
                .map(r -> "task.qb.payout-check." + r).toList())
            .containsAll(com.jabiz.quizbuks.wallet.PayoutChecks.TRANSFER_REASONS.stream()
                .map(r -> "task.qb.transfer-check." + r).toList())
            .contains("approval.subject.qb.transfer", "param.qb.transfer.fee", "entity.QbPayoutAccount",
                "entity.QbPayoutOnboarding", "entity.QbTransfer", "entity.QbStripePayout", "process.QB_PAYOUT_ONBOARD",
                "process.QB_PAYOUT_ONBOARD_READY", "process.QB_PAYOUT_ONBOARD_FAILED",
                "process.QB_PAYOUT_ACCOUNT_UPDATED", "process.QB_PAYOUT_ACCOUNT_DEAUTHORIZED",
                "process.QB_TAKER_WALLET_SYNC", "process.QB_TAKER_WALLET_RESYNC", "process.QB_TRANSFER_CREATE",
                "process.QB_TRANSFER_APPROVAL_RESULT", "process.QB_TRANSFER_SENT", "process.QB_TRANSFER_SEND_FAILED",
                "process.QB_TRANSFER_CHECK", "process.QB_TRANSFER_CHECKED", "process.QB_TRANSFER_CHECK_FAILED",
                "process.QB_TRANSFER_REVERSED", "process.QB_STRIPE_PAYOUT_RECORD", "process.QB_STRIPE_PAYOUT_FAILED",
                "query.qb.app.payout-account", "query.qb.admin.transfers", "query.qb.admin.payout-accounts",
                "task.qb.topup-check.FEE_CURRENCY");
        // Q9b: the sponsor's transactions and their totals.
        assertThat(en.stringPropertyNames()).contains("query.qb.sponsor.transactions",
            "query.qb.sponsor.transactions.amount", "query.qb.sponsor.transactions.userName",
            "query.qb.sponsor.transaction-summary", "query.qb.sponsor.transaction-summary.topUpRefundedAmount");
        // Q9a: the money of the admin pages, in templates of their own (finance only).
        assertThat(en.stringPropertyNames()).contains("query.qb.admin.publication-funds",
            "query.qb.admin.publication-funds.fundsShort", "query.qb.admin.attempt-rewards",
            "query.qb.admin.attempt-rewards.reward")
            .doesNotContain("query.qb.admin.publications.fundsShort", "query.qb.admin.attempts.reward");
        // Q29: the sponsor's mail server, its processes and codes, the template and the test mail's texts.
        assertThat(en.stringPropertyNames()).containsAll(com.jabiz.quizbuks.mailserver.MailServerCodes.ALL)
            .contains("entity.QbSponsorMailServer", "entity.QbSponsorMailServer.sealedPassword",
                "process.QB_MAIL_SERVER_SET", "process.QB_MAIL_SERVER_REMOVE", "QB_INVITATION_NO_MAIL_SERVER",
                "query.qb.sponsor.mail-server", "query.qb.sponsor.mail-server.lastError",
                "qb.mail-server.test.subject", "qb.mail-server.test.body");
        // Q9c: finance's pages and the monthly reports (titles and every column: the exports' headings).
        assertThat(en.stringPropertyNames()).contains("query.qb.admin.monthly", "query.qb.admin.monthly.category",
            "query.qb.admin.monthly.transactionCount", "query.qb.admin.monthly.sponsorWallets",
            "query.qb.admin.balances", "query.qb.admin.balances.opening", "query.qb.admin.balances.closing",
            "query.qb.admin.balances.matches", "query.qb.admin.finance-summary",
            "query.qb.admin.finance-summary.transfersInReview", "query.qb.admin.transfers.stale",
            "query.qb.admin.transfers.held");
        // Q9d: the journal export, the mapping and issuer parameters, the receipt (its title, blocks and labels).
        assertThat(en.stringPropertyNames()).containsAll(com.jabiz.quizbuks.journal.JournalCodes.ALL)
            .containsAll(com.jabiz.quizbuks.setup.QbParams.JOURNAL_ACCOUNTS.stream().map(k -> "param." + k).toList())
            .containsAll(com.jabiz.quizbuks.setup.QbParams.ISSUER.stream().map(k -> "param." + k).toList())
            .contains("process.QB_JOURNAL_PREVIEW", "process.QB_JOURNAL_EXPORT", "process.QB_JOURNAL_EXPORT_CONFIRM",
                "process.QB_TOPUP_RECEIPT_ISSUE", "entity.QbJournalExport", "entity.QbJournalExport.voucherNo",
                "entity.QbJournalExportConfirmation", "entity.QbTopUpReceipt", "query.qb.admin.journal-exports",
                "query.qb.admin.journal-exports.externalVoucherNo", "query.qb.admin.journal-mapping",
                "query.qb.admin.journal-mapping.externalCode", "query.qb.system.journal-detail",
                "query.qb.system.journal-summary", "query.qb.system.journal-parts",
                "query.qb.system.journal-open-transactions", "query.qb.admin.journal-export-parts",
                "query.qb.admin.journal-exports.exportedAt", "process.QB_JOURNAL_DETAIL_PART",
                "entity.QbJournalExportPart", "entity.QbJournalExport.periodEnd", "document.qb.topup_receipt.paidIn",
                "QB_RECEIPT_REFUNDED",
                "query.qb.sponsor.topup-receipt", "query.qb.sponsor.receipt-issuer", "document.qb.topup_receipt",
                "document.qb.topup_receipt.issuer", "document.qb.topup_receipt.sponsor",
                "document.qb.topup_receipt.note", "document.qb.topup_receipt.amount", "QB_RECEIPT_NOT_PAID",
                "QB_RECEIPT_NO_ISSUER");
        // Q7c: the inbox, announcements and notices; every kind of message has its title and text (Q7-15), every kind of
        // legal text its name in the notice of a new version.
        assertThat(en.stringPropertyNames()).containsAll(com.jabiz.quizbuks.messaging.BroadcastCodes.ALL)
            .containsAll(com.jabiz.quizbuks.messaging.QbInbox.MESSAGE_KINDS.stream()
                .flatMap(k -> java.util.stream.Stream.of("qb.msg." + k + ".title", "qb.msg." + k + ".body")).toList())
            .containsAll(com.jabiz.quizbuks.messaging.QbLegal.KINDS.stream()
                .map(k -> "qb.broadcast.legal.kind." + k).toList())
            .contains("qb.broadcast.legal.title", "qb.broadcast.legal.body", "entity.QbMessage", "entity.QbBroadcast",
                "entity.QbBroadcastFeed", "entity.QbBroadcastReceipt", "entity.QbInboxState",
                "process.QB_MESSAGE_FROM_EVENT", "process.QB_PAYOUT_REMINDER", "process.QB_BROADCAST_SAVE",
                "process.QB_ADMIN_BROADCAST_WITHDRAW", "process.QB_MESSAGE_MARK", "process.QB_INBOX_SETTINGS_SAVE",
                "query.qb.app.inbox", "query.qb.app.inbox-unread", "query.qb.sponsor.broadcasts",
                "query.qb.admin.broadcasts", "param.qb.broadcast.sponsor.max-per-publication",
                "param.qb.payout.reminder-days");
        assertThat(en.stringPropertyNames()).allSatisfy(key -> assertThat(en.getProperty(key)).as(key).isNotBlank());
    }
    @Test
    void digitalPrizesHaveTheirTexts() throws IOException {
        // Q33: the codes, the processes, the parameter, the two entities and their fields, the tasks, the states in
        // words and the templates, in every language.
        for (String language : List.of("en", "zh", "ja")) {
            Properties texts = load(language);
            assertThat(texts.stringPropertyNames()).as(language)
                .containsAll(com.jabiz.quizbuks.reward.RewardCodes.ALL)
                .containsAll(com.jabiz.quizbuks.referral.ReferralCodes.ALL)
                .contains("QB_DIGITAL_DELIVERY_INVALID", "QB_DIGITAL_SEND_DAYS_RANGE", "QB_DIGITAL_POOL_SHORT",
                    "QB_DIGITAL_PRIZE_STATE", "QB_DIGITAL_UNREADABLE", "QB_DIGITAL_DISPUTE_NOTE",
                    "QB_DIGITAL_RESOLUTION", "QB_DIGITAL_CODES_EMPTY", "QB_DIGITAL_CODES_TOO_MANY",
                    "QB_DIGITAL_CODE_TOO_LONG", "QB_DIGITAL_NOT_POOLED", "QB_DIGITAL_POOL_LOCKED", "QB_REWARD_DIGITAL",
                    "QB_REWARD_DIGITAL_DUE", "process.QB_DIGITAL_CODES_LOAD", "process.QB_DIGITAL_CODES_REVOKE",
                    "process.QB_DIGITAL_PRIZE_OPEN", "process.QB_DIGITAL_PRIZE_CONFIRM",
                    "process.QB_DIGITAL_PRIZE_DISPUTE", "process.QB_DIGITAL_PRIZE_RESOLVE",
                    "param.qb.reward.digital.send-days", "task.qb.digital-prize.dispute", "task.qb.digital-prize.send",
                    "entity.QbDigitalPrize", "entity.QbDigitalPrize.sealedContent", "entity.QbDigitalCode",
                    "entity.QbDigitalCode.sealedContent", "entity.QbPublication.digitalDelivery",
                    "entity.QbPublicationCard.sealedDigitalContent", "query.qb.sponsor.digital-codes",
                    "query.qb.sponsor.digital-pool-summary", "query.qb.sponsor.digital-prizes",
                    "query.qb.admin.digital-prizes", "query.qb.app.history.digitalStatus",
                    "query.qb.app.feed.digitalDelivery", "query.qb.public.publication.digitalDescription")
                .containsAll(com.jabiz.quizbuks.reward.DigitalPrizeStatus.ALL.stream()
                    .map(k -> com.jabiz.quizbuks.reward.QbDigitalPrizes.STATUS_MESSAGE_PREFIX + k).toList())
                .containsAll(com.jabiz.quizbuks.messaging.QbInbox.DIGITAL_KINDS.stream()
                    .flatMap(k -> java.util.stream.Stream.of("qb.msg." + k + ".title", "qb.msg." + k + ".body"))
                    .toList());
        }
    }

    @Test
    void aiGenerationHasItsTexts() throws IOException {
        // Q8a: the codes, the processes, the parameters, the two entities and the templates.
        Properties en = load("en");
        assertThat(en.stringPropertyNames()).containsAll(com.jabiz.quizbuks.content.ai.AiCodes.ALL)
            .containsAll(com.jabiz.quizbuks.setup.QbParams.AI_CONTROLLED.stream().map(k -> "param." + k).toList())
            .contains("process.QB_AI_QUESTIONS_REQUEST", "process.QB_AI_JOB_COMPLETED", "process.QB_AI_JOB_FAILED",
                "process.QB_AI_ACCEPT", "process.QB_AI_DISCARD", "process.QB_AI_CANCEL", "process.QB_AI_EXPIRE",
                "process.QB_AI_JOB_CANCELLED",
                "entity.QbAiJob", "entity.QbAiUsage", "entity.QbQuestion.aiJobId", "query.qb.sponsor.ai-jobs",
                "query.qb.sponsor.ai-usage", "query.qb.admin.ai-usage", "query.qb.admin.ai-jobs",
                "query.qb.admin.ai-settings", "query.qb.system.ai-expired", "param.qb.ai.candidates.expire-days");
    }

    /** QB0–QB6: the group processes, codes, parameter and fields have their texts in the three languages. */
    @Test
    void questionGroupsHaveTheirTexts() throws IOException {
        for (String language : java.util.List.of("en", "zh", "ja")) {
            assertThat(load(language).stringPropertyNames()).as(language)
                .contains("process.QB_QUESTION_GROUP_CREATE", "process.QB_QUESTION_GROUP_RENAME",
                    "process.QB_QUESTION_GROUP_REORDER", "process.QB_QUESTION_GROUP_DELETE",
                    "process.QB_QUESTION_GROUP_SET", "process.QB_QUESTION_CONFIRM", "param.qb.content.max-groups",
                    "entity.QbQuiz.questionGroups", "entity.QbQuestion.groupId", "entity.QbQuestion.aiUnconfirmed",
                    "entity.QbPublication.pickByGroup", "entity.QbPublicationCard.pickByGroup",
                    com.jabiz.quizbuks.content.ContentCodes.GROUP_TOO_MANY,
                    com.jabiz.quizbuks.content.ContentCodes.GROUP_NAME_BLANK,
                    com.jabiz.quizbuks.content.ContentCodes.GROUP_NAME_TOO_LONG,
                    com.jabiz.quizbuks.content.ContentCodes.GROUP_NAME_TAKEN,
                    com.jabiz.quizbuks.content.ContentCodes.GROUP_UNKNOWN,
                    com.jabiz.quizbuks.content.ContentCodes.AI_UNCONFIRMED,
                    com.jabiz.quizbuks.publishing.PublishingCodes.PICK_GROUP_AND_DIFFICULTY,
                    com.jabiz.quizbuks.publishing.PublishingCodes.PICK_GROUP_INVALID,
                    com.jabiz.quizbuks.publishing.PublishingCodes.PICK_GROUP_UNKNOWN,
                    com.jabiz.quizbuks.publishing.PublishingCodes.PICK_GROUP_SHORT);
        }
    }

    /**
     * F-M9b (#707 review M2): the AI credit's refusals a Sponsor reads name no currency, the amounts in points as the
     * app shows every amount (Q61: Kudos, 学分, クドス).
     */
    @Test
    void theAiCreditsRefusalsNameNoCurrency() throws IOException {
        java.util.List<String> codes = java.util.List.of("QB_AI_CREDIT_SHORT", "QB_AI_CREDIT_MIN",
            "QB_AI_CREDIT_FUNDS_SHORT", "QB_AI_CREDIT_RETURN_ABOVE", "QB_AI_FEE_TAX_UNSET");
        java.util.Map<String, String> unit = java.util.Map.of("en", "Kudos", "zh", "学分", "ja", "クドス");
        for (String language : java.util.List.of("en", "zh", "ja")) {
            Properties texts = load(language);
            for (String code : codes) {
                String text = texts.getProperty(code);
                assertThat(text).as(language + " " + code).isNotBlank()
                    .doesNotContainPattern("(?i)\\byen\\b|円|日元|JPY");
                if (text.contains("{")) {
                    assertThat(text).as(language + " " + code + " names its amounts in points")
                        .contains(unit.get(language));
                }
            }
        }
    }

    /**
     * The owner, 2026-12-28 (「平台收的费用一律不写「¥」」): what a Sponsor or an operator reads about a platform fee or
     * the platform fee account (mails, refusals, the notices before an account is deleted, the column names of their
     * own lists) names no currency; an amount is in points, as the pages write it. Documents for the accountant (the
     * invoice, the statement, finance's reports) are not in this list.
     */
    @Test
    void whatThePlatformChargesNamesNoCurrency() throws IOException {
        java.util.List<String> keys = java.util.List.of("QB_FEE_UNPAID", "QB_DISTRIBUTION_DEPOSIT_RANGE",
            "QB_EXPOSURE_DEPOSIT_RANGE", "mail.qb.fee.invoice-issued.body", "mail.qb.fee.invoice-overdue.body",
            "mail.qb.fee.auto-paid.body", "qb.mail.invoice-voided.refunded", "mail.qb.fee-credit.expiring.body",
            "erasure.notice.qb.fee-unpaid", "erasure.notice.qb.fee-shortfall", "erasure.notice.qb.deposits-held",
            "erasure.notice.qb.ai-credit", "erasure.notice.qb.gift-void", "erasure.notice.qb.cash-left",
            "query.qb.sponsor.money-ledger.amount", "query.qb.operator.fee-credit-onboarding.amount");
        java.util.List<String> prefixes = java.util.List.of("query.qb.sponsor.wallet.", "query.qb.sponsor.fee-charges.",
            "query.qb.sponsor.fee-invoices.", "query.qb.sponsor.fee-uninvoiced.", "query.qb.operator.sponsor-billing.",
            "query.qb.operator.sponsor-ai.");
        java.util.Map<String, String> unit = java.util.Map.of("en", "Kudos", "zh", "学分", "ja", "クドス");
        for (String language : java.util.List.of("en", "zh", "ja")) {
            Properties texts = load(language);
            for (String key : keys) {
                assertThat(texts.getProperty(key)).as(language + " " + key).isNotBlank()
                    .doesNotContainPattern("(?i)\\byen\\b|円|日元|JPY|¥").contains(unit.get(language));
            }
            for (String name : texts.stringPropertyNames()) {
                if (prefixes.stream().anyMatch(name::startsWith)) {
                    assertThat(texts.getProperty(name)).as(language + " " + name)
                        .doesNotContainPattern("(?i)\\byen\\b|円|日元|JPY|¥");
                }
            }
        }
    }

    @Test
    void matchingHasItsTexts() throws IOException {
        // Q47: the codes, the processes and the two entities.
        Properties en = load("en");
        assertThat(en.stringPropertyNames()).containsAll(com.jabiz.quizbuks.audience.AudienceCodes.ALL)
            .contains("process.QB_PROFILE_ATTRIBUTES_SAVE", "process.QB_PUBLICATION_AUDIENCE_SAVE",
                "process.QB_AUDIENCE_COUNT", "entity.QbProfileAttribute", "entity.QbPublicationCriterion",
                "query.qb.app.publication.matched");
    }
}
