package com.jabiz.quizbuks.console;

import com.jabiz.console.ConsoleView;
import com.jabiz.quizbuks.operator.OperatorWithdrawals;
import com.jabiz.quizbuks.setup.QbParams;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * The finance pages of the second batch described for OneDesk (plan Q117b; see {@link QbConsole}). The fees page
 * itself (several tabs, a sponsor picked from a list, a credit note checked before it is sent) stays on the old admin;
 * a fee request's own page is described, for its approval. The settlements' export stays there too.
 */
@Configuration
class QbConsoleFinance {

    private static final String ADMIN = "/admin";

    @Bean
    ConsoleView qbConsoleTopUps() {
        return ConsoleView.list("qb.topups", page -> page
            .group(QbConsole.FINANCE).order(40)
            .legacy(ADMIN + "/qb/finance/topups")
            .source("qb.admin.topups"));
    }

    @Bean
    ConsoleView qbConsoleOperatorWithdrawals() {
        // Paying one asks another administrator's approval, which the platform's approvals show (as on the old page).
        return ConsoleView.list("qb.operator-withdrawals", page -> page
            .group(QbConsole.FINANCE).order(50)
            .legacy(ADMIN + "/qb/finance/operator-withdrawals")
            .source("qb.admin.operator-withdrawals")
            .rowAction(OperatorWithdrawals.PAY, action -> action.input("withdrawalId", "withdrawalId")
                .when("status", OperatorWithdrawals.REQUESTED))
            .rowAction(OperatorWithdrawals.REJECT, action -> action.input("withdrawalId", "withdrawalId")
                .when("status", OperatorWithdrawals.REQUESTED)));
    }

    @Bean
    ConsoleView qbConsoleDistributionSettlements() {
        return ConsoleView.list("qb.distribution-settlements", page -> page
            .group(QbConsole.FINANCE).order(60)
            .legacy(ADMIN + "/qb/finance/distribution-settlements")
            .source("qb.admin.distribution-settlements"));
    }

    @Bean
    ConsoleView qbConsoleExposureSettlements() {
        return ConsoleView.list("qb.exposure-settlements", page -> page
            .group(QbConsole.FINANCE).order(70)
            .legacy(ADMIN + "/qb/finance/exposure-settlements")
            .source("qb.admin.exposure-settlements"));
    }

    @Bean
    ConsoleView qbConsoleFeeRequest() {
        // Opened from its approval: the requests are listed on the fees page, which stays on the old admin.
        return ConsoleView.detail("qb.fee-request", page -> page
            .group(QbConsole.FINANCE).order(80)
            .legacy(ADMIN + "/qb/finance/fees/requests/{requestId}")
            .key("requestId")
            .summary("qb.admin.fee-requests")
            .section("invoice", "qb.admin.fee-invoices")
            .approval("approvalRequestId"));
    }

    @Bean
    ConsoleView qbConsoleJournalMapping() {
        return ConsoleView.list("qb.journal-mapping", page -> page
            .group(QbConsole.FINANCE).order(90)
            .legacy(ADMIN + "/qb/finance/journal/mapping")
            .source("qb.admin.journal-mapping"));
    }

    @Bean
    ConsoleView qbConsoleJournalAccounts() {
        // The same mapping as controlled settings: one changes only by a proposal another administrator publishes.
        return ConsoleView.controlled("qb.journal-accounts", page -> page
            .group(QbConsole.FINANCE).order(91)
            .legacy(ADMIN + "/qb/finance/journal/mapping")
            .params(QbParams.JOURNAL_ACCOUNTS.toArray(String[]::new)));
    }
}
