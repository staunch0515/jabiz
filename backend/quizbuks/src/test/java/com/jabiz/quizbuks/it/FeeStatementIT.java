package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.fee.FeeCodes;
import com.jabiz.quizbuks.fee.FeeProcesses;
import com.jabiz.quizbuks.fee.FeeRules;
import com.jabiz.quizbuks.fee.FeeStatements;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.quizbuks.wallet.KudosExchanges;
import org.junit.jupiter.api.Test;

import org.springframework.http.HttpHeaders;

import java.time.Duration;
import java.util.ArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * S-3 (board S28 「账单」): the Sponsor's bills one row per month ({@code qb.sponsor.fee-months}) - the month's total and
 * kinds, paid automatically, paid by hand or still owed - and the month's statement PDF
 * ({@value FeeStatements#DOCUMENT}): only for a month that is over and has fees, issued once and given as archived.
 */
class FeeStatementIT extends PlayItSupport {

    static final ZoneId TOKYO = ZoneId.of("Asia/Tokyo");
    private static boolean switched;

    String period() {
        return FeeRules.period(clock.instant(), TOKYO);
    }

    void switches() {
        if (!switched) {
            param(QbParams.FEE_MONTHLY, "1000");
            param(QbParams.KUDOS_SELL_ENABLED, "true");
            param(QbParams.ISSUER_NAME, "QuizBuks Operations K.K.");
            param(QbParams.ISSUER_ADDRESS, "1-2-3 Chiyoda, Tokyo");
            switched = true;
        }
    }

    void param(String key, String value) {
        Map<String, Object> change = run("CONTROL_CHANGE_PROPOSE", proposer(), body("targetEntity", "SysParam",
            "values", Map.of("paramKey", key, "value", value), "reason", "S-3 test"));
        run("CONTROL_CHANGE_PUBLISH", financeAdmin(), body("changeId", change.get("changeId")));
    }

    void cash(String sponsor, long amount) {
        credit(sponsor, amount);
        run(KudosExchanges.SELL, sponsorToken(sponsor), body("amount", amount));
    }

    String charge(String sponsor) {
        return ((FeeProcesses.ItemOutput) systemRun(FeeProcesses.MONTHLY_ITEM,
            body("sponsorId", sponsor, "period", period()))).outcome();
    }

    List<Map<String, Object>> months(String sponsor, String before) {
        return items(FeeStatements.MONTHS_TEMPLATE, sponsorToken(sponsor), Map.of("params", Map.of("before", before)));
    }

    String nextMonth(String period) {
        return java.time.YearMonth.parse(period).plusMonths(1).toString();
    }

    @Test
    void aPrepaidMonthIsPaidAutomaticallyAndItsStatementIsIssuedOnceTheMonthIsOver() {
        switches();
        String sponsor = newSponsor(unique("s-s3-prepaid"));
        cash(sponsor, 5000);
        String month = period();
        assertThat(charge(sponsor)).isEqualTo("CHARGED");
        // The month is not shown before it is over; after, one row: its total, its kind, paid automatically.
        assertThat(months(sponsor, month)).isEmpty();
        assertThat(months(sponsor, nextMonth(month))).singleElement().satisfies(row -> {
            assertThat(row).containsEntry("period", month).containsEntry("total", 1100).containsEntry("state", "PAID_AUTO")
                .containsEntry("owed", 0).containsEntry("openInvoices", 0);
            assertThat(String.valueOf(row.get("kinds"))).contains("\"kind\": \"MONTHLY\"").contains("\"total\": 1100");
            assertThat(row.get("documentRunId")).isNull();
        });
        // The month is not over by the server's clock: no statement.
        assertThat(codes(refused(FeeStatements.DOCUMENT, sponsorToken(sponsor), body("period", month), 422)))
            .containsExactly(FeeCodes.FEE_STATEMENT_MONTH);
        clock.set(clock.instant().plus(Duration.ofDays(32)));
        Map<String, Object> first = run(FeeStatements.DOCUMENT, sponsorToken(sponsor),
            body("period", month, "language", "en"));
        assertThat(first.get("documentRunId")).isNotNull();
        // Given as archived after: the same run, never laid out again.
        assertThat(run(FeeStatements.DOCUMENT, sponsorToken(sponsor), body("period", month)))
            .containsEntry("documentRunId", first.get("documentRunId"));
        assertThat(query("SELECT count(*) AS n FROM sys_document_run WHERE run_id::text = ?",
            String.valueOf(first.get("documentRunId"))).getFirst().get("n")).isEqualTo(1L);
        assertThat(months(sponsor, period())).singleElement()
            .satisfies(row -> assertThat(row).containsEntry("documentRunId", first.get("documentRunId")));
        // Another Sponsor can neither issue that month (it is not theirs: no fees of theirs, the same 404 as a month
        // without fees) nor read its PDF, nor see the row.
        String other = newSponsor(unique("s-s3-other"));
        refused(FeeStatements.DOCUMENT, sponsorToken(other), body("period", month), 404);
        refused(FeeStatements.DOCUMENT, sponsorToken(sponsor), body("period",
            java.time.YearMonth.parse(month).minusMonths(3).toString()), 404);
        client.get().uri("/api/documents/runs/{id}/pdf", first.get("documentRunId"))
            .header(HttpHeaders.AUTHORIZATION, sponsorToken(other)).exchange().expectStatus().isNotFound();
        client.get().uri("/api/documents/runs/{id}/pdf", "00000000-0000-7000-8000-000000000000")
            .header(HttpHeaders.AUTHORIZATION, sponsorToken(other)).exchange().expectStatus().isNotFound();
        assertThat(months(other, period())).isEmpty();
        assertThat(codes(refused(FeeStatements.DOCUMENT, sponsorToken(sponsor), body("period", "2026-13"), 422)))
            .containsExactly(FeeCodes.FEE_STATEMENT_MONTH);
    }

    @Test
    void twoRequestsAtOnceIssueOneDocument() throws Exception {
        switches();
        String sponsor = newSponsor(unique("s-s3-twice"));
        cash(sponsor, 5000);
        String month = period();
        assertThat(charge(sponsor)).isEqualTo("CHARGED");
        clock.set(clock.instant().plus(Duration.ofDays(32)));
        String token = sponsorToken(sponsor);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            CountDownLatch go = new CountDownLatch(1);
            List<Future<Map<String, Object>>> both = new ArrayList<>();
            for (int i = 0; i < 2; i++) {
                both.add(pool.submit(() -> {
                    go.await();
                    return run(FeeStatements.DOCUMENT, token, body("period", month));
                }));
            }
            go.countDown();
            Object a = both.get(0).get(2, TimeUnit.MINUTES).get("documentRunId");
            Object b = both.get(1).get(2, TimeUnit.MINUTES).get("documentRunId");
            // The second waited on the month's lock and was given the first's run.
            assertThat(a).isNotNull().isEqualTo(b);
        } finally {
            pool.shutdownNow();
        }
        assertThat(query("SELECT count(*) AS n FROM sys_document_run WHERE layout_id = ? AND issued_by = ?",
            FeeStatements.LAYOUT_ID, sponsor).getFirst().get("n")).isEqualTo(1L);
        assertThat(query("SELECT count(*) AS n FROM qb_fee_statement WHERE sponsor_id = ? AND period = ?", sponsor,
            month).getFirst().get("n")).isEqualTo(1L);
    }

    @Test
    void anUnpaidMonthIsOwedUntilPaidByHand() {
        switches();
        String sponsor = newSponsor(unique("s-s3-short"));
        String month = period();
        // Nothing in the account: the prepaid fee's invoice stays open.
        assertThat(charge(sponsor)).isEqualTo("CHARGED");
        Map<String, Object> owed = months(sponsor, nextMonth(month)).getFirst();
        assertThat(owed).containsEntry("state", "UNPAID").containsEntry("owed", 1100).containsEntry("openInvoices", 1);
        String invoiceId = String.valueOf(query("SELECT invoice_id FROM qb_fee_invoice WHERE sponsor_id = ?", sponsor)
            .getFirst().get("invoice_id"));
        cash(sponsor, 2000);
        run(FeeProcesses.PAY, sponsorToken(sponsor), body("invoiceId", invoiceId));
        assertThat(months(sponsor, nextMonth(month)).getFirst()).containsEntry("state", "PAID").containsEntry("owed", 0)
            .containsEntry("openInvoices", 0);
    }
}
