package com.jabiz.quizbuks.console;

import com.jabiz.console.ConsoleSource;
import com.jabiz.console.ConsoleView;
import com.jabiz.quizbuks.help.QbHelp;
import com.jabiz.quizbuks.wallet.TopUpStatus;
import com.jabiz.quizbuks.wallet.TransferStatus;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * The first admin pages described for clients that generate the administration (plan Q116, platform decision D85;
 * docs/design/12-frontend.md section 15): topics, the finance to-dos and the help desk. The admin extension's own
 * pages stay; each description names the same page there ({@code legacy}, from the site's root).
 */
@Configuration
class QbConsole {

    static final String CONTENT = "content";
    static final String FINANCE = "finance";
    static final String HELP = "help";

    static final String TOPICS = "qb.topics";
    static final String BANK_TOPUPS = "qb.bank-topups";
    static final String BANK_TOPUP = "qb.bank-topup";
    static final String MANUAL_CREDITS = "qb.manual-credits";
    static final String MANUAL_CREDIT = "qb.manual-credit";
    static final String BANK_WITHDRAWALS = "qb.bank-withdrawals";
    static final String HELP_THREADS = "qb.help";
    static final String HELP_THREAD = "qb.help-thread";

    /** The admin frontend's root: the old pages' paths start there. */
    private static final String ADMIN = "/admin";

    private static final String ACTIVE = "ACTIVE";
    private static final String INACTIVE = "INACTIVE";

    @Bean
    ConsoleView qbConsoleTopics() {
        // The admin extension's conditions in one column (state): a merged word takes no action.
        return ConsoleView.list(TOPICS, page -> page
            .group(CONTENT).order(10)
            .legacy(ADMIN + "/qb/topics")
            .source("qb.admin.topics")
            .rowAction("QB_TOPIC_RENAME", action -> action.input("topicId", "topicId").when("state", ACTIVE, INACTIVE))
            .rowAction("QB_TOPIC_DEACTIVATE", action -> action.input("topicId", "topicId").when("state", ACTIVE))
            .rowAction("QB_TOPIC_REACTIVATE", action -> action.input("topicId", "topicId").when("state", INACTIVE))
            .rowAction("QB_TOPIC_MERGE", action -> action.input("topicId", "topicId").when("state", ACTIVE, INACTIVE))
            .pageAction("QB_TOPIC_ADD"));
    }

    @Bean
    ConsoleView qbConsoleBankTopUps() {
        return ConsoleView.list(BANK_TOPUPS, page -> page
            .group(FINANCE).order(10)
            .legacy(ADMIN + "/qb/finance/bank-topups")
            .source("qb.admin.bank-topups")
            .opens(BANK_TOPUP, "topUpId")
            // Finance records what it found on the statement; the amount starts as what the sponsor asked for.
            .rowAction("QB_TOPUP_BANK_RECORD", action -> action.input("topUpId", "topUpId")
                .prefill("amount", "requestedAmount")
                .when("status", TopUpStatus.AWAITING, TopUpStatus.REPORTED, TopUpStatus.EXPIRED,
                    TopUpStatus.CANCELLED)));
    }

    @Bean
    ConsoleView qbConsoleBankTopUp() {
        return ConsoleView.detail(BANK_TOPUP, page -> page
            .group(FINANCE).order(11)
            .legacy(ADMIN + "/qb/finance/bank-topups/{topUpId}")
            .key("topUpId")
            .summary("qb.admin.bank-topups")
            .approval("pendingApprovalId"));
    }

    @Bean
    ConsoleView qbConsoleManualCredits() {
        // Recording a manual credit picks the sponsor from a list: it stays on the old page for now (plan Q116 §1).
        return ConsoleView.list(MANUAL_CREDITS, page -> page
            .group(FINANCE).order(20)
            .legacy(ADMIN + "/qb/finance/manual-credits")
            .source("qb.admin.manual-credits")
            .opens(MANUAL_CREDIT, "topUpId"));
    }

    @Bean
    ConsoleView qbConsoleManualCredit() {
        return ConsoleView.detail(MANUAL_CREDIT, page -> page
            .group(FINANCE).order(21)
            .legacy(ADMIN + "/qb/finance/manual-credits/{topUpId}")
            .key("topUpId")
            .summary("qb.admin.manual-credits")
            .approval("pendingApprovalId"));
    }

    @Bean
    ConsoleView qbConsoleBankWithdrawals() {
        // Showing the account number in the clear (reveal) stays on the old page (plan Q116 §1).
        return ConsoleView.list(BANK_WITHDRAWALS, page -> page
            .group(FINANCE).order(30)
            .legacy(ADMIN + "/qb/finance/bank-withdrawals")
            .source("qb.admin.bank-withdrawals")
            .rowAction("QB_WITHDRAWAL_PAID", action -> action.input("transferId", "transferId")
                .when("status", TransferStatus.SENDING))
            .rowAction("QB_WITHDRAWAL_RETURNED", action -> action.input("transferId", "transferId")
                .when("status", TransferStatus.SENDING)));
    }

    @Bean
    ConsoleView qbConsoleHelpThreads() {
        return ConsoleView.list(HELP_THREADS, page -> page
            .group(HELP).order(10)
            .legacy(ADMIN + "/qb/help")
            .tab("waiting", ConsoleSource.template("qb.admin.help-threads").param("open", true)
                .param("waitingFor", QbHelp.WAIT_STAFF))
            .tab("open", ConsoleSource.template("qb.admin.help-threads").param("open", true))
            .tab("all", ConsoleSource.template("qb.admin.help-threads"))
            .opens(HELP_THREAD, "threadId"));
    }

    @Bean
    ConsoleView qbConsoleHelpThread() {
        return ConsoleView.detail(HELP_THREAD, page -> page
            .group(HELP).order(20)
            .legacy(ADMIN + "/qb/help/{threadId}")
            .key("threadId")
            .summary("qb.admin.help-threads")
            .section("messages", "qb.admin.help-messages")
            .action("QB_HELP_REPLY", action -> action.input("threadId", "threadId")
                .when("status", QbHelp.ESCALATED)));
    }
}
