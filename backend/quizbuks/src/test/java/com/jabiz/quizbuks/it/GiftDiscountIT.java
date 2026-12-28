package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.fee.FeeCredits;
import com.jabiz.quizbuks.fee.FeeRequests;
import com.jabiz.quizbuks.fee.QbFees;
import com.jabiz.quizbuks.operator.OperatorProcesses;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.quizbuks.setup.QbRoles;
import com.jabiz.quizbuks.wallet.KudosExchanges;
import com.jabiz.quizbuks.wallet.QbWallets;
import com.jabiz.quizbuks.wallet.ReconChecks;
import com.jabiz.job.JobDefinition;
import com.jabiz.runtime.test.TestTokens;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestMethodOrder;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * F-M16 (the owner, 2026-12-28): credit the platform gives is a discount, not revenue. A fee keeps what it lists; the
 * part granted credit pays is taken out of the fee revenue (4125) and of the consumption tax, against the allowance
 * (2195) the grant was recorded with, so revenue and tax stand on the net part only; granting and expiring never reach
 * the profit and loss; a refund, a release and a voided invoice put back exactly what was taken; credit an operator
 * bears, and credit granted before this, keep the accounting they had.
 */
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class GiftDiscountIT extends PrepaymentItSupport {

    private static final ZoneId TOKYO = ZoneId.of("Asia/Tokyo");

    @Autowired
    @Qualifier("qbFeeCreditExpireJob")
    JobDefinition<FeeCredits.GrantRef> expireJob;

    String finance() {
        return tokenOf(user("fm16-finance"), QbRoles.ADMIN_FINANCE);
    }

    String content() {
        return tokenOf(user("fm16-content"), QbRoles.ADMIN_CONTENT);
    }

    void approve(Object requestId) {
        run("APPROVAL_DECIDE", content(), body("requestId", requestId, "decision", "APPROVE"));
        deliverEvents();
    }

    /** Credit granted by hand as finance asks and another administrator approves: the platform's own (MANUAL). */
    String gift(String sponsor, long amount, int validDays) {
        Map<String, Object> requested = run(FeeRequests.RECORD, finance(), body("kind", "CREDIT", "sponsorId", sponsor,
            "amount", amount, "validDays", validDays, "reason", "F-M16"));
        approve(requested.get("approvalRequestId"));
        return String.valueOf(query("SELECT grant_id FROM qb_fee_credit_grant WHERE sponsor_id = ? AND source_key = ?",
            sponsor, "manual:" + requested.get("requestId")).getFirst().get("grant_id"));
    }

    /** A fee by hand of {@code amount} before tax (10%), prepaid: charged and paid from the account at once. */
    Map<String, Object> fee(String sponsor, long amount) {
        Map<String, Object> requested = run(FeeRequests.RECORD, finance(), body("kind", "MANUAL", "sponsorId", sponsor,
            "amount", amount, "reason", "F-M16 fee"));
        approve(requested.get("approvalRequestId"));
        return query("SELECT * FROM qb_fee_charge_version WHERE sponsor_id = ? ORDER BY process_seq_id DESC", sponsor)
            .getFirst();
    }

    static Map<String, Object> invoiceOf(Object chargeId) {
        return query("SELECT * FROM qb_fee_invoice WHERE charge_id = ?", String.valueOf(chargeId)).getFirst();
    }

    /**
     * An account's balance (debit less credit) over every transaction that names the sponsor on one of its lines: the
     * revenue, the discount and the tax carry no party of their own.
     */
    static BigDecimal net(String sponsor, String code) {
        Object value = query("SELECT coalesce(sum(CASE WHEN e.direction = 'DEBIT' THEN e.amount ELSE -e.amount END), 0) "
            + "AS b FROM ledger_entry_version e JOIN ledger_account_version a ON a.account_id = e.account_id "
            + "WHERE a.account_code = ? AND e.transaction_id IN (SELECT p.transaction_id FROM ledger_entry_version p "
            + "WHERE p.dimension_1 = ?)", code, sponsor).getFirst().get("b");
        return new BigDecimal(String.valueOf(value));
    }

    static List<String> grantLines(String grantId) {
        return query("SELECT a.account_code, e.direction, e.amount FROM ledger_transaction_version t "
            + "JOIN ledger_entry_version e ON e.transaction_id = t.transaction_id "
            + "JOIN ledger_account_version a ON a.account_id = e.account_id "
            + "WHERE t.source_entity = 'QbFeeCreditGrant' AND t.source_id = ? ORDER BY t.process_seq_id, e.line_no",
            grantId).stream().map(p -> p.get("account_code") + " " + p.get("direction") + " "
            + ((BigDecimal) p.get("amount")).stripTrailingZeros().toPlainString()).toList();
    }

    static BigDecimal giftTax(String sponsor) {
        return new BigDecimal(String.valueOf(query("SELECT coalesce(sum(gift_tax), 0) AS t FROM qb_fee_payment_version "
            + "WHERE sponsor_id = ?", sponsor).getFirst().get("t")));
    }

    Map<String, Object> sources(String sponsor, Object invoiceId) {
        Map<String, Object> own = items("qb.sponsor.fee-invoice-sources", sponsorToken(sponsor),
            Map.of("params", Map.of("invoiceId", String.valueOf(invoiceId)))).getFirst();
        // Finance reads the same statement over its own datasets.
        assertThat(items("qb.admin.fee-invoice-sources", finance(),
            Map.of("params", Map.of("invoiceId", String.valueOf(invoiceId)))).getFirst()).isEqualTo(own);
        return own;
    }

    Map<String, Object> month(String sponsor) {
        String next = YearMonth.from(clock.instant().atZone(TOKYO)).plusMonths(1).toString();
        return items("qb.sponsor.fee-months", sponsorToken(sponsor), Map.of("params", Map.of("before", next)))
            .getFirst();
    }

    /** The whole daily check of the fee account for the sponsor, the allowance's check among it. */
    List<Map<String, Object>> allDifferences(String sponsor) {
        return feeAccountItems(TestTokens.bearer(tokens, "fm16-recon", QbPermissions.WALLET_SYSTEM), Map.of()).stream()
            .filter(row -> sponsor.equals(String.valueOf(row.get("sponsorId")))).toList();
    }

    @Test
    @Order(1)
    void aFeeGrantedCreditPaysInFullListsItsAmountAndHasNoRevenueAndNoTax() {
        String sponsor = newSponsor(unique("s-fm16-full"));
        String grantId = gift(sponsor, 3_000, 30);
        // Rule 5: granting is no expense and no revenue: the credit (2190) against its allowance (2195).
        assertThat(query("SELECT treatment FROM qb_fee_credit_grant WHERE grant_id = ?", grantId).getFirst())
            .containsEntry("treatment", "PLATFORM");
        assertThat(grantLines(grantId)).containsExactly("2195 DEBIT 3000", "2190 CREDIT 3000");
        assertThat(net(sponsor, "5140")).isEqualByComparingTo("0");

        Map<String, Object> charge = fee(sponsor, 1_000);
        // Rule 4: the fee keeps what it lists.
        assertThat((BigDecimal) charge.get("amount")).isEqualByComparingTo("1000");
        assertThat((BigDecimal) charge.get("tax")).isEqualByComparingTo("100");
        assertThat((BigDecimal) charge.get("total")).isEqualByComparingTo("1100");
        Map<String, Object> invoice = invoiceOf(charge.get("charge_id"));
        assertThat(invoice).containsEntry("status", "PAID");
        // Rule 3: all of it from the granted credit.
        assertThat(remainingOf(grantId)).isEqualByComparingTo("1900");
        // The revenue is listed (4120) and taken out again (4125): net 0; the tax payable: 0.
        assertThat(net(sponsor, "4120")).isEqualByComparingTo("-1000");
        assertThat(net(sponsor, "4125")).isEqualByComparingTo("1000");
        assertThat(net(sponsor, "4120").add(net(sponsor, "4125"))).isEqualByComparingTo("0");
        assertThat(net(sponsor, "2150")).isEqualByComparingTo("0");
        assertThat(net(sponsor, "1130")).isEqualByComparingTo("0");
        // The allowance stands against what is left of the credit, exactly.
        assertThat(net(sponsor, "2195")).isEqualByComparingTo("1900");
        assertThat(ledger("2190", sponsor)).isEqualByComparingTo("1900");
        assertThat(giftTax(sponsor)).isEqualByComparingTo("100");

        // Rule 7: the Sponsor reads the three figures: listed 1,100, taken off 1,100, net 0 and no tax on it.
        assertThat(sources(sponsor, invoice.get("invoice_id"))).containsEntry("giftDeducted", 1100)
            .containsEntry("netCharged", 0).containsEntry("netTax", 0).containsEntry("sourceUnpaid", 0);
        assertThat(month(sponsor)).containsEntry("total", 1100).containsEntry("giftDeducted", 1100);
        Map<String, Object> row = items("qb.sponsor.fee-charges", sponsorToken(sponsor), Map.of()).getFirst();
        assertThat(row).containsEntry("total", 1100);
        assertThat(((Number) row.get("giftDeducted")).longValue() + ((Number) row.get("invoiceGift")).longValue())
            .isEqualTo(1100);
        Map<String, Object> statement = items("qb.sponsor.fee-statement-doc", sponsorToken(sponsor), Map.of("params",
            Map.of("period", charge.get("period"), "asOfDay", clock.instant().atZone(TOKYO).toLocalDate().toString())))
            .getFirst();
        assertThat(statement).containsEntry("total", 1100).containsEntry("giftDeducted", 1100)
            .containsEntry("netCharged", 0).containsEntry("netTax", 0);

        // Rule 2: the credit pays the platform's fees only: it buys no Kudos (there is no cash).
        refused(KudosExchanges.BUY, sponsorToken(sponsor), body("amount", 100), 422);
        assertThat(remainingOf(grantId)).isEqualByComparingTo("1900");

        assertThat(allDifferences(sponsor)).isEmpty();
        assertBooksBalance();
        // The monthly report: the deduction is a kind of its own, and nothing falls into OTHER.
        List<Map<String, Object>> report = items("qb.admin.monthly", finance(), Map.of("params", Map.of("from",
            "2000-01-01T00:00:00Z", "to", clock.instant().plus(Duration.ofDays(1)).toString()), "limit", 100));
        assertThat(report).filteredOn(r -> "FEE_GIFT_DEDUCTED".equals(r.get("category"))).singleElement()
            .satisfies(r -> {
                assertThat(new BigDecimal(String.valueOf(r.get("feeGiftDiscount")))).isEqualByComparingTo("1000");
                assertThat(new BigDecimal(String.valueOf(r.get("feeCreditAllowance")))).isEqualByComparingTo("-1100");
                assertThat(new BigDecimal(String.valueOf(r.get("taxPayable")))).isEqualByComparingTo("100");
            });
        assertThat(report).filteredOn(r -> "FEE_CREDIT_GRANTED".equals(r.get("category"))).singleElement()
            .satisfies(r -> assertThat(new BigDecimal(String.valueOf(r.get("feeCreditAllowance"))))
                .isEqualByComparingTo("3000"));
        everyPostingHasItsKind();
    }

    @Test
    @Order(2)
    void aFeePaidInPartByGrantedCreditKeepsRevenueAndTaxOnItsNetPartAndVoidingPutsAllBack() {
        String sponsor = newSponsor(unique("s-fm16-part"));
        String grantId = discountLot(sponsor, 400, clock.instant().plus(Duration.ofDays(30)));
        cash(sponsor, 1_000);
        Map<String, Object> charge = fee(sponsor, 1_000);
        Map<String, Object> invoice = invoiceOf(charge.get("charge_id"));
        assertThat(invoice).containsEntry("status", "PAID");
        assertThat(remainingOf(grantId)).isEqualByComparingTo("0");
        assertThat(ledger("2160", sponsor)).isEqualByComparingTo("300");
        // 1,100 listed with 100 of tax; 400 from the credit, 700 net. The tax on the net part: ⌊100 × 700 ÷ 1100⌋ = 63,
        // so the discount takes 37 of tax and 363 of revenue; revenue 637 + tax 63 = the 700 of cash.
        assertThat(net(sponsor, "2150")).isEqualByComparingTo("-63");
        assertThat(net(sponsor, "4125")).isEqualByComparingTo("363");
        assertThat(net(sponsor, "4120").add(net(sponsor, "4125"))).isEqualByComparingTo("-637");
        assertThat(net(sponsor, "2195")).isEqualByComparingTo("0");
        assertThat(giftTax(sponsor)).isEqualByComparingTo("37");
        assertThat(sources(sponsor, invoice.get("invoice_id"))).containsEntry("giftDeducted", 400)
            .containsEntry("netCharged", 700).containsEntry("netTax", 63).containsEntry("sourceCash", 700);
        assertThat(month(sponsor)).containsEntry("total", 1100).containsEntry("giftDeducted", 400);
        assertThat(allDifferences(sponsor)).isEmpty();

        // Voided: the fee, its payment and its discount are reversed; the credit is back in its lot, the cash in its.
        voidInvoice(invoice.get("invoice_id"));
        assertThat(invoiceOf(charge.get("charge_id"))).containsEntry("status", QbFees.VOID);
        assertThat(remainingOf(grantId)).isEqualByComparingTo("400");
        assertThat(net(sponsor, "4120")).isEqualByComparingTo("0");
        assertThat(net(sponsor, "4125")).isEqualByComparingTo("0");
        assertThat(net(sponsor, "2150")).isEqualByComparingTo("0");
        assertThat(net(sponsor, "2195")).isEqualByComparingTo("400");
        assertThat(ledger("2190", sponsor)).isEqualByComparingTo("400");
        assertThat(ledger("2160", sponsor)).isEqualByComparingTo("1000");
        assertThat(giftTax(sponsor)).isEqualByComparingTo("0");
        assertThat(sources(sponsor, invoice.get("invoice_id"))).containsEntry("giftDeducted", 0)
            .containsEntry("netCharged", 0).containsEntry("netTax", 0);
        assertThat(allDifferences(sponsor)).isEmpty();
        assertBooksBalance();
        everyPostingHasItsKind();
    }

    @Test
    @Order(3)
    void creditSetAsideIsNoDiscountUntilItPaysAFeeAndGivenBackItIsCreditAgain() {
        // Rejected in review: what was set aside goes back to the lot; no fee, so no revenue and no discount.
        autoApprove(false);
        String rejectedSponsor = reviewedSponsor("fm16-reject");
        String back = discountLot(rejectedSponsor, 2_000, clock.instant().plus(Duration.ofDays(90)));
        String rejected = audienceDraft(rejectedSponsor, "FM16 rejected");
        String requestId = String.valueOf(submit(sponsorToken(rejectedSponsor), rejected).get("approvalRequestId"));
        assertThat(remainingOf(back)).isEqualByComparingTo("1230");
        assertThat(ledger("2180", rejectedSponsor)).isEqualByComparingTo("770");
        // Set aside is not spent: the allowance still stands against all of it.
        assertThat(net(rejectedSponsor, "2195")).isEqualByComparingTo("2000");
        assertThat(net(rejectedSponsor, "4125")).isEqualByComparingTo("0");
        assertThat(allDifferences(rejectedSponsor)).isEmpty();
        decide(requestId, "REJECT", "Not this time");
        assertThat(remainingOf(back)).isEqualByComparingTo("2000");
        assertThat(ledger("2180", rejectedSponsor)).isEqualByComparingTo("0");
        assertThat(net(rejectedSponsor, "2195")).isEqualByComparingTo("2000");
        assertThat(net(rejectedSponsor, "4120")).isEqualByComparingTo("0");
        assertThat(net(rejectedSponsor, "4125")).isEqualByComparingTo("0");
        assertThat(allDifferences(rejectedSponsor)).isEmpty();

        // Going on: the fee of 770 (700 and its tax) is charged from the prepayment, all of it granted credit.
        autoApprove(true);
        String sponsor = pricedSponsor("fm16-live");
        String grantId = discountLot(sponsor, 1_000, clock.instant().plus(Duration.ofDays(90)));
        String publicationId = audienceDraft(sponsor, "FM16 live");
        submit(sponsorToken(sponsor), publicationId);
        assertThat(net(sponsor, "4125")).isEqualByComparingTo("0");
        goLive(publicationId);
        Map<String, Object> charge = query("SELECT * FROM qb_fee_charge_version WHERE sponsor_id = ? AND kind = "
            + "'AUDIENCE'", sponsor).getFirst();
        assertThat((BigDecimal) charge.get("total")).isEqualByComparingTo(SET_ASIDE);
        Map<String, Object> invoice = invoiceOf(charge.get("charge_id"));
        assertThat(invoice).containsEntry("status", "PAID");
        assertThat(net(sponsor, "4120")).isEqualByComparingTo("-700");
        assertThat(net(sponsor, "4125")).isEqualByComparingTo("700");
        assertThat(net(sponsor, "2150")).isEqualByComparingTo("0");
        assertThat(net(sponsor, "2195")).isEqualByComparingTo("230");
        assertThat(ledger("2180", sponsor)).isEqualByComparingTo("0");
        assertThat(sources(sponsor, invoice.get("invoice_id"))).containsEntry("giftDeducted", 770)
            .containsEntry("netCharged", 0).containsEntry("netTax", 0);
        assertThat(allDifferences(sponsor)).isEmpty();

        // The invoice voided: the fee and its discount are reversed and the credit is in its lot again.
        voidInvoice(invoice.get("invoice_id"));
        assertThat(remainingOf(grantId)).isEqualByComparingTo("1000");
        assertThat(net(sponsor, "4120")).isEqualByComparingTo("0");
        assertThat(net(sponsor, "4125")).isEqualByComparingTo("0");
        assertThat(net(sponsor, "2150")).isEqualByComparingTo("0");
        assertThat(net(sponsor, "2195")).isEqualByComparingTo("1000");
        assertThat(allDifferences(sponsor)).isEmpty();
        assertBooksBalance();
        everyPostingHasItsKind();
    }

    @Test
    @Order(4)
    void aCreditNoteGivingGrantedCreditBackPutsItsRevenueAndTaxBackToo() {
        String sponsor = newSponsor(unique("s-fm16-note"));
        String grantId = discountLot(sponsor, 1_100, clock.instant().plus(Duration.ofDays(30)));
        Map<String, Object> charge = fee(sponsor, 1_000);
        assertThat(remainingOf(grantId)).isEqualByComparingTo("0");
        assertThat(net(sponsor, "4125")).isEqualByComparingTo("1000");

        // A credit note for 400 of the fee (440 with its tax): a prepaid fee's goes back to what paid it, the credit.
        Map<String, Object> asked = run(FeeRequests.RECORD, finance(), body("kind", QbFees.REQUEST_CREDIT_NOTE,
            "chargeId", String.valueOf(charge.get("charge_id")), "amount", 400, "reason", "Two weeks down"));
        approve(asked.get("approvalRequestId"));
        assertThat(query("SELECT status FROM qb_fee_request WHERE request_id = ?", asked.get("requestId")).getFirst())
            .containsEntry("status", QbFees.DONE);
        assertThat(remainingOf(grantId)).isEqualByComparingTo("440");
        // The fee is now 660 listed (600 and 60), all of it paid by granted credit: revenue and tax stay 0, the
        // discount is what the credit still pays (600), the allowance what is left of the credit (440).
        assertThat(net(sponsor, "4120")).isEqualByComparingTo("-600");
        assertThat(net(sponsor, "4125")).isEqualByComparingTo("600");
        assertThat(net(sponsor, "2150")).isEqualByComparingTo("0");
        assertThat(net(sponsor, "2195")).isEqualByComparingTo("440");
        assertThat(ledger("2190", sponsor)).isEqualByComparingTo("440");
        assertThat(giftTax(sponsor)).isEqualByComparingTo("60");
        assertThat(allDifferences(sponsor)).isEmpty();
        assertBooksBalance();
        everyPostingHasItsKind();
    }

    @Test
    @Order(5)
    void creditAnOperatorBearsAndCreditGrantedBeforeKeepTheirAccounting() {
        // The onboarding credit is the operator's to bear (the parameter of its source): no discount.
        param(QbParams.FEE_CREDIT_GRANT_ENABLED, "true");
        param(QbParams.operatorGiftTreatment("ONBOARDING"), "OPERATOR");
        NewOperator operator = newOperatorWithLead(operatorsAdmin(), unique("FM16 operator"), null);
        String sponsor = newSponsor(unique("s-fm16-operator"));
        run(OperatorProcesses.ASSIGN, TestTokens.bearer(tokens, "fm16-hq", QbPermissions.OPERATORS_WRITE,
            QbPermissions.OPERATORS_READ), body("userId", sponsor, "operatorId", operator.operatorId(), "reason",
            "F-M16"));
        run(FeeCredits.ONBOARDING, memberSession(operator.leadId(), operator.operatorId()), body("sponsorId", sponsor));
        Map<String, Object> lot = query("SELECT * FROM qb_fee_credit_grant WHERE sponsor_id = ?", sponsor).getFirst();
        assertThat(lot).containsEntry("treatment", "OPERATOR");
        long granted = ((BigDecimal) lot.get("amount")).longValueExact();
        assertThat(grantLines(String.valueOf(lot.get("grant_id")))).containsExactly("5140 DEBIT " + granted,
            "2190 CREDIT " + granted);
        fee(sponsor, 500);
        assertThat(net(sponsor, "4120")).isEqualByComparingTo("-500");
        assertThat(net(sponsor, "4125")).isEqualByComparingTo("0");
        assertThat(net(sponsor, "2150")).isEqualByComparingTo("-50");
        assertThat(net(sponsor, "2195")).isEqualByComparingTo("0");
        assertThat(giftTax(sponsor)).isEqualByComparingTo("0");
        assertThat(allDifferences(sponsor)).isEmpty();

        // The platform's own operator is the platform itself (the owner, 2026-12-28): the same onboarding credit,
        // under the same parameter, is the platform's own gift to its Sponsor: a discount, no revenue, no tax.
        String own = newSponsor(unique("s-fm16-own"));
        assertThat(query("SELECT operator_id FROM qb_sponsor_operator WHERE user_id = ?", own).getFirst())
            .containsEntry("operator_id", platformOperator());
        String ownLead = verifiedUser(unique("fm16-own-lead"));
        run(OperatorProcesses.MEMBER_ADD, operatorsAdmin(), body("operatorId", platformOperator(), "userId", ownLead,
            "lead", true));
        run(FeeCredits.ONBOARDING, memberSession(ownLead, platformOperator()), body("sponsorId", own));
        Map<String, Object> ownLot = query("SELECT * FROM qb_fee_credit_grant WHERE sponsor_id = ?", own).getFirst();
        assertThat(ownLot).containsEntry("treatment", "PLATFORM");
        long ownGranted = ((BigDecimal) ownLot.get("amount")).longValueExact();
        assertThat(grantLines(String.valueOf(ownLot.get("grant_id")))).containsExactly("2195 DEBIT " + ownGranted,
            "2190 CREDIT " + ownGranted);
        fee(own, 500);
        assertThat(net(own, "4120").add(net(own, "4125"))).isEqualByComparingTo("0");
        assertThat(net(own, "2150")).isEqualByComparingTo("0");
        assertThat(net(own, "5140")).isEqualByComparingTo("0");
        assertThat(giftTax(own)).isEqualByComparingTo("50");
        assertThat(allDifferences(own)).isEmpty();

        // A lot granted before F-M16 recorded no treatment: paid from as it was granted (5140, no discount).
        String before = newSponsor(unique("s-fm16-before"));
        grant(before, 800, clock.instant().plus(Duration.ofDays(30)));
        fee(before, 500);
        assertThat(net(before, "4125")).isEqualByComparingTo("0");
        assertThat(net(before, "2150")).isEqualByComparingTo("-50");
        assertThat(net(before, "2195")).isEqualByComparingTo("0");
        // The Sponsor still reads what the credit took off the fee: who bears it is not theirs to see.
        assertThat(month(before)).containsEntry("total", 550).containsEntry("giftDeducted", 550);
        // Its invoice lists the credit taken off and the net, and no tax on the net: this credit is no discount, the
        // fee keeps its tax in full, so the document states none rather than a figure that contradicts the net of 0.
        Map<String, Object> plain = sources(before, invoiceOf(query("SELECT charge_id FROM qb_fee_charge_version "
            + "WHERE sponsor_id = ?", before).getFirst().get("charge_id")).get("invoice_id"));
        assertThat(plain).containsEntry("giftDeducted", 550).containsEntry("netCharged", 0);
        assertThat(plain.get("netTax")).isNull();
        assertThat(allDifferences(before).stream().filter(row -> ReconChecks.FEE_CREDIT_ALLOWANCE.equals(
            row.get("checkCode")))).isEmpty();
        assertBooksBalance();
    }

    @Test
    @Order(6)
    void grantedCreditThatExpiresMakesNoRevenueAndNoExpense() {
        String sponsor = newSponsor(unique("s-fm16-expire"));
        String grantId = gift(sponsor, 500, 3);
        fee(sponsor, 100);
        assertThat(remainingOf(grantId)).isEqualByComparingTo("390");
        clock.set(clock.instant().plus(Duration.ofDays(4)));
        execute("UPDATE jabiz_shedlock SET lock_until = locked_at");
        jobRunner.execute(expireJob, clock.instant());
        Map<String, Object> lot = query("SELECT * FROM qb_fee_credit_grant WHERE grant_id = ?", grantId).getFirst();
        assertThat((BigDecimal) lot.get("remaining")).isEqualByComparingTo("0");
        assertThat((BigDecimal) lot.get("voided_amount")).isEqualByComparingTo("390");
        // What was left leaves the credit and its allowance together: nothing reaches the profit and loss.
        assertThat(grantLines(grantId)).containsExactly("2195 DEBIT 500", "2190 CREDIT 500", "2190 DEBIT 390",
            "2195 CREDIT 390");
        assertThat(ledger("2190", sponsor)).isEqualByComparingTo("0");
        assertThat(net(sponsor, "2195")).isEqualByComparingTo("0");
        assertThat(net(sponsor, "5140")).isEqualByComparingTo("0");
        // The only revenue is the fee's, and the credit that paid it took it out again.
        assertThat(net(sponsor, "4120").add(net(sponsor, "4125"))).isEqualByComparingTo("0");
        assertThat(net(sponsor, "2150")).isEqualByComparingTo("0");
        assertThat(balanceOf(sponsor)).isEqualByComparingTo("0");
        assertThat(allDifferences(sponsor)).isEmpty();
        assertBooksBalance();
        everyPostingHasItsKind();
    }

    void creditNote(Object chargeId, long amount) {
        Map<String, Object> asked = run(FeeRequests.RECORD, finance(), body("kind", QbFees.REQUEST_CREDIT_NOTE,
            "chargeId", String.valueOf(chargeId), "amount", amount, "reason", "F-M16 review"));
        approve(asked.get("approvalRequestId"));
        assertThat(query("SELECT status FROM qb_fee_request WHERE request_id = ?", asked.get("requestId")).getFirst())
            .containsEntry("status", QbFees.DONE);
    }

    /**
     * The review of 2026-12-28 (b): a credit note on a prepaid fee that granted credit paid in part never leaves the
     * fee's tax below 0 or above the tax on its net part. A fee of 109 and 10 of tax (119), 19 from the credit and 100
     * in cash, is the case where the note's own proportion is off by one.
     */
    @Test
    @Order(7)
    void aCreditNoteOnAFeePaidInPartByGrantedCreditLeavesTheTaxOnTheNetPart() {
        // The note gives the cash back and 10 of the credit: 9 left, no tax, all of it granted credit.
        String sponsor = newSponsor(unique("s-fm16-net"));
        String grantId = discountLot(sponsor, 19, clock.instant().plus(Duration.ofDays(30)));
        cash(sponsor, 100);
        Map<String, Object> charge = fee(sponsor, 109);
        assertThat(invoiceOf(charge.get("charge_id"))).containsEntry("status", "PAID");
        assertThat(net(sponsor, "2150")).isEqualByComparingTo("-8");
        creditNote(charge.get("charge_id"), 100);
        assertThat(remainingOf(grantId)).isEqualByComparingTo("10");
        assertThat(ledger("2160", sponsor)).isEqualByComparingTo("100");
        assertThat(net(sponsor, "2150")).isEqualByComparingTo("0");
        assertThat(net(sponsor, "4120")).isEqualByComparingTo("-9");
        assertThat(net(sponsor, "4125")).isEqualByComparingTo("9");
        assertThat(net(sponsor, "2195")).isEqualByComparingTo("10");
        // The parts of granted credit add up to the postings: 2 taken out, 2 put back.
        assertThat(giftTax(sponsor)).isEqualByComparingTo("0");
        assertThat(allDifferences(sponsor)).isEmpty();

        // No credit goes back and the tax still moves: a note of 91 and 9 gives only cash back; the 18 and 1 left are
        // all paid by granted credit, so the fee keeps no tax (2 were out, the note takes 9 of 10, 1 is put back).
        String other = newSponsor(unique("s-fm16-net-cash"));
        String otherGrant = discountLot(other, 19, clock.instant().plus(Duration.ofDays(30)));
        cash(other, 100);
        Map<String, Object> second = fee(other, 109);
        creditNote(second.get("charge_id"), 91);
        assertThat(remainingOf(otherGrant)).isEqualByComparingTo("0");
        assertThat(ledger("2160", other)).isEqualByComparingTo("100");
        assertThat(net(other, "2150")).isEqualByComparingTo("0");
        assertThat(net(other, "4120").add(net(other, "4125"))).isEqualByComparingTo("0");
        assertThat(net(other, "2195")).isEqualByComparingTo("0");
        assertThat(allDifferences(other)).isEmpty();

        // The note first, the credit after: 119 owed, a note of 100 and 10 pays the fee's own invoice, granted credit
        // pays the 9 left. Cut on the fee as charged it would take 1 of tax out of a fee that has none left.
        String third = newSponsor(unique("s-fm16-net-later"));
        Map<String, Object> owed = fee(third, 109);
        Map<String, Object> invoice = invoiceOf(owed.get("charge_id"));
        assertThat(invoice.get("status")).isNotEqualTo("PAID");
        creditNote(owed.get("charge_id"), 100);
        String late = discountLot(third, 9, clock.instant().plus(Duration.ofDays(30)));
        run(com.jabiz.quizbuks.fee.FeeProcesses.PAY, sponsorToken(third),
            body("invoiceId", String.valueOf(invoice.get("invoice_id"))));
        assertThat(invoiceOf(owed.get("charge_id"))).containsEntry("status", "PAID");
        assertThat(remainingOf(late)).isEqualByComparingTo("0");
        assertThat(net(third, "2150")).isEqualByComparingTo("0");
        assertThat(net(third, "4120").add(net(third, "4125"))).isEqualByComparingTo("0");
        assertThat(giftTax(third)).isEqualByComparingTo("0");
        assertThat(allDifferences(third)).isEmpty();
        assertBooksBalance();
        everyPostingHasItsKind();
    }

    static BigDecimal balanceOf(String sponsor) {
        List<Map<String, Object>> rows = query("SELECT balance FROM qb_wallet WHERE owner_id = ? AND kind = ?",
            sponsor, QbWallets.FEE_CREDIT);
        return rows.isEmpty() ? BigDecimal.ZERO : (BigDecimal) rows.getFirst().get("balance");
    }
}
