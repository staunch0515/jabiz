package com.jabiz.quizbuks.it;

import com.jabiz.process.ProcessAccess;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.setup.QbRoles;
import com.jabiz.runtime.process.ProcessRegistry;
import com.jabiz.runtime.test.TestTokens;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;

import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Who may start the QuizBuks processes (platform decision D41): the system's hand-off points (approval results, the
 * items of the jobs) run as the system only, the release of a removed quiz's files only
 * as a sub-process of its removal. No caller starts them through the process API, whatever their permissions.
 */
class ProcessAccessIT extends QbItSupport {

    private static final ParameterizedTypeReference<List<Map<String, Object>>> LIST =
        new ParameterizedTypeReference<>() {};

    /** The QuizBuks processes not open to callers, by kind; every other QuizBuks process is open. */
    private static final Map<String, ProcessAccess> CLOSED = Map.ofEntries(
        Map.entry("QB_SPONSOR_APPROVAL_RESULT", ProcessAccess.INTERNAL),
        Map.entry("QB_SPONSOR_PAGE_APPROVAL_RESULT", ProcessAccess.INTERNAL),
        // Q125: the operator's decision on an application, and the one-time carry-over (job).
        Map.entry("QB_SPONSOR_FEATURE_APPROVAL_RESULT", ProcessAccess.INTERNAL),
        Map.entry("QB_SPONSOR_FEATURE_CARRY", ProcessAccess.INTERNAL),
        Map.entry("QB_MAIL_SPONSOR_FEATURE", ProcessAccess.INTERNAL),
        // F-M3: the verification's review decided, and the top-up of a verified company (event and daily job).
        Map.entry("QB_SPONSOR_VERIFICATION_APPROVAL_RESULT", ProcessAccess.INTERNAL),
        Map.entry("QB_TREE_APPROVAL_RESULT", ProcessAccess.INTERNAL),
        Map.entry("QB_TREE_EVALUATE", ProcessAccess.INTERNAL),
        Map.entry("QB_TREE_LIT_REVOKE_APPROVAL_RESULT", ProcessAccess.INTERNAL),
        Map.entry("QB_TREE_CHECK_RUN", ProcessAccess.INTERNAL),
        Map.entry("QB_TREE_REVIEW_REMIND", ProcessAccess.INTERNAL),
        Map.entry("QB_TREE_NODE_COUNT", ProcessAccess.INTERNAL),
        // F-S5a: the certificates of the nodes a person lit written (events and a job).
        Map.entry("QB_TREE_LIT_CERTIFICATE", ProcessAccess.INTERNAL),
        Map.entry("QB_PUBLICATION_TREE_END", ProcessAccess.SUB_PROCESS_ONLY),
        // Q127: the minute's job ends a video publication whose planned viewers have all watched.
        Map.entry("QB_PUBLICATION_VIEWS_END", ProcessAccess.INTERNAL),
        Map.entry("QB_PUBLICATION_APPROVAL_RESULT", ProcessAccess.INTERNAL),
        Map.entry("QB_PUBLICATION_BAN_PAUSE", ProcessAccess.SUB_PROCESS_ONLY),
        Map.entry("QB_PUBLICATION_BENEFIT_PAUSE", ProcessAccess.SUB_PROCESS_ONLY),
        // Q72: after a sponsor's account was erased (on jabiz.account.erased), and its sub-process.
        Map.entry("QB_SPONSOR_ERASED", ProcessAccess.INTERNAL),
        Map.entry("QB_PUBLICATION_ERASED_END", ProcessAccess.SUB_PROCESS_ONLY),
        // F-M15 b: the wind-up of an erased sponsor's money.
        Map.entry("QB_SPONSOR_CLOSURE_REGISTER", ProcessAccess.INTERNAL),
        // Three languages package 2: consumes qb.sponsor.company-name.ready (the AI's name of the company).
        Map.entry("QB_SPONSOR_COMPANY_NAME_FILL", ProcessAccess.INTERNAL),
        // F-LAUNCH Q3: the first launch's own steps (run by FIRST_LAUNCH_STEP or the account-ready hook only).
        Map.entry("QB_FIRST_LAUNCH_PARAM", ProcessAccess.INTERNAL),
        Map.entry("QB_FIRST_LAUNCH_APPROVE", ProcessAccess.INTERNAL),
        Map.entry("QB_FIRST_LAUNCH_GATE", ProcessAccess.INTERNAL),
        Map.entry("QB_FIRST_LAUNCH_LEGAL", ProcessAccess.INTERNAL),
        Map.entry("QB_FIRST_LAUNCH_FAQ", ProcessAccess.INTERNAL),
        Map.entry("QB_FIRST_LAUNCH_READY", ProcessAccess.INTERNAL),
        Map.entry("QB_FIRST_LAUNCH_LEAD", ProcessAccess.SUB_PROCESS_ONLY),
        Map.entry("QB_LAUNCH_MEMBER_ADD", ProcessAccess.SUB_PROCESS_ONLY),
        // Q119m: another account of the run made one of an operator's sponsors.
        Map.entry("QB_FIRST_LAUNCH_SPONSOR", ProcessAccess.INTERNAL),
        Map.entry("QB_FEE_CREDIT_VOID_LOT", ProcessAccess.SUB_PROCESS_ONLY),
        Map.entry("QB_FEE_CREDIT_NOTE_GIVE_BACK", ProcessAccess.SUB_PROCESS_ONLY),
        Map.entry("QB_SPONSOR_MONEY_CLOSE", ProcessAccess.INTERNAL),
        Map.entry("QB_SPONSOR_CLOSE_WITHDRAW", ProcessAccess.SUB_PROCESS_ONLY),
        Map.entry("QB_PUBLICATION_COMPLETION_MOVE", ProcessAccess.SUB_PROCESS_ONLY),
        Map.entry("QB_PUBLICATION_ADVANCE", ProcessAccess.INTERNAL),
        Map.entry("QB_QUIZ_RELEASE_FILES", ProcessAccess.SUB_PROCESS_ONLY),
        // F-F11a: a package import step clears a quiz's content a few rows at a time; only the import runs it.
        Map.entry("QB_QUIZ_CLEAR_CONTENT", ProcessAccess.SUB_PROCESS_ONLY),
        // A part of a journal export's detail (Q9d review H1): only the export runs it, in its transaction.
        Map.entry("QB_JOURNAL_DETAIL_PART", ProcessAccess.SUB_PROCESS_ONLY),
        // S2: the channel's processes, called by QuizBuks for Shopify only.
        Map.entry("QB_CHANNEL_PUBLISH", ProcessAccess.SUB_PROCESS_ONLY),
        Map.entry("QB_CHANNEL_PUBLICATION_MOVE", ProcessAccess.SUB_PROCESS_ONLY),
        Map.entry("QB_CHANNEL_ATTEMPT_START", ProcessAccess.SUB_PROCESS_ONLY),
        Map.entry("QB_CHANNEL_ATTEMPT_SUBMIT", ProcessAccess.SUB_PROCESS_ONLY),
        // Answering (Q5): the expiry of an attempt (the items of a job), the settlement of pending rewards (an
        // event; Q6's top-up confirmation as the system), underfunded publications back on (an event), the
        // statistics (a job).
        Map.entry("QB_ATTEMPT_EXPIRE", ProcessAccess.INTERNAL),
        Map.entry("QB_BENEFIT_ALLOCATION_RELEASE", ProcessAccess.INTERNAL),
        Map.entry("QB_PENDING_SETTLE", ProcessAccess.INTERNAL),
        Map.entry("QB_PENDING_PAY", ProcessAccess.INTERNAL),
        Map.entry("QB_PUBLICATION_FUNDS_RESTORED", ProcessAccess.INTERNAL),
        Map.entry("QB_PUBLICATION_FUNDED", ProcessAccess.INTERNAL),
        Map.entry("QB_PUBLICATION_STATS_REFRESH", ProcessAccess.INTERNAL),
        Map.entry("QB_PUBLICATION_STATS_CHUNK", ProcessAccess.INTERNAL),
        // The sponsors' analytics (Q9e): the items of the job (review M3: one transaction each).
        Map.entry("QB_ANALYTICS_ITEM", ProcessAccess.INTERNAL),
        // F-C2: the daily usage snapshot's item.
        Map.entry("QB_USAGE_SNAPSHOT_ITEM", ProcessAccess.INTERNAL),
        // Top-ups and reconciliation (Q6a): the results of the jobs that call Stripe, Stripe's events, the items of
        // the stale top-ups' job and the daily reconciliation.
        Map.entry("QB_TOPUP_OPENED", ProcessAccess.INTERNAL),
        Map.entry("QB_TOPUP_OPEN_FAILED", ProcessAccess.INTERNAL),
        Map.entry("QB_TOPUP_CONFIRM", ProcessAccess.INTERNAL),
        Map.entry("QB_TOPUP_EXPIRE", ProcessAccess.INTERNAL),
        Map.entry("QB_TOPUP_CHECK", ProcessAccess.INTERNAL),
        Map.entry("QB_TOPUP_CHECKED", ProcessAccess.INTERNAL),
        Map.entry("QB_TOPUP_CHECK_FAILED", ProcessAccess.INTERNAL),
        Map.entry("QB_TOPUP_FEE_RECORD", ProcessAccess.INTERNAL),
        Map.entry("QB_TOPUP_MANUAL_APPROVAL_RESULT", ProcessAccess.INTERNAL),
        Map.entry("QB_TOPUP_FEE_FAILED", ProcessAccess.INTERNAL),
        Map.entry("QB_TOPUP_REFUNDED", ProcessAccess.INTERNAL),
        Map.entry("QB_TOPUP_DISPUTE_OPENED", ProcessAccess.INTERNAL),
        Map.entry("QB_TOPUP_DISPUTE_CLOSED", ProcessAccess.INTERNAL),
        // Q13a: a bank top-up's approval result and its expiry.
        Map.entry("QB_TOPUP_BANK_APPROVAL_RESULT", ProcessAccess.INTERNAL),
        Map.entry("QB_TOPUP_BANK_EXPIRE", ProcessAccess.INTERNAL),
        Map.entry("QB_RECONCILE_RUN", ProcessAccess.INTERNAL),
        Map.entry("QB_RECON_ATTENTION_TASK", ProcessAccess.INTERNAL),
        Map.entry("QB_RECON_TASK_CLOSE", ProcessAccess.INTERNAL),
        Map.entry("QB_PAYOUT_ONBOARD_READY", ProcessAccess.INTERNAL),
        Map.entry("QB_PAYOUT_ONBOARD_FAILED", ProcessAccess.INTERNAL),
        Map.entry("QB_PAYOUT_ACCOUNT_UPDATED", ProcessAccess.INTERNAL),
        Map.entry("QB_PAYOUT_ACCOUNT_DEAUTHORIZED", ProcessAccess.INTERNAL),
        Map.entry("QB_TAKER_WALLET_SYNC", ProcessAccess.INTERNAL),
        Map.entry("QB_TAKER_WALLET_RESYNC", ProcessAccess.INTERNAL),
        Map.entry("QB_TRANSFER_CREATE", ProcessAccess.INTERNAL),
        Map.entry("QB_TRANSFER_APPROVAL_RESULT", ProcessAccess.INTERNAL),
        Map.entry("QB_TRANSFER_SENT", ProcessAccess.INTERNAL),
        Map.entry("QB_TRANSFER_SEND_FAILED", ProcessAccess.INTERNAL),
        Map.entry("QB_TRANSFER_CHECK", ProcessAccess.INTERNAL),
        Map.entry("QB_TRANSFER_CHECKED", ProcessAccess.INTERNAL),
        Map.entry("QB_TRANSFER_CHECK_FAILED", ProcessAccess.INTERNAL),
        Map.entry("QB_TRANSFER_REVERSED", ProcessAccess.INTERNAL),
        Map.entry("QB_STRIPE_PAYOUT_RECORD", ProcessAccess.INTERNAL),
        Map.entry("QB_STRIPE_PAYOUT_FAILED", ProcessAccess.INTERNAL),
        Map.entry("QB_AI_JOB_COMPLETED", ProcessAccess.INTERNAL),
        Map.entry("QB_AI_JOB_FAILED", ProcessAccess.INTERNAL),
        Map.entry("QB_AI_CREDIT_EXPIRE_ITEM", ProcessAccess.INTERNAL),
        Map.entry("QB_AI_CREDIT_GIVE_BACK", ProcessAccess.SUB_PROCESS_ONLY),
        Map.entry("QB_AI_JOBS_ERASED_CANCEL", ProcessAccess.SUB_PROCESS_ONLY),
        Map.entry("QB_AI_JOB_ERASED_CANCEL", ProcessAccess.SUB_PROCESS_ONLY),
        Map.entry("QB_AI_EXPIRE", ProcessAccess.INTERNAL),
        Map.entry("QB_AI_FEE_SETTLE", ProcessAccess.INTERNAL),
        Map.entry("QB_ACHIEVEMENT_EVALUATE", ProcessAccess.INTERNAL),
        Map.entry("QB_ACHIEVEMENT_REVOKE_APPROVAL_RESULT", ProcessAccess.INTERNAL),
        Map.entry("QB_ACHIEVEMENT_REAWARD_ITEM", ProcessAccess.INTERNAL),
        Map.entry("QB_AI_ABSORBED_CHECK", ProcessAccess.INTERNAL),
        Map.entry("QB_AI_CONSULT_RETENTION", ProcessAccess.INTERNAL),
        Map.entry("QB_AI_CONSULT_VISITOR_ASK", ProcessAccess.PUBLIC_VISITOR),
        Map.entry("QB_AI_CONSULT_VISITOR_READ", ProcessAccess.PUBLIC_VISITOR),
        Map.entry("QB_AI_CONSULT_VISITOR_RUN", ProcessAccess.INTERNAL),
        Map.entry("QB_AI_JOB_CANCELLED", ProcessAccess.INTERNAL),
        // Mail (Q7a): the consumers of the transfer, payout account, top-up and publication events, and the items of the
        // hourly job of deferred short-of-funds mail.
        Map.entry("QB_MAIL_TRANSFER", ProcessAccess.INTERNAL),
        // Q124: the sign-in link to the Sponsor app (the event's consumer) and the grant of becoming a Sponsor.
        Map.entry("QB_MAIL_BECOME_SPONSOR", ProcessAccess.INTERNAL),
        Map.entry("QB_BECOME_SPONSOR_GRANT", ProcessAccess.INTERNAL),
        Map.entry("QB_BECOME_SPONSOR_PASS_RECORD", ProcessAccess.INTERNAL),
        Map.entry("QB_MAIL_PAYOUT_ACCOUNT", ProcessAccess.INTERNAL),
        Map.entry("QB_MAIL_TOPUP", ProcessAccess.INTERNAL),
        Map.entry("QB_MAIL_FUNDS_SHORT_DUE", ProcessAccess.INTERNAL),
        // Q119v (R2): the consumers of a prize claim waiting and a new conversation, and the job's items of the deferred
        // ones (at most one an hour per Sponsor and kind).
        Map.entry("QB_MAIL_PRIZE_CLAIM", ProcessAccess.INTERNAL),
        Map.entry("QB_MAIL_CONVERSATION", ProcessAccess.INTERNAL),
        Map.entry("QB_MAIL_WAITING_DUE", ProcessAccess.INTERNAL),
        Map.entry("QB_PUBLICATION_NOTIFY", ProcessAccess.INTERNAL),
        // F-S12: a shared video's review result, and the job ending the publications of one taken down.
        Map.entry("QB_SHARED_VIDEO_APPROVAL_RESULT", ProcessAccess.INTERNAL),
        Map.entry("QB_PUBLICATION_SHARED_VIDEO_END", ProcessAccess.INTERNAL),
        // F-S12 (总控 2026-11-08): a deleted provider's shares withdrawn, part of the erasure only.
        Map.entry("QB_SHARED_VIDEO_ERASED_WITHDRAW", ProcessAccess.SUB_PROCESS_ONLY),
        Map.entry("QB_SITE_PROFILE_REVIEW_CLOSE", ProcessAccess.SUB_PROCESS_ONLY),
        Map.entry("QB_SITE_PROFILE_REVIEW_DONE", ProcessAccess.SUB_PROCESS_ONLY),
        // Q7c: the messages made from events, the reminders, the scheduled sending and a ban's withdrawal.
        Map.entry("QB_MESSAGE_FROM_EVENT", ProcessAccess.INTERNAL),
        Map.entry("QB_PAYOUT_REMINDER", ProcessAccess.INTERNAL),
        Map.entry("QB_BROADCAST_DISPATCH", ProcessAccess.INTERNAL),
        Map.entry("QB_BROADCAST_BAN_WITHDRAW", ProcessAccess.SUB_PROCESS_ONLY),
        // Q7c review: the expiry and the daily statistics.
        Map.entry("QB_BROADCAST_EXPIRE", ProcessAccess.INTERNAL),
        Map.entry("QB_BROADCAST_NOTIFY", ProcessAccess.INTERNAL),
        Map.entry("QB_BROADCAST_STATS", ProcessAccess.INTERNAL),
        Map.entry("QB_CASH_REWARD_OVERDUE", ProcessAccess.INTERNAL),
        // F-S6: the daily content check (job qb.content-check).
        Map.entry("QB_CONTENT_CHECK_RUN", ProcessAccess.INTERNAL),
        Map.entry("QB_CONVERSATION_EXPIRE", ProcessAccess.INTERNAL),
        Map.entry("QB_CRITERION_STATS_REFRESH", ProcessAccess.INTERNAL),
        Map.entry("QB_CASH_REWARD_REMIND", ProcessAccess.INTERNAL),
        Map.entry("QB_REDEMPTION_EXPIRE", ProcessAccess.INTERNAL),
        Map.entry("QB_REDEMPTION_SUSPEND_VOID", ProcessAccess.INTERNAL),
        Map.entry("QB_INVITATION_BOUNCE", ProcessAccess.INTERNAL),
        Map.entry("QB_INVITATION_MAIL", ProcessAccess.INTERNAL),
        Map.entry("QB_REDEMPTION_LAPSE", ProcessAccess.INTERNAL),
        // Q87: the platform fees' charge (a sub-process), its job items, the approval result and the invoice mails.
        Map.entry("QB_FEE_CHARGE", ProcessAccess.SUB_PROCESS_ONLY),
        Map.entry("QB_FEE_SETTLE_ITEM", ProcessAccess.SUB_PROCESS_ONLY),
        Map.entry("QB_FEE_AUTO_PAY_ITEM", ProcessAccess.SUB_PROCESS_ONLY),
        Map.entry("QB_FEE_AUTO_PAY", ProcessAccess.INTERNAL),
        // F-M1: paying a fee from the account, and giving a voided invoice's payment back.
        Map.entry("QB_FEE_SETTLE", ProcessAccess.SUB_PROCESS_ONLY),
        Map.entry("QB_PREPAYMENT_FREEZE", ProcessAccess.SUB_PROCESS_ONLY),
        Map.entry("QB_PREPAYMENT_TOP_UP", ProcessAccess.SUB_PROCESS_ONLY),
        Map.entry("QB_PREPAYMENT_USE", ProcessAccess.SUB_PROCESS_ONLY),
        Map.entry("QB_PREPAYMENT_CHARGE", ProcessAccess.SUB_PROCESS_ONLY),
        Map.entry("QB_PREPAYMENT_RELEASE", ProcessAccess.SUB_PROCESS_ONLY),
        Map.entry("QB_PREPAYMENT_RELEASE_ITEM", ProcessAccess.INTERNAL),
        // F-M6: the distribution fee's settlement (the item of the monthly and the final job).
        Map.entry("QB_DISTRIBUTION_SETTLE", ProcessAccess.INTERNAL),
        Map.entry("QB_EXPOSURE_LOW_NOTICE_ITEM", ProcessAccess.INTERNAL),
        Map.entry("QB_EXPOSURE_SETTLE", ProcessAccess.INTERNAL),
        Map.entry("QB_FEE_REFUND", ProcessAccess.SUB_PROCESS_ONLY),
        // F-M7: the credit note (under its caller's wallet lock), the reminders it closes, and the refund job's item.
        Map.entry("QB_FEE_CREDIT_NOTE_ISSUE", ProcessAccess.SUB_PROCESS_ONLY),
        Map.entry("QB_FEE_CREDIT_NOTE_TASK_CLOSE", ProcessAccess.SUB_PROCESS_ONLY),
        Map.entry("QB_AUDIENCE_REFUND_ITEM", ProcessAccess.INTERNAL),
        // F-M2: the grant (under its caller's wallet lock), the daily expiry and reminder, and the reminder's mail.
        Map.entry("QB_FEE_CREDIT_GRANT", ProcessAccess.SUB_PROCESS_ONLY),
        Map.entry("QB_FEE_CREDIT_EXPIRE", ProcessAccess.INTERNAL),
        Map.entry("QB_FEE_CREDIT_CERTIFIED_TOP_UP", ProcessAccess.INTERNAL),
        Map.entry("QB_FEE_CREDIT_REMIND", ProcessAccess.INTERNAL),
        Map.entry("QB_MAIL_FEE_CREDIT", ProcessAccess.INTERNAL),
        Map.entry("QB_MAIL_FEE_AUTO_PAID", ProcessAccess.INTERNAL),
        Map.entry("QB_MAIL_FEE_PAID_DUE", ProcessAccess.INTERNAL),
        Map.entry("QB_MAIL_FEE_INVOICE_VOIDED", ProcessAccess.INTERNAL),
        Map.entry("QB_FEE_MONTHLY_ITEM", ProcessAccess.INTERNAL),
        // Q88b: the daily settlement of the entry fees (job item).
        Map.entry("QB_ENTRY_FEE_SETTLE", ProcessAccess.INTERNAL),
        Map.entry("QB_FEE_INVOICE_ISSUE_ITEM", ProcessAccess.INTERNAL),
        Map.entry("QB_FEE_OVERDUE_ITEM", ProcessAccess.INTERNAL),
        Map.entry("QB_FEE_REQUEST_APPROVAL_RESULT", ProcessAccess.INTERNAL),
        Map.entry("QB_MAIL_FEE_INVOICE", ProcessAccess.INTERNAL),
        // Q70: the referrals' reward and expiry jobs.
        Map.entry("QB_REFERRAL_EXPIRE", ProcessAccess.INTERNAL), Map.entry("QB_REFERRAL_REWARD", ProcessAccess.INTERNAL),
        // Q48c/d: AI prospecting's job items and the outcomes of its external jobs; Q48b: the operators' settlements.
        Map.entry("QB_PROSPECT_FIND_START", ProcessAccess.INTERNAL),
        Map.entry("QB_PROSPECT_FOUND", ProcessAccess.INTERNAL),
        Map.entry("QB_PROSPECT_FIND_FAILED", ProcessAccess.INTERNAL),
        Map.entry("QB_PROSPECT_FIND_CANCELLED", ProcessAccess.INTERNAL),
        Map.entry("QB_PROSPECT_RESEARCH_START", ProcessAccess.INTERNAL),
        Map.entry("QB_PROSPECT_RESEARCHED", ProcessAccess.INTERNAL),
        Map.entry("QB_PROSPECT_RESEARCH_FAILED", ProcessAccess.INTERNAL),
        Map.entry("QB_PROSPECT_RESEARCH_CANCELLED", ProcessAccess.INTERNAL),
        Map.entry("QB_PROSPECT_SEND", ProcessAccess.INTERNAL),
        Map.entry("QB_PROSPECT_FOLLOW_UP", ProcessAccess.INTERNAL),
        Map.entry("QB_OPERATOR_SETTLEMENT_RUN", ProcessAccess.INTERNAL),
        Map.entry("QB_OPERATOR_SETTLEMENT_APPROVAL_RESULT", ProcessAccess.INTERNAL),
        // Q48e-2: a plan change and a withdrawal, put in effect once approved.
        Map.entry("QB_OPERATOR_PLAN_APPROVAL_RESULT", ProcessAccess.INTERNAL),
        Map.entry("QB_OPERATOR_WITHDRAWAL_APPROVAL_RESULT", ProcessAccess.INTERNAL),
        // F-S1: the daily check of the operators, and the hand-over of a moved sponsor's tasks.
        Map.entry("QB_OPERATOR_CHECK_RUN", ProcessAccess.INTERNAL),
        Map.entry("QB_OPERATOR_TASK_HANDOVER", ProcessAccess.SUB_PROCESS_ONLY),
        Map.entry("QB_OPERATOR_TASK_MOVE", ProcessAccess.SUB_PROCESS_ONLY),
        // F-S11: the daily check of the address database, and writing the refused starts.
        Map.entry("QB_REGION_CHECK_RUN", ProcessAccess.INTERNAL),
        Map.entry("QB_REGION_REFUSALS_FLUSH", ProcessAccess.INTERNAL),
        // F-S13: the end of what used up its exposures (job item), the daily check, and the purchase for F-M8.
        Map.entry("QB_PUBLICATION_EXPOSURE_END", ProcessAccess.INTERNAL),
        Map.entry("QB_EXPOSURE_CHECK_RUN", ProcessAccess.INTERNAL),
        Map.entry("QB_EXPOSURE_PURCHASED_SET", ProcessAccess.SUB_PROCESS_ONLY),
        // Asked by QB_EXPOSURE_REPORT only (the requester, 2026-12-28): whether the caller's watching may count.
        Map.entry("QB_EXPOSURE_ELIGIBLE", ProcessAccess.SUB_PROCESS_ONLY),
        // F-S14: the figures of a shared video's use (job item), the reminder (job item) and the daily check.
        Map.entry("QB_VIDEO_USE_FIGURES_REFRESH", ProcessAccess.INTERNAL),
        Map.entry("QB_VIDEO_USE_REMIND", ProcessAccess.INTERNAL),
        Map.entry("QB_VIDEO_USE_CHECK_RUN", ProcessAccess.INTERNAL),
        // F-C10: the AI help's job outcomes, its daily items and the usage check.
        Map.entry("QB_HELP_JOB_COMPLETED", ProcessAccess.INTERNAL),
        Map.entry("QB_HELP_JOB_FAILED", ProcessAccess.INTERNAL),
        Map.entry("QB_HELP_MATERIALS_BUILD", ProcessAccess.INTERNAL),
        Map.entry("QB_HELP_MATERIALS_NOT_STORED", ProcessAccess.INTERNAL),
        Map.entry("QB_HELP_MATERIALS_STORED", ProcessAccess.INTERNAL),
        Map.entry("QB_HELP_JOB_CANCELLED", ProcessAccess.INTERNAL),
        Map.entry("QB_HELP_RETENTION", ProcessAccess.INTERNAL),
        Map.entry("QB_HELP_AUTO_CLOSE", ProcessAccess.INTERNAL),
        Map.entry("QB_HELP_REMIND", ProcessAccess.INTERNAL),
        Map.entry("QB_HELP_USAGE_CHECK", ProcessAccess.INTERNAL),
        // F-C10: a reassigned Sponsor's help conversations (QB_SPONSOR_OPERATOR_ASSIGN's sub-process).
        Map.entry("QB_HELP_OPERATOR_MOVE", ProcessAccess.SUB_PROCESS_ONLY),

        // F-C4: the retention job's item deleting an old record of a sponsor package's import.
        Map.entry("QB_PACKAGE_IMPORT_EXPIRE", ProcessAccess.INTERNAL),
        // Q119l: a sponsor package is imported only by the first launch, acting as the Sponsor.
        Map.entry("QB_PACKAGE_IMPORT_START", ProcessAccess.SUB_PROCESS_ONLY),
        Map.entry("QB_PACKAGE_IMPORT_STEP", ProcessAccess.SUB_PROCESS_ONLY));

    @Autowired
    ProcessRegistry registry;

    @Autowired
    org.springframework.core.env.Environment environment;

    @Test
    void theClosedProcessesAreDeclaredSo() {
        Map<String, ProcessAccess> declared = registry.all().stream()
            .filter(definition -> definition.name().startsWith("QB_"))
            .filter(definition -> definition.access() != ProcessAccess.OPEN)
            .collect(Collectors.toMap(ProcessDefinition::name, ProcessDefinition::access));
        assertThat(declared).isEqualTo(CLOSED);
    }

    @Test
    void noCallerStartsThemThroughTheProcessApi() {
        List<String> callers = List.of(
            tokenOf("taker", QbRoles.TAKER),
            tokenOf("sponsor", QbRoles.SPONSOR),
            tokenOf("content-admin", QbRoles.ADMIN_CONTENT),
            // Holding the processes' own permissions, which no role grants, does not open them either.
            TestTokens.bearer(tokens, "sponsor-with-system", Stream.concat(
                QbRoles.of(QbRoles.SPONSOR).permissions().stream(), Stream.of(QbPermissions.SPONSOR_SYSTEM,
                    QbPermissions.CONTENT_SYSTEM, QbPermissions.PUBLICATION_SYSTEM, QbPermissions.WALLET_SYSTEM,
                    QbPermissions.PLAY_SYSTEM)).toArray(String[]::new)),
            admin());
        for (String process : CLOSED.keySet()) {
            for (String caller : callers) {
                var result = client.post().uri("/api/processes/" + process + "/latest")
                    .contentType(MediaType.APPLICATION_JSON).header(HttpHeaders.AUTHORIZATION, caller)
                    .bodyValue(Map.of()).exchange().expectBody(MAP).returnResult();
                assertThat(result.getStatus().value()).as(process + " answered " + result.getResponseBody())
                    .isEqualTo(403);
                assertThat(String.valueOf(result.getResponseBody().get("violations"))).as(process)
                    .contains("PROCESS_INTERNAL");
            }
        }
        assertThat(query("SELECT 1 FROM op_process WHERE process_name LIKE 'QB\\_%'")).isEmpty();
    }

    @Test
    void theyAreNotInTheCatalog() {
        List<Map<String, Object>> catalog = client.get().uri("/api/meta/processes")
            .header(HttpHeaders.AUTHORIZATION, admin()).exchange().expectStatus().isOk().expectBody(LIST)
            .returnResult().getResponseBody();
        assertThat(catalog).extracting(entry -> entry.get("name"))
            .contains("QB_SETUP", "QB_QUIZ_DELETE", "QB_PUBLICATION_SUBMIT", "QB_TOPUP_START")
            .doesNotContainAnyElementsOf(CLOSED.keySet());
    }

    /**
     * F-M9b (coordinator 2026-11-14): each AI quote is open to the same callers as its request (permissions and the
     * verified e-mail), so that a quote reads nothing its request could not, and each has a limit per user.
     */
    @Test
    void theAiQuotesAreOpenToTheCallersOfTheirRequestsAndLimited() {
        Map<String, String> quotes = Map.of(
            "QB_AI_QUESTIONS_QUOTE", "QB_AI_QUESTIONS_REQUEST",
            "QB_AI_TRANSLATE_QUOTE", "QB_AI_TRANSLATE_REQUEST",
            "QB_AI_PUBLICATION_TRANSLATE_QUOTE", "QB_AI_PUBLICATION_TRANSLATE_REQUEST",
            "QB_SITE_PROFILE_QUOTE", "QB_SITE_PROFILE_REQUEST");
        quotes.forEach((quote, request) -> {
            ProcessDefinition<?, ?, ?> asked = registry.findLatest(quote).orElseThrow();
            ProcessDefinition<?, ?, ?> theRequest = registry.findLatest(request).orElseThrow();
            assertThat(asked.access()).as(quote).isEqualTo(ProcessAccess.OPEN);
            assertThat(asked.permissions()).as(quote).isEqualTo(theRequest.permissions());
            assertThat(asked.verifiedEmail()).as(quote).isEqualTo(theRequest.verifiedEmail()).isTrue();
            assertThat(environment.getProperty("jabiz.process.rate-limits[" + quote + "].per-user"))
                .as(quote + " is limited per user").isNotNull();
        });
    }

    private String tokenOf(String userId, String roleCode) {
        return TestTokens.bearer(tokens, userId, QbRoles.of(roleCode).permissions().toArray(String[]::new));
    }
}
