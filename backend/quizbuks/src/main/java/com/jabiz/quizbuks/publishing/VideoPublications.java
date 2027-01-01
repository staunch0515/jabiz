package com.jabiz.quizbuks.publishing;

import com.jabiz.entity.Violation;
import com.jabiz.i18n.MessageCatalog;
import com.jabiz.param.ParamValues;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.asset.AssetKind;
import com.jabiz.quizbuks.asset.AssetUses;
import com.jabiz.quizbuks.asset.QbAssets;
import com.jabiz.quizbuks.content.ContentLanguages;
import com.jabiz.quizbuks.content.ForeignVideos;
import com.jabiz.quizbuks.content.QbContent;
import com.jabiz.quizbuks.content.VideoEmbeds;
import com.jabiz.quizbuks.country.Regions;
import com.jabiz.quizbuks.identity.CallerChecks;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.EntityNotFoundException;
import com.jabiz.runtime.process.steps.HoldLock;
import com.jabiz.runtime.process.steps.LoadParams;
import com.jabiz.runtime.process.steps.QueryEntities;
import com.jabiz.runtime.process.steps.RunTemplate;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

import static com.jabiz.quizbuks.publishing.PublicationEditing.FOUND;
import static com.jabiz.quizbuks.publishing.PublicationEditing.INPUT;
import static com.jabiz.quizbuks.publishing.PublicationEditing.OUTPUT;
import static com.jabiz.quizbuks.publishing.PublicationEditing.PUB_ID;
import static com.jabiz.quizbuks.publishing.PublicationEditing.first;
import static com.jabiz.quizbuks.publishing.PublicationEditing.instant;
import static com.jabiz.quizbuks.publishing.PublicationEditing.list;
import static com.jabiz.quizbuks.publishing.PublicationEditing.number;
import static com.jabiz.quizbuks.publishing.PublicationEditing.uuid;

/**
 * Video publications (Q127, docs/quizbuks/plans/impl/Q127.md; the requester 2026-12-26): one video from the sponsor's
 * library and its title in up to three languages, with no questions and no reward. A publication as the others
 * ({@link PublicationForm#VIDEO}): the same review, pause, audience, invitations and prepayments; what differs is here.
 * <ul>
 *   <li>{@value #SAVE}: creates or changes the draft, the whole of it each time. The title in the first language
 *       written is its {@code name} and that language its base; the other languages' titles and the leads are its
 *       translations. The video is copied from the asset picked (the link, its length; vertical when it is a Shorts
 *       link) and the use recorded ({@code QbAssetUse}, {@code PUBLICATION_VIDEO}). It has no version, no tiers, no
 *       entry fee and the reward method {@link RewardMethod#NONE}. Answers with every problem a submission would be
 *       refused for ({@link VideoReadiness}).</li>
 *   <li>Submitted by {@code QB_PUBLICATION_SUBMIT} as any publication ({@link #submitProblems}); as it goes on its
 *       start is written as that moment and its end as the one it gave, else {@link PublishingLimits#MAX_RUNNING}
 *       later ({@link PublicationEditing#goingOn}), and its card is {@link #card}: kind {@code VIDEO}, no version,
 *       zeros where a quiz has its scores, the planned viewers.</li>
 *   <li>{@value #END}: the sponsor ends their own video publication that is on or paused, for good (end reason
 *       {@code PUBLISHER}); a quiz's publication has no such button.</li>
 *   <li>{@value #VIEWS_END}: one item of the minute's job {@code qb.video-ends}, as the system: ends a video
 *       publication whose viewers reached the plan (end reason {@code VIEWS}), under its locks, the count read again
 *       there. What was watched between the last viewer planned and the end is recorded and not charged.</li>
 * </ul>
 * A process of quizzes asked of a video publication is refused ({@link PublicationForm#refuseVideo}), and these of a
 * quiz's ({@link PublicationForm#refuseQuiz}).
 */
public final class VideoPublications {

    public static final String SAVE = "QB_VIDEO_PUBLICATION_SAVE";
    public static final String END = "QB_PUBLICATION_END";
    public static final String VIEWS_END = "QB_PUBLICATION_VIEWS_END";
    /** The items of the job: video publications on whose viewers reached the plan (also read under the locks). */
    public static final String ENDS_TEMPLATE = "qb.system.video-ends";
    public static final String ENDS_JOB = "qb.video-ends";
    /** The translated field of the one line under the title. */
    public static final String LEAD = "lead";

    static final String PARAMS = "videoParams";
    static final String REACHED = "viewsReached";

    /**
     * The whole draft.
     *
     * @param publicationId the draft changed; none: a new one
     * @param baseRevision  the revision the caller saw (422 {@code QB_PUBLICATION_CHANGED} when it is another)
     * @param assetId       the caller's video link in the library to copy; none: the video copied before stays
     * @param titles        the title by language, at least one
     * @param leads         the one line under it by language, only where there is a title
     * @param regions       the regions aimed at; none: everyone
     * @param endAt         when it ends at the latest; none: after the longest run
     * @param viewsPlanned  how many takers it plans to reach
     */
    public record SaveInput(UUID publicationId, Long baseRevision, UUID assetId,
        @Size(max = 3) Map<String, @Size(max = PublishingLimits.NAME_LENGTH) String> titles,
        @Size(max = 3) Map<String, @Size(max = PublishingLimits.LEAD_LENGTH) String> leads,
        List<String> regions, String audience, String placement, Instant endAt,
        @Min(1) @Max(PublishingLimits.MAX_VIEWS) Long viewsPlanned) {}

    /** The video a draft has: the link as copied, its length when the asset gave one, and the asset it came from. */
    public record Video(String url, Integer durationSec, boolean vertical, String assetId) {}

    /**
     * @param languages       the languages with a title, the base first
     * @param problems        empty when the publication can be submitted
     * @param exposureSeconds the seconds a Taker watches for it to count ({@code qb.exposure.seconds} now)
     */
    public record VideoSaveOutput(UUID publicationId, String status, long revision, Instant editedAt, Video video,
        List<String> languages, List<SaveOutput.Problem> problems, int exposureSeconds) {

        public VideoSaveOutput {
            languages = List.copyOf(languages);
            problems = List.copyOf(problems);
        }
    }

    public record EndInput(@NotNull UUID publicationId) {}

    private VideoPublications() {}

    // ---- save --------------------------------------------------------------------------------------------------------

    public static ProcessDefinition<SaveInput, VideoSaveOutput, ProcessContext> save(MessageCatalog messages) {
        return ProcessDefinition.define(SAVE, 1, SaveInput.class, VideoSaveOutput.class, ProcessContext.class,
            pb -> pb
                .description("Creates a draft video publication or changes its video, titles, audience, end or the "
                    + "takers planned.")
                .permissions(QbPermissions.PUBLICATION_WRITE)
                .requiresVerifiedEmail()
                .steps(CallerChecks::refuseBanned)
                .contextFactory((start, input) -> PublicationEditing.start(start, input, input.publicationId()))
                .outputMapper(ctx -> ctx.get(OUTPUT, VideoSaveOutput.class))
                .step("Lock the publication", HoldLock.<ProcessContext>exclusive(
                    ctx -> PublicationEditing.lockName(ctx.get(PUB_ID))))
                // A new publication has no key: the query then finds nothing, and nothing is expected.
                .step("Load the publication", QueryEntities.<ProcessContext>of(
                    QbPublications.sponsorDataset(QbPublications.PUBLICATION), ctx -> EntityQuery.builder()
                        .where(new QueryPredicate.In("publicationId", PublicationEditing.ids(ctx.get(PUB_ID))))
                        .limit(1).build(), FOUND))
                // An invited publication takes its list; switching to it clears the matching conditions.
                .steps(PublicationAudience::loadCriteria)
                .steps(PublicationEditing::loadSponsor)
                .steps(VideoPublications::loadParams)
                // The video is copied from the library: after the publication's lock, the library's.
                .steps(b -> AssetUses.load(b, ctx -> {
                    UUID asset = ctx.get(INPUT, SaveInput.class).assetId();
                    return asset == null ? List.of() : List.of(asset);
                }, ctx -> {
                    EntityInstance found = first(ctx, FOUND);
                    return found == null || ctx.get(INPUT, SaveInput.class).assetId() == null ? List.of()
                        : List.of(new AssetUses.Place(QbAssets.PUBLICATION_VIDEO, found.id()));
                }))
                .compute("Save the video publication", (metadata, ctx) -> save(ctx, messages)));
    }

    static void save(ProcessContext ctx, MessageCatalog messages) {
        SaveInput input = ctx.get(INPUT, SaveInput.class);
        EntityInstance publication = first(ctx, FOUND);
        if (input.publicationId() != null && publication == null) {
            throw new EntityNotFoundException(QbPublications.PUBLICATION + " " + input.publicationId() + " not found");
        }
        if (publication != null && (PublicationForm.refuseQuiz(ctx, publication)
            || !PublicationEditing.draft(ctx, publication)
            || !PublicationEditing.current(ctx, publication, input.baseRevision()))) {
            return;
        }
        Map<String, String> titles = texts(ctx, "titles", input.titles());
        Map<String, String> leads = texts(ctx, "leads", input.leads());
        if (titles.isEmpty()) {
            // The publication's name is its title in the base language: a draft has one from its first save.
            ctx.reject(new Violation("titles", PublishingCodes.TITLE_REQUIRED, "Write the title in at least one "
                + "language", Map.of()));
        }
        leads.keySet().stream().filter(language -> !titles.containsKey(language)).forEach(language -> ctx.reject(
            new Violation("leads", PublishingCodes.LEAD_WITHOUT_TITLE, "A lead needs the title in its language: "
                + language, Map.of("language", language))));
        String audience = Audience.of(input.audience());
        if (!Audience.ALL.contains(audience)) {
            ctx.reject(new Violation("audience", PublishingCodes.AUDIENCE_INVALID, "Unknown audience " + audience,
                Map.of("audience", audience)));
        }
        String placement = Placement.of(input.placement());
        if (!Placement.ALL.contains(placement)) {
            ctx.reject(new Violation("placement", PublishingCodes.PLACEMENT_INVALID, "Unknown placement " + placement,
                Map.of("placement", placement)));
        }
        String regions = regions(ctx, input.regions());
        if (ctx.hasViolations()) {
            return;
        }
        // The base language stays while it still has a title, so that a later save does not turn the name over.
        String stored = publication == null ? null
            : ContentLanguages.parseList((String) publication.get("languages")).stream().findFirst().orElse(null);
        String base = stored != null && titles.containsKey(stored) ? stored : titles.keySet().iterator().next();
        List<String> languages = new ArrayList<>();
        languages.add(base);
        titles.keySet().stream().filter(language -> !language.equals(base)).forEach(languages::add);

        Map<String, Object> values = new LinkedHashMap<>();
        values.put("form", PublicationForm.VIDEO);
        values.put("name", titles.get(base));
        values.put("lead", leads.get(base));
        values.put("languages", ContentLanguages.joinList(languages));
        values.put("translations", PublicationLanguages.toJson(translations(titles, leads, base, languages)));
        values.put("regions", regions);
        values.put("audience", audience);
        values.put("placement", placement);
        values.put("endAt", input.endAt());
        values.put("viewsPlanned", input.viewsPlanned() == null ? null : BigDecimal.valueOf(input.viewsPlanned()));
        // No questions and no reward: nothing of a quiz's policy.
        values.put("entryFee", BigDecimal.ZERO);
        values.put("tierCount", BigDecimal.ZERO);
        values.put("rewardMethod", RewardMethod.NONE);
        values.put("maxReward", BigDecimal.ZERO);
        values.put("maxSpend", BigDecimal.ZERO);
        values.put("forSponsors", false);
        if (input.assetId() != null) {
            EntityInstance asset = AssetUses.picked(ctx, input.assetId());
            if (!AssetKind.VIDEO_LINK.name().equals(asset.get("kind"))) {
                // As good as none: the library's picker of this place lists video links only.
                throw new EntityNotFoundException(QbAssets.ASSET + " " + input.assetId());
            }
            String url = asset.get("url");
            values.put("video", url);
            values.put("videoDurationSec", asset.get("durationSec"));
            // The shape the asset was registered with (a file's own, read when its link was saved), else the
            // rule for a site's player: a Shorts link is upright.
            values.put("videoVertical", Boolean.TRUE.equals(asset.get("vertical")) || VideoEmbeds.shorts(url));
            values.put("videoAssetId", String.valueOf(asset.id()));
        }
        UUID publicationId;
        long revision;
        Instant editedAt;
        Map<String, Object> state;
        if (publication == null) {
            values.put("publisherKind", PublisherKind.SPONSOR);
            values.put("publisherId", ctx.request().actorId());
            values.put("status", PublicationStatus.DRAFT);
            values.put("revision", BigDecimal.ONE);
            values.put("editedAt", ctx.opTime());
            publicationId = uuid(ctx.changes().insert(QbPublications.PUBLICATION, values));
            revision = 1;
            editedAt = ctx.opTime();
            state = values;
        } else {
            publicationId = uuid(publication.id());
            Map<String, Object> changed = PublicationEditing.differences(publication, values);
            if (changed.isEmpty()) {
                revision = number(publication.get("revision"));
                editedAt = instant(publication.get("editedAt"));
            } else {
                revision = number(publication.get("revision")) + 1;
                editedAt = ctx.opTime();
                changed.put("revision", BigDecimal.valueOf(revision));
                changed.put("editedAt", editedAt);
                ctx.changes().update(QbPublications.PUBLICATION, publication.id(), publication.version(), changed);
            }
            state = new LinkedHashMap<>(publication.attributes());
            state.putAll(values);
        }
        AssetUses.record(ctx, QbAssets.PUBLICATION_VIDEO, publicationId, input.assetId());
        if (Audience.INVITED.equals(audience)) {
            list(ctx, PublicationAudience.CRITERIA).forEach(row -> ctx.changes().delete(
                com.jabiz.quizbuks.audience.QbAudience.CRITERION, row.id(), row.version()));
        }
        List<Violation> problems = new ArrayList<>(VideoReadiness.check(draftOf(state), ctx.opTime(), maxViews(ctx)));
        problems.addAll(PublicationEditing.sponsorProblems(ctx));
        ctx.put(OUTPUT, new VideoSaveOutput(publicationId, PublicationStatus.DRAFT, revision, editedAt,
            videoOf(state), languages, PublicationEditing.problems(problems, messages, ctx), exposureSeconds(ctx)));
    }

    /** The texts given by language: blank ones left out, stripped; a language not the platform's is refused. */
    private static Map<String, String> texts(ProcessContext ctx, String field, Map<String, String> given) {
        Map<String, String> texts = new LinkedHashMap<>();
        if (given == null) {
            return texts;
        }
        given.forEach((language, text) -> {
            if (!QbContent.LANGUAGES.contains(language)) {
                ctx.reject(new Violation(field, PublishingCodes.LANGUAGES_INVALID, "Not a language of the platform: "
                    + language, Map.of("languages", String.valueOf(language))));
            } else if (text != null && !text.isBlank()) {
                texts.put(language, text.strip());
            }
        });
        return texts;
    }

    /** The regions in their written form; everyone when none are chosen. */
    private static String regions(ProcessContext ctx, List<String> given) {
        if (given == null || given.isEmpty()) {
            return Regions.GLOBAL;
        }
        try {
            return Regions.targets(given);
        } catch (IllegalArgumentException e) {
            ctx.reject(new Violation("regions", PublishingCodes.REGIONS_FORMAT, e.getMessage(),
                Map.of("regions", String.join(",", given))));
            return null;
        }
    }

    /**
     * The other languages' titles and leads as a publication keeps its translations, each with the hash of the base
     * text beside it (a lead where the base has none: of the base title). All are saved together, so none is ever out
     * of date.
     */
    static Map<String, Map<String, PublicationLanguages.Text>> translations(Map<String, String> titles,
        Map<String, String> leads, String base, List<String> languages) {
        Map<String, Map<String, PublicationLanguages.Text>> out = new LinkedHashMap<>();
        String titleHash = ContentLanguages.sourceHash(titles.get(base));
        String leadHash = leads.get(base) == null ? titleHash : ContentLanguages.sourceHash(leads.get(base));
        for (String language : languages) {
            if (language.equals(base)) {
                continue;
            }
            Map<String, PublicationLanguages.Text> fields = new LinkedHashMap<>();
            fields.put(PublicationLanguages.NAME, new PublicationLanguages.Text(titles.get(language), titleHash));
            if (leads.get(language) != null) {
                fields.put(LEAD, new PublicationLanguages.Text(leads.get(language), leadHash));
            }
            out.put(language, fields);
        }
        return out;
    }

    /** The draft the readiness check reads of a video publication's values. */
    static VideoReadiness.Draft draftOf(Map<String, Object> values) {
        Object views = values.get("viewsPlanned");
        return new VideoReadiness.Draft((String) values.get("video"),
            ContentLanguages.parseList((String) values.get("languages")), instant(values.get("endAt")),
            views == null ? null : number(views));
    }

    private static Video videoOf(Map<String, Object> values) {
        String url = (String) values.get("video");
        if (url == null) {
            return null;
        }
        return new Video(url, PublicationEditing.integer(values.get("videoDurationSec")),
            Boolean.TRUE.equals(values.get("videoVertical")), (String) values.get("videoAssetId"));
    }

    /** {@code qb.video.views.max} as the process read it (the save's own read, or the submission's fee switches). */
    static long maxViews(ProcessContext ctx) {
        ParamValues params = ctx.contains(PARAMS) ? ctx.get(PARAMS, ParamValues.class)
            : ctx.contains(PublicationLifecycle.FEE_PARAMS) ? ctx.get(PublicationLifecycle.FEE_PARAMS,
                ParamValues.class) : null;
        return VideoReadiness.maxViews(params == null ? null
            : params.find(QbParams.VIDEO_VIEWS_MAX, BigDecimal.class).map(BigDecimal::longValue).orElse(null));
    }

    // ---- the submission, the check ----------------------------------------------------------------------------------

    /**
     * What a video publication's submission is refused for: its own list ({@link VideoReadiness}), the sponsor's
     * standing and unpaid platform fees. A quiz's other checks (version, tiers, method, node, series, pool, purchase,
     * shared video, referral) have nothing to look at.
     */
    static List<Violation> submitProblems(ProcessContext ctx, EntityInstance publication) {
        List<Violation> problems = new ArrayList<>(VideoReadiness.check(draftOf(publication.attributes()),
            ctx.opTime(), maxViews(ctx)));
        problems.addAll(PublicationEditing.sponsorProblems(ctx));
        ParamValues fees = ctx.get(PublicationLifecycle.FEE_PARAMS, ParamValues.class);
        Violation unpaid = com.jabiz.quizbuks.fee.FeeGate.refusal(ctx,
            fees.find(QbParams.FEE_OVERDUE_BLOCK, Boolean.class).orElse(null),
            fees.find(QbParams.FEE_DEFAULT_BILLING_MODE, String.class).orElse(null));
        if (unpaid != null) {
            problems.add(unpaid);
        }
        return problems;
    }

    /** {@code QB_PUBLICATION_CHECK} of a video publication: the draft's problems as stored, in a save's shape. */
    static SaveOutput checked(ProcessContext ctx, MessageCatalog messages, UUID publicationId, long revision,
        Instant editedAt, Map<String, Object> values) {
        List<Violation> problems = new ArrayList<>(VideoReadiness.check(draftOf(values), ctx.opTime(),
            maxViews(ctx)));
        problems.addAll(PublicationEditing.sponsorProblems(ctx));
        Object stored = values.get("languages");
        List<String> languages = stored == null || stored.toString().isBlank() ? List.of()
            : List.of(stored.toString().split(","));
        // The page opens a draft from this: the same shape as a save's (the video, the languages, the seconds).
        return new SaveOutput(publicationId, PublicationStatus.DRAFT, revision, editedAt, null, BigDecimal.ZERO,
            BigDecimal.ZERO, List.of(), PublicationEditing.problems(problems, messages, ctx), videoOf(values),
            languages, exposureSeconds(ctx));
    }

    /** {@code qb.exposure.seconds} as the watched report reads it (the declared value before it is set up). */
    static int exposureSeconds(ProcessContext ctx) {
        return com.jabiz.quizbuks.exposure.ExposureRules.seconds(!ctx.contains(PARAMS) ? null
            : ctx.get(PARAMS, ParamValues.class).find(QbParams.EXPOSURE_SECONDS, BigDecimal.class)
                .map(BigDecimal::intValue).orElse(null));
    }

    /** Reads {@code qb.video.views.max} and the seconds to watch for a process that says a video's problems. */
    static <I, O> void loadParams(com.jabiz.process.ProcessDefinitionBuilder<I, O, ProcessContext> pb) {
        pb.step("Load the most viewers planned", LoadParams.<ProcessContext>optional(ProcessContext::opTime, PARAMS,
            QbParams.VIDEO_VIEWS_MAX, QbParams.EXPOSURE_SECONDS));
    }

    // ---- the card ----------------------------------------------------------------------------------------------------

    /**
     * The card of a video publication going on in {@code status} from {@code startAt} to {@code endAt}: what the
     * takers' lists and its page read, with nothing of a quiz (no version, zeros for the scores, no tiers) and the
     * kind {@link PublicationForm#VIDEO}. Its title is both the card's name and its {@code quizTitle}, its lead the
     * card's {@code introLead}, each with the other languages' in the card's texts, so that every template that shows
     * a quiz's title and lead shows a video's without knowing which it is.
     */
    static Map<String, Object> card(ProcessContext ctx, EntityInstance publication, String status, Instant startAt,
        Instant endAt) {
        Map<String, Object> card = new LinkedHashMap<>();
        card.put("publicationId", publication.id());
        card.put("publisherKind", publication.get("publisherKind"));
        card.put("publisherId", publication.get("publisherId"));
        card.put("status", status);
        card.put("kind", PublicationForm.VIDEO);
        Object regions = publication.get("regions");
        card.put("regions", regions == null ? Regions.GLOBAL : regions);
        card.put("audience", Audience.of(publication.get("audience")));
        card.put("regionsByAddress", false);
        card.put("placement", Placement.of(publication.get("placement")));
        card.put("startAt", startAt);
        card.put("endAt", endAt);
        card.put("name", publication.get("name"));
        card.put("quizTitle", publication.get("name"));
        card.put("introLead", publication.get("lead"));
        card.put("viewsPlanned", publication.get("viewsPlanned"));
        // The takers its exposure fee is frozen for (none: it pays none); with the plan, the same number.
        card.put("exposurePurchased", publication.get("exposurePurchased"));
        card.put("rewardMethod", RewardMethod.NONE);
        card.put("maxReward", BigDecimal.ZERO);
        card.put("fullScore", BigDecimal.ZERO);
        card.put("passScore", BigDecimal.ZERO);
        card.put("timeLimitSec", BigDecimal.ZERO);
        card.put("questionCount", BigDecimal.ZERO);
        card.put("entryFee", BigDecimal.ZERO);
        card.put("forSponsors", false);
        card.put("tiers", CardTiers.toJson(List.of()));
        String url = publication.get("video");
        card.put("video", VideoEmbeds.player(url).orElseThrow(() -> new IllegalStateException(
            QbPublications.PUBLICATION + " " + publication.id() + " went on without a video the App plays")));
        card.put("watchRequired", false);
        card.put("videoDurationSec", publication.get("videoDurationSec"));
        card.put("videoVertical", Boolean.TRUE.equals(publication.get("videoVertical")) || VideoEmbeds.shorts(url));
        // Whether mainland China may see it, frozen with it (the sites the process read; the setup's without them).
        ParamValues params = ctx.contains(PublicationEditing.VIDEO_SITES)
            ? ctx.get(PublicationEditing.VIDEO_SITES, ParamValues.class) : null;
        String sites = params == null ? null : params.find(QbParams.VIDEO_MAINLAND_SITES, String.class).orElse(null);
        card.put("foreignVideo", ForeignVideos.foreign(List.of(url), ForeignVideos.sites(sites)));
        List<String> languages = ContentLanguages.parseList((String) publication.get("languages"));
        card.put("language", languages.getFirst());
        card.put("languages", String.join(",", languages));
        card.put("translations", cardTexts(publication.get("translations")));
        EntityInstance profile = first(ctx, PublicationEditing.SPONSOR_PROFILE);
        card.put("sponsorCountry", profile == null ? null : profile.get("countryCode"));
        EntityInstance operator = first(ctx, PublicationEditing.SPONSOR_OPERATOR);
        card.put("operatorId", operator == null ? null : operator.get("operatorId"));
        card.put("wentOnAt", ctx.opTime());
        return card;
    }

    /** The card's texts of a video publication: in each other language its title (as name and quiz title) and lead. */
    static String cardTexts(Object stored) {
        Map<String, Map<String, PublicationLanguages.Text>> texts = new LinkedHashMap<>();
        PublicationLanguages.parse(stored).forEach((language, fields) -> {
            Map<String, PublicationLanguages.Text> out = new LinkedHashMap<>();
            PublicationLanguages.Text title = fields.get(PublicationLanguages.NAME);
            if (title != null) {
                out.put(PublicationLanguages.NAME, title);
                out.put(PublicationLanguages.QUIZ_TITLE, title);
            }
            PublicationLanguages.Text lead = fields.get(LEAD);
            if (lead != null) {
                out.put(PublicationLanguages.INTRO_LEAD, lead);
            }
            if (!out.isEmpty()) {
                texts.put(language, out);
            }
        });
        return texts.isEmpty() ? null : PublicationLanguages.cardJson(PublicationLanguages.toJson(texts));
    }

    /**
     * A copy's values of a video publication's: its video, titles, audience and plan; not its times (the start is
     * written as it goes on, and an end that was only the longest run is no end of its own).
     */
    static void copyInto(Map<String, Object> values, EntityInstance source) {
        for (String field : List.of("form", "video", "videoDurationSec", "videoVertical", "videoAssetId", "lead",
            "viewsPlanned")) {
            values.put(field, source.get(field));
        }
        Instant start = instant(source.get("startAt"));
        Instant end = instant(source.get("endAt"));
        boolean longestRun = start != null && end != null
            && Duration.between(start, end).equals(PublishingLimits.MAX_RUNNING);
        values.put("startAt", null);
        values.put("endAt", longestRun ? null : end);
    }

    // ---- the ends ----------------------------------------------------------------------------------------------------

    public static ProcessDefinition<EndInput, PublicationOutput, ProcessContext> end() {
        return ProcessDefinition.define(END, 1, EndInput.class, PublicationOutput.class, ProcessContext.class,
            pb -> pb
                .description("Ends the caller's video publication that is on or paused, for good.")
                .permissions(QbPermissions.PUBLICATION_WRITE)
                .requiresVerifiedEmail()
                .steps(CallerChecks::refuseBanned)
                .contextFactory((start, input) -> PublicationEditing.start(start, input, input.publicationId()))
                .outputMapper(ctx -> ctx.get(OUTPUT, PublicationOutput.class))
                .steps(PublicationEditing::lockStatesAndLoad)
                .compute("End", (metadata, ctx) -> {
                    EntityInstance publication = PublicationEditing.publication(ctx);
                    if (PublicationForm.refuseQuiz(ctx, publication)) {
                        return;
                    }
                    if (!PublicationAdmin.ENDABLE.contains(String.valueOf((Object) publication.get("status")))) {
                        ctx.reject(new Violation("publicationId", PublishingCodes.NOT_RUNNING, "The publication is "
                            + "neither on nor paused", Map.of("status", String.valueOf((Object) publication.get(
                                "status")))));
                        return;
                    }
                    ended(ctx, publication, PublicationStatus.PUBLISHER);
                })
                .steps(PublicationPrepayments::after));
    }

    public static ProcessDefinition<EndInput, PublicationOutput, ProcessContext> viewsEnd() {
        return ProcessDefinition.define(VIEWS_END, 1, EndInput.class, PublicationOutput.class, ProcessContext.class,
            pb -> pb
                .description("Ends a video publication whose viewers reached the takers planned.")
                .permissions(QbPermissions.PUBLICATION_SYSTEM)
                .internal()
                .contextFactory((start, input) -> PublicationEditing.start(start, input, input.publicationId()))
                .outputMapper(ctx -> ctx.contains(OUTPUT) ? ctx.get(OUTPUT, PublicationOutput.class)
                    : new PublicationOutput(ctx.get(INPUT, EndInput.class).publicationId(), null, 0, null, null))
                .steps(PublicationEditing::lockStatesAndLoadAny)
                .step("Count its viewers again", RunTemplate.<ProcessContext>of(ENDS_TEMPLATE,
                    ctx -> Map.of("publicationId", String.valueOf(ctx.get(PUB_ID))), REACHED))
                .compute("End", (metadata, ctx) -> viewsEnded(ctx))
                .steps(PublicationNotices::announce));
    }

    @SuppressWarnings("unchecked")
    static void viewsEnded(ProcessContext ctx) {
        EntityInstance publication = PublicationEditing.publication(ctx);
        List<Map<String, Object>> rows = ctx.contains(REACHED) ? (List<Map<String, Object>>) ctx.get(REACHED)
            : List.of();
        String id = String.valueOf(publication.id());
        boolean reached = rows.stream().anyMatch(row -> Objects.equals(id, String.valueOf(row.get("publicationId"))));
        // Ended meanwhile, or its plan was raised since the job read it: left as it is.
        if (!reached || !PublicationForm.video(publication)
            || !PublicationAdmin.ENDABLE.contains(String.valueOf((Object) publication.get("status")))) {
            PublicationEditing.unchanged(ctx, publication);
            return;
        }
        ended(ctx, publication, PublicationStatus.VIEWS);
    }

    private static void ended(ProcessContext ctx, EntityInstance publication, String reason) {
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("status", PublicationStatus.ENDED);
        values.put("endedAt", ctx.opTime());
        values.put("endReason", reason);
        PublicationEditing.write(ctx, publication, values);
    }
}
