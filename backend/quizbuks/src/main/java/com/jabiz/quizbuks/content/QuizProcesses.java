package com.jabiz.quizbuks.content;

import com.jabiz.entity.Violation;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.process.ProcessDefinitionBuilder;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.asset.AssetUses;
import com.jabiz.quizbuks.asset.QbAssets;
import com.jabiz.quizbuks.identity.CallerChecks;
import com.jabiz.quizbuks.publishing.QbPublications;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.EntityNotFoundException;
import com.jabiz.runtime.process.steps.CallProcess;
import com.jabiz.runtime.process.steps.HoldLock;
import com.jabiz.runtime.process.steps.QueryEntities;
import com.jabiz.runtime.process.steps.SaveChanges;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static com.jabiz.quizbuks.content.QuizEditing.IMAGES;
import static com.jabiz.quizbuks.content.QuizEditing.INPUT;
import static com.jabiz.quizbuks.content.QuizEditing.MATERIALS;
import static com.jabiz.quizbuks.content.QuizEditing.OPTIONS;
import static com.jabiz.quizbuks.content.QuizEditing.OUTPUT;
import static com.jabiz.quizbuks.content.QuizEditing.QUESTIONS;
import static com.jabiz.quizbuks.content.QuizEditing.QUIZ_ID;
import static com.jabiz.quizbuks.content.QuizEditing.VERSIONS;
import static com.jabiz.quizbuks.content.QuizEditing.VERSION_FILES;
import static com.jabiz.quizbuks.content.QuizEditing.decimal;
import static com.jabiz.quizbuks.content.QuizEditing.list;
import static com.jabiz.quizbuks.content.QuizEditing.number;
import static com.jabiz.quizbuks.content.QuizEditing.quiz;
import static com.jabiz.quizbuks.content.QuizEditing.text;
import static com.jabiz.quizbuks.content.QuizEditing.uuid;

/**
 * The quiz as a whole (M-20 – M-22, M-27, M-28; docs/quizbuks/plans/Q3-content.md):
 * <ul>
 *   <li>{@code QB_QUIZ_SAVE}: a new draft (without {@code quizId}), or its heading changed;</li>
 *   <li>{@code QB_QUIZ_DELETE}: removes the quiz (D-Q3-6): it is marked removed and its parts tombstoned; its
 *       versions stay, since publications will refer to them, and so do the files of versions still needed;</li>
 *   <li>{@code QB_QUIZ_CLONE}: a new draft with the content of the draft or of one of its versions ("restore");</li>
 *   <li>{@code QB_QUIZ_PUBLISH_VERSION}: "save version": checks the draft is complete (D-Q3-5) and writes its
 *       snapshot once, as the next version, with the files it refers to.</li>
 * </ul>
 */
public final class QuizProcesses {

    public static final String SAVE = "QB_QUIZ_SAVE";
    public static final String DELETE = "QB_QUIZ_DELETE";
    public static final String CLONE = "QB_QUIZ_CLONE";
    public static final String PUBLISH_VERSION = "QB_QUIZ_PUBLISH_VERSION";
    /** Internal: tombstones one chunk of a removed quiz's version files (see {@link #releaseFiles()}). */
    public static final String RELEASE_FILES = "QB_QUIZ_RELEASE_FILES";
    /** F-F11a: deletes a bounded number of the parts of a quiz without publications (see {@link #clearContentProcess()}). */
    public static final String CLEAR_CONTENT = "QB_QUIZ_CLEAR_CONTENT";

    /**
     * A new draft (no {@code quizId}) or the heading of one. Every field is written as given: an empty one clears it.
     *
     * @param intro        Markdown
     * @param cover        a file of the policy {@code qb.content.image}
     * @param baseRevision the revision the caller edited; when given and no longer current, 422
     * @param kind         {@code QUIZ} (when not given) or {@code SURVEY}, chosen when the quiz is made (Q12,
     *                     D-Q12-1); a quiz's kind never changes, so a changed quiz may only name its own
     * @param language     the language the quiz is written in (Q59a), one of the platform's; when not given, a new
     *                     quiz takes the caller's interface language and a changed one keeps its own
     * @param coverAssetId F-C1b: the image asset of the sponsor's library the cover was copied from; none leaves the
     *                     record of an existing quiz as it is
     * @param introAssetId F-C1b: the text asset (for a quiz's introduction) the introduction was copied from; the same
     * @param shuffleQuestions F-S7: whether each taker gets the questions in an order of their own; when not given, a
     *                     new quiz shuffles (A2-14) and a changed one keeps its setting. A survey is never shuffled
     *                     whatever it says.
     */
    public record QuizInput(UUID quizId, @NotNull String title, String intro, UUID cover, Integer timeLimitSec,
        Long baseRevision, String kind, @Pattern(regexp = "ja|zh|en") String language, UUID coverAssetId,
        UUID introAssetId, Boolean shuffleQuestions) {

        /** As before F-S7: the order setting not given. */
        public QuizInput(UUID quizId, String title, String intro, UUID cover, Integer timeLimitSec, Long baseRevision,
            String kind, String language, UUID coverAssetId, UUID introAssetId) {
            this(quizId, title, intro, cover, timeLimitSec, baseRevision, kind, language, coverAssetId, introAssetId,
                null);
        }

        /** As before F-C1b: nothing from the asset library. */
        public QuizInput(UUID quizId, String title, String intro, UUID cover, Integer timeLimitSec, Long baseRevision,
            String kind, String language) {
            this(quizId, title, intro, cover, timeLimitSec, baseRevision, kind, language, null, null);
        }

        public QuizInput(UUID quizId, String title, String intro, UUID cover, Integer timeLimitSec, Long baseRevision,
            String kind) {
            this(quizId, title, intro, cover, timeLimitSec, baseRevision, kind, null);
        }
    }

    public record QuizRef(@NotNull UUID quizId, Long baseRevision) {}

    /** One chunk of the version files of a removed quiz of the caller's to release. */
    public record ReleaseInput(@NotNull UUID quizId,
        @NotNull @Size(max = ContentLimits.RELEASE_CHUNK) List<@NotNull UUID> versionFileIds) {}

    public record ReleaseOutput(int released) {}

    /**
     * @param quizId the caller's quiz without publications whose parts are deleted
     * @param rows   at most this many parts (rows of translations, material images, materials, options and
     *               questions together) in this call
     */
    public record ClearInput(@NotNull UUID quizId,
        @Min(1) @Max(ContentLimits.CLEAR_ROWS_TECH) int rows) {}

    /** @param remaining the parts still there after this call; 0 when the quiz has none left */
    public record ClearOutput(UUID quizId, int cleared, int remaining) {}

    /**
     * @param versionNo the version to copy; the draft when not given
     * @param title     the new quiz's title; the source's when not given
     */
    public record CloneInput(@NotNull UUID quizId, Integer versionNo, String title) {}

    public record CloneOutput(UUID quizId, UUID clonedFrom, Integer versionNo, long revision, Instant editedAt) {}

    /**
     * @param languages  Q73a: the version's languages, the base first
     * @param incomplete the quiz's other languages left out of the version, with what each lacks
     */
    public record VersionOutput(UUID quizId, UUID versionId, int versionNo, String label, int questionCount,
        int materialCount, int fullScore, String contentHash, long revision, List<String> languages,
        List<QuizLanguages.Status> incomplete) {}

    static final String FOUND = "found";
    static final String RELEASE = "release";
    static final String PUBLICATIONS = "publications";
    static final String PUBLISHED_VERSIONS = "publishedVersions";
    static final String PAST_VERSIONS = "pastVersions";

    // ---- save ------------------------------------------------------------------------------------------------------

    public static ProcessDefinition<QuizInput, EditOutput, ProcessContext> save() {
        return ProcessDefinition.define(SAVE, 1, QuizInput.class, EditOutput.class, ProcessContext.class,
            pb -> pb
                .description("Creates a draft quiz or changes its title, introduction, cover or time limit.")
                .permissions(QbPermissions.CONTENT_WRITE)
                .requiresVerifiedEmail()
                .steps(CallerChecks::refuseBanned)
                .actsOn(QbContent.QUIZ, "quizId")
                .contextFactory((start, input) -> QuizEditing.start(start, input, input.quizId()))
                .outputMapper(ctx -> ctx.get(OUTPUT, EditOutput.class))
                .step("Lock the quiz", HoldLock.<ProcessContext>exclusive(
                    ctx -> QuizEditing.lockName(ctx.get(QUIZ_ID))))
                // A new quiz has no key: the query then finds nothing, and nothing is expected.
                .step("Load the quiz", QueryEntities.<ProcessContext>of(QbContent.sponsorDataset(QbContent.QUIZ),
                    ctx -> EntityQuery.builder().where(new QueryPredicate.In("quizId", ctx.get(QUIZ_ID) == null
                        ? List.of() : List.of(ctx.get(QUIZ_ID)))).limit(1).build(), FOUND))
                .steps(b -> QuizEditing.loadFiles(b, ctx -> {
                    List<UUID> files = new ArrayList<>();
                    files.add(ctx.get(INPUT, QuizInput.class).cover());
                    return files;
                }))
                // F-C1b: the assets the cover and introduction were copied from, after the quiz's lock.
                .steps(b -> AssetUses.load(b, ctx -> {
                    QuizInput input = ctx.get(INPUT, QuizInput.class);
                    return java.util.Arrays.asList(input.coverAssetId(), input.introAssetId());
                }, ctx -> {
                    QuizInput input = ctx.get(INPUT, QuizInput.class);
                    List<AssetUses.Place> places = new ArrayList<>();
                    if (!list(ctx, FOUND).isEmpty()) {
                        if (input.coverAssetId() != null) {
                            places.add(new AssetUses.Place(QbAssets.QUIZ_COVER, input.quizId()));
                        }
                        if (input.introAssetId() != null) {
                            places.add(new AssetUses.Place(QbAssets.QUIZ_INTRO, input.quizId()));
                        }
                    }
                    return places;
                }))
                .compute("Check the assets picked", (metadata, ctx) -> {
                    QuizInput input = ctx.get(INPUT, QuizInput.class);
                    AssetUses.check(ctx, List.of(
                        new AssetUses.Pick("coverAssetId", QbAssets.QUIZ_COVER, null, input.coverAssetId()),
                        new AssetUses.Pick("introAssetId", QbAssets.QUIZ_INTRO, null, input.introAssetId())));
                })
                .compute("Save the quiz", (metadata, ctx) -> save(ctx)));
    }

    static void save(ProcessContext ctx) {
        QuizInput input = ctx.get(INPUT, QuizInput.class);
        Map<String, Object> heading = new LinkedHashMap<>();
        heading.put("title", input.title());
        heading.put("intro", text(input.intro()));
        heading.put("cover", input.cover());
        heading.put("timeLimitSec", input.timeLimitSec() == null ? null : decimal(input.timeLimitSec()));
        if (input.language() != null) {
            heading.put("language", input.language());
        }
        if (input.shuffleQuestions() != null) {
            heading.put("shuffleQuestions", input.shuffleQuestions());
        }
        if (input.quizId() == null) {
            QuizEditing.requireOwnFile(ctx, ctx.request().actorId(), "cover", input.cover(), null);
            if (ctx.hasViolations()) {
                return;
            }
            Map<String, Object> values = newQuiz(ctx, heading, input.kind() == null ? QbContent.KIND_QUIZ
                : input.kind(), false, null);
            UUID id = uuid(ctx.changes().insert(QbContent.QUIZ, values));
            recordAssets(ctx, input, id);
            ctx.put(OUTPUT, new EditOutput(id, 1, ctx.opTime(), null, List.of()));
            return;
        }
        List<EntityInstance> found = list(ctx, FOUND);
        if (found.isEmpty()) {
            throw new EntityNotFoundException(QbContent.QUIZ + " " + input.quizId() + " not found");
        }
        EntityInstance quiz = found.getFirst();
        if (!QuizEditing.current(ctx, quiz, input.baseRevision())) {
            return;
        }
        // Q73a (D-Q73-6): the base cannot change under its translations.
        if (input.language() != null && !input.language().equals(quiz.get("language"))
            && !ContentLanguages.parseList(quiz.get("translationLanguages")).isEmpty()) {
            ctx.reject(new Violation("language", ContentCodes.BASE_HAS_TRANSLATIONS, "The base language cannot change "
                + "while the quiz has other languages", Map.of("language", input.language())));
        }
        if (input.kind() != null && !input.kind().equals(quiz.get("kind"))) {
            ctx.reject(new Violation("kind", ContentCodes.QUIZ_KIND_FIXED, "A quiz's kind cannot change; copy it "
                + "into a new one instead", Map.of("kind", String.valueOf((Object) quiz.get("kind")))));
        }
        QuizEditing.requireOwnFile(ctx, quiz.get("ownerId"), "cover", input.cover(), quiz.get("cover"));
        if (ctx.hasViolations()) {
            return;
        }
        recordAssets(ctx, input, quiz.id());
        Map<String, Object> changed = QuizEditing.differences(quiz, heading);
        if (changed.isEmpty()) {
            QuizEditing.unchanged(ctx, quiz, null, List.of());
        } else {
            QuizEditing.touch(ctx, quiz, changed, null, List.of());
        }
    }

    /** F-C1b: records where the cover and introduction were copied from, when the input says. */
    private static void recordAssets(ProcessContext ctx, QuizInput input, Object quizId) {
        AssetUses.record(ctx, QbAssets.QUIZ_COVER, quizId, input.coverAssetId());
        AssetUses.record(ctx, QbAssets.QUIZ_INTRO, quizId, input.introAssetId());
    }

    /** The values of a new draft of the caller's. */
    private static Map<String, Object> newQuiz(ProcessContext ctx, Map<String, Object> heading, String kind,
        boolean ai, Object clonedFrom) {
        Map<String, Object> values = new LinkedHashMap<>(heading);
        values.putIfAbsent("language", languageOf(ctx));
        // F-S7 (A2-14): a new quiz shuffles its questions unless told otherwise.
        values.putIfAbsent("shuffleQuestions", true);
        values.put("ownerId", ctx.request().actorId());
        values.put("kind", kind);
        values.put("status", QbContent.DRAFT);
        values.put("removed", false);
        values.put("aiGenerated", ai);
        values.put("latestVersionNo", BigDecimal.ZERO);
        values.put("revision", BigDecimal.ONE);
        values.put("editedAt", ctx.opTime());
        values.put("changedSinceVersion", true);
        values.put("questionCount", BigDecimal.ZERO);
        values.put("materialCount", BigDecimal.ZERO);
        if (clonedFrom != null) {
            values.put("clonedFrom", clonedFrom);
        }
        return values;
    }

    /** The language of a quiz made without one (Q59a): the caller's interface language, else the default. */
    public static String languageOf(ProcessContext ctx) {
        java.util.Locale locale = ctx.request().locale();
        String language = locale == null ? null : locale.getLanguage();
        return QbContent.LANGUAGES.contains(language) ? language : QbContent.DEFAULT_LANGUAGE;
    }

    // ---- delete ----------------------------------------------------------------------------------------------------

    public static ProcessDefinition<QuizRef, EditOutput, ProcessContext> delete() {
        return ProcessDefinition.define(DELETE, 1, QuizRef.class, EditOutput.class, ProcessContext.class,
            pb -> pb
                .description("Removes a quiz with its questions and materials; its versions stay.")
                .permissions(QbPermissions.CONTENT_WRITE)
                .requiresVerifiedEmail()
                .steps(CallerChecks::refuseBanned)
                .actsOn(QbContent.QUIZ, "quizId")
                .contextFactory((start, input) -> QuizEditing.start(start, input, input.quizId()))
                .outputMapper(ctx -> ctx.get(OUTPUT, EditOutput.class))
                .steps(QuizEditing::lockAndLoad)
                .steps(b -> QuizEditing.loadAll(b, "Load the materials", QbContent.MATERIAL, MATERIALS))
                .steps(b -> QuizEditing.loadAll(b, "Load the images", QbContent.MATERIAL_IMAGE, IMAGES))
                .steps(b -> QuizEditing.loadAll(b, "Load the questions", QbContent.QUESTION, QUESTIONS))
                .steps(b -> QuizEditing.loadAll(b, "Load the options", QbContent.OPTION, OPTIONS))
                .steps(b -> QuizEditing.loadAll(b, "Load the version files", QbContent.VERSION_FILE, VERSION_FILES))
                .steps(b -> QuizEditing.loadAll(b, "Load the translations", QbContent.TRANSLATION,
                    TranslationProcesses.TRANSLATIONS))
                // Under the quiz's lock: a submission holds it too (shared), so none slips in meanwhile.
                .steps(QuizProcesses::loadSubmitted)
                // F-C1b: where its places were filled from the asset library goes with them.
                .steps(b -> AssetUses.load(b, ctx -> List.of(), QuizProcesses::places))
                .compute("Remove the quiz", (metadata, ctx) -> remove(ctx))
                // The release reads the quiz as removed.
                .step("Save", SaveChanges.now())
                .step("Release the files of its versions", CallProcess.forEach(RELEASE_FILES, 1,
                    ctx -> ctx.contains(RELEASE) ? (List<?>) ctx.get(RELEASE) : List.of(), null)));
    }

    /**
     * {@code QB_QUIZ_RELEASE_FILES}: tombstones up to {@link ContentLimits#RELEASE_CHUNK} version files of a quiz the
     * caller owns and has removed, so that a quiz with any number of version files is removed in commits each within
     * the dataset's write limit. Run by {@code QB_QUIZ_DELETE}, one call per chunk, as the sponsor removing the quiz.
     * It runs only as a sub-process (platform decision D41: started on its own, 403 {@code PROCESS_INTERNAL}), and its
     * permission is one no role holds besides; whoever runs it, it keeps the files the quiz's submitted publications
     * still need, as the removal does (Q2 review S1).
     */
    public static ProcessDefinition<ReleaseInput, ReleaseOutput, ProcessContext> releaseFiles() {
        return ProcessDefinition.define(RELEASE_FILES, 1, ReleaseInput.class, ReleaseOutput.class,
            ProcessContext.class, pb -> pb
                .description("Releases the files of the versions of a removed quiz.")
                .permissions(QbPermissions.CONTENT_SYSTEM)
                .subProcessOnly()
                .contextFactory((start, input) -> QuizEditing.start(start, input, input.quizId()))
                .outputMapper(ctx -> ctx.get(OUTPUT, ReleaseOutput.class))
                .step("Load the removed quiz", QueryEntities.<ProcessContext>of(QbContent.defaultDataset(QbContent.QUIZ),
                    ctx -> EntityQuery.builder().where(new QueryPredicate.And(List.of(
                        new QueryPredicate.Eq("quizId", ctx.get(QUIZ_ID)),
                        new QueryPredicate.Eq("ownerId", ctx.request().actorId()),
                        new QueryPredicate.Eq("removed", true)))).limit(1).build(), FOUND))
                .step("Load the version files", QueryEntities.<ProcessContext>of(
                    QbContent.defaultDataset(QbContent.VERSION_FILE), ctx -> {
                        List<Object> ids = new ArrayList<>(ctx.get(INPUT, ReleaseInput.class).versionFileIds());
                        return EntityQuery.builder().where(new QueryPredicate.And(List.of(
                            new QueryPredicate.Eq("quizId", ctx.get(QUIZ_ID)),
                            new QueryPredicate.In("versionFileId", ids)))).limit(Integer.MAX_VALUE).build();
                    }, VERSION_FILES))
                .steps(QuizProcesses::loadSubmitted)
                .compute("Release them", (metadata, ctx) -> {
                    if (list(ctx, FOUND).isEmpty()) {
                        throw new EntityNotFoundException(QbContent.QUIZ + " " + ctx.get(QUIZ_ID) + " not found");
                    }
                    Set<UUID> needed = filesStillNeeded(ctx);
                    List<EntityInstance> released = list(ctx, VERSION_FILES).stream()
                        .filter(file -> !needed.contains(fileOf(file))).toList();
                    released.forEach(file -> ctx.changes().delete(QbContent.VERSION_FILE, file.id(), file.version()));
                    ctx.put(OUTPUT, new ReleaseOutput(released.size()));
                }));
    }

    /** Loads the quiz's submitted publications (their schedule rows) and the versions they use. */
    private static <I, O> void loadSubmitted(ProcessDefinitionBuilder<I, O, ProcessContext> pb) {
        // The schedule holds every publication submitted and not back to its draft, by quiz (a plain index).
        pb.step("Load the publications submitted", QueryEntities.<ProcessContext>of(
                QbContent.defaultDataset(QbPublications.SCHEDULE), ctx -> EntityQuery.builder()
                    .where(new QueryPredicate.Eq("quizId", ctx.get(QUIZ_ID)))
                    .limit(Integer.MAX_VALUE).build(), PUBLICATIONS))
            // Q51: the versions publications ran on before switching to another, which their attempts still read.
            .step("Load the versions they ran on before", QueryEntities.<ProcessContext>of(
                QbContent.defaultDataset(QbPublications.PAST_VERSION), ctx -> EntityQuery.builder()
                    .where(new QueryPredicate.Eq("quizId", ctx.get(QUIZ_ID)))
                    .limit(Integer.MAX_VALUE).build(), PAST_VERSIONS))
            .step("Load their versions", QueryEntities.<ProcessContext>of(
                QbContent.defaultDataset(QbContent.VERSION), ctx -> EntityQuery.builder()
                    .where(new QueryPredicate.In("versionId", publishedVersionIds(ctx)))
                    .limit(Integer.MAX_VALUE).build(), PUBLISHED_VERSIONS));
    }

    static void remove(ProcessContext ctx) {
        EntityInstance quiz = quiz(ctx);
        if (!QuizEditing.current(ctx, quiz, ctx.get(INPUT, QuizRef.class).baseRevision())) {
            return;
        }
        clearContent(ctx);
        // The version files are released in chunks, each its own commit within the dataset's write limit.
        Set<UUID> needed = filesStillNeeded(ctx);
        List<UUID> released = list(ctx, VERSION_FILES).stream().filter(file -> !needed.contains(fileOf(file)))
            .map(file -> uuid(file.id())).toList();
        UUID quizId = uuid(quiz.id());
        ctx.put(RELEASE, Chunks.of(released, ContentLimits.RELEASE_CHUNK).stream()
            .map(chunk -> new ReleaseInput(quizId, chunk)).toList());
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("removed", true);
        values.put("cover", null);
        // QB0: its groups go with its questions.
        values.put("questionGroups", null);
        values.put("questionCount", BigDecimal.ZERO);
        values.put("materialCount", BigDecimal.ZERO);
        QuizEditing.touch(ctx, quiz, values, null, List.of());
    }

    /**
     * Deletes every part of the loaded quiz (its translations, material images, materials, options and questions) and
     * forgets where the asset library filled them; the quiz itself stays. Removing a quiz and F-C4's replacement of its
     * content ({@link #replaceContent}) share it.
     */
    static void clearContent(ProcessContext ctx) {
        clearContent(ctx, Integer.MAX_VALUE, new HashSet<>());
        // One call a kind: each call goes through all the uses loaded.
        Map<String, List<Object>> byKind = new java.util.LinkedHashMap<>();
        places(ctx).forEach(place -> byKind.computeIfAbsent(place.targetKind(), kind -> new ArrayList<>())
            .add(place.targetId()));
        byKind.forEach((kind, ids) -> AssetUses.forget(ctx, kind, ids));
    }

    /**
     * Deletes at most {@code limit} of the loaded quiz's parts, in the order {@link #clearContent(ProcessContext)}
     * deletes them (translations, material images, materials, options, questions), and forgets where the asset
     * library filled the deleted materials, options and questions. F-F11a: every deleted row costs the platform three
     * statements (it reads the row, checks for a legal hold, appends the tombstone), so a bank of a thousand questions
     * is some twenty thousand rows and takes tens of seconds; {@link #clearContentProcess()} deletes it in steps.
     *
     * @param deleted where the ids of the deleted rows are added
     * @return the parts left
     */
    static int clearContent(ProcessContext ctx, int limit, Set<Object> deleted) {
        int budget = limit;
        int left = 0;
        List<EntityInstance> translations = list(ctx, TranslationProcesses.TRANSLATIONS);
        int cut = Math.min(budget, translations.size());
        translations.subList(0, cut).forEach(row -> {
            ctx.changes().delete(QbContent.TRANSLATION, row.id(), row.version());
            deleted.add(row.id());
        });
        budget -= cut;
        left += translations.size() - cut;
        for (String key : List.of(IMAGES, MATERIALS, OPTIONS, QUESTIONS)) {
            String entity;
            String kind;
            switch (key) {
                case IMAGES -> { entity = QbContent.MATERIAL_IMAGE; kind = null; }
                case MATERIALS -> { entity = QbContent.MATERIAL; kind = QbAssets.MATERIAL; }
                case OPTIONS -> { entity = QbContent.OPTION; kind = QbAssets.OPTION_IMAGE; }
                default -> { entity = QbContent.QUESTION; kind = QbAssets.QUESTION_IMAGE; }
            }
            // Parts before what they belong to: an instance still referred to cannot be deleted (a material of
            // another language refers to its base material, Q73a).
            List<EntityInstance> rows = new ArrayList<>(list(ctx, key));
            rows.sort(java.util.Comparator.comparing(row -> row.get("variantOf") == null));
            cut = Math.min(budget, rows.size());
            List<EntityInstance> gone = rows.subList(0, cut);
            gone.forEach(row -> {
                ctx.changes().delete(entity, row.id(), row.version());
                deleted.add(row.id());
            });
            if (kind != null && limit != Integer.MAX_VALUE && !gone.isEmpty()) {
                // One call a kind with all the ids: each call goes through all the uses loaded.
                AssetUses.forget(ctx, kind, gone.stream().map(EntityInstance::id).toList());
            }
            budget -= cut;
            left += rows.size() - cut;
        }
        return left;
    }

    /**
     * {@code QB_QUIZ_CLEAR_CONTENT} (F-F11a): deletes at most {@code rows} parts of one of the caller's quizzes
     * without publications, and says how many are left. Replacing the content of a large bank deletes tens of
     * thousands of rows, each three statements of the platform's (about 2 ms a row): the package import plans one
     * call of this for every {@code rows} parts of the content to be replaced, ahead of the step that brings the
     * next content ({@link #replaceContent} deletes what is left, so a plan that counted short is slow, not wrong).
     * The quiz is a draft being imported into: the lock is the quiz's, the checks those of the replacement.
     */
    public static ProcessDefinition<ClearInput, ClearOutput, ProcessContext> clearContentProcess() {
        return ProcessDefinition.define(CLEAR_CONTENT, 1, ClearInput.class, ClearOutput.class, ProcessContext.class,
            pb -> pb
                .description("Deletes part of the content of a quiz without publications, to be replaced.")
                // Only the package import's steps call it: on its own it would leave a sponsor a half-emptied quiz.
                // Its permission is the one no role holds, as QB_QUIZ_RELEASE_FILES's (sub-processes are not checked).
                .subProcessOnly()
                .permissions(QbPermissions.CONTENT_SYSTEM)
                .requiresVerifiedEmail()
                .steps(CallerChecks::refuseBanned)
                .contextFactory((start, input) -> QuizEditing.start(start, input, input.quizId()))
                .outputMapper(ctx -> ctx.get(OUTPUT, ClearOutput.class))
                .steps(QuizProcesses::loadForReplace)
                .compute("Delete a part of the content", (metadata, ctx) -> {
                    ClearInput input = ctx.get(INPUT, ClearInput.class);
                    if (list(ctx, REPLACED_QUIZ).isEmpty()) {
                        throw new EntityNotFoundException(QbContent.QUIZ + " " + input.quizId() + " not found");
                    }
                    if (!list(ctx, REPLACED_PUBLICATIONS).isEmpty()) {
                        ctx.reject(new Violation("quizId", ContentCodes.IMPORT_HAS_PUBLICATIONS, "Only a quiz "
                            + "without publications takes another content", Map.of()));
                        return;
                    }
                    int before = list(ctx, TranslationProcesses.TRANSLATIONS).size() + list(ctx, IMAGES).size()
                        + list(ctx, MATERIALS).size() + list(ctx, OPTIONS).size() + list(ctx, QUESTIONS).size();
                    Set<Object> deleted = new HashSet<>();
                    int left = clearContent(ctx, input.rows(), deleted);
                    if (!deleted.isEmpty()) {
                        // The heading keeps counting what is there, as every other change of the parts does (an
                        // import stopped between its steps leaves a consistent draft), and the revision moves on so
                        // that an editor open on the quiz sees it changed.
                        long questions = list(ctx, QUESTIONS).stream().filter(row -> !deleted.contains(row.id()))
                            .count();
                        long materials = QuizLanguages.bases(list(ctx, MATERIALS)).stream()
                            .filter(row -> !deleted.contains(row.id())).count();
                        QuizEditing.touch(ctx, list(ctx, REPLACED_QUIZ).getFirst(), Map.of(
                            "questionCount", decimal((int) questions), "materialCount", decimal((int) materials)),
                            null, List.of());
                    }
                    ctx.put(OUTPUT, new ClearOutput(input.quizId(), before - left, left));
                }));
    }

    /** The key of the publications of a quiz whose content {@link #replaceContent} replaces. */
    public static final String REPLACED_PUBLICATIONS = "replacedPublications";
    /** The key of the quiz {@link #loadForReplace} found (a list: none without {@code intoQuizId}). */
    public static final String REPLACED_QUIZ = "replacedQuiz";

    /** The quiz {@link #loadForReplace} reads, as a list of its id (none without one). */
    private static List<Object> replaced(ProcessContext ctx) {
        Object quizId = ctx.contains(QUIZ_ID) ? ctx.get(QUIZ_ID) : null;
        return quizId == null ? new ArrayList<>() : new ArrayList<>(List.of(quizId));
    }

    private static EntityQuery partsOf(ProcessContext ctx) {
        return EntityQuery.builder().where(new QueryPredicate.In("quizId", replaced(ctx))).limit(Integer.MAX_VALUE)
            .build();
    }

    /**
     * F-C4: what replacing the content of the quiz in {@link QuizEditing#QUIZ_ID} reads, nothing when there is none
     * (a new draft): the quiz's lock, the quiz through the sponsor's dataset (another's or removed: none), every part,
     * one of its publications (any, drafts too), and where the asset library filled its places.
     */
    public static <I, O> void loadForReplace(ProcessDefinitionBuilder<I, O, ProcessContext> pb) {
        pb.step("Lock the quiz replaced", HoldLock.<ProcessContext>exclusive(ctx -> QbContent.lockName(
                replaced(ctx).isEmpty() ? null : replaced(ctx).getFirst())))
            .step("Load the quiz replaced", QueryEntities.<ProcessContext>of(
                QbContent.sponsorDataset(QbContent.QUIZ), ctx -> EntityQuery.builder()
                    .where(new QueryPredicate.In("quizId", replaced(ctx))).limit(1).build(), REPLACED_QUIZ))
            // The few rows (materials and their images, one publication) share a statement. The bank's own parts
            // (F-F11a: questions, options, translations, up to thousands of rows each) are read one statement each:
            // QueryEntities.all joins its queries on a constant, so the work grows with the product of their row
            // counts (79 million row pairs, 9 seconds, for a bank of 900 questions), where separate reads take a few
            // milliseconds each.
            .step("Load its materials and a publication", QueryEntities.<ProcessContext>all(
                QueryEntities.query(QbContent.defaultDataset(QbContent.MATERIAL), QuizProcesses::partsOf, MATERIALS),
                QueryEntities.query(QbContent.defaultDataset(QbContent.MATERIAL_IMAGE), QuizProcesses::partsOf,
                    IMAGES),
                QueryEntities.query(QbContent.defaultDataset(QbPublications.PUBLICATION), ctx -> EntityQuery.builder()
                    .where(new QueryPredicate.In("quizId", replaced(ctx))).limit(1).build(), REPLACED_PUBLICATIONS)))
            .step("Load its questions", QueryEntities.<ProcessContext>of(
                QbContent.defaultDataset(QbContent.QUESTION), QuizProcesses::partsOf, QUESTIONS))
            .step("Load its options", QueryEntities.<ProcessContext>of(
                QbContent.defaultDataset(QbContent.OPTION), QuizProcesses::partsOf, OPTIONS))
            .step("Load its translations", QueryEntities.<ProcessContext>of(
                QbContent.defaultDataset(QbContent.TRANSLATION), QuizProcesses::partsOf,
                TranslationProcesses.TRANSLATIONS))
            .steps(b -> AssetUses.load(b, ctx -> List.of(), ctx -> {
                if (replaced(ctx).isEmpty() || list(ctx, REPLACED_QUIZ).isEmpty()) {
                    return List.of();
                }
                ctx.put(QuizEditing.QUIZ, list(ctx, REPLACED_QUIZ).getFirst());
                return places(ctx);
            }));
    }

    /**
     * F-C4: replaces the whole content of the quiz {@link #loadForReplace} read with {@code content}, as a new draft
     * would be made of it ({@link #insertContent}): its parts deleted, the content's inserted, its heading (title,
     * introduction, cover, time limit, language) the content's, one revision more. Refused: no such quiz of the
     * caller's (404), a quiz with any publication (422 {@code QB_QUIZ_IMPORT_HAS_PUBLICATIONS}) or of another kind
     * (422 {@code QB_QUIZ_KIND_FIXED}). Its versions stay as they were.
     *
     * @return the quiz's id, or null when refused with violations
     */
    public static Object replaceContent(ProcessContext ctx, QuizSnapshot content, String title, Object language,
        Map<String, Map<String, String>> hashes) {
        List<EntityInstance> found = list(ctx, REPLACED_QUIZ);
        if (found.isEmpty()) {
            throw new EntityNotFoundException(QbContent.QUIZ + " " + ctx.get(QUIZ_ID) + " not found");
        }
        EntityInstance quiz = found.getFirst();
        ctx.put(QuizEditing.QUIZ, quiz);
        if (!list(ctx, REPLACED_PUBLICATIONS).isEmpty()) {
            ctx.reject(new Violation("intoQuizId", ContentCodes.IMPORT_HAS_PUBLICATIONS, "Only a quiz without "
                + "publications takes another content", Map.of()));
        }
        String kind = content.kind();
        if (!kind.equals(quiz.get("kind"))) {
            ctx.reject(new Violation("document.quiz.kind", ContentCodes.QUIZ_KIND_FIXED, "The file is a " + kind
                + ", the quiz a " + quiz.get("kind"), Map.of()));
        }
        if (ctx.hasViolations()) {
            return null;
        }
        clearContent(ctx);
        Object quizId = quiz.id();
        String owner = ctx.request().actorId();
        Object base = language != null ? language : quiz.get("language");
        Map<Integer, Object> materialIds = new LinkedHashMap<>();
        for (QuizSnapshot.Material material : content.materials()) {
            materialIds.put(material.no(), insertMaterial(ctx, quizId, owner, material, null, null));
        }
        Map<Integer, Object> questionIds = new LinkedHashMap<>();
        Map<String, Object> optionIds = new LinkedHashMap<>();
        insertQuestions(ctx, quizId, owner, content.questions(), 0, question -> unconfirmedMark(ctx, question),
            questionIds, optionIds);
        List<String> languages = QbContent.LANGUAGES.stream().filter(content.translations()::containsKey)
            .filter(l -> !l.equals(base)).toList();
        for (String translated : languages) {
            insertLanguage(ctx, quizId, owner, translated, content, content.translations().get(translated),
                hashes.getOrDefault(translated, Map.of()), materialIds, questionIds, optionIds);
        }
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("title", title);
        values.put("language", base);
        values.put("intro", content.intro());
        values.put("cover", content.cover());
        values.put("timeLimitSec", content.timeLimitSec() == null ? null : decimal(content.timeLimitSec()));
        // F-S7: the replaced content brings its order setting, as an import into a new quiz does.
        values.put("shuffleQuestions", !content.fixedOrder());
        // QB0: and its groups (none from a file without).
        values.put("questionGroups", QuestionGroups.format(content.groups()));
        values.put("questionCount", decimal(content.questions().size()));
        values.put("materialCount", decimal(content.materials().size()));
        values.put("translationLanguages", ContentLanguages.joinList(languages));
        QuizEditing.touch(ctx, quiz, values, null, List.of());
        return quizId;
    }

    /** F-C1b: every place of the quiz an asset may have filled: its own two, its materials, questions and options. */
    private static List<AssetUses.Place> places(ProcessContext ctx) {
        List<AssetUses.Place> places = new ArrayList<>();
        Object quizId = quiz(ctx).id();
        places.add(new AssetUses.Place(QbAssets.QUIZ_COVER, quizId));
        places.add(new AssetUses.Place(QbAssets.QUIZ_INTRO, quizId));
        list(ctx, MATERIALS).forEach(row -> places.add(new AssetUses.Place(QbAssets.MATERIAL, row.id())));
        list(ctx, QUESTIONS).forEach(row -> places.add(new AssetUses.Place(QbAssets.QUESTION_IMAGE, row.id())));
        list(ctx, OPTIONS).forEach(row -> places.add(new AssetUses.Place(QbAssets.OPTION_IMAGE, row.id())));
        return places;
    }

    /** The versions the quiz's submitted publications use or used before a switch (Q51), each once. */
    private static List<Object> publishedVersionIds(ProcessContext ctx) {
        Set<UUID> ids = new LinkedHashSet<>();
        for (String key : List.of(PUBLICATIONS, PAST_VERSIONS)) {
            for (EntityInstance row : list(ctx, key)) {
                UUID versionId = uuid(row.get("versionId"));
                if (versionId != null) {
                    ids.add(versionId);
                }
            }
        }
        return new ArrayList<>(ids);
    }

    /**
     * The files a removed quiz must keep (Q4, D-Q4-5): those in the snapshots of the versions its submitted
     * publications use (in any state but a draft, as their schedule rows say; a draft of a removed quiz cannot be
     * submitted any more, and a publication sent back to its draft loses its row).
     */
    static Set<UUID> filesStillNeeded(ProcessContext ctx) {
        Set<UUID> needed = new HashSet<>();
        list(ctx, PUBLISHED_VERSIONS).forEach(version -> needed.addAll(QuizSnapshots.files(
            QuizSnapshots.fromJson(version.get("content"))).keySet()));
        return needed;
    }

    /** The file of a {@code QbVersionFile}, whichever of its fields holds it. */
    static UUID fileOf(EntityInstance versionFile) {
        for (String field : List.of(QuizSnapshots.IMAGE, QuizSnapshots.PDF, QuizSnapshots.AUDIO)) {
            if (versionFile.get(field) != null) {
                return uuid(versionFile.get(field));
            }
        }
        return null;
    }

    // ---- clone -----------------------------------------------------------------------------------------------------

    public static ProcessDefinition<CloneInput, CloneOutput, ProcessContext> cloneQuiz() {
        return ProcessDefinition.define(CLONE, 1, CloneInput.class, CloneOutput.class, ProcessContext.class,
            pb -> pb
                .description("Copies a quiz, as its draft is or as one of its versions was, into a new draft.")
                .permissions(QbPermissions.CONTENT_WRITE)
                .requiresVerifiedEmail()
                .steps(CallerChecks::refuseBanned)
                .actsOn(QbContent.QUIZ, "quizId")
                .contextFactory((start, input) -> QuizEditing.start(start, input, input.quizId()))
                .outputMapper(ctx -> ctx.get(OUTPUT, CloneOutput.class))
                .steps(QuizEditing::lockAndLoad)
                .steps(b -> QuizEditing.loadAll(b, "Load the materials", QbContent.MATERIAL, MATERIALS))
                .steps(b -> QuizEditing.loadAll(b, "Load the images", QbContent.MATERIAL_IMAGE, IMAGES))
                .steps(b -> QuizEditing.loadAll(b, "Load the questions", QbContent.QUESTION, QUESTIONS))
                .steps(b -> QuizEditing.loadAll(b, "Load the options", QbContent.OPTION, OPTIONS))
                .steps(b -> QuizEditing.loadAll(b, "Load the translations", QbContent.TRANSLATION,
                    TranslationProcesses.TRANSLATIONS))
                .step("Load the version", QueryEntities.<ProcessContext>of(
                    QbContent.defaultDataset(QbContent.VERSION), ctx -> {
                        Integer versionNo = ctx.get(INPUT, CloneInput.class).versionNo();
                        return versionNo == null ? none() : version(ctx.get(QUIZ_ID), versionNo);
                    }, VERSIONS))
                .compute("Copy the quiz", (metadata, ctx) -> copy(ctx)));
    }

    static void copy(ProcessContext ctx) {
        CloneInput input = ctx.get(INPUT, CloneInput.class);
        EntityInstance source = quiz(ctx);
        QuizSnapshot content;
        Map<String, Map<String, String>> hashes = Map.of();
        // F-S9: the topics go with the copy, the draft's or the version's.
        EntityInstance topicsOf = source;
        if (input.versionNo() == null) {
            // Q73a: the draft's other languages as they are, complete or not, and out of date where they are.
            QuizLanguages.Draft draft = QuizLanguages.of(source, list(ctx, MATERIALS), list(ctx, IMAGES),
                list(ctx, QUESTIONS), list(ctx, OPTIONS), list(ctx, TranslationProcesses.TRANSLATIONS));
            QuizSnapshot base = draft.snapshot();
            content = base.withTranslations(draft.all());
            hashes = draft.hashes();
            // QB0 rule 8: the draft's AI questions not confirmed stay so in the copy (numbered as the snapshot).
            java.util.Set<Integer> unconfirmed = new java.util.LinkedHashSet<>();
            List<EntityInstance> ordered = QuizEditing.ordered(list(ctx, QUESTIONS));
            for (int i = 0; i < ordered.size(); i++) {
                if (Boolean.TRUE.equals(ordered.get(i).get("aiUnconfirmed"))) {
                    unconfirmed.add(i + 1);
                }
            }
            ctx.put(UNCONFIRMED, unconfirmed);
        } else if (list(ctx, VERSIONS).isEmpty()) {
            ctx.reject(new Violation("versionNo", ContentCodes.VERSION_NOT_FOUND, "The quiz has no version "
                + input.versionNo(), Map.of("versionNo", input.versionNo())));
            return;
        } else {
            topicsOf = list(ctx, VERSIONS).getFirst();
            content = QuizSnapshots.fromJson(topicsOf.get("content"));
        }
        Map<String, Object> topics = new LinkedHashMap<>();
        topics.put("topics", topicsOf.get("topics"));
        topics.put("customTopics", topicsOf.get("customTopics"));
        Object quizId = insertContent(ctx, content, text(input.title()) == null ? content.title() : input.title(),
            content.aiGenerated(), source.id(), source.get("language"), hashes, topics);
        ctx.put(OUTPUT, new CloneOutput(uuid(quizId), uuid(source.id()), input.versionNo(), 1, ctx.opTime()));
    }

    /**
     * Writes a new draft of the caller's with the content: the quiz, its materials and their images, its questions
     * and their options, numbered in their order. For copies and imports (Q16), whose files are the caller's.
     *
     * @param clonedFrom the quiz copied, or null
     * @param language   the quiz's language (Q59a): a copy's source's; null for the caller's interface language
     * @return the new quiz's key
     */
    public static Object insertContent(ProcessContext ctx, QuizSnapshot content, String title, boolean aiGenerated,
        Object clonedFrom, Object language) {
        return insertContent(ctx, content, title, aiGenerated, clonedFrom, language, Map.of());
    }

    /**
     * As {@link #insertContent(ProcessContext, QuizSnapshot, String, boolean, Object, Object)}, with the content's
     * other languages (Q73a): their translations, own images and materials, each translation recording the base hash
     * {@code hashes} gives for it (a copy keeps what was out of date out of date), else the present base's.
     */
    public static Object insertContent(ProcessContext ctx, QuizSnapshot content, String title, boolean aiGenerated,
        Object clonedFrom, Object language, Map<String, Map<String, String>> hashes) {
        return insertContent(ctx, content, title, aiGenerated, clonedFrom, language, hashes, Map.of());
    }

    /**
     * As {@link #insertContent(ProcessContext, QuizSnapshot, String, boolean, Object, Object, Map)}, with more of the
     * quiz's own values ({@code more}: F-S9's topics of a copy).
     */
    static Object insertContent(ProcessContext ctx, QuizSnapshot content, String title, boolean aiGenerated,
        Object clonedFrom, Object language, Map<String, Map<String, String>> hashes, Map<String, Object> more) {
        Map<String, Object> heading = new LinkedHashMap<>();
        heading.put("title", title);
        if (language != null) {
            heading.put("language", language);
        }
        heading.put("intro", content.intro());
        heading.put("cover", content.cover());
        heading.put("timeLimitSec", content.timeLimitSec() == null ? null : decimal(content.timeLimitSec()));
        // F-S7: a copy or an import keeps the order setting.
        heading.put("shuffleQuestions", !content.fixedOrder());
        // A copy is of the same kind (D-Q12-1: the kind only changes by making a new quiz).
        Map<String, Object> values = newQuiz(ctx, heading, content.kind(), aiGenerated, clonedFrom);
        values.put("questionCount", decimal(content.questions().size()));
        values.put("materialCount", decimal(content.materials().size()));
        List<String> languages = QbContent.LANGUAGES.stream().filter(content.translations()::containsKey)
            .filter(l -> !l.equals(values.get("language"))).toList();
        values.put("translationLanguages", ContentLanguages.joinList(languages));
        // QB0: a copy keeps the groups of its questions (their ids are the new quiz's own from now on).
        values.put("questionGroups", QuestionGroups.format(content.groups()));
        values.putAll(more);
        Object quizId = ctx.changes().insert(QbContent.QUIZ, values);

        String owner = ctx.request().actorId();
        Map<Integer, Object> materialIds = new LinkedHashMap<>();
        for (QuizSnapshot.Material material : content.materials()) {
            materialIds.put(material.no(), insertMaterial(ctx, quizId, owner, material, null, null));
        }
        Map<Integer, Object> questionIds = new LinkedHashMap<>();
        Map<String, Object> optionIds = new LinkedHashMap<>();
        insertQuestions(ctx, quizId, owner, content.questions(), 0, question -> unconfirmedMark(ctx, question),
            questionIds, optionIds);
        for (String translated : languages) {
            insertLanguage(ctx, quizId, owner, translated, content, content.translations().get(translated),
                hashes.getOrDefault(translated, Map.of()), materialIds, questionIds, optionIds);
        }
        return quizId;
    }

    /**
     * QB0 rule 8: the context's key of the numbers (from 1) of the content's questions the AI wrote and nobody
     * confirmed ({@code Set<Integer>}), put by a copy of a draft and an import of a file before
     * {@link #insertContent} or {@link #replaceContent}: they stay unconfirmed in the new draft, so no copy or file
     * makes them confirmed. None put, none.
     */
    public static final String UNCONFIRMED = "qb.unconfirmedQuestions";

    /** The AI's mark for one of the content's questions, as {@link #UNCONFIRMED} gives it. */
    private static Map<String, Object> unconfirmedMark(ProcessContext ctx, QuizSnapshot.Question question) {
        if (ctx.contains(UNCONFIRMED) && ((java.util.Set<?>) ctx.get(UNCONFIRMED)).contains(question.no())) {
            return Map.of("aiUnconfirmed", true);
        }
        return Map.of();
    }

    /**
     * Inserts questions with their options, each at its number plus {@code offset}, with more values of its own
     * ({@code more}: F-S6's import batch); fills {@code questionIds} (by number) and {@code optionIds} (by
     * {@link QuizSnapshot#optionTextKey}).
     */
    static void insertQuestions(ProcessContext ctx, Object quizId, String owner, List<QuizSnapshot.Question> questions,
        int offset, java.util.function.Function<QuizSnapshot.Question, Map<String, Object>> more,
        Map<Integer, Object> questionIds, Map<String, Object> optionIds) {
        for (QuizSnapshot.Question question : questions) {
            Map<String, Object> q = new LinkedHashMap<>();
            q.put("quizId", quizId);
            q.put("ownerId", owner);
            q.put("seq", decimal(question.no() + offset));
            q.put("stem", question.stem());
            q.put("image", question.image());
            q.put("points", decimal(question.points()));
            q.put("selection", question.selection());
            // F-S7: and its difficulty.
            q.put("difficulty", question.difficulty());
            // Q119b: and its explanation.
            q.put("explanation", question.explanation());
            // QB0: and its group.
            q.put("groupId", question.group());
            q.putAll(more.apply(question));
            Object questionId = ctx.changes().insert(QbContent.QUESTION, q);
            for (QuizSnapshot.Option option : question.options()) {
                Map<String, Object> o = new LinkedHashMap<>();
                o.put("questionId", questionId);
                o.put("quizId", quizId);
                o.put("ownerId", owner);
                o.put("seq", decimal(option.no()));
                o.put("text", option.text());
                o.put("image", option.image());
                o.put("correct", option.correct());
                optionIds.put(QuizSnapshot.optionTextKey(question.no(), option.no()),
                    ctx.changes().insert(QbContent.OPTION, o));
            }
            questionIds.put(question.no(), questionId);
        }
    }

    /**
     * F-S6: the translations of imported questions and their options only (no title, intro or materials), keyed by
     * the questions' numbers in the batch.
     */
    static void insertQuestionTranslations(ProcessContext ctx, Object quizId, String owner, String language,
        List<QuizSnapshot.Question> questions, QuizSnapshot.Language t, Map<String, String> hashes,
        Map<Integer, Object> questionIds, Map<String, Object> optionIds) {
        Map<String, String> sources = new LinkedHashMap<>();
        for (QuizSnapshot.Question q : questions) {
            sources.put(QuizSnapshot.stemKey(q.no()), q.stem());
            // Q119b: its explanation's translation is stale as the stem's is.
            if (q.explanation() != null) {
                sources.put(QuizSnapshot.explanationKey(q.no()), q.explanation());
            }
            q.options().forEach(o -> sources.put(QuizSnapshot.optionTextKey(q.no(), o.no()), o.text()));
        }
        Map<String, Object[]> rows = new LinkedHashMap<>();
        t.texts().forEach((key, text) -> rows.put(key, new Object[] {text, null}));
        t.images().forEach((key, image) -> rows.put(key, new Object[] {null, image}));
        rows.forEach((key, value) -> {
            String element = SNAPSHOT_KEY.matcher(key).matches() ? elementKey(key, questionIds, optionIds) : null;
            if (element == null) {
                return;
            }
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("quizId", quizId);
            row.put("ownerId", owner);
            row.put("language", language);
            row.put("elementKey", element);
            row.put("text", value[0]);
            row.put("image", value[1]);
            row.put("sourceHash", value[0] == null ? null
                : hashes.getOrDefault(key, ContentLanguages.sourceHash(sources.get(key))));
            row.put("translatedBy", ContentLanguages.BY_SPONSOR);
            ctx.changes().insert(QbContent.TRANSLATION, row);
        });
    }

    private static Object insertMaterial(ProcessContext ctx, Object quizId, String owner,
        QuizSnapshot.Material material, Object variantOf, String language) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("quizId", quizId);
        m.put("ownerId", owner);
        m.put("seq", decimal(material.no()));
        m.put("kind", material.kind());
        m.put("title", material.title());
        m.put("description", material.description());
        m.put("body", material.body());
        m.put("url", material.url());
        m.put("pdf", material.pdf());
        m.put("audio", material.audio());
        m.put("watchToAnswer", variantOf == null && material.watchToAnswer());
        m.put("durationSec", variantOf == null && material.durationSec() != null ? decimal(material.durationSec()) : null);
        // F-S10: the sponsor's mark of a vertical video, on a base material only.
        m.put("vertical", variantOf == null && material.vertical() ? Boolean.TRUE : null);
        if (variantOf != null) {
            m.put("variantOf", variantOf);
            m.put("language", language);
        }
        Object materialId = ctx.changes().insert(QbContent.MATERIAL, m);
        for (QuizSnapshot.Image image : material.images()) {
            Map<String, Object> i = new LinkedHashMap<>();
            i.put("materialId", materialId);
            i.put("quizId", quizId);
            i.put("ownerId", owner);
            i.put("seq", decimal(image.no()));
            i.put("image", image.image());
            i.put("caption", image.caption());
            ctx.changes().insert(QbContent.MATERIAL_IMAGE, i);
        }
        return materialId;
    }

    private static final java.util.regex.Pattern SNAPSHOT_KEY =
        java.util.regex.Pattern.compile("q(\\d+)(?:\\.o(\\d+))?\\.(stem|text|image|explanation)");

    /** Writes one other language of a new draft: its translations by the new items' keys, and its materials. */
    private static void insertLanguage(ProcessContext ctx, Object quizId, String owner, String language,
        QuizSnapshot content, QuizSnapshot.Language t, Map<String, String> hashes, Map<Integer, Object> materialIds,
        Map<Integer, Object> questionIds, Map<String, Object> optionIds) {
        Map<String, String> sources = new LinkedHashMap<>();
        sources.put(QuizSnapshot.TITLE_KEY, content.title());
        sources.put(QuizSnapshot.INTRO_KEY, content.intro());
        for (QuizSnapshot.Question q : content.questions()) {
            sources.put(QuizSnapshot.stemKey(q.no()), q.stem());
            // Q119b: its explanation's translation is stale as the stem's is.
            if (q.explanation() != null) {
                sources.put(QuizSnapshot.explanationKey(q.no()), q.explanation());
            }
            q.options().forEach(o -> sources.put(QuizSnapshot.optionTextKey(q.no(), o.no()), o.text()));
        }
        Map<String, Object[]> rows = new LinkedHashMap<>();
        t.texts().forEach((key, text) -> rows.put(key, new Object[] {text, null}));
        t.images().forEach((key, image) -> rows.put(key, new Object[] {null, image}));
        rows.forEach((key, value) -> {
            String element = elementKey(key, questionIds, optionIds);
            if (element == null) {
                return;
            }
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("quizId", quizId);
            row.put("ownerId", owner);
            row.put("language", language);
            row.put("elementKey", element);
            row.put("text", value[0]);
            row.put("image", value[1]);
            row.put("sourceHash", value[0] == null ? null
                : hashes.getOrDefault(key, ContentLanguages.sourceHash(sources.get(key))));
            row.put("translatedBy", ContentLanguages.BY_SPONSOR);
            ctx.changes().insert(QbContent.TRANSLATION, row);
        });
        for (QuizSnapshot.Material material : t.materials()) {
            Object base = materialIds.get(material.no());
            if (base != null) {
                insertMaterial(ctx, quizId, owner, material, base, language);
            }
        }
    }

    /** The draft's key of an element named by its key in a snapshot; null for none of the content's. */
    private static String elementKey(String key, Map<Integer, Object> questionIds, Map<String, Object> optionIds) {
        if (QuizSnapshot.TITLE_KEY.equals(key)) {
            return ContentLanguages.TITLE;
        }
        if (QuizSnapshot.INTRO_KEY.equals(key)) {
            return ContentLanguages.INTRO;
        }
        if (QuizSnapshot.COVER_KEY.equals(key)) {
            return ContentLanguages.COVER;
        }
        java.util.regex.Matcher m = SNAPSHOT_KEY.matcher(key);
        if (!m.matches()) {
            return null;
        }
        int question = Integer.parseInt(m.group(1));
        if (m.group(2) == null) {
            Object id = questionIds.get(question);
            return id == null || "text".equals(m.group(3)) ? null
                : "stem".equals(m.group(3)) ? ContentLanguages.stem(id)
                : "explanation".equals(m.group(3)) ? ContentLanguages.explanation(id)
                : ContentLanguages.questionImage(id);
        }
        Object id = optionIds.get(QuizSnapshot.optionTextKey(question, Integer.parseInt(m.group(2))));
        return id == null || "stem".equals(m.group(3)) || "explanation".equals(m.group(3)) ? null
            : "text".equals(m.group(3)) ? ContentLanguages.optionText(id) : ContentLanguages.optionImage(id);
    }

    // ---- versions --------------------------------------------------------------------------------------------------

    public static ProcessDefinition<QuizRef, VersionOutput, ProcessContext> publishVersion() {
        return ProcessDefinition.define(PUBLISH_VERSION, 1, QuizRef.class, VersionOutput.class, ProcessContext.class,
            pb -> pb
                .description("Saves the draft as the next version of the quiz, once it is complete.")
                .permissions(QbPermissions.CONTENT_WRITE)
                .requiresVerifiedEmail()
                .steps(CallerChecks::refuseBanned)
                .actsOn(QbContent.QUIZ, "quizId")
                .contextFactory((start, input) -> QuizEditing.start(start, input, input.quizId()))
                .outputMapper(ctx -> ctx.get(OUTPUT, VersionOutput.class))
                .steps(QuizEditing::lockAndLoad)
                .steps(b -> QuizEditing.loadAll(b, "Load the materials", QbContent.MATERIAL, MATERIALS))
                .steps(b -> QuizEditing.loadAll(b, "Load the images", QbContent.MATERIAL_IMAGE, IMAGES))
                .steps(b -> QuizEditing.loadAll(b, "Load the questions", QbContent.QUESTION, QUESTIONS))
                .steps(b -> QuizEditing.loadAll(b, "Load the options", QbContent.OPTION, OPTIONS))
                .steps(b -> QuizEditing.loadAll(b, "Load the version files", QbContent.VERSION_FILE, VERSION_FILES))
                .steps(b -> QuizEditing.loadAll(b, "Load the translations", QbContent.TRANSLATION,
                    TranslationProcesses.TRANSLATIONS))
                .step("Load the latest version", QueryEntities.<ProcessContext>of(
                    QbContent.defaultDataset(QbContent.VERSION),
                    ctx -> version(ctx.get(QUIZ_ID), (int) number(quiz(ctx).get("latestVersionNo"))), VERSIONS))
                .compute("Save the version", (metadata, ctx) -> version(ctx)));
    }

    static void version(ProcessContext ctx) {
        EntityInstance quiz = quiz(ctx);
        if (!QuizEditing.current(ctx, quiz, ctx.get(INPUT, QuizRef.class).baseRevision())) {
            return;
        }
        // Q73a (D-Q73-7): the version keeps the languages that are complete; the others are left out and said so.
        QuizLanguages.Draft draft = QuizLanguages.of(quiz, list(ctx, MATERIALS), list(ctx, IMAGES),
            list(ctx, QUESTIONS), list(ctx, OPTIONS), list(ctx, TranslationProcesses.TRANSLATIONS));
        QuizSnapshot content = draft.snapshot();
        List<Violation> problems = new ArrayList<>(QuizCompleteness.check(content));
        // QB0 (rule 8): a question the AI wrote is in a version only once the sponsor confirmed it.
        long unconfirmed = list(ctx, QUESTIONS).stream()
            .filter(question -> Boolean.TRUE.equals(question.get("aiUnconfirmed"))).count();
        if (unconfirmed > 0) {
            problems.add(new Violation("questions", ContentCodes.AI_UNCONFIRMED, unconfirmed + " questions the AI "
                + "wrote are not confirmed yet", Map.of("count", unconfirmed)));
        }
        if (!problems.isEmpty()) {
            problems.forEach(ctx::reject);
            return;
        }
        String json = QuizSnapshots.toJson(content);
        int size = QuizSnapshots.size(json);
        if (size > ContentLimits.MAX_SNAPSHOT_BYTES) {
            ctx.reject(new Violation(null, ContentCodes.TOO_LARGE, "The quiz is " + size + " bytes as a version, more "
                + "than " + ContentLimits.MAX_SNAPSHOT_BYTES, Map.of("size", size,
                "max", ContentLimits.MAX_SNAPSHOT_BYTES)));
            return;
        }
        String hash = QuizSnapshots.hash(content);
        List<EntityInstance> latest = list(ctx, VERSIONS);
        // The language is the version's own column, not in the content (Q59a): a new language alone is a change too.
        Object language = quiz.get("language");
        List<String> languages = draft.languages(String.valueOf(language));
        String languagesColumn = content.translations().isEmpty() ? null : ContentLanguages.joinList(languages);
        // F-S9: the topics are the version's own columns too (not in the content, whose hash stays what it was).
        com.jabiz.quizbuks.topic.TopicRules.Topics topics = com.jabiz.quizbuks.topic.TopicRules.Topics.of(
            quiz.get("topics"), quiz.get("customTopics"));
        if (!latest.isEmpty() && hash.equals(latest.getFirst().get("contentHash"))
            && java.util.Objects.equals(language, latest.getFirst().get("language"))
            && java.util.Objects.equals(languagesColumn, latest.getFirst().get("languages"))
            && topics.equals(com.jabiz.quizbuks.topic.TopicRules.Topics.of(latest.getFirst().get("topics"),
                latest.getFirst().get("customTopics")))) {
            ctx.reject(new Violation(null, ContentCodes.VERSION_UNCHANGED, "The quiz is as its version "
                + latest.getFirst().get("label") + " was", Map.of("label", latest.getFirst().get("label"))));
            return;
        }
        int versionNo = (int) number(quiz.get("latestVersionNo")) + 1;
        String label = VersionLabels.label(versionNo);
        Object owner = quiz.get("ownerId");
        Map<String, Object> version = new LinkedHashMap<>();
        version.put("quizId", quiz.id());
        version.put("ownerId", owner);
        version.put("versionNumber", decimal(versionNo));
        version.put("label", label);
        version.put("title", content.title());
        version.put("timeLimitSec", content.timeLimitSec() == null ? null : decimal(content.timeLimitSec()));
        version.put("language", language);
        version.put("languages", languagesColumn);
        version.put("topics", topics.codesColumn());
        version.put("customTopics", topics.customColumn());
        version.put("questionCount", decimal(content.questions().size()));
        version.put("materialCount", decimal(content.materials().size()));
        version.put("fullScore", decimal(content.fullScore()));
        version.put("content", json);
        version.put("contentHash", hash);
        version.put("versionedAt", ctx.opTime());
        Object versionId = ctx.changes().insert(QbContent.VERSION, version);

        // The files the platform must keep while the version may be used: those not registered yet.
        Set<UUID> registered = new HashSet<>();
        list(ctx, VERSION_FILES).forEach(file -> registered.add(fileOf(file)));
        QuizSnapshots.files(content).forEach((file, field) -> {
            if (!registered.contains(file)) {
                Map<String, Object> row = new LinkedHashMap<>();
                row.put("quizId", quiz.id());
                row.put("ownerId", owner);
                row.put("firstVersionNo", decimal(versionNo));
                row.put(field, file);
                ctx.changes().insert(QbContent.VERSION_FILE, row);
            }
        });

        Map<String, Object> values = new LinkedHashMap<>();
        values.put("status", QbContent.VERSIONED);
        values.put("latestVersionNo", decimal(versionNo));
        values.put("versionLabel", label);
        values.put("changedSinceVersion", false);
        ctx.changes().update(QbContent.QUIZ, quiz.id(), quiz.version(), values);
        ctx.put(OUTPUT, new VersionOutput(uuid(quiz.id()), uuid(versionId), versionNo, label,
            content.questions().size(), content.materials().size(), content.fullScore(), hash,
            number(quiz.get("revision")), languages,
            draft.statuses().stream().filter(status -> !status.complete()).toList()));
    }

    private static EntityQuery version(Object quizId, int versionNo) {
        return EntityQuery.builder().where(new QueryPredicate.And(List.of(new QueryPredicate.Eq("quizId", quizId),
            new QueryPredicate.Eq("versionNumber", versionNo)))).limit(1).build();
    }

    private static EntityQuery none() {
        return EntityQuery.builder().where(new QueryPredicate.In("quizId", new ArrayList<>())).limit(1).build();
    }

    private QuizProcesses() {}
}
