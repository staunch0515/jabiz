package com.jabiz.quizbuks.content.transfer;

import com.jabiz.entity.Violation;
import com.jabiz.quizbuks.content.ContentCodes;
import com.jabiz.quizbuks.content.ContentLimits;
import com.jabiz.quizbuks.content.QuizSnapshot;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.UnaryOperator;

import static org.assertj.core.api.Assertions.assertThat;

/** Reading, checking and converting quiz files (docs/quizbuks/plans/Q16-quiz-transfer.md). */
class QuizFileTest {

    /** A current file: a quiz with a cover, an article, an image material and two questions, one with an image. */
    static Map<String, Object> document() {
        Map<String, Object> document = new LinkedHashMap<>();
        document.put("format", "quizbuks.quiz");
        document.put("formatVersion", 5);
        document.put("quiz", map("kind", "QUIZ", "title", "Capitals", "intro", "Two **easy** ones.",
            "timeLimitSec", 300, "cover", "f1"));
        document.put("materials", List.of(
            map("kind", "ARTICLE", "title", "Read first", "body", "Paris is the capital.", "images", List.of()),
            map("kind", "IMAGES", "title", "Maps", "images", List.of(map("image", "f2", "caption", "France")))));
        document.put("questions", List.of(
            map("stem", "Capital of France?", "image", "f2", "points", 2, "options", List.of(
                map("text", "Paris", "correct", true), map("text", "Lyon", "correct", false))),
            map("stem", "Capital of Japan?", "points", 3, "options", List.of(
                map("text", "Tokyo", "correct", true), map("text", "Osaka", "image", "f3")))));
        document.put("files", map(
            "f1", map("name", "cover.jpg", "type", "image/jpeg", "size", 1000, "data", "AAAA"),
            "f2", map("name", "image.png", "type", "image/png", "size", 2000),
            "f3", map("name", "image.png", "type", "image/png", "size", 3000)));
        return document;
    }

    static Map<String, Object> map(Object... pairs) {
        Map<String, Object> map = new LinkedHashMap<>();
        for (int i = 0; i < pairs.length; i += 2) {
            map.put((String) pairs[i], pairs[i + 1]);
        }
        return map;
    }

    @Test
    void aCurrentFileIsReadByItsOwnVersion() {
        QuizFileFormat.Reading reading = QuizFileFormat.read(document());
        assertThat(reading.status()).isEqualTo(QuizFileFormat.Status.SUPPORTED);
        assertThat(reading.version()).isEqualTo(5);
        assertThat(reading.readers()).containsExactly(5);
        QuizFile file = reading.file();
        assertThat(file.title()).isEqualTo("Capitals");
        assertThat(file.cover()).isEqualTo("f1");
        assertThat(file.questions()).hasSize(2);
        assertThat(file.questions().get(1).options().get(1).image()).isEqualTo("f3");
        assertThat(file.files().get("f1")).isEqualTo(new QuizFile.FileEntry("cover.jpg", "image/jpeg", 1000));
        assertThat(QuizFileChecks.check(file)).isEmpty();
        // Each file once, with its field's policy; f2 is used twice.
        assertThat(QuizFileChecks.needed(file)).containsOnlyKeys("f1", "f2", "f3");
        assertThat(QuizFileChecks.uses(file)).extracting(QuizFileChecks.Use::at).containsExactly("quiz.cover",
            "materials[1].images[0].image", "questions[0].image", "questions[1].options[1].image");
    }

    @Test
    void aFileOfAnotherVersionOrFormatIsRefusedWithItsReason() {
        Map<String, Object> newer = document();
        newer.put("formatVersion", 6);
        assertThat(QuizFileFormat.read(newer).status()).isEqualTo(QuizFileFormat.Status.TOO_NEW);
        Map<String, Object> older = document();
        older.put("formatVersion", 0);
        assertThat(QuizFileFormat.read(older).status()).isEqualTo(QuizFileFormat.Status.TOO_OLD);
        Map<String, Object> other = document();
        other.put("format", "something.else");
        assertThat(QuizFileFormat.read(other).status()).isEqualTo(QuizFileFormat.Status.NOT_A_QUIZ_FILE);
        assertThat(QuizFileFormat.read(null).status()).isEqualTo(QuizFileFormat.Status.NOT_A_QUIZ_FILE);
        Map<String, Object> half = document();
        half.put("formatVersion", 1.5);
        assertThat(QuizFileFormat.read(half).status()).isEqualTo(QuizFileFormat.Status.INVALID);
        Map<String, Object> broken = document();
        broken.put("questions", "not a list");
        QuizFileFormat.Reading reading = QuizFileFormat.read(broken);
        assertThat(reading.status()).isEqualTo(QuizFileFormat.Status.INVALID);
        assertThat(reading.problem()).contains("questions");
    }

    @Test
    void aVersionOneFileIsReadAsAQuizOfItsBaseLanguageOnly() {
        Map<String, Object> v1 = document();
        v1.put("formatVersion", 1);
        QuizFileFormat.Reading reading = QuizFileFormat.read(v1);
        assertThat(reading.status()).isEqualTo(QuizFileFormat.Status.SUPPORTED);
        assertThat(reading.readers()).containsExactly(1, 2, 3, 4, 5);
        assertThat(reading.file().language()).isNull();
        assertThat(reading.file().translations()).isEmpty();
    }

    /** The current file in Japanese with a Chinese translation: texts, an image, a material and a hash (Q73a). */
    @SuppressWarnings("unchecked")
    static Map<String, Object> translated() {
        Map<String, Object> document = document();
        ((Map<String, Object>) document.get("quiz")).put("language", "en");
        document.put("translations", map("zh", map(
            "texts", map("title", "首都", "q1.stem", "法国的首都？", "q1.o1.text", "巴黎"),
            "images", map("q1.image", "f4"),
            "materials", List.of(map("no", 1, "kind", "ARTICLE", "title", "先读", "body", "巴黎是首都。",
                "images", List.of()), map("no", 2, "kind", "IMAGES", "title", "地图", "images",
                List.of(map("image", "f4", "caption", "法国")))),
            "hashes", map("q1.stem", "0123456789abcdef"))));
        ((Map<String, Object>) document.get("files")).put("f4", map("name", "image.png", "type", "image/png",
            "size", 4000));
        return document;
    }

    @Test
    void readsChecksAndConvertsTheOtherLanguages() {
        QuizFile file = QuizFileFormat.read(translated()).file();
        assertThat(file.language()).isEqualTo("en");
        assertThat(file.translations()).containsOnlyKeys("zh");
        assertThat(QuizFileChecks.check(file)).isEmpty();
        assertThat(QuizFileChecks.needed(file)).containsKey("f4");
        assertThat(QuizFileChecks.uses(file)).extracting(QuizFileChecks.Use::at).contains("translations.zh.images.q1.image",
            "translations.zh.materials[1].images[0].image");

        UUID f4 = UUID.randomUUID();
        QuizSnapshot snapshot = QuizTransferProcesses.snapshot(file, Map.of("f4", f4));
        QuizSnapshot.Language zh = snapshot.translations().get("zh");
        assertThat(zh.texts()).containsEntry("q1.stem", "法国的首都？");
        assertThat(zh.images()).containsEntry("q1.image", f4);
        assertThat(zh.materials()).extracting(QuizSnapshot.Material::no).containsExactly(1, 2);
        assertThat(zh.materials().get(1).images().getFirst().image()).isEqualTo(f4);
    }

    @Test
    @SuppressWarnings("unchecked")
    void refusesTranslationsTheQuizCannotTake() {
        Map<String, Object> document = translated();
        ((Map<String, Object>) document.get("quiz")).remove("language");
        Map<String, Object> zh = (Map<String, Object>) ((Map<String, Object>) document.get("translations")).get("zh");
        zh.put("texts", map("q9.stem", "x", "q2.o3.text", "x", "intro", "x".repeat(ContentLimits.INTRO_LENGTH + 1),
            "q1.o1.image", "x"));
        zh.put("images", map("q1.o5.image", "f4", "title", "f4"));
        zh.put("materials", List.of(map("no", 1, "kind", "PDF", "title", "x", "images", List.of()),
            map("no", 3, "kind", "ARTICLE", "title", "x", "body", "x", "images", List.of())));
        zh.put("hashes", map("q1.stem", "nothex"));
        ((Map<String, Object>) document.get("translations")).put("fr", map());
        List<String> at = QuizFileChecks.check(QuizFileFormat.read(document).file()).stream().map(Violation::field)
            .toList();
        assertThat(at).contains("quiz.language", "translations.zh.texts.q9.stem", "translations.zh.texts.q2.o3.text",
            "translations.zh.texts.intro", "translations.zh.texts.q1.o1.image", "translations.zh.images.q1.o5.image",
            "translations.zh.images.title", "translations.zh.materials[0].kind", "translations.zh.materials[1].no",
            "translations.zh.hashes.q1.stem", "translations.fr");
    }

    @Test
    @SuppressWarnings("unchecked")
    void aLanguagesOwnCoverIsTakenAsItsImages() {
        // Q98b: "cover" among a language's images, a file of the quiz file like the others.
        Map<String, Object> document = translated();
        Map<String, Object> zh = (Map<String, Object>) ((Map<String, Object>) document.get("translations")).get("zh");
        Map<String, Object> images = new LinkedHashMap<>((Map<String, Object>) zh.getOrDefault("images", Map.of()));
        images.put("cover", "f4");
        zh.put("images", images);
        QuizFile file = QuizFileFormat.read(document).file();
        assertThat(QuizFileChecks.check(file)).isEmpty();
        assertThat(QuizFileChecks.uses(file)).extracting(QuizFileChecks.Use::at).contains("translations.zh.images.cover");
        UUID f4 = UUID.randomUUID();
        assertThat(QuizTransferProcesses.snapshot(file, Map.of("f4", f4)).translations().get("zh").images())
            .containsEntry("cover", f4);
    }

    @Test
    void anOlderVersionGoesThroughEachLaterUpgrade() {
        // As if version 3 were current: a version 1 file whose title was "name" in version 1 and the article
        // "text" until version 2.
        Map<String, Object> v1 = document();
        v1.put("formatVersion", 1);
        @SuppressWarnings("unchecked")
        Map<String, Object> quiz = new LinkedHashMap<>((Map<String, Object>) v1.get("quiz"));
        quiz.put("name", quiz.remove("title"));
        v1.put("quiz", quiz);
        List<Integer> applied = new ArrayList<>();
        UnaryOperator<Map<String, Object>> oneToTwo = doc -> {
            applied.add(1);
            @SuppressWarnings("unchecked")
            Map<String, Object> q = new LinkedHashMap<>((Map<String, Object>) doc.get("quiz"));
            q.put("title", q.remove("name"));
            Map<String, Object> next = new LinkedHashMap<>(doc);
            next.put("quiz", q);
            return next;
        };
        UnaryOperator<Map<String, Object>> twoToThree = doc -> {
            applied.add(2);
            return doc;
        };
        QuizFileFormat.Reading reading = QuizFileFormat.read(v1, 3, 1, Map.of(1, oneToTwo, 2, twoToThree));
        assertThat(reading.status()).isEqualTo(QuizFileFormat.Status.SUPPORTED);
        assertThat(reading.readers()).containsExactly(1, 2, 3);
        assertThat(applied).containsExactly(1, 2);
        assertThat(reading.file().title()).isEqualTo("Capitals");
        // A version 2 file starts at its own upgrade.
        applied.clear();
        Map<String, Object> v2 = document();
        v2.put("formatVersion", 2);
        assertThat(QuizFileFormat.read(v2, 3, 1, Map.of(1, oneToTwo, 2, twoToThree)).readers()).containsExactly(2, 3);
        assertThat(applied).containsExactly(2);
    }

    @Test
    void anExplanationIsReadFromVersionFourAndNoneFromOlderFiles() {
        // Q119b: version 4 carries each question's explanation and its translations; version 3 had none.
        Map<String, Object> current = document();
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> questions = (List<Map<String, Object>>) current.get("questions");
        Map<String, Object> first = new LinkedHashMap<>(questions.get(0));
        first.put("explanation", "Paris is the **capital**.");
        List<Map<String, Object>> changed = new java.util.ArrayList<>(questions);
        changed.set(0, first);
        current.put("questions", changed);
        QuizFileFormat.Reading reading = QuizFileFormat.read(current);
        assertThat(reading.supported()).isTrue();
        assertThat(reading.file().questions().get(0).explanation()).isEqualTo("Paris is the **capital**.");
        assertThat(reading.file().questions().get(1).explanation()).isNull();

        Map<String, Object> older = document();
        older.put("formatVersion", 3);
        QuizFileFormat.Reading three = QuizFileFormat.read(older);
        assertThat(three.readers()).containsExactly(3, 4, 5);
        assertThat(three.file().questions()).allSatisfy(question -> assertThat(question.explanation()).isNull());
    }

    /** QB0 (version 5): the groups, each question's, and the AI's questions not confirmed, all optional. */
    @Test
    @SuppressWarnings("unchecked")
    void aFileCarriesTheGroupsAndTheAisUnconfirmedQuestions() {
        String teas = "0b4a6c1e-3f2d-4a5b-8c7d-9e0f1a2b3c4d";
        Map<String, Object> current = document();
        current.put("groups", List.of(map("id", teas, "name", "Teas")));
        List<Map<String, Object>> questions = (List<Map<String, Object>>) current.get("questions");
        questions.get(0).put("group", teas);
        questions.get(1).put("aiUnconfirmed", true);
        QuizFile file = QuizFileFormat.read(current).file();
        assertThat(file.groups()).containsExactly(new QuizFile.Group(teas, "Teas"));
        assertThat(file.questions()).extracting(QuizFile.Question::group).containsExactly(teas, null);
        assertThat(file.questions()).extracting(QuizFile.Question::aiUnconfirmed).containsExactly(false, true);
        assertThat(QuizFileChecks.check(file)).isEmpty();
        assertThat(QuizTransferProcesses.unconfirmed(file)).containsExactly(2);
        com.jabiz.quizbuks.content.QuizSnapshot snapshot = QuizTransferProcesses.snapshot(file,
            Map.of("f1", java.util.UUID.randomUUID(), "f2", java.util.UUID.randomUUID(),
                "f3", java.util.UUID.randomUUID()));
        assertThat(snapshot.groups()).extracting(com.jabiz.quizbuks.content.QuestionGroups.Group::name)
            .containsExactly("Teas");
        assertThat(snapshot.questions()).extracting(com.jabiz.quizbuks.content.QuizSnapshot.Question::group)
            .containsExactly(teas, null);

        // A file of version 4 has none.
        Map<String, Object> older = document();
        older.put("formatVersion", 4);
        QuizFile four = QuizFileFormat.read(older).file();
        assertThat(four.groups()).isEmpty();
        assertThat(four.questions()).allSatisfy(question -> assertThat(question.group()).isNull());

        // A group's id is a UUID used once, its name one the processes take; a question's group is the file's.
        Map<String, Object> broken = document();
        broken.put("groups", List.of(map("id", teas, "name", "Teas"), map("id", teas, "name", "Again"),
            map("id", "not-a-uuid", "name", "Odd"), map("id", "1b4a6c1e-3f2d-4a5b-8c7d-9e0f1a2b3c4d", "name", "teas")));
        ((List<Map<String, Object>>) broken.get("questions")).get(1).put("group", "2b4a6c1e-3f2d-4a5b-8c7d-9e0f1a2b3c4d");
        assertThat(QuizFileChecks.check(QuizFileFormat.read(broken).file())).extracting(Violation::field)
            .containsExactly("groups[1].id", "groups[2].id", "groups[3].name", "questions[1].group");
    }

    @Test
    void everyProblemIsReportedAtItsPlace() {
        Map<String, Object> document = document();
        @SuppressWarnings("unchecked")
        Map<String, Object> quiz = (Map<String, Object>) document.get("quiz");
        quiz.put("title", " ");
        quiz.put("timeLimitSec", 5);
        List<Object> questions = new ArrayList<>();
        // F-S6: the bank's limit is the process's parameter; five here.
        for (int i = 0; i <= 5; i++) {
            questions.add(map("stem", "Q" + i, "points", 1, "options", List.of()));
        }
        questions.set(0, map("stem", "x".repeat(ContentLimits.STEM_LENGTH + 1), "points", 0, "selection", "SINGLE",
            "image", "missing", "options", List.of()));
        document.put("questions", questions);
        document.put("materials", List.of(map("kind", "LINK", "url", "ftp://x", "body", "not for a link"),
            map("kind", "VIDEO", "title", "?"), map("kind", "PDF", "pdf", "f1")));
        List<Violation> problems = QuizFileChecks.check(QuizFileFormat.read(document).file(), 5);
        assertThat(problems).extracting(v -> v.field() + " " + v.ruleCode()).contains(
            "quiz.title " + ContentCodes.QUIZ_FILE_VALUE,
            "quiz.timeLimitSec " + ContentCodes.QUIZ_FILE_VALUE,
            "questions " + ContentCodes.QUIZ_FILE_TOO_MANY,
            "questions[0].stem " + ContentCodes.QUIZ_FILE_VALUE,
            "questions[0].points " + ContentCodes.QUIZ_FILE_VALUE,
            "questions[0].selection " + ContentCodes.SELECTION_NOT_ALLOWED,
            "questions[0].image " + ContentCodes.QUIZ_FILE_MISSING,
            "materials[0].url " + ContentCodes.MATERIAL_URL_FORMAT,
            "materials[0].body " + ContentCodes.MATERIAL_FIELD_NOT_ALLOWED,
            "materials[1].kind " + ContentCodes.QUIZ_FILE_VALUE,
            // A JPEG is no PDF.
            "materials[2].pdf " + ContentCodes.QUIZ_FILE_TYPE);
    }

    @Test
    void aFileTooLargeForItsFieldIsRefused() {
        Map<String, Object> document = document();
        @SuppressWarnings("unchecked")
        Map<String, Object> files = (Map<String, Object>) document.get("files");
        files.put("f1", map("name", "cover.jpg", "type", "image/jpeg", "size", ContentLimits.IMAGE_MAX_BYTES + 1));
        assertThat(QuizFileChecks.check(QuizFileFormat.read(document).file()))
            .extracting(Violation::field, Violation::ruleCode)
            .containsExactly(org.assertj.core.groups.Tuple.tuple("quiz.cover", ContentCodes.QUIZ_FILE_TYPE));
    }

    @Test
    void textIsAsEditingKeepsIt() {
        Map<String, Object> document = document();
        // Blank is none: a link with a blank body is a link; characters count as characters.
        document.put("materials", List.of(map("kind", "LINK", "url", "https://example.com", "body", "  ",
            "title", "😀".repeat(ContentLimits.MATERIAL_TITLE_LENGTH))));
        QuizFile file = QuizFileFormat.read(document).file();
        assertThat(file.materials().getFirst().body()).isNull();
        assertThat(QuizFileChecks.check(file)).isEmpty();
        Map<String, Object> whole = document();
        @SuppressWarnings("unchecked")
        Map<String, Object> quiz = (Map<String, Object>) whole.get("quiz");
        quiz.put("timeLimitSec", Long.MIN_VALUE);
        assertThat(QuizFileFormat.read(whole).status()).isEqualTo(QuizFileFormat.Status.INVALID);
    }

    @Test
    void aSurveysQuestionIsWorthOneWhateverTheFileSays() {
        Map<String, Object> document = document();
        @SuppressWarnings("unchecked")
        Map<String, Object> quiz = (Map<String, Object>) document.get("quiz");
        quiz.put("kind", "SURVEY");
        document.put("questions", List.of(map("stem", "Favourite?", "points", 7, "selection", "SINGLE",
            "options", List.of(map("text", "A"), map("text", "B")))));
        QuizFile file = QuizFileFormat.read(document).file();
        assertThat(QuizFileChecks.check(file)).isEmpty();
        assertThat(QuizTransferProcesses.snapshot(file, Map.of("f1", UUID.randomUUID())).questions().getFirst()
            .points()).isEqualTo(1);
    }

    @Test
    void aSurveyKeepsItsSelectionsAndHasNoCorrectOptions() {
        Map<String, Object> document = document();
        @SuppressWarnings("unchecked")
        Map<String, Object> quiz = (Map<String, Object>) document.get("quiz");
        quiz.put("kind", "SURVEY");
        document.put("questions", List.of(map("stem", "Favourite?", "points", 1, "selection", "MULTIPLE",
            "options", List.of(map("text", "A"), map("text", "B", "correct", true)))));
        QuizFile file = QuizFileFormat.read(document).file();
        assertThat(QuizFileChecks.check(file)).extracting(Violation::field)
            .containsExactly("questions[0].options[1].correct");
    }

    @Test
    void theFileBecomesADraftsContentWithItsUploadedFiles() {
        QuizFile file = QuizFileFormat.read(document()).file();
        UUID cover = UUID.randomUUID();
        UUID map = UUID.randomUUID();
        UUID osaka = UUID.randomUUID();
        QuizSnapshot snapshot = QuizTransferProcesses.snapshot(file, Map.of("f1", cover, "f2", map, "f3", osaka));
        assertThat(snapshot.title()).isEqualTo("Capitals");
        assertThat(snapshot.cover()).isEqualTo(cover);
        assertThat(snapshot.aiGenerated()).isFalse();
        assertThat(snapshot.materials()).extracting(QuizSnapshot.Material::no).containsExactly(1, 2);
        assertThat(snapshot.materials().get(1).images().getFirst().image()).isEqualTo(map);
        assertThat(snapshot.questions().get(0).image()).isEqualTo(map);
        assertThat(snapshot.questions().get(1).options()).extracting(QuizSnapshot.Option::no, QuizSnapshot.Option::image)
            .containsExactly(org.assertj.core.groups.Tuple.tuple(1, null), org.assertj.core.groups.Tuple.tuple(2, osaka));
        assertThat(snapshot.fullScore()).isEqualTo(5);
    }

    /**
     * F-S10, 2026-12-24: a base video may say it is upright ({@code vertical}, as the editor's tick), so that a quiz
     * file (the first launch's official quizzes) freezes the card's {@code videoVertical} as the editor does; absent is
     * false, any other kind or another language's material is refused, and a value that is not true or false too.
     */
    @Test
    @SuppressWarnings("unchecked")
    void aBaseVideoMayBeMarkedUpright() {
        Map<String, Object> document = translated();
        document.put("materials", List.of(
            map("kind", "VIDEO_LINK", "title", "Upright", "url", "https://videos.example.com/a.mp4", "images", List.of(),
                "vertical", true),
            map("kind", "VIDEO_LINK", "title", "Across", "url", "https://videos.example.com/b.mp4", "images", List.of())));
        ((Map<String, Object>) ((Map<String, Object>) document.get("translations")).get("zh")).put("materials",
            List.of(map("no", 1, "kind", "VIDEO_LINK", "title", "竖屏", "url", "https://videos.example.com/c.mp4",
                "images", List.of())));
        QuizFile file = QuizFileFormat.read(document).file();
        assertThat(file.materials()).extracting(QuizFile.Material::vertical).containsExactly(true, false);
        assertThat(QuizFileChecks.check(file)).isEmpty();
        QuizSnapshot snapshot = QuizTransferProcesses.snapshot(file, Map.of());
        assertThat(snapshot.materials()).extracting(QuizSnapshot.Material::vertical).containsExactly(true, false);
        assertThat(snapshot.translations().get("zh").materials()).extracting(QuizSnapshot.Material::vertical)
            .containsExactly(false);

        // Not on another kind, nor on another language's material.
        document.put("materials", List.of(map("kind", "ARTICLE", "title", "Read", "body", "Text", "images", List.of(),
            "vertical", true), map("kind", "IMAGES", "title", "Maps", "images", List.of(map("image", "f2")))));
        ((Map<String, Object>) ((Map<String, Object>) document.get("translations")).get("zh")).put("materials",
            List.of(map("no", 1, "kind", "ARTICLE", "title", "读", "body", "文字", "images", List.of(),
                "vertical", true)));
        assertThat(QuizFileChecks.check(QuizFileFormat.read(document).file()))
            .extracting(v -> v.field() + " " + v.ruleCode()).contains(
                "materials[0].vertical " + ContentCodes.MATERIAL_FIELD_NOT_ALLOWED,
                "translations.zh.materials[0].vertical " + ContentCodes.MATERIAL_FIELD_NOT_ALLOWED);

        document.put("materials", List.of(map("kind", "VIDEO_LINK", "url", "https://videos.example.com/a.mp4",
            "images", List.of(), "vertical", "yes")));
        assertThat(QuizFileFormat.read(document).status()).isNotEqualTo(QuizFileFormat.Status.SUPPORTED);
    }

    /** Q100e (D-Q100-14): the products the quiz shows, each by its code or its id. */
    @Test
    void theProductsAreReadByCodeOrIdAndChecked() {
        Map<String, Object> document = document();
        document.put("products", map("quiz", List.of(map("code", "TEA-1"), map("productId", "p-9")),
            "questions", List.of(map("no", 2, "product", map("code", "TEA-2")))));
        QuizFile file = QuizFileFormat.read(document).file();
        assertThat(file.products().quiz()).extracting(QuizFile.ProductRef::toString).containsExactly("TEA-1", "p-9");
        assertThat(file.products().questions()).singleElement()
            .satisfies(link -> assertThat(link.no()).isEqualTo(2));
        assertThat(QuizFileChecks.check(file)).isEmpty();

        // A question the file does not have, the same question twice, too many for the quiz.
        document.put("products", map("quiz", List.of(map("code", "A"), map("code", "B"), map("code", "C"),
            map("code", "D")), "questions", List.of(map("no", 3, "product", map("code", "A")),
            map("no", 1, "product", map("code", "A")), map("no", 1, "product", map("code", "B")))));
        assertThat(QuizFileChecks.check(QuizFileFormat.read(document).file()))
            .extracting(com.jabiz.entity.Violation::field)
            .containsExactlyInAnyOrder("products.quiz", "products.questions[0].no", "products.questions[2].no");

        // A product named by neither is a malformed file.
        document.put("products", map("quiz", List.of(map("name", "Tea"))));
        assertThat(QuizFileFormat.read(document).status()).isEqualTo(QuizFileFormat.Status.INVALID);

        // A file without products shows none.
        assertThat(QuizFileFormat.read(document()).file().products().isEmpty()).isTrue();
    }

    /** The languages a version made from the file would have: the base, then each fully, freshly translated one. */
    @Test
    @SuppressWarnings("unchecked")
    void completeLanguagesAreTheBaseAndEveryFullyTranslatedOne() {
        // translated(): Chinese lacks most texts, so only the base.
        assertThat(QuizFileChecks.completeLanguages(QuizFileFormat.read(translated()).file())).containsExactly("en");

        Map<String, Object> document = document();
        ((Map<String, Object>) document.get("quiz")).put("language", "en");
        Map<String, Object> texts = map("title", "首都", "intro", "两道**简单**的题。", "q1.stem", "法国的首都？",
            "q1.o1.text", "巴黎", "q1.o2.text", "里昂", "q2.stem", "日本的首都？", "q2.o1.text", "东京",
            "q2.o2.text", "大阪");
        Map<String, Object> ja = new LinkedHashMap<>(texts);
        ja.remove("q2.o2.text");
        document.put("translations", map("zh", map("texts", texts, "hashes",
                map("q1.stem", com.jabiz.quizbuks.content.ContentLanguages.sourceHash("Capital of France?"))),
            "ja", map("texts", ja)));
        assertThat(QuizFileChecks.completeLanguages(QuizFileFormat.read(document).file()))
            .containsExactly("en", "zh");

        // A hash of another base text: out of date, as the version would find it.
        ((Map<String, Object>) ((Map<String, Object>) document.get("translations")).get("zh"))
            .put("hashes", map("q1.stem", "0123456789abcdef"));
        assertThat(QuizFileChecks.completeLanguages(QuizFileFormat.read(document).file())).containsExactly("en");
    }
}
