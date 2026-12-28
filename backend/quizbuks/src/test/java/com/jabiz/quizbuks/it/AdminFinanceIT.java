package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.play.QbPlay;
import com.jabiz.quizbuks.setup.FirstLaunchSwitches;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.quizbuks.setup.QbRoles;
import com.jabiz.runtime.test.StubHttpServer;
import com.jabiz.runtime.test.TestTokens;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.ZonedDateTime;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Finance's pages and the monthly reports (docs/quizbuks/plans/Q9c-admin-finance.md, F-08). A month of every kind of
 * posting QuizBuks makes, through its processes (a top-up with Stripe's fee and a refund, one lost to a dispute, a
 * reward with a commission, a transfer sent and settled then partly reversed, a transfer Stripe refused, a payout to
 * the bank and one that failed, and postings of no known kind), between a posting before the month and one after it: the monthly report
 * has every kind on its row with what it moved on each account, the balance sheet opens and closes on the platform's
 * account balances and its checks hold; an issued report is archived and issued again with the same hash. Only
 * finance reads the reports, the finance templates and the attempts' amounts.
 */
class AdminFinanceIT extends PayoutItSupport {

    static final String MONTHLY = "qb.admin.monthly";
    static final String BALANCES = "qb.admin.balances";
    static final String SUMMARY = "qb.admin.finance-summary";

    /** The accounts of the chart (QbLedger) and the monthly report's column for each. */
    static final Map<String, String> COLUMNS = new LinkedHashMap<>();

    static {
        COLUMNS.put("1110", "stripeBalance");
        COLUMNS.put("1120", "bank");
        COLUMNS.put("2110", "sponsorWallets");
        COLUMNS.put("2120", "takerWallets");
        COLUMNS.put("2130", "inTransit");
        COLUMNS.put("4110", "revenue");
        COLUMNS.put("5110", "paymentFees");
        COLUMNS.put("5120", "promotion");
        COLUMNS.put("2140", "operatorPayable");
        COLUMNS.put("5130", "operatorShares");
        COLUMNS.put("2160", "sponsorCash");
        // Q87b: the fees receivable, the fee revenue and the tax on it (FeeIT posts them; nothing here).
        COLUMNS.put("1130", "feesReceivable");
        COLUMNS.put("4120", "feeRevenue");
        COLUMNS.put("2150", "taxPayable");
        COLUMNS.put("2170", "entryFeesUnsettled");
        // F-M1: the granted credit (FeeAccountIT pays fees with it; nothing here).
        COLUMNS.put("2190", "feeCredit");
        // F-M2: the promotion expenses of the platform fee Kudos (FeeCreditGrantIT grants them; nothing here).
        COLUMNS.put("5140", "feeCreditPromotion");
        COLUMNS.put("2180", "feePrepayments");
        // F-M16: the allowance and the discount of granted credit that is a discount (GiftDiscountIT).
        COLUMNS.put("2195", "feeCreditAllowance");
        COLUMNS.put("4125", "feeGiftDiscount");
    }

    @BeforeEach
    void transfers() {
        param(QbParams.TRANSFER_FEE, "100");
        param(QbParams.TRANSFER_REVIEW_ABOVE, "50000");
        transfersOn();
    }

    String finance() {
        return tokenOf(user("f-finance"), QbRoles.ADMIN_FINANCE);
    }

    Map<String, Object> period(Instant from, Instant to) {
        return Map.of("from", from.toString(), "to", to.toString());
    }

    Map<String, Object> period(Instant from, Instant to, Instant knownAt) {
        return Map.of("from", from.toString(), "to", to.toString(), "knownAt", knownAt.toString());
    }

    List<Map<String, Object>> report(String id, Instant from, Instant to) {
        return items(id, finance(), Map.of("params", period(from, to), "limit", 100));
    }

    List<Map<String, Object>> report(String id, Instant from, Instant to, Instant knownAt) {
        return items(id, finance(), Map.of("params", period(from, to, knownAt), "limit", 100));
    }

    /** The platform's account balances of everything booked up to {@code asOf}, as recorded at {@code knownAt}. */
    Map<String, BigDecimal> accountBalances(Instant asOf, Instant knownAt) {
        return items("jabiz.ledger.account_balances", admin(), Map.of("params", Map.of("asOf", asOf.toString(),
            "knownAt", knownAt.toString()), "limit", 100)).stream().collect(Collectors.toMap(
            row -> (String) row.get("accountCode"), row -> money(row.get("balance"))));
    }

    /** Posts straight in the ledger, as no process does (no source): debit one account, credit another. */
    void post(Instant bookingTime, String debit, String credit, long amount, String debitParty, String creditParty) {
        Map<String, Object> debitLine = body("accountCode", debit, "direction", "DEBIT", "amount", amount);
        if (debitParty != null) {
            debitLine.put("dimensions", Map.of("party", debitParty));
        }
        Map<String, Object> creditLine = body("accountCode", credit, "direction", "CREDIT", "amount", amount);
        if (creditParty != null) {
            creditLine.put("dimensions", Map.of("party", creditParty));
        }
        run("LEDGER_POST", TestTokens.bearer(tokens, "ledger-test", "ledger.post"), body("bookingTime",
            bookingTime.toString(), "description", "Posted by hand (test)", "entries", List.of(debitLine, creditLine)));
    }

    /** The CSV line of a kind in a monthly report's export. */
    static String line(String csv, String category) {
        return csv.lines().filter(l -> l.contains("," + category + ",")).findFirst().orElseThrow();
    }

    String exportCsv(String id, Map<String, Object> params) {
        return new String(client.post().uri("/api/queries/" + id + "/export?format=csv")
            .contentType(MediaType.APPLICATION_JSON).header(HttpHeaders.AUTHORIZATION, finance())
            .bodyValue(Map.of("params", params)).exchange().expectStatus().isOk()
            .expectBody(byte[].class).returnResult().getResponseBody(), StandardCharsets.UTF_8);
    }

    Map<String, Object> reversed(String transferId, long amountReversed) {
        Map<String, Object> transfer = new LinkedHashMap<>(StripeSim.TRANSFERS.get("qb-" + transferId));
        transfer.put("amount_reversed", amountReversed);
        transfer.put("reversed", amountReversed > 0);
        return event(eventId(), "transfer.reversed", transfer);
    }

    /** A dispute of a top-up's charge, as Stripe reports it. */
    static Map<String, Object> dispute(String topUpId, long amount, String status) {
        Map<String, Object> dispute = new LinkedHashMap<>();
        dispute.put("id", "dp_f08");
        dispute.put("object", "dispute");
        dispute.put("charge", "ch_" + topUpId.replace("-", ""));
        dispute.put("payment_intent", paymentOf(topUpId));
        dispute.put("amount", amount);
        dispute.put("currency", "jpy");
        dispute.put("status", status);
        dispute.put("livemode", false);
        return dispute;
    }

    static Map<String, Object> payout(String id, long amount, String status) {
        Map<String, Object> payout = new LinkedHashMap<>();
        payout.put("id", id);
        payout.put("object", "payout");
        payout.put("amount", amount);
        payout.put("currency", "jpy");
        payout.put("status", status);
        payout.put("livemode", false);
        return payout;
    }

    /** A month's expected row: the kind, how many transactions, their amount and each account's movement. */
    record Expected(String category, long count, long amount, Map<String, Long> moves) {}

    static Expected row(String category, long count, long amount, Object... moves) {
        Map<String, Long> byAccount = new LinkedHashMap<>();
        for (int i = 0; i < moves.length; i += 2) {
            byAccount.put((String) moves[i], ((Number) moves[i + 1]).longValue());
        }
        return new Expected(category, count, amount, byAccount);
    }

    @Test
    void theMonthIsTheLedgerKindByKindAndTheBalancesAddUp() {
        feeRate("0.2");
        String sponsor = newSponsor("s-f08");
        // Before the month: the opening balances.
        credit(sponsor, 700);
        ZonedDateTime month = now().atZone(ZoneOffset.UTC).plusMonths(1).withDayOfMonth(1)
            .truncatedTo(ChronoUnit.DAYS);
        Instant from = month.toInstant();
        Instant to = month.plusMonths(1).toInstant();
        clock.set(from.plus(Duration.ofHours(1)));

        // A top-up of 10,000 with Stripe's fee of 360, of which 1,000 is refunded.
        String topUpId = openTopUp(sponsor, 10_000);
        deliver(event(eventId(), "checkout.session.completed", completed(topUpId)));
        STRIPE.script("/v1/payment_intents/" + paymentOf(topUpId), StubHttpServer.Answer.json(200, """
            {"id": "%s", "latest_charge": {"id": "ch_f08", "balance_transaction": {"id": "txn_f08", "amount": 10000,
             "fee": 360, "net": 9640, "currency": "jpy"}}}""".formatted(paymentOf(topUpId))));
        runJobs();
        assertThat(money(topUp(topUpId).get("stripe_fee"))).isEqualByComparingTo("360");
        deliver(event(eventId(), "charge.refunded", Map.of("id", "ch_f08", "payment_intent", paymentOf(topUpId),
            "amount", 10_000, "amount_refunded", 1_000, "currency", "jpy", "livemode", false)));
        assertThat(money(topUp(topUpId).get("refunded_amount"))).isEqualByComparingTo("1000");
        // A second top-up of 2,000 whose dispute is lost: taken back.
        String disputed = openTopUp(sponsor, 2_000);
        deliver(event(eventId(), "checkout.session.completed", completed(disputed)));
        deliver(event(eventId(), "charge.dispute.created", dispute(disputed, 2_000, "needs_response")));
        deliver(event(eventId(), "charge.dispute.closed", dispute(disputed, 2_000, "lost")));
        assertThat(money(topUp(disputed).get("dispute_clawback"))).isEqualByComparingTo("2000");
        // The development credit: no source, so of no known kind; as is a posting booked exactly at the month's start.
        credit(sponsor, 300);
        post(from, "1120", "1110", 70, null, null);

        // A reward of 100 with a commission of 20.
        String publicationId = livePublication(sponsor, "F08 capitals", Map.of("regions", List.of("GLOBAL")));
        assertThat(play(u1(), publicationId, true, true)).containsEntry("rewardStatus", "PAID");

        // A transfer of 2,000 (fee 100) sent and settled, then 500 of it reversed by Stripe.
        String first = payee("t-f08-1");
        enabledPayee(first);
        earn(first, 2_000);
        runTransfers();
        String sent = (String) transfersOf(first).getLast().get("transfer_id");
        runJobs();
        assertThat(transfer(sent)).containsEntry("status", "SENT");
        deliver(reversed(sent, 500));
        assertThat(money(transfer(sent).get("reversed_amount"))).isEqualByComparingTo("500");

        // A transfer of 1,500 that Stripe refuses: its sending is reversed.
        String second = payee("t-f08-2");
        enabledPayee(second);
        earn(second, 1_500);
        runTransfers();
        String refused = (String) transfersOf(second).getLast().get("transfer_id");
        StripeSim.target = "qb-" + refused;
        StripeSim.REFUSE.set(1);
        runJobs();
        assertThat(transfer(refused)).containsEntry("status", "FAILED");

        // Two payouts to the bank; the second fails.
        deliver(event(eventId(), "payout.paid", payout("po_f08a", 5_000, "paid")));
        deliver(event(eventId(), "payout.paid", payout("po_f08b", 1_000, "paid")));
        deliver(event(eventId(), "payout.failed", payout("po_f08b", 1_000, "failed")));

        // After the month: not in it, nor is a posting booked exactly at its end. A posting booked in the month
        // but recorded after it is in it as the ledger is now, not as it was known at the month's end.
        clock.set(to.plus(Duration.ofHours(1)));
        credit(sponsor, 50);
        post(to, "1120", "1110", 90, null, null);
        post(from.plus(Duration.ofHours(2)), "1120", "1110", 40, null, null);

        List<Expected> expected = List.of(
            row("TOPUP", 2, 12_000, "1110", 12_000, "2110", -12_000),
            row("BANK_TOPUP", 0, 0),
            row("MANUAL_TOPUP", 0, 0),
            row("GRANT", 0, 0),
            row("REFUND", 1, 1_000, "1110", -1_000, "2110", 1_000),
            row("DISPUTE", 1, 2_000, "1110", -2_000, "2110", 2_000),
            row("STRIPE_FEE", 1, 360, "1110", -360, "5110", 360),
            row("REWARD", 1, 100, "2110", 100, "2120", -80, "4110", -20),
            row("TRANSFER_SENT", 2, 3_500, "2120", 3_500, "2130", -3_300, "4110", -200),
            row("TRANSFER_SETTLED", 1, 1_900, "1110", -1_900, "2130", 1_900),
            row("WITHDRAWAL_PAID", 0, 0),
            row("TRANSFER_FAILED", 1, 1_500, "2120", -1_500, "2130", 1_400, "4110", 100),
            row("TRANSFER_REVERSED", 1, 500, "1110", 500, "2120", -500),
            row("PAYOUT", 2, 6_000, "1110", -6_000, "1120", 6_000),
            row("PAYOUT_FAILED", 1, 1_000, "1110", 1_000, "1120", -1_000),
            row("OPERATOR_SHARE", 0, 0),
            row("OPERATOR_PAID", 0, 0),
            // Q70: a referral reward's posting (ReferralIT pays one and finds it here).
            row("REFERRAL_REWARD", 0, 0),
            // Q87a: the cash account's postings (CashAccountIT finds them here).
            row("CASH_TOPUP", 0, 0),
            row("CASH_BANK_TOPUP", 0, 0),
            row("CASH_REFUND", 0, 0),
            row("CASH_DISPUTE", 0, 0),
            row("KUDOS_BOUGHT", 0, 0),
            row("KUDOS_SOLD", 0, 0),
            row("FEE_CHARGED", 0, 0),
            row("FEE_PAID", 0, 0),
            row("FEE_VOIDED", 0, 0),
            row("ENTRY_FEE", 0, 0),
            row("ENTRY_FEE_SETTLED", 0, 0),
            row("FEE_CREDIT_GRANTED", 0, 0),
            row("FEE_CREDIT_VOIDED", 0, 0),
            row("OPERATOR_TRANSFER_TO_DIRECT", 0, 0),
            row("PREPAYMENT_FROZEN", 0, 0),
            row("PREPAYMENT_USED", 0, 0),
            row("PREPAYMENT_RELEASED", 0, 0),
            row("DISTRIBUTION_CHARGED", 0, 0),
            row("DISTRIBUTION_DEPOSIT", 0, 0),
            row("DISTRIBUTION_RELEASED", 0, 0),
            row("FEE_CREDIT_NOTE", 0, 0),
            row("FEE_CREDIT_RECOVERED", 0, 0),
            row("EXPOSURE_CHARGED", 0, 0),
            row("EXPOSURE_DEPOSIT", 0, 0),
            row("EXPOSURE_RELEASED", 0, 0),
            row("AI_CHARGED", 0, 0),
            row("AI_CREDIT_BOUGHT", 0, 0),
            row("AI_CREDIT_USED", 0, 0),
            row("AI_CREDIT_RETURNED", 0, 0),
            row("AI_CREDIT_VOIDED", 0, 0),
            row("AUDIENCE_CHARGED", 0, 0),
            row("FEE_GIFT_DEDUCTED", 0, 0),
            row("OTHER", 4, 3_870, "1110", 3_730, "1120", 70, "2110", -300, "2120", -3_500));
        // As recorded at the month's end: the late posting is not in it.
        List<Map<String, Object>> monthly = report(MONTHLY, from, to, to);
        assertThat(monthly).extracting(r -> r.get("category"))
            .containsExactlyElementsOf(expected.stream().map(Expected::category).toList());
        for (int i = 0; i < expected.size(); i++) {
            Expected want = expected.get(i);
            Map<String, Object> got = monthly.get(i);
            assertThat(((Number) got.get("transactionCount")).longValue()).as(want.category() + " count")
                .isEqualTo(want.count());
            assertThat(money(got.get("amount"))).as(want.category() + " amount")
                .isEqualByComparingTo(BigDecimal.valueOf(want.amount()));
            BigDecimal sum = BigDecimal.ZERO;
            for (Map.Entry<String, String> column : COLUMNS.entrySet()) {
                BigDecimal moved = money(got.get(column.getValue()));
                assertThat(moved).as(want.category() + " " + column.getKey())
                    .isEqualByComparingTo(BigDecimal.valueOf(want.moves().getOrDefault(column.getKey(), 0L)));
                sum = sum.add(moved);
            }
            assertThat(sum).as(want.category() + " balances").isEqualByComparingTo(BigDecimal.ZERO);
        }
        // OTHER holds the postings of no source only: every posting of a process is of its kind.
        assertThat(((Number) query("SELECT count(*) AS n FROM ledger_transaction_version WHERE booking_time >= ? "
            + "AND booking_time < ? AND created_time <= ? AND source_entity IS NULL", java.sql.Timestamp.from(from),
            java.sql.Timestamp.from(to), java.sql.Timestamp.from(to)).getFirst().get("n")).longValue())
            .isEqualTo(4);
        // As the ledger is now: the late posting is in the month.
        Map<String, Object> otherNow = report(MONTHLY, from, to).getLast();
        assertThat(otherNow).containsEntry("category", "OTHER");
        assertThat(((Number) otherNow.get("transactionCount")).longValue()).isEqualTo(5);
        assertThat(money(otherNow.get("amount"))).isEqualByComparingTo("3910");

        // The balance sheet: opening and closing are the platform's balances, the month's movement is the monthly
        // report's column; the checks hold.
        Map<String, BigDecimal> opening = accountBalances(from.minusNanos(1_000), to);
        Map<String, BigDecimal> closing = accountBalances(to.minusNanos(1_000), to);
        assertThat(opening.get("2110")).isEqualByComparingTo("-700");
        Map<String, Long> debits = Map.ofEntries(Map.entry("1110", 17_300L), Map.entry("1120", 6_070L), Map.entry("2110", 3_100L), Map.entry("2120", 3_500L), Map.entry("2130", 3_300L), Map.entry("2140", 0L), Map.entry("4110", 100L), Map.entry("5110", 360L), Map.entry("5120", 0L), Map.entry("5130", 0L), Map.entry("2160", 0L), Map.entry("1130", 0L), Map.entry("4120", 0L), Map.entry("2150", 0L), Map.entry("2170", 0L), Map.entry("2190", 0L), Map.entry("5140", 0L), Map.entry("2180", 0L), Map.entry("2195", 0L), Map.entry("4125", 0L));
        Map<String, Long> credits = Map.ofEntries(Map.entry("1110", 11_330L), Map.entry("1120", 1_000L), Map.entry("2110", 12_300L), Map.entry("2120", 5_580L), Map.entry("2130", 3_300L), Map.entry("2140", 0L), Map.entry("4110", 220L), Map.entry("5110", 0L), Map.entry("5120", 0L), Map.entry("5130", 0L), Map.entry("2160", 0L), Map.entry("1130", 0L), Map.entry("4120", 0L), Map.entry("2150", 0L), Map.entry("2170", 0L), Map.entry("2190", 0L), Map.entry("5140", 0L), Map.entry("2180", 0L), Map.entry("2195", 0L), Map.entry("4125", 0L));
        List<Map<String, Object>> balances = report(BALANCES, from, to, to);
        Map<String, Map<String, Object>> accounts = balances.stream().filter(r -> "ACCOUNT".equals(r.get("rowKind")))
            .collect(Collectors.toMap(r -> (String) r.get("code"), Function.identity()));
        assertThat(accounts).containsOnlyKeys(COLUMNS.keySet());
        for (String code : COLUMNS.keySet()) {
            Map<String, Object> account = accounts.get(code);
            assertThat(money(account.get("opening"))).as(code + " opening").isEqualByComparingTo(opening.get(code));
            assertThat(money(account.get("closing"))).as(code + " closing").isEqualByComparingTo(closing.get(code));
            assertThat(money(account.get("debit"))).as(code + " debit")
                .isEqualByComparingTo(BigDecimal.valueOf(debits.get(code)));
            assertThat(money(account.get("credit"))).as(code + " credit")
                .isEqualByComparingTo(BigDecimal.valueOf(credits.get(code)));
            BigDecimal movement = monthly.stream().map(r -> money(r.get(COLUMNS.get(code))))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
            assertThat(money(account.get("debit")).subtract(money(account.get("credit")))).as(code + " movement")
                .isEqualByComparingTo(movement);
        }
        assertThat(balances).filteredOn(r -> "CHECK".equals(r.get("rowKind")))
            .extracting(r -> r.get("code"), r -> r.get("matches"))
            .containsExactly(org.assertj.core.groups.Tuple.tuple("SPONSOR_WALLETS", true),
                org.assertj.core.groups.Tuple.tuple("TAKER_WALLETS", true),
                org.assertj.core.groups.Tuple.tuple("NO_OVERDRAWN_WALLET", true),
                org.assertj.core.groups.Tuple.tuple("BALANCED", true));
        Map<String, Object> sponsors = balances.stream().filter(r -> "SPONSOR_WALLETS".equals(r.get("code")))
            .findFirst().orElseThrow();
        assertThat(money(sponsors.get("closing"))).isEqualByComparingTo(closing.get("2110"));
        assertThat(money(sponsors.get("partyTotal"))).isEqualByComparingTo(closing.get("2110"));

        // Issued: archived with its hash; issued again (after more postings outside the month) the same hash, and
        // the archive reproduces it.
        Map<String, Object> issued = run("REPORT_ISSUE", finance(), body("templateId", MONTHLY, "params",
            period(from, to)));
        assertThat(issued).containsEntry("rowCount", 51).containsEntry("recomputable", true);
        advance(Duration.ofMinutes(5));
        credit(sponsor, 25);
        Map<String, Object> again = run("REPORT_ISSUE", finance(), body("templateId", MONTHLY, "params",
            period(from, to)));
        assertThat(again.get("runId")).isNotEqualTo(issued.get("runId"));
        assertThat(again.get("contentHash")).isEqualTo(issued.get("contentHash"));
        Map<String, Object> verdict = client.post().uri("/api/reports/runs/{id}/verify", issued.get("runId"))
            .header(HttpHeaders.AUTHORIZATION, finance()).exchange().expectStatus().isOk().expectBody(MAP)
            .returnResult().getResponseBody();
        assertThat(verdict).containsEntry("verdict", "identical");
        List<Map<String, Object>> runs = client.get().uri("/api/reports/runs?template=" + MONTHLY)
            .header(HttpHeaders.AUTHORIZATION, finance()).exchange().expectStatus().isOk()
            .expectBodyList(MAP).returnResult().getResponseBody();
        assertThat(runs).extracting(r -> r.get("runId")).contains(issued.get("runId"), again.get("runId"));
        assertThat(run("REPORT_ISSUE", finance(), body("templateId", BALANCES, "params", period(from, to))))
            // 20 accounts (F-M1: 2190, F-M2: 5140, F-M5: 2180, F-M16: 2195 and 4125) and 4 checks.
            .containsEntry("rowCount", 24);

        // The export is the platform's, of the same rows; as known at the month's end, without the late posting,
        // and so is the run issued as known then (its archived rows, not run again).
        String csv = exportCsv(MONTHLY, period(from, to));
        assertThat(csv.lines().count()).isEqualTo(52);
        assertThat(csv).contains("TRANSFER_REVERSED");
        String known = exportCsv(MONTHLY, period(from, to, to));
        assertThat(line(known, "OTHER")).isNotEqualTo(line(csv, "OTHER")).contains(",4,");
        Map<String, Object> asKnown = run("REPORT_ISSUE", finance(), body("templateId", MONTHLY, "params",
            period(from, to, to)));
        String archived = new String(client.get().uri("/api/reports/runs/{id}/export?format=csv", asKnown.get("runId"))
            .header(HttpHeaders.AUTHORIZATION, finance()).exchange().expectStatus().isOk().expectBody(byte[].class)
            .returnResult().getResponseBody(), StandardCharsets.UTF_8);
        assertThat(line(archived, "OTHER")).isEqualTo(line(known, "OTHER"));
        assertBooksBalance();

        // The checks fail when the ledger is not consistent with itself: in the next month, a sponsor wallet line
        // without its sponsor, and a user overdrawn (debits on 2120). The ledger still balances.
        Instant next = to.atZone(ZoneOffset.UTC).plusMonths(1).toInstant();
        clock.set(to.plus(Duration.ofHours(3)));
        post(to.plus(Duration.ofHours(2)), "1110", "2110", 20, null, null);
        post(to.plus(Duration.ofHours(2)), "2120", "1110", 30, user("t-f08-overdrawn"), null);
        assertThat(report(BALANCES, to, next)).filteredOn(r -> "CHECK".equals(r.get("rowKind")))
            .extracting(r -> r.get("code"), r -> r.get("matches"))
            .containsExactly(org.assertj.core.groups.Tuple.tuple("SPONSOR_WALLETS", false),
                org.assertj.core.groups.Tuple.tuple("TAKER_WALLETS", true),
                org.assertj.core.groups.Tuple.tuple("NO_OVERDRAWN_WALLET", false),
                org.assertj.core.groups.Tuple.tuple("BALANCED", true));
        assertThat(report(BALANCES, to, next)).filteredOn(r -> "NO_OVERDRAWN_WALLET".equals(r.get("code")))
            .singleElement().satisfies(r -> assertThat(money(r.get("closing"))).isEqualByComparingTo("30"));
    }

    /**
     * F-M6 (H1 of its review): the distribution fee's three kinds with something in them, row by row. In a month of its
     * own: a deposit of 165 set aside of the fee credit, a final settlement of 3 starts charging 15 and 1 tax, paid
     * from the deposit, and the rest (149) given back.
     */
    @Test
    void theDistributionFeesKindsAreTheirPostingsRowByRow() {
        autoApprove(true);
        param(QbParams.DISTRIBUTION_BILLING_ENABLED, "true");
        String sponsor = newSponsor(unique("s-f08-distribution"));
        credit(sponsor, 5_000);
        String operator = String.valueOf(query("SELECT operator_id FROM qb_sponsor_operator WHERE user_id = ?",
            sponsor).getFirst().get("operator_id"));
        run(com.jabiz.quizbuks.fee.DistributionPrices.SET, TestTokens.bearer(tokens, "f08-hq",
            com.jabiz.quizbuks.QbPermissions.FEE_MANAGE), body("operatorId", operator, "rate", "0.05", "unitFloor", "1",
            "unitCeiling", "20", "minimumDeposit", 500, "reason", "F-M6"));
        ZonedDateTime month = now().atZone(ZoneOffset.UTC).plusMonths(3).withDayOfMonth(1).truncatedTo(ChronoUnit.DAYS);
        Instant from = month.toInstant();
        Instant to = month.plusMonths(1).toInstant();
        // The fee credit before the month (granted as F-M2 does: 5140 / 2190).
        clock.set(from.minus(Duration.ofHours(2)));
        String grantId = java.util.UUID.randomUUID().toString();
        execute("INSERT INTO qb_fee_credit_grant (grant_id, sponsor_id, source, source_key, amount, remaining, "
            + "voided_amount, granted_at, expires_at, version) VALUES (?, ?, 'MANUAL', ?, 1000, 1000, 0, ?, ?, 1)",
            grantId, sponsor, "test:" + grantId, java.sql.Timestamp.from(clock.instant()),
            java.sql.Timestamp.from(to.plus(Duration.ofDays(400))));
        run("LEDGER_POST", TestTokens.bearer(tokens, "ledger-test", "ledger.post"), body("bookingTime",
            clock.instant().toString(), "description", "Granted credit (test)", "sourceEntity", "QbFeeCreditGrant",
            "sourceId", grantId, "entries", List.of(
                body("accountCode", "5140", "direction", "DEBIT", "amount", 1000, "dimensions", Map.of("party", sponsor)),
                body("accountCode", "2190", "direction", "CREDIT", "amount", 1000, "dimensions",
                    Map.of("party", sponsor)))));
        execute("INSERT INTO qb_wallet (wallet_id, owner_id, kind, balance, pending_count, pending_amount, pending_out, "
            + "version) VALUES (?, ?, 'FEE_CREDIT', 1000, 0, 0, 0, 1) ON CONFLICT (owner_id, kind) DO UPDATE SET "
            + "balance = qb_wallet.balance + EXCLUDED.balance, version = qb_wallet.version + 1", java.util.UUID.randomUUID().toString(), sponsor);

        clock.set(from.plus(Duration.ofHours(1)));
        String publicationId = livePublication(sponsor, "F08 distribution", Map.of("maxWinners", 30, "regions",
            List.of("GLOBAL")));
        for (int i = 0; i < 3; i++) {
            start(taker(newTaker(unique("t-f08-distribution-" + i), null)), publicationId);
        }
        run("QB_PUBLICATION_ADMIN_END", TestTokens.bearer(tokens, "f08-content",
            com.jabiz.quizbuks.QbPermissions.ADMIN_CONTENT_WRITE), body("publicationId", publicationId, "reason", "F08"));
        clock.set(from.plus(Duration.ofHours(4)));
        systemRun(com.jabiz.quizbuks.fee.DistributionSettlements.SETTLE, body("publicationId", publicationId,
            "sponsorId", sponsor, "period", null, "last", true));
        assertThat(query("SELECT status FROM qb_prepayment WHERE publication_id = ?", publicationId)).singleElement()
            .satisfies(row -> assertThat(row).containsEntry("status", "RELEASED"));

        List<Expected> expected = List.of(
            // The fee is charged (receivable, revenue, tax) and paid from the deposit (F-M5's kind).
            row("DISTRIBUTION_CHARGED", 1, 16, "1130", 16, "4120", -15, "2150", -1),
            row("PREPAYMENT_USED", 1, 16, "2180", 16, "1130", -16),
            row("DISTRIBUTION_DEPOSIT", 1, 165, "2190", 165, "2180", -165),
            row("DISTRIBUTION_RELEASED", 1, 149, "2180", 149, "2190", -149));
        Map<String, Map<String, Object>> monthly = report(MONTHLY, from, to).stream()
            .collect(Collectors.toMap(r -> (String) r.get("category"), Function.identity()));
        for (Expected want : expected) {
            Map<String, Object> got = monthly.get(want.category());
            assertThat(((Number) got.get("transactionCount")).longValue()).as(want.category() + " count " + got)
                .isEqualTo(want.count());
            assertThat(money(got.get("amount"))).as(want.category() + " amount " + got)
                .isEqualByComparingTo(BigDecimal.valueOf(want.amount()));
            for (Map.Entry<String, String> column : COLUMNS.entrySet()) {
                assertThat(money(got.get(column.getValue()))).as(want.category() + " " + column.getKey() + " " + got)
                    .isEqualByComparingTo(BigDecimal.valueOf(want.moves().getOrDefault(column.getKey(), 0L)));
            }
        }
        assertBooksBalance();
    }

    /**
     * F-M15 b (plan §6): a wind-up's postings are of the kinds that exist: the invoice it issues posts nothing, its
     * payment is FEE_PAID (from the granted credit: 2190 / 1130) and its void of what is left FEE_CREDIT_VOIDED
     * (2190 / 5140). No new kind. F-M15c: a credit note issued after it (FEE_CREDIT_NOTE) whose credit the next run
     * gives back to what paid the fee (here the granted credit: 1130 / 2190, the note the source) is a FEE_PAID taken
     * back, in the same row, and its grant's voiding again a FEE_CREDIT_VOIDED.
     */
    @Test
    void aWindUpsPostingsAreTheKindsThatExistRowByRow() {
        param(QbParams.ERASURE_CLOSE_ENABLED, "true");
        String sponsor = newSponsor(unique("s-f08-wind-up"));
        ZonedDateTime month = now().atZone(ZoneOffset.UTC).plusMonths(5).withDayOfMonth(1).truncatedTo(ChronoUnit.DAYS);
        Instant from = month.toInstant();
        Instant to = month.plusMonths(1).toInstant();
        clock.set(from.plus(Duration.ofHours(1)));
        run(com.jabiz.quizbuks.fee.FeeProcesses.BILLING_SET, TestTokens.bearer(tokens, "f08-billing",
            com.jabiz.quizbuks.QbPermissions.FEE_BILLING), body("userId", sponsor, "billingMode", "POSTPAID",
            "creditLimit", 50_000, "reason", "F-M15 b"));
        Map<String, Object> request = run(com.jabiz.quizbuks.fee.FeeRequests.RECORD, finance(), body("kind",
            com.jabiz.quizbuks.fee.QbFees.REQUEST_MANUAL, "sponsorId", sponsor, "amount", 300, "reason",
            "Custom report"));
        run("APPROVAL_DECIDE", tokenOf(user("f08-wind-up-content"), com.jabiz.quizbuks.setup.QbRoles.ADMIN_CONTENT),
            body("requestId", request.get("approvalRequestId"), "decision", "APPROVE"));
        deliverEvents();
        String grantId = java.util.UUID.randomUUID().toString();
        execute("INSERT INTO qb_fee_credit_grant (grant_id, sponsor_id, source, source_key, amount, remaining, "
            + "voided_amount, granted_at, expires_at, version) VALUES (?, ?, 'MANUAL', ?, 1000, 1000, 0, ?, ?, 1)",
            grantId, sponsor, "test:" + grantId, java.sql.Timestamp.from(clock.instant()),
            java.sql.Timestamp.from(to.plus(Duration.ofDays(400))));
        run("LEDGER_POST", TestTokens.bearer(tokens, "ledger-test", "ledger.post"), body("bookingTime",
            clock.instant().toString(), "description", "Granted credit (test)", "sourceEntity", "QbFeeCreditGrant",
            "sourceId", grantId, "entries", List.of(
                body("accountCode", "5140", "direction", "DEBIT", "amount", 1000, "dimensions", Map.of("party", sponsor)),
                body("accountCode", "2190", "direction", "CREDIT", "amount", 1000, "dimensions",
                    Map.of("party", sponsor)))));
        execute("INSERT INTO qb_wallet (wallet_id, owner_id, kind, balance, pending_count, pending_amount, pending_out, "
            + "version) VALUES (?, ?, 'FEE_CREDIT', 1000, 0, 0, 0, 1)", java.util.UUID.randomUUID().toString(), sponsor);
        clock.set(from.plus(Duration.ofHours(2)));
        systemRun(com.jabiz.quizbuks.fee.MoneyClose.REGISTER, body("userId", sponsor, "erasedAt",
            clock.instant().toString()));
        com.jabiz.quizbuks.fee.MoneyClose.CloseOutput done = (com.jabiz.quizbuks.fee.MoneyClose.CloseOutput) systemRun(
            com.jabiz.quizbuks.fee.MoneyClose.CLOSE, body("sponsorId", sponsor));
        assertThat(done.outcome()).isEqualTo(com.jabiz.quizbuks.fee.MoneyClose.CLOSED);
        assertThat(done.invoicesPaid()).isEqualTo(1);
        clock.set(from.plus(Duration.ofHours(3)));
        Object chargeId = query("SELECT charge_id FROM qb_fee_request WHERE request_id = ?", request.get("requestId"))
            .getFirst().get("charge_id");
        Map<String, Object> note = run(com.jabiz.quizbuks.fee.FeeRequests.RECORD, finance(), body("kind",
            com.jabiz.quizbuks.fee.QbFees.REQUEST_CREDIT_NOTE, "chargeId", String.valueOf(chargeId), "amount", 100,
            "reason", "Report late"));
        run("APPROVAL_DECIDE", tokenOf(user("f08-wind-up-content"), com.jabiz.quizbuks.setup.QbRoles.ADMIN_CONTENT),
            body("requestId", note.get("approvalRequestId"), "decision", "APPROVE"));
        deliverEvents();
        clock.set(from.plus(Duration.ofHours(4)));
        assertThat(((com.jabiz.quizbuks.fee.MoneyClose.CloseOutput) systemRun(
            com.jabiz.quizbuks.fee.MoneyClose.CLOSE, body("sponsorId", sponsor))).outcome())
            .isEqualTo(com.jabiz.quizbuks.fee.MoneyClose.CLOSED);

        List<Expected> expected = List.of(
            row("FEE_CHARGED", 1, 330, "1130", 330, "4120", -300, "2150", -30),
            // The payment (2190 / 1130) and the note's credit given back to what paid the fee (1130 / 2190: the
            // granted credit, 总控 M2), voided again at once on its grant the wind-up voided (2190 / 5140).
            row("FEE_PAID", 2, 440, "2190", 220, "1130", -220),
            row("FEE_CREDIT_NOTE", 1, 110, "1130", -110, "4120", 100, "2150", 10),
            row("FEE_CREDIT_VOIDED", 2, 780, "2190", 780, "5140", -780));
        Map<String, Map<String, Object>> monthly = report(MONTHLY, from, to).stream()
            .collect(Collectors.toMap(r -> (String) r.get("category"), Function.identity()));
        for (Expected want : expected) {
            Map<String, Object> got = monthly.get(want.category());
            assertThat(((Number) got.get("transactionCount")).longValue()).as(want.category() + " count " + got)
                .isEqualTo(want.count());
            assertThat(money(got.get("amount"))).as(want.category() + " amount " + got)
                .isEqualByComparingTo(BigDecimal.valueOf(want.amount()));
            for (Map.Entry<String, String> column : COLUMNS.entrySet()) {
                assertThat(money(got.get(column.getValue()))).as(want.category() + " " + column.getKey() + " " + got)
                    .isEqualByComparingTo(BigDecimal.valueOf(want.moves().getOrDefault(column.getKey(), 0L)));
            }
        }
        // Nothing of the wind-up is OTHER.
        assertThat(((Number) monthly.get("OTHER").get("transactionCount")).longValue()).isZero();
        assertBooksBalance();
    }

    @Test
    void onlyFinanceReadsTheMoney() {
        String content = tokenOf(user("f-content"), QbRoles.ADMIN_CONTENT);
        String sponsor = sponsorToken(newSponsor("s-f08-matrix"));
        String finance = finance();
        Map<String, Object> month = Map.of("params", period(Instant.parse("2026-01-01T00:00:00Z"),
            Instant.parse("2026-02-01T00:00:00Z")));
        Map<String, Map<String, Object>> templates = Map.of(MONTHLY, month, BALANCES, month, SUMMARY,
            Map.of("params", Map.of("staleBefore", now().minus(Duration.ofHours(1)).toString())),
            "qb.admin.transfers", Map.of(), "qb.admin.topups", Map.of(), "qb.admin.attempt-rewards", Map.of());
        templates.forEach((id, request) -> {
            for (String refused : List.of(content, sponsor)) {
                client.post().uri("/api/queries/" + id).contentType(MediaType.APPLICATION_JSON)
                    .header(HttpHeaders.AUTHORIZATION, refused).bodyValue(request).exchange()
                    .expectStatus().isForbidden();
            }
            template(id, finance, request);
        });
        client.post().uri("/api/queries/" + MONTHLY + "/export?format=xlsx").contentType(MediaType.APPLICATION_JSON)
            .header(HttpHeaders.AUTHORIZATION, content).bodyValue(month).exchange().expectStatus().isForbidden();
        // The attempts' amounts: finance's dataset only; the default dataset is read by nobody (C-2).
        queryDataset(QbPlay.FINANCE_ATTEMPTS, content).expectStatus().isForbidden();
        queryDataset(QbPlay.FINANCE_ATTEMPTS, sponsor).expectStatus().isForbidden();
        queryDataset(QbPlay.FINANCE_ATTEMPTS, finance).expectStatus().isOk();
        for (String token : List.of(content, sponsor, finance)) {
            queryDataset(QbPlay.defaultDataset(QbPlay.ATTEMPT), token).expectStatus().isForbidden();
        }
        // Issuing needs the template's permissions as well: the content administrator has neither.
        assertThat(client.post().uri("/api/processes/REPORT_ISSUE/latest").contentType(MediaType.APPLICATION_JSON)
            .header(HttpHeaders.AUTHORIZATION, content).bodyValue(body("templateId", MONTHLY, "params",
                month.get("params"))).exchange().returnResult(String.class).getStatus().value()).isEqualTo(403);
        client.get().uri("/api/reports/runs?template=" + MONTHLY).header(HttpHeaders.AUTHORIZATION, content)
            .exchange().expectStatus().isForbidden();

        // The overview's numbers: one row, the transfers' new columns. The reconciliation and the money tasks are
        // qb.reconcile's (and the tasks task.read's): finance-read alone is refused them, and the release too.
        Map<String, Object> summary = items(SUMMARY, finance, Map.of("params", Map.of("staleBefore",
            now().minus(Duration.ofHours(1)).toString()))).getFirst();
        assertThat(summary).containsKeys("sponsorBalance", "transfersInReview", "transfersInDoubt", "heldTakers")
            .doesNotContainKeys("lastRunStatus", "openTasks");
        assertThat(items("qb.admin.recon-summary", finance, Map.of())).singleElement()
            .satisfies(r -> assertThat(r).containsKeys("lastRunStatus", "openTasks"));
        String readOnly = TestTokens.bearer(tokens, "f-read-only", "qb.admin.finance.read", "qb.admin.users.read");
        template(SUMMARY, readOnly, Map.of());
        for (String id : List.of("qb.admin.recon-summary", "qb.admin.recon-runs", "qb.admin.recon-items",
            "qb.admin.recon-attention-days")) {
            for (String refused : List.of(readOnly, content)) {
                client.post().uri("/api/queries/" + id).contentType(MediaType.APPLICATION_JSON)
                    .header(HttpHeaders.AUTHORIZATION, refused).bodyValue(Map.of()).exchange()
                    .expectStatus().isForbidden();
            }
        }
        assertThat(client.post().uri("/api/processes/QB_TRANSFER_HOLD_RELEASE/latest")
            .contentType(MediaType.APPLICATION_JSON).header(HttpHeaders.AUTHORIZATION, readOnly)
            .bodyValue(body("userId", user("t-f08-matrix"))).exchange().returnResult(String.class).getStatus()
            .value()).isEqualTo(403);
        assertThat(items("qb.admin.transfers", finance, Map.of("filters", List.of(Map.of("field", "held", "op", "eq",
            "value", true))))).allSatisfy(r -> assertThat(r).containsEntry("held", true));
    }

    /**
     * F-F10b: the overview's card of the first launch's switches. The system here is a test one (declared values), so
     * the rows that the first launch would turn off read as on: the card shows them as different, and the template says
     * what the first launch proposes next to what is in force. Finance reads it; nobody else does.
     */
    @Test
    void theFirstLaunchSwitchesCardReadsTheValuesInForceNextToTheFirstLaunchsValues() {
        String id = "qb.admin.first-launch-switches";
        client.post().uri("/api/queries/" + id).contentType(MediaType.APPLICATION_JSON)
            .header(HttpHeaders.AUTHORIZATION, tokenOf(user("f-content-card"), QbRoles.ADMIN_CONTENT)).bodyValue(Map.of())
            .exchange().expectStatus().isForbidden();
        client.post().uri("/api/queries/" + id).contentType(MediaType.APPLICATION_JSON)
            .header(HttpHeaders.AUTHORIZATION, sponsorToken(newSponsor("s-f10b-card"))).bodyValue(Map.of())
            .exchange().expectStatus().isForbidden();

        List<Map<String, Object>> rows = items(id, TestTokens.bearer(tokens, "f-read-only-card",
            "qb.admin.finance.read"), Map.of("limit", 100));
        // The active rows, then the waiting ones whose key exists (the first launch has them off), in the registry's order.
        List<String> keys = new java.util.ArrayList<>();
        List<String> expectedValues = new java.util.ArrayList<>();
        for (FirstLaunchSwitches.Row row : FirstLaunchSwitches.ALL) {
            if (row.status() == FirstLaunchSwitches.Status.ACTIVE) {
                keys.add(row.key());
                expectedValues.add(row.value() == null ? null : String.valueOf(row.value()));
            }
        }
        for (FirstLaunchSwitches.Row row : FirstLaunchSwitches.ALL) {
            if (row.status() == FirstLaunchSwitches.Status.WAITING
                && FirstLaunchSwitches.KEY_BEFORE_MEANING.contains(row.key())) {
                keys.add(row.key());
                expectedValues.add("false");
            }
        }
        assertThat(rows).extracting(r -> r.get("paramKey")).containsExactlyElementsOf(keys);
        // What the first launch proposes (null for an amount); the waiting rows with a key are off.
        assertThat(rows).extracting(r -> r.get("expected")).containsExactlyElementsOf(expectedValues);
        assertThat(rows).filteredOn(r -> QbParams.AUDIENCE_BILLING_ENABLED.equals(r.get("paramKey")))
            .singleElement().satisfies(r -> assertThat(r).containsEntry("value", "false").containsEntry("expected", "true")
                .containsEntry("grp", "audience"));
        // The install published the declared values: every parameter is there, and cash into Kudos is on.
        assertThat(rows).allSatisfy(r -> assertThat(r).containsEntry("paramExists", true));
        Map<String, Object> buy = rows.stream().filter(r -> QbParams.KUDOS_BUY_ENABLED.equals(r.get("paramKey")))
            .findFirst().orElseThrow();
        assertThat(buy).containsEntry("value", "true").containsEntry("expected", "false").containsEntry("grp", "kudos");
        // The numbers keep the form the parameter stores them in (the card compares them as numbers).
        Map<String, Object> rate = rows.stream().filter(r -> QbParams.CREATOR_FEE_RATE.equals(r.get("paramKey")))
            .findFirst().orElseThrow();
        assertThat(new java.math.BigDecimal(String.valueOf(rate.get("value")))).isZero();
        assertThat(rate).containsEntry("expected", "0");
    }

    @Test
    void theOverviewCountsWhatWaits() {
        param(QbParams.TRANSFER_REVIEW_ABOVE, "1000");
        try {
            String taker = payee("t-f08-review");
            enabledPayee(taker);
            earn(taker, 1_500);
            runTransfers();
            String transferId = (String) transfersOf(taker).getLast().get("transfer_id");
            assertThat(transfer(transferId)).containsEntry("status", "REVIEW");
            String stale = now().minus(Duration.ofHours(1)).toString();
            Map<String, Object> summary = items(SUMMARY, finance(), Map.of("params", Map.of("staleBefore", stale)))
                .getFirst();
            assertThat(((Number) summary.get("transfersInReview")).longValue()).isGreaterThanOrEqualTo(1);
            assertThat(money(summary.get("takerBalance"))).isGreaterThanOrEqualTo(new BigDecimal("1500"));
            // The review page reads the transfer by its key.
            assertThat(items("qb.admin.transfers", finance(), Map.of("params", Map.of("staleBefore", stale),
                "filters", List.of(Map.of("field", "transferId", "op", "eq", "value", transferId)))))
                .singleElement().satisfies(r -> assertThat(r).containsEntry("status", "REVIEW")
                    .containsEntry("stale", false).containsEntry("held", false)
                    .containsEntry("approvalRequestId", transfer(transferId).get("approval_request_id")));
            // Rejected: the taker is held until released.
            run("APPROVAL_DECIDE", transferReviewer(), body("requestId", transfer(transferId)
                .get("approval_request_id"), "decision", "REJECT", "reason", "Not now"));
            deliverEvents();
            assertThat(items("qb.admin.transfers", finance(), Map.of("filters", List.of(Map.of("field", "userId",
                "op", "eq", "value", taker))))).singleElement().satisfies(r -> assertThat(r)
                .containsEntry("status", "REJECTED").containsEntry("held", true));
            releaseHold(taker);
            assertThat(items("qb.admin.transfers", finance(), Map.of("filters", List.of(Map.of("field", "userId",
                "op", "eq", "value", taker))))).singleElement().satisfies(r -> assertThat(r)
                .containsEntry("held", false));
        } finally {
            param(QbParams.TRANSFER_REVIEW_ABOVE, "50000");
        }
    }
}
