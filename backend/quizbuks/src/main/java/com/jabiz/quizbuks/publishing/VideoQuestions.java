package com.jabiz.quizbuks.publishing;

import com.jabiz.entity.Violation;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.asset.QbAssets;
import com.jabiz.quizbuks.content.ContentLanguages;
import com.jabiz.quizbuks.content.EditOutput;
import com.jabiz.quizbuks.content.MaterialKind;
import com.jabiz.quizbuks.content.MaterialProcesses;
import com.jabiz.quizbuks.content.QbContent;
import com.jabiz.quizbuks.content.QuizProcesses;
import com.jabiz.quizbuks.content.TranslationProcesses;
import com.jabiz.quizbuks.identity.CallerChecks;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.process.steps.CallProcess;
import com.jabiz.runtime.process.steps.QueryEntities;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static com.jabiz.quizbuks.publishing.PublicationEditing.INPUT;
import static com.jabiz.quizbuks.publishing.PublicationEditing.PUB_ID;
import static com.jabiz.quizbuks.publishing.PublicationEditing.first;
import static com.jabiz.quizbuks.publishing.PublicationEditing.uuid;

/**
 * 「给这条视频加上题目」 (Q127 G, docs/quizbuks/plans/impl/Q127.md §4, board V4q): from a video publication the sponsor
 * submitted, a quiz (or survey) draft of theirs with that video as its material, the video's title and lead as the
 * quiz's title and introduction, in every language the video has them.
 *
 * <p>The draft is made by the content's own processes, called as sub-processes in this one transaction
 * ({@code QB_QUIZ_SAVE}, {@code QB_MATERIAL_SAVE}, {@code QB_QUIZ_LANGUAGES_SET}, {@code QB_TRANSLATION_SAVE}): their
 * rules are the rules, and nothing of a quiz is written here. The publication then keeps the draft
 * ({@code questionsQuizId}); asked again while that draft is still the caller's and not removed, the same draft is
 * answered and nothing is made ({@code created} false: the title and kind asked then have no effect).
 *
 * <p>The publication is not changed otherwise: its state, schedule, card and what was set aside stay, and what a
 * review approved (its hash does not read the field) stands. A draft has no such button: it is refused.
 */
public final class VideoQuestions {

    public static final String ADD = "QB_VIDEO_PUBLICATION_ADD_QUESTIONS";

    static final String RESULT = "videoQuestions";
    static final String EXISTING = "videoQuestionsQuiz";
    static final String ASSET = "videoQuestionsAsset";
    static final String PLAN = "videoQuestionsPlan";
    static final String QUIZ = "videoQuestionsMade";

    /**
     * @param title the new quiz's title; none: the video's title in its base language
     * @param kind  {@code QUIZ} (also when not given) or {@code SURVEY}
     */
    public record Input(@NotNull UUID publicationId, @Size(max = PublishingLimits.NAME_LENGTH) String title,
        @Pattern(regexp = "QUIZ|SURVEY") String kind) {}

    /**
     * @param created whether the draft was made by this call (false: the one made before, as it is now)
     */
    public record Output(UUID quizId, boolean created) {}

    /** What the sub-processes are given: worked out once from the publication as it is under its lock. */
    record Plan(String title, String intro, String kind, String language, String url, Integer durationSec,
        boolean vertical, UUID assetId, Map<String, List<TranslationProcesses.Entry>> translations) {}

    private VideoQuestions() {}

    public static ProcessDefinition<Input, Output, ProcessContext> add() {
        return ProcessDefinition.define(ADD, 1, Input.class, Output.class, ProcessContext.class,
            pb -> pb
                .description("Makes a quiz draft from the caller's video publication: its video as the material, its "
                    + "titles and leads as the quiz's title and introduction.")
                .permissions(QbPermissions.PUBLICATION_WRITE, QbPermissions.CONTENT_WRITE)
                .requiresVerifiedEmail()
                .steps(CallerChecks::refuseBanned)
                .contextFactory((start, input) -> PublicationEditing.start(start, input, input.publicationId()))
                .outputMapper(ctx -> ctx.get(RESULT, Output.class))
                // The publication's lock: two calls at once make one draft. Its own dataset: another's is 404.
                .steps(PublicationEditing::lockAndLoad)
                // The draft made before, if it is still the caller's and not removed (the sponsor's dataset of
                // quizzes), and the asset the video came from, if it is still in the caller's library.
                .step("Load the draft made before and the video's asset", QueryEntities.<ProcessContext>all(
                    QueryEntities.query(QbContent.sponsorDataset(QbContent.QUIZ), ctx -> EntityQuery.builder()
                        .where(new QueryPredicate.In("quizId", uuids(PublicationEditing.publication(ctx)
                            .get("questionsQuizId")))).limit(1).build(), EXISTING),
                    QueryEntities.query(QbAssets.MY_DATASET, ctx -> EntityQuery.builder()
                        .where(new QueryPredicate.In("assetId", uuids(PublicationEditing.publication(ctx)
                            .get("videoAssetId")))).limit(1).build(), ASSET)))
                .compute("Plan the draft", (metadata, ctx) -> plan(ctx))
                .step("Make the quiz", CallProcess.<ProcessContext>when(VideoQuestions::makes, QuizProcesses.SAVE, 1,
                    ctx -> {
                        Plan plan = ctx.get(PLAN, Plan.class);
                        return new QuizProcesses.QuizInput(null, plan.title(), plan.intro(), null, null, null,
                            plan.kind(), plan.language());
                    }, QUIZ))
                .step("Add the video as its material", CallProcess.<ProcessContext>when(VideoQuestions::makes,
                    MaterialProcesses.SAVE, 1, ctx -> {
                        Plan plan = ctx.get(PLAN, Plan.class);
                        return new MaterialProcesses.MaterialInput(made(ctx), null, MaterialKind.VIDEO_LINK.name(),
                            null, null, null, plan.url(), null, null, null, null, null, null, null,
                            plan.durationSec(), plan.assetId(), plan.vertical() ? Boolean.TRUE : null);
                    }, null))
                .step("Set its other languages", CallProcess.<ProcessContext>when(
                    ctx -> makes(ctx) && !ctx.get(PLAN, Plan.class).translations().isEmpty(),
                    TranslationProcesses.LANGUAGES_SET, 1, ctx -> new TranslationProcesses.LanguagesInput(made(ctx),
                        List.copyOf(ctx.get(PLAN, Plan.class).translations().keySet()), null), null))
                .step("Write the titles and introductions of its other languages",
                    CallProcess.<ProcessContext>forEach(TranslationProcesses.SAVE, 1, ctx -> {
                        List<Object> inputs = new ArrayList<>();
                        if (makes(ctx)) {
                            ctx.get(PLAN, Plan.class).translations().forEach((language, entries) -> inputs.add(
                                new TranslationProcesses.SaveInput(made(ctx), language, entries, null)));
                        }
                        return inputs;
                    }, null))
                .compute("Keep the draft with the publication", (metadata, ctx) -> {
                    if (!makes(ctx)) {
                        return;
                    }
                    UUID quizId = made(ctx);
                    Map<String, Object> values = new LinkedHashMap<>();
                    values.put("questionsQuizId", quizId.toString());
                    PublicationEditing.write(ctx, PublicationEditing.publication(ctx), values);
                    ctx.put(RESULT, new Output(quizId, true));
                }));
    }

    /** Refuses what has no such button, answers the draft made before, or plans the new one. */
    static void plan(ProcessContext ctx) {
        Input input = ctx.get(INPUT, Input.class);
        EntityInstance publication = PublicationEditing.publication(ctx);
        if (PublicationForm.refuseQuiz(ctx, publication)) {
            return;
        }
        if (PublicationStatus.DRAFT.equals(publication.get("status"))) {
            ctx.reject(new Violation("publicationId", PublishingCodes.VIDEO_NOT_SUBMITTED, "Questions are added to a "
                + "video publication once it is submitted", Map.of()));
            return;
        }
        EntityInstance existing = first(ctx, EXISTING);
        if (existing != null) {
            ctx.put(RESULT, new Output(uuid(existing.id()), false));
            return;
        }
        List<String> languages = ContentLanguages.parseList((String) publication.get("languages"));
        String video = text(publication.get("video"));
        if (languages.isEmpty() || video == null) {
            // Nothing submitted lacks them (VideoReadiness); refused all the same rather than made without.
            ctx.reject(new Violation("publicationId", PublishingCodes.VIDEO_REQUIRED, "The publication has no video "
                + "or no title", Map.of()));
            return;
        }
        String base = languages.getFirst();
        // One more use of the asset only while the library still has it with this very video: an asset changed since
        // is another video, and the draft carries the publication's.
        EntityInstance asset = first(ctx, ASSET);
        UUID assetId = asset != null && video.equals(text(asset.get("url"))) ? uuid(asset.id()) : null;
        Map<String, Map<String, PublicationLanguages.Text>> stored =
            PublicationLanguages.parse(publication.get("translations"));
        String lead = text(publication.get("lead"));
        Map<String, List<TranslationProcesses.Entry>> translations = new LinkedHashMap<>();
        for (String language : languages.subList(1, languages.size())) {
            Map<String, PublicationLanguages.Text> fields = stored.getOrDefault(language, Map.of());
            List<TranslationProcesses.Entry> entries = new ArrayList<>();
            String title = fields.get("name") == null ? null : text(fields.get("name").text());
            String intro = fields.get(VideoPublications.LEAD) == null ? null
                : text(fields.get(VideoPublications.LEAD).text());
            if (title != null) {
                entries.add(new TranslationProcesses.Entry(ContentLanguages.TITLE, title, null));
            }
            // An introduction is translated only where the quiz has one in its base language.
            if (intro != null && lead != null) {
                entries.add(new TranslationProcesses.Entry(ContentLanguages.INTRO, intro, null));
            }
            if (!entries.isEmpty()) {
                translations.put(language, entries);
            }
        }
        String asked = text(input.title());
        ctx.put(PLAN, new Plan(asked != null ? asked : (String) publication.get("name"), lead,
            input.kind() == null ? QbContent.KIND_QUIZ : input.kind(), base, video,
            PublicationEditing.integer(publication.get("videoDurationSec")),
            Boolean.TRUE.equals(publication.get("videoVertical")),
            assetId, translations));
    }

    /** Whether this call makes the draft (nothing was refused and none was made before). */
    static boolean makes(ProcessContext ctx) {
        return ctx.contains(PLAN);
    }

    private static UUID made(ProcessContext ctx) {
        return ctx.get(QUIZ, EditOutput.class).quizId();
    }

    private static List<Object> uuids(Object id) {
        List<Object> ids = new ArrayList<>();
        if (id != null && !id.toString().isBlank()) {
            // Identities are stored as text.
            ids.add(id.toString());
        }
        return ids;
    }

    private static String text(Object value) {
        return value == null || value.toString().isBlank() ? null : value.toString().strip();
    }
}
