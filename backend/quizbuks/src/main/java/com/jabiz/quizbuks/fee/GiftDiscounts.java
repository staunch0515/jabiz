package com.jabiz.quizbuks.fee;

import com.jabiz.ledger.Direction;
import com.jabiz.process.ProcessContext;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.wallet.QbLedger;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.ledger.LedgerProcesses;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * The postings of F-M16 ({@link GiftDiscountRules}): which account stands against a lot of granted credit, and the
 * discount a lot that is the platform's takes out of the revenue and the tax when it pays a fee. Every place that
 * spends granted credit on a fee, or gives it back from one, posts through here, so the rule is in one place.
 */
final class GiftDiscounts {

    /** The posting's descriptions (the monthly report tells them from the payments by their accounts). */
    static final String APPLIED = "Platform fee paid by granted credit: a discount, no revenue and no tax";
    static final String GIVEN_BACK = "Granted credit given back from a platform fee: its discount undone";

    private GiftDiscounts() {}

    /**
     * The account a lot's grant and voids are posted against 2190: the allowance (2195, no expense) for a lot that is
     * a discount; the promotion expenses (5140) for the others, as before F-M16.
     */
    static String against(EntityInstance grant) {
        return grant != null && GiftDiscountRules.discount(grant.get("treatment")) ? QbLedger.FEE_CREDIT_ALLOWANCE
            : QbLedger.FEE_CREDIT_PROMOTION;
    }

    static boolean discount(EntityInstance grant) {
        return grant != null && GiftDiscountRules.discount(grant.get("treatment"));
    }

    /** The parts of granted credit that paid these targets (a fee, its own invoice), whatever their lot. */
    static EntityQuery partsOf(List<Object> targetIds) {
        return EntityQuery.builder().where(new QueryPredicate.And(List.of(
                new QueryPredicate.In("targetId", targetIds),
                new QueryPredicate.Eq("subAccount", QbFeeAccount.FEE_CREDIT))))
            .limit(FeeSettlement.MAX_PARTS + 1).build();
    }

    /**
     * As {@link #running}, of a prepaid fee net of its credit notes ({@link GiftDiscountRules#taxOutNet}): the tax
     * taken out so far is what the rule gives for the granted credit that paid before, since a note moves it too.
     */
    static GiftDiscountRules.Running runningNet(BigDecimal total, BigDecimal tax, List<EntityInstance> notes,
        List<EntityInstance> before) {
        if (notes.isEmpty()) {
            return running(total, tax, before);
        }
        if (notes.size() > FeeSettlement.MAX_PARTS || before.size() > FeeSettlement.MAX_PARTS) {
            throw new IllegalStateException("More notes or parts of granted credit on one fee than "
                + FeeSettlement.MAX_PARTS);
        }
        BigDecimal notesTotal = BigDecimal.ZERO;
        BigDecimal notesTax = BigDecimal.ZERO;
        for (EntityInstance note : notes) {
            notesTotal = notesTotal.add(FeeGate.money(note.get("total")));
            notesTax = notesTax.add(FeeGate.money(note.get("tax")));
        }
        BigDecimal gift = BigDecimal.ZERO;
        for (EntityInstance part : before) {
            if (part.get("giftTax") != null) {
                gift = gift.add(FeeGate.money(part.get("amount")));
            }
        }
        BigDecimal netTotal = total.subtract(notesTotal).max(BigDecimal.ZERO);
        BigDecimal netTax = tax.subtract(notesTax).max(BigDecimal.ZERO);
        return new GiftDiscountRules.Running(netTotal, netTax, gift, GiftDiscountRules.taxOut(netTotal, netTax, gift));
    }

    /** The running figures of a fee of {@code total} and {@code tax}, after the discount parts written before. */
    static GiftDiscountRules.Running running(BigDecimal total, BigDecimal tax, List<EntityInstance> before) {
        if (before.size() > FeeSettlement.MAX_PARTS) {
            throw new IllegalStateException("More parts of granted credit on one fee than " + FeeSettlement.MAX_PARTS);
        }
        BigDecimal gift = BigDecimal.ZERO;
        BigDecimal taxOut = BigDecimal.ZERO;
        for (EntityInstance part : before) {
            if (part.get("giftTax") != null) {
                gift = gift.add(FeeGate.money(part.get("amount")));
                taxOut = taxOut.add(FeeGate.money(part.get("giftTax")));
            }
        }
        return new GiftDiscountRules.Running(total, tax, gift, taxOut);
    }

    /**
     * Credit given back from a fee by a credit note of {@code noteTotal} and {@code noteTax}: for each part that goes
     * back to a lot that is a discount, the tax it puts back (positive), cut on the note's own cumulative figure after
     * the parts the note gave back before ({@code before}: its negative parts). In the order of {@code back}; a part
     * that is no discount has none (null).
     */
    static List<BigDecimal> taxBack(BigDecimal noteTotal, BigDecimal noteTax, List<EntityInstance> before,
        List<BigDecimal> back, List<Boolean> discount) {
        BigDecimal gift = BigDecimal.ZERO;
        BigDecimal taxOut = BigDecimal.ZERO;
        for (EntityInstance part : before) {
            if (part.get("giftTax") != null) {
                gift = gift.subtract(FeeGate.money(part.get("amount")));
                taxOut = taxOut.subtract(FeeGate.money(part.get("giftTax")));
            }
        }
        GiftDiscountRules.Running running = new GiftDiscountRules.Running(noteTotal, noteTax, gift, taxOut);
        List<BigDecimal> taxes = new ArrayList<>();
        for (int i = 0; i < back.size(); i++) {
            taxes.add(Boolean.TRUE.equals(discount.get(i)) ? running.next(back.get(i)) : null);
        }
        return taxes;
    }

    /**
     * The discount of {@code gift} (the fee and its tax; negative: given back) of which {@code giftTax} is tax: debit
     * 4125 the rest and 2150 the tax, credit the allowance 2195 for the sponsor (the reverse when given back). None
     * for 0.
     */
    static LedgerProcesses.PostInput posting(ProcessContext ctx, Object sponsorId, BigDecimal gift, BigDecimal giftTax,
        String reference, String sourceEntity, String sourceId) {
        if (gift.signum() == 0) {
            return null;
        }
        boolean applied = gift.signum() > 0;
        BigDecimal net = gift.subtract(giftTax).abs();
        List<LedgerProcesses.Line> lines = new ArrayList<>();
        if (net.signum() > 0) {
            lines.add(new LedgerProcesses.Line(QbLedger.FEE_GIFT_DISCOUNT, applied ? Direction.DEBIT : Direction.CREDIT,
                net));
        }
        if (giftTax.signum() != 0) {
            lines.add(new LedgerProcesses.Line(QbLedger.TAX_PAYABLE, applied ? Direction.DEBIT : Direction.CREDIT,
                giftTax.abs()));
        }
        lines.add(new LedgerProcesses.Line(QbLedger.FEE_CREDIT_ALLOWANCE, applied ? Direction.CREDIT : Direction.DEBIT,
            gift.abs(), null, Map.of(QbLedger.PARTY, String.valueOf(sponsorId))));
        return new LedgerProcesses.PostInput(ctx.opTime(), applied ? APPLIED : GIVEN_BACK, reference, lines,
            sourceEntity, sourceId);
    }

    /**
     * What a credit note on a prepaid fee does to the discount ({@link GiftDiscountRules#noteBack}): {@code giftBack}
     * of granted credit goes back to lots that are a discount (0: none) and {@code taxBack} of tax is put back
     * (negative: taken out; it may move without credit going back, the fee being smaller). Debit the allowance what
     * goes back, credit (or debit) the tax, the discount (4125) takes the rest. None when nothing moves.
     */
    static LedgerProcesses.PostInput noteAdjustment(ProcessContext ctx, Object sponsorId, BigDecimal giftBack,
        BigDecimal taxBack, String reference, String noteId) {
        if (giftBack.signum() == 0 && taxBack.signum() == 0) {
            return null;
        }
        Map<String, String> party = Map.of(QbLedger.PARTY, String.valueOf(sponsorId));
        List<LedgerProcesses.Line> lines = new ArrayList<>();
        if (giftBack.signum() > 0) {
            lines.add(new LedgerProcesses.Line(QbLedger.FEE_CREDIT_ALLOWANCE, Direction.DEBIT, giftBack, null, party));
        }
        if (taxBack.signum() != 0) {
            lines.add(new LedgerProcesses.Line(QbLedger.TAX_PAYABLE, taxBack.signum() > 0 ? Direction.CREDIT
                : Direction.DEBIT, taxBack.abs()));
        }
        BigDecimal discount = giftBack.subtract(taxBack);
        if (discount.signum() != 0) {
            // With no credit going back no other line names the sponsor: this one does then.
            lines.add(new LedgerProcesses.Line(QbLedger.FEE_GIFT_DISCOUNT, discount.signum() > 0 ? Direction.CREDIT
                : Direction.DEBIT, discount.abs(), null, giftBack.signum() > 0 ? null : party));
        }
        return new LedgerProcesses.PostInput(ctx.opTime(), GIVEN_BACK, reference, lines, QbCreditNotes.CREDIT_NOTE,
            noteId);
    }
}
