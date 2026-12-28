package com.jabiz.quizbuks.fee;

import com.jabiz.ledger.Direction;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.wallet.QbLedger;
import com.jabiz.quizbuks.wallet.QbWallets;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.ledger.LedgerProcesses;
import com.jabiz.runtime.process.steps.CallProcess;
import com.jabiz.runtime.process.steps.HoldLock;
import com.jabiz.runtime.process.steps.QueryEntities;
import com.jabiz.runtime.process.steps.RunTemplate;
import com.jabiz.runtime.process.steps.SaveChanges;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * The prepayment processes (F-M5, docs/quizbuks/plans/impl/F-M.md §8), all {@code subProcessOnly} under the sponsor's
 * wallet lock their caller holds ({@code qb.wallet:SPONSOR:<sponsor>}), except the daily job's item, which takes it.
 *
 * <ul>
 *   <li>{@value #FREEZE}: sets aside what a submission's fee needs. A prepaid sponsor's is taken from the account in its
 *       one order ({@link FeeAllocation}: the fee credit, then the cash), in full (the caller checked the account),
 *       posted debit 2190 / 2160, credit 2180 (the sponsor, the publication, the purpose), one {@code QbFeePayment} a
 *       lot taken aimed at the prepayment; a postpaid sponsor's holds no money and is not posted.</li>
 *   <li>{@value #USE} (by {@code QB_FEE_CHARGE}): pays a charge from the prepayment, as far as it goes: from the parts it
 *       was taken in, the fee credit first; posted debit 2180, credit 1130; one part a lot naming the prepayment.
 *       A postpaid one only stops counting by as much.</li>
 *   <li>{@value #CHARGE}: charges a publication's fee frozen at its submission ({@code AUDIENCE}: the fee before tax)
 *       from its open prepayment, to the operator frozen with it (F-M11).</li>
 *   <li>{@value #RELEASE}: gives what is left of a publication's open prepayments back where it came from, lot by lot:
 *       the fee credit to the grants it was taken from (a grant expired or voided meanwhile is voided again at once,
 *       2190 / 5140, its record the grant), the cash to its lots; posted debit 2180, credit 2190 / 2160, one part a lot
 *       negated. A postpaid one is closed.</li>
 *   <li>{@value #RELEASE_ITEM} ({@code internal()}, the item of the daily job {@value #RELEASE_JOB}): what an ended
 *       publication's prepayments still hold goes back (within a day of its end).</li>
 * </ul>
 */
public final class Prepayments {

    public static final String FREEZE = "QB_PREPAYMENT_FREEZE";
    public static final String USE = "QB_PREPAYMENT_USE";
    public static final String CHARGE = "QB_PREPAYMENT_CHARGE";
    public static final String TOP_UP = "QB_PREPAYMENT_TOP_UP";
    public static final String RELEASE = "QB_PREPAYMENT_RELEASE";
    public static final String RELEASE_ITEM = "QB_PREPAYMENT_RELEASE_ITEM";
    public static final String RELEASE_JOB = "qb.prepayment-release";
    public static final String RELEASE_DUE_TEMPLATE = "qb.system.prepayments-due";

    /** The posting descriptions (the monthly report tells them apart by their accounts and source). */
    static final String FROZEN = "Platform fee prepayment set aside";
    static final String USED = "Platform fee paid from its prepayment";
    static final String RELEASED = "Platform fee prepayment given back";
    static final String TOPPED_UP = "Platform fee prepayment raised";

    /** How many prepayments one publication has at most (one a purpose), and how many parts one has. */
    public static final int MAX_PER_PUBLICATION = 20;
    public static final int MAX_PARTS = 1000;

    /**
     * @param sponsorId     the sponsor
     * @param publicationId the publication it is set aside for
     * @param purpose       what for ({@link QbPrepayments#PURPOSES})
     * @param mode          {@code PREPAID} (money set aside) or {@code POSTPAID} (counts against the credit limit)
     * @param amount        what is set aside: the fee and its tax
     * @param chargeAmount  the fee before tax charged from it later
     * @param operatorId    F-M11: the operator its fees belong to (frozen at the submission)
     * @param detail        what it was worked out from, JSON
     */
    public record FreezeInput(@NotBlank @Size(max = 128) String sponsorId, @Size(max = 36) String publicationId,
        @NotBlank @Pattern(regexp = "DISTRIBUTION|EXPOSURE|AUDIENCE|AI") String purpose,
        @NotBlank @Pattern(regexp = "PREPAID|POSTPAID") String mode,
        @NotNull @DecimalMin("1") @DecimalMax(FeeProcesses.MAX_AMOUNT) @Digits(integer = 13, fraction = 0)
        BigDecimal amount,
        @NotNull @DecimalMin("0") @DecimalMax(FeeProcesses.MAX_AMOUNT) @Digits(integer = 13, fraction = 0)
        BigDecimal chargeAmount,
        @Size(max = 36) String operatorId, @Size(max = QbPrepayments.DETAIL_LENGTH) String detail) {}

    /**
     * F-M8: raises the open prepayment of a purpose by {@code amount} (an exposure top-up); the mode is the prepayment's.
     * F-M9: also a sponsor's AI credit (purpose {@code AI}, no publication: the sponsor's one open credit), a purchase.
     *
     * @param publicationId the publication (an exposure top-up); none for the AI credit
     * @param amount        what is added (the deposit with its tax, worked out by the caller from the cumulative rule; a
     *                      purchase of AI credit)
     */
    public record TopUpInput(@NotBlank @Size(max = 128) String sponsorId, @Size(max = 36) String publicationId,
        @NotBlank @Pattern(regexp = "EXPOSURE|AI") String purpose,
        @NotNull @DecimalMin("1") @DecimalMax(FeeProcesses.MAX_AMOUNT) @Digits(integer = 13, fraction = 0)
        BigDecimal amount) {}

    /** @param credit of it, from the fee credit; {@code cash} from the cash (both 0 for a postpaid one) */
    public record FreezeOutput(String prepaymentId, BigDecimal credit, BigDecimal cash) {}

    /**
     * @param amount what the charge owes (the fee and its tax)
     * @param byLot  F-M9 (plan H4): read what it holds lot by lot, summed in SQL ({@value #HELD_TEMPLATE}), not part by
     *               part: the AI credit is never closed, so its parts grow without end; null or false for the others
     *               (one publication's prepayment has a few parts)
     */
    public record UseInput(@NotBlank @Size(max = 36) String prepaymentId, @NotBlank @Size(max = 36) String chargeId,
        @NotNull @DecimalMin("0") @DecimalMax(FeeProcesses.MAX_AMOUNT) @Digits(integer = 13, fraction = 0)
        BigDecimal amount,
        @Size(max = 100) String reference, Boolean byLot,
        @DecimalMin("0") @DecimalMax(FeeProcesses.MAX_AMOUNT) @Digits(integer = 13, fraction = 0) BigDecimal tax) {

        /** A prepayment read part by part. */
        public UseInput(String prepaymentId, String chargeId, BigDecimal amount, String reference) {
            this(prepaymentId, chargeId, amount, reference, null, null);
        }

        /** Without the fee's tax: no tax is taken out with a discount (a fee without tax). */
        public UseInput(String prepaymentId, String chargeId, BigDecimal amount, String reference, Boolean byLot) {
            this(prepaymentId, chargeId, amount, reference, byLot, null);
        }

        boolean lots() {
            return Boolean.TRUE.equals(byLot);
        }
    }

    /** F-M9 (plan H4): what an AI credit holds, lot by lot (its expiry with each lot of fee credit). */
    public static final String HELD_TEMPLATE = "qb.system.ai-credit-held";

    /**
     * @param startedAt Q127: when the publication really started, if later than its submission quoted the fee from (a
     *                  reviewed video publication; since 2026-12-28 any publication whose review ended after its
     *                  planned start, PublicationPrepayments.wentOnAt): the fee is for the days from then, never more than was quoted;
     *                  what stays set aside goes back when the publication ended, with the rest. None: as quoted.
     */
    public record ChargeInput(@NotBlank @Size(max = 128) String sponsorId,
        @NotBlank @Size(max = 36) String publicationId,
        @NotBlank @Pattern(regexp = "AUDIENCE") String purpose,
        Instant startedAt) {

        public ChargeInput(String sponsorId, String publicationId, String purpose) {
            this(sponsorId, publicationId, purpose, null);
        }
    }

    /** @param chargeId the fee charged; none when nothing was set aside for it */
    public record ChargeOutput(String chargeId) {}

    /**
     * @param purpose F-M6 (§9.7): only the prepayment of this purpose; none: all of the publication's (back to its
     *                draft). The distribution fee's goes back only once the publication has its final settlement.
     */
    public record ReleaseInput(@NotBlank @Size(max = 128) String sponsorId,
        @NotBlank @Size(max = 36) String publicationId,
        @NotBlank @Pattern(regexp = "WITHDRAWN|REJECTED|REVIEW_EXPIRED|ENDED") String reason,
        @Pattern(regexp = "DISTRIBUTION|EXPOSURE|AUDIENCE|AI") String purpose) {

        public ReleaseInput(String sponsorId, String publicationId, String reason) {
            this(sponsorId, publicationId, reason, null);
        }
    }

    /**
     * @param released what went back (credit and cash)
     * @param credit   of it, to the fee credit still to be spent
     * @param voided   of it, to fee credit that expired meanwhile (voided again at once)
     * @param cash     of it, to the cash
     */
    public record ReleaseOutput(BigDecimal released, BigDecimal credit, BigDecimal voided, BigDecimal cash) {}

    /** One item of the daily job: a publication's prepayment of one purpose (F-M6, §9.7). */
    public record ReleaseRef(@NotBlank @Size(max = 36) String publicationId,
        @NotBlank @Size(max = 128) String sponsorId,
        @NotBlank @Pattern(regexp = "DISTRIBUTION|EXPOSURE|AUDIENCE|AI") String purpose) {}

    static final String INPUT = "input";
    static final String CREDITS = "credits";
    static final String LOTS = "lots";
    static final String CASH_WALLET = "cashWallet";
    static final String CREDIT_WALLET = "creditWallet";
    static final String PREPAYMENT_ID = "prepaymentId";
    static final String ALLOCATION = "allocation";
    static final String POST_INPUT = "postInput";
    static final String POSTING = "posting";
    static final String PREPAYMENT = "prepayment";
    static final String PREPAYMENTS = "prepayments";
    static final String PARTS = "parts";
    static final String USED_PARTS = "usedParts";
    static final String GRANTS = "grants";
    /** F-M9: the lots an AI credit holds ({@value #HELD_TEMPLATE}). */
    /** Where {@value #HELD_TEMPLATE}'s rows are put (the AI processes read them too). */
    public static final String HELD_LOTS = "heldLots";
    static final String TAKEN = "taken";
    static final String GIFT_TAX = "giftTax";
    static final String DISCOUNT_POST = "discountPost";
    static final String DISCOUNT_POSTED = "discountPosted";
    static final String SETTLED = "settled";
    static final String CHARGE_INPUT = "chargeInput";
    static final String CHARGED = "charged";
    static final String PLAN = "plan";
    static final String POSTS = "posts";
    static final String POSTED = "posted";
    static final String VOIDS = "voids";
    static final String VOIDED = "voided";
    static final String RELEASE_OUTPUT = "releaseOutput";
    static final String PUBLICATION = "publication";
    static final String RELEASE_CALL = "releaseCall";
    static final String FINAL_SETTLEMENT = "finalSettlement";
    static final String EXPOSURE_FINAL = "exposureFinalSettlement";
    static final String OPEN_PREPAYMENT = "openPrepayment";

    private Prepayments() {}

    // ---- freeze -----------------------------------------------------------------------------------------------------

    public static ProcessDefinition<FreezeInput, FreezeOutput, ProcessContext> freeze() {
        return ProcessDefinition.define(FREEZE, 1, FreezeInput.class, FreezeOutput.class, ProcessContext.class, pb -> pb
            .description("Sets aside a publication's fee from the sponsor's fee credit and cash as a prepayment (under "
                + "the wallet lock the caller holds).")
            .permissions(QbPermissions.FEE_SYSTEM)
            .subProcessOnly()
            .contextFactory(Prepayments::context)
            .outputMapper(ctx -> {
                FeeAllocation.Result result = ctx.contains(ALLOCATION)
                    ? ctx.get(ALLOCATION, FeeAllocation.Result.class) : null;
                return new FreezeOutput((String) ctx.get(PREPAYMENT_ID),
                    result == null ? BigDecimal.ZERO : result.credit(),
                    result == null ? BigDecimal.ZERO : result.cash());
            })
            .step("Read the account", QueryEntities.<ProcessContext>all(
                QueryEntities.query(QbFeeAccount.defaultDataset(QbFeeAccount.GRANT),
                    ctx -> FeeSettlement.credits(freezeInput(ctx).sponsorId(), ctx.opTime()), CREDITS),
                QueryEntities.query(CashLots.dataset(), ctx -> CashLots.open(freezeInput(ctx).sponsorId()), LOTS),
                QueryEntities.query(QbWallets.defaultDataset(QbWallets.WALLET),
                    ctx -> QbWallets.query(QbWallets.CASH, freezeInput(ctx).sponsorId()), CASH_WALLET),
                QueryEntities.query(QbWallets.defaultDataset(QbWallets.WALLET),
                    ctx -> QbWallets.query(QbWallets.FEE_CREDIT, freezeInput(ctx).sponsorId()), CREDIT_WALLET)))
            .compute("Set it aside", (metadata, ctx) -> setAside(ctx))
            // The posting names the prepayment as its source: it is written first.
            .step("Save the prepayment", SaveChanges.now())
            .step("Post it", CallProcess.<ProcessContext>when(ctx -> ctx.contains(POST_INPUT), LedgerProcesses.POST, 1,
                ctx -> ctx.get(POST_INPUT), POSTING))
            .compute("Record its parts", (metadata, ctx) -> recordFrozen(ctx, freezeInput(ctx).sponsorId())));
    }

    static void setAside(ProcessContext ctx) {
        FreezeInput input = freezeInput(ctx);
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("sponsorId", input.sponsorId());
        values.put("publicationId", input.publicationId());
        values.put("purpose", input.purpose());
        values.put("mode", input.mode());
        values.put("amount", input.amount());
        values.put("remaining", input.amount());
        values.put("chargeAmount", input.chargeAmount());
        values.put("operatorId", input.operatorId());
        values.put("detail", input.detail());
        values.put("status", QbPrepayments.OPEN);
        values.put("frozenAt", ctx.opTime());
        String id = String.valueOf(ctx.changes().insert(QbPrepayments.PREPAYMENT, values));
        ctx.put(PREPAYMENT_ID, id);
        post(ctx, input, id, FROZEN);
    }

    /** Takes {@code input.amount()} from the credit then the cash and posts it to 2180, for a prepaid one. */
    private static void post(ProcessContext ctx, FreezeInput input, String id, String description) {
        if (!QbPrepayments.PREPAID.equals(input.mode())) {
            return;
        }
        FeeAllocation.Result result = FeeAllocation.allocate(credits(FeeGate.list(ctx, CREDITS)),
            CashLots.cash(FeeGate.list(ctx, LOTS)), QbWallets.available(FeeGate.first(ctx, CASH_WALLET)),
            input.amount(), ctx.opTime());
        if (result.paid().compareTo(input.amount()) < 0) {
            // The caller checked the account under the same lock: a shortfall here is a defect, not the sponsor's.
            throw new IllegalStateException("The account covers " + result.paid() + " of the prepayment "
                + input.amount() + " the submission checked");
        }
        ctx.put(ALLOCATION, result);
        Map<String, String> party = Map.of(QbLedger.PARTY, input.sponsorId());
        List<LedgerProcesses.Line> lines = new ArrayList<>();
        if (result.credit().signum() > 0) {
            lines.add(new LedgerProcesses.Line(QbLedger.FEE_CREDIT, Direction.DEBIT, result.credit(), null, party));
        }
        if (result.cash().signum() > 0) {
            lines.add(new LedgerProcesses.Line(QbLedger.SPONSOR_CASH, Direction.DEBIT, result.cash(), null, party));
        }
        lines.add(new LedgerProcesses.Line(QbLedger.FEE_PREPAYMENTS, Direction.CREDIT, input.amount(), null,
            dimensions(input.sponsorId(), input.publicationId(), input.purpose())));
        ctx.put(POST_INPUT, new LedgerProcesses.PostInput(ctx.opTime(), description, reference(input.purpose()), lines,
            QbPrepayments.PREPAYMENT, id));
    }

    // ---- top up (F-M8) -----------------------------------------------------------------------------------------------

    /**
     * {@value #TOP_UP}: adds to the open prepayment of a purpose (under the wallet lock the caller holds), from the credit
     * then the cash as {@value #FREEZE} does, with the same posting; the new parts point at the same prepayment. A prepayment
     * no longer open (settled, given back) is a defect of the caller, which refuses it first with its own code.
     */
    public static ProcessDefinition<TopUpInput, FreezeOutput, ProcessContext> topUp() {
        return ProcessDefinition.define(TOP_UP, 1, TopUpInput.class, FreezeOutput.class, ProcessContext.class, pb -> pb
            .description("Raises a publication's open prepayment from the sponsor's fee credit and cash (under the wallet "
                + "lock the caller holds).")
            .permissions(QbPermissions.FEE_SYSTEM)
            .subProcessOnly()
            .contextFactory(Prepayments::context)
            .outputMapper(ctx -> {
                FeeAllocation.Result result = ctx.contains(ALLOCATION)
                    ? ctx.get(ALLOCATION, FeeAllocation.Result.class) : null;
                return new FreezeOutput((String) ctx.get(PREPAYMENT_ID),
                    result == null ? BigDecimal.ZERO : result.credit(),
                    result == null ? BigDecimal.ZERO : result.cash());
            })
            .step("Read the account and the prepayment", QueryEntities.<ProcessContext>all(
                QueryEntities.query(QbFeeAccount.defaultDataset(QbFeeAccount.GRANT),
                    ctx -> FeeSettlement.credits(topUpInput(ctx).sponsorId(), ctx.opTime()), CREDITS),
                QueryEntities.query(CashLots.dataset(), ctx -> CashLots.open(topUpInput(ctx).sponsorId()), LOTS),
                QueryEntities.query(QbWallets.defaultDataset(QbWallets.WALLET),
                    ctx -> QbWallets.query(QbWallets.CASH, topUpInput(ctx).sponsorId()), CASH_WALLET),
                QueryEntities.query(QbWallets.defaultDataset(QbWallets.WALLET),
                    ctx -> QbWallets.query(QbWallets.FEE_CREDIT, topUpInput(ctx).sponsorId()), CREDIT_WALLET),
                QueryEntities.query(QbFees.defaultDataset(QbPrepayments.PREPAYMENT), ctx -> EntityQuery.builder()
                    .where(new QueryPredicate.And(List.of(
                        // F-M9: the AI credit is the sponsor's one open prepayment of its purpose (no publication).
                        QbPrepayments.AI.equals(topUpInput(ctx).purpose())
                            ? new QueryPredicate.Eq("sponsorId", topUpInput(ctx).sponsorId())
                            : new QueryPredicate.Eq("publicationId", topUpInput(ctx).publicationId()),
                        new QueryPredicate.Eq("purpose", topUpInput(ctx).purpose()),
                        new QueryPredicate.Eq("status", QbPrepayments.OPEN)))).limit(1).build(), OPEN_PREPAYMENT)))
            .compute("Raise it", (metadata, ctx) -> raise(ctx))
            .step("Post it", CallProcess.<ProcessContext>when(ctx -> ctx.contains(POST_INPUT), LedgerProcesses.POST, 1,
                ctx -> ctx.get(POST_INPUT), POSTING))
            .compute("Record its parts", (metadata, ctx) -> recordFrozen(ctx, topUpInput(ctx).sponsorId())));
    }

    static void raise(ProcessContext ctx) {
        TopUpInput input = topUpInput(ctx);
        if (!QbPrepayments.AI.equals(input.purpose()) && input.publicationId() == null) {
            // #692 review L4: only the AI credit has no publication; a top-up of another purpose without one would
            // have read a prepayment of no publication.
            throw new IllegalStateException("A " + input.purpose() + " top-up names no publication");
        }
        EntityInstance prepayment = FeeGate.first(ctx, OPEN_PREPAYMENT);
        if (prepayment == null) {
            throw new IllegalStateException((input.publicationId() == null ? "Sponsor " + input.sponsorId()
                : "Publication " + input.publicationId()) + " has no open " + input.purpose() + " prepayment to raise");
        }
        String id = String.valueOf(prepayment.id());
        ctx.put(PREPAYMENT_ID, id);
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("amount", FeeGate.money(prepayment.get("amount")).add(input.amount()));
        values.put("remaining", FeeGate.money(prepayment.get("remaining")).add(input.amount()));
        ctx.changes().update(QbPrepayments.PREPAYMENT, prepayment.id(), prepayment.version(), values);
        // The posting is the freeze's, with the prepayment's own mode (not the sponsor's billing now).
        post(ctx, new FreezeInput(input.sponsorId(), input.publicationId(), input.purpose(),
            String.valueOf((Object) prepayment.get("mode")), input.amount(), BigDecimal.ZERO, null, null), id, TOPPED_UP);
    }

    static TopUpInput topUpInput(ProcessContext ctx) {
        return ctx.get(INPUT, TopUpInput.class);
    }

    static void recordFrozen(ProcessContext ctx, String sponsorId) {
        if (!ctx.contains(ALLOCATION)) {
            return;
        }
        FeeAllocation.Result result = ctx.get(ALLOCATION, FeeAllocation.Result.class);
        String transactionId = ctx.get(POSTING, LedgerProcesses.PostOutput.class).transactionId();
        String id = (String) ctx.get(PREPAYMENT_ID);
        Map<String, EntityInstance> grants = FeeSettlement.byId(FeeGate.list(ctx, CREDITS));
        Map<String, EntityInstance> lots = FeeSettlement.byId(FeeGate.list(ctx, LOTS));
        for (FeeAllocation.Part part : result.parts()) {
            boolean credit = QbFeeAccount.FEE_CREDIT.equals(part.subAccount());
            insertPart(ctx, sponsorId, QbPrepayments.PREPAYMENT, id, part.subAccount(),
                credit ? part.lotId() : null, credit ? null : part.lotId(), part.amount(), transactionId, null);
            EntityInstance lot = credit ? grants.get(part.lotId()) : lots.get(part.lotId());
            ctx.changes().update(credit ? QbFeeAccount.GRANT : QbFeeAccount.CASH_LOT, lot.id(), lot.version(),
                Map.of("remaining", FeeGate.money(lot.get("remaining")).subtract(part.amount())));
        }
        if (result.credit().signum() > 0) {
            QbWallets.change(ctx, FeeGate.first(ctx, CREDIT_WALLET), QbWallets.FEE_CREDIT, sponsorId,
                result.credit().negate(), 0, BigDecimal.ZERO);
        }
        if (result.cash().signum() > 0) {
            QbWallets.change(ctx, FeeGate.first(ctx, CASH_WALLET), QbWallets.CASH, sponsorId,
                result.cash().negate(), 0, BigDecimal.ZERO);
        }
    }

    // ---- use --------------------------------------------------------------------------------------------------------

    public static ProcessDefinition<UseInput, FeeSettlement.SettleOutput, ProcessContext> use() {
        return ProcessDefinition.define(USE, 1, UseInput.class, FeeSettlement.SettleOutput.class, ProcessContext.class,
            pb -> pb
                .description("Pays a platform fee from the prepayment set aside for it (under the wallet lock the "
                    + "caller holds).")
                .permissions(QbPermissions.FEE_SYSTEM)
                .subProcessOnly()
                .contextFactory(Prepayments::context)
                .outputMapper(ctx -> ctx.get(SETTLED, FeeSettlement.SettleOutput.class))
                .step("Read the prepayment and its parts", QueryEntities.<ProcessContext>all(
                    QueryEntities.query(QbFeeAccount.defaultDataset(QbPrepayments.PREPAYMENT), ctx -> EntityQuery
                        .builder().where(new QueryPredicate.In("prepaymentId", List.of(useInput(ctx).prepaymentId())))
                        .limit(1).build(), PREPAYMENT),
                    // By part unless read by lot (an IN of nothing is not sent).
                    QueryEntities.query(QbFeeAccount.defaultDataset(QbFeeAccount.PAYMENT), ctx -> EntityQuery.builder()
                        .where(new QueryPredicate.In("targetId", partsOf(ctx)))
                        .limit(MAX_PARTS + 1).build(), PARTS),
                    QueryEntities.query(QbFeeAccount.defaultDataset(QbFeeAccount.PAYMENT), ctx -> EntityQuery.builder()
                        .where(new QueryPredicate.In("prepaymentId", partsOf(ctx)))
                        .limit(MAX_PARTS + 1).build(), USED_PARTS)))
                // F-M9 (plan H4): an AI credit's, by lot with each lot's expiry.
                .step("Read what it holds by lot", RunTemplate.<ProcessContext>when(ctx -> useInput(ctx).lots(),
                    HELD_TEMPLATE, ctx -> Map.of("prepaymentId", useInput(ctx).prepaymentId()), HELD_LOTS))
                // L2 of the F-M5 review: the fee credit it holds is spent in the account's order (the earliest to
                // expire first), which needs the lots' expiry.
                .step("Read the fee credit it was taken from", QueryEntities.<ProcessContext>of(
                    QbFeeAccount.defaultDataset(QbFeeAccount.GRANT),
                    ctx -> FeeSettlement.byIds("grantId", lotIds(ctx, "grantId")), GRANTS))
                .compute("Take the fee from it", (metadata, ctx) -> take(ctx))
                .step("Post the payment", CallProcess.<ProcessContext>when(ctx -> ctx.contains(POST_INPUT),
                    LedgerProcesses.POST, 1, ctx -> ctx.get(POST_INPUT), POSTING))
                // F-M16: the part of it that came from a lot that is a discount is no revenue and bears no tax.
                .step("Post the discount", CallProcess.<ProcessContext>when(ctx -> ctx.contains(DISCOUNT_POST),
                    LedgerProcesses.POST, 1, ctx -> ctx.get(DISCOUNT_POST), DISCOUNT_POSTED))
                .compute("Record the payment", (metadata, ctx) -> recordUse(ctx)));
    }

    /** A part of a prepayment still there: the lot it came from and what is left of it. */
    record Held(String subAccount, String lotId, BigDecimal amount) {}

    static void take(ProcessContext ctx) {
        UseInput input = useInput(ctx);
        EntityInstance prepayment = FeeGate.first(ctx, PREPAYMENT);
        if (prepayment == null || !QbPrepayments.OPEN.equals(prepayment.get("status"))) {
            throw new IllegalStateException("Prepayment " + input.prepaymentId() + " is not open");
        }
        BigDecimal remaining = FeeGate.money(prepayment.get("remaining"));
        // At most what it holds: FeeProcesses.creditMayPay foresees this to read the credit before the fee is written.
        BigDecimal paid = input.amount().min(remaining);
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("remaining", remaining.subtract(paid));
        values.put("chargedAt", ctx.opTime());
        ctx.changes().update(QbPrepayments.PREPAYMENT, prepayment.id(), prepayment.version(), values);
        if (!QbPrepayments.PREPAID.equals(prepayment.get("mode")) || paid.signum() == 0) {
            // A postpaid one holds no money: the fee is owed as their other fees, and it stops counting by as much.
            ctx.put(SETTLED, new FeeSettlement.SettleOutput(BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, null,
                null, null));
            return;
        }
        List<Held> taken = new ArrayList<>();
        BigDecimal left = paid;
        for (Held held : useInput(ctx).lots() ? heldLots(ctx) : held(FeeGate.list(ctx, PARTS),
            FeeGate.list(ctx, USED_PARTS), expiries(ctx))) {
            if (left.signum() == 0) {
                break;
            }
            BigDecimal part = held.amount().min(left);
            if (part.signum() > 0) {
                taken.add(new Held(held.subAccount(), held.lotId(), part));
                left = left.subtract(part);
            }
        }
        if (left.signum() > 0) {
            // L3 of the F-M5 review: its parts hold less than it says it holds: a defect, never a payment short.
            throw new IllegalStateException("Prepayment " + input.prepaymentId() + " holds " + remaining
                + " but its parts " + paid.subtract(left));
        }
        ctx.put(TAKEN, List.copyOf(taken));
        discountOfUse(ctx, taken, String.valueOf((Object) prepayment.get("sponsorId")));
        BigDecimal credit = sum(taken, QbFeeAccount.FEE_CREDIT);
        BigDecimal cash = sum(taken, QbFeeAccount.CASH);
        String sponsorId = String.valueOf((Object) prepayment.get("sponsorId"));
        ctx.put(POST_INPUT, new LedgerProcesses.PostInput(ctx.opTime(), USED, input.reference(), List.of(
                new LedgerProcesses.Line(QbLedger.FEE_PREPAYMENTS, Direction.DEBIT, paid, null,
                    dimensions(sponsorId, prepayment.get("publicationId"), prepayment.get("purpose"))),
                new LedgerProcesses.Line(QbLedger.FEES_RECEIVABLE, Direction.CREDIT, paid, null,
                    Map.of(QbLedger.PARTY, sponsorId))),
            QbFees.CHARGE, input.chargeId()));
        ctx.put(SETTLED, new FeeSettlement.SettleOutput(paid, credit, cash, null, null, null));
    }

    /**
     * F-M16: of what the fee took from the prepayment, the parts that came from lots that are a discount: the tax in
     * each ({@link GiftDiscountRules}, on the fee's total and tax, after what such lots paid of this fee before) and
     * the posting that takes them out of the revenue and the tax.
     */
    @SuppressWarnings("unchecked")
    static void discountOfUse(ProcessContext ctx, List<Held> taken, String sponsorId) {
        UseInput input = useInput(ctx);
        java.util.Set<String> discounts = new java.util.HashSet<>();
        FeeGate.list(ctx, GRANTS).stream().filter(GiftDiscounts::discount)
            .forEach(grant -> discounts.add(String.valueOf(grant.id())));
        if (input.lots() && ctx.contains(HELD_LOTS)) {
            for (Map<String, Object> row : (List<Map<String, Object>>) ctx.get(HELD_LOTS)) {
                if (GiftDiscountRules.discount(row.get("treatment"))) {
                    discounts.add(String.valueOf(row.get("lotId")));
                }
            }
        }
        List<EntityInstance> before = input.lots() ? List.of() : FeeGate.list(ctx, USED_PARTS).stream()
            .filter(part -> input.chargeId().equals(String.valueOf((Object) part.get("targetId")))).toList();
        GiftDiscountRules.Running running = GiftDiscounts.running(input.amount(),
            input.tax() == null ? BigDecimal.ZERO : input.tax(), before);
        Map<String, BigDecimal> taxByLot = new LinkedHashMap<>();
        BigDecimal gift = BigDecimal.ZERO;
        BigDecimal giftTax = BigDecimal.ZERO;
        for (Held part : taken) {
            if (QbFeeAccount.FEE_CREDIT.equals(part.subAccount()) && discounts.contains(part.lotId())) {
                BigDecimal tax = running.next(part.amount());
                taxByLot.put(part.lotId(), tax);
                gift = gift.add(part.amount());
                giftTax = giftTax.add(tax);
            }
        }
        ctx.put(GIFT_TAX, taxByLot);
        LedgerProcesses.PostInput post = GiftDiscounts.posting(ctx, sponsorId, gift, giftTax, input.reference(),
            QbFees.CHARGE, input.chargeId());
        if (post != null) {
            ctx.put(DISCOUNT_POST, post);
        }
    }

    @SuppressWarnings("unchecked")
    static void recordUse(ProcessContext ctx) {
        if (!ctx.contains(POSTING)) {
            return;
        }
        UseInput input = useInput(ctx);
        EntityInstance prepayment = FeeGate.first(ctx, PREPAYMENT);
        String transactionId = ctx.get(POSTING, LedgerProcesses.PostOutput.class).transactionId();
        for (Held part : (List<Held>) ctx.get(TAKEN)) {
            boolean credit = QbFeeAccount.FEE_CREDIT.equals(part.subAccount());
            FeeSettlement.insertPayment(ctx, prepayment.get("sponsorId"), QbFees.CHARGE, input.chargeId(),
                part.subAccount(), credit ? part.lotId() : null, credit ? null : part.lotId(), part.amount(),
                transactionId, input.prepaymentId(),
                credit ? ((Map<String, BigDecimal>) ctx.get(GIFT_TAX)).get(part.lotId()) : null);
        }
        FeeSettlement.SettleOutput settled = ctx.get(SETTLED, FeeSettlement.SettleOutput.class);
        ctx.put(SETTLED, new FeeSettlement.SettleOutput(settled.paid(), settled.credit(), settled.cash(),
            transactionId, null, null));
    }

    /**
     * What a prepayment still holds, lot by lot, in the order it is spent: the fee credit first, the earliest to
     * expire first (L2 of the F-M5 review: the account's order, {@link FeeAllocation}), then the cash, in the order the
     * lots were taken (their ids are time-ordered). Its own parts (positive: set aside; negative: given back) less what
     * fees took of each lot ({@code used}, its positive parts).
     */
    static List<Held> held(List<EntityInstance> parts, List<EntityInstance> used, Map<String, Instant> expiries) {
        Map<String, Held> byLot = new LinkedHashMap<>();
        for (EntityInstance part : parts) {
            add(byLot, part, FeeGate.money(part.get("amount")));
        }
        for (EntityInstance part : used) {
            // Only what fees took: a voided invoice gives what its prepayment paid back to the account, not to the
            // prepayment (its negative parts name the prepayment too, H1 of the F-M5 review).
            BigDecimal amount = FeeGate.money(part.get("amount"));
            if (amount.signum() > 0) {
                add(byLot, part, amount.negate());
            }
        }
        return order(byLot.values().stream().filter(h -> h.amount().signum() > 0).toList(), expiries);
    }

    /** The account's order: the fee credit first, the earliest to expire first, then the cash by lot. */
    private static List<Held> order(List<Held> lots, Map<String, Instant> expiries) {
        return lots.stream()
            .sorted(Comparator.comparing((Held h) -> QbFeeAccount.FEE_CREDIT.equals(h.subAccount()) ? 0 : 1)
                .thenComparing(h -> expiries.getOrDefault(h.lotId(), Instant.MAX))
                .thenComparing(Held::lotId))
            .toList();
    }

    /** The prepayment whose parts are read one by one: none when it is read by lot. */
    private static List<Object> partsOf(ProcessContext ctx) {
        return useInput(ctx).lots() ? List.of() : List.of(useInput(ctx).prepaymentId());
    }

    /**
     * F-M9 (plan H4): what an AI credit holds by lot ({@value #HELD_TEMPLATE}), in the order {@link #held} spends it.
     * The rows are the lots with something left; more than {@link #MAX_PARTS} of them is refused, as for parts.
     */
    @SuppressWarnings("unchecked")
    static List<Held> heldLots(ProcessContext ctx) {
        List<Map<String, Object>> rows = ctx.contains(HELD_LOTS) ? (List<Map<String, Object>>) ctx.get(HELD_LOTS)
            : List.of();
        if (rows.size() > MAX_PARTS) {
            throw new IllegalStateException("An AI credit holding more lots than " + MAX_PARTS);
        }
        Map<String, Instant> expiries = new LinkedHashMap<>();
        List<Held> lots = new ArrayList<>();
        for (Map<String, Object> row : rows) {
            String lotId = String.valueOf(row.get("lotId"));
            lots.add(new Held(String.valueOf(row.get("subAccount")), lotId, FeeGate.money(row.get("amount"))));
            if (row.get("expiresAt") != null) {
                expiries.put(lotId, toInstant(row.get("expiresAt")));
            }
        }
        return order(lots, expiries);
    }

    /**
     * The AI credit's lots as {@link #heldLots} reads and orders them, with each grant's expiry and whether it was
     * voided before it expired (#699 re-review M1: {@link AiFeeRules.Lot#expiredBy}).
     */
    @SuppressWarnings("unchecked")
    public static List<AiFeeRules.Lot> aiLots(ProcessContext ctx) {
        Map<String, Map<String, Object>> rows = new LinkedHashMap<>();
        if (ctx.contains(HELD_LOTS)) {
            for (Map<String, Object> row : (List<Map<String, Object>>) ctx.get(HELD_LOTS)) {
                rows.put(row.get("subAccount") + "|" + row.get("lotId"), row);
            }
        }
        List<AiFeeRules.Lot> lots = new ArrayList<>();
        for (Held held : heldLots(ctx)) {
            Map<String, Object> row = rows.get(held.subAccount() + "|" + held.lotId());
            boolean credit = QbFeeAccount.FEE_CREDIT.equals(held.subAccount());
            lots.add(new AiFeeRules.Lot(credit, held.lotId(), held.amount(),
                credit && row.get("expiresAt") != null ? toInstant(row.get("expiresAt")) : null,
                credit && row.get("voidedAt") != null));
        }
        return List.copyOf(lots);
    }

    static Instant toInstant(Object value) {
        return value instanceof Instant instant ? instant : value instanceof java.time.OffsetDateTime odt
            ? odt.toInstant() : Instant.parse(String.valueOf(value));
    }

    /** When each lot of fee credit read ({@value #GRANTS}) expires. */
    static Map<String, Instant> expiries(ProcessContext ctx) {
        Map<String, Instant> expiries = new LinkedHashMap<>();
        for (EntityInstance grant : FeeGate.list(ctx, GRANTS)) {
            expiries.put(String.valueOf(grant.id()), (Instant) grant.get("expiresAt"));
        }
        return expiries;
    }

    private static void add(Map<String, Held> byLot, EntityInstance part, BigDecimal amount) {
        boolean credit = QbFeeAccount.FEE_CREDIT.equals(part.get("subAccount"));
        String lotId = String.valueOf((Object) part.get(credit ? "grantId" : "cashLotId"));
        String subAccount = credit ? QbFeeAccount.FEE_CREDIT : QbFeeAccount.CASH;
        byLot.merge(subAccount + ":" + lotId, new Held(subAccount, lotId, amount),
            (a, b) -> new Held(a.subAccount(), a.lotId(), a.amount().add(b.amount())));
    }

    private static BigDecimal sum(List<Held> parts, String subAccount) {
        return parts.stream().filter(p -> subAccount.equals(p.subAccount())).map(Held::amount)
            .reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    // ---- charge a publication's fee from its prepayment ---------------------------------------------------------------

    public static ProcessDefinition<ChargeInput, ChargeOutput, ProcessContext> charge(ZoneId zone) {
        return ProcessDefinition.define(CHARGE, 1, ChargeInput.class, ChargeOutput.class, ProcessContext.class,
            pb -> pb
                .description("Charges a publication's fee frozen at its submission from the prepayment set aside for "
                    + "it (under the wallet lock the caller holds).")
                .permissions(QbPermissions.FEE_SYSTEM)
                .subProcessOnly()
                .contextFactory(Prepayments::context)
                .outputMapper(ctx -> new ChargeOutput(ctx.contains(CHARGED)
                    ? ctx.get(CHARGED, FeeProcesses.ChargeOutput.class).chargeId() : null))
                .step("Read the prepayment", QueryEntities.<ProcessContext>of(
                    QbFeeAccount.defaultDataset(QbPrepayments.PREPAYMENT), ctx -> EntityQuery.builder()
                        .where(new QueryPredicate.And(List.of(
                            new QueryPredicate.In("publicationId", List.of(chargeInput(ctx).publicationId())),
                            new QueryPredicate.Eq("purpose", chargeInput(ctx).purpose()),
                            new QueryPredicate.Eq("status", QbPrepayments.OPEN))))
                        .limit(1).build(), PREPAYMENT))
                .compute("Work out the charge", (metadata, ctx) -> chargeOf(ctx, zone))
                .step("Charge it", CallProcess.<ProcessContext>when(ctx -> ctx.contains(CHARGE_INPUT),
                    FeeProcesses.CHARGE, 1, ctx -> ctx.get(CHARGE_INPUT), CHARGED)));
    }

    static void chargeOf(ProcessContext ctx, ZoneId zone) {
        ChargeInput input = chargeInput(ctx);
        EntityInstance prepayment = FeeGate.first(ctx, PREPAYMENT);
        if (prepayment == null || prepayment.get("chargedAt") != null) {
            return;
        }
        BigDecimal amount = FeeGate.money(prepayment.get("chargeAmount"));
        if (input.startedAt() != null) {
            BigDecimal from = AudienceRefunds.whole(AudienceRefunds.startedAt(AudienceRefunds.quote(
                (String) prepayment.get("detail"), null, null), input.startedAt()));
            amount = from == null ? amount : amount.min(from);
        }
        if (amount.signum() <= 0) {
            return;
        }
        ctx.put(CHARGE_INPUT, new FeeProcesses.ChargeInput(input.sponsorId(), input.purpose(),
            FeeRules.period(ctx.opTime(), zone), amount, null, "publication:" + input.publicationId(), null,
            (String) prepayment.get("operatorId"), String.valueOf(prepayment.id())));
    }

    // ---- release ------------------------------------------------------------------------------------------------------

    public static ProcessDefinition<ReleaseInput, ReleaseOutput, ProcessContext> release() {
        return ProcessDefinition.define(RELEASE, 1, ReleaseInput.class, ReleaseOutput.class, ProcessContext.class,
            pb -> pb
                .description("Gives what a publication's prepayments still hold back to the fee credit and cash it "
                    + "came from (under the wallet lock the caller holds).")
                .permissions(QbPermissions.FEE_SYSTEM)
                .subProcessOnly()
                .contextFactory(Prepayments::context)
                .outputMapper(ctx -> ctx.get(RELEASE_OUTPUT, ReleaseOutput.class))
                .step("Read the prepayments and the wallets", QueryEntities.<ProcessContext>all(
                    QueryEntities.query(QbFeeAccount.defaultDataset(QbPrepayments.PREPAYMENT), ctx -> EntityQuery
                        .builder().where(new QueryPredicate.And(releaseConditions(releaseInput(ctx))))
                        .limit(MAX_PER_PUBLICATION).build(), PREPAYMENTS),
                    // F-M6 (§9.7): the distribution fee's deposit goes back only after the final settlement, read
                    // again here under the lock (the settlement in this transaction wrote it first).
                    QueryEntities.query(QbDistributions.defaultDataset(QbDistributions.SETTLEMENT), ctx -> EntityQuery
                        .builder().where(new QueryPredicate.And(List.of(
                            new QueryPredicate.In("publicationId", QbPrepayments.DISTRIBUTION.equals(
                                releaseInput(ctx).purpose()) ? List.of(releaseInput(ctx).publicationId()) : List.of()),
                            new QueryPredicate.Eq("final", true)))).limit(1).build(), FINAL_SETTLEMENT),
                    // F-M8: and the exposure fee's, the same way.
                    QueryEntities.query(QbExposureFees.defaultDataset(QbExposureFees.SETTLEMENT), ctx -> EntityQuery
                        .builder().where(new QueryPredicate.And(List.of(
                            new QueryPredicate.In("publicationId", QbPrepayments.EXPOSURE.equals(
                                releaseInput(ctx).purpose()) ? List.of(releaseInput(ctx).publicationId()) : List.of()),
                            new QueryPredicate.Eq("final", true)))).limit(1).build(), EXPOSURE_FINAL),
                    QueryEntities.query(QbWallets.defaultDataset(QbWallets.WALLET),
                        ctx -> QbWallets.query(QbWallets.CASH, releaseInput(ctx).sponsorId()), CASH_WALLET),
                    QueryEntities.query(QbWallets.defaultDataset(QbWallets.WALLET),
                        ctx -> QbWallets.query(QbWallets.FEE_CREDIT, releaseInput(ctx).sponsorId()), CREDIT_WALLET)))
                .step("Read their parts", QueryEntities.<ProcessContext>all(
                    QueryEntities.query(QbFeeAccount.defaultDataset(QbFeeAccount.PAYMENT), ctx -> EntityQuery.builder()
                        .where(new QueryPredicate.In("targetId", prepaymentIds(ctx)))
                        .limit(MAX_PARTS + 1).build(), PARTS),
                    QueryEntities.query(QbFeeAccount.defaultDataset(QbFeeAccount.PAYMENT), ctx -> EntityQuery.builder()
                        .where(new QueryPredicate.In("prepaymentId", prepaymentIds(ctx)))
                        .limit(MAX_PARTS + 1).build(), USED_PARTS)))
                .step("Read the lots they were taken from", QueryEntities.<ProcessContext>all(
                    QueryEntities.query(QbFeeAccount.defaultDataset(QbFeeAccount.GRANT),
                        ctx -> FeeSettlement.byIds("grantId", lotIds(ctx, "grantId")), GRANTS),
                    QueryEntities.query(CashLots.dataset(),
                        ctx -> FeeSettlement.byIds("lotId", lotIds(ctx, "cashLotId")), LOTS)))
                .compute("Work out what goes back", (metadata, ctx) -> planRelease(ctx))
                .step("Post what goes back", CallProcess.<ProcessContext>forEach(LedgerProcesses.POST, 1,
                    ctx -> ctx.contains(POSTS) ? (List<?>) ctx.get(POSTS) : List.of(), POSTED))
                .compute("Give it back", (metadata, ctx) -> giveBack(ctx))
                .step("Void what went back to expired fee credit", CallProcess.<ProcessContext>forEach(
                    LedgerProcesses.POST, 1, ctx -> ctx.contains(VOIDS) ? (List<?>) ctx.get(VOIDS) : List.of(),
                    VOIDED)));
    }

    /** The open prepayments a release reads: the publication's, of one purpose when given. */
    static List<QueryPredicate> releaseConditions(ReleaseInput input) {
        List<QueryPredicate> conditions = new ArrayList<>(List.of(
            new QueryPredicate.In("publicationId", List.of(input.publicationId())),
            new QueryPredicate.Eq("status", QbPrepayments.OPEN)));
        if (input.purpose() != null) {
            conditions.add(new QueryPredicate.Eq("purpose", input.purpose()));
        }
        return conditions;
    }

    static List<Object> prepaymentIds(ProcessContext ctx) {
        return FeeGate.list(ctx, PREPAYMENTS).stream()
            .filter(row -> QbPrepayments.PREPAID.equals(row.get("mode")))
            .map(row -> (Object) String.valueOf(row.id())).toList();
    }

    static List<Object> lotIds(ProcessContext ctx, String field) {
        List<Object> ids = new ArrayList<>();
        for (EntityInstance part : FeeGate.list(ctx, PARTS)) {
            Object id = part.get(field);
            if (id != null && !ids.contains(String.valueOf(id))) {
                ids.add(String.valueOf(id));
            }
        }
        return ids;
    }

    /** One prepayment's release: what goes back of each lot (in the order of {@link #held}). */
    record Release(EntityInstance prepayment, List<Held> back) {}

    static void planRelease(ProcessContext ctx) {
        if (FeeGate.list(ctx, PARTS).size() > MAX_PARTS || FeeGate.list(ctx, USED_PARTS).size() > MAX_PARTS) {
            throw new IllegalStateException("More prepayment parts than " + MAX_PARTS);
        }
        List<Release> plan = new ArrayList<>();
        List<LedgerProcesses.PostInput> posts = new ArrayList<>();
        if ((QbPrepayments.DISTRIBUTION.equals(releaseInput(ctx).purpose())
            && FeeGate.first(ctx, FINAL_SETTLEMENT) == null)
            || (QbPrepayments.EXPOSURE.equals(releaseInput(ctx).purpose())
            && FeeGate.first(ctx, EXPOSURE_FINAL) == null)) {
            // Not settled to its end yet: a settlement may still need it (§9.7).
            ctx.put(PLAN, List.of());
            ctx.put(POSTS, List.of());
            return;
        }
        for (EntityInstance prepayment : FeeGate.list(ctx, PREPAYMENTS)) {
            List<Held> back = new ArrayList<>();
            if (QbPrepayments.PREPAID.equals(prepayment.get("mode"))) {
                String id = String.valueOf(prepayment.id());
                List<Held> held = held(
                    FeeGate.list(ctx, PARTS).stream()
                        .filter(p -> id.equals(String.valueOf((Object) p.get("targetId")))).toList(),
                    FeeGate.list(ctx, USED_PARTS).stream()
                        .filter(p -> id.equals(String.valueOf((Object) p.get("prepaymentId")))).toList(),
                    expiries(ctx));
                BigDecimal left = FeeGate.money(prepayment.get("remaining"));
                for (Held h : held) {
                    BigDecimal part = h.amount().min(left);
                    if (part.signum() > 0) {
                        back.add(new Held(h.subAccount(), h.lotId(), part));
                        left = left.subtract(part);
                    }
                }
                if (left.signum() > 0) {
                    // L3 of the F-M5 review: its parts hold less than it says it holds: a defect.
                    throw new IllegalStateException("Prepayment " + id + " holds "
                        + FeeGate.money(prepayment.get("remaining")) + " but its parts " + FeeGate.money(
                        prepayment.get("remaining")).subtract(left));
                }
                BigDecimal total = back.stream().map(Held::amount).reduce(BigDecimal.ZERO, BigDecimal::add);
                if (total.signum() > 0) {
                    String sponsorId = String.valueOf((Object) prepayment.get("sponsorId"));
                    Map<String, String> party = Map.of(QbLedger.PARTY, sponsorId);
                    List<LedgerProcesses.Line> lines = new ArrayList<>();
                    lines.add(new LedgerProcesses.Line(QbLedger.FEE_PREPAYMENTS, Direction.DEBIT, total, null,
                        dimensions(sponsorId, prepayment.get("publicationId"), prepayment.get("purpose"))));
                    BigDecimal credit = sum(back, QbFeeAccount.FEE_CREDIT);
                    BigDecimal cash = sum(back, QbFeeAccount.CASH);
                    if (credit.signum() > 0) {
                        lines.add(new LedgerProcesses.Line(QbLedger.FEE_CREDIT, Direction.CREDIT, credit, null, party));
                    }
                    if (cash.signum() > 0) {
                        lines.add(new LedgerProcesses.Line(QbLedger.SPONSOR_CASH, Direction.CREDIT, cash, null, party));
                    }
                    posts.add(new LedgerProcesses.PostInput(ctx.opTime(), RELEASED,
                        reference(String.valueOf((Object) prepayment.get("purpose"))), lines,
                        QbPrepayments.PREPAYMENT, id));
                }
            }
            plan.add(new Release(prepayment, List.copyOf(back)));
        }
        ctx.put(PLAN, List.copyOf(plan));
        ctx.put(POSTS, List.copyOf(posts));
    }

    @SuppressWarnings("unchecked")
    static void giveBack(ProcessContext ctx) {
        ReleaseInput input = releaseInput(ctx);
        List<Release> plan = (List<Release>) ctx.get(PLAN);
        List<LedgerProcesses.PostOutput> posted = ctx.contains(POSTED)
            ? (List<LedgerProcesses.PostOutput>) ctx.get(POSTED) : List.of();
        List<Returned> returned = new ArrayList<>();
        int post = 0;
        for (Release release : plan) {
            EntityInstance prepayment = release.prepayment();
            String transactionId = release.back().isEmpty() ? null : posted.get(post++).transactionId();
            returned.add(new Returned(String.valueOf(prepayment.id()), release.back(), transactionId));
            Map<String, Object> values = new LinkedHashMap<>();
            // What it still held goes back: kept, since "remaining" says nothing once it is 0.
            values.put("releasedAmount", FeeGate.money(prepayment.get("remaining")));
            values.put("remaining", BigDecimal.ZERO);
            values.put("status", QbPrepayments.RELEASED);
            values.put("releasedAt", ctx.opTime());
            values.put("releaseReason", input.reason());
            ctx.changes().update(QbPrepayments.PREPAYMENT, prepayment.id(), prepayment.version(), values);
        }
        ctx.put(RELEASE_OUTPUT, toLots(ctx, input.sponsorId(), returned));
    }

    /** What a prepayment gave back of each lot ({@link #held} order) and the posting that moved it. */
    record Returned(String prepaymentId, List<Held> back, String transactionId) {}

    /**
     * Gives what prepayments gave back to the lots they were taken from, under the sponsor's wallet lock: a negative
     * part each (its object the prepayment), the cash lots and the grants still to be spent raised, and the wallets'
     * caches; fee credit whose grant expired or was voided meanwhile is voided again at once (with what an expired grant
     * the daily job has not voided yet still holds), the voids to post put in {@value #VOIDS}. Reads the grants
     * ({@value #GRANTS}), the cash lots ({@value #LOTS}) and the wallets ({@value #CREDIT_WALLET},
     * {@value #CASH_WALLET}) read before. F-M9: shared by a release and by an AI credit's return and expiry.
     */
    static ReleaseOutput toLots(ProcessContext ctx, String sponsorId, List<Returned> returned) {
        return toLots(ctx, sponsorId, QbPrepayments.PREPAYMENT, returned, BigDecimal.ZERO);
    }

    /**
     * As {@link #toLots(ProcessContext, String, List)}, the negative parts aimed at records of {@code targetEntity}
     * (F-M15c: a credit note's credit given back at the wind-up; {@link Returned#prepaymentId} is then the note's id),
     * and {@code extraCash} more in the cash wallet (a lot of its own the caller added).
     */
    static ReleaseOutput toLots(ProcessContext ctx, String sponsorId, String targetEntity, List<Returned> returned,
        BigDecimal extraCash) {
        return toLots(ctx, sponsorId, targetEntity, returned, extraCash, Map.of());
    }

    /**
     * As the other; {@code giftTaxBack} (F-M16): for the lots that are a discount, the tax (positive) the part given
     * back to each puts back, recorded negated on its part. Only a credit note gives back from a fee: what a
     * prepayment gives back was never a discount (nothing was charged), so it passes none.
     */
    static ReleaseOutput toLots(ProcessContext ctx, String sponsorId, String targetEntity, List<Returned> returned,
        BigDecimal extraCash, Map<String, BigDecimal> giftTaxBack) {
        Map<String, EntityInstance> grants = FeeSettlement.byId(FeeGate.list(ctx, GRANTS));
        Map<String, EntityInstance> lots = FeeSettlement.byId(FeeGate.list(ctx, LOTS));
        Map<String, BigDecimal> grantBack = new LinkedHashMap<>();
        Map<String, BigDecimal> lotBack = new LinkedHashMap<>();
        for (Returned one : returned) {
            for (Held part : one.back()) {
                boolean credit = QbFeeAccount.FEE_CREDIT.equals(part.subAccount());
                BigDecimal taxBack = credit ? giftTaxBack.get(part.lotId()) : null;
                FeeSettlement.insertPayment(ctx, sponsorId, targetEntity, one.prepaymentId(),
                    part.subAccount(), credit ? part.lotId() : null, credit ? null : part.lotId(),
                    part.amount().negate(), one.transactionId(), null, taxBack == null ? null : taxBack.negate());
                (credit ? grantBack : lotBack).merge(part.lotId(), part.amount(), BigDecimal::add);
            }
        }
        // The fee credit: back to the grants still to be spent; to those expired or voided meanwhile, voided again.
        BigDecimal credit = BigDecimal.ZERO;
        BigDecimal voided = BigDecimal.ZERO;
        // What expired lots still held when voided now (the daily job would have): it leaves the wallet too.
        BigDecimal expiredLeft = BigDecimal.ZERO;
        List<LedgerProcesses.PostInput> voids = new ArrayList<>();
        Map<String, String> party = Map.of(QbLedger.PARTY, sponsorId);
        for (Map.Entry<String, BigDecimal> entry : grantBack.entrySet()) {
            EntityInstance grant = grants.get(entry.getKey());
            if (grant == null) {
                throw new IllegalStateException("Fee credit lot " + entry.getKey() + " a prepayment came from is gone");
            }
            boolean voidedBefore = grant.get("voidedAt") != null;
            boolean expired = voidedBefore || !((Instant) grant.get("expiresAt")).isAfter(ctx.opTime());
            if (expired) {
                // A voided lot holds nothing (voided_at set, remaining 0): what comes back is voided again at once,
                // and an expired lot the daily job has not voided yet is voided now, whole.
                BigDecimal left = voidedBefore ? BigDecimal.ZERO : FeeGate.money(grant.get("remaining"));
                BigDecimal amount = entry.getValue().add(left);
                Map<String, Object> values = new LinkedHashMap<>();
                values.put("voidedAmount", FeeGate.money(grant.get("voidedAmount")).add(amount));
                values.put("remaining", BigDecimal.ZERO);
                if (!voidedBefore) {
                    values.put("voidedAt", ctx.opTime());
                }
                ctx.changes().update(QbFeeAccount.GRANT, grant.id(), grant.version(), values);
                voids.add(new LedgerProcesses.PostInput(ctx.opTime(), FeeSettlement.VOIDED_AGAIN, grant.get("source"),
                    List.of(
                        new LedgerProcesses.Line(QbLedger.FEE_CREDIT, Direction.DEBIT, amount, null, party),
                        new LedgerProcesses.Line(GiftDiscounts.against(grant), Direction.CREDIT, amount, null,
                            party)), QbFeeAccount.GRANT, String.valueOf(grant.id())));
                voided = voided.add(entry.getValue());
                expiredLeft = expiredLeft.add(left);
            } else {
                ctx.changes().update(QbFeeAccount.GRANT, grant.id(), grant.version(),
                    Map.of("remaining", FeeGate.money(grant.get("remaining")).add(entry.getValue())));
                credit = credit.add(entry.getValue());
            }
        }
        BigDecimal cash = BigDecimal.ZERO;
        for (Map.Entry<String, BigDecimal> entry : lotBack.entrySet()) {
            EntityInstance lot = lots.get(entry.getKey());
            if (lot == null) {
                throw new IllegalStateException("Cash lot " + entry.getKey() + " a prepayment came from is gone");
            }
            ctx.changes().update(QbFeeAccount.CASH_LOT, lot.id(), lot.version(),
                Map.of("remaining", FeeGate.money(lot.get("remaining")).add(entry.getValue())));
            cash = cash.add(entry.getValue());
        }
        if (credit.subtract(expiredLeft).signum() != 0) {
            QbWallets.change(ctx, FeeGate.first(ctx, CREDIT_WALLET), QbWallets.FEE_CREDIT, sponsorId,
                credit.subtract(expiredLeft), 0, BigDecimal.ZERO);
        }
        if (cash.add(extraCash).signum() > 0) {
            QbWallets.change(ctx, FeeGate.first(ctx, CASH_WALLET), QbWallets.CASH, sponsorId, cash.add(extraCash), 0,
                BigDecimal.ZERO);
        }
        ctx.put(VOIDS, List.copyOf(voids));
        return new ReleaseOutput(credit.add(voided).add(cash), credit, voided, cash);
    }

    // ---- the daily job's item ----------------------------------------------------------------------------------------

    /**
     * {@value #RELEASE_ITEM}: an ended publication's open prepayments, released under the sponsor's wallet lock (the
     * publication is not locked: an ended one does not change). Not ended, or nothing open: nothing happens.
     */
    public static ProcessDefinition<ReleaseRef, FeeProcesses.ItemOutput, ProcessContext> releaseItem() {
        return ProcessDefinition.define(RELEASE_ITEM, 1, ReleaseRef.class, FeeProcesses.ItemOutput.class,
            ProcessContext.class, pb -> pb
                .description("Gives back what an ended publication's prepayments still hold.")
                .permissions(QbPermissions.FEE_SYSTEM)
                .internal()
                .contextFactory(Prepayments::context)
                .outputMapper(ctx -> new FeeProcesses.ItemOutput(releaseRef(ctx).sponsorId(),
                    ctx.contains(RELEASE_CALL) ? "RELEASED" : "SKIPPED", releaseRef(ctx).publicationId()))
                .step("Lock the sponsor's wallets", HoldLock.<ProcessContext>exclusive(
                    ctx -> QbWallets.lockName(QbWallets.SPONSOR, releaseRef(ctx).sponsorId())))
                .step("Read the publication", QueryEntities.<ProcessContext>of(
                    com.jabiz.quizbuks.publishing.QbPublications.defaultDataset(
                        com.jabiz.quizbuks.publishing.QbPublications.PUBLICATION), ctx -> EntityQuery.builder()
                        .where(new QueryPredicate.In("publicationId", List.of(releaseRef(ctx).publicationId())))
                        .limit(1).build(), PUBLICATION))
                .compute("Decide", (metadata, ctx) -> {
                    EntityInstance publication = FeeGate.first(ctx, PUBLICATION);
                    if (publication != null && com.jabiz.quizbuks.publishing.PublicationStatus.ENDED.equals(
                            publication.get("status"))
                        && releaseRef(ctx).sponsorId().equals(String.valueOf((Object) publication.get("publisherId")))) {
                        ctx.put(RELEASE_CALL, new ReleaseInput(releaseRef(ctx).sponsorId(),
                            releaseRef(ctx).publicationId(), QbPrepayments.ENDED, releaseRef(ctx).purpose()));
                    }
                })
                .step("Release", CallProcess.<ProcessContext>when(ctx -> ctx.contains(RELEASE_CALL), RELEASE, 1,
                    ctx -> ctx.get(RELEASE_CALL), RELEASE_OUTPUT)));
    }

    // ---- shared -------------------------------------------------------------------------------------------------------

    /** 2180's dimensions: the sponsor, the publication (none for an AI credit), the purpose. */
    static Map<String, String> dimensions(Object sponsorId, Object publicationId, Object purpose) {
        Map<String, String> dims = new LinkedHashMap<>();
        dims.put(QbLedger.PARTY, String.valueOf(sponsorId));
        if (publicationId != null) {
            dims.put(QbWallets.PUBLICATION, String.valueOf(publicationId));
        }
        dims.put(QbPrepayments.PURPOSE, String.valueOf(purpose));
        return dims;
    }

    /** The postings' reference: {@code prepay_<purpose>} (the monthly report tells the purposes apart by it). */
    static String reference(String purpose) {
        return "prepay_" + purpose.toLowerCase(java.util.Locale.ROOT);
    }

    public static List<FeeAllocation.Credit> credits(List<EntityInstance> rows) {
        return rows.stream().map(grant -> new FeeAllocation.Credit(String.valueOf(grant.id()),
            FeeGate.money(grant.get("remaining")), (Instant) grant.get("grantedAt"), (Instant) grant.get("expiresAt")))
            .toList();
    }

    /** One part of a payment (negative: given back), written once; {@code prepaymentId}: paid from that prepayment. */
    static void insertPart(ProcessContext ctx, Object sponsorId, Object targetEntity, Object targetId,
        Object subAccount, Object grantId, Object cashLotId, BigDecimal amount, String transactionId,
        String prepaymentId) {
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("sponsorId", sponsorId);
        values.put("targetEntity", targetEntity);
        values.put("targetId", targetId);
        values.put("subAccount", subAccount);
        values.put("grantId", grantId);
        values.put("cashLotId", cashLotId);
        values.put("amount", amount);
        values.put("paidAt", ctx.opTime());
        values.put("transactionId", transactionId);
        values.put("prepaymentId", prepaymentId);
        ctx.changes().insert(QbFeeAccount.PAYMENT, values);
    }

    private static ProcessContext context(com.jabiz.process.ProcessStart start, Object input) {
        ProcessContext ctx = new ProcessContext(start);
        ctx.put(INPUT, input);
        return ctx;
    }

    static FreezeInput freezeInput(ProcessContext ctx) {
        return ctx.get(INPUT, FreezeInput.class);
    }

    static UseInput useInput(ProcessContext ctx) {
        return ctx.get(INPUT, UseInput.class);
    }

    static ChargeInput chargeInput(ProcessContext ctx) {
        return ctx.get(INPUT, ChargeInput.class);
    }

    static ReleaseInput releaseInput(ProcessContext ctx) {
        return ctx.get(INPUT, ReleaseInput.class);
    }

    static ReleaseRef releaseRef(ProcessContext ctx) {
        return ctx.get(INPUT, ReleaseRef.class);
    }
}
