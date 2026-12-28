package com.jabiz.quizbuks.fee;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import org.junit.jupiter.api.Test;

/** F-M16: granted credit that is a discount takes revenue and tax out, so both stand on the net part only. */
class GiftDiscountRulesTest {

    private static BigDecimal yen(long value) {
        return BigDecimal.valueOf(value);
    }

    @Test
    void onlyAPlatformLotIsADiscount() {
        assertThat(GiftDiscountRules.discount("PLATFORM")).isTrue();
        assertThat(GiftDiscountRules.discount("OPERATOR")).isFalse();
        // A lot granted before F-M16 recorded no treatment: it keeps the accounting it was granted with.
        assertThat(GiftDiscountRules.discount(null)).isFalse();
    }

    @Test
    void theTreatmentAtGrantIsTheParametersAndThePlatformsWhenNotSet() {
        assertThat(GiftDiscountRules.treatmentAtGrant("OPERATOR")).isEqualTo("OPERATOR");
        assertThat(GiftDiscountRules.treatmentAtGrant(" OPERATOR ")).isEqualTo("OPERATOR");
        assertThat(GiftDiscountRules.treatmentAtGrant("PLATFORM")).isEqualTo("PLATFORM");
        assertThat(GiftDiscountRules.treatmentAtGrant(null)).isEqualTo("PLATFORM");
        assertThat(GiftDiscountRules.treatmentAtGrant("")).isEqualTo("PLATFORM");
    }

    @Test
    void aSponsorOfThePlatformsOwnOperatorIsGivenThePlatformsGiftWhateverTheSource() {
        // The owner, 2026-12-28: the platform's own operator is the platform itself; other operators bear what the
        // parameter of the source says, so the platform loses nothing on their gifts.
        assertThat(GiftDiscountRules.treatmentAtGrant("OPERATOR", true)).isEqualTo("PLATFORM");
        assertThat(GiftDiscountRules.treatmentAtGrant(null, true)).isEqualTo("PLATFORM");
        assertThat(GiftDiscountRules.treatmentAtGrant("OPERATOR", false)).isEqualTo("OPERATOR");
        assertThat(GiftDiscountRules.treatmentAtGrant("PLATFORM", false)).isEqualTo("PLATFORM");
        assertThat(GiftDiscountRules.treatmentAtGrant(null, false)).isEqualTo("PLATFORM");
    }

    @Test
    void aFeeGrantedCreditPaysInFullHasNoRevenueAndNoTax() {
        GiftDiscountRules.Figures figures = GiftDiscountRules.figures(yen(1_100), yen(100), yen(1_100));
        assertThat(figures.list()).isEqualByComparingTo("1100");
        assertThat(figures.giftDeducted()).isEqualByComparingTo("1100");
        assertThat(figures.net()).isEqualByComparingTo("0");
        assertThat(figures.netTax()).isEqualByComparingTo("0");
        assertThat(GiftDiscountRules.taxOut(yen(1_100), yen(100), yen(1_100))).isEqualByComparingTo("100");
    }

    @Test
    void aFeeNoGrantedCreditPaysKeepsItsTax() {
        GiftDiscountRules.Figures figures = GiftDiscountRules.figures(yen(1_100), yen(100), yen(0));
        assertThat(figures.giftDeducted()).isEqualByComparingTo("0");
        assertThat(figures.net()).isEqualByComparingTo("1100");
        assertThat(figures.netTax()).isEqualByComparingTo("100");
    }

    @Test
    void aPartlyPaidFeeKeepsExactlyTheTaxOnItsNetPart() {
        // The rule: the tax kept = ⌊tax × net ÷ total⌋, toward zero; the discount takes the rest.
        long[][] cases = {{1_100, 100, 550}, {1_100, 100, 1}, {1_100, 100, 1_099}, {333, 30, 100}, {7, 1, 3},
            {10_999, 999, 4_321}, {55, 5, 54}};
        for (long[] c : cases) {
            BigDecimal total = yen(c[0]);
            BigDecimal tax = yen(c[1]);
            BigDecimal gift = yen(c[2]);
            BigDecimal expected = tax.multiply(total.subtract(gift)).divide(total, 0, RoundingMode.DOWN);
            GiftDiscountRules.Figures figures = GiftDiscountRules.figures(total, tax, gift);
            assertThat(figures.netTax()).as("net tax of %s", List.of(c[0], c[1], c[2])).isEqualByComparingTo(expected);
            assertThat(figures.net()).isEqualByComparingTo(total.subtract(gift));
            assertThat(GiftDiscountRules.taxOut(total, tax, gift)).isEqualByComparingTo(tax.subtract(expected));
        }
        assertThat(GiftDiscountRules.figures(yen(1_100), yen(100), yen(550)).netTax()).isEqualByComparingTo("50");
    }

    @Test
    void severalPartsTakeTogetherWhatOnePartWouldHave() {
        // 333 with 30 of tax, paid by three lots of 100, 100 and 133: each takes the difference of the cumulative.
        GiftDiscountRules.Running running = new GiftDiscountRules.Running(yen(333), yen(30), null, null);
        BigDecimal first = running.next(yen(100));
        BigDecimal second = running.next(yen(100));
        BigDecimal third = running.next(yen(133));
        assertThat(first.add(second)).isEqualByComparingTo(GiftDiscountRules.taxOut(yen(333), yen(30), yen(200)));
        assertThat(first.add(second).add(third)).isEqualByComparingTo("30");
        assertThat(running.gift()).isEqualByComparingTo("333");
        assertThat(running.taxOut()).isEqualByComparingTo("30");
    }

    @Test
    void aLaterPaymentGoesOnFromWhatThePartsBeforeTook() {
        // An invoice paid in two payments: the second starts from the first's figures.
        GiftDiscountRules.Running first = new GiftDiscountRules.Running(yen(1_100), yen(100), null, null);
        BigDecimal one = first.next(yen(400));
        GiftDiscountRules.Running second = new GiftDiscountRules.Running(yen(1_100), yen(100), yen(400), one);
        BigDecimal two = second.next(yen(700));
        assertThat(one.add(two)).isEqualByComparingTo("100");
    }

    @Test
    void creditGivenBackPutsBackExactlyWhatItTook() {
        GiftDiscountRules.Running running = new GiftDiscountRules.Running(yen(1_100), yen(100), null, null);
        BigDecimal taken = running.next(yen(730));
        BigDecimal back = running.next(yen(-730));
        assertThat(back).isEqualByComparingTo(taken.negate());
        assertThat(running.taxOut()).isEqualByComparingTo("0");
        // Half given back: the tax left out is the tax of what granted credit still pays.
        GiftDiscountRules.Running half = new GiftDiscountRules.Running(yen(1_100), yen(100), null, null);
        half.next(yen(1_100));
        half.next(yen(-550));
        assertThat(half.taxOut()).isEqualByComparingTo(GiftDiscountRules.taxOut(yen(1_100), yen(100), yen(550)));
    }

    @Test
    void aFeeWithoutTaxHasNoneToTakeOut() {
        assertThat(GiftDiscountRules.taxOut(yen(1_000), yen(0), yen(1_000))).isEqualByComparingTo("0");
        assertThat(GiftDiscountRules.taxOut(yen(0), yen(0), yen(0))).isEqualByComparingTo("0");
        // More than the fee is the fee: the discount never exceeds what is listed.
        assertThat(GiftDiscountRules.figures(yen(1_100), yen(100), yen(5_000)).net()).isEqualByComparingTo("0");
    }

    /**
     * The main session's review (2026-12-28): a fee of 109 and 10 of tax, 19 of it paid by granted credit and 100 in
     * cash; a credit note of 100 and its 10 of tax gives the cash back and 10 of the credit. Cut on the note's own
     * figures the credit put back 1 of tax and the fee kept -1; on the fee net of the note (9, no tax, all of it
     * granted credit) it keeps 0.
     */
    @Test
    void aCreditNoteLeavesThePrepaidFeesTaxOnItsNetPartNeverBelowZero() {
        assertThat(GiftDiscountRules.taxOut(yen(119), yen(10), yen(19))).isEqualByComparingTo("2");
        GiftDiscountRules.NoteBack back = GiftDiscountRules.noteBack(yen(119), yen(10), yen(0), yen(0), yen(19),
            yen(110), yen(10), List.of(yen(100), yen(10)), List.of(false, true));
        assertThat(back.total()).isEqualByComparingTo("2");
        assertThat(back.parts().get(0)).isNull();
        // The fee's tax 10, the note's 10, taken out 2, put back 2: 0 kept.
        assertThat(yen(10).subtract(yen(10)).subtract(yen(2)).add(back.total())).isEqualByComparingTo("0");

        // No granted credit goes back, the tax still moves: a note of 91 and 9 gives the cash back; what is left
        // (18 and 1) is all paid by granted credit, so the 1 it keeps is taken out and 1 of the 2 is put back.
        GiftDiscountRules.NoteBack cashOnly = GiftDiscountRules.noteBack(yen(119), yen(10), yen(0), yen(0), yen(19),
            yen(100), yen(9), List.of(yen(100)), List.of(false));
        assertThat(cashOnly.shift()).isEqualByComparingTo("1");
        assertThat(cashOnly.total()).isEqualByComparingTo("1");
        // A fee no granted credit paid: nothing moves.
        assertThat(GiftDiscountRules.noteBack(yen(119), yen(10), yen(0), yen(0), yen(0), yen(100), yen(9),
            List.of(yen(100)), List.of(false)).total()).isEqualByComparingTo("0");
    }

    /**
     * Every fee from 1 to 130 with its tax at 10%, paid by granted credit and cash in several splits, then credited by
     * one note and by a second that credits the rest (the note's tax as {@link CreditNoteRules}; the cash goes back
     * first, as {@link CreditNoteAllocation}): after each step the tax the fee keeps is the tax on its net part,
     * between 0 and the fee's tax less the notes'.
     */
    @Test
    void acrossPaymentsNotesAndCreditGivenBackTheTaxKeptIsTheTaxOnTheNetPart() {
        BigDecimal rate = new BigDecimal("0.10");
        for (long amount = 1; amount <= 130; amount += 3) {
            BigDecimal feeAmount = yen(amount);
            BigDecimal feeTax = feeAmount.multiply(rate).setScale(0, RoundingMode.FLOOR);
            BigDecimal total = feeAmount.add(feeTax);
            for (long gift = 0; gift <= total.longValue(); gift += Math.max(1, total.longValue() / 7)) {
                // Paid in two parts of granted credit, then the cash.
                GiftDiscountRules.Running running = new GiftDiscountRules.Running(total, feeTax, null, null);
                BigDecimal out = running.next(yen(gift / 2)).add(running.next(yen(gift - gift / 2)));
                assertKept(total, feeTax, yen(0), yen(0), yen(gift), out);
                BigDecimal giftNet = yen(gift);
                BigDecimal cashNet = total.subtract(giftNet);
                BigDecimal credited = BigDecimal.ZERO;
                BigDecimal creditedTax = BigDecimal.ZERO;
                for (long first = 1; first <= amount; first += Math.max(1, amount / 5)) {
                    BigDecimal outNow = out;
                    BigDecimal gNow = giftNet;
                    BigDecimal cNow = cashNet;
                    BigDecimal cr = credited;
                    BigDecimal crTax = creditedTax;
                    for (BigDecimal noteAmount : List.of(yen(first), feeAmount.subtract(yen(first)))) {
                        if (noteAmount.signum() == 0) {
                            continue;
                        }
                        BigDecimal noteTax = CreditNoteRules.tax(noteAmount, feeAmount, feeTax, rate, cr, crTax);
                        BigDecimal noteTotal = noteAmount.add(noteTax);
                        BigDecimal cashBack = noteTotal.min(cNow);
                        BigDecimal giftBack = noteTotal.subtract(cashBack);
                        GiftDiscountRules.NoteBack back = GiftDiscountRules.noteBack(total, feeTax, cr.add(crTax),
                            crTax, gNow, noteTotal, noteTax, List.of(cashBack, giftBack), List.of(false, true));
                        outNow = outNow.subtract(back.total());
                        gNow = gNow.subtract(giftBack);
                        cNow = cNow.subtract(cashBack);
                        cr = cr.add(noteAmount);
                        crTax = crTax.add(noteTax);
                        assertKept(total, feeTax, cr.add(crTax), crTax, gNow, outNow);
                    }
                    // The whole fee credited: nothing of it is left, nothing taken out.
                    assertThat(outNow).isEqualByComparingTo("0");
                    assertThat(gNow).isEqualByComparingTo("0");
                }
            }
        }
    }

    private static void assertKept(BigDecimal total, BigDecimal tax, BigDecimal notesTotal, BigDecimal notesTax,
        BigDecimal gift, BigDecimal out) {
        BigDecimal netTotal = total.subtract(notesTotal);
        BigDecimal netTax = tax.subtract(notesTax);
        BigDecimal kept = netTax.subtract(out);
        BigDecimal onNet = netTotal.signum() == 0 ? BigDecimal.ZERO
            : netTax.multiply(netTotal.subtract(gift)).divide(netTotal, 0, RoundingMode.DOWN);
        assertThat(kept).as("fee %s tax %s notes %s/%s gift %s", total, tax, notesTotal, notesTax, gift)
            .isEqualByComparingTo(onNet).isBetween(BigDecimal.ZERO, netTax);
    }

    /** A fee whose own invoice is paid later, after a note took part of it: the granted credit is cut on what is left. */
    @Test
    void grantedCreditPayingAfterANoteIsCutOnTheFeeNetOfTheNote() {
        // 119 owed, a note of 110 (its tax 10) pays the invoice; granted credit pays the 9 left: no tax is in it.
        assertThat(GiftDiscountRules.taxOutNet(yen(119), yen(10), yen(110), yen(10), yen(9))).isEqualByComparingTo("0");
        // On the fee as charged it would have taken 1 out, leaving -1.
        assertThat(GiftDiscountRules.taxOut(yen(119), yen(10), yen(9))).isEqualByComparingTo("1");
    }
}
