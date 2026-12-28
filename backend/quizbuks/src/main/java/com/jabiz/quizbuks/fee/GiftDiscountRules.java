package com.jabiz.quizbuks.fee;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Objects;

/**
 * Credit the platform gives is a discount, not revenue (F-M16, the owner 2026-12-28): the part of a fee a lot treated
 * as {@value #PLATFORM} pays is taken out of the fee revenue and out of the consumption tax, so that revenue and tax
 * are recognised on the net charged part only. Pure Java.
 *
 * <p>The rounding, the one rule: a fee of {@code total} (its amount and its {@code tax}) of which granted credit has
 * paid {@code gift} so far keeps the tax on its net part, {@code ⌊tax × (total − gift) ÷ total⌋} (toward zero, as the
 * fee's own tax is); the tax the discount takes out is the rest, {@code tax − } that. It is computed on the
 * cumulative figure and each part takes the difference to what the parts before it took, so however many parts pay a
 * fee, the tax left is exactly the tax on its net part, a fee paid in full by granted credit has tax 0, and credit
 * given back puts back exactly what it took.
 */
public final class GiftDiscountRules {

    /** The lot is the platform's: a discount. */
    public static final String PLATFORM = "PLATFORM";
    /** The lot is borne by the sponsor's operator: no discount (as before F-M16). */
    public static final String OPERATOR = "OPERATOR";

    private GiftDiscountRules() {}

    /** Whether a lot recorded with this treatment is a discount; one with none (granted before F-M16) is not. */
    public static boolean discount(Object treatment) {
        return PLATFORM.equals(treatment);
    }

    /**
     * The treatment a lot is granted with, from the parameter of its source: {@value #OPERATOR} only when the parameter
     * says so; anything else (not set, blank) is the platform's own gift, a discount.
     */
    public static String treatmentAtGrant(String parameter) {
        return parameter != null && OPERATOR.equals(parameter.trim()) ? OPERATOR : PLATFORM;
    }

    /**
     * The treatment a lot is granted with (the owner, 2026-12-28): a sponsor of the platform's own operator (the
     * default one, the platform itself), or of no operator, is given the platform's own gift whatever its source, a
     * discount; a sponsor of another operator is given what the source's parameter says, so that a gift the operator
     * gives is recovered from its share and costs the platform nothing (the decision of 2026-11-13, for them only).
     */
    public static String treatmentAtGrant(String parameter, boolean ownOperator) {
        return ownOperator ? PLATFORM : treatmentAtGrant(parameter);
    }

    /** The tax the discount has taken out of a fee once granted credit has paid {@code gift} of its {@code total}. */
    public static BigDecimal taxOut(BigDecimal total, BigDecimal tax, BigDecimal gift) {
        Objects.requireNonNull(total, "total");
        Objects.requireNonNull(tax, "tax");
        Objects.requireNonNull(gift, "gift");
        if (total.signum() <= 0 || tax.signum() <= 0) {
            return BigDecimal.ZERO;
        }
        BigDecimal covered = gift.max(BigDecimal.ZERO).min(total);
        BigDecimal kept = tax.multiply(total.subtract(covered)).divide(total, 0, RoundingMode.DOWN);
        return tax.subtract(kept);
    }

    /**
     * The figures of a fee or an invoice as its discount is cut: its total and tax, the granted credit (discount) that
     * has paid it so far and the tax taken out with it. Each {@link #next} is one more part (negative: given back).
     */
    public static final class Running {

        private final BigDecimal total;
        private final BigDecimal tax;
        private BigDecimal gift;
        private BigDecimal taxOut;

        public Running(BigDecimal total, BigDecimal tax, BigDecimal giftBefore, BigDecimal taxOutBefore) {
            this.total = Objects.requireNonNull(total, "total");
            this.tax = Objects.requireNonNull(tax, "tax");
            this.gift = giftBefore == null ? BigDecimal.ZERO : giftBefore;
            this.taxOut = taxOutBefore == null ? BigDecimal.ZERO : taxOutBefore;
        }

        /** The tax in the next part of {@code amount} (negative for a part given back). */
        public BigDecimal next(BigDecimal amount) {
            gift = gift.add(amount);
            BigDecimal now = GiftDiscountRules.taxOut(total, tax, gift);
            BigDecimal part = now.subtract(taxOut);
            taxOut = now;
            return part;
        }

        public BigDecimal gift() {
            return gift;
        }

        public BigDecimal taxOut() {
            return taxOut;
        }
    }

    /** The three figures of a fee: what it lists, what granted credit took off, what is charged. */
    public record Figures(BigDecimal list, BigDecimal giftDeducted, BigDecimal net, BigDecimal netTax) {}

    /** {@link Figures} of a fee of {@code total} and {@code tax} of which the discount paid {@code gift}. */
    public static Figures figures(BigDecimal total, BigDecimal tax, BigDecimal gift) {
        BigDecimal covered = gift.max(BigDecimal.ZERO).min(total.max(BigDecimal.ZERO));
        return new Figures(total, covered, total.subtract(covered), tax.subtract(taxOut(total, tax, covered)));
    }
}
