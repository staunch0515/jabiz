package com.jabiz.quizbuks.fee;

import com.jabiz.param.ParamValues;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.identity.AccountEditing;
import com.jabiz.quizbuks.identity.BanRules;
import com.jabiz.quizbuks.identity.QbAccounts;
import com.jabiz.quizbuks.identity.SponsorStatus;
import com.jabiz.quizbuks.play.BecomeSponsorPass;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.quizbuks.wallet.QbWallets;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.process.steps.CallProcess;
import com.jabiz.runtime.process.steps.HoldLock;
import com.jabiz.runtime.process.steps.LoadParams;
import com.jabiz.runtime.process.steps.QueryEntities;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

/**
 * Q124 (decision 4, docs/quizbuks/plans/Q124-become-sponsor-push.md): the first pass of the gate quiz of becoming a
 * Sponsor earns the onboarding platform fee Kudos, registered at the pass and granted once the onboarding is approved.
 * Nothing is stored at the pass: the attempt that passed is the record, and the grant reads the switch
 * {@code qb.fee-credit.grant.enabled} and the amount {@code qb.fee-credit.grant.basic} <b>as they were at the pass</b>
 * (its {@code submittedAt}), so the amount the pass page showed is the amount granted (frozen; a change of the
 * parameters afterwards does not reach it).
 *
 * <p>{@value #SETTLE} ({@code internal()}, the Sponsor's wallet lock) runs for {@value #DUE_EVENT}, which the
 * onboarding's approval publishes. It grants through {@link FeeCredits#GRANT} with the source {@code ONBOARDING} and
 * the key {@link FeeCreditRules#ONBOARDING_KEY}: the same lot the operator's lead confirms by hand
 * ({@code QB_FEE_CREDIT_ONBOARDING}), so a Sponsor gets it at most once (the coordinator, 2026-12-13). Nothing is
 * granted without a pass, when the switch was off at the pass, to a Sponsor not approved or banned, or when the lot
 * exists (a second run gives nothing).
 */
public final class GatePassGrants {

    public static final String SETTLE = "QB_BECOME_SPONSOR_GRANT";
    /** The daily catch-up of what the approval's event missed (a ban lifted since, a failed delivery). */
    public static final String RETRY_JOB = "qb.become-sponsor-grant-retry";
    public static final String RETRY_CRON = "0 41 3 * * *";
    public static final String DUE_TEMPLATE = "qb.system.become-sponsor-grants-due";
    /** A Sponsor's onboarding was approved: {@code sponsorId}. */
    public static final String DUE_EVENT = "qb.become-sponsor.grant-due";
    public static final String DUE_CONSUMER = "qb.become-sponsor-grant-due";

    static final String PARAMS = "params";
    static final String ONBOARDING = "onboarding";
    static final String BAN = "ban";
    static final String EXISTING = "existing";
    static final String AMOUNT = "amount";
    static final String OUTCOME = "outcome";
    static final String DONE = "done";

    private GatePassGrants() {}

    public static ProcessDefinition<FeeCredits.SponsorRef, FeeProcesses.ItemOutput, ProcessContext> settle() {
        return ProcessDefinition.define(SETTLE, 1, FeeCredits.SponsorRef.class, FeeProcesses.ItemOutput.class,
            ProcessContext.class, pb -> {
                pb.description("Grants an approved Sponsor the onboarding platform fee Kudos their pass of the gate "
                        + "quiz earned, at the amount in effect when they passed (once).")
                    .permissions(QbPermissions.FEE_SYSTEM)
                    .internal()
                    .contextFactory(FeeProcesses::context)
                    .outputMapper(ctx -> new FeeProcesses.ItemOutput(sponsorId(ctx),
                        ctx.contains(OUTCOME) ? (String) ctx.get(OUTCOME) : "NONE", null))
                    .step("Lock the Sponsor's wallet", HoldLock.<ProcessContext>exclusive(
                        ctx -> QbWallets.lockName(QbWallets.SPONSOR, sponsorId(ctx))))
                    .step("Read the Sponsor's onboarding, ban and onboarding lot", QueryEntities.<ProcessContext>all(
                        QueryEntities.query(QbAccounts.defaultDataset(QbAccounts.SPONSOR), ctx -> EntityQuery
                            .builder().where(new QueryPredicate.Eq("userId", sponsorId(ctx))).limit(1).build(),
                            ONBOARDING),
                        QueryEntities.query(QbAccounts.defaultDataset(QbAccounts.BAN), ctx -> EntityQuery.builder()
                            .where(new QueryPredicate.In("userId", AccountEditing.uuids(sponsorId(ctx)))).limit(1)
                            .build(), BAN),
                        QueryEntities.query(QbFeeAccount.defaultDataset(QbFeeAccount.GRANT), ctx -> EntityQuery
                            .builder().where(new QueryPredicate.And(List.of(
                                new QueryPredicate.In("sponsorId", FeeGate.ids(sponsorId(ctx))),
                                new QueryPredicate.Eq("sourceKey", FeeCreditRules.ONBOARDING_KEY)))).limit(1).build(),
                            EXISTING)));
                BecomeSponsorPass.load(pb, GatePassGrants::sponsorId, ctx -> FeeGate.first(ctx, EXISTING) == null);
                pb.step("Load the switch and the amount at the pass", LoadParams.<ProcessContext>optional(
                        GatePassGrants::passedAt, PARAMS, QbParams.FEE_CREDIT_GRANT_ENABLED,
                        QbParams.FEE_CREDIT_GRANT_BASIC, QbParams.FEE_CREDIT_GRANT_CERTIFIED))
                    .compute("Know what is due", (metadata, ctx) -> due(ctx))
                    .step("Grant the onboarding", CallProcess.<ProcessContext>when(ctx -> ctx.contains(AMOUNT),
                        FeeCredits.GRANT, 1, ctx -> new FeeCredits.GrantInput(sponsorId(ctx), QbFeeAccount.ONBOARDING,
                            FeeCreditRules.ONBOARDING_KEY, ctx.get(AMOUNT, BigDecimal.class), null,
                            certifiedTarget(ctx)), DONE));
            });
    }

    static void due(ProcessContext ctx) {
        EntityInstance onboarding = FeeGate.first(ctx, ONBOARDING);
        EntityInstance ban = FeeGate.first(ctx, BAN);
        if (FeeGate.first(ctx, EXISTING) != null) {
            ctx.put(OUTCOME, "GIVEN");
            return;
        }
        if (BecomeSponsorPass.passed(ctx) == null) {
            ctx.put(OUTCOME, "NO_PASS");
            return;
        }
        if (onboarding == null || !SponsorStatus.APPROVED.equals(onboarding.get("reviewStatus"))
            || BanRules.banned(ban == null ? null : ban.attributes())) {
            ctx.put(OUTCOME, "NOT_APPROVED");
            return;
        }
        BigDecimal amount = amountAtPass(ctx.get(PARAMS, ParamValues.class));
        if (amount == null) {
            ctx.put(OUTCOME, "OFF");
            return;
        }
        ctx.put(AMOUNT, amount);
        ctx.put(OUTCOME, "GRANTED");
    }

    /**
     * The amount a pass earned: the basic onboarding amount while the switch was on at the pass; null when it was off
     * or the amount was not a whole positive number of yen. The pages show the same ({@code qb.app.become-sponsor},
     * {@code qb.sponsor.apply-gate}).
     */
    public static BigDecimal amountAtPass(ParamValues params) {
        if (params == null || !Boolean.TRUE.equals(params.find(QbParams.FEE_CREDIT_GRANT_ENABLED, Boolean.class)
            .orElse(null))) {
            return null;
        }
        return FeeCreditRules.onboardingAmount(false,
            params.find(QbParams.FEE_CREDIT_GRANT_BASIC, BigDecimal.class).orElse(null), null).orElse(null);
    }

    /** F-M3: what a later verification tops the lot up to, the certified amount at the pass (none when not whole). */
    private static BigDecimal certifiedTarget(ProcessContext ctx) {
        ParamValues params = ctx.get(PARAMS, ParamValues.class);
        return FeeCreditRules.onboardingAmount(true, null,
            params.find(QbParams.FEE_CREDIT_GRANT_CERTIFIED, BigDecimal.class).orElse(null)).orElse(null);
    }

    private static Instant passedAt(ProcessContext ctx) {
        EntityInstance passed = BecomeSponsorPass.passed(ctx);
        Object at = passed == null ? null : passed.get("submittedAt");
        return at instanceof Instant instant ? instant : ctx.opTime();
    }

    private static String sponsorId(ProcessContext ctx) {
        return ctx.get(FeeCredits.INPUT, FeeCredits.SponsorRef.class).sponsorId();
    }
}
