package com.jabiz.quizbuks.content.ai;

import com.jabiz.entity.Violation;
import com.jabiz.external.ExternalJobCancellation;
import com.jabiz.external.ExternalJobCompletion;
import com.jabiz.external.ExternalJobFailure;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.content.ContentCodes;
import com.jabiz.quizbuks.content.ContentLanguages;
import com.jabiz.quizbuks.content.EditOutput;
import com.jabiz.quizbuks.content.ContentLimits;
import com.jabiz.quizbuks.content.MaterialKind;
import com.jabiz.quizbuks.content.QbContent;
import com.jabiz.quizbuks.content.QuizEditing;
import com.jabiz.quizbuks.content.QuizLanguages;
import com.jabiz.quizbuks.content.TranslationProcesses;
import com.jabiz.quizbuks.identity.CallerChecks;
import com.jabiz.quizbuks.messaging.ConsentChecks;
import com.jabiz.quizbuks.messaging.QbLegal;
import com.jabiz.quizbuks.publishing.PublicationLanguages;
import com.jabiz.quizbuks.publishing.QbPublications;
import com.jabiz.quizbuks.publishing.ReferralPolicy;
import com.jabiz.quizbuks.publishing.SponsorChecks;
import com.jabiz.runtime.BusinessRuleViolationException;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.EntityNotFoundException;
import com.jabiz.runtime.file.FileEntities;
import com.jabiz.runtime.param.ParamEntities;
import com.jabiz.runtime.process.steps.CancelExternalJob;
import com.jabiz.runtime.task.CloseTasks;
import com.jabiz.runtime.task.CreateTask;
import com.jabiz.runtime.task.TaskSpec;
import com.jabiz.runtime.process.steps.HoldLock;
import com.jabiz.runtime.process.steps.LoadEntity;
import com.jabiz.runtime.process.steps.LoadParams;
import com.jabiz.runtime.process.steps.QueryEntities;
import com.jabiz.runtime.process.steps.RunTemplate;
import com.jabiz.quizbuks.help.HelpCostGauge;
import com.jabiz.quizbuks.help.HelpUsageGauge;
import com.jabiz.process.NoMetadata;
import com.jabiz.runtime.process.steps.StartExternalJob;
import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/**
 * The processes of AI generation of questions (docs/quizbuks/plans/Q8-ai.md, Q8a, D-Q8-4):
 * <ul>
 *   <li>{@value #REQUEST}: a sponsor asks for candidates of one of their quizzes. Before any lock: their onboarding
 *       and ban, the AI notice (accepted now when the request names the version in effect, A-11), the settings, the
 *       quiz through their own dataset (another's is 404) and the chosen materials, the input built and measured
 *       (at most {@value ClaudeApi#MAX_INPUT_BYTES} bytes, refused rather than cut, A-5). Under
 *       {@code qb.ai:<sponsor>} then {@code qb.ai:*}: the limits ({@link AiLimits}), everybody's unfinished jobs
 *       counted; then the job and its record.</li>
 *   <li>{@value #COMPLETED} / {@value #FAILED} ({@code internal()}): under {@code qb.ai:<sponsor>} then
 *       {@code qb.ai:*}, the usage of every attempt (an estimate for one that recorded nothing, {@link #charged}) is
 *       added to the sponsor's month and everybody's; the candidates are
 *       checked against the content rules again and wait for review ({@code READY}, for
 *       {@code qb.ai.candidates.expire-days}), or the failure is recorded. A cancelled job keeps its state; its usage
 *       still counts.</li>
 *   <li>{@value #ACCEPT}: under {@code qb.quiz:<quiz>} then {@code qb.ai:<sponsor>}, the questions the sponsor reviewed
 *       (each marked {@code reviewed}, A-6; their text as the sponsor left it) are added at the end of the quiz with
 *       the job's id; the quiz becomes {@code aiGenerated}. No candidate is ever saved without this.</li>
 *   <li>{@value #DISCARD} and {@value #CANCEL}: the sponsor drops the candidates, or stops a job: {@value #CANCEL}
 *       also cancels the platform's job (one step for both job types, platform decision D52 item 2), so a queued
 *       job never calls the provider and a running one ends after its attempt.</li>
 *   <li>{@value #EXPIRE} ({@code internal()}): the daily job clears candidates not reviewed in time.</li>
 *   <li>{@value #CANCELLED_JOB} ({@code internal()}, both job types' {@code onCancelled}): a cancelled job, whoever
 *       cancelled it (the sponsor, or an operator through {@code EXTERNAL_JOB_CANCEL}), is closed once it has ended
 *       and charged what its attempts used; a job cancelled before any attempt ran is charged nothing.</li>
 * </ul>
 * Lock order: {@code qb.quiz:<quiz>} → {@code qb.ai:<sponsor>} → {@code qb.ai:*}; none of them is held with the
 * publication, start or wallet locks, so answering is not affected.
 */
public final class AiProcesses {

    public static final String REQUEST = "QB_AI_QUESTIONS_REQUEST";
    /** Q73d-1: candidate translations of a quiz's text, and the sponsor's reviewed ones written. */
    public static final String TRANSLATE_REQUEST = "QB_AI_TRANSLATE_REQUEST";
    /** F-M9b: the quotes of the three charged requests of a quiz (read only, a sponsor's own). */
    public static final String QUOTE = "QB_AI_QUESTIONS_QUOTE";
    public static final String TRANSLATE_QUOTE = "QB_AI_TRANSLATE_QUOTE";
    public static final String PUBLICATION_TRANSLATE_QUOTE = "QB_AI_PUBLICATION_TRANSLATE_QUOTE";
    public static final String TRANSLATION_ACCEPT = "QB_AI_TRANSLATION_ACCEPT";
    /** Q73d-2: candidate translations of a publication's own texts, and their use recorded. */
    public static final String PUBLICATION_TRANSLATE_REQUEST = "QB_AI_PUBLICATION_TRANSLATE_REQUEST";
    public static final String PUBLICATION_TEXTS_ACCEPT = "QB_AI_PUBLICATION_TEXTS_ACCEPT";
    /** Q73d-2: a reviewer's AI comparison of a publication's translations with their base texts. */
    public static final String TRANSLATION_CHECK_REQUEST = "QB_AI_TRANSLATION_CHECK_REQUEST";
    public static final String COMPLETED = "QB_AI_JOB_COMPLETED";
    public static final String FAILED = "QB_AI_JOB_FAILED";
    public static final String ACCEPT = "QB_AI_ACCEPT";
    /** F-S6: the bank's limits as {@value #ACCEPT} reads them. */
    static final String BANK_LIMITS = "bankLimits";
    public static final String DISCARD = "QB_AI_DISCARD";
    public static final String CANCEL = "QB_AI_CANCEL";
    public static final String EXPIRE = "QB_AI_EXPIRE";
    /** Both job types' {@code onCancelled} (platform decision D52 item 2). */
    public static final String CANCELLED_JOB = "QB_AI_JOB_CANCELLED";
    /** Everybody's unfinished jobs, for the global limit. */
    public static final String OPEN_TEMPLATE = "qb.system.ai-open";

    /** The daily job clearing expired candidates, and its selection. */
    public static final String EXPIRE_JOB = "qb.ai-expire";
    public static final String EXPIRED_TEMPLATE = "qb.system.ai-expired";

    /**
     * @param materialIds        the materials to write from (none: the introduction only)
     * @param avoidExisting      whether to send the quiz's questions so that the candidates do not repeat them
     *                           (yes unless false)
     * @param aiNoticeVersionNo  the version of the AI notice the page showed, when the sponsor accepts it now
     */
    public record RequestInput(@NotNull UUID quizId,
        @NotNull @Size(max = ContentLimits.MAX_MATERIALS) List<@NotNull UUID> materialIds,
        @NotNull @Min(1) @Max(AiQuestionsJob.MAX_COUNT) Integer count,
        @NotNull @Pattern(regexp = "EASY|MEDIUM|HARD") String difficulty,
        @NotNull @Pattern(regexp = "en|zh|ja") String language, Boolean avoidExisting,
        @Positive Integer aiNoticeVersionNo) implements Requested {}

    /**
     * Candidate translations of a quiz's text (Q73d-1) into one of its other languages.
     *
     * @param all               every text, also the ones translated and up to date (no: only the missing and the
     *                          out-of-date ones)
     * @param aiNoticeVersionNo the version of the AI notice the page showed, when the sponsor accepts it now
     */
    public record TranslateRequestInput(@NotNull UUID quizId, @NotNull @Pattern(regexp = "en|zh|ja") String language,
        Boolean all, @Positive Integer aiNoticeVersionNo) implements Requested {}

    /**
     * One reviewed translation (Q73d-1): the candidate it comes from and the text as the sponsor left it.
     *
     * @param reviewed must be true: the sponsor marked it as checked (D-Q73-9, as A-6 for questions)
     */
    public record AcceptedTranslation(@NotNull @Min(1) Integer candidateNo,
        @NotBlank @Size(max = ContentLimits.INTRO_LENGTH) String text, @NotNull @AssertTrue Boolean reviewed) {}

    public record TranslationAcceptInput(@NotNull UUID aiJobId, @NotNull UUID quizId,
        @NotNull @Size(min = 1, max = 1_000) List<@Valid @NotNull AcceptedTranslation> translations,
        Long baseRevision) {}

    /**
     * Candidate translations of a publication's own texts (Q73d-2): its name and descriptions, into one of the
     * languages it offers besides its version's base. {@code quizId} is the publication's quiz.
     */
    public record PublicationTranslateRequestInput(@NotNull UUID quizId, @NotNull UUID publicationId,
        @NotNull @Pattern(regexp = "en|zh|ja") String language, Boolean all, @Positive Integer aiNoticeVersionNo)
        implements Requested {}

    /** The texts of a ready publication job the sponsor used (and saved with the publication). */
    public record PublicationTextsAcceptInput(@NotNull UUID aiJobId, @NotNull UUID publicationId,
        @NotNull @Min(0) @Max(100) Integer used) {}

    /** A reviewer's comparison of a publication's translations into {@code language} (Q73d-2). */
    public record CheckRequestInput(@NotNull UUID publicationId, @NotNull @Pattern(regexp = "en|zh|ja") String language) {}

    /** What every request of the AI names: the quiz, and the notice accepted with it. */
    public interface Requested {
        UUID quizId();

        Integer aiNoticeVersionNo();
    }

    /** @param estimatedTokens what the job may use at most, counted against the month until it finishes */
    public record RequestOutput(String aiJobId, String externalJobId, String status, long estimatedTokens) {}

    public record JobRef(@NotNull UUID aiJobId) {}

    public record JobOutput(String aiJobId, String status) {}

    public record AcceptedOption(@Size(max = ContentLimits.OPTION_LENGTH) String text, Boolean correct) {}

    /**
     * One reviewed question: the candidate it comes from and the text as the sponsor left it (any field may be
     * changed).
     *
     * @param reviewed whether the sponsor marked it as checked (A-6); QB0 (rule 8): one not checked is added as not
     *                 confirmed ({@code aiUnconfirmed}), and no version keeps it until the sponsor confirms it
     */
    public record AcceptedQuestion(@NotNull @Min(1) Integer candidateNo,
        @Size(max = ContentLimits.STEM_LENGTH) String stem, Integer points,
        @NotNull @Size(max = ContentLimits.MAX_OPTIONS) List<@Valid @NotNull AcceptedOption> options,
        @NotNull Boolean reviewed) {}

    /** @param groupId QB2: the quiz's group the questions go into; none (or empty) leaves them ungrouped */
    public record AcceptInput(@NotNull UUID aiJobId, @NotNull UUID quizId,
        @NotNull @Size(min = 1, max = AiQuestionsJob.MAX_COUNT) List<@Valid @NotNull AcceptedQuestion> questions,
        Long baseRevision, @Size(max = 36) String groupId) {

        /** As before QB: into no group. */
        public AcceptInput(UUID aiJobId, UUID quizId, List<AcceptedQuestion> questions, Long baseRevision) {
            this(aiJobId, quizId, questions, baseRevision, null);
        }
    }

    /** @param questionIds the questions added, in their order */
    public record AcceptOutput(String quizId, long revision, String aiJobId, List<String> questionIds) {}

    /** An item of the daily expiry (its selection's row). */
    public record ExpireInput(@NotNull UUID aiJobId, @NotBlank @Size(max = 128) String sponsorId) {}

    static final String INPUT = "input";
    /** F-M9b: the context of a quote (no notice asked for or recorded). */
    static final String QUOTING = "quoting";
    static final String SETTINGS_ROWS = "settingsRows";
    static final String SETTINGS = "settings";
    static final String JOB_INPUT = "jobInput";
    static final String JOB_PARAMS = "jobParams";
    static final String INPUT_BYTES = "inputBytes";
    static final String EXTERNAL_JOB_ID = "externalJobId";
    static final String OPEN = "openJobs";
    static final String TODAY = "jobsToday";
    static final String USAGE = "usage";
    static final String JOB = "job";
    static final String OUTPUT = "output";
    static final String MATERIAL_ROWS = "materialRows";
    static final String QUESTION_ROWS = "questionRows";
    static final String GLOBAL_OPEN = "globalOpen";
    static final String FIRST_READ = "firstRead";
    static final String ESTIMATE = "estimate";
    static final String KIND = "kind";
    static final String MODEL = "model";
    static final String PDF_FILES = "pdfFiles";
    static final String PUBLICATION_ID = "publicationId";
    static final String PUBLICATION = "publication";
    static final String VERSION_ID = "versionId";
    static final String VERSION = "version";

    private static final JsonMapper JSON = JsonMapper.builder().build();

    // ---- request ---------------------------------------------------------------------------------------------------

    public static ProcessDefinition<RequestInput, RequestOutput, ProcessContext> request(ZoneId zone,
        AiUserKeys userKeys, AiPdfs.Limits pdfs) {
        return requestProcess(REQUEST, RequestInput.class,
            "Asks the AI for candidate questions of one of the sponsor's quizzes, to review.", AiQuestionsJob.TYPE,
            Loads.QUESTIONS, zone, ctx -> prepare(ctx, userKeys, pdfs));
    }

    /**
     * Candidate translations (Q73d-1): the same checks, locks and limits as questions, of the job
     * {@value AiTranslateJob#TYPE}, reading the quiz's texts and the language's translations.
     */
    public static ProcessDefinition<TranslateRequestInput, RequestOutput, ProcessContext> translateRequest(
        ZoneId zone, AiUserKeys userKeys) {
        return requestProcess(TRANSLATE_REQUEST, TranslateRequestInput.class,
            "Asks the AI to translate one of the sponsor's quizzes into one of its other languages, to review.",
            AiTranslateJob.TYPE, Loads.TRANSLATION, zone, ctx -> prepareTranslation(ctx, userKeys));
    }

    /**
     * Candidate translations of a publication's own texts (Q73d-2): as a quiz's translation, of the sponsor's own
     * publication of the quiz, under its own reference (a quiz's and a publication's translation may run at once).
     */
    public static ProcessDefinition<PublicationTranslateRequestInput, RequestOutput, ProcessContext>
        publicationTranslateRequest(ZoneId zone, AiUserKeys userKeys) {
        return requestProcess(PUBLICATION_TRANSLATE_REQUEST, PublicationTranslateRequestInput.class,
            "Asks the AI to translate a publication's name and descriptions into one of its languages, to review.",
            AiTranslateJob.TYPE, Loads.PUBLICATION, zone, ctx -> preparePublicationTexts(ctx, userKeys));
    }

    /** F-M9b: what a request of questions would reserve, and what the credit can hold (no lock, no business data written). */
    public static ProcessDefinition<RequestInput, QuoteOutput, ProcessContext> quote(ZoneId zone, AiUserKeys userKeys,
        AiPdfs.Limits pdfs) {
        return quoteProcess(QUOTE, RequestInput.class, "Prices a request of AI questions as the request would reserve "
            + "it, writing no business data.", Loads.QUESTIONS, zone, ctx -> prepare(ctx, userKeys, pdfs));
    }

    /** F-M9b: the quote of {@link #translateRequest}. */
    public static ProcessDefinition<TranslateRequestInput, QuoteOutput, ProcessContext> translateQuote(ZoneId zone,
        AiUserKeys userKeys) {
        return quoteProcess(TRANSLATE_QUOTE, TranslateRequestInput.class, "Prices an AI translation of a quiz as the "
            + "request would reserve it, writing no business data.", Loads.TRANSLATION, zone,
            ctx -> prepareTranslation(ctx, userKeys));
    }

    /** F-M9b: the quote of {@link #publicationTranslateRequest}. */
    public static ProcessDefinition<PublicationTranslateRequestInput, QuoteOutput, ProcessContext>
        publicationTranslateQuote(ZoneId zone, AiUserKeys userKeys) {
        return quoteProcess(PUBLICATION_TRANSLATE_QUOTE, PublicationTranslateRequestInput.class, "Prices an AI "
            + "translation of a publication's texts as the request would reserve it, writing no business data.",
            Loads.PUBLICATION, zone, ctx -> preparePublicationTexts(ctx, userKeys));
    }

    /** What a request reads of the quiz besides the quiz itself. */
    private enum Loads { NONE, QUESTIONS, TRANSLATION, PUBLICATION }

    /**
     * A request of the AI: before any lock the sponsor's standing, the notice, the settings and the quiz (with its
     * materials, questions and chosen PDFs when {@code questions}), then {@code prepare}; under the sponsor's lock and
     * everybody's, the limits; then the job (with the PDFs as its files) and its record.
     */
    private static <I extends Requested> ProcessDefinition<I, RequestOutput, ProcessContext> requestProcess(
        String name, Class<I> type, String description, String jobType, Loads loads, ZoneId zone,
        java.util.function.Consumer<ProcessContext> prepare) {
        return ProcessDefinition.define(name, 1, type, RequestOutput.class, ProcessContext.class, pb -> {
            pb.description(description)
                .outputMapper(ctx -> ctx.get(OUTPUT, RequestOutput.class));
            requestPrefix(pb, loads, prepare, false);
            limited(pb, zone);
            StartExternalJob.Spec<ProcessContext> start = StartExternalJob.<ProcessContext>of(jobType,
                    ctx -> ctx.get(JOB_INPUT))
                .reference(ctx -> loads == Loads.PUBLICATION ? "publication:" + ctx.get(PUBLICATION_ID)
                    : "quiz:" + ctx.get(QuizEditing.QUIZ_ID))
                .outputKey(EXTERNAL_JOB_ID);
            if (loads == Loads.QUESTIONS) {
                start = start.files(AiProcesses::pdfFiles);
            }
            pb.step("Start the job", start)
                .compute("Record the job", (metadata, ctx) -> record(ctx, zone));
        });
    }

    /**
     * F-M9b (coordinator 2026-11-14): the quote of a request: the same caller, checks and reads as the request and the
     * same computation of what it reserves ({@link #feeQuote}), with no lock and no business data written (the AI notice is not asked
     * for, nor recorded: the quote is what the sponsor reads before accepting it).
     */
    private static <I extends Requested> ProcessDefinition<I, QuoteOutput, ProcessContext> quoteProcess(
        String name, Class<I> type, String description, Loads loads, ZoneId zone,
        java.util.function.Consumer<ProcessContext> prepare) {
        return ProcessDefinition.define(name, 1, type, QuoteOutput.class, ProcessContext.class, pb -> {
            pb.description(description)
                .outputMapper(ctx -> ctx.get(OUTPUT, QuoteOutput.class));
            requestPrefix(pb, loads, prepare, true);
            quoted(pb, zone);
        });
    }

    /** What a quote reads of where the caller stands (no lock) and its answer. */
    static <I> void quoted(com.jabiz.process.ProcessDefinitionBuilder<I, QuoteOutput, ProcessContext> pb,
        ZoneId zone) {
        pb.step("Load where the sponsor stands", QueryEntities.<ProcessContext>all(standingQueries(zone)))
            .step("Read what the AI credit holds by lot", RunTemplate.<ProcessContext>when(AiFees::readsLots,
                com.jabiz.quizbuks.fee.Prepayments.HELD_TEMPLATE, AiFees::lotsParams,
                com.jabiz.quizbuks.fee.Prepayments.HELD_LOTS))
            .compute("Answer", (metadata, ctx) -> ctx.put(OUTPUT, QuoteOutput.of(feeQuote(ctx))));
    }

    /** What a request and its quote share: who may, the caller's standing, the notice, the settings, the quiz. */
    private static <I extends Requested, O> void requestPrefix(
        com.jabiz.process.ProcessDefinitionBuilder<I, O, ProcessContext> pb, Loads loads,
        java.util.function.Consumer<ProcessContext> prepare, boolean quote) {
        pb.permissions(QbPermissions.AI_USE)
            .requiresVerifiedEmail()
            .steps(CallerChecks::refuseBanned)
            .contextFactory((start, input) -> {
                ProcessContext ctx = new ProcessContext(start);
                ctx.put(INPUT, input);
                ctx.put(QuizEditing.QUIZ_ID, input.quizId());
                if (input instanceof PublicationTranslateRequestInput publication) {
                    ctx.put(PUBLICATION_ID, publication.publicationId());
                }
                if (quote) {
                    ctx.put(QUOTING, true);
                }
                return ctx;
            })
            .steps(SponsorChecks::load)
            .steps(b -> ConsentChecks.load(b, "Load the AI notice", List.of(QbLegal.AI_NOTICE),
                ctx -> ctx.request().actorId()))
            .step("Load the settings", loadSettings())
            .steps(AiGate::load)
            .step("Load the quiz", LoadEntity.by(QbContent.sponsorDataset(QbContent.QUIZ),
                QuizEditing.QUIZ_ID, QuizEditing.QUIZ));
        if (loads == Loads.TRANSLATION) {
            TranslationProcesses.loadTexts(pb, ctx -> ctx.get(INPUT, TranslateRequestInput.class).language());
        }
        if (loads == Loads.PUBLICATION) {
            pb.step("Load the publication", LoadEntity.by(QbPublications.sponsorDataset(QbPublications.PUBLICATION),
                PUBLICATION_ID, PUBLICATION));
        }
        if (loads == Loads.QUESTIONS) {
            pb.step("Load its materials and questions", QueryEntities.<ProcessContext>all(
                    QueryEntities.query(QbContent.sponsorDataset(QbContent.MATERIAL),
                        ctx -> QuizEditing.ofQuiz(ctx.get(QuizEditing.QUIZ_ID)), MATERIAL_ROWS),
                    QueryEntities.query(QbContent.sponsorDataset(QbContent.QUESTION),
                        ctx -> QuizEditing.ofQuiz(ctx.get(QuizEditing.QUIZ_ID)), QUESTION_ROWS)))
                .steps(b -> QuizEditing.loadFiles(b, AiProcesses::chosenPdfs));
        }
        pb.compute("Prepare the request", (metadata, ctx) -> prepare.accept(ctx));
    }

    /**
     * F-M9b: a quote's answer, the numbers the page shows as they are (it works out none of its own).
     *
     * @param charged      false: the request is free (the fee off, or a kind the platform pays for); the rest null
     * @param maxYen       the most the request may cost, with tax: what it would reserve
     * @param availableYen what the AI credit can hold now
     * @param enough       whether the credit holds the most it may cost
     * @param shortYen     what is missing (0 when enough)
     * @param minPurchase  the least purchase, null when none is set
     */
    public record QuoteOutput(boolean charged, BigDecimal maxYen, BigDecimal availableYen, boolean enough,
        BigDecimal shortYen, BigDecimal minPurchase) {

        static QuoteOutput of(AiFees.Quote quote) {
            return quote.charged() ? new QuoteOutput(true, quote.maxYen(), quote.available(), quote.enough(),
                quote.shortfall(), quote.minPurchase()) : new QuoteOutput(false, null, null, true, null, null);
        }
    }

    /**
     * Under the caller's AI lock and everybody's, what the caller and everybody may still use, and the limits checked
     * against the request's estimate (every request of the AI: a sponsor's, and a reviewer's check, Q73d-2).
     */
    static <I, O> void limited(com.jabiz.process.ProcessDefinitionBuilder<I, O, ProcessContext> pb,
        ZoneId zone) {
        pb.step("Lock the sponsor's AI requests", HoldLock.<ProcessContext>exclusive(
                    ctx -> QbAi.lockName(ctx.request().actorId())))
            .step("Lock everybody's usage", HoldLock.<ProcessContext>exclusive(ctx -> QbAi.GLOBAL_LOCK))
            .step("Load everybody's unfinished jobs", RunTemplate.<ProcessContext>of(OPEN_TEMPLATE,
                    ctx -> Map.of(), GLOBAL_OPEN))
            .step("Load where the sponsor stands", QueryEntities.<ProcessContext>all(standingQueries(zone)))
            // #699 re-review L2: a charged request with the fee on reads the credit by lot, so that expired or voided
            // fee credit is not counted as available (one statement more, only then).
            .step("Read what the AI credit holds by lot", RunTemplate.<ProcessContext>when(AiFees::readsLots,
                com.jabiz.quizbuks.fee.Prepayments.HELD_TEMPLATE, AiFees::lotsParams,
                com.jabiz.quizbuks.fee.Prepayments.HELD_LOTS))
            .compute("Check the limits", (metadata, ctx) -> checkLimits(ctx, zone));
    }

    /**
     * What a request reads of where the caller stands, in one statement: their unfinished jobs, today's requests, the
     * month's usage and (F-M9) their AI credit, charged jobs not yet in a charge, and operator.
     */
    @SuppressWarnings("unchecked")
    private static QueryEntities.Metadata<ProcessContext>[] standingQueries(ZoneId zone) {
        List<QueryEntities.Metadata<ProcessContext>> queries = new ArrayList<>(List.of(
                    QueryEntities.query(QbAi.defaultDataset(QbAi.JOB), ctx -> EntityQuery.builder()
                    .where(and(new QueryPredicate.Eq("sponsorId", ctx.request().actorId()),
                            new QueryPredicate.Or(List.of(new QueryPredicate.Eq("status", QbAi.QUEUED),
                                and(new QueryPredicate.Eq("status", QbAi.CANCELLED),
                                    new QueryPredicate.IsNull("finishedAt")))))).limit(100).build(), OPEN),
                    QueryEntities.query(QbAi.defaultDataset(QbAi.JOB), ctx -> EntityQuery.builder()
                    .where(and(new QueryPredicate.Eq("sponsorId", ctx.request().actorId()),
                            new QueryPredicate.Gte("requestedAt", AiLimits.dayStart(ctx.opTime(), zone)),
                            // questions kept next to a quiz made from a website draft are not requests of the day
                            new QueryPredicate.IsNull("fromSiteDraftId"),
                            // nor are the jobs the platform starts and pays for in the Sponsor's name
                            new QueryPredicate.Ne("kind", QbAi.KIND_COMPANY_NAME)))
                    .limit(ctx.get(SETTINGS, AiSettings.class).dailyJobs() + 1).build(), TODAY),
                    QueryEntities.query(QbAi.defaultDataset(QbAi.USAGE), ctx -> usageOf(ctx.request().actorId(),
                        AiLimits.month(ctx.opTime(), zone)), USAGE)));
        queries.addAll(AiFees.queries(ctx -> ctx.request().actorId(), true));
        return queries.toArray(new QueryEntities.Metadata[0]);
    }

    /** The PDF files of the chosen materials, as the request found them (for the file reads before it). */
    static List<UUID> chosenPdfs(ProcessContext ctx) {
        RequestInput input = ctx.get(INPUT, RequestInput.class);
        Set<String> chosen = new HashSet<>();
        input.materialIds().forEach(id -> chosen.add(id.toString()));
        List<UUID> files = new ArrayList<>();
        // Q73a: only the base materials are sent; the other languages' are not the quiz's source.
        for (EntityInstance material : QuizLanguages.bases(rows(ctx, MATERIAL_ROWS))) {
            Object pdf = material.get("pdf");
            if (chosen.contains(String.valueOf(material.id())) && MaterialKind.PDF.name().equals(material.get("kind"))
                && pdf != null) {
                files.add(QuizEditing.uuid(pdf));
            }
        }
        return files;
    }

    @SuppressWarnings("unchecked")
    private static List<UUID> pdfFiles(ProcessContext ctx) {
        List<UUID> files = (List<UUID>) ctx.get(PDF_FILES);
        return files == null ? List.of() : files;
    }

    /** The AI parameters as stored (a controlled one not yet published is simply absent). */
    static QueryEntities.Metadata<ProcessContext> settingsQuery() {
        return QueryEntities.query(ParamEntities.DATASET, ctx -> EntityQuery.builder()
            .where(new QueryPredicate.In(ParamEntities.KEY, new ArrayList<>(AiSettings.KEYS)))
            .limit(AiSettings.KEYS.size() * 2).build(), SETTINGS_ROWS);
    }

    static com.jabiz.process.StepSpec<QueryEntities.Metadata<ProcessContext>, ProcessContext> loadSettings() {
        return QueryEntities.of(ParamEntities.DATASET, ctx -> EntityQuery.builder()
            .where(new QueryPredicate.In(ParamEntities.KEY, new ArrayList<>(AiSettings.KEYS)))
            .limit(AiSettings.KEYS.size() * 2).build(), SETTINGS_ROWS);
    }

    static AiSettings settings(ProcessContext ctx) {
        Map<String, String> values = new LinkedHashMap<>();
        for (EntityInstance row : rows(ctx, SETTINGS_ROWS)) {
            Object value = row.get(ParamEntities.VALUE);
            values.put(String.valueOf((Object) row.get(ParamEntities.KEY)), value == null ? null : value.toString());
        }
        return AiSettings.of(values);
    }

    /** What every request checks before the kind's own: standing, settings, the notice. */
    record Common(List<Violation> problems, AiSettings settings, List<ConsentChecks.State> accept) {}

    static Common common(ProcessContext ctx) {
        return common(ctx, ctx.get(INPUT, Requested.class).aiNoticeVersionNo());
    }

    /** As {@link #common(ProcessContext)}, for a request that names no quiz (the site's draft, F-C7). */
    static Common common(ProcessContext ctx, Integer aiNoticeVersionNo) {
        List<Violation> problems = new ArrayList<>(SponsorChecks.problems(ctx));
        AiSettings settings = settings(ctx);
        problems.addAll(settings.problems());
        // Q119v: the node a Sponsor must light first, when the gate names one.
        problems.addAll(AiGate.problems(ctx));
        ConsentChecks.State notice = ConsentChecks.states(ctx).get(QbLegal.AI_NOTICE);
        List<ConsentChecks.State> accept = List.of();
        if (notice == null) {
            problems.add(new Violation(null, AiCodes.NOTICE_MISSING, "No AI notice is in effect", Map.of()));
        } else if (notice.mustAccept()) {
            if (Objects.equals(aiNoticeVersionNo, notice.currentVersionNo())) {
                accept = List.of(notice);
            } else {
                problems.add(new Violation("aiNoticeVersionNo", AiCodes.NOTICE_REQUIRED, "Accept version "
                    + notice.currentVersionNo() + " of the AI notice first", Map.of("kind", QbLegal.AI_NOTICE,
                    "versionNo", notice.currentVersionNo())));
            }
        }
        return new Common(problems, settings, accept);
    }

    /** Refuses the request with every problem found; otherwise records the notice and what the next steps need. */
    static void prepared(ProcessContext ctx, Common common, String kind, Object job,
        Map<String, Object> params, int size, long estimate, List<UUID> pdfs) {
        boolean quote = ctx.contains(QUOTING);
        // F-M9b: a quote is read before the notice is accepted, and records nothing.
        List<Violation> problems = quote ? common.problems().stream()
            .filter(problem -> !AiCodes.NOTICE_REQUIRED.equals(problem.ruleCode())).toList() : common.problems();
        if (!problems.isEmpty()) {
            throw new BusinessRuleViolationException(problems);
        }
        if (!quote) {
            ConsentChecks.record(ctx, ctx.request().actorId(), common.accept(), QbLegal.SOURCE_AI);
        }
        ctx.put(JOB_INPUT, job);
        ctx.put(JOB_PARAMS, JSON.writeValueAsString(params));
        ctx.put(INPUT_BYTES, size);
        ctx.put(SETTINGS, common.settings());
        ctx.put(KIND, kind);
        ctx.put(MODEL, common.settings().model());
        ctx.put(ESTIMATE, estimate);
        ctx.put(PDF_FILES, List.copyOf(pdfs));
    }

    static void prepare(ProcessContext ctx, AiUserKeys userKeys, AiPdfs.Limits pdfLimits) {
        RequestInput input = ctx.get(INPUT, RequestInput.class);
        String sponsorId = ctx.request().actorId();
        Common common = common(ctx);
        List<Violation> problems = common.problems();
        AiSettings settings = common.settings();
        int maxCount = AiQuestionsJob.maxCount(settings.effort());
        if (input.count() > maxCount) {
            problems.add(new Violation("count", AiCodes.COUNT_TOO_HIGH, "At most " + maxCount + " questions at a time "
                + "at effort " + settings.effort(), Map.of("max", maxCount)));
        }

        EntityInstance quiz = QuizEditing.quiz(ctx);
        if (QbContent.KIND_SURVEY.equals(quiz.get("kind"))) {
            // The prompt and the candidates' rules call for correct options; a survey has none (Q12, D-Q12-9).
            problems.add(new Violation("quizId", AiCodes.SURVEY_UNSUPPORTED, "Questions are not written for surveys",
                Map.of()));
        }
        List<EntityInstance> materials = QuizLanguages.bases(rows(ctx, MATERIAL_ROWS));
        Map<String, Integer> numbers = new LinkedHashMap<>();
        for (int i = 0; i < materials.size(); i++) {
            numbers.put(String.valueOf((Object) materials.get(i).id()), i + 1);
        }
        Set<String> chosen = new HashSet<>();
        for (int i = 0; i < input.materialIds().size(); i++) {
            String id = input.materialIds().get(i).toString();
            if (!numbers.containsKey(id) || !chosen.add(id)) {
                problems.add(new Violation("materialIds[" + i + "]", AiCodes.MATERIAL_NOT_IN_QUIZ, "There is no "
                    + "material " + id + " in this quiz (or it was chosen twice)", Map.of("id", id)));
            }
        }
        List<AiQuestionsJob.Material> sent = new ArrayList<>();
        List<Map<String, Object>> sizes = new ArrayList<>();
        List<UUID> pdfs = new ArrayList<>();
        List<Map<String, Object>> pdfSizes = new ArrayList<>();
        long pdfBytes = 0;
        for (EntityInstance material : materials) {
            String id = String.valueOf(material.id());
            if (!chosen.contains(id)) {
                continue;
            }
            String kind = material.get("kind");
            String body = MaterialKind.ARTICLE.name().equals(kind) ? material.get("body") : null;
            // A PDF goes as the file itself (Q8b), read by the job; its size is the stored file's.
            EntityInstance file = MaterialKind.PDF.name().equals(kind) && material.get("pdf") != null
                ? QuizEditing.list(ctx, QuizEditing.FILES).stream().filter(row -> String.valueOf(row.id())
                    .equals(String.valueOf((Object) material.get("pdf")))).findFirst().orElse(null) : null;
            UUID fileId = file == null ? null : QuizEditing.uuid(file.id());
            AiQuestionsJob.Material item = new AiQuestionsJob.Material(numbers.get(id), kind, material.get("title"),
                material.get("description"), body, fileId);
            sent.add(item);
            sizes.add(Map.of("materialId", id, "no", item.no(), "bytes", bytes(JSON.writeValueAsString(item))));
            if (file != null) {
                long size = QuizEditing.number(file.get(FileEntities.SIZE_BYTES));
                pdfs.add(fileId);
                pdfBytes += size;
                pdfSizes.add(Map.of("materialId", id, "no", item.no(), "bytes", size));
                if (size > pdfLimits.maxBytes()) {
                    problems.add(new Violation("materialIds", AiCodes.PDF_TOO_LARGE, "The PDF of material "
                        + item.no() + " is " + size + " bytes, more than " + pdfLimits.maxBytes(), Map.of("no",
                        item.no(), "size", size, "max", pdfLimits.maxBytes())));
                }
            }
        }
        if (pdfBytes > AiQuestionsJob.MAX_PDF_TOTAL_BYTES) {
            problems.add(new Violation("materialIds", AiCodes.PDF_TOO_LARGE, "The PDFs are " + pdfBytes
                + " bytes together, more than " + AiQuestionsJob.MAX_PDF_TOTAL_BYTES + ": choose fewer",
                Map.of("size", pdfBytes, "max", AiQuestionsJob.MAX_PDF_TOTAL_BYTES, "materials", pdfSizes)));
        }
        String intro = quiz.get("intro");
        if (sent.isEmpty() && (intro == null || intro.isBlank())) {
            problems.add(new Violation("materialIds", AiCodes.NO_SOURCE, "Choose a material, or write the quiz's "
                + "introduction first", Map.of()));
        }
        List<String> stems = new ArrayList<>();
        if (!Boolean.FALSE.equals(input.avoidExisting())) {
            for (EntityInstance question : QuizEditing.ordered(rows(ctx, QUESTION_ROWS))) {
                String stem = question.get("stem");
                if (stem != null && !stem.isBlank()) {
                    stems.add(stem);
                }
            }
        }
        AiQuestionsJob.Input job = new AiQuestionsJob.Input(settings.model(), settings.effort(), input.language(),
            input.count(), input.difficulty(), quiz.get("title"), intro, sent, stems, userKeys.of(sponsorId));
        // What is sent and what the platform stores: both must fit, and neither is ever cut (A-5).
        int size = Math.max(bytes(AiPrompt.user(job, JSON)), bytes(JSON.writeValueAsString(job)));
        if (size > ClaudeApi.MAX_INPUT_BYTES) {
            problems.add(new Violation("materialIds", AiCodes.INPUT_TOO_LARGE, "The request is " + size
                + " bytes, more than " + ClaudeApi.MAX_INPUT_BYTES + ": choose fewer materials",
                Map.of("size", size, "max", ClaudeApi.MAX_INPUT_BYTES, "materials", sizes)));
        }
        Map<String, Object> params = new LinkedHashMap<>();
        params.put("count", input.count());
        params.put("difficulty", input.difficulty());
        params.put("language", input.language());
        params.put("avoidExisting", !Boolean.FALSE.equals(input.avoidExisting()));
        params.put("materialIds", sent.stream().map(m -> materials.stream()
            .filter(row -> numbers.get(String.valueOf(row.id())) == m.no()).findFirst().orElseThrow().id()
            .toString()).toList());
        params.put("materialNos", sent.stream().map(AiQuestionsJob.Material::no).toList());
        params.put("pdfMaterialNos", sent.stream().filter(m -> m.fileId() != null)
            .map(AiQuestionsJob.Material::no).toList());
        // The pages are not known here (nothing reads the PDFs, review H1/H2): the most a request may send is reserved,
        // and the job's provider count of what it sends may not be above it.
        int pages = pdfs.isEmpty() ? 0 : pdfLimits.maxPages();
        long reservedInput = AiLimits.reservedInput(size, pages);
        params.put("reservedInputTokens", reservedInput);
        long estimate = AiLimits.estimate(size, ClaudeApi.maxTokens(input.count()), pages);
        AiQuestionsJob.Input reserved = new AiQuestionsJob.Input(job.model(), job.effort(), job.language(),
            job.count(), job.difficulty(), job.title(), job.intro(), job.materials(), job.existingStems(),
            job.userKey(), reservedInput);
        prepared(ctx, common, QbAi.KIND_QUESTIONS, reserved, params, size, estimate, pdfs);
    }

    /**
     * A translation's job (Q73d-1): the segments to translate (§5.1: texts only), in batches; the language must be
     * one of the quiz's other languages and there must be something to translate. The reservation is every batch's
     * call: its input at most the largest batch's, and all the output it asks for.
     */
    static void prepareTranslation(ProcessContext ctx, AiUserKeys userKeys) {
        TranslateRequestInput input = ctx.get(INPUT, TranslateRequestInput.class);
        Common common = common(ctx);
        EntityInstance quiz = QuizEditing.quiz(ctx);
        String base = String.valueOf((Object) quiz.get("language"));
        boolean all = Boolean.TRUE.equals(input.all());
        if (!ContentLanguages.parseList(quiz.get("translationLanguages")).contains(input.language())) {
            common.problems().add(new Violation("language", ContentCodes.TRANSLATION_LANGUAGE, "The quiz has no "
                + "language " + input.language() + " besides its base", Map.of("language", input.language())));
        }
        List<AiTranslateJob.Segment> segments = AiTranslations.segments(quiz, TranslationProcesses.questions(ctx),
            TranslationProcesses.options(ctx), TranslationProcesses.translations(ctx), all);
        if (segments.isEmpty()) {
            common.problems().add(new Violation("all", AiCodes.NOTHING_TO_TRANSLATE, "Every text of "
                + input.language() + " is translated and up to date", Map.of("language", input.language())));
        }
        AiTranslateJob.Input job = new AiTranslateJob.Input(common.settings().model(), base, input.language(),
            quiz.get("title"), segments, userKeys.of(ctx.request().actorId()), null);
        int size = bytes(JSON.writeValueAsString(job));
        if (size > AiTranslateJob.MAX_JOB_INPUT_BYTES) {
            common.problems().add(new Violation(null, AiCodes.INPUT_TOO_LARGE, "The request is " + size
                + " bytes, more than " + AiTranslateJob.MAX_JOB_INPUT_BYTES, Map.of("size", size, "max",
                AiTranslateJob.MAX_JOB_INPUT_BYTES)));
        }
        List<List<AiTranslateJob.Segment>> batches = AiTranslateJob.batches(segments);
        int largest = 0;
        for (List<AiTranslateJob.Segment> batch : batches) {
            largest = Math.max(largest, bytes(AiTranslatePrompt.SYSTEM) + bytes(AiTranslatePrompt.user(job, batch,
                JSON)));
        }
        long reservedInput = AiLimits.reservedInput(largest, 0);
        Map<String, Object> params = new LinkedHashMap<>();
        params.put("language", input.language());
        params.put("from", base);
        params.put("all", all);
        params.put("segments", segments.size());
        params.put("batches", batches.size());
        params.put("reservedInputTokens", reservedInput);
        long estimate = (long) AiQuestionsJob.ATTEMPTS * batches.size()
            * (reservedInput + AiTranslateJob.BATCH_MAX_TOKENS);
        prepared(ctx, common, QbAi.KIND_TRANSLATION, new AiTranslateJob.Input(job.model(), job.from(), job.to(),
            job.title(), job.segments(), job.userKey(), reservedInput), params, size, estimate, List.of());
    }

    /** The key of a publication's text among a job's segments (Q73d-2). */
    static String publicationKey(String field) {
        return "publication." + field;
    }

    /** The field of a publication's segment key, or null for another key. */
    static String publicationField(String key) {
        if (key == null || !key.startsWith("publication.")) {
            return null;
        }
        String field = key.substring("publication.".length());
        return PublicationLanguages.FIELDS.contains(field) ? field : null;
    }

    /** The longest translation of a publication's text: its field's limit. */
    static int publicationMaxLength(String field) {
        return PublicationLanguages.maxLength(field);
    }

    /**
     * A publication's texts' job (Q73d-2): its base texts (name, descriptions, the referral offer's) missing or out of
     * date in the language (or all), the language being one it offers besides its version's base.
     */
    static void preparePublicationTexts(ProcessContext ctx, AiUserKeys userKeys) {
        PublicationTranslateRequestInput input = ctx.get(INPUT, PublicationTranslateRequestInput.class);
        Common common = common(ctx);
        EntityInstance quiz = QuizEditing.quiz(ctx);
        EntityInstance publication = (EntityInstance) ctx.get(PUBLICATION);
        if (!input.quizId().toString().equals(String.valueOf((Object) publication.get("quizId")))) {
            throw new EntityNotFoundException("Publication not found");
        }
        String base = String.valueOf((Object) quiz.get("language"));
        boolean all = Boolean.TRUE.equals(input.all());
        if (input.language().equals(base)
            || !PublicationLanguages.offered(publication.get("languages"), base).contains(input.language())) {
            common.problems().add(new Violation("language", ContentCodes.TRANSLATION_LANGUAGE, "The publication does "
                + "not offer " + input.language() + " besides its base", Map.of("language", input.language())));
        }
        Map<String, String> sources = PublicationLanguages.sources(publication.get("name"),
            publication.get("redeemDescription"), publication.get("digitalDescription"),
            ReferralPolicy.fromJson(publication.get("referral")), publication.get("prizeName"),
            publication.get("series"));
        Map<String, PublicationLanguages.Text> stored = PublicationLanguages.parse(publication.get("translations"))
            .getOrDefault(input.language(), Map.of());
        List<AiTranslateJob.Segment> segments = new ArrayList<>();
        sources.forEach((field, source) -> {
            if (source == null) {
                return;
            }
            String hash = ContentLanguages.sourceHash(source);
            PublicationLanguages.Text text = stored.get(field);
            boolean done = text != null && text.text() != null && hash.equals(text.hash());
            if (all || !done) {
                segments.add(new AiTranslateJob.Segment(segments.size() + 1, publicationKey(field), hash, source,
                    false));
            }
        });
        if (segments.isEmpty()) {
            common.problems().add(new Violation("all", AiCodes.NOTHING_TO_TRANSLATE, "Every text of "
                + input.language() + " is translated and up to date", Map.of("language", input.language())));
        }
        AiTranslateJob.Input job = new AiTranslateJob.Input(common.settings().model(), base, input.language(),
            publication.get("name"), segments, userKeys.of(ctx.request().actorId()), null);
        int size = bytes(JSON.writeValueAsString(job));
        int callBytes = bytes(AiTranslatePrompt.SYSTEM) + bytes(AiTranslatePrompt.user(job, segments, JSON));
        long reservedInput = AiLimits.reservedInput(callBytes, 0);
        int batches = Math.max(1, AiTranslateJob.batches(segments).size());
        Map<String, Object> params = new LinkedHashMap<>();
        params.put("language", input.language());
        params.put("from", base);
        params.put("publicationId", input.publicationId().toString());
        params.put("all", all);
        params.put("segments", segments.size());
        params.put("batches", batches);
        params.put("reservedInputTokens", reservedInput);
        long estimate = (long) AiQuestionsJob.ATTEMPTS * batches * (reservedInput + AiTranslateJob.BATCH_MAX_TOKENS);
        prepared(ctx, common, QbAi.KIND_PUBLICATION_TEXTS, new AiTranslateJob.Input(job.model(), job.from(),
            job.to(), job.title(), job.segments(), job.userKey(), reservedInput), params, size, estimate, List.of());
    }

    // ---- a reviewer's check (Q73d-2) --------------------------------------------------------------------------

    /**
     * {@value #TRANSLATION_CHECK_REQUEST}: a reviewer of a publication ({@code qb.review.publication}, an operator's
     * member only of the operator's sponsors: the publication is read through the reviewer's dataset) asks the AI to
     * compare its translations into one language (the version's texts in it and the publication's own) with their
     * base texts. For reference only (D-Q73-4). Charged to the reviewer's (the platform's) AI usage, never the
     * sponsor's; the same settings, locks and limits as every request, no AI notice (a reviewer is not a sponsor).
     */
    public static ProcessDefinition<CheckRequestInput, RequestOutput, ProcessContext> checkRequest(ZoneId zone,
        AiUserKeys userKeys) {
        return ProcessDefinition.define(TRANSLATION_CHECK_REQUEST, 1, CheckRequestInput.class, RequestOutput.class,
            ProcessContext.class, pb -> {
                pb.description("Asks the AI to compare a publication's translations in one language with its base "
                        + "texts, for its reviewer.")
                    .permissions(QbPermissions.REVIEW_PUBLICATION)
                    .contextFactory((start, input) -> {
                        ProcessContext ctx = new ProcessContext(start);
                        ctx.put(INPUT, input);
                        ctx.put(PUBLICATION_ID, input.publicationId());
                        return ctx;
                    })
                    .outputMapper(ctx -> ctx.get(OUTPUT, RequestOutput.class))
                    // F-ban-coverage: a banned reviewer's still valid token is refused before anything else (it starts
                    // a billed job).
                    .steps(CallerChecks::refuseBanned)
                    .step("Load the settings", loadSettings())
                    .step("Load the publication", LoadEntity.by(QbPublications.defaultDataset(
                        QbPublications.PUBLICATION), PUBLICATION_ID, PUBLICATION))
                    .compute("Find its version", (metadata, ctx) -> {
                        EntityInstance publication = (EntityInstance) ctx.get(PUBLICATION);
                        Object version = publication.get("pendingVersionId") != null
                            ? publication.get("pendingVersionId") : publication.get("versionId");
                        if (version == null) {
                            throw new EntityNotFoundException("The publication has no version");
                        }
                        ctx.put(VERSION_ID, QuizEditing.uuid(version));
                        ctx.put(QuizEditing.QUIZ_ID, QuizEditing.uuid(publication.get("quizId")));
                    })
                    .step("Load the version", LoadEntity.by(QbContent.defaultDataset(QbContent.VERSION), VERSION_ID,
                        VERSION))
                    .compute("Prepare the request", (metadata, ctx) -> prepareCheck(ctx, userKeys));
                limited(pb, zone);
                pb.step("Start the job", StartExternalJob.<ProcessContext>of(AiCheckJob.TYPE,
                        ctx -> ctx.get(JOB_INPUT))
                        .reference(ctx -> "publication:" + ctx.get(PUBLICATION_ID))
                        .outputKey(EXTERNAL_JOB_ID))
                    .compute("Record the job", (metadata, ctx) -> record(ctx, zone));
            });
    }

    static void prepareCheck(ProcessContext ctx, AiUserKeys userKeys) {
        CheckRequestInput input = ctx.get(INPUT, CheckRequestInput.class);
        AiSettings settings = settings(ctx);
        List<Violation> problems = new ArrayList<>(settings.problems());
        EntityInstance publication = (EntityInstance) ctx.get(PUBLICATION);
        EntityInstance version = (EntityInstance) ctx.get(VERSION);
        String base = String.valueOf((Object) version.get("language"));
        if (input.language().equals(base)
            || !PublicationLanguages.offered(publication.get("languages"), base).contains(input.language())) {
            problems.add(new Violation("language", ContentCodes.TRANSLATION_LANGUAGE, "The publication does not "
                + "offer " + input.language() + " besides its base", Map.of("language", input.language())));
        }
        List<AiCheckJob.Pair> pairs = AiTranslations.checkPairs(com.jabiz.quizbuks.content.QuizSnapshots.fromJson(
            String.valueOf((Object) version.get("content"))), input.language(), publication);
        if (pairs.isEmpty()) {
            problems.add(new Violation("language", AiCodes.NOTHING_TO_CHECK, "Nothing is translated into "
                + input.language(), Map.of("language", input.language())));
        }
        AiCheckJob.Input job = new AiCheckJob.Input(settings.model(), base, input.language(), pairs,
            userKeys.of(ctx.request().actorId()), null);
        int size = bytes(JSON.writeValueAsString(job));
        if (size > AiCheckJob.MAX_JOB_INPUT_BYTES) {
            problems.add(new Violation(null, AiCodes.INPUT_TOO_LARGE, "The request is " + size + " bytes, more than "
                + AiCheckJob.MAX_JOB_INPUT_BYTES, Map.of("size", size, "max", AiCheckJob.MAX_JOB_INPUT_BYTES)));
        }
        List<List<AiCheckJob.Pair>> batches = AiCheckJob.batches(pairs);
        int largest = 0;
        for (List<AiCheckJob.Pair> batch : batches) {
            largest = Math.max(largest, bytes(AiCheckPrompt.SYSTEM) + bytes(AiCheckPrompt.user(job, batch, JSON)));
        }
        long reservedInput = AiLimits.reservedInput(largest, 0);
        Map<String, Object> params = new LinkedHashMap<>();
        params.put("language", input.language());
        params.put("from", base);
        params.put("publicationId", input.publicationId().toString());
        params.put("pairs", pairs.size());
        params.put("batches", Math.max(1, batches.size()));
        params.put("reservedInputTokens", reservedInput);
        long estimate = (long) AiQuestionsJob.ATTEMPTS * Math.max(1, batches.size())
            * (reservedInput + AiCheckJob.BATCH_MAX_TOKENS);
        prepared(ctx, new Common(problems, settings, List.of()), QbAi.KIND_TRANSLATION_CHECK,
            new AiCheckJob.Input(job.model(), job.from(), job.to(), job.pairs(), job.userKey(), reservedInput), params,
            size, estimate, List.of());
    }

    static void checkLimits(ProcessContext ctx, ZoneId zone) {
        Object quizKey = ctx.get(QuizEditing.QUIZ_ID);
        String quizId = String.valueOf(quizKey);
        List<EntityInstance> open = rows(ctx, OPEN);
        // One job of each kind a quiz at a time: covers may be drawn while questions are written. A request that names
        // no quiz (the site's draft, F-C7) is not held by this; it is held to one at a time by its own check.
        String kind = (String) ctx.get(KIND);
        boolean quizBusy = quizKey != null && open.stream().anyMatch(job ->
            quizId.equals(String.valueOf((Object) job.get("quizId"))) && kind.equals(job.get("kind")));
        long openEstimate = 0;
        for (EntityInstance job : open) {
            openEstimate += QuizEditing.number(job.get("estimatedTokens"));
        }
        String sponsorId = ctx.request().actorId();
        EntityInstance mine = usageRow(ctx, sponsorId);
        EntityInstance everybody = usageRow(ctx, QbAi.EVERYBODY);
        // The platform's own jobs in the Sponsor's name (the company name's translations) are not theirs to wait for:
        // they hold none of the Sponsor's jobs at a time, though their tokens are reserved as every job's.
        int sponsorsOwn = (int) open.stream().filter(job -> !QbAi.platformPaid(job.get("kind"))).count();
        AiLimits.Standing standing = new AiLimits.Standing(sponsorsOwn, quizBusy, rows(ctx, TODAY).size(),
            tokens(mine), openEstimate, tokens(everybody), globalOpenEstimate(ctx));
        long estimate = (long) ctx.get(ESTIMATE);
        List<Violation> problems = AiLimits.problems(ctx.get(SETTINGS, AiSettings.class).limits(), standing,
            estimate, ctx.opTime(), zone);
        if (!problems.isEmpty()) {
            throw new BusinessRuleViolationException(problems);
        }
        // F-M9: the AI fee, frozen on the job to come (a charged kind reserves the most it may cost of the credit).
        AiFees.reserve(ctx, ctx.get(SETTINGS, AiSettings.class), feeQuote(ctx));
    }

    /**
     * F-M9b: the fee's quote of the job to come, as {@link #prepared} left it: what the request reserves and what its
     * quote answers, from the one computation.
     */
    static AiFees.Quote feeQuote(ProcessContext ctx) {
        String kind = (String) ctx.get(KIND);
        AiSettings settings = ctx.get(SETTINGS, AiSettings.class);
        boolean site = QbAi.KIND_SITE_PROFILE.equals(kind);
        return AiFees.quote(ctx, settings, kind, () -> mostOfAttempt(toCome(ctx), settings.fee()),
            site ? SiteProfileJob.ATTEMPTS : QbAi.KIND_CONSULT.equals(kind) ? ConsultJob.ATTEMPTS
                : AiQuestionsJob.ATTEMPTS, site ? AiFees.SITE_SEARCHES : 0,
            !ctx.contains(PDF_FILES) || ((List<?>) ctx.get(PDF_FILES)).isEmpty());
    }

    /** The job a request is about to record, as {@link #unrecordedAttempt} reads a job: its kind, model, size and params. */
    private static EntityInstance toCome(ProcessContext ctx) {
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("kind", ctx.get(KIND));
        values.put("model", ctx.get(MODEL));
        values.put("inputBytes", BigDecimal.valueOf((int) ctx.get(INPUT_BYTES)));
        values.put("params", ctx.get(JOB_PARAMS));
        return new EntityInstance("new", QbAi.JOB, 1, null, values);
    }

    /** What everybody's unfinished jobs may still use ({@value #OPEN_TEMPLATE}'s one row). */
    @SuppressWarnings("unchecked")
    static long globalOpenEstimate(ProcessContext ctx) {
        List<Map<String, Object>> found = (List<Map<String, Object>>) ctx.get(GLOBAL_OPEN);
        return found == null || found.isEmpty() ? 0 : QuizEditing.number(found.getFirst().get("openEstimate"));
    }

    static void record(ProcessContext ctx, ZoneId zone) {
        int size = (int) ctx.get(INPUT_BYTES);
        long estimate = (long) ctx.get(ESTIMATE);
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("externalJobId", String.valueOf((Object) ctx.get(EXTERNAL_JOB_ID)));
        values.put("sponsorId", ctx.request().actorId());
        values.put("quizId", ctx.get(QuizEditing.QUIZ_ID));
        values.put("kind", ctx.get(KIND));
        values.put("params", ctx.get(JOB_PARAMS));
        values.put("model", ctx.get(MODEL));
        values.put("status", QbAi.QUEUED);
        values.put("inputBytes", BigDecimal.valueOf(size));
        values.put("estimatedTokens", BigDecimal.valueOf(estimate));
        values.put("inputTokens", BigDecimal.ZERO);
        values.put("outputTokens", BigDecimal.ZERO);
        values.put("requestedAt", ctx.opTime());
        values.put("zone", zone.getId());
        values.putAll(AiFees.recordValues(ctx));
        Object id = ctx.changes().insert(QbAi.JOB, values);
        ctx.put(OUTPUT, new RequestOutput(String.valueOf(id), String.valueOf((Object) ctx.get(EXTERNAL_JOB_ID)), QbAi.QUEUED,
            estimate));
    }

    // ---- the job's outcome -----------------------------------------------------------------------------------------

    public static ProcessDefinition<ExternalJobCompletion, JobOutput, ProcessContext> completed(ZoneId zone) {
        return ProcessDefinition.define(COMPLETED, 1, ExternalJobCompletion.class, JobOutput.class,
            ProcessContext.class, pb -> pb
                .description("Keeps the AI's candidate questions for the sponsor's review and counts the usage.")
                .permissions(QbPermissions.AI_SYSTEM)
                .internal()
                .contextFactory(AiProcesses::context)
                .outputMapper(AiProcesses::jobOutput)
                .step("Lock the sponsor's AI requests", HoldLock.<ProcessContext>exclusive(
                    ctx -> QbAi.lockName(ctx.get(INPUT, ExternalJobCompletion.class).requestedBy())))
                .step("Lock everybody's usage", HoldLock.<ProcessContext>exclusive(ctx -> QbAi.GLOBAL_LOCK))
                .step("Load the job, the usage and who holds the drafted link name", outcomeReads(zone,
                    ctx -> ctx.get(INPUT, ExternalJobCompletion.class).jobId(),
                    ctx -> ctx.get(INPUT, ExternalJobCompletion.class).requestedBy(),
                    ctx -> ctx.get(INPUT, ExternalJobCompletion.class).finishedTime(), true))
                // F-M10: a reviewer's translation check is paid by the platform and counts towards the dollar alert: the
                // month's dollars are read before this job's cost is written, and its cost is added to them.
                .step("Read the platform's AI dollars of the month", HelpCostGauge.<ProcessContext>read(
                    ctx -> unfinishedCheck(ctx, ctx.get(INPUT, ExternalJobCompletion.class).requestedBy()),
                    ctx -> ctx.get(INPUT, ExternalJobCompletion.class).finishedTime(), zone))
                .compute("Keep the candidates", (metadata, ctx) -> complete(ctx, zone))
                // Three languages, package 2: a company's name goes onto the onboarding in a transaction of its own.
                .step("Hand the company's name on", com.jabiz.runtime.process.steps.PublishEvent.<ProcessContext>when(
                    ctx -> ctx.contains(CompanyNameJobs.READY), CompanyNameJobs.READY_EVENT,
                    ctx -> Map.of("aiJobId", ctx.get(CompanyNameJobs.READY, String.class))))
                .step("Ask the sponsor to review the draft", CreateTask.<ProcessContext>when(
                    SiteProfileProcesses::draftReady, SiteProfileProcesses::reviewTask))
                .compute("Work out the share of the alert", (metadata, ctx) -> HelpCostGauge.share(ctx,
                    ctx.get(INPUT, ExternalJobCompletion.class).finishedTime(), zone, checkCost(ctx)))
                .afterCommit("Show the dollars on the gauge", HelpUsageGauge.class, NoMetadata.INSTANCE));
    }

    public static ProcessDefinition<ExternalJobFailure, JobOutput, ProcessContext> failed(ZoneId zone) {
        return ProcessDefinition.define(FAILED, 1, ExternalJobFailure.class, JobOutput.class,
            ProcessContext.class, pb -> pb
                .description("Records that an AI job failed and counts its usage.")
                .permissions(QbPermissions.AI_SYSTEM)
                .internal()
                .contextFactory(AiProcesses::context)
                .outputMapper(AiProcesses::jobOutput)
                .step("Lock the sponsor's AI requests", HoldLock.<ProcessContext>exclusive(
                    ctx -> QbAi.lockName(ctx.get(INPUT, ExternalJobFailure.class).requestedBy())))
                .step("Lock everybody's usage", HoldLock.<ProcessContext>exclusive(ctx -> QbAi.GLOBAL_LOCK))
                .step("Load the job and the usage", outcomeReads(zone,
                    ctx -> ctx.get(INPUT, ExternalJobFailure.class).jobId(),
                    ctx -> ctx.get(INPUT, ExternalJobFailure.class).requestedBy(),
                    ctx -> ctx.get(INPUT, ExternalJobFailure.class).finishedTime(), false))
                .step("Read the platform's AI dollars of the month", HelpCostGauge.<ProcessContext>read(
                    ctx -> unfinishedCheck(ctx, ctx.get(INPUT, ExternalJobFailure.class).requestedBy()),
                    ctx -> ctx.get(INPUT, ExternalJobFailure.class).finishedTime(), zone))
                .compute("Record the failure", (metadata, ctx) -> fail(ctx, zone))
                .compute("Work out the share of the alert", (metadata, ctx) -> HelpCostGauge.share(ctx,
                    ctx.get(INPUT, ExternalJobFailure.class).finishedTime(), zone, checkCost(ctx)))
                .afterCommit("Show the dollars on the gauge", HelpUsageGauge.class, NoMetadata.INSTANCE));
    }

    static ProcessContext context(com.jabiz.process.ProcessStart start, Object input) {
        ProcessContext ctx = new ProcessContext(start);
        ctx.put(INPUT, input);
        return ctx;
    }

    static JobOutput jobOutput(ProcessContext ctx) {
        JobOutput output = (JobOutput) ctx.get(OUTPUT);
        return output == null ? new JobOutput(null, null) : output;
    }

    private static com.jabiz.process.StepSpec<QueryEntities.AllMetadata<ProcessContext>, ProcessContext>
        outcomeReads(ZoneId zone, java.util.function.Function<ProcessContext, String> jobId,
            java.util.function.Function<ProcessContext, String> sponsorId,
            java.util.function.Function<ProcessContext, Instant> finished, boolean withHandles) {
        List<QueryEntities.Metadata<ProcessContext>> queries = new ArrayList<>(List.of(
            QueryEntities.query(QbAi.defaultDataset(QbAi.JOB), ctx -> EntityQuery.builder()
                .where(new QueryPredicate.Eq("externalJobId", jobId.apply(ctx))).limit(1).build(), JOB),
            QueryEntities.query(QbAi.defaultDataset(QbAi.USAGE), ctx -> usageOf(sponsorId.apply(ctx),
                AiLimits.month(finished.apply(ctx), zone)), USAGE),
            settingsQuery()));
        // F-M9: the sponsor's AI credit and charged jobs, in the same statement (a charged job's fee is settled here).
        queries.addAll(AiFees.queries(sponsorId, false));
        // The AI consultation (board SAI): its answer waiting for this job and the consultation, in the same statement
        // (none for any other job: its reference names no consultation).
        queries.addAll(ConsultOutcomes.queries(jobId));
        if (withHandles) {
            // In the same statement as the rest (F-C7): who holds the link name a site draft proposes; no names for
            // any other job.
            queries.add(QueryEntities.query(com.jabiz.quizbuks.page.QbSponsorPages.DEFAULT_DATASET,
                SiteProfileProcesses::handlesQuery, SiteProfileProcesses.HANDLES));
        }
        @SuppressWarnings("unchecked")
        QueryEntities.Metadata<ProcessContext>[] all = queries.toArray(new QueryEntities.Metadata[0]);
        return QueryEntities.<ProcessContext>all(all);
    }

    /** The job of the outcome, when it is the requester's and not finished yet; null otherwise (nothing to do). */
    static EntityInstance unfinished(ProcessContext ctx, String requestedBy) {
        EntityInstance job = first(ctx, JOB);
        if (job == null || !requestedBy.equals(job.get("sponsorId")) || job.get("finishedAt") != null) {
            return null;
        }
        return job;
    }

    static void complete(ProcessContext ctx, ZoneId zone) {
        ExternalJobCompletion completion = ctx.get(INPUT, ExternalJobCompletion.class);
        EntityInstance job = unfinished(ctx, completion.requestedBy());
        if (job == null) {
            return;
        }
        ClaudeApi.Usage usage = charged(completion.usage(), completion.unrecordedAttempts(), job);
        String month = AiLimits.month(completion.finishedTime(), zone);
        if (QbAi.KIND_SITE_PROFILE.equals(job.get("kind"))) {
            SiteProfileProcesses.completeSite(ctx, completion, job, usage, month);
            return;
        }
        if (QbAi.KIND_COVER.equals(job.get("kind"))) {
            completeCover(ctx, completion, job, usage, month);
            return;
        }
        if (QbAi.KIND_TRANSLATION.equals(job.get("kind")) || QbAi.KIND_PUBLICATION_TEXTS.equals(job.get("kind"))
            || QbAi.KIND_COMPANY_NAME.equals(job.get("kind")) || QbAi.KIND_SKILL_TEXTS.equals(job.get("kind"))) {
            completeTranslation(ctx, completion, job, usage, month);
            if (QbAi.KIND_COMPANY_NAME.equals(job.get("kind"))
                && QbAi.READY.equals(ctx.get(OUTPUT, JobOutput.class).status())) {
                ctx.put(CompanyNameJobs.READY, String.valueOf(job.id()));
            }
            return;
        }
        if (QbAi.KIND_TRANSLATION_CHECK.equals(job.get("kind"))) {
            completeCheck(ctx, completion, job, usage, month);
            return;
        }
        if (QbAi.KIND_CONSULT.equals(job.get("kind"))) {
            ConsultOutcomes.complete(ctx, completion, job, usage, month);
            return;
        }
        AiQuestionsJob.Result result = completion.result(AiQuestionsJob.Result.class);
        BigDecimal cost = AiCost.of(job.get("model"), result.servedModel(), usage, settings(ctx).price());
        Map<String, Object> values = finished(usage, cost, completion.attempts(), completion.finishedTime());
        AiFees.settle(ctx, job, values, usage(completion.usage()), result.servedModel(), cost, BigDecimal.ZERO,
            completion.finishedTime());
        boolean failed = false;
        if (QbAi.QUEUED.equals(job.get("status"))) {
            values.put("servedModel", result.servedModel());
            Map<String, Object> params = params(job);
            int count = ((Number) params.getOrDefault("count", AiQuestionsJob.MAX_COUNT)).intValue();
            List<Integer> materialNos = numbers(params.get("materialNos"));
            // Checked again as stored: the handler's check is not the last word.
            AiCandidates.Checked checked = AiCandidates.check(result.candidates(), count, materialNos);
            int invalid = result.invalid() + checked.invalid();
            values.put("invalidCount", BigDecimal.valueOf(invalid));
            if (checked.valid().isEmpty()) {
                failed = true;
                values.put("status", QbAi.FAILED);
                values.put("candidateCount", BigDecimal.ZERO);
                values.put("failureCode", AiCodes.NO_CANDIDATES);
                values.put("failureMessage", "None of the " + invalid + " candidates met the content rules");
            } else {
                values.put("status", QbAi.READY);
                values.put("candidates", candidatesJson(checked.valid()));
                values.put("candidateCount", BigDecimal.valueOf(checked.valid().size()));
                values.put("expiresAt", completion.finishedTime().plus(Duration.ofDays(settings(ctx).expireDays())));
            }
        }
        ctx.changes().update(QbAi.JOB, job.id(), job.version(), values);
        addUsage(ctx, completion.requestedBy(), month, usage, cost, failed);
        ctx.put(OUTPUT, new JobOutput(String.valueOf(job.id()), (String) values.getOrDefault("status",
            job.get("status"))));
    }

    /**
     * A cover job's result (Q98a: AI covers were withdrawn): a job of before the withdrawal that the platform still
     * completed is charged and closed as failed, its pictures referred to by nothing (the sweep takes them).
     */
    private static void completeCover(ProcessContext ctx, ExternalJobCompletion completion, EntityInstance job,
        ClaudeApi.Usage usage, String month) {
        BigDecimal cost = AiCost.of(job.get("model"), (String) job.get("model"), usage, settings(ctx).price());
        Map<String, Object> values = finished(usage, cost, completion.attempts(), completion.finishedTime());
        AiFees.settle(ctx, job, values, usage(completion.usage()), (String) job.get("model"), cost, BigDecimal.ZERO,
            completion.finishedTime());
        if (QbAi.QUEUED.equals(job.get("status"))) {
            values.put("status", QbAi.FAILED);
            values.put("failureCode", AiCodes.COVER_WITHDRAWN);
            values.put("failureMessage", "AI covers were withdrawn");
            clearCovers(values, job);
        }
        ctx.changes().update(QbAi.JOB, job.id(), job.version(), values);
        addUsage(ctx, completion.requestedBy(), month, usage, cost, true);
        ctx.put(OUTPUT, new JobOutput(String.valueOf(job.id()), (String) values.getOrDefault("status",
            job.get("status"))));
    }

    /**
     * A translation job's result (Q73d-1): its candidates checked again and kept for the sponsor's review
     * ({@code READY}), never written into the quiz here; none usable is {@code FAILED} ({@link AiCodes#NO_CANDIDATES}).
     */
    private static void completeTranslation(ProcessContext ctx, ExternalJobCompletion completion, EntityInstance job,
        ClaudeApi.Usage usage, String month) {
        AiTranslateJob.Result result = completion.result(AiTranslateJob.Result.class);
        BigDecimal cost = AiCost.of(job.get("model"), result.servedModel(), usage, settings(ctx).price());
        Map<String, Object> values = finished(usage, cost, completion.attempts(), completion.finishedTime());
        AiFees.settle(ctx, job, values, usage(completion.usage()), result.servedModel(), cost, BigDecimal.ZERO,
            completion.finishedTime());
        boolean failed = false;
        if (QbAi.QUEUED.equals(job.get("status"))) {
            values.put("servedModel", result.servedModel());
            // A quiz's elements, or (Q73d-2) a publication's fields, each within its limit.
            AiTranslations.Checked checked = QbAi.KIND_COMPANY_NAME.equals(job.get("kind"))
                ? AiTranslations.check(result.translations(), key -> CompanyNameJobs.KEY.equals(key)
                    ? CompanyNameJobs.MAX_LENGTH : null)
                : QbAi.KIND_SKILL_TEXTS.equals(job.get("kind"))
                ? AiTranslations.check(result.translations(), SkillTranslateProcesses::maxLength)
                : QbAi.KIND_PUBLICATION_TEXTS.equals(job.get("kind"))
                ? AiTranslations.check(result.translations(), key -> {
                    String field = publicationField(key);
                    return field == null ? null : publicationMaxLength(field);
                })
                : AiTranslations.check(result.translations());
            int invalid = result.invalid() + checked.invalid();
            values.put("invalidCount", BigDecimal.valueOf(invalid));
            values.put("candidateCount", BigDecimal.valueOf(checked.valid().size()));
            if (checked.valid().isEmpty()) {
                failed = true;
                values.put("status", QbAi.FAILED);
                values.put("failureCode", AiCodes.NO_CANDIDATES);
                values.put("failureMessage", "None of the " + invalid + " translations was usable");
            } else {
                values.put("status", QbAi.READY);
                values.put("candidates", AiTranslations.toJson(String.valueOf(params(job).get("language")),
                    checked.valid()));
                values.put("expiresAt", completion.finishedTime().plus(Duration.ofDays(settings(ctx).expireDays())));
            }
        }
        ctx.changes().update(QbAi.JOB, job.id(), job.version(), values);
        addUsage(ctx, completion.requestedBy(), month, usage, cost, failed);
        ctx.put(OUTPUT, new JobOutput(String.valueOf(job.id()), (String) values.getOrDefault("status",
            job.get("status"))));
    }

    /**
     * A reviewer's check (Q73d-2): the verdicts kept with the pairs they are about while the reviewers look
     * ({@code READY} until they expire); none usable is {@code FAILED}.
     */
    private static void completeCheck(ProcessContext ctx, ExternalJobCompletion completion, EntityInstance job,
        ClaudeApi.Usage usage, String month) {
        AiCheckJob.Result result = completion.result(AiCheckJob.Result.class);
        BigDecimal cost = AiCost.of(job.get("model"), result.servedModel(), usage, settings(ctx).price());
        Map<String, Object> values = finished(usage, cost, completion.attempts(), completion.finishedTime());
        AiFees.settle(ctx, job, values, usage(completion.usage()), result.servedModel(), cost, BigDecimal.ZERO,
            completion.finishedTime());
        boolean failed = false;
        if (QbAi.QUEUED.equals(job.get("status"))) {
            values.put("servedModel", result.servedModel());
            List<AiCheckJob.Finding> findings = result.findings().stream().filter(f -> f.key() != null).toList();
            values.put("invalidCount", BigDecimal.valueOf(result.invalid() + result.findings().size()
                - findings.size()));
            values.put("candidateCount", BigDecimal.valueOf(findings.size()));
            if (findings.isEmpty()) {
                failed = true;
                values.put("status", QbAi.FAILED);
                values.put("failureCode", AiCodes.NO_CANDIDATES);
                values.put("failureMessage", "None of the verdicts was usable");
            } else {
                values.put("status", QbAi.READY);
                values.put("candidates", AiTranslations.checkJson(String.valueOf(params(job).get("language")),
                    findings));
                values.put("expiresAt", completion.finishedTime().plus(Duration.ofDays(settings(ctx).expireDays())));
            }
        }
        ctx.changes().update(QbAi.JOB, job.id(), job.version(), values);
        addUsage(ctx, completion.requestedBy(), month, usage, cost, failed);
        ctx.put(CHECK_COST, cost);
        ctx.put(OUTPUT, new JobOutput(String.valueOf(job.id()), (String) values.getOrDefault("status",
            job.get("status"))));
    }

    /** Set to the cost when the outcome finished a reviewer's translation check (it counts towards the dollar alert). */
    static final String CHECK_COST = "checkCost";

    static BigDecimal checkCost(ProcessContext ctx) {
        return ctx.contains(CHECK_COST) ? (BigDecimal) ctx.get(CHECK_COST) : null;
    }

    /** Whether the outcome is of a reviewer's translation check still unfinished (the dollars are read for it only). */
    static boolean unfinishedCheck(ProcessContext ctx, String requestedBy) {
        EntityInstance job = unfinished(ctx, requestedBy);
        return job != null && QbAi.KIND_TRANSLATION_CHECK.equals(job.get("kind"));
    }

    static void fail(ProcessContext ctx, ZoneId zone) {
        ExternalJobFailure failure = ctx.get(INPUT, ExternalJobFailure.class);
        EntityInstance job = unfinished(ctx, failure.requestedBy());
        if (job == null) {
            return;
        }
        ClaudeApi.Usage usage = charged(failure.usage(), failure.unrecordedAttempts(), job);
        BigDecimal cost = AiCost.of(job.get("model"), null, usage, settings(ctx).price());
        Map<String, Object> values = finished(usage, cost, failure.attempts(), failure.finishedTime());
        // A consultation's answer that failed is not charged to the Sponsor (board SAI-s ⑤: 「这次没有扣额度」): what its
        // attempts used is the platform's, counted in the usage as every failure's.
        AiFees.settle(ctx, job, values, QbAi.KIND_CONSULT.equals(job.get("kind")) ? new ClaudeApi.Usage(0, 0)
            : usage(failure.usage()), null, cost, BigDecimal.ZERO, failure.finishedTime());
        if (QbAi.QUEUED.equals(job.get("status"))) {
            values.put("status", QbAi.FAILED);
            values.put("failureCode", clip(failure.errorCode(), 100));
            values.put("failureMessage", clip(failure.errorMessage(), QbAi.FAILURE_MESSAGE_LENGTH));
        }
        ctx.changes().update(QbAi.JOB, job.id(), job.version(), values);
        addUsage(ctx, failure.requestedBy(), AiLimits.month(failure.finishedTime(), zone), usage, cost, true);
        // A consultation's answer the AI did not answer: not counted, the person tries again (board SAI ⑤).
        ConsultOutcomes.notAnswered(ctx, job, failure.finishedTime());
        if (QbAi.KIND_TRANSLATION_CHECK.equals(job.get("kind"))) {
            ctx.put(CHECK_COST, cost);
        }
        ctx.put(OUTPUT, new JobOutput(String.valueOf(job.id()), (String) values.getOrDefault("status",
            job.get("status"))));
    }

    /**
     * The usage the provider's answers reported, by metric, as the platform added it up: the estimates of the calls that
     * got no answer are not in it ({@link AiUsageMetrics}, F-M9 H1; {@link #charged} adds them).
     */
    static ClaudeApi.Usage usage(Map<String, Long> metrics) {
        return new ClaudeApi.Usage(metrics.getOrDefault(AiQuestionsJob.INPUT_TOKENS, 0L),
            metrics.getOrDefault(AiQuestionsJob.OUTPUT_TOKENS, 0L),
            metrics.getOrDefault(AiQuestionsJob.FALLBACK_INPUT_TOKENS, 0L),
            metrics.getOrDefault(AiQuestionsJob.FALLBACK_OUTPUT_TOKENS, 0L),
            metrics.getOrDefault(AiQuestionsJob.LONG_INPUT_TOKENS, 0L),
            metrics.getOrDefault(AiQuestionsJob.LONG_OUTPUT_TOKENS, 0L));
    }

    /**
     * What a finished job is charged: the usage its attempts recorded, and for each attempt that ended without
     * recording any ({@code unrecordedAttempts}, platform decision D52 item 5: its instance died, or it timed out,
     * before it could report) what {@link ClaudeApi#unanswered} charges an attempt that got no answer, since the
     * provider may have billed it all the same (W-6). A late instance's own usage, recorded before the outcome ran,
     * is in {@code metrics} and that attempt is no longer counted, so nothing is charged twice.
     */
    static ClaudeApi.Usage charged(Map<String, Long> metrics, int unrecordedAttempts, EntityInstance job) {
        // F-M9 (H1): the answered usage and the handlers' estimates of the calls that got no answer, both charged.
        ClaudeApi.Usage answered = usage(metrics);
        ClaudeApi.Usage estimated = AiUsageMetrics.estimated(metrics);
        ClaudeApi.Usage recorded = new ClaudeApi.Usage(answered.inputTokens() + estimated.inputTokens(),
            answered.outputTokens() + estimated.outputTokens(), answered.fallbackInputTokens(),
            answered.fallbackOutputTokens(), answered.longPromptInputTokens() + estimated.longPromptInputTokens(),
            answered.longPromptOutputTokens() + estimated.longPromptOutputTokens());
        if (unrecordedAttempts <= 0) {
            return recorded;
        }
        ClaudeApi.Usage each = unrecordedAttempt(job);
        long n = unrecordedAttempts;
        return new ClaudeApi.Usage(recorded.inputTokens() + n * each.inputTokens(),
            recorded.outputTokens() + n * each.outputTokens(), recorded.fallbackInputTokens(),
            recorded.fallbackOutputTokens(), recorded.longPromptInputTokens() + n * each.longPromptInputTokens(),
            recorded.longPromptOutputTokens() + n * each.longPromptOutputTokens());
    }

    /**
     * One unrecorded attempt of the job, from its stored parameters: the input it reserved for an attempt
     * ({@code reservedInputTokens}: the text's estimate, and the pages of a request with PDF documents) and all the
     * output it asked for ({@link ClaudeApi#maxTokens} of its count; {@link AiCoverJob#maxTokens} of its style for
     * covers),
     * at the requested model's long-prompt rate when the input is above that line, as a recorded call would be.
     */
    static ClaudeApi.Usage unrecordedAttempt(EntityInstance job) {
        Map<String, Object> params = params(job);
        long input = params.get("reservedInputTokens") instanceof Number reserved ? reserved.longValue()
            : AiLimits.reservedInput(QuizEditing.number(job.get("inputBytes")), 0);
        if (QbAi.KIND_CONSULT.equals(job.get("kind"))) {
            // One call of the consultation: its reserved input and all the output a turn may use.
            return ClaudeCalls.priced(job.get("model"), ClaudeApi.unrecorded(input, ConsultJob.MAX_TOKENS));
        }
        if (QbAi.KIND_SITE_PROFILE.equals(job.get("kind"))) {
            // F-C7: one call of the web reader, with the pages it may fetch and all the output it asks for.
            int output = params.get("maxOutputTokens") instanceof Number asked ? asked.intValue()
                : SiteProfileJob.MAX_OUTPUT_TOKENS;
            return ClaudeCalls.priced(job.get("model"), ClaudeApi.unrecorded(input, output));
        }
        if (QbAi.KIND_TRANSLATION.equals(job.get("kind")) || QbAi.KIND_PUBLICATION_TEXTS.equals(job.get("kind"))
            || QbAi.KIND_TRANSLATION_CHECK.equals(job.get("kind")) || QbAi.KIND_COMPANY_NAME.equals(job.get("kind"))
            || QbAi.KIND_SKILL_TEXTS.equals(job.get("kind"))) {
            // Every batch's call (Q73d): its reserved input and all the output it asks for.
            int batches = Math.max(1, ((Number) params.getOrDefault("batches", 1)).intValue());
            int perCall = QbAi.KIND_TRANSLATION_CHECK.equals(job.get("kind")) ? AiCheckJob.BATCH_MAX_TOKENS
                : AiTranslateJob.BATCH_MAX_TOKENS;
            return ClaudeCalls.priced(job.get("model"), ClaudeApi.unrecorded(input * batches, perCall * batches));
        }
        int maxTokens = QbAi.KIND_COVER.equals(job.get("kind"))
            ? AiCoverJob.maxTokens(String.valueOf(params.getOrDefault("style", AiCoverJob.GRAPHIC)))
            : ClaudeApi.maxTokens(((Number) params.getOrDefault("count", AiQuestionsJob.MAX_COUNT)).intValue());
        return ClaudeCalls.priced(job.get("model"), ClaudeApi.unrecorded(input, maxTokens));
    }

    /**
     * F-M9 (#692 review M1 and re-review): what one attempt of the job reserves. A website draft is the web reader's
     * calls, each at most the pages and output the job allows, or the controlled limits below them
     * ({@code qb.ai.fee.site-profile.*}: what most jobs use, the rest the platform's, the coordinator's decision); the
     * other kinds are the calls {@link #unrecordedAttempt} counts.
     */
    static ClaudeApi.Usage mostOfAttempt(EntityInstance job, AiSettings.Fee fee) {
        if (!QbAi.KIND_SITE_PROFILE.equals(job.get("kind"))) {
            return unrecordedAttempt(job);
        }
        Map<String, Object> params = params(job);
        long input = params.get("reservedInputTokens") instanceof Number reserved ? reserved.longValue()
            : AiLimits.reservedInput(QuizEditing.number(job.get("inputBytes")), 0);
        int output = params.get("maxOutputTokens") instanceof Number asked ? asked.intValue()
            : SiteProfileJob.MAX_OUTPUT_TOKENS;
        if (fee.sitePages() != null) {
            input = Math.min(input, SiteProfileJob.reservedInput(fee.sitePages()));
        }
        if (fee.siteOutput() != null) {
            output = Math.min(output, fee.siteOutput());
        }
        return ClaudeWebResearch.attempt(job.get("model"), input, output,
            fee.siteCalls() == null ? ClaudeWebResearch.MAX_CALLS : fee.siteCalls());
    }

    static Map<String, Object> finished(ClaudeApi.Usage usage, BigDecimal cost, Integer attempts,
        Instant at) {
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("inputTokens", BigDecimal.valueOf(usage.inputTokens()));
        values.put("outputTokens", BigDecimal.valueOf(usage.outputTokens()));
        values.put("fallbackInputTokens", BigDecimal.valueOf(usage.fallbackInputTokens()));
        values.put("fallbackOutputTokens", BigDecimal.valueOf(usage.fallbackOutputTokens()));
        values.put("costUsd", cost);
        values.put("attempts", attempts == null ? null : BigDecimal.valueOf(attempts));
        values.put("finishedAt", at);
        return values;
    }

    /** Adds a finished job to the sponsor's month and to everybody's (under both locks). */
    static void addUsage(ProcessContext ctx, String sponsorId, String month, ClaudeApi.Usage usage,
        BigDecimal cost, boolean failed) {
        long in = usage.inputTokens();
        long out = usage.outputTokens();
        for (String who : List.of(sponsorId, QbAi.EVERYBODY)) {
            EntityInstance row = usageRow(ctx, who);
            if (row == null) {
                Map<String, Object> values = new LinkedHashMap<>();
                values.put("sponsorId", who);
                values.put("month", month);
                values.put("jobs", BigDecimal.ONE);
                values.put("failedJobs", failed ? BigDecimal.ONE : BigDecimal.ZERO);
                values.put("inputTokens", BigDecimal.valueOf(in));
                values.put("outputTokens", BigDecimal.valueOf(out));
                values.put("costUsd", cost);
                ctx.changes().insert(QbAi.USAGE, values);
            } else {
                Map<String, Object> values = new LinkedHashMap<>();
                values.put("jobs", BigDecimal.valueOf(QuizEditing.number(row.get("jobs")) + 1));
                if (failed) {
                    values.put("failedJobs", BigDecimal.valueOf(QuizEditing.number(row.get("failedJobs")) + 1));
                }
                values.put("inputTokens", BigDecimal.valueOf(QuizEditing.number(row.get("inputTokens")) + in));
                values.put("outputTokens", BigDecimal.valueOf(QuizEditing.number(row.get("outputTokens")) + out));
                if (cost != null) {
                    Object before = row.get("costUsd");
                    values.put("costUsd", (before == null ? BigDecimal.ZERO : new BigDecimal(before.toString()))
                        .add(cost));
                }
                ctx.changes().update(QbAi.USAGE, row.id(), row.version(), values);
            }
        }
    }

    // ---- a cancelled job ---------------------------------------------------------------------------------------------

    /**
     * {@value #CANCELLED_JOB}: both job types' {@code onCancelled}, run once by the platform when a cancelled job has
     * ended (at once when no attempt was running, otherwise after the running one), whoever cancelled it. Under the
     * sponsor's lock and everybody's, the job is closed and charged what its attempts used, as a failure is: the
     * platform's usage of every attempt (the cancelled one included), which the attempts recorded as they went
     * ({@code ClaudeCalls}: an unanswered call its estimate, the fallback model's and the long prompts' parts apart),
     * and the same estimate for each attempt that recorded nothing ({@link #charged}: one whose instance died).
     * A job cancelled before any attempt ran cost nothing and is charged nothing. A job an operator stopped while it
     * was still queued here is {@code CANCELLED} with {@link AiCodes#STOPPED}; the sponsor's own cancellation closed
     * it already ({@value #CANCEL}).
     */
    public static ProcessDefinition<ExternalJobCancellation, JobOutput, ProcessContext> cancelled(ZoneId zone) {
        return ProcessDefinition.define(CANCELLED_JOB, 1, ExternalJobCancellation.class, JobOutput.class,
            ProcessContext.class, pb -> pb
                .description("Closes a cancelled AI job and charges what its attempts used.")
                .permissions(QbPermissions.AI_SYSTEM)
                .internal()
                .contextFactory(AiProcesses::context)
                .outputMapper(AiProcesses::jobOutput)
                .step("Lock the sponsor's AI requests", HoldLock.<ProcessContext>exclusive(
                    ctx -> QbAi.lockName(ctx.get(INPUT, ExternalJobCancellation.class).requestedBy())))
                .step("Lock everybody's usage", HoldLock.<ProcessContext>exclusive(ctx -> QbAi.GLOBAL_LOCK))
                .step("Load the job and the usage", outcomeReads(zone,
                    ctx -> ctx.get(INPUT, ExternalJobCancellation.class).jobId(),
                    ctx -> ctx.get(INPUT, ExternalJobCancellation.class).requestedBy(),
                    ctx -> ctx.get(INPUT, ExternalJobCancellation.class).finishedTime(), false))
                .compute("Close the job", (metadata, ctx) -> closeCancelled(ctx, zone)));
    }

    static void closeCancelled(ProcessContext ctx, ZoneId zone) {
        ExternalJobCancellation cancellation = ctx.get(INPUT, ExternalJobCancellation.class);
        EntityInstance job = unfinished(ctx, cancellation.requestedBy());
        if (job == null) {
            return;
        }
        // Cancelled while it waited: no attempt ran, nothing was sent or billed.
        ClaudeApi.Usage usage = cancellation.attemptRan()
            ? charged(cancellation.usage(), cancellation.unrecordedAttempts(), job) : new ClaudeApi.Usage(0, 0);
        BigDecimal cost = AiCost.of(job.get("model"), null, usage, settings(ctx).price());
        Map<String, Object> values = finished(usage, cost, cancellation.attempts(), cancellation.finishedTime());
        AiFees.settle(ctx, job, values, cancellation.attemptRan() && !QbAi.KIND_CONSULT.equals(job.get("kind"))
            ? usage(cancellation.usage()) : new ClaudeApi.Usage(0, 0), null, cost, BigDecimal.ZERO,
            cancellation.finishedTime());
        if (QbAi.QUEUED.equals(job.get("status"))) {
            // Not the sponsor's own cancellation (that closed the job already): an operator's.
            values.put("status", QbAi.CANCELLED);
            values.put("failureCode", AiCodes.STOPPED);
            values.put("failureMessage", "Stopped at the platform");
            values.put("closedAt", cancellation.cancelledTime());
        }
        ctx.changes().update(QbAi.JOB, job.id(), job.version(), values);
        ConsultOutcomes.notAnswered(ctx, job, cancellation.finishedTime());
        if (cancellation.attemptRan()) {
            // A cancellation is no failure: counted among the jobs, not the failed ones (the admin's failure rate).
            addUsage(ctx, cancellation.requestedBy(), AiLimits.month(cancellation.finishedTime(), zone), usage, cost,
                false);
        }
        ctx.put(OUTPUT, new JobOutput(String.valueOf(job.id()), (String) values.getOrDefault("status",
            job.get("status"))));
    }

    // ---- accept ----------------------------------------------------------------------------------------------------

    public static ProcessDefinition<AcceptInput, AcceptOutput, ProcessContext> accept() {
        return ProcessDefinition.define(ACCEPT, 1, AcceptInput.class, AcceptOutput.class, ProcessContext.class,
            pb -> pb
                .description("Adds the AI candidates the sponsor reviewed to the quiz, as the sponsor left them.")
                .permissions(QbPermissions.AI_USE, QbPermissions.CONTENT_WRITE)
                .requiresVerifiedEmail()
                .steps(CallerChecks::refuseBanned)
                .contextFactory((start, input) -> {
                    ProcessContext ctx = new ProcessContext(start);
                    ctx.put(INPUT, input);
                    ctx.put(QuizEditing.QUIZ_ID, input.quizId());
                    return ctx;
                })
                .outputMapper(ctx -> ctx.get(OUTPUT, AcceptOutput.class))
                .steps(QuizEditing::lockAndLoad)
                .step("Lock the sponsor's AI requests", HoldLock.<ProcessContext>exclusive(
                    ctx -> QbAi.lockName(ctx.request().actorId())))
                .step("Load the job and the questions", QueryEntities.<ProcessContext>all(
                    jobById(ctx -> ctx.get(INPUT, AcceptInput.class).aiJobId()),
                    QueryEntities.query(QbContent.defaultDataset(QbContent.QUESTION),
                        ctx -> QuizEditing.ofQuiz(ctx.get(QuizEditing.QUIZ_ID)), QuizEditing.QUESTIONS)))
                // F-S6: the bank's limit, as in effect now.
                .step("Load the bank's limits", LoadParams.<ProcessContext>optional(ProcessContext::opTime,
                    BANK_LIMITS, com.jabiz.quizbuks.content.QuizBankLimits.PARAMS))
                .compute("Add the questions", (metadata, ctx) -> acceptQuestions(ctx)));
    }

    static void acceptQuestions(ProcessContext ctx) {
        AcceptInput input = ctx.get(INPUT, AcceptInput.class);
        EntityInstance quiz = QuizEditing.quiz(ctx);
        EntityInstance job = own(ctx);
        if (!input.quizId().toString().equals(String.valueOf((Object) job.get("quizId")))) {
            throw new EntityNotFoundException("AI job not found");
        }
        requireKind(job, QbAi.KIND_QUESTIONS);
        if (!QuizEditing.current(ctx, quiz, input.baseRevision())) {
            return;
        }
        if (QbContent.KIND_SURVEY.equals(quiz.get("kind"))) {
            // Candidates have correct options and points; a survey has neither (Q12, D-Q12-9).
            ctx.reject(new Violation("quizId", AiCodes.SURVEY_UNSUPPORTED, "Questions are not written for surveys",
                Map.of()));
            return;
        }
        requireReady(ctx, job);
        List<AiQuestionsJob.Candidate> candidates = candidates(job);
        List<EntityInstance> existing = QuizEditing.ordered(QuizEditing.list(ctx, QuizEditing.QUESTIONS));
        List<Violation> problems = new ArrayList<>();
        Set<Integer> seen = new HashSet<>();
        List<AiQuestionsJob.Candidate> accepted = new ArrayList<>();
        for (int i = 0; i < input.questions().size(); i++) {
            AcceptedQuestion question = input.questions().get(i);
            String path = "questions[" + i + "]";
            int no = question.candidateNo();
            if (no > candidates.size() || !seen.add(no)) {
                problems.add(new Violation(path + ".candidateNo", AiCodes.CANDIDATE_UNKNOWN, "Candidate " + no
                    + " is not one of the job's, or is given twice", Map.of("candidateNo", no)));
                continue;
            }
            List<AiQuestionsJob.Option> options = question.options().stream()
                .map(option -> new AiQuestionsJob.Option(option.text(), Boolean.TRUE.equals(option.correct())))
                .toList();
            AiQuestionsJob.Candidate reviewed = AiCandidates.clean(new AiQuestionsJob.Candidate(question.stem(),
                options, question.points(), candidates.get(no - 1).materials()), candidates.get(no - 1).materials());
            problems.addAll(AiCandidates.problems(reviewed, path, existing.size() + i + 1));
            accepted.add(reviewed);
        }
        // QB2: the group they go into is one of the quiz's (QB0 rule 1).
        String groupId = input.groupId() == null || input.groupId().isBlank() ? null : input.groupId().strip();
        if (groupId != null && com.jabiz.quizbuks.content.QuestionGroups.find(
            com.jabiz.quizbuks.content.QuestionGroups.parse(quiz.get("questionGroups")), groupId) == null) {
            problems.add(new Violation("groupId", ContentCodes.GROUP_UNKNOWN, "The quiz has no group " + groupId,
                Map.of("groupId", groupId)));
        }
        int max = com.jabiz.quizbuks.content.QuizBankLimits.maxQuestions(
            ctx.get(BANK_LIMITS, com.jabiz.param.ParamValues.class));
        if (existing.size() + input.questions().size() > max) {
            problems.add(new Violation("questions", ContentCodes.TOO_MANY_QUESTIONS, "A quiz has at most "
                + max + " questions", Map.of("max", max)));
        }
        if (!problems.isEmpty()) {
            throw new BusinessRuleViolationException(problems);
        }

        Object owner = quiz.get("ownerId");
        int seq = placesFor(ctx, existing, accepted.size());
        // F-S7: the questions take the difficulty they were asked for.
        Object asked = params(job).get("difficulty");
        String difficulty = com.jabiz.quizbuks.content.QuestionDifficulty.known(asked) ? asked.toString() : null;
        List<String> ids = new ArrayList<>();
        for (int n = 0; n < accepted.size(); n++) {
            AiQuestionsJob.Candidate question = accepted.get(n);
            Map<String, Object> values = new LinkedHashMap<>();
            values.put("quizId", quiz.id());
            values.put("ownerId", owner);
            values.put("seq", BigDecimal.valueOf(seq++));
            values.put("stem", question.stem());
            values.put("points", BigDecimal.valueOf(question.points()));
            values.put("difficulty", difficulty);
            values.put("aiJobId", String.valueOf(job.id()));
            values.put("groupId", groupId);
            // QB0 (rule 8): a candidate not marked as checked is added, marked as not confirmed.
            if (!Boolean.TRUE.equals(input.questions().get(n).reviewed())) {
                values.put("aiUnconfirmed", true);
            }
            Object questionId = ctx.changes().insert(QbContent.QUESTION, values);
            for (int j = 0; j < question.options().size(); j++) {
                Map<String, Object> option = new LinkedHashMap<>();
                option.put("questionId", questionId);
                option.put("quizId", quiz.id());
                option.put("ownerId", owner);
                option.put("seq", BigDecimal.valueOf(j + 1));
                option.put("text", question.options().get(j).text());
                option.put("correct", question.options().get(j).correct());
                ctx.changes().insert(QbContent.OPTION, option);
            }
            ids.add(String.valueOf(questionId));
        }
        long revision = QuizEditing.number(quiz.get("revision")) + 1;
        Map<String, Object> quizValues = new LinkedHashMap<>();
        quizValues.put("revision", BigDecimal.valueOf(revision));
        quizValues.put("editedAt", ctx.opTime());
        quizValues.put("changedSinceVersion", true);
        quizValues.put("questionCount", BigDecimal.valueOf(existing.size() + accepted.size()));
        quizValues.put("aiGenerated", true);
        ctx.changes().update(QbContent.QUIZ, quiz.id(), quiz.version(), quizValues);

        Map<String, Object> jobValues = new LinkedHashMap<>();
        jobValues.put("status", QbAi.ACCEPTED);
        jobValues.put("candidates", null);
        jobValues.put("acceptedCount", BigDecimal.valueOf(accepted.size()));
        jobValues.put("closedAt", ctx.opTime());
        ctx.changes().update(QbAi.JOB, job.id(), job.version(), jobValues);
        ctx.put(OUTPUT, new AcceptOutput(String.valueOf(quiz.id()), revision, String.valueOf(job.id()),
            List.copyOf(ids)));
    }

    /**
     * The place of the first of {@code count} new questions at the end; when they would not fit the column, the
     * existing ones are numbered 1..n again first (as one new question does, {@code Reorder.next}).
     */
    static int placesFor(ProcessContext ctx, List<EntityInstance> ordered, int count) {
        long last = ordered.stream().mapToLong(row -> QuizEditing.number(row.get("seq"))).max().orElse(0);
        if (last + count <= ContentLimits.MAX_SEQ) {
            return (int) last + 1;
        }
        for (int i = 0; i < ordered.size(); i++) {
            EntityInstance row = ordered.get(i);
            if (QuizEditing.number(row.get("seq")) != i + 1) {
                ctx.changes().update(QbContent.QUESTION, row.id(), row.version(),
                    Map.of("seq", BigDecimal.valueOf(i + 1)));
            }
        }
        return ordered.size() + 1;
    }

    // ---- discard, cancel, expire -----------------------------------------------------------------------------------

    public static ProcessDefinition<JobRef, JobOutput, ProcessContext> discard() {
        return own(DISCARD, "Drops the AI candidates of a job without adding any.", job -> QbAi.READY,
            (ctx, job) -> {
                Map<String, Object> values = new LinkedHashMap<>();
                values.put("status", QbAi.DISCARDED);
                values.put("candidates", null);
                values.put("closedAt", ctx.opTime());
                clearCovers(values, job);
                return values;
            }, pb -> pb.step("Close the request to review", closeReview()));
    }

    /** The request to review a site draft (F-C7), closed when the draft is dropped, expires or is used. */
    static com.jabiz.process.StepSpec<com.jabiz.runtime.process.steps.CallProcess.Metadata<ProcessContext>,
        ProcessContext> closeReview() {
        return com.jabiz.runtime.process.steps.CallProcess.<ProcessContext>when(ctx -> {
            EntityInstance job = first(ctx, JOB);
            return job != null && QbAi.KIND_SITE_PROFILE.equals(job.get("kind"));
        }, SiteProfileProcesses.CLOSE_REVIEW, 1, ctx -> new SiteProfileProcesses.ReviewRef(
            String.valueOf(first(ctx, JOB).id())), null);
    }

    /**
     * The sponsor stops a queued job of their own: closed here at once, and its platform job (the one of the same id,
     * {@code externalJobId}) cancelled in the same transaction, so that a job still waiting never calls the provider
     * and a running one ends after its attempt. What it used is charged once it has ended ({@value #CANCELLED_JOB}).
     * A platform job that ended meanwhile is no error: its outcome process charges it, as before.
     */
    public static ProcessDefinition<JobRef, JobOutput, ProcessContext> cancel() {
        return own(CANCEL, "Stops an AI job; what its attempts used is charged once it has ended.",
            job -> QbAi.QUEUED,
            (ctx, job) -> {
                Map<String, Object> values = new LinkedHashMap<>();
                values.put("status", QbAi.CANCELLED);
                values.put("closedAt", ctx.opTime());
                return values;
            },
            pb -> pb
                .step("Cancel the platform's job", CancelExternalJob.<ProcessContext>of(
                    List.of(AiQuestionsJob.TYPE, AiCoverJob.TYPE, SiteProfileJob.TYPE,
                        AiTranslateJob.TYPE), AiProcesses::platformJobId).ifOpen()));
    }

    /**
     * The platform's job of the sponsor's job (its {@code externalJobId}, unique). The platform's step cancels only a
     * job of the two AI types that the process's actor, the sponsor, started (anyone else's is 404, under
     * {@value #CANCEL}'s own check of the sponsor's job); one that ended meanwhile is left to its outcome process
     * ({@code ifOpen}).
     */
    private static String platformJobId(ProcessContext ctx) {
        Object externalJobId = first(ctx, JOB).get("externalJobId");
        return String.valueOf(Objects.requireNonNull(externalJobId,
            "The AI job has no platform job (externalJobId is required)"));
    }

    private static ProcessDefinition<JobRef, JobOutput, ProcessContext> own(String name, String description,
        java.util.function.Function<EntityInstance, String> from,
        java.util.function.BiFunction<ProcessContext, EntityInstance, Map<String, Object>> change) {
        return own(name, description, from, change, pb -> { });
    }

    private static ProcessDefinition<JobRef, JobOutput, ProcessContext> own(String name, String description,
        java.util.function.Function<EntityInstance, String> from,
        java.util.function.BiFunction<ProcessContext, EntityInstance, Map<String, Object>> change,
        java.util.function.Consumer<com.jabiz.process.ProcessDefinitionBuilder<JobRef, JobOutput, ProcessContext>>
            after) {
        return ProcessDefinition.define(name, 1, JobRef.class, JobOutput.class, ProcessContext.class, pb -> pb
            .description(description)
            .permissions(QbPermissions.AI_USE)
            .requiresVerifiedEmail()
            .steps(CallerChecks::refuseBanned)
            .contextFactory(AiProcesses::context)
            .outputMapper(ctx -> ctx.get(OUTPUT, JobOutput.class))
            .step("Lock the sponsor's AI requests", HoldLock.<ProcessContext>exclusive(
                ctx -> QbAi.lockName(ctx.request().actorId())))
            .step("Load the job", loadJob(ctx -> ctx.get(INPUT, JobRef.class).aiJobId()))
            .compute("Change the job", (metadata, ctx) -> {
                EntityInstance job = own(ctx);
                if (!from.apply(job).equals(job.get("status"))) {
                    throw new BusinessRuleViolationException(List.of(new Violation("aiJobId",
                        AiCodes.JOB_NOT_READY, "The AI job is " + job.get("status"), Map.of("status",
                        String.valueOf((Object) job.get("status"))))));
                }
                Map<String, Object> values = change.apply(ctx, job);
                ctx.changes().update(QbAi.JOB, job.id(), job.version(), values);
                ctx.put(OUTPUT, new JobOutput(String.valueOf(job.id()), (String) values.get("status")));
            })
            .steps(after));
    }

    public static ProcessDefinition<ExpireInput, JobOutput, ProcessContext> expire() {
        return ProcessDefinition.define(EXPIRE, 1, ExpireInput.class, JobOutput.class, ProcessContext.class, pb -> pb
            .description("Clears AI candidates nobody reviewed in time.")
            .permissions(QbPermissions.AI_SYSTEM)
            .internal()
            .contextFactory(AiProcesses::context)
            .outputMapper(AiProcesses::jobOutput)
            .step("Lock the sponsor's AI requests", HoldLock.<ProcessContext>exclusive(
                ctx -> QbAi.lockName(ctx.get(INPUT, ExpireInput.class).sponsorId())))
            .step("Load the job", loadJob(ctx -> ctx.get(INPUT, ExpireInput.class).aiJobId()))
            .compute("Clear the candidates", (metadata, ctx) -> {
                ExpireInput input = ctx.get(INPUT, ExpireInput.class);
                EntityInstance job = first(ctx, JOB);
                // Read under the lock: done meanwhile (accepted, discarded), or not the item's sponsor's: nothing.
                if (job == null || !input.sponsorId().equals(job.get("sponsorId"))
                    || !QbAi.READY.equals(job.get("status")) || QuizEditing.instant(job.get("expiresAt"))
                    .isAfter(ctx.opTime())) {
                    return;
                }
                Map<String, Object> values = new LinkedHashMap<>();
                values.put("status", QbAi.EXPIRED);
                values.put("candidates", null);
                values.put("closedAt", ctx.opTime());
                clearCovers(values, job);
                ctx.changes().update(QbAi.JOB, job.id(), job.version(), values);
                ctx.put(OUTPUT, new JobOutput(String.valueOf(job.id()), QbAi.EXPIRED));
            })
            .step("Close the request to review", closeReview()));
    }

    // ---- translations (Q73d-1) ---------------------------------------------------------------------------------

    /**
     * {@value #TRANSLATION_ACCEPT}: under {@code qb.quiz:<quiz>} then {@code qb.ai:<sponsor>}, the candidate
     * translations the sponsor reviewed (each {@code reviewed}, D-Q73-9; the text as the sponsor left it) are written
     * by the rules of {@code QB_TRANSLATION_SAVE} ({@link TranslationProcesses#apply}), recorded as the AI's with the
     * job and the base text's hash as the AI was given it. The job stays ready with the candidates not yet accepted,
     * and is accepted once none is left. No candidate is ever written without this.
     */
    public static ProcessDefinition<TranslationAcceptInput, EditOutput, ProcessContext> translationAccept() {
        return ProcessDefinition.define(TRANSLATION_ACCEPT, 1, TranslationAcceptInput.class, EditOutput.class,
            ProcessContext.class, pb -> {
                pb.description("Writes the AI translations the sponsor reviewed into the quiz, as the sponsor left them.")
                    .permissions(QbPermissions.AI_USE, QbPermissions.CONTENT_WRITE)
                    .requiresVerifiedEmail()
                    .steps(CallerChecks::refuseBanned)
                    .actsOn(QbContent.QUIZ, "quizId")
                    .contextFactory((start, input) -> {
                        ProcessContext ctx = new ProcessContext(start);
                        ctx.put(INPUT, input);
                        ctx.put(QuizEditing.QUIZ_ID, input.quizId());
                        return ctx;
                    })
                    .outputMapper(ctx -> ctx.get(OUTPUT, EditOutput.class))
                    .steps(QuizEditing::lockAndLoad)
                    .step("Lock the sponsor's AI requests", HoldLock.<ProcessContext>exclusive(
                        ctx -> QbAi.lockName(ctx.request().actorId())))
                    .step("Load the job", QueryEntities.<ProcessContext>of(QbAi.defaultDataset(QbAi.JOB),
                        ctx -> EntityQuery.builder().where(new QueryPredicate.Eq("aiJobId",
                            ctx.get(INPUT, TranslationAcceptInput.class).aiJobId().toString())).limit(1).build(), JOB));
                TranslationProcesses.loadTexts(pb, ctx -> String.valueOf(params(own(ctx)).get("language")));
                pb.compute("Write the translations", (metadata, ctx) -> acceptTranslations(ctx));
            });
    }

    static void acceptTranslations(ProcessContext ctx) {
        TranslationAcceptInput input = ctx.get(INPUT, TranslationAcceptInput.class);
        EntityInstance job = own(ctx);
        if (!input.quizId().toString().equals(String.valueOf((Object) job.get("quizId")))) {
            throw new EntityNotFoundException("AI job not found");
        }
        requireKind(job, QbAi.KIND_TRANSLATION);
        requireReady(ctx, job);
        List<AiTranslateJob.Translated> candidates = AiTranslations.fromJson(job.get("candidates"));
        Map<Integer, AiTranslateJob.Translated> byNo = new LinkedHashMap<>();
        candidates.forEach(candidate -> byNo.put(candidate.no(), candidate));
        List<Violation> problems = new ArrayList<>();
        List<TranslationProcesses.Entry> entries = new ArrayList<>();
        Map<String, String> hashes = new LinkedHashMap<>();
        Set<Integer> seen = new HashSet<>();
        for (int i = 0; i < input.translations().size(); i++) {
            AcceptedTranslation accepted = input.translations().get(i);
            AiTranslateJob.Translated candidate = byNo.get(accepted.candidateNo());
            if (candidate == null || !seen.add(accepted.candidateNo())) {
                problems.add(new Violation("translations[" + i + "].candidateNo", AiCodes.CANDIDATE_UNKNOWN,
                    "Candidate " + accepted.candidateNo() + " is not one of the job's, or is given twice",
                    Map.of("candidateNo", accepted.candidateNo())));
                continue;
            }
            entries.add(new TranslationProcesses.Entry(candidate.key(), accepted.text().strip(), null));
            hashes.put(candidate.key(), candidate.sourceHash());
        }
        if (!problems.isEmpty()) {
            throw new BusinessRuleViolationException(problems);
        }
        String language = String.valueOf(params(job).get("language"));
        if (!TranslationProcesses.apply(ctx, new TranslationProcesses.SaveInput(input.quizId(), language, entries,
            input.baseRevision()), String.valueOf(job.id()), hashes)) {
            return;
        }
        List<AiTranslateJob.Translated> left = candidates.stream()
            .filter(candidate -> !seen.contains(candidate.no())).toList();
        Map<String, Object> jobValues = new LinkedHashMap<>();
        jobValues.put("acceptedCount", BigDecimal.valueOf(QuizEditing.number(job.get("acceptedCount"))
            + entries.size()));
        if (left.isEmpty()) {
            jobValues.put("status", QbAi.ACCEPTED);
            jobValues.put("candidates", null);
            jobValues.put("closedAt", ctx.opTime());
        } else {
            jobValues.put("candidates", AiTranslations.toJson(language, left));
        }
        ctx.changes().update(QbAi.JOB, job.id(), job.version(), jobValues);
    }

    /**
     * {@value #PUBLICATION_TEXTS_ACCEPT} (Q73d-2): under {@code qb.ai:<sponsor>}, closes the sponsor's ready job of a
     * publication's texts as used: the texts themselves were checked by the sponsor in the publication's form and
     * saved with it ({@code QB_PUBLICATION_SAVE}, the publication's own rules), so nothing else is written here.
     */
    public static ProcessDefinition<PublicationTextsAcceptInput, JobOutput, ProcessContext> publicationTextsAccept() {
        return ProcessDefinition.define(PUBLICATION_TEXTS_ACCEPT, 1, PublicationTextsAcceptInput.class,
            JobOutput.class, ProcessContext.class, pb -> pb
                .description("Records that the sponsor used the AI's translations of a publication's texts.")
                .permissions(QbPermissions.AI_USE)
                .requiresVerifiedEmail()
                .steps(CallerChecks::refuseBanned)
                .contextFactory((start, input) -> {
                    ProcessContext ctx = new ProcessContext(start);
                    ctx.put(INPUT, input);
                    return ctx;
                })
                .outputMapper(ctx -> ctx.get(OUTPUT, JobOutput.class))
                .step("Lock the sponsor's AI requests", HoldLock.<ProcessContext>exclusive(
                    ctx -> QbAi.lockName(ctx.request().actorId())))
                .step("Load the job", QueryEntities.<ProcessContext>of(QbAi.defaultDataset(QbAi.JOB),
                    ctx -> EntityQuery.builder().where(new QueryPredicate.Eq("aiJobId",
                        ctx.get(INPUT, PublicationTextsAcceptInput.class).aiJobId().toString())).limit(1).build(), JOB))
                .compute("Close the job", (metadata, ctx) -> {
                    PublicationTextsAcceptInput input = ctx.get(INPUT, PublicationTextsAcceptInput.class);
                    EntityInstance job = own(ctx);
                    if (!input.publicationId().toString().equals(params(job).get("publicationId"))) {
                        throw new EntityNotFoundException("AI job not found");
                    }
                    requireKind(job, QbAi.KIND_PUBLICATION_TEXTS);
                    requireReady(ctx, job);
                    Map<String, Object> values = new LinkedHashMap<>();
                    values.put("status", QbAi.ACCEPTED);
                    values.put("candidates", null);
                    values.put("acceptedCount", BigDecimal.valueOf(input.used()));
                    values.put("closedAt", ctx.opTime());
                    ctx.changes().update(QbAi.JOB, job.id(), job.version(), values);
                    ctx.put(OUTPUT, new JobOutput(String.valueOf(job.id()), QbAi.ACCEPTED));
                }));
    }

    private static void clearCovers(Map<String, Object> values, EntityInstance job) {
        if (QbAi.KIND_COVER.equals(job.get("kind"))) {
            QbAi.COVER_FIELDS.forEach(field -> values.put(field, null));
        }
    }

    private static void requireKind(EntityInstance job, String kind) {
        if (!kind.equals(job.get("kind"))) {
            throw new BusinessRuleViolationException(List.of(new Violation("aiJobId", AiCodes.WRONG_KIND,
                "The AI job is of kind " + job.get("kind"), Map.of("kind", String.valueOf((Object) job.get("kind"))))));
        }
    }

    // ---- shared ----------------------------------------------------------------------------------------------------

    static com.jabiz.process.StepSpec<QueryEntities.Metadata<ProcessContext>, ProcessContext> loadJob(
        java.util.function.Function<ProcessContext, UUID> id) {
        return QueryEntities.of(QbAi.defaultDataset(QbAi.JOB), ctx -> EntityQuery.builder()
            .where(new QueryPredicate.Eq("aiJobId", id.apply(ctx).toString())).limit(1).build(), JOB);
    }

    private static QueryEntities.Metadata<ProcessContext> jobById(java.util.function.Function<ProcessContext, UUID> id) {
        return QueryEntities.query(QbAi.defaultDataset(QbAi.JOB), ctx -> EntityQuery.builder()
            .where(new QueryPredicate.Eq("aiJobId", id.apply(ctx).toString())).limit(1).build(), JOB);
    }

    /** The caller's own job: anyone else's, or none, is 404 without saying which. */
    private static EntityInstance own(ProcessContext ctx) {
        EntityInstance job = first(ctx, JOB);
        if (job == null || !ctx.request().actorId().equals(job.get("sponsorId"))) {
            throw new EntityNotFoundException("AI job not found");
        }
        return job;
    }

    static void requireReady(ProcessContext ctx, EntityInstance job) {
        if (!QbAi.READY.equals(job.get("status"))) {
            throw new BusinessRuleViolationException(List.of(new Violation("aiJobId", AiCodes.JOB_NOT_READY,
                "The AI job is " + job.get("status"), Map.of("status", String.valueOf((Object) job.get("status"))))));
        }
        if (!QuizEditing.instant(job.get("expiresAt")).isAfter(ctx.opTime())) {
            throw new BusinessRuleViolationException(List.of(new Violation("aiJobId", AiCodes.JOB_EXPIRED,
                "The AI candidates expired", Map.of())));
        }
    }

    private static QueryPredicate and(QueryPredicate... predicates) {
        return new QueryPredicate.And(List.of(predicates));
    }

    static EntityQuery usageOf(String sponsorId, String month) {
        return EntityQuery.builder().where(and(new QueryPredicate.Eq("month", month),
            new QueryPredicate.In("sponsorId", new ArrayList<>(List.of(sponsorId, QbAi.EVERYBODY))))).limit(2)
            .build();
    }

    static EntityInstance usageRow(ProcessContext ctx, String sponsorId) {
        return rows(ctx, USAGE).stream().filter(row -> sponsorId.equals(row.get("sponsorId"))).findFirst()
            .orElse(null);
    }

    static long tokens(EntityInstance usage) {
        return usage == null ? 0 : QuizEditing.number(usage.get("inputTokens"))
            + QuizEditing.number(usage.get("outputTokens"));
    }

    @SuppressWarnings("unchecked")
    static List<EntityInstance> rows(ProcessContext ctx, String key) {
        List<EntityInstance> found = (List<EntityInstance>) ctx.get(key);
        return found == null ? List.of() : found;
    }

    static EntityInstance first(ProcessContext ctx, String key) {
        List<EntityInstance> found = rows(ctx, key);
        return found.isEmpty() ? null : found.getFirst();
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> params(EntityInstance job) {
        return JSON.readValue(String.valueOf((Object) job.get("params")), Map.class);
    }

    private static List<Integer> numbers(Object value) {
        List<Integer> numbers = new ArrayList<>();
        if (value instanceof List<?> list) {
            list.forEach(item -> {
                if (item instanceof Number n) {
                    numbers.add(n.intValue());
                }
            });
        }
        return numbers;
    }

    /** The candidates as stored: {@code {schema: 1, questions: [...]}}, canonical (fields in a fixed order). */
    static String candidatesJson(List<AiQuestionsJob.Candidate> candidates) {
        List<Map<String, Object>> questions = new ArrayList<>();
        for (int i = 0; i < candidates.size(); i++) {
            AiQuestionsJob.Candidate candidate = candidates.get(i);
            Map<String, Object> question = new LinkedHashMap<>();
            question.put("no", i + 1);
            question.put("stem", candidate.stem());
            question.put("points", candidate.points());
            question.put("materials", candidate.materials());
            question.put("options", candidate.options().stream().map(option -> {
                Map<String, Object> o = new LinkedHashMap<>();
                o.put("text", option.text());
                o.put("correct", option.correct());
                return o;
            }).toList());
            questions.add(question);
        }
        Map<String, Object> document = new LinkedHashMap<>();
        document.put("schema", 1);
        document.put("questions", questions);
        return JSON.writeValueAsString(document);
    }

    /** The stored candidates, in their order. */
    @SuppressWarnings("unchecked")
    static List<AiQuestionsJob.Candidate> candidates(EntityInstance job) {
        Map<String, Object> document = JSON.readValue(String.valueOf((Object) job.get("candidates")), Map.class);
        List<AiQuestionsJob.Candidate> candidates = new ArrayList<>();
        for (Map<String, Object> question : (List<Map<String, Object>>) document.get("questions")) {
            List<AiQuestionsJob.Option> options = ((List<Map<String, Object>>) question.get("options")).stream()
                .map(o -> new AiQuestionsJob.Option((String) o.get("text"), Boolean.TRUE.equals(o.get("correct"))))
                .toList();
            candidates.add(new AiQuestionsJob.Candidate((String) question.get("stem"), options,
                ((Number) question.get("points")).intValue(), numbers(question.get("materials"))));
        }
        return candidates;
    }

    static int bytes(String text) {
        return text.getBytes(StandardCharsets.UTF_8).length;
    }

    static String clip(String text, int max) {
        if (text == null) {
            return null;
        }
        return text.codePointCount(0, text.length()) <= max ? text
            : text.substring(0, text.offsetByCodePoints(0, max - 1)) + "…";
    }

    private AiProcesses() {}
}
