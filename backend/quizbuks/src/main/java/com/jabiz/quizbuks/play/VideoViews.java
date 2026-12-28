package com.jabiz.quizbuks.play;

import com.jabiz.param.ParamValues;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.audience.AudienceRows;
import com.jabiz.quizbuks.block.BlockStart;
import com.jabiz.quizbuks.country.Regions;
import com.jabiz.quizbuks.exposure.ExposureRules;
import com.jabiz.quizbuks.identity.CallerChecks;
import com.jabiz.quizbuks.invitation.InvitationStatus;
import com.jabiz.quizbuks.invitation.Invitations;
import com.jabiz.quizbuks.invitation.QbInvitations;
import com.jabiz.quizbuks.publishing.PublicationForm;
import com.jabiz.quizbuks.publishing.PublicationRules;
import com.jabiz.quizbuks.publishing.PublisherKind;
import com.jabiz.quizbuks.publishing.QbPublications;
import com.jabiz.quizbuks.region.RegionStart;
import com.jabiz.quizbuks.reward.QbRewards;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.quizbuks.videoview.QbVideoViews;
import com.jabiz.quizbuks.videoview.VideoViewRules;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.EntityNotFoundException;
import com.jabiz.runtime.process.steps.HoldLock;
import com.jabiz.runtime.process.steps.LoadParams;
import com.jabiz.runtime.process.steps.QueryEntities;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/**
 * {@value #REPORT} (Q127, docs/quizbuks/plans/impl/Q127.md §4.2): the App says the caller watched a video publication.
 * What counts is decided by {@link VideoViewRules#decide} on the card as it is now, and "who may see it" by the very
 * definitions a start uses, read again here: the invitation or the regions, the conditions and the caller's profile
 * ({@link AudienceRows#matches}), the caller's blocks ({@link BlockStart#blocked}) and a foreign video from mainland
 * China ({@link RegionStart#keptOut}). Counted: one {@code QbVideoView} row (once a taker and publication, the unique
 * index), and an invited taker's invitation becomes {@code VIEWED}. Anything else writes nothing and says why.
 *
 * <p>Anyone who answers ({@code qb.play}) reports, with a verified address. It takes the caller's own lock
 * ({@link QbVideoViews#lockName}) only, never a publication's, start or wallet lock: counting stays out of the way of
 * everything else, and the minute's job ends a publication whose viewers reached its plan. A publication that is none
 * the App lists (none, a shop's, a Sponsors' challenge) is 404. Rate-limited in {@code jabiz.process.rate-limits}.
 */
public final class VideoViews {

    public static final String REPORT = "QB_VIDEO_VIEW_REPORT";

    static final String INPUT = "input";
    static final String OUTPUT = "output";
    static final String PARAMS = "viewParams";
    static final String CARD = "card";
    static final String STAFF = "staff";
    static final String CONDITIONS = "conditions";
    static final String ATTRIBUTES = "attributes";
    static final String MINE = "mine";
    static final String TODAY = "today";

    /**
     * @param surface where: {@code MODE} (the full-screen video mode) or {@code PAGE} (the video's own page); another
     *                place does not count
     * @param seconds the seconds watched without a break
     * @param timer   how they were timed: {@code PLAYER} or {@code SCREEN}
     */
    public record ReportInput(@NotNull UUID publicationId, @NotNull @Size(max = 10) String surface,
        @NotNull @Min(0) @Max(VideoViewRules.MAX_REPORTED_SEC) Integer seconds,
        @Pattern(regexp = "PLAYER|SCREEN") String timer) {}

    /** @param outcome one of {@link VideoViewRules#OUTCOMES}; {@code viewedAt}: when it counted (now or before) */
    public record ReportOutput(String outcome, Instant viewedAt) {}

    private VideoViews() {}

    /** @param zone the zone whose days the daily cap counts ({@code jabiz.fiscal-year-zone}) */
    public static ProcessDefinition<ReportInput, ReportOutput, ProcessContext> report(ZoneId zone) {
        return ProcessDefinition.define(REPORT, 1, ReportInput.class, ReportOutput.class, ProcessContext.class,
            pb -> pb
                .description("Records that the caller watched a video publication, once.")
                .permissions(QbPermissions.PLAY)
                .requiresVerifiedEmail()
                .contextFactory((start, input) -> {
                    ProcessContext ctx = new ProcessContext(start);
                    ctx.put(INPUT, input);
                    return ctx;
                })
                .outputMapper(ctx -> ctx.get(OUTPUT, ReportOutput.class))
                // What a banned taker's App reports would be charged to a Sponsor: refused before anything else.
                .steps(CallerChecks::refuseBanned)
                .step("Load the parameters", LoadParams.<ProcessContext>optional(ProcessContext::opTime, PARAMS,
                    QbParams.EXPOSURE_SECONDS, QbParams.VIDEO_VIEW_DAILY_CAP))
                .step("Load the card, the caller's place on a staff, the conditions and the caller's profile",
                    QueryEntities.<ProcessContext>all(
                        PlaySteps.card(ctx -> input(ctx).publicationId(), CARD),
                        QueryEntities.query(QbRewards.defaultDataset(QbRewards.STAFF),
                            ctx -> EntityQuery.builder().where(new QueryPredicate.Eq("userId",
                                ctx.request().actorId())).limit(QbRewards.MAX_STAFF).build(), STAFF),
                        AudienceRows.conditions(ctx -> input(ctx).publicationId(), CONDITIONS),
                        AudienceRows.callers(ATTRIBUTES),
                        BlockStart.any()))
                .compute("Find the video publication", (metadata, ctx) -> {
                    EntityInstance card = PlaySteps.first(ctx, CARD);
                    // As a publication's page: a shop's publication or a Sponsors' challenge is no App taker's.
                    if (card == null || !PublisherKind.sponsor(card.get("publisherKind"))
                        || Boolean.TRUE.equals(card.get("forSponsors"))) {
                        throw new EntityNotFoundException(QbPublications.PUBLICATION + " "
                            + input(ctx).publicationId() + " not found");
                    }
                })
                // What the derived criteria read, only when the conditions name one (no statement otherwise).
                .steps(b -> AudienceRows.loadDerived(b, CONDITIONS))
                .steps(b -> PlaySteps.loadRegions(b, ctx -> ctx.request().actorId()))
                .steps(b -> Invitations.loadForTaker(b,
                    ctx -> video(ctx) && PlaySteps.invited(PlaySteps.first(ctx, CARD))
                        ? input(ctx).publicationId() : null))
                .steps(b -> BlockStart.load(b, ctx -> PlaySteps.first(ctx, CARD), VideoViews::video))
                .steps(b -> RegionStart.load(b, ctx -> PlaySteps.first(ctx, CARD), VideoViews::video))
                .step("Take the caller's turn", HoldLock.<ProcessContext>exclusive(
                    ctx -> QbVideoViews.lockName(ctx.request().actorId())))
                .step("Load the caller's row and today's", QueryEntities.<ProcessContext>all(
                    QueryEntities.query(QbVideoViews.DEFAULT_DATASET, ctx -> EntityQuery.builder()
                        .where(new QueryPredicate.And(List.of(
                            new QueryPredicate.Eq("publicationId", input(ctx).publicationId().toString()),
                            new QueryPredicate.Eq("userId", ctx.request().actorId()))))
                        .limit(1).build(), MINE),
                    // Only with a daily cap (none: the query names no user and sends nothing back).
                    QueryEntities.query(QbVideoViews.DEFAULT_DATASET, ctx -> EntityQuery.builder()
                        .where(new QueryPredicate.And(List.of(
                            new QueryPredicate.In("userId", cap(ctx) > 0
                                ? new ArrayList<>(List.of(ctx.request().actorId())) : new ArrayList<>()),
                            new QueryPredicate.Gte("viewedAt", dayStart(ctx.opTime(), zone)),
                            new QueryPredicate.Lt("viewedAt", dayEnd(ctx.opTime(), zone)))))
                        .limit(cap(ctx) + 1).build(), TODAY)))
                .compute("Record the view", (metadata, ctx) -> record(ctx)));
    }

    private static ReportInput input(ProcessContext ctx) {
        return ctx.get(INPUT, ReportInput.class);
    }

    /** Whether the card read is a video publication: only then is anything more read. */
    static boolean video(ProcessContext ctx) {
        return PublicationForm.videoCard(PlaySteps.first(ctx, CARD));
    }

    static Instant dayStart(Instant at, ZoneId zone) {
        return at.atZone(zone).toLocalDate().atStartOfDay(zone).toInstant();
    }

    static Instant dayEnd(Instant at, ZoneId zone) {
        return at.atZone(zone).toLocalDate().plusDays(1).atStartOfDay(zone).toInstant();
    }

    static int cap(ProcessContext ctx) {
        return VideoViewRules.dailyCap(param(ctx, QbParams.VIDEO_VIEW_DAILY_CAP));
    }

    private static Integer param(ProcessContext ctx, String key) {
        return ctx.contains(PARAMS) ? ctx.get(PARAMS, ParamValues.class).find(key, BigDecimal.class)
            .map(BigDecimal::intValue).orElse(null) : null;
    }

    /**
     * Whether the caller is among those who may see the card, as a start decides it: invited, or of a region it aims
     * at and meeting its conditions; not having blocked it; not kept from its foreign video.
     */
    static boolean visible(ProcessContext ctx, EntityInstance card) {
        return visible(ctx, card, CONDITIONS, ATTRIBUTES, input(ctx).publicationId());
    }

    /** The same over what another process read under its own keys ({@link ExposureEligibility}). */
    static boolean visible(ProcessContext ctx, EntityInstance card, String conditions, String attributes,
        Object publicationId) {
        boolean aimedAt = PlaySteps.invited(card) ? Invitations.mine(ctx) != null
            : Regions.overlaps(PlaySteps.userRegions(ctx), card.get("regions"))
                && AudienceRows.matches(PlaySteps.list(ctx, conditions), PlaySteps.list(ctx, attributes),
                    AudienceRows.derived(ctx), ctx.opTime());
        return aimedAt && !BlockStart.blocked(ctx, card) && !RegionStart.keptOut(ctx, card, publicationId);
    }

    static void record(ProcessContext ctx) {
        ReportInput input = input(ctx);
        EntityInstance card = PlaySteps.first(ctx, CARD);
        String caller = ctx.request().actorId();
        Instant now = ctx.opTime();
        Object duration = card.get("videoDurationSec");
        VideoViewRules.Card rules = new VideoViewRules.Card(PlaySteps.text(card.get(PublisherKind.ID_FIELD)),
            PublicationForm.videoCard(card),
            PublicationRules.acceptsNewAttempts(PlaySteps.text(card.get("status")),
                PlaySteps.instant(card.get("startAt")), PlaySteps.instant(card.get("endAt")), now),
            duration instanceof Number n ? n.intValue() : null);
        List<String> staffOf = PlaySteps.list(ctx, STAFF).stream().map(row -> PlaySteps.text(row.get("sponsorId")))
            .filter(Objects::nonNull).toList();
        EntityInstance mine = PlaySteps.first(ctx, MINE);
        String outcome = VideoViewRules.decide(rules, caller, staffOf, rules.video() && visible(ctx, card),
            input.surface(), input.seconds(), ExposureRules.seconds(param(ctx, QbParams.EXPOSURE_SECONDS)),
            mine != null, PlaySteps.list(ctx, TODAY).size(), cap(ctx));
        Instant viewedAt = mine == null ? null : PlaySteps.instant(mine.get("viewedAt"));
        if (VideoViewRules.COUNTED.equals(outcome)) {
            Map<String, Object> values = new LinkedHashMap<>();
            values.put("publicationId", input.publicationId().toString());
            values.put("userId", caller);
            values.put("publisherId", card.get(PublisherKind.ID_FIELD));
            values.put("viewedAt", now);
            values.put("surface", input.surface());
            values.put("countedSec", BigDecimal.valueOf(input.seconds()));
            values.put("timer", input.timer());
            values.put("createdAt", now);
            ctx.changes().insert(QbVideoViews.VIEW, values);
            viewedAt = now;
            // An invited taker's invitation says so (and is claimed for their account, as a start claims it).
            EntityInstance invitation = PlaySteps.invited(card) ? Invitations.mine(ctx) : null;
            if (invitation != null) {
                Map<String, Object> changed = new LinkedHashMap<>(Invitations.claim(ctx, invitation));
                changed.put("status", InvitationStatus.VIEWED);
                ctx.changes().update(QbInvitations.INVITATION, invitation.id(), invitation.version(), changed);
            }
        }
        ctx.put(OUTPUT, new ReportOutput(outcome, viewedAt));
    }
}
