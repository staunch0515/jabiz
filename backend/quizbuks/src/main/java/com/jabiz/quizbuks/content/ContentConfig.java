package com.jabiz.quizbuks.content;

import com.jabiz.context.RequestContext;
import com.jabiz.dataset.DatasetDefinition;
import com.jabiz.dictionary.StaticDictionary;
import com.jabiz.entity.EntityDefinition;
import com.jabiz.file.FilePolicy;
import com.jabiz.file.MediaTypes;
import com.jabiz.job.JobDefinition;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.content.transfer.QuizTransferProcesses;
import com.jabiz.quizbuks.operator.OperatorScopes;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.time.ZoneOffset;

/**
 * Registers quiz content (docs/quizbuks/plans/Q3-content.md): the seven entities, two datasets each, the two
 * dictionaries, the three file policies and the ten processes.
 *
 * <p>Each entity has a default dataset, read only by content administrators ({@code qb.admin.quiz.read}) and written
 * by the processes only ({@code processOnlyWrites}): the platform's reference checks and the processes' writes go
 * through it. A sponsor reads their own rows through the sponsor dataset ({@code ownerId} = the caller; of quizzes,
 * not removed ones), read only and without history. Nobody writes through a dataset: only the processes do.
 *
 * <p>Versions and version files have no sponsor dataset: a version outlives its quiz (publications refer to it) and
 * its content holds the correct answers, but a dataset's scope cannot say "of a quiz that is not removed". A sponsor
 * reads versions through the templates {@code qb.sponsor.quiz-versions} and {@code qb.sponsor.quiz-version}, which
 * join the sponsor's quizzes; the parts of a removed quiz are tombstoned, so its other datasets show nothing either.
 */
@Configuration
public class ContentConfig {

    private final String poolRef;

    ContentConfig(@Value("${jabiz.storage.default-pool-ref:default}") String poolRef) {
        this.poolRef = poolRef;
    }

    private DatasetDefinition defaultDataset(String entity, int maxWriteBatch) {
        return DatasetDefinition.define(QbContent.defaultDataset(entity), d -> d
            .targetEntityType(entity)
            .asDefault()
            // Q59c-2: an operator's session sees its sponsors' rows only (platform decision D64).
            .scope(OperatorScopes.of(entity))
            .permissions(QbPermissions.ADMIN_QUIZ_READ, QbPermissions.SPONSOR_VIEW_WRITE)
            // Cloning and removing a quiz write all its parts at once.
            .policy(p -> p.processOnlyWrites().maxWriteBatchSize(maxWriteBatch))
            .storage(s -> s.driver("r2dbc-postgresql").connectionPoolRef(poolRef)));
    }

    private DatasetDefinition sponsorDataset(String entity) {
        return DatasetDefinition.define(QbContent.sponsorDataset(entity), d -> {
            // Read only: the write permission is one no role holds, so making it writable later grants nothing.
            d.targetEntityType(entity)
                .permissions(QbPermissions.CONTENT_WRITE, QbPermissions.SPONSOR_VIEW_WRITE)
                .policy(p -> p.readOnly(true).allowTimeTravel(false))
                .storage(s -> s.driver("r2dbc-postgresql").connectionPoolRef(poolRef));
            d.scope(s -> {
                s.fromContext("ownerId", "actorId", RequestContext::actorId);
                if (QbContent.QUIZ.equals(entity)) {
                    s.fixed("removed", false);
                }
            });
        });
    }

    @Bean
    EntityDefinition qbQuestionImportEntity() {
        return QbContent.QUESTION_IMPORT_ENTITY;
    }

    @Bean
    DatasetDefinition qbQuestionImportDataset() {
        return defaultDataset(QbContent.QUESTION_IMPORT, 1);
    }

    @Bean
    DatasetDefinition qbQuestionImportSponsorDataset() {
        return sponsorDataset(QbContent.QUESTION_IMPORT);
    }

    @Bean
    EntityDefinition qbQuizEntity() {
        return QbContent.QUIZ_ENTITY;
    }

    @Bean
    EntityDefinition qbMaterialEntity() {
        return QbContent.MATERIAL_ENTITY;
    }

    @Bean
    EntityDefinition qbMaterialImageEntity() {
        return QbContent.MATERIAL_IMAGE_ENTITY;
    }

    @Bean
    EntityDefinition qbQuestionEntity() {
        return QbContent.QUESTION_ENTITY;
    }

    @Bean
    EntityDefinition qbOptionEntity() {
        return QbContent.OPTION_ENTITY;
    }

    @Bean
    EntityDefinition qbQuizVersionEntity() {
        return QbContent.VERSION_ENTITY;
    }

    @Bean
    EntityDefinition qbVersionFileEntity() {
        return QbContent.VERSION_FILE_ENTITY;
    }

    @Bean
    EntityDefinition qbContentTranslationEntity() {
        return QbContent.TRANSLATION_ENTITY;
    }

    @Bean
    DatasetDefinition qbQuizDataset() {
        return defaultDataset(QbContent.QUIZ, 100);
    }

    @Bean
    DatasetDefinition qbMaterialDataset() {
        return defaultDataset(QbContent.MATERIAL, 100);  // ≥ MAX_LANGUAGES × MAX_MATERIALS (Q73a)
    }

    @Bean
    DatasetDefinition qbMaterialImageDataset() {
        // Q73a: a material may stand in each of the quiz's other languages too, with images of its own.
        return defaultDataset(QbContent.MATERIAL_IMAGE,
            ContentLanguages.MAX_LANGUAGES * ContentLimits.MAX_MATERIALS * ContentLimits.MAX_IMAGES);
    }

    @Bean
    DatasetDefinition qbQuestionDataset() {
        return defaultDataset(QbContent.QUESTION, ContentLimits.MAX_QUESTIONS_TECH);
    }

    @Bean
    DatasetDefinition qbOptionDataset() {
        return defaultDataset(QbContent.OPTION, ContentLimits.MAX_QUESTIONS_TECH * ContentLimits.MAX_OPTIONS);
    }

    @Bean
    DatasetDefinition qbQuizVersionDataset() {
        return defaultDataset(QbContent.VERSION, 100);
    }

    @Bean
    DatasetDefinition qbVersionFileDataset() {
        // A version registers every file it uses in its one commit (F-S6: a bank of up to MAX_QUESTIONS_TECH
        // questions); a removal releases them in chunks of RELEASE_CHUNK.
        return defaultDataset(QbContent.VERSION_FILE,
            Math.max(ContentLimits.MAX_FILES_PER_VERSION, ContentLimits.RELEASE_CHUNK));
    }

    @Bean
    DatasetDefinition qbContentTranslationDataset() {
        // A copy writes every translation of the quiz at once.
        return defaultDataset(QbContent.TRANSLATION, ContentLanguages.MAX_TRANSLATION_ROWS);
    }

    @Bean
    DatasetDefinition qbSponsorTranslationDataset() {
        return sponsorDataset(QbContent.TRANSLATION);
    }

    @Bean
    DatasetDefinition qbSponsorQuizDataset() {
        return sponsorDataset(QbContent.QUIZ);
    }

    @Bean
    DatasetDefinition qbSponsorMaterialDataset() {
        return sponsorDataset(QbContent.MATERIAL);
    }

    @Bean
    DatasetDefinition qbSponsorMaterialImageDataset() {
        return sponsorDataset(QbContent.MATERIAL_IMAGE);
    }

    @Bean
    DatasetDefinition qbSponsorQuestionDataset() {
        return sponsorDataset(QbContent.QUESTION);
    }

    @Bean
    DatasetDefinition qbSponsorOptionDataset() {
        return sponsorDataset(QbContent.OPTION);
    }

    @Bean
    StaticDictionary qbQuizStatusDictionary() {
        return StaticDictionary.define(QbContent.STATUS_DICTIONARY, d -> d
            .item(QbContent.DRAFT, "en", "Draft", "zh", "草稿", "ja", "下書き")
            .item(QbContent.VERSIONED, "en", "Versioned", "zh", "已保存版本", "ja", "バージョン保存済み"));
    }

    @Bean
    StaticDictionary qbQuizKindDictionary() {
        return StaticDictionary.define(QbContent.QUIZ_KIND_DICTIONARY, d -> d
            .item(QbContent.KIND_QUIZ, "en", "Quiz", "zh", "知识问答", "ja", "クイズ")
            .item(QbContent.KIND_SURVEY, "en", "Survey", "zh", "问卷", "ja", "アンケート"));
    }

    @Bean
    StaticDictionary qbContentLanguageDictionary() {
        return StaticDictionary.define(QbContent.LANGUAGE_DICTIONARY, d -> d
            .item("ja", "en", "Japanese", "zh", "日语", "ja", "日本語")
            .item("zh", "en", "Chinese", "zh", "中文", "ja", "中国語")
            .item("en", "en", "English", "zh", "英语", "ja", "英語"));
    }

    @Bean
    StaticDictionary qbQuestionSelectionDictionary() {
        return StaticDictionary.define(QbContent.SELECTION_DICTIONARY, d -> d
            .item(QbContent.SINGLE, "en", "Single choice", "zh", "单选", "ja", "単一選択")
            .item(QbContent.MULTIPLE, "en", "Multiple choice", "zh", "多选", "ja", "複数選択"));
    }

    /** F-S7: the names here are the dictionary's; the pages use the messages {@code qb.difficulty.<level>}. */
    @Bean
    StaticDictionary qbQuestionDifficultyDictionary() {
        return StaticDictionary.define(QbContent.DIFFICULTY_DICTIONARY, d -> d
            .item(QuestionDifficulty.EASY.name(), "en", "Easy", "zh", "易", "ja", "やさしい")
            .item(QuestionDifficulty.MEDIUM.name(), "en", "Medium", "zh", "中", "ja", "ふつう")
            .item(QuestionDifficulty.HARD.name(), "en", "Hard", "zh", "难", "ja", "むずかしい"));
    }

    @Bean
    StaticDictionary qbMaterialKindDictionary() {
        return StaticDictionary.define(QbContent.KIND_DICTIONARY, d -> d
            .item(MaterialKind.ARTICLE.name(), "en", "Article", "zh", "文章", "ja", "記事")
            .item(MaterialKind.LINK.name(), "en", "Link", "zh", "链接", "ja", "リンク")
            .item(MaterialKind.VIDEO_LINK.name(), "en", "Video link", "zh", "视频链接", "ja", "動画リンク")
            .item(MaterialKind.PDF.name(), "en", "PDF", "zh", "PDF", "ja", "PDF")
            .item(MaterialKind.IMAGES.name(), "en", "Images", "zh", "图片组", "ja", "画像セット")
            .item(MaterialKind.AUDIO.name(), "en", "Audio", "zh", "音频", "ja", "音声"));
    }

    /** Covers, question and option images, material images: re-encoded without metadata, in three widths. */
    @Bean
    FilePolicy qbContentImagePolicy() {
        return FilePolicy.define(QbContent.IMAGE_POLICY)
            .allow(ContentLimits.IMAGE_TYPES.toArray(MediaTypes[]::new))
            .maxBytes(ContentLimits.IMAGE_MAX_BYTES)
            .image(i -> i.maxPixels(40_000_000).variants(320, 640, 1280))
            .permissions(QbPermissions.CONTENT_WRITE, QbPermissions.CONTENT_FILE_READ)
            // Takers read content files: the sponsor's file name, their id and the upload time stay theirs
            // (Q10b item 12, platform decision D47).
            .privateMetadata()
            .build();
    }

    @Bean
    FilePolicy qbContentPdfPolicy() {
        return FilePolicy.define(QbContent.PDF_POLICY)
            .allow(ContentLimits.PDF_TYPES.toArray(MediaTypes[]::new))
            .maxBytes(ContentLimits.PDF_MAX_BYTES)
            .permissions(QbPermissions.CONTENT_WRITE, QbPermissions.CONTENT_FILE_READ)
            // Takers read content files: the sponsor's file name, their id and the upload time stay theirs
            // (Q10b item 12, platform decision D47).
            .privateMetadata()
            .build();
    }

    @Bean
    FilePolicy qbContentAudioPolicy() {
        return FilePolicy.define(QbContent.AUDIO_POLICY)
            .allow(ContentLimits.AUDIO_TYPES.toArray(MediaTypes[]::new))
            .maxBytes(ContentLimits.AUDIO_MAX_BYTES)
            .permissions(QbPermissions.CONTENT_WRITE, QbPermissions.CONTENT_FILE_READ)
            // Takers read content files: the sponsor's file name, their id and the upload time stay theirs
            // (Q10b item 12, platform decision D47).
            .privateMetadata()
            .build();
    }

    @Bean
    ProcessDefinition<QuizProcesses.QuizInput, EditOutput, ProcessContext> qbQuizSave() {
        return QuizProcesses.save();
    }

    @Bean
    ProcessDefinition<QuizProcesses.QuizRef, EditOutput, ProcessContext> qbQuizDelete() {
        return QuizProcesses.delete();
    }

    @Bean
    ProcessDefinition<QuizProcesses.CloneInput, QuizProcesses.CloneOutput, ProcessContext> qbQuizClone() {
        return QuizProcesses.cloneQuiz();
    }

    @Bean
    ProcessDefinition<QuizProcesses.ReleaseInput, QuizProcesses.ReleaseOutput, ProcessContext> qbQuizReleaseFiles() {
        return QuizProcesses.releaseFiles();
    }

    @Bean
    ProcessDefinition<QuizProcesses.ClearInput, QuizProcesses.ClearOutput, ProcessContext> qbQuizClearContent() {
        return QuizProcesses.clearContentProcess();
    }

    @Bean
    ProcessDefinition<QuizProcesses.QuizRef, QuizProcesses.VersionOutput, ProcessContext> qbQuizPublishVersion() {
        return QuizProcesses.publishVersion();
    }

    @Bean
    ProcessDefinition<QuizTransferProcesses.CheckInput, QuizTransferProcesses.CheckOutput, ProcessContext>
        qbQuizImportCheck() {
        return QuizTransferProcesses.check();
    }

    @Bean
    ProcessDefinition<QuizTransferProcesses.ImportInput, QuizTransferProcesses.ImportOutput, ProcessContext>
        qbQuizImport() {
        return QuizTransferProcesses.importQuiz();
    }

    /** Q99b: b23.tv, asked where a short link to a Bilibili video leads. */
    @Bean
    com.jabiz.external.ExternalService videoShortLinksService() {
        return com.jabiz.quizbuks.content.video.ShortVideoLinks.DEFINITION;
    }

    @Bean
    ProcessDefinition<com.jabiz.quizbuks.content.video.VideoLinkProcesses.ResolveInput,
        com.jabiz.quizbuks.content.video.VideoLinkProcesses.ResolveOutput, ProcessContext> qbVideoLinkResolve() {
        return com.jabiz.quizbuks.content.video.VideoLinkProcesses.resolve();
    }

    @Bean
    ProcessDefinition<QuestionProcesses.QuestionInput, EditOutput, ProcessContext> qbQuestionSave() {
        return QuestionProcesses.save();
    }

    @Bean
    ProcessDefinition<QuestionProcesses.QuestionRef, EditOutput, ProcessContext> qbQuestionDelete() {
        return QuestionProcesses.delete();
    }

    @Bean
    ProcessDefinition<QuestionProcesses.ReorderInput, EditOutput, ProcessContext> qbQuestionReorder() {
        return QuestionProcesses.reorder();
    }

    @Bean
    ProcessDefinition<QuestionBatchProcesses.MoveInput, EditOutput, ProcessContext> qbQuestionMove() {
        return QuestionBatchProcesses.move();
    }

    @Bean
    ProcessDefinition<QuestionBatchProcesses.ManyInput, EditOutput, ProcessContext> qbQuestionDeleteMany() {
        return QuestionBatchProcesses.deleteMany();
    }

    @Bean
    ProcessDefinition<QuestionBatchProcesses.PointsInput, EditOutput, ProcessContext> qbQuestionPointsSet() {
        return QuestionBatchProcesses.pointsSet();
    }

    /** F-S7. */
    @Bean
    ProcessDefinition<QuestionBatchProcesses.DifficultyInput, EditOutput, ProcessContext> qbQuestionDifficultySet() {
        return QuestionBatchProcesses.difficultySet();
    }

    /** QB0-QB4: the groups of a quiz's questions. */
    @Bean
    ProcessDefinition<QuestionGroupProcesses.CreateInput, EditOutput, ProcessContext> qbQuestionGroupCreate() {
        return QuestionGroupProcesses.create();
    }

    @Bean
    ProcessDefinition<QuestionGroupProcesses.RenameInput, EditOutput, ProcessContext> qbQuestionGroupRename() {
        return QuestionGroupProcesses.rename();
    }

    @Bean
    ProcessDefinition<QuestionGroupProcesses.ReorderInput, EditOutput, ProcessContext> qbQuestionGroupReorder() {
        return QuestionGroupProcesses.reorder();
    }

    @Bean
    ProcessDefinition<QuestionGroupProcesses.GroupRef, EditOutput, ProcessContext> qbQuestionGroupDelete() {
        return QuestionGroupProcesses.delete();
    }

    @Bean
    ProcessDefinition<QuestionGroupProcesses.SetInput, EditOutput, ProcessContext> qbQuestionGroupSet() {
        return QuestionGroupProcesses.set();
    }

    @Bean
    ProcessDefinition<QuestionGroupProcesses.ConfirmInput, EditOutput, ProcessContext> qbQuestionConfirm() {
        return QuestionGroupProcesses.confirm();
    }

    @Bean
    ProcessDefinition<QuestionImportProcesses.ImportInput, QuestionImportProcesses.ImportOutput, ProcessContext>
        qbQuizImportQuestions() {
        return QuestionImportProcesses.importQuestions();
    }

    @Bean
    ProcessDefinition<QuestionImportProcesses.UndoInput, QuestionImportProcesses.UndoOutput, ProcessContext>
        qbQuestionImportUndo() {
        return QuestionImportProcesses.undo();
    }

    @Bean
    ProcessDefinition<MaterialProcesses.MaterialInput, EditOutput, ProcessContext> qbMaterialSave() {
        return MaterialProcesses.save();
    }

    @Bean
    ProcessDefinition<MaterialProcesses.MaterialRef, EditOutput, ProcessContext> qbMaterialDelete() {
        return MaterialProcesses.delete();
    }

    @Bean
    ProcessDefinition<MaterialProcesses.ReorderInput, EditOutput, ProcessContext> qbMaterialReorder() {
        return MaterialProcesses.reorder();
    }

    @Bean
    ProcessDefinition<TranslationProcesses.LanguagesInput, EditOutput, ProcessContext> qbQuizLanguagesSet() {
        return TranslationProcesses.setLanguages();
    }

    /** F-S9: a quiz's topics. */
    @Bean
    ProcessDefinition<QuizTopics.TopicsInput, EditOutput, ProcessContext> qbQuizTopicsSet() {
        return QuizTopics.set();
    }


    @Bean
    ProcessDefinition<TranslationProcesses.SaveInput, EditOutput, ProcessContext> qbTranslationSave() {
        return TranslationProcesses.save();
    }

    // ---- F-S6: the content's daily check -----------------------------------------------------------------------------

    @Bean
    ProcessDefinition<ContentHealth.CheckInput, ContentHealth.CheckOutput, ProcessContext> qbContentCheckRun() {
        return ContentHealth.check();
    }

    @Bean
    JobDefinition<ContentHealth.CheckInput> qbContentCheckJob(
        ProcessDefinition<ContentHealth.CheckInput, ContentHealth.CheckOutput, ProcessContext> qbContentCheckRun) {
        return JobDefinition.cron(ContentHealth.CHECK_JOB, ContentHealth.CHECK_CRON, ZoneOffset.UTC,
            qbContentCheckRun, ContentHealth.CheckInput::new);
    }
}
