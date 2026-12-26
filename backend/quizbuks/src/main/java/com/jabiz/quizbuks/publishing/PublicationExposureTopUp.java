package com.jabiz.quizbuks.publishing;

import com.jabiz.entity.Violation;
import com.jabiz.param.ParamValues;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.fee.ExposureFeeRules;
import com.jabiz.quizbuks.fee.FeeCodes;
import com.jabiz.quizbuks.fee.FeeGate;
import com.jabiz.quizbuks.fee.FeeProcesses;
import com.jabiz.quizbuks.fee.FeeRules;
import com.jabiz.quizbuks.fee.PrepaymentRules;
import com.jabiz.quizbuks.fee.Prepayments;
import com.jabiz.quizbuks.fee.QbFeeAccount;
import com.jabiz.quizbuks.fee.QbFees;
import com.jabiz.quizbuks.fee.QbPrepayments;
import com.jabiz.quizbuks.identity.CallerChecks;
import com.jabiz.quizbuks.messaging.ConsentChecks;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.quizbuks.wallet.QbWallets;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.process.steps.CallProcess;
import com.jabiz.runtime.process.steps.HoldLock;
import com.jabiz.runtime.process.steps.LoadParams;
import com.jabiz.runtime.process.steps.QueryEntities;
import com.jabiz.runtime.process.steps.RunTemplate;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * F-M8: buying more exposures for a publication that bought some ({@value #TOP_UP}, docs/quizbuks/plans/impl/F-M8.md
 * §3.4). Under the publication's lock and then the sponsor's wallet lock (the order of the submission): the account is
 * checked for what the top-up freezes more (the deposit of the new total less what the earlier purchases froze, so that
 * however many times the same total is bought in, the deposit is the same), {@value Prepayments#TOP_UP} adds it to the
 * publication's open prepayment, and {@value PublicationExposure#PURCHASED_SET} sets the new total. Not reviewed: the
 * shared video was reviewed already, only the number is bigger.
 */
public final class PublicationExposureTopUp {

    public static final String TOP_UP = "QB_EXPOSURE_TOP_UP";
    /** The price of a top-up, read only (F-M8d review M2): the page works out no figure of its own. */
    public static final String QUOTE = "QB_EXPOSURE_TOP_UP_QUOTE";

    private static final String TOP_UP_INPUT = "topUp.input";
    private static final String PREPAYMENT = "topUp.prepayment";
    private static final String PARTS = "topUp.parts";
    private static final String MODE = "topUp.mode";
    private static final String DEPOSIT = "topUp.deposit";
    private static final String TOPPED = "topUp.topped";
    private static final String BOUGHT = "topUp.bought";
    private static final String OUTPUT = "topUp.output";

    /**
     * @param expectedPurchased the total the page showed: a request for another total (someone else, or this one sent
     *                          twice, changed it) is refused, so that repeating a request buys once
     * @param additional        the exposures to add
     */
    public record TopUpInput(@NotNull UUID publicationId,
        @NotNull @Min(0) @Max(PublicationExposure.MAX_PURCHASED) Long expectedPurchased,
        @NotNull @Min(1) @Max(PublicationExposure.MAX_PURCHASED) Long additional) {}

    /**
     * @param purchased the total bought now
     * @param frozen    what the top-up set aside more, with its tax
     */
    public record TopUpOutput(UUID publicationId, long purchased, BigDecimal frozen, long revision) {}

    private PublicationExposureTopUp() {}

    // ---- Q127: more planned takers for a video publication --------------------------------------------------------------

    /** Q127: plans more takers for a video publication, freezing their exposure fee when it pays one. */
    public static final String VIDEO_TOP_UP = "QB_VIDEO_VIEWS_TOP_UP";
    /** Q127: its price, read only. */
    public static final String VIDEO_QUOTE = "QB_VIDEO_VIEWS_TOP_UP_QUOTE";

    /** The process is one of the two of video publications. */
    private static final String VIDEO = "topUp.video";
    /** The video publication pays no exposure fee (the switch off, or its Sponsor on the free list): only the plan grows. */
    private static final String UNPRICED = "topUp.unpriced";
    private static final String RAISED = "topUp.raised";

    /**
     * @param viewsPlanned the plan the page showed: another (someone else, or this request sent twice, changed it) is
     *                     refused ({@value PublishingCodes#VIEWS_CHANGED}), so that repeating a request adds once
     * @param additional   the takers to add
     */
    public record VideoTopUpInput(@NotNull UUID publicationId,
        @NotNull @Min(1) @Max(PublishingLimits.MAX_VIEWS) Long viewsPlanned,
        @NotNull @Min(1) @Max(PublishingLimits.MAX_VIEWS) Long additional) {}

    /**
     * @param viewsPlanned the plan now
     * @param added        the takers added
     */
    public record VideoTopUpOutput(UUID publicationId, long viewsPlanned, long added, long revision) {}

    public record VideoQuoteInput(@NotNull UUID publicationId,
        @NotNull @Min(1) @Max(PublishingLimits.MAX_VIEWS) Long additional) {}

    /**
     * @param unit      the amount frozen for each taker (0: this publication pays no exposure fee)
     * @param amount    what the takers added come to before tax (the difference of the two totals)
     * @param total     what is set aside more, with its tax
     * @param available what the account may spend now (postpaid: what is left of the credit limit)
     * @param shortfall what is missing (0: the account covers it)
     */
    public record VideoQuoteOutput(BigDecimal unit, long additional, BigDecimal amount, BigDecimal tax,
        BigDecimal total, BigDecimal available, BigDecimal shortfall) {}

    /**
     * {@value #VIDEO_TOP_UP}: the top-up of {@link #topUp()} for a video publication, whose planned takers are the
     * exposures it bought: the same locks, the same funds check and the same prepayment; the plan grows with the
     * purchase, on the publication and its card. A publication that pays no exposure fee only plans more.
     */
    public static ProcessDefinition<VideoTopUpInput, VideoTopUpOutput, ProcessContext> videoTopUp() {
        return ProcessDefinition.define(VIDEO_TOP_UP, 1, VideoTopUpInput.class, VideoTopUpOutput.class,
            ProcessContext.class, pb -> {
                pb.description("Plans more takers for the caller's video publication, setting their exposure fee "
                    + "aside.").outputMapper(ctx -> ctx.get(OUTPUT, VideoTopUpOutput.class));
                prefix(pb, true, input -> new TopUpInput(input.publicationId(), input.viewsPlanned(),
                    input.additional()), true);
                moves(pb);
                pb.compute("Plan more without a fee", (metadata, ctx) -> {
                    if (ctx.hasViolations() || !ctx.contains(UNPRICED)) {
                        return;
                    }
                    EntityInstance publication = PublicationEditing.publication(ctx);
                    BigDecimal planned = BigDecimal.valueOf(planned(publication) + input(ctx).additional());
                    PublicationEditing.write(ctx, publication, Map.of("viewsPlanned", planned));
                    EntityInstance card = PublicationEditing.first(ctx, PublicationEditing.CARD);
                    if (card != null) {
                        ctx.changes().update(QbPublications.CARD, card.id(), card.version(),
                            Map.of("viewsPlanned", planned));
                    }
                    ctx.put(RAISED, ctx.get(PublicationEditing.OUTPUT, PublicationOutput.class));
                }).compute("Answer", (metadata, ctx) -> {
                    PublicationOutput written = ctx.hasViolations() ? null
                        : ctx.contains(BOUGHT) ? ctx.get(BOUGHT, PublicationOutput.class)
                        : ctx.contains(RAISED) ? ctx.get(RAISED, PublicationOutput.class) : null;
                    if (written != null) {
                        ctx.put(OUTPUT, new VideoTopUpOutput(written.publicationId(),
                            planned(PublicationEditing.publication(ctx)) + input(ctx).additional(),
                            input(ctx).additional(), written.revision()));
                    }
                });
            });
    }

    /** {@value #VIDEO_QUOTE}: the same checks and figures as {@value #VIDEO_TOP_UP}, nothing written. */
    public static ProcessDefinition<VideoQuoteInput, VideoQuoteOutput, ProcessContext> videoQuote() {
        return ProcessDefinition.define(VIDEO_QUOTE, 1, VideoQuoteInput.class, VideoQuoteOutput.class,
            ProcessContext.class, pb -> {
                pb.description("Prices more planned takers for a video publication, as the top-up would set them "
                    + "aside, writing nothing.").outputMapper(ctx -> ctx.get(OUTPUT, VideoQuoteOutput.class));
                prefix(pb, false, input -> new TopUpInput(input.publicationId(), null, input.additional()), true);
                pb.compute("Answer", (metadata, ctx) -> {
                    if (ctx.hasViolations() || !ctx.contains(DEPOSIT)) {
                        return;
                    }
                    long additional = input(ctx).additional();
                    if (ctx.contains(UNPRICED)) {
                        ctx.put(OUTPUT, new VideoQuoteOutput(BigDecimal.ZERO, additional, BigDecimal.ZERO,
                            BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO));
                        return;
                    }
                    EntityInstance publication = PublicationEditing.publication(ctx);
                    BigDecimal unit = FeeGate.money(publication.get("exposureUnit"));
                    long before = ((Number) publication.get("exposurePurchased")).longValue();
                    BigDecimal deposit = deposit(ctx);
                    // Before tax as the settlements will count it: the difference of the two cumulative amounts.
                    BigDecimal amount = ExposureFeeRules.cumulative(before + additional, unit)
                        .subtract(ExposureFeeRules.cumulative(before, unit)).min(deposit);
                    PrepaymentRules.Funds funds = PublicationPrepayments.funds(ctx, ctx.get(MODE, String.class));
                    ctx.put(OUTPUT, new VideoQuoteOutput(unit, additional, amount, deposit.subtract(amount), deposit,
                        funds.available(), funds.shortfall()));
                });
            });
    }

    private static long planned(EntityInstance publication) {
        return ((Number) publication.get("viewsPlanned")).longValue();
    }

    /** The two writes of a top-up with a fee: more in the prepayment, then the new total on the publication. */
    private static <I, O> void moves(com.jabiz.process.ProcessDefinitionBuilder<I, O, ProcessContext> pb) {
        pb.compute("Check the funds", (metadata, ctx) -> checkFunds(ctx))
            .step("Add to the prepayment", CallProcess.<ProcessContext>when(
                ctx -> !ctx.hasViolations() && ctx.contains(DEPOSIT) && deposit(ctx).signum() > 0,
                Prepayments.TOP_UP, 1, ctx -> new Prepayments.TopUpInput(
                    PublicationPrepayments.sponsorOf(PublicationEditing.publication(ctx)),
                    String.valueOf(PublicationEditing.publication(ctx).id()), QbPrepayments.EXPOSURE,
                    deposit(ctx)), TOPPED))
            .step("Set the exposures bought", CallProcess.<ProcessContext>when(
                ctx -> !ctx.hasViolations() && ctx.contains(DEPOSIT) && !ctx.contains(UNPRICED),
                PublicationExposure.PURCHASED_SET, 1,
                ctx -> new PublicationExposure.PurchasedInput(UUID.fromString(String.valueOf(
                    PublicationEditing.publication(ctx).id())), bought(ctx)), BOUGHT));
    }

    public static ProcessDefinition<TopUpInput, TopUpOutput, ProcessContext> topUp() {
        return ProcessDefinition.define(TOP_UP, 1, TopUpInput.class, TopUpOutput.class, ProcessContext.class, pb -> {
            pb.description("Buys more exposures for the caller's publication that bought some, setting their fee aside.")
                .outputMapper(ctx -> ctx.get(OUTPUT, TopUpOutput.class));
            prefix(pb, true, input -> input, false);
            moves(pb);
            pb.compute("Answer", (metadata, ctx) -> {
                    if (ctx.contains(BOUGHT) && !ctx.hasViolations()) {
                        PublicationOutput written = ctx.get(BOUGHT, PublicationOutput.class);
                        ctx.put(OUTPUT, new TopUpOutput(written.publicationId(), bought(ctx), deposit(ctx),
                            written.revision()));
                    }
                });
        });
    }

    /**
     * @param purchased the total after the top-up
     * @param deposit   what the top-up sets aside more, with its tax, as the server works it out (the cumulative
     *                  difference, not the additional exposures times the unit)
     * @param available what the account may spend now (postpaid: what is left of the credit limit)
     * @param shortfall what is missing (0: the account covers it)
     */
    public record QuoteOutput(UUID publicationId, long purchased, BigDecimal deposit, BigDecimal available,
        BigDecimal shortfall) {}

    /**
     * The price of a top-up, read only: the same checks and the same figures as {@value #TOP_UP}, nothing written. The
     * page shows these numbers and works out none of its own (the deposit is the difference of two totals' deposits,
     * not the additional exposures times the price). A top-up refused for what is wrong with the publication (not
     * running, not bought, over the range) is refused here as it would be; a short account is not a refusal: the
     * shortfall is the answer.
     */
    public static ProcessDefinition<TopUpInput, QuoteOutput, ProcessContext> quote() {
        return ProcessDefinition.define(QUOTE, 1, TopUpInput.class, QuoteOutput.class, ProcessContext.class, pb -> {
            pb.description("Prices a top-up of the exposures bought, as the top-up would set it aside, writing nothing.")
                .outputMapper(ctx -> ctx.get(OUTPUT, QuoteOutput.class));
            prefix(pb, false, input -> input, false);
            pb.compute("Answer", (metadata, ctx) -> {
                if (ctx.hasViolations() || !ctx.contains(DEPOSIT)) {
                    return;
                }
                BigDecimal deposit = deposit(ctx);
                // The account's own figure even when nothing more is set aside (a unit below 1 yen), not a 0.
                PrepaymentRules.Funds funds = PublicationPrepayments.funds(ctx, ctx.get(MODE, String.class));
                ctx.put(OUTPUT, new QuoteOutput(UUID.fromString(String.valueOf(PublicationEditing.publication(ctx).id())),
                    bought(ctx), deposit, funds.available(), funds.shortfall()));
            });
        });
    }

    /** What the top-up and its quote share: who may, the lock, the reads and the figures. */
    private static <I, O> void prefix(com.jabiz.process.ProcessDefinitionBuilder<I, O, ProcessContext> pb,
        boolean locked, java.util.function.Function<I, TopUpInput> as, boolean video) {
        pb.permissions(QbPermissions.PUBLICATION_WRITE)
            .requiresVerifiedEmail()
            .actsOn(QbPublications.PUBLICATION, "publicationId")
            .contextFactory((start, input) -> {
                TopUpInput topUp = as.apply(input);
                ProcessContext ctx = PublicationEditing.start(start, topUp, topUp.publicationId());
                if (video) {
                    ctx.put(VIDEO, true);
                }
                return ctx;
            });
        CallerChecks.refuseBanned(pb);
        pb.steps(ConsentChecks.sponsor())
            // The quote reads without the locks, as the funds check does: what it says is read, and the top-up works the
            // same figures out again under the locks, so a quote that went stale is the top-up's refusal, not a wrong charge.
            .steps(locked ? PublicationEditing::lockAndLoad : PublicationEditing::load)
            .step("Load the fee parameters", LoadParams.<ProcessContext>optional(ProcessContext::opTime,
                PublicationLifecycle.FEE_PARAMS, QbParams.FEE_TAX_RATE, QbParams.FEE_DEFAULT_BILLING_MODE,
                QbParams.FEE_OVERDUE_BLOCK, QbParams.EXPOSURE_TOP_UP_MAX,
                // Q127: a video publication's top-up raises its planned viewers, within the most one plans.
                QbParams.VIDEO_VIEWS_MAX))
            // Fees overdue beyond what the sponsor's billing allows stop a top-up as they stop a submission.
            .steps(b -> FeeGate.load(b, ctx -> ctx.request().actorId()))
            .step("Lock the sponsor's wallets", HoldLock.<ProcessContext>exclusive(ctx -> !locked ? null
                : QbWallets.lockName(QbWallets.SPONSOR,
                    PublicationPrepayments.sponsorOf(PublicationEditing.publication(ctx)))))
            .step("Read the account and the exposures' prepayment", QueryEntities.<ProcessContext>all(
                reads()))
            // Its parts so far: every top-up adds some, and a prepayment of more parts than MAX_PARTS cannot be given back.
            .step("Count its parts", QueryEntities.<ProcessContext>of(QbFeeAccount.defaultDataset(QbFeeAccount.PAYMENT),
                ctx -> {
                    EntityInstance prepayment = PublicationEditing.first(ctx, PREPAYMENT);
                    return EntityQuery.builder().where(new QueryPredicate.In("targetId", prepayment == null
                        ? List.of() : List.of(String.valueOf(prepayment.id())))).limit(Prepayments.MAX_PARTS + 1)
                        .build();
                }, PARTS))
            .compute("Work out the top-up", (metadata, ctx) -> work(ctx))
            .step("Read what a postpaid sponsor owes", RunTemplate.<ProcessContext>when(
                ctx -> !ctx.hasViolations() && ctx.contains(PublicationPrepayments.ITEMS)
                    && FeeRules.POSTPAID.equals(ctx.get(MODE)) && PublicationPrepayments.total(ctx).signum() > 0,
                "qb.system.fee-receivable", ctx -> Map.of("sponsorId",
                    PublicationPrepayments.sponsorOf(PublicationEditing.publication(ctx))), PublicationPrepayments.OWED));
    }

    @SuppressWarnings("unchecked")
    private static QueryEntities.Metadata<ProcessContext>[] reads() {
        List<QueryEntities.Metadata<ProcessContext>> reads = new ArrayList<>(PublicationPrepayments.fundsReads(
            ctx -> PublicationPrepayments.sponsorOf(PublicationEditing.publication(ctx))));
        // The publication's open exposure prepayment (at most one: the partial unique index). Each submission makes
        // its own, so one sent back or withdrawn from review and submitted again has given-back ones too: reading any
        // one of them refused the top-up of a running publication. None open is told below.
        reads.add(QueryEntities.query(QbFees.defaultDataset(QbPrepayments.PREPAYMENT), ctx -> EntityQuery.builder()
            .where(new QueryPredicate.And(List.of(
                new QueryPredicate.Eq("publicationId", String.valueOf(PublicationEditing.publication(ctx).id())),
                new QueryPredicate.Eq("purpose", QbPrepayments.EXPOSURE),
                new QueryPredicate.Eq("status", QbPrepayments.OPEN)))).limit(1).build(), PREPAYMENT));
        return reads.toArray(QueryEntities.Metadata[]::new);
    }

    private static TopUpInput input(ProcessContext ctx) {
        return ctx.get(PublicationEditing.INPUT, TopUpInput.class);
    }

    private static BigDecimal deposit(ProcessContext ctx) {
        return ctx.get(DEPOSIT, BigDecimal.class);
    }

    private static long bought(ProcessContext ctx) {
        return ((Number) PublicationEditing.publication(ctx).get("exposurePurchased")).longValue() + input(ctx).additional();
    }

    /** The checks that need no account, then the top-up's figures (what it freezes more) as the one item to set aside. */
    static void work(ProcessContext ctx) {
        EntityInstance publication = PublicationEditing.publication(ctx);
        TopUpInput input = input(ctx);
        ParamValues params = ctx.get(PublicationLifecycle.FEE_PARAMS, ParamValues.class);
        if (ctx.contains(VIDEO) ? PublicationForm.refuseQuiz(ctx, publication)
            : PublicationForm.refuseVideo(ctx, publication)) {
            return;
        }
        Object purchased = publication.get("exposurePurchased");
        Object unit = publication.get("exposureUnit");
        if (ctx.contains(VIDEO)) {
            if (!videoChecks(ctx, publication, input, params)) {
                return;
            }
            if (purchased == null || unit == null) {
                // No exposure fee (the switch off when it was submitted, or its Sponsor on the free list): the plan only.
                ctx.put(UNPRICED, true);
                ctx.put(DEPOSIT, BigDecimal.ZERO);
                ctx.put(PublicationPrepayments.ITEMS, List.<PrepaymentRules.Item>of());
                return;
            }
        }
        if (purchased == null || unit == null || !PublicationStatus.RUNNING.contains(
            String.valueOf((Object) publication.get("status")))) {
            ctx.reject(new Violation("publicationId", FeeCodes.EXPOSURE_NOT_BOUGHT, "The publication has bought no "
                + "exposures, or is not running (a publication in review is withdrawn first; an ended one buys no more)",
                Map.of("status", String.valueOf((Object) publication.get("status")))));
            return;
        }
        Violation unpaidFees = FeeGate.refusal(ctx, params.find(QbParams.FEE_OVERDUE_BLOCK, Boolean.class).orElse(null),
            params.find(QbParams.FEE_DEFAULT_BILLING_MODE, String.class).orElse(null));
        if (unpaidFees != null) {
            ctx.reject(unpaidFees);
            return;
        }
        long before = ((Number) purchased).longValue();
        if (!ctx.contains(VIDEO) && before != input.expectedPurchased()) {
            ctx.reject(new Violation("expectedPurchased", FeeCodes.EXPOSURE_PURCHASED_CHANGED, "The exposures bought "
                + "changed since the page showed them", Map.of("purchased", String.valueOf(before))));
            return;
        }
        BigDecimal topUpMax = params.find(QbParams.EXPOSURE_TOP_UP_MAX, BigDecimal.class).orElse(null);
        BigDecimal rate = params.find(QbParams.FEE_TAX_RATE, BigDecimal.class).orElse(null);
        // Q127: a video publication's top-up is bounded by the most takers one plans, not by the exposures' limit.
        if (ctx.contains(VIDEO)) {
            topUpMax = BigDecimal.valueOf(PublishingLimits.MAX_VIEWS);
        }
        if (topUpMax == null || rate == null) {
            ctx.reject(new Violation(null, FeeCodes.FEE_PARAMS, "The tax rate or the top-up limit cannot be used",
                Map.of()));
            return;
        }
        if (input.additional() > topUpMax.longValue() || before + input.additional() > PublicationExposure.MAX_PURCHASED) {
            ctx.reject(new Violation("additional", FeeCodes.EXPOSURE_TOP_UP_RANGE, "More exposures at once than allowed",
                Map.of("max", String.valueOf(Math.min(topUpMax.longValue(),
                    PublicationExposure.MAX_PURCHASED - before)))));
            return;
        }
        EntityInstance prepayment = PublicationEditing.first(ctx, PREPAYMENT);
        if (prepayment == null || !QbPrepayments.OPEN.equals(prepayment.get("status"))) {
            ctx.reject(new Violation("publicationId", FeeCodes.EXPOSURE_PREPAYMENT_CLOSED, "The exposures' prepayment "
                + "is settled or given back: no more can be added to it", Map.of()));
            return;
        }
        // The funds are checked as the prepayment was set aside (prepaid money or postpaid credit), not as the sponsor's
        // billing is now: else a changed billing would add without freezing or fail after the check.
        ctx.put(MODE, String.valueOf((Object) prepayment.get("mode")));
        // The parts of the prepayment so far plus the most this top-up adds (a part for each lot it may take from).
        int mostNew = FeeGate.list(ctx, PublicationPrepayments.CREDITS).size() + FeeGate.list(ctx,
            PublicationPrepayments.LOTS).size();
        // Only money set aside has parts (a postpaid one counts against the credit limit and has none to give back).
        if (QbPrepayments.PREPAID.equals(ctx.get(MODE)) && FeeGate.list(ctx, PARTS).size() + mostNew > Prepayments.MAX_PARTS) {
            ctx.reject(new Violation("additional", FeeCodes.EXPOSURE_PARTS_LIMIT, "The parts of this prepayment have "
                + "reached their limit; no more can be added to it",
                Map.of("max", String.valueOf(Prepayments.MAX_PARTS))));
            return;
        }
        BigDecimal frozenUnit = FeeGate.money(unit);
        BigDecimal frozenBefore = FeeGate.money(prepayment.get("amount"));
        BigDecimal topUp = ExposureFeeRules.topUpDeposit(before, input.additional(), frozenUnit, rate, frozenBefore);
        BigDecimal total = ExposureFeeRules.deposit(before + input.additional(), frozenUnit, rate);
        if (total.compareTo(new BigDecimal(FeeProcesses.MAX_AMOUNT)) > 0) {
            ctx.reject(new Violation("additional", FeeCodes.EXPOSURE_DEPOSIT_RANGE, "The exposures bought come to more "
                + "than a fee may be", Map.of("purchased", String.valueOf(before + input.additional()), "unit",
                frozenUnit.toPlainString(), "max", FeeProcesses.MAX_AMOUNT)));
            return;
        }
        ctx.put(DEPOSIT, topUp);
        // The one item the funds check counts; none when the new total's deposit is the same (a unit below 1 yen).
        List<PrepaymentRules.Item> items = topUp.signum() > 0 ? List.of(new PrepaymentRules.Item(QbPrepayments.EXPOSURE,
            topUp, BigDecimal.ZERO, null)) : List.of();
        ctx.put(PublicationPrepayments.ITEMS, items);
    }

    /** Q127: what a video publication's top-up checks before any money: running, the plan the page showed, the most. */
    private static boolean videoChecks(ProcessContext ctx, EntityInstance publication, TopUpInput input,
        ParamValues params) {
        if (!PublicationAdmin.ENDABLE.contains(String.valueOf((Object) publication.get("status")))
            || publication.get("viewsPlanned") == null) {
            ctx.reject(new Violation("publicationId", PublishingCodes.NOT_RUNNING, "The publication is not running",
                Map.of("status", String.valueOf((Object) publication.get("status")))));
            return false;
        }
        long before = planned(publication);
        if (input.expectedPurchased() != null && before != input.expectedPurchased()) {
            ctx.reject(new Violation("viewsPlanned", PublishingCodes.VIEWS_CHANGED, "The takers planned changed since the page "
                + "showed them", Map.of("viewsPlanned", String.valueOf(before))));
            return false;
        }
        long most = VideoReadiness.maxViews(params.find(QbParams.VIDEO_VIEWS_MAX, BigDecimal.class)
            .map(BigDecimal::longValue).orElse(null));
        if (before + input.additional() > most) {
            ctx.reject(new Violation("additional", PublishingCodes.VIEWS_RANGE, "The takers planned must be between "
                + "1 and " + most, Map.of("min", 1, "max", most)));
            return false;
        }
        return true;
    }

    static void checkFunds(ProcessContext ctx) {
        if (ctx.hasViolations() || !ctx.contains(DEPOSIT) || deposit(ctx).signum() <= 0) {
            return;
        }
        Violation refusal = PrepaymentRules.refusal(PublicationPrepayments.funds(ctx, ctx.get(MODE, String.class)));
        if (refusal != null) {
            ctx.reject(refusal);
        }
    }
}
