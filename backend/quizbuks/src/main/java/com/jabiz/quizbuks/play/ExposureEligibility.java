package com.jabiz.quizbuks.play;

import com.jabiz.param.ParamValues;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.audience.AudienceRows;
import com.jabiz.quizbuks.block.BlockStart;
import com.jabiz.quizbuks.exposure.ExposureProcesses;
import com.jabiz.quizbuks.exposure.ExposureProcesses.Eligibility;
import com.jabiz.quizbuks.exposure.ExposureProcesses.EligibilityRef;
import com.jabiz.quizbuks.exposure.ExposureRules;
import com.jabiz.quizbuks.invitation.Invitations;
import com.jabiz.quizbuks.publishing.PublisherKind;
import com.jabiz.quizbuks.region.RegionStart;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.process.steps.LoadParams;
import com.jabiz.runtime.process.steps.QueryEntities;

import java.math.BigDecimal;
import java.time.Instant;

/**
 * {@value #ELIGIBLE} (the requester, 2026-12-28): whether the caller's watching of a publication's shared video may
 * count as an exposure, asked by {@code QB_EXPOSURE_REPORT} for each publication of its batch whose exposure would
 * otherwise count (the Sponsor pays for each one). It reads again, for the card as it is now, the very definitions a
 * start and {@link VideoViews} use: the invitation or the regions, the conditions and the caller's profile
 * ({@link AudienceRows#matches}), the caller's blocks ({@link BlockStart#blocked}) and a foreign video from mainland
 * China ({@link RegionStart#keptOut}); and it finds the caller's attempt: someone who answered it before the video
 * was watched is shown the publication no more (the home leaves it out), so their watching counts no more either.
 *
 * <p>The App sends its reports in batches, up to {@code qb.exposure.report.interval-sec} after the watching: an
 * attempt that ended within that time of the report is taken as coming after the video (watched on the start page,
 * then answered), so the exposure that led to it is not lost.
 *
 * <p>A sub-process only: it writes nothing, takes no lock and answers for the caller alone. A publication that is none
 * the App lists (none, a shop's, a Sponsors' challenge) is not eligible.
 */
public final class ExposureEligibility {

    public static final String ELIGIBLE = ExposureProcesses.ELIGIBLE;

    static final String INPUT = "input";
    static final String OUTPUT = "output";
    static final String PARAMS = "eligibilityParams";
    static final String CARD = "card";
    static final String CONDITIONS = "conditions";
    static final String ATTRIBUTES = "attributes";
    static final String ATTEMPT = "attempt";

    private ExposureEligibility() {}

    public static ProcessDefinition<EligibilityRef, Eligibility, ProcessContext> eligible() {
        return ProcessDefinition.define(ELIGIBLE, 1, EligibilityRef.class, Eligibility.class, ProcessContext.class,
            pb -> pb
                .description("Tells whether the caller's watching of a publication's shared video may count as an "
                    + "exposure: they may see the publication and have not answered it.")
                .permissions(QbPermissions.PLAY)
                .subProcessOnly()
                .contextFactory((start, input) -> {
                    ProcessContext ctx = new ProcessContext(start);
                    ctx.put(INPUT, input);
                    return ctx;
                })
                .outputMapper(ctx -> ctx.get(OUTPUT, Eligibility.class))
                .step("Load the report's interval", LoadParams.<ProcessContext>optional(ProcessContext::opTime,
                    PARAMS, QbParams.EXPOSURE_REPORT_INTERVAL))
                .step("Load the card, the conditions, the caller's profile and their attempt",
                    QueryEntities.<ProcessContext>all(
                        PlaySteps.card(ctx -> input(ctx).publicationId(), CARD),
                        AudienceRows.conditions(ctx -> input(ctx).publicationId(), CONDITIONS),
                        AudienceRows.callers(ATTRIBUTES),
                        BlockStart.any(),
                        // The taker's own attempts only (the view), one a publication (qb_attempt_once).
                        QueryEntities.query(QbPlay.TAKER_ATTEMPTS, ctx -> EntityQuery.builder()
                            .where(new QueryPredicate.Eq("publicationId", input(ctx).publicationId().toString()))
                            .limit(1).build(), ATTEMPT)))
                // What the derived criteria read, only when the conditions name one (no statement otherwise).
                .steps(b -> AudienceRows.loadDerived(b, CONDITIONS))
                .steps(b -> PlaySteps.loadRegions(b, ctx -> ctx.request().actorId()))
                .steps(b -> Invitations.loadForTaker(b,
                    ctx -> listed(ctx) && PlaySteps.invited(PlaySteps.first(ctx, CARD))
                        ? input(ctx).publicationId() : null))
                .steps(b -> BlockStart.load(b, ctx -> PlaySteps.first(ctx, CARD), ExposureEligibility::listed))
                .steps(b -> RegionStart.load(b, ctx -> PlaySteps.first(ctx, CARD), ExposureEligibility::listed))
                .compute("Decide", (metadata, ctx) -> ctx.put(OUTPUT, new Eligibility(
                    input(ctx).publicationId().toString(), listed(ctx)
                        && VideoViews.visible(ctx, PlaySteps.first(ctx, CARD), CONDITIONS, ATTRIBUTES,
                            input(ctx).publicationId())
                        && !answered(PlaySteps.first(ctx, ATTEMPT), ctx.opTime(), interval(ctx))))));
    }

    private static EligibilityRef input(ProcessContext ctx) {
        return ctx.get(INPUT, EligibilityRef.class);
    }

    /** Whether the card read is one the App lists to takers: a Sponsor's, no Sponsors' challenge. */
    static boolean listed(ProcessContext ctx) {
        EntityInstance card = PlaySteps.first(ctx, CARD);
        return card != null && PublisherKind.sponsor(card.get("publisherKind"))
            && !Boolean.TRUE.equals(card.get("forSponsors"));
    }

    static int interval(ProcessContext ctx) {
        return ExposureRules.reportIntervalSec(ctx.contains(PARAMS) ? ctx.get(PARAMS, ParamValues.class)
            .find(QbParams.EXPOSURE_REPORT_INTERVAL, BigDecimal.class).map(BigDecimal::intValue).orElse(null)
            : null);
    }

    /**
     * Whether the caller answered the publication before the video could have been watched: an attempt of theirs that
     * is over (submitted or run out) and ended more than a report's interval ago. One in progress is no answer yet,
     * nor is a round not passed of a quiz that can be taken again.
     */
    static boolean answered(EntityInstance attempt, Instant now, int intervalSec) {
        if (attempt == null || AttemptStatus.IN_PROGRESS.equals(PlaySteps.text(attempt.get("status")))) {
            return false;
        }
        // A round of a quiz that can be taken again, not passed: the home still lists it (qb.app.feed), no answer yet.
        if (attempt.get("round") != null && !Boolean.TRUE.equals(attempt.get("passed"))) {
            return false;
        }
        Instant ended = PlaySteps.instant(attempt.get("submittedAt"));
        if (ended == null) {
            ended = PlaySteps.instant(attempt.get("deadline"));
        }
        return ended == null || !ended.isAfter(now.minusSeconds(intervalSec));
    }

}
