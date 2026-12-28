package com.jabiz.quizbuks.fee;

import com.jabiz.entity.Violation;
import com.jabiz.ledger.Direction;
import com.jabiz.param.ParamValues;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.identity.AccountEditing;
import com.jabiz.quizbuks.identity.BanRules;
import com.jabiz.quizbuks.identity.CallerChecks;
import com.jabiz.quizbuks.identity.QbAccounts;
import com.jabiz.quizbuks.identity.SponsorStatus;
import com.jabiz.quizbuks.operator.OperatorChecks;
import com.jabiz.quizbuks.operator.QbOperators;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.quizbuks.wallet.QbLedger;
import com.jabiz.quizbuks.wallet.QbWallets;
import com.jabiz.runtime.BusinessRuleViolationException;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.ledger.LedgerProcesses;
import com.jabiz.runtime.process.steps.CallProcess;
import com.jabiz.runtime.process.steps.HoldLock;
import com.jabiz.runtime.process.steps.LoadParams;
import com.jabiz.runtime.process.steps.PublishEvent;
import com.jabiz.runtime.process.steps.QueryEntities;
import com.jabiz.runtime.process.steps.RunTemplate;
import com.jabiz.runtime.process.steps.SaveChanges;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * The platform fee Kudos granted to sponsors (F-M2, docs/quizbuks/first-launch-spec.md F-M2): a lot of fee credit
 * (account 2190, wallet {@code FEE_CREDIT}, {@code QbFeeCreditGrant}) that the platform pays for as promotion expenses
 * (account 5140), spent on the platform's fees before the cash (F-M1), voided when it expires.
 *
 * <ul>
 *   <li>{@value #GRANT} ({@code subProcessOnly}, under the sponsor's wallet lock its caller holds): the only way a lot is
 *       written. Once per sponsor and source key (a second call gives the first lot back, granting nothing); the
 *       sponsor's operator at the time is recorded on it (A1-4); debit 5140 / credit 2190, the source the lot.</li>
 *   <li>{@value #ONBOARDING}: a lead of the sponsor's operator confirms that an approved sponsor's details are complete,
 *       which grants the onboarding amount (the basic one; the certified one once F-M3 certifies sponsors). Refused
 *       (422) while {@code qb.fee-credit.grant.enabled} is off, for a sponsor not approved or banned, and once given.</li>
 *   <li>{@value #EXPIRE_ITEM} ({@code internal()}, the items of the daily job {@value #EXPIRE_JOB}): an expired lot's
 *       remaining amount voided, debit 2190 / credit 5140; what was spent stays spent.</li>
 *   <li>{@value #REMIND_ITEM} ({@code internal()}, the items of the daily job {@value #REMIND_JOB}): the sponsor told
 *       which lots expire within {@code qb.fee-credit.expiry-notice-days} (event {@value #EXPIRING_EVENT}, mailed by
 *       {@code QB_MAIL_FEE_CREDIT}): each lot once, a sponsor at most once in 24 hours.</li>
 * </ul>
 * Grants by hand are fee requests of the kind {@code CREDIT} ({@link FeeRequests}): four eyes, within
 * {@code qb.fee-credit.manual.max}.
 */
public final class FeeCredits {

    public static final String GRANT = "QB_FEE_CREDIT_GRANT";
    public static final String ONBOARDING = "QB_FEE_CREDIT_ONBOARDING";
    public static final String EXPIRE_ITEM = "QB_FEE_CREDIT_EXPIRE";
    public static final String REMIND_ITEM = "QB_FEE_CREDIT_REMIND";

    /** Every day at 02:47 (in {@code jabiz.fiscal-year-zone}): the lots expired with something left. */
    public static final String EXPIRE_JOB = "qb.fee-credit-expire";
    public static final String EXPIRE_DUE_TEMPLATE = "qb.system.fee-credit-expire-due";
    /** Every day at 10:13 (in {@code jabiz.fiscal-year-zone}, when people read mail): the sponsors to remind. */
    public static final String REMIND_JOB = "qb.fee-credit-remind";
    public static final String REMIND_DUE_TEMPLATE = "qb.system.fee-credit-remind-due";
    /** A sponsor's lots expire soon: {@code sponsorId}, {@code amount}, {@code count}, {@code expiresAt} (the first). */
    public static final String EXPIRING_EVENT = "qb.fee-credit.expiring";

    /** How many of a sponsor's open lots the reminder reads: more than any sponsor has. */
    static final int MAX_LOTS = FeeSettlement.MAX_CREDITS;

    /** The posting's descriptions (the monthly report tells the two apart by their accounts). */
    static final String GRANTED = "Platform fee Kudos granted";
    static final String VOIDED = "Platform fee Kudos expired";

    /**
     * @param source    where it came from: {@code ONBOARDING}, {@code MANUAL}, {@code CERTIFIED_TOP_UP} ({@code LIGHT}
     *                  with F-S4)
     * @param sourceKey what it stands for, once per sponsor
     * @param amount    in yen
     * @param validDays for how many days; none: {@code qb.fee-credit.valid-days}
     * @param certifiedAmount F-M3: the onboarding's (and its top-up's) certified amount when granted, which a later
     *                  verification tops up to (equal to {@code amount}: granted certified, never topped up); none for
     *                  the other sources
     */
    public record GrantInput(@NotBlank @Size(max = 128) String sponsorId,
        @NotBlank @Pattern(regexp = "ONBOARDING|LIGHT|MANUAL|CERTIFIED_TOP_UP") String source,
        @NotBlank @Size(max = QbFeeAccount.SOURCE_KEY_LENGTH) String sourceKey,
        @NotNull @DecimalMin("1") @DecimalMax(FeeProcesses.MAX_AMOUNT) @Digits(integer = 13, fraction = 0)
        BigDecimal amount,
        @Min(1) @Max(FeeCreditRules.MAX_VALID_DAYS) Integer validDays,
        @DecimalMin("1") @DecimalMax(FeeProcesses.MAX_AMOUNT) @Digits(integer = 13, fraction = 0)
        BigDecimal certifiedAmount) {

        /** A grant of a source other than the onboarding (no certified amount). */
        public GrantInput(String sponsorId, String source, String sourceKey, BigDecimal amount, Integer validDays) {
            this(sponsorId, source, sourceKey, amount, validDays, null);
        }
    }

    /**
     * @param granted       whether this call granted it (false: the sponsor had it for this key already, given back)
     * @param transactionId the grant's posting; none when nothing was granted now
     */
    public record GrantOutput(String grantId, boolean granted, BigDecimal amount, Instant expiresAt,
        String operatorId, String transactionId) {}

    /** @param sponsorId the sponsor confirmed */
    public record OnboardingInput(@NotBlank @Size(max = 128) String sponsorId) {}

    public record GrantRef(@NotBlank @Size(max = 36) String grantId) {}

    public record SponsorRef(@NotBlank @Size(max = 128) String sponsorId) {}

    static final String INPUT = "input";
    static final String PARAMS = "params";
    static final String TREATMENTS = "treatments";
    static final String OWN_OPERATOR = "ownOperator";
    static final String EXISTING = "existing";
    static final String VERIFIED = "verified";
    static final String CERTIFIED_AMOUNT = "certifiedAmount";
    static final String ASSIGNMENT = "assignment";
    static final String CREDIT_WALLET = "creditWallet";
    static final String NEW_ID = "newId";
    static final String NEW_VALUES = "newValues";
    static final String POST_INPUT = "postInput";
    static final String POSTING = "posting";
    static final String SPONSOR = "sponsor";
    static final String BAN = "ban";
    static final String AMOUNT = "amount";
    static final String GRANTED_NOW = "grantedNow";
    static final String FOUND = "found";
    static final String LOT = "lot";
    static final String LOTS = "lots";
    static final String LAST_REMINDED = "lastReminded";
    static final String SPENT_LOTS = "spentLots";
    static final String AI_CREDIT = "aiCredit";
    static final String AI_HELD = "aiHeld";
    static final String OUTCOME = "outcome";
    static final String PAYLOAD = "payload";

    private FeeCredits() {}

    // ---- the grant ----------------------------------------------------------------------------------------------------

    public static ProcessDefinition<GrantInput, GrantOutput, ProcessContext> grant() {
        return ProcessDefinition.define(GRANT, 1, GrantInput.class, GrantOutput.class, ProcessContext.class, pb -> pb
            .description("Grants a sponsor a lot of platform fee Kudos, once per source key, as the platform's promotion "
                + "expenses (under the wallet lock the caller holds).")
            .permissions(QbPermissions.FEE_SYSTEM)
            .subProcessOnly()
            .contextFactory(FeeProcesses::context)
            .outputMapper(FeeCredits::grantOutput)
            .step("Load the validity", LoadParams.<ProcessContext>of(ProcessContext::opTime, PARAMS,
                QbParams.FEE_CREDIT_VALID_DAYS))
            // F-M16: who bears a lot of each source (not set: the platform, a discount).
            .step("Load who bears it", LoadParams.<ProcessContext>optional(ProcessContext::opTime, TREATMENTS,
                QbFeeAccount.GRANT_SOURCES.stream().map(QbParams::operatorGiftTreatment).toArray(String[]::new)))
            .step("Read the lot, the sponsor's operator, the wallet and the ban", QueryEntities.<ProcessContext>all(
                QueryEntities.query(QbFeeAccount.defaultDataset(QbFeeAccount.GRANT), ctx -> EntityQuery.builder()
                    .where(new QueryPredicate.And(List.of(
                        new QueryPredicate.In("sponsorId", FeeGate.ids(grantInput(ctx).sponsorId())),
                        new QueryPredicate.Eq("sourceKey", grantInput(ctx).sourceKey())))).limit(1).build(), EXISTING),
                QueryEntities.query(QbOperators.defaultDataset(QbOperators.ASSIGNMENT),
                    ctx -> FeeProcesses.bySponsor("userId", grantInput(ctx).sponsorId()), ASSIGNMENT),
                // F-M16: the platform's own operator (the default one), whose sponsors' gifts are the platform's.
                QueryEntities.query(QbOperators.defaultDataset(QbOperators.OPERATOR), ctx -> EntityQuery.builder()
                    .where(new QueryPredicate.Eq("defaultForNew", true)).limit(1).build(), OWN_OPERATOR),
                QueryEntities.query(QbWallets.defaultDataset(QbWallets.WALLET),
                    ctx -> QbWallets.query(QbWallets.FEE_CREDIT, grantInput(ctx).sponsorId()), CREDIT_WALLET),
                // F-M15 a0: every grant refuses a banned sponsor (one statement still).
                QueryEntities.query(QbAccounts.defaultDataset(QbAccounts.BAN), ctx -> EntityQuery.builder()
                    .where(new QueryPredicate.In("userId", AccountEditing.uuids(grantInput(ctx).sponsorId())))
                    .limit(1).build(), BAN)))
            .compute("Record the lot", (metadata, ctx) -> recordGrant(ctx))
            // Written first: the posting names it as its source.
            .step("Save the lot", SaveChanges.now())
            .step("Post the grant", CallProcess.<ProcessContext>when(ctx -> ctx.contains(POST_INPUT),
                LedgerProcesses.POST, 1, ctx -> ctx.get(POST_INPUT), POSTING))
            // Granted credit can pay unpaid invoices (F-M13b): the event is only for speed.
            .step("Ask for the unpaid invoices to be paid", PublishEvent.<ProcessContext>when(
                ctx -> ctx.contains(POST_INPUT), FeeAutoPay.FUNDED_EVENT,
                ctx -> Map.of("sponsorId", grantInput(ctx).sponsorId()))));
    }

    static void recordGrant(ProcessContext ctx) {
        if (FeeGate.first(ctx, EXISTING) != null) {
            return;
        }
        // After the replay: a lot granted before the ban is still given back for its key.
        EntityInstance ban = FeeGate.first(ctx, BAN);
        if (BanRules.banned(ban == null ? null : ban.attributes())) {
            throw new BusinessRuleViolationException(new Violation("sponsorId", FeeCodes.FEE_CREDIT_BANNED,
                "A banned sponsor is granted no platform fee Kudos", Map.of()));
        }
        GrantInput input = grantInput(ctx);
        BigDecimal days = input.validDays() != null ? BigDecimal.valueOf(input.validDays())
            : ctx.get(PARAMS, ParamValues.class).get(QbParams.FEE_CREDIT_VALID_DAYS, BigDecimal.class);
        Instant expiresAt = FeeCreditRules.expiresAt(ctx.opTime(), days).orElseThrow(() ->
            new BusinessRuleViolationException(new Violation(null, FeeCodes.FEE_PARAMS,
                "qb.fee-credit.valid-days is not a number of days from 1 to 999", Map.of())));
        EntityInstance assignment = FeeGate.first(ctx, ASSIGNMENT);
        BigDecimal amount = input.amount().setScale(0);
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("sponsorId", input.sponsorId());
        values.put("source", input.source());
        values.put("sourceKey", input.sourceKey());
        values.put("operatorId", assignment == null ? null : String.valueOf((Object) assignment.get("operatorId")));
        values.put("amount", amount);
        values.put("remaining", amount);
        values.put("voidedAmount", BigDecimal.ZERO);
        values.put("grantedAt", ctx.opTime());
        values.put("expiresAt", expiresAt);
        values.put("certifiedAmount", input.certifiedAmount() == null ? null : input.certifiedAmount().setScale(0));
        // F-M16: recorded once, so that the lot's postings (granted, spent, given back, voided) all follow one rule
        // whatever the parameter says later.
        EntityInstance own = FeeGate.first(ctx, OWN_OPERATOR);
        boolean ownOperator = assignment == null
            || (own != null && String.valueOf(own.id()).equals(String.valueOf((Object) assignment.get("operatorId"))));
        String treatment = GiftDiscountRules.treatmentAtGrant(ctx.get(TREATMENTS, ParamValues.class)
            .find(QbParams.operatorGiftTreatment(input.source()), String.class).orElse(null), ownOperator);
        values.put("treatment", treatment);
        String grantId = String.valueOf(ctx.changes().insert(QbFeeAccount.GRANT, values));
        ctx.put(NEW_ID, grantId);
        ctx.put(NEW_VALUES, values);
        QbWallets.change(ctx, FeeGate.first(ctx, CREDIT_WALLET), QbWallets.FEE_CREDIT, input.sponsorId(), amount, 0,
            BigDecimal.ZERO);
        Map<String, String> party = Map.of(QbLedger.PARTY, input.sponsorId());
        ctx.put(POST_INPUT, new LedgerProcesses.PostInput(ctx.opTime(), GRANTED, input.source(), List.of(
            // A discount: against the allowance (2195), no expense; a lot the operator bears: the promotion (5140).
            new LedgerProcesses.Line(GiftDiscountRules.discount(treatment) ? QbLedger.FEE_CREDIT_ALLOWANCE
                : QbLedger.FEE_CREDIT_PROMOTION, Direction.DEBIT, amount, null, party),
            new LedgerProcesses.Line(QbLedger.FEE_CREDIT, Direction.CREDIT, amount, null, party)),
            QbFeeAccount.GRANT, grantId));
    }

    @SuppressWarnings("unchecked")
    static GrantOutput grantOutput(ProcessContext ctx) {
        if (ctx.contains(NEW_ID)) {
            Map<String, Object> values = (Map<String, Object>) ctx.get(NEW_VALUES);
            return new GrantOutput((String) ctx.get(NEW_ID), true, (BigDecimal) values.get("amount"),
                (Instant) values.get("expiresAt"), (String) values.get("operatorId"),
                ctx.contains(POSTING) ? ctx.get(POSTING, LedgerProcesses.PostOutput.class).transactionId() : null);
        }
        EntityInstance existing = FeeGate.first(ctx, EXISTING);
        return existing == null ? new GrantOutput(null, false, null, null, null, null)
            : new GrantOutput(String.valueOf(existing.id()), false, FeeGate.money(existing.get("amount")),
                (Instant) existing.get("expiresAt"), existing.get("operatorId"), null);
    }

    // ---- the onboarding, confirmed by a lead of the sponsor's operator ------------------------------------------------

    public static ProcessDefinition<OnboardingInput, GrantOutput, ProcessContext> onboarding() {
        return ProcessDefinition.define(ONBOARDING, 1, OnboardingInput.class, GrantOutput.class, ProcessContext.class,
            pb -> {
                pb.description("A lead of the sponsor's operator confirms an approved sponsor's details are complete, "
                        + "which grants them the onboarding platform fee Kudos (once).")
                    .permissions(QbPermissions.FEE_CREDIT_ONBOARDING_CONFIRM)
                    .contextFactory(FeeProcesses::context)
                    .outputMapper(ctx -> ctx.get(GRANTED_NOW, GrantOutput.class));
                CallerChecks.refuseBanned(pb);
                OperatorChecks.member(pb);
                OperatorChecks.ownSponsor(pb, ctx -> onboardingInput(ctx).sponsorId());
                pb.step("Load the switch and the amounts", LoadParams.<ProcessContext>of(ProcessContext::opTime, PARAMS,
                        QbParams.FEE_CREDIT_GRANT_ENABLED, QbParams.FEE_CREDIT_GRANT_BASIC,
                        QbParams.FEE_CREDIT_GRANT_CERTIFIED))
                    .compute("Check the lead and the switch", (metadata, ctx) -> checkConfirmation(ctx))
                    .step("Lock the sponsor's wallet", HoldLock.<ProcessContext>exclusive(
                        ctx -> QbWallets.lockName(QbWallets.SPONSOR, onboardingInput(ctx).sponsorId())))
                    .step("Read the sponsor, their ban and their onboarding lot", QueryEntities.<ProcessContext>all(
                        QueryEntities.query(QbAccounts.defaultDataset(QbAccounts.SPONSOR),
                            ctx -> FeeProcesses.bySponsor("userId", onboardingInput(ctx).sponsorId()), SPONSOR),
                        QueryEntities.query(QbAccounts.defaultDataset(QbAccounts.BAN), ctx -> EntityQuery.builder()
                            .where(new QueryPredicate.In("userId", AccountEditing.uuids(onboardingInput(ctx).sponsorId())))
                            .limit(1).build(), BAN),
                        QueryEntities.query(QbFeeAccount.defaultDataset(QbFeeAccount.GRANT), ctx -> EntityQuery.builder()
                            .where(new QueryPredicate.And(List.of(
                                new QueryPredicate.In("sponsorId", FeeGate.ids(onboardingInput(ctx).sponsorId())),
                                new QueryPredicate.Eq("sourceKey", FeeCreditRules.ONBOARDING_KEY)))).limit(1).build(),
                            EXISTING),
                        // F-M3: verified now (read under the wallet lock, which a verification's top-up takes too).
                        QueryEntities.query(com.jabiz.quizbuks.verification.QbVerifications.DEFAULT_DATASET,
                            ctx -> EntityQuery.builder().where(new QueryPredicate.And(List.of(
                                new QueryPredicate.Eq("sponsorId", onboardingInput(ctx).sponsorId()),
                                new QueryPredicate.Eq("status", com.jabiz.quizbuks.verification.QbVerifications.APPROVED))))
                                .limit(1).build(), VERIFIED)))
                    .compute("Check the sponsor", (metadata, ctx) -> checkSponsor(ctx))
                    .step("Grant the onboarding", CallProcess.<ProcessContext>of(GRANT, 1,
                        ctx -> new GrantInput(onboardingInput(ctx).sponsorId(), QbFeeAccount.ONBOARDING,
                            FeeCreditRules.ONBOARDING_KEY, ctx.get(AMOUNT, BigDecimal.class), null,
                            ctx.contains(CERTIFIED_AMOUNT) ? ctx.get(CERTIFIED_AMOUNT, BigDecimal.class) : null),
                        GRANTED_NOW));
            });
    }

    static void checkConfirmation(ProcessContext ctx) {
        if (!Boolean.TRUE.equals(ctx.get(OperatorChecks.LEAD))) {
            throw new BusinessRuleViolationException(new Violation(null, FeeCodes.FEE_CREDIT_LEAD,
                "Only a lead of the sponsor's operator confirms the sponsor", Map.of()));
        }
        ParamValues params = ctx.get(PARAMS, ParamValues.class);
        if (!Boolean.TRUE.equals(params.get(QbParams.FEE_CREDIT_GRANT_ENABLED, Boolean.class))) {
            throw new BusinessRuleViolationException(new Violation(null, FeeCodes.FEE_CREDIT_OFF,
                "The onboarding platform fee Kudos are switched off", Map.of()));
        }
    }

    /**
     * The onboarding amount (F-M3): the certified one for a Sponsor whose company is verified now, otherwise the basic
     * one (a verification afterwards tops it up, {@link CertifiedTopUps}).
     */
    static void onboardingAmount(ProcessContext ctx) {
        ParamValues params = ctx.get(PARAMS, ParamValues.class);
        boolean certified = FeeGate.first(ctx, VERIFIED) != null;
        BigDecimal amount = FeeCreditRules.onboardingAmount(certified,
                params.get(QbParams.FEE_CREDIT_GRANT_BASIC, BigDecimal.class),
                params.get(QbParams.FEE_CREDIT_GRANT_CERTIFIED, BigDecimal.class))
            .orElseThrow(() -> new BusinessRuleViolationException(new Violation(null, FeeCodes.FEE_PARAMS,
                "The onboarding amount is not a whole positive number of yen", Map.of())));
        ctx.put(AMOUNT, amount);
        // F-M3: what a later verification tops this onboarding up to: the certified amount now (the amount itself
        // when certified now: never topped up). Raising the parameter afterwards tops up nothing granted before.
        // A certified amount that is not whole yen records none (the top-up then takes the parameter when it is due).
        BigDecimal target = certified ? amount : FeeCreditRules.onboardingAmount(true, null,
            params.find(QbParams.FEE_CREDIT_GRANT_CERTIFIED, BigDecimal.class).orElse(null)).orElse(null);
        if (target != null) {
            ctx.put(CERTIFIED_AMOUNT, target);
        }
    }

    static void checkSponsor(ProcessContext ctx) {
        EntityInstance sponsor = FeeGate.first(ctx, SPONSOR);
        EntityInstance ban = FeeGate.first(ctx, BAN);
        if (sponsor == null || !SponsorStatus.APPROVED.equals(sponsor.get("reviewStatus"))
            || BanRules.banned(ban == null ? null : ban.attributes())) {
            throw new BusinessRuleViolationException(new Violation("sponsorId", FeeCodes.FEE_CREDIT_SPONSOR,
                "Only an approved sponsor who is not banned is granted platform fee Kudos", Map.of()));
        }
        if (FeeGate.first(ctx, EXISTING) != null) {
            throw new BusinessRuleViolationException(new Violation("sponsorId", FeeCodes.FEE_CREDIT_GIVEN,
                "The sponsor received their onboarding platform fee Kudos already", Map.of()));
        }
        onboardingAmount(ctx);
    }

    // ---- the expiry -------------------------------------------------------------------------------------------------

    public static ProcessDefinition<GrantRef, FeeProcesses.ItemOutput, ProcessContext> expireItem() {
        return ProcessDefinition.define(EXPIRE_ITEM, 1, GrantRef.class, FeeProcesses.ItemOutput.class,
            ProcessContext.class, pb -> pb
                .description("Voids what is left of an expired lot of platform fee Kudos (the promotion expenses "
                    + "taken back).")
                .permissions(QbPermissions.FEE_SYSTEM)
                .internal()
                .contextFactory(FeeProcesses::context)
                .outputMapper(ctx -> new FeeProcesses.ItemOutput(FeeGate.first(ctx, LOT) == null ? null
                    : FeeGate.first(ctx, LOT).get("sponsorId"), (String) ctx.get(OUTCOME),
                    ctx.get(INPUT, GrantRef.class).grantId()))
                .step("Find the lot", QueryEntities.<ProcessContext>of(QbFeeAccount.defaultDataset(QbFeeAccount.GRANT),
                    ctx -> FeeProcesses.byId("grantId", ctx.get(INPUT, GrantRef.class).grantId()), FOUND))
                .step("Lock the sponsor's wallet", HoldLock.<ProcessContext>exclusive(ctx -> found(ctx) == null ? null
                    : QbWallets.lockName(QbWallets.SPONSOR, found(ctx).get("sponsorId"))))
                .step("Read the lot and the wallet again", QueryEntities.<ProcessContext>all(
                    QueryEntities.query(QbFeeAccount.defaultDataset(QbFeeAccount.GRANT), ctx -> FeeProcesses.byId(
                        "grantId", found(ctx) == null ? null : String.valueOf(found(ctx).id())), LOT),
                    QueryEntities.query(QbWallets.defaultDataset(QbWallets.WALLET), ctx -> QbWallets.query(
                        QbWallets.FEE_CREDIT, found(ctx) == null ? null : found(ctx).get("sponsorId")), CREDIT_WALLET)))
                .compute("Void what is left", (metadata, ctx) -> voidLot(ctx))
                .step("Post the expiry", CallProcess.<ProcessContext>when(ctx -> ctx.contains(POST_INPUT),
                    LedgerProcesses.POST, 1, ctx -> ctx.get(POST_INPUT), POSTING)));
    }

    static void voidLot(ProcessContext ctx) {
        EntityInstance lot = FeeGate.first(ctx, LOT);
        ctx.put(OUTCOME, "NONE");
        if (lot == null) {
            return;
        }
        BigDecimal voided = FeeCreditRules.voidable(FeeGate.money(lot.get("remaining")), (Instant) lot.get("expiresAt"),
            ctx.opTime());
        if (voided.signum() == 0) {
            return;
        }
        String sponsorId = lot.get("sponsorId");
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("remaining", BigDecimal.ZERO);
        // Added to what was voided before: a lot a voided invoice gave back to after it expired is voided again
        // (F-S4b review M3: the promotion's check compares the amount less everything voided).
        values.put("voidedAmount", FeeGate.money(lot.get("voidedAmount")).add(voided));
        values.put("voidedAt", ctx.opTime());
        ctx.changes().update(QbFeeAccount.GRANT, lot.id(), lot.version(), values);
        QbWallets.change(ctx, FeeGate.first(ctx, CREDIT_WALLET), QbWallets.FEE_CREDIT, sponsorId, voided.negate(), 0,
            BigDecimal.ZERO);
        Map<String, String> party = Map.of(QbLedger.PARTY, sponsorId);
        ctx.put(POST_INPUT, new LedgerProcesses.PostInput(ctx.opTime(), VOIDED, lot.get("source"), List.of(
            new LedgerProcesses.Line(QbLedger.FEE_CREDIT, Direction.DEBIT, voided, null, party),
            new LedgerProcesses.Line(GiftDiscounts.against(lot), Direction.CREDIT, voided, null, party)),
            QbFeeAccount.GRANT, String.valueOf(lot.id())));
        ctx.put(OUTCOME, "VOIDED");
    }

    // ---- the reminder -----------------------------------------------------------------------------------------------

    public static ProcessDefinition<SponsorRef, FeeProcesses.ItemOutput, ProcessContext> remindItem() {
        return ProcessDefinition.define(REMIND_ITEM, 1, SponsorRef.class, FeeProcesses.ItemOutput.class,
            ProcessContext.class, pb -> pb
                .description("Tells a sponsor which lots of their platform fee Kudos expire soon: each lot once, a "
                    + "sponsor at most once in 24 hours.")
                .permissions(QbPermissions.FEE_SYSTEM)
                .internal()
                .contextFactory(FeeProcesses::context)
                .outputMapper(ctx -> new FeeProcesses.ItemOutput(sponsorRef(ctx).sponsorId(), (String) ctx.get(OUTCOME),
                    null))
                .step("Load the notice", LoadParams.<ProcessContext>of(ProcessContext::opTime, PARAMS,
                    QbParams.FEE_CREDIT_EXPIRY_NOTICE_DAYS))
                .step("Lock the sponsor's wallet", HoldLock.<ProcessContext>exclusive(
                    ctx -> QbWallets.lockName(QbWallets.SPONSOR, sponsorRef(ctx).sponsorId())))
                .step("Read the open lots, the last reminder and the ban", QueryEntities.<ProcessContext>all(
                    QueryEntities.query(QbFeeAccount.defaultDataset(QbFeeAccount.GRANT), ctx -> EntityQuery.builder()
                        .where(new QueryPredicate.And(List.of(
                            new QueryPredicate.In("sponsorId", FeeGate.ids(sponsorRef(ctx).sponsorId())),
                            new QueryPredicate.Gt("remaining", BigDecimal.ZERO),
                            new QueryPredicate.Gt("expiresAt", ctx.opTime()))))
                        .orderBy("expiresAt", true).limit(MAX_LOTS).build(), LOTS),
                    // F-M9c: granted credit bought into the AI credit expires there too (the AI credit's daily job voids
                    // it): the grants spent from the account, not voided and not told of, are read with what the AI
                    // credit still holds of each.
                    QueryEntities.query(QbFeeAccount.defaultDataset(QbFeeAccount.GRANT), ctx -> EntityQuery.builder()
                        .where(new QueryPredicate.And(List.of(
                            new QueryPredicate.In("sponsorId", FeeGate.ids(sponsorRef(ctx).sponsorId())),
                            new QueryPredicate.Eq("remaining", BigDecimal.ZERO),
                            new QueryPredicate.IsNull("voidedAt"),
                            new QueryPredicate.IsNull("remindedAt"),
                            new QueryPredicate.Gt("expiresAt", ctx.opTime()))))
                        .orderBy("expiresAt", true).limit(MAX_LOTS).build(), SPENT_LOTS),
                    QueryEntities.query(QbFees.defaultDataset(QbPrepayments.PREPAYMENT), ctx -> EntityQuery.builder()
                        .where(new QueryPredicate.And(List.of(
                            new QueryPredicate.Eq("sponsorId", sponsorRef(ctx).sponsorId()),
                            new QueryPredicate.Eq("purpose", QbPrepayments.AI),
                            new QueryPredicate.Eq("status", QbPrepayments.OPEN)))).limit(1).build(), AI_CREDIT),
                    QueryEntities.query(QbFeeAccount.defaultDataset(QbFeeAccount.GRANT), ctx -> EntityQuery.builder()
                        .where(new QueryPredicate.And(List.of(
                            new QueryPredicate.In("sponsorId", FeeGate.ids(sponsorRef(ctx).sponsorId())),
                            new QueryPredicate.IsNotNull("remindedAt"))))
                        .orderBy("remindedAt", false).limit(1).build(), LAST_REMINDED),
                    QueryEntities.query(QbAccounts.defaultDataset(QbAccounts.BAN), ctx -> EntityQuery.builder()
                        .where(new QueryPredicate.In("userId", AccountEditing.uuids(sponsorRef(ctx).sponsorId())))
                        .limit(1).build(), BAN)))
                .step("Read what the AI credit holds by lot", RunTemplate.<ProcessContext>when(
                    FeeCredits::readsAiCredit, Prepayments.HELD_TEMPLATE, ctx -> Map.of("prepaymentId",
                        String.valueOf(FeeGate.first(ctx, AI_CREDIT).id())), AI_HELD))
                .compute("Decide", (metadata, ctx) -> remind(ctx))
                .step("Ask the mail to tell the sponsor", PublishEvent.<ProcessContext>when(
                    ctx -> "REMINDED".equals(ctx.get(OUTCOME)), EXPIRING_EVENT, ctx -> ctx.get(PAYLOAD))));
    }

    /**
     * Whether the AI credit's lots are read (#718 review L1): the open AI credit holds something, and a lot not told of
     * yet may be held in it (one spent from the account, or one with something left in both).
     */
    static boolean readsAiCredit(ProcessContext ctx) {
        EntityInstance credit = FeeGate.first(ctx, AI_CREDIT);
        if (credit == null || FeeGate.money(credit.get("remaining")).signum() <= 0) {
            return false;
        }
        return !FeeGate.list(ctx, SPENT_LOTS).isEmpty()
            || FeeGate.list(ctx, LOTS).stream().anyMatch(lot -> lot.get("remindedAt") == null);
    }

    /** F-M9c: what the AI credit holds of each grant ({@value Prepayments#HELD_TEMPLATE}); none read: nothing. */
    static Map<String, BigDecimal> aiCreditHeldByGrant(ProcessContext ctx) {
        Map<String, BigDecimal> held = new LinkedHashMap<>();
        Object rows = ctx.contains(AI_HELD) ? ctx.get(AI_HELD) : null;
        if (rows instanceof List<?> list) {
            for (Object row : list) {
                @SuppressWarnings("unchecked")
                Map<String, Object> lot = (Map<String, Object>) row;
                if (QbFeeAccount.FEE_CREDIT.equals(lot.get("subAccount")) && lot.get("lotId") != null) {
                    held.merge(String.valueOf(lot.get("lotId")), FeeGate.money(lot.get("amount")), BigDecimal::add);
                }
            }
        }
        return held;
    }

    static void remind(ProcessContext ctx) {
        ctx.put(OUTCOME, "NONE");
        // F-M15 a0: a banned sponsor is not told, and no lot is marked told (after an unban they are, if still due).
        EntityInstance ban = FeeGate.first(ctx, BAN);
        if (BanRules.banned(ban == null ? null : ban.attributes())) {
            ctx.put(OUTCOME, "BANNED");
            return;
        }
        EntityInstance last = FeeGate.first(ctx, LAST_REMINDED);
        if (!FeeCreditRules.reminderAllowed(last == null ? null : (Instant) last.get("remindedAt"), ctx.opTime())) {
            return;
        }
        BigDecimal noticeDays = ctx.get(PARAMS, ParamValues.class).get(QbParams.FEE_CREDIT_EXPIRY_NOTICE_DAYS,
            BigDecimal.class);
        Map<String, BigDecimal> inAiCredit = aiCreditHeldByGrant(ctx);
        List<EntityInstance> lots = new ArrayList<>(FeeGate.list(ctx, LOTS));
        lots.addAll(FeeGate.list(ctx, SPENT_LOTS));
        lots.sort(java.util.Comparator.comparing(lot -> (Instant) lot.get("expiresAt")));
        List<EntityInstance> due = new ArrayList<>();
        BigDecimal amount = BigDecimal.ZERO;
        BigDecimal amountInAiCredit = BigDecimal.ZERO;
        for (EntityInstance lot : lots) {
            // What is left of the grant: in the account, and (F-M9c) in the AI credit. The amounts are as read now, under
            // the wallet lock; fees and requests may still take from them before they expire (#718 review L2).
            BigDecimal held = inAiCredit.getOrDefault(String.valueOf(lot.id()), BigDecimal.ZERO);
            BigDecimal left = FeeGate.money(lot.get("remaining")).add(held);
            if (FeeCreditRules.remindable(left, (Instant) lot.get("expiresAt"), (Instant) lot.get("remindedAt"),
                ctx.opTime(), noticeDays)) {
                due.add(lot);
                amount = amount.add(left);
                amountInAiCredit = amountInAiCredit.add(held);
            }
        }
        if (due.isEmpty()) {
            return;
        }
        for (EntityInstance lot : due) {
            ctx.changes().update(QbFeeAccount.GRANT, lot.id(), lot.version(), Map.of("remindedAt", ctx.opTime()));
        }
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("sponsorId", sponsorRef(ctx).sponsorId());
        payload.put("amount", amount.setScale(0).toPlainString());
        payload.put("count", due.size());
        payload.put("inAiCredit", amountInAiCredit.setScale(0).toPlainString());
        // The lots are read the earliest to expire first.
        payload.put("expiresAt", String.valueOf((Object) due.getFirst().get("expiresAt")));
        ctx.put(PAYLOAD, payload);
        ctx.put(OUTCOME, "REMINDED");
    }

    // ---- shared -----------------------------------------------------------------------------------------------------

    private static EntityInstance found(ProcessContext ctx) {
        return FeeGate.first(ctx, FOUND);
    }

    static GrantInput grantInput(ProcessContext ctx) {
        return ctx.get(INPUT, GrantInput.class);
    }

    static OnboardingInput onboardingInput(ProcessContext ctx) {
        return ctx.get(INPUT, OnboardingInput.class);
    }

    static SponsorRef sponsorRef(ProcessContext ctx) {
        return ctx.get(INPUT, SponsorRef.class);
    }
}
