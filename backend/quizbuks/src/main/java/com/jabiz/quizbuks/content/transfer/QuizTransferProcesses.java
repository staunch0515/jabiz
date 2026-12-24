package com.jabiz.quizbuks.content.transfer;

import com.jabiz.entity.Violation;
import com.jabiz.param.ParamValues;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.process.StepSpec;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.content.ContentCodes;
import com.jabiz.quizbuks.content.QuizEditing;
import com.jabiz.quizbuks.content.QuizBankLimits;
import com.jabiz.quizbuks.content.QuizProcesses;
import com.jabiz.quizbuks.content.QuizSnapshot;
import com.jabiz.quizbuks.identity.CallerChecks;
import com.jabiz.quizbuks.page.QbSponsorProducts;
import com.jabiz.quizbuks.page.SponsorProductProcesses;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.file.FileEntities;
import com.jabiz.runtime.process.steps.CallProcess;
import com.jabiz.runtime.process.steps.LoadParams;
import com.jabiz.runtime.process.steps.QueryEntities;
import com.jabiz.runtime.process.steps.SaveChanges;
import jakarta.validation.constraints.NotNull;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Importing a quiz file into a new draft (docs/quizbuks/plans/Q16-quiz-transfer.md). The export is the sponsor
 * console's own (it reads the draft and its files as the editor does); the server never reads a file's data. Both
 * processes read the file with {@link QuizFileFormat} (which version, which readers) and check it with
 * {@link QuizFileChecks}; a refusal lists every problem (422).
 * <ul>
 *   <li>{@value #CHECK}: the file without its files' data, before anything is uploaded: what the import would make
 *       and which files it needs. Writes nothing.</li>
 *   <li>{@value #IMPORT}: the same file with the keys of the files uploaded for it (each by the caller, through the
 *       content's policies): the quiz with all its questions and materials in one transaction, as a copy makes
 *       one ({@link QuizProcesses#insertContent}); nothing at all when anything is wrong.</li>
 * </ul>
 */
public final class QuizTransferProcesses {

    public static final String CHECK = "QB_QUIZ_IMPORT_CHECK";
    public static final String IMPORT = "QB_QUIZ_IMPORT";

    private static final String INPUT = "input";
    private static final String READING = "reading";
    private static final String OUTPUT = "output";
    /** F-S6: the bank's limits as read by the process. */
    private static final String LIMITS = "bankLimits";

    /** @param document the file's JSON; its files' {@code data} may be left out (they are never read) */
    public record CheckInput(@NotNull Map<String, Object> document) {}

    /** A file the import needs uploaded: its key in the file and the policy to upload it with. */
    public record FileNeed(String key, String policy, String name, String type, long size) {}

    /**
     * @param formatVersion the file's own version
     * @param readers       the versions it is read through, its own first, the current one last
     * @param language      the base language the file names (Q73a); null for the caller's interface language
     * @param languages     the file's other languages (Q73a)
     */
    public record CheckOutput(int formatVersion, int currentVersion, List<Integer> readers, String kind,
        String title, int questions, int materials, List<FileNeed> files, String language, List<String> languages,
        int products, List<String> missingProducts) {}

    /**
     * @param files      the key of each file the quiz uses (its key in the file) as uploaded by the caller
     * @param intoQuizId F-C4: instead of a new draft, the caller's own quiz whose whole content the file replaces;
     *                   only a quiz without publications (422 {@code QB_QUIZ_IMPORT_HAS_PUBLICATIONS}); another's or
     *                   a removed one: 404
     * @param aiGenerated F-C7b-2: a new draft is marked as made with AI (the label only ever goes on, never off:
     *                   a file's own claim is not taken, only the caller's)
     */
    public record ImportInput(@NotNull Map<String, Object> document, Map<String, UUID> files, UUID intoQuizId,
        Boolean aiGenerated) {

        /** As before F-C7b-2: not marked as made with AI. */
        public ImportInput(Map<String, Object> document, Map<String, UUID> files, UUID intoQuizId) {
            this(document, files, intoQuizId, null);
        }

        /** As before F-C4: a new draft. */
        public ImportInput(Map<String, Object> document, Map<String, UUID> files) {
            this(document, files, null, null);
        }
    }

    public record ImportOutput(UUID quizId, int formatVersion, List<Integer> readers) {}

    private QuizTransferProcesses() {}

    public static ProcessDefinition<CheckInput, CheckOutput, ProcessContext> check() {
        return ProcessDefinition.define(CHECK, 1, CheckInput.class, CheckOutput.class, ProcessContext.class,
            pb -> pb
                .description("Checks a quiz file before importing it: its format version and its content.")
                .permissions(QbPermissions.CONTENT_WRITE)
                .requiresVerifiedEmail()
                .steps(CallerChecks::refuseBanned)
                .contextFactory((start, input) -> {
                    ProcessContext ctx = new ProcessContext(start);
                    ctx.put(INPUT, input);
                    return ctx;
                })
                .outputMapper(ctx -> ctx.get(OUTPUT, CheckOutput.class))
                .step("Load the caller's products", loadProducts())
                .step("Load the bank's limits", LoadParams.<ProcessContext>optional(ProcessContext::opTime, LIMITS,
                    QuizBankLimits.PARAMS))
                .compute("Read the file", (metadata, ctx) -> {
                    QuizFile file = read(ctx, ctx.get(INPUT, CheckInput.class).document());
                    if (file == null) {
                        return;
                    }
                    QuizFileFormat.Reading reading = ctx.get(READING, QuizFileFormat.Reading.class);
                    List<FileNeed> needs = new ArrayList<>();
                    QuizFileChecks.needed(file).forEach((key, field) -> {
                        QuizFile.FileEntry entry = file.files().get(key);
                        needs.add(new FileNeed(key, field.policy(), entry.name(), entry.type(), entry.size()));
                    });
                    ProductLinks links = links(ctx, file);
                    ctx.put(OUTPUT, new CheckOutput(reading.version(), QuizFileFormat.CURRENT, reading.readers(),
                        file.kind(), file.title(), file.questions().size(), file.materials().size(), needs,
                        file.language(), List.copyOf(file.translations().keySet()), links.count(), links.missing()));
                }));
    }

    public static ProcessDefinition<ImportInput, ImportOutput, ProcessContext> importQuiz() {
        return ProcessDefinition.define(IMPORT, 1, ImportInput.class, ImportOutput.class, ProcessContext.class,
            pb -> pb
                .description("Imports a quiz file into a new draft, or into one of the caller's quizzes without "
                    + "publications, with the files uploaded for it.")
                .permissions(QbPermissions.CONTENT_WRITE)
                .requiresVerifiedEmail()
                .steps(CallerChecks::refuseBanned)
                .contextFactory((start, input) -> {
                    ProcessContext ctx = new ProcessContext(start);
                    ctx.put(INPUT, input);
                    if (input.intoQuizId() != null) {
                        ctx.put(QuizEditing.QUIZ_ID, input.intoQuizId());
                    }
                    return ctx;
                })
                .outputMapper(ctx -> ctx.get(OUTPUT, ImportOutput.class))
                // F-C4: the quiz whose content the file replaces (nothing read for a new draft).
                .steps(QuizProcesses::loadForReplace)
                .step("Load the caller's products", loadProducts())
                .step("Load the bank's limits", LoadParams.<ProcessContext>optional(ProcessContext::opTime, LIMITS,
                    QuizBankLimits.PARAMS))
                .steps(b -> QuizEditing.loadFiles(b, ctx -> {
                    Map<String, UUID> files = ctx.get(INPUT, ImportInput.class).files();
                    return files == null ? List.of() : List.copyOf(files.values());
                }))
                .compute("Import the quiz", (metadata, ctx) -> imported(ctx))
                // Q100e: the products the file names that the caller has, as the products page sets them (the new
                // draft saved first: the sub-process reads it).
                // F-C4: a replaced content replaces the quiz's products too (none in the file: none any more).
                .step("Save the draft", SaveChanges.<ProcessContext>when(QuizTransferProcesses::showsProducts))
                .step("Show the products", CallProcess.<ProcessContext>when(QuizTransferProcesses::showsProducts,
                    SponsorProductProcesses.QUIZ_PRODUCTS_SET, 1, ctx -> ctx.get(LINKS, ProductLinks.class)
                        .input(ctx.get(OUTPUT, ImportOutput.class).quizId()), null)));
    }

    /** Whether the import sets the quiz's products: some found, or a replaced content (whose old ones go). */
    private static boolean showsProducts(ProcessContext ctx) {
        return !ctx.hasViolations() && ctx.contains(LINKS) && (ctx.get(LINKS, ProductLinks.class).count() > 0
            || ctx.get(INPUT, ImportInput.class).intoQuizId() != null);
    }

    private static final String PRODUCTS = "products";
    private static final String LINKS = "productLinks";

    /** All the caller's own products (not cut at the limit, which bounds only new ones), for those the file names. */
    private static StepSpec<QueryEntities.Metadata<ProcessContext>, ProcessContext> loadProducts() {
        return QueryEntities.of(QbSponsorProducts.DEFAULT_DATASET, ctx -> EntityQuery.builder()
            .where(new QueryPredicate.In("userId", List.of(ctx.request().actorId())))
            .limit(Integer.MAX_VALUE).build(), PRODUCTS);
    }

    /**
     * The file's products found among the caller's own (D-Q100-14): by code, else by id; those not found are only
     * listed (the import goes on without them).
     */
    record ProductLinks(List<UUID> quiz, List<SponsorProductProcesses.QuestionProduct> questions,
        List<String> missing) {
        int count() {
            return quiz.size() + questions.size();
        }

        SponsorProductProcesses.QuizProductsInput input(UUID quizId) {
            return new SponsorProductProcesses.QuizProductsInput(quizId, quiz, questions);
        }
    }

    @SuppressWarnings("unchecked")
    private static ProductLinks links(ProcessContext ctx, QuizFile file) {
        List<EntityInstance> own = ctx.contains(PRODUCTS) ? (List<EntityInstance>) ctx.get(PRODUCTS) : List.of();
        Map<String, UUID> byCode = new LinkedHashMap<>();
        Map<String, UUID> byId = new LinkedHashMap<>();
        for (EntityInstance row : own) {
            UUID id = UUID.fromString(String.valueOf(row.id()));
            byId.put(id.toString(), id);
            if (row.get("code") != null) {
                byCode.put(String.valueOf((Object) row.get("code")), id);
            }
        }
        List<String> missing = new ArrayList<>();
        java.util.function.Function<QuizFile.ProductRef, UUID> find = ref -> {
            UUID id = ref.code() != null ? byCode.get(ref.code()) : byId.get(ref.productId());
            if (id == null && !missing.contains(ref.toString())) {
                missing.add(ref.toString());
            }
            return id;
        };
        List<UUID> quiz = new ArrayList<>();
        for (QuizFile.ProductRef ref : file.products().quiz()) {
            UUID id = find.apply(ref);
            if (id != null && !quiz.contains(id)) {
                quiz.add(id);
            }
        }
        List<SponsorProductProcesses.QuestionProduct> questions = new ArrayList<>();
        for (QuizFile.QuestionProduct link : file.products().questions()) {
            UUID id = find.apply(link.product());
            if (id != null) {
                questions.add(new SponsorProductProcesses.QuestionProduct(link.no(), id));
            }
        }
        ProductLinks links = new ProductLinks(List.copyOf(quiz), List.copyOf(questions), List.copyOf(missing));
        ctx.put(LINKS, links);
        return links;
    }

    /** The file, read and checked; null (with the problems rejected) when it cannot be imported. */
    private static QuizFile read(ProcessContext ctx, Map<String, ?> document) {
        return read(ctx, document, QuizBankLimits.maxQuestions(ctx.get(LIMITS, ParamValues.class)));
    }

    /**
     * The file, read and checked with at most {@code maxQuestions} questions; null (with the problems rejected) when
     * it cannot be imported. F-S6: also for a batch of questions imported into a quiz.
     */
    public static QuizFile read(ProcessContext ctx, Map<String, ?> document, int maxQuestions) {
        QuizFileFormat.Reading reading = QuizFileFormat.read(document);
        ctx.put(READING, reading);
        if (!reading.supported()) {
            Map<String, Object> params = new LinkedHashMap<>();
            params.put("status", reading.status().name());
            params.put("version", reading.version() == null ? "?" : reading.version());
            params.put("current", QuizFileFormat.CURRENT);
            params.put("oldest", QuizFileFormat.OLDEST);
            ctx.reject(new Violation(null, ContentCodes.QUIZ_FILE_UNSUPPORTED, reading.problem(), params));
            return null;
        }
        List<Violation> problems = QuizFileChecks.check(reading.file(), maxQuestions);
        problems.forEach(ctx::reject);
        return problems.isEmpty() ? reading.file() : null;
    }

    static void imported(ProcessContext ctx) {
        ImportInput input = ctx.get(INPUT, ImportInput.class);
        if (input.intoQuizId() != null && Boolean.TRUE.equals(input.aiGenerated())) {
            ctx.reject(new Violation("aiGenerated", ContentCodes.IMPORT_AI_INTO_QUIZ,
                "The AI mark goes on a new draft, not on a quiz whose content a file replaces", Map.of()));
            return;
        }
        QuizFile file = read(ctx, input.document());
        if (file == null) {
            return;
        }
        Map<String, UUID> ids = uploaded(ctx, file, input.files());
        if (ids == null) {
            return;
        }
        // Q73a: the base language the file names (else the caller's), and the hashes its translations were made from.
        Map<String, Map<String, String>> hashes = new LinkedHashMap<>();
        file.translations().forEach((language, t) -> hashes.put(language, t.hashes()));
        // QB0 rule 8: the AI's questions not confirmed in the file stay so in the draft.
        ctx.put(QuizProcesses.UNCONFIRMED, unconfirmed(file));
        Object quizId = input.intoQuizId() == null
            ? QuizProcesses.insertContent(ctx, snapshot(file, ids), file.title(), Boolean.TRUE.equals(input.aiGenerated()), null, file.language(), hashes)
            : QuizProcesses.replaceContent(ctx, snapshot(file, ids), file.title(), file.language(), hashes);
        if (quizId == null) {
            return;
        }
        links(ctx, file);
        QuizFileFormat.Reading reading = ctx.get(READING, QuizFileFormat.Reading.class);
        ctx.put(OUTPUT, new ImportOutput(QuizEditing.uuid(quizId), reading.version(), reading.readers()));
    }

    /**
     * The files the file uses, by their keys, as uploaded by the caller for it (loaded by
     * {@link QuizEditing#loadFiles}); null (with the problems rejected) when one is missing, another's or of the wrong
     * kind.
     */
    public static Map<String, UUID> uploaded(ProcessContext ctx, QuizFile file, Map<String, UUID> files) {
        String actor = ctx.request().actorId();
        Map<String, UUID> given = files == null ? Map.of() : files;
        Map<String, UUID> ids = new LinkedHashMap<>();
        for (QuizFileChecks.Use use : QuizFileChecks.uses(file)) {
            UUID fileId = given.get(use.key());
            EntityInstance uploaded = fileId == null ? null : find(QuizEditing.list(ctx, QuizEditing.FILES), fileId);
            if (uploaded == null) {
                ctx.reject(new Violation(use.at(), ContentCodes.QUIZ_FILE_NOT_UPLOADED, "File " + use.key()
                    + " was not uploaded for the import", Map.of("file", use.key())));
            } else if (!actor.equals(uploaded.<Object>get(FileEntities.UPLOADED_BY))) {
                ctx.reject(new Violation(use.at(), ContentCodes.FILE_NOT_OWN, "File " + fileId + " was not uploaded "
                    + "by the caller", Map.of("fileId", fileId.toString())));
            } else if (!use.field().policy().equals(uploaded.<Object>get(FileEntities.POLICY))) {
                ctx.reject(new Violation(use.at(), ContentCodes.QUIZ_FILE_TYPE, "File " + use.key()
                    + " was not uploaded as " + use.field().policy(), Map.of("file", use.key(), "type",
                    String.valueOf(uploaded.<Object>get(FileEntities.CONTENT_TYPE)))));
            } else {
                ids.put(use.key(), fileId);
            }
        }
        return ctx.hasViolations() ? null : ids;
    }

    /** The file as a draft's content, its files by their uploaded keys, numbered in their order. */
    public static QuizSnapshot snapshot(QuizFile file, Map<String, UUID> ids) {
        List<QuizSnapshot.Material> materials = new ArrayList<>();
        for (int m = 0; m < file.materials().size(); m++) {
            materials.add(material(file.materials().get(m), m + 1, ids));
        }
        boolean survey = "SURVEY".equals(file.kind());
        List<QuizSnapshot.Question> questions = new ArrayList<>();
        for (int q = 0; q < file.questions().size(); q++) {
            QuizFile.Question question = file.questions().get(q);
            List<QuizSnapshot.Option> options = new ArrayList<>();
            for (int o = 0; o < question.options().size(); o++) {
                QuizFile.Option option = question.options().get(o);
                options.add(new QuizSnapshot.Option(o + 1, option.text(), key(ids, option.image()), option.correct()));
            }
            // A survey's question is worth 1, as editing makes it.
            questions.add(new QuizSnapshot.Question(q + 1, question.stem(), key(ids, question.image()),
                survey ? 1 : question.points(), options, survey ? question.selection() : null, question.difficulty(),
                question.explanation(), question.group()));
        }
        Map<String, QuizSnapshot.Language> translations = new LinkedHashMap<>();
        file.translations().forEach((language, t) -> {
            Map<String, UUID> images = new LinkedHashMap<>();
            t.images().forEach((slot, image) -> images.put(slot, key(ids, image)));
            translations.put(language, new QuizSnapshot.Language(t.texts(), images, t.materials().stream()
                .map(own -> material(own.material(), own.no(), ids)).toList()));
        });
        // QB0 (version 5): and the groups of its questions.
        List<com.jabiz.quizbuks.content.QuestionGroups.Group> groups = file.groups().stream()
            .map(group -> new com.jabiz.quizbuks.content.QuestionGroups.Group(group.id(),
                com.jabiz.quizbuks.content.QuestionGroups.normalized(group.name())))
            .toList();
        return new QuizSnapshot(file.title(), file.intro(), key(ids, file.cover()), file.timeLimitSec(), false,
            materials, questions, survey, translations, Boolean.FALSE.equals(file.shuffleQuestions()))
            .withGroups(groups);
    }

    /** QB0 rule 8 (version 5): the numbers (from 1) of the file's questions the AI wrote and nobody confirmed yet. */
    public static java.util.Set<Integer> unconfirmed(QuizFile file) {
        java.util.Set<Integer> nos = new java.util.LinkedHashSet<>();
        for (int q = 0; q < file.questions().size(); q++) {
            if (file.questions().get(q).aiUnconfirmed()) {
                nos.add(q + 1);
            }
        }
        return nos;
    }

    private static QuizSnapshot.Material material(QuizFile.Material material, int no, Map<String, UUID> ids) {
        List<QuizSnapshot.Image> images = new ArrayList<>();
        for (int i = 0; i < material.images().size(); i++) {
            QuizFile.Image image = material.images().get(i);
            images.add(new QuizSnapshot.Image(i + 1, ids.get(image.image()), image.caption()));
        }
        return new QuizSnapshot.Material(no, material.kind(), material.title(), material.description(),
            material.body(), material.url(), key(ids, material.pdf()), key(ids, material.audio()), images,
            material.watchToAnswer()).withDuration(material.durationSec()).withVertical(material.vertical());
    }

    private static UUID key(Map<String, UUID> ids, String key) {
        return key == null ? null : ids.get(key);
    }

    private static EntityInstance find(List<EntityInstance> files, UUID fileId) {
        return files.stream()
            .filter(f -> fileId.toString().equals(String.valueOf(f.<Object>get(FileEntities.FILE_ID))))
            .findFirst().orElse(null);
    }
}
