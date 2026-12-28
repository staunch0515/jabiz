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
}
