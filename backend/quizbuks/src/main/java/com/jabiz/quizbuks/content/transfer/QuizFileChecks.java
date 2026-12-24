package com.jabiz.quizbuks.content.transfer;

import com.jabiz.entity.Violation;
import com.jabiz.file.MediaTypes;
import com.jabiz.quizbuks.content.ContentCodes;
import com.jabiz.quizbuks.content.QuestionDifficulty;
import com.jabiz.quizbuks.content.ContentLanguages;
import com.jabiz.quizbuks.content.ContentLimits;
import com.jabiz.quizbuks.content.MaterialKind;
import com.jabiz.quizbuks.content.QbContent;
import com.jabiz.quizbuks.content.QuestionGroups;
import com.jabiz.quizbuks.content.VideoEmbeds;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * What an import checks of a quiz file before anything is uploaded (docs/quizbuks/plans/Q16-quiz-transfer.md): the
 * content's limits as editing has them (counts, lengths, ranges, a material's one content field), and every file it
 * uses: listed in the file, of a type and size its field's policy takes. A draft may be incomplete (options without a
 * correct one, a survey question without its selection): saving a version checks that, as for a draft written by
 * hand. Every problem is reported at once, at its place in the file ({@code questions[2].options[0].text}).
 */
public final class QuizFileChecks {

    private static final Pattern URL = Pattern.compile(QbContent.URL_PATTERN);

    /** The policy of each kind of file field, and what it takes. */
    public enum FileField {
        IMAGE(QbContent.IMAGE_POLICY, ContentLimits.IMAGE_TYPES, ContentLimits.IMAGE_MAX_BYTES),
        PDF(QbContent.PDF_POLICY, ContentLimits.PDF_TYPES, ContentLimits.PDF_MAX_BYTES),
        AUDIO(QbContent.AUDIO_POLICY, ContentLimits.AUDIO_TYPES, ContentLimits.AUDIO_MAX_BYTES);

        private final String policy;
        private final List<MediaTypes> types;
        private final long maxBytes;

        FileField(String policy, List<MediaTypes> types, long maxBytes) {
            this.policy = policy;
            this.types = types;
            this.maxBytes = maxBytes;
        }

        public String policy() {
            return policy;
        }

        boolean takes(QuizFile.FileEntry file) {
            return file.size() >= 0 && file.size() <= maxBytes
                && types.stream().anyMatch(type -> type.contentType().equals(file.type()));
        }
    }

    /** A file the quiz uses: its key, where, and the kind of field. */
    public record Use(String key, String at, FileField field) {}

    private QuizFileChecks() {}

    /** Every place a file is used, in the file's order (a key used twice is listed twice). */
    public static List<Use> uses(QuizFile file) {
        List<Use> uses = new ArrayList<>();
        add(uses, file.cover(), "quiz.cover", FileField.IMAGE);
        for (int m = 0; m < file.materials().size(); m++) {
            QuizFile.Material material = file.materials().get(m);
            add(uses, material.pdf(), "materials[" + m + "].pdf", FileField.PDF);
            add(uses, material.audio(), "materials[" + m + "].audio", FileField.AUDIO);
            for (int i = 0; i < material.images().size(); i++) {
                add(uses, material.images().get(i).image(), "materials[" + m + "].images[" + i + "].image",
                    FileField.IMAGE);
            }
        }
        for (int q = 0; q < file.questions().size(); q++) {
            QuizFile.Question question = file.questions().get(q);
            add(uses, question.image(), "questions[" + q + "].image", FileField.IMAGE);
            for (int o = 0; o < question.options().size(); o++) {
                add(uses, question.options().get(o).image(), "questions[" + q + "].options[" + o + "].image",
                    FileField.IMAGE);
            }
        }
        // Q73a: each other language's own images and materials.
        file.translations().forEach((language, t) -> {
            String at = "translations." + language;
            t.images().forEach((key, image) -> add(uses, image, at + ".images." + key, FileField.IMAGE));
            for (int m = 0; m < t.materials().size(); m++) {
                QuizFile.Material material = t.materials().get(m).material();
                String materialAt = at + ".materials[" + m + "]";
                add(uses, material.pdf(), materialAt + ".pdf", FileField.PDF);
                add(uses, material.audio(), materialAt + ".audio", FileField.AUDIO);
                for (int i = 0; i < material.images().size(); i++) {
                    add(uses, material.images().get(i).image(), materialAt + ".images[" + i + "].image",
                        FileField.IMAGE);
                }
            }
        });
        return uses;
    }

    /** The keys of the files the quiz uses, each once, with the field kind of its first use. */
    public static Map<String, FileField> needed(QuizFile file) {
        Map<String, FileField> needed = new LinkedHashMap<>();
        for (Use use : uses(file)) {
            needed.putIfAbsent(use.key(), use.field());
        }
        return needed;
    }

    /** {@link #check(QuizFile, int)} against the declared bank limit (tests and tools without the parameters). */
    public static List<Violation> check(QuizFile file) {
        return check(file, Integer.parseInt(com.jabiz.quizbuks.setup.QbParams.defaultOf(
            com.jabiz.quizbuks.setup.QbParams.CONTENT_MAX_QUESTIONS)));
    }

    /** The file's problems; {@code maxQuestions} is the bank's limit as the process read it (F-S6). */
    public static List<Violation> check(QuizFile file, int maxQuestions) {
        List<Violation> problems = new ArrayList<>();
        boolean survey = QbContent.KIND_SURVEY.equals(file.kind());
        if (file.title() == null || file.title().isBlank()) {
            problems.add(value("quiz.title", "a title is needed"));
        }
        length(problems, "quiz.title", file.title(), ContentLimits.TITLE_LENGTH);
        length(problems, "quiz.intro", file.intro(), ContentLimits.INTRO_LENGTH);
        Integer limit = file.timeLimitSec();
        if (limit != null && (limit < ContentLimits.MIN_TIME_LIMIT_SEC || limit > ContentLimits.MAX_TIME_LIMIT_SEC)) {
            problems.add(value("quiz.timeLimitSec", "between " + ContentLimits.MIN_TIME_LIMIT_SEC + " and "
                + ContentLimits.MAX_TIME_LIMIT_SEC + " seconds"));
        }
        count(problems, "materials", file.materials().size(), ContentLimits.MAX_MATERIALS);
        for (int m = 0; m < file.materials().size(); m++) {
            material(problems, "materials[" + m + "]", file.materials().get(m));
        }
        if (file.materials().stream().filter(QuizFile.Material::watchToAnswer).count() > 1) {
            problems.add(new Violation("materials", ContentCodes.QUIZ_ONE_WATCH_VIDEO, "A quiz has one video to watch"));
        }
        count(problems, "questions", file.questions().size(), maxQuestions);
        for (int q = 0; q < file.questions().size(); q++) {
            question(problems, "questions[" + q + "]", file.questions().get(q), survey);
        }
        groups(problems, file);
        translations(problems, file);
        products(problems, file);
        for (Use use : uses(file)) {
            QuizFile.FileEntry entry = file.files().get(use.key());
            if (entry == null) {
                problems.add(new Violation(use.at(), ContentCodes.QUIZ_FILE_MISSING, "File " + use.key()
                    + " is not in the quiz file", Map.of("file", use.key())));
            } else if (!use.field().takes(entry)) {
                problems.add(new Violation(use.at(), ContentCodes.QUIZ_FILE_TYPE, "File " + use.key() + " ("
                    + entry.type() + ", " + entry.size() + " bytes) is not one its field takes",
                    Map.of("file", use.key(), "type", String.valueOf(entry.type()))));
            }
        }
        return List.copyOf(problems);
    }

    private static final Pattern TEXT_KEY =
        Pattern.compile("q(\\d{1,4})(?:\\.o(\\d{1,2}))?\\.(stem|text|image|explanation)");
    private static final Pattern HASH = Pattern.compile("[0-9a-f]{16}");

    /**
     * The other languages (Q73a), as editing takes them: platform languages other than the base (which a file with
     * translations names), each text a translation of a base text that exists and is not empty, within its field's
     * length; images of questions and options that exist; materials standing for base materials, of their kind,
     * one each, checked as a material is.
     */
    private static void translations(List<Violation> problems, QuizFile file) {
        if (file.language() != null && !QbContent.LANGUAGES.contains(file.language())) {
            problems.add(value("quiz.language", "one of " + QbContent.LANGUAGES));
        }
        if (file.translations().isEmpty()) {
            return;
        }
        if (file.language() == null) {
            problems.add(value("quiz.language", "a file with translations names its base language"));
        }
        count(problems, "translations", file.translations().size(), ContentLanguages.MAX_LANGUAGES - 1);
        file.translations().forEach((language, t) -> {
            String at = "translations." + language;
            if (!QbContent.LANGUAGES.contains(language) || language.equals(file.language())) {
                problems.add(value(at, "a platform language other than the base"));
                return;
            }
            t.texts().forEach((key, text) -> {
                String base = baseText(file, key);
                if (base == null) {
                    problems.add(value(at + ".texts." + key, "a translation of a text the quiz has"));
                } else {
                    length(problems, at + ".texts." + key, text, maxLength(key));
                }
            });
            t.hashes().forEach((key, hash) -> {
                if (!t.texts().containsKey(key) || !HASH.matcher(hash).matches()) {
                    problems.add(value(at + ".hashes." + key, "the hash of a translated text"));
                }
            });
            t.images().keySet().forEach(key -> {
                if (!hasImageSlot(file, key)) {
                    problems.add(value(at + ".images." + key, "the cover, or an image of a question or option the quiz "
                        + "has"));
                }
            });
            java.util.Set<Integer> seen = new java.util.HashSet<>();
            for (int m = 0; m < t.materials().size(); m++) {
                QuizFile.NumberedMaterial own = t.materials().get(m);
                String materialAt = at + ".materials[" + m + "]";
                if (own.no() < 1 || own.no() > file.materials().size() || !seen.add(own.no())) {
                    problems.add(value(materialAt + ".no", "a base material's number, once"));
                    continue;
                }
                QuizFile.Material material = own.material();
                if (!String.valueOf(material.kind()).equals(file.materials().get(own.no() - 1).kind())) {
                    problems.add(new Violation(materialAt + ".kind", ContentCodes.MATERIAL_KIND_FIXED, "A material "
                        + "of another language is of its base's kind", Map.of("kind",
                        String.valueOf(file.materials().get(own.no() - 1).kind()))));
                    continue;
                }
                if (material.watchToAnswer()) {
                    problems.add(new Violation(materialAt + ".watchToAnswer", ContentCodes.MATERIAL_FIELD_NOT_ALLOWED,
                        "The video to watch is the base's choice"));
                }
                // F-S10: the vertical mark is the base material's (the editor's tick, base language only).
                if (material.vertical()) {
                    problems.add(new Violation(materialAt + ".vertical", ContentCodes.MATERIAL_FIELD_NOT_ALLOWED,
                        "Whether the video is vertical is the base's mark"));
                }
                material(problems, materialAt, material);
            }
        });
    }

    /**
     * The languages a version made from the file has, as {@code QuizLanguages} decides them once imported: the base
     * (when the file names it), then each other platform language that translates every base text (title,
     * introduction, stems, explanations, options) from the base text as it is now. A translation whose hash names
     * another base text is out of date, so its language is left out as the version would leave it out.
     */
    public static List<String> completeLanguages(QuizFile file) {
        List<String> languages = new ArrayList<>();
        if (file.language() != null) {
            languages.add(file.language());
        }
        Map<String, String> sources = new LinkedHashMap<>();
        sources.put(com.jabiz.quizbuks.content.QuizSnapshot.TITLE_KEY, file.title());
        sources.put(com.jabiz.quizbuks.content.QuizSnapshot.INTRO_KEY, file.intro());
        for (int q = 0; q < file.questions().size(); q++) {
            QuizFile.Question question = file.questions().get(q);
            sources.put(com.jabiz.quizbuks.content.QuizSnapshot.stemKey(q + 1), question.stem());
            sources.put(com.jabiz.quizbuks.content.QuizSnapshot.explanationKey(q + 1), question.explanation());
            for (int o = 0; o < question.options().size(); o++) {
                sources.put(com.jabiz.quizbuks.content.QuizSnapshot.optionTextKey(q + 1, o + 1),
                    question.options().get(o).text());
            }
        }
        file.translations().forEach((language, t) -> {
            if (!QbContent.LANGUAGES.contains(language) || language.equals(file.language())
                || languages.contains(language)) {
                return;
            }
            boolean complete = sources.entrySet().stream().filter(source -> source.getValue() != null)
                .allMatch(source -> {
                    String text = t.texts().get(source.getKey());
                    String hash = t.hashes().get(source.getKey());
                    return text != null
                        && (hash == null || hash.equals(ContentLanguages.sourceHash(source.getValue())));
                });
            if (complete) {
                languages.add(language);
            }
        });
        return List.copyOf(languages);
    }

    /** The base text a translation's key names; null when the quiz has none there. */
    private static String baseText(QuizFile file, String key) {
        if ("title".equals(key)) {
            return file.title();
        }
        if ("intro".equals(key)) {
            return file.intro();
        }
        java.util.regex.Matcher m = TEXT_KEY.matcher(key);
        if (!m.matches() || "image".equals(m.group(3))) {
            return null;
        }
        QuizFile.Question question = question(file, Integer.parseInt(m.group(1)));
        if (question == null) {
            return null;
        }
        if (m.group(2) == null) {
            return "stem".equals(m.group(3)) ? question.stem()
                : "explanation".equals(m.group(3)) ? question.explanation() : null;
        }
        int option = Integer.parseInt(m.group(2));
        return "text".equals(m.group(3)) && option >= 1 && option <= question.options().size()
            ? question.options().get(option - 1).text() : null;
    }

    private static int maxLength(String key) {
        return switch (key) {
            case "title" -> ContentLimits.TITLE_LENGTH;
            case "intro" -> ContentLimits.INTRO_LENGTH;
            default -> key.endsWith(".stem") ? ContentLimits.STEM_LENGTH
                : key.endsWith(".explanation") ? ContentLimits.EXPLANATION_LENGTH : ContentLimits.OPTION_LENGTH;
        };
    }

    private static boolean hasImageSlot(QuizFile file, String key) {
        // Q98b: the language's own cover.
        if (com.jabiz.quizbuks.content.QuizSnapshot.COVER_KEY.equals(key)) {
            return true;
        }
        java.util.regex.Matcher m = TEXT_KEY.matcher(key);
        if (!m.matches() || !"image".equals(m.group(3))) {
            return false;
        }
        QuizFile.Question question = question(file, Integer.parseInt(m.group(1)));
        return question != null && (m.group(2) == null
            || Integer.parseInt(m.group(2)) >= 1 && Integer.parseInt(m.group(2)) <= question.options().size());
    }

    private static QuizFile.Question question(QuizFile file, int no) {
        return no >= 1 && no <= file.questions().size() ? file.questions().get(no - 1) : null;
    }

    private static void material(List<Violation> problems, String at, QuizFile.Material material) {
        MaterialKind kind = MaterialKind.of(material.kind()).orElse(null);
        if (kind == null) {
            problems.add(value(at + ".kind", "not a kind of material"));
            return;
        }
        length(problems, at + ".title", material.title(), ContentLimits.MATERIAL_TITLE_LENGTH);
        length(problems, at + ".description", material.description(), ContentLimits.MATERIAL_DESCRIPTION_LENGTH);
        length(problems, at + ".body", material.body(), ContentLimits.MATERIAL_BODY_LENGTH);
        length(problems, at + ".url", material.url(), ContentLimits.URL_LENGTH);
        if (material.url() != null && !URL.matcher(material.url()).matches()) {
            problems.add(new Violation(at + ".url", ContentCodes.MATERIAL_URL_FORMAT, "Not an http(s) address"));
        }
        // Only the kind's own content field (as editing has it).
        Map<String, Boolean> given = Map.of("body", material.body() != null, "url", material.url() != null,
            "pdf", material.pdf() != null, "audio", material.audio() != null, "images", !material.images().isEmpty());
        for (String field : MaterialKind.CONTENT_FIELDS) {
            if (given.get(field) && !field.equals(kind.contentField())) {
                problems.add(new Violation(at + "." + field, ContentCodes.MATERIAL_FIELD_NOT_ALLOWED, "A "
                    + kind + " material has no " + field));
            }
        }
        // The video to watch, as editing has it (Q19).
        if (material.watchToAnswer() && kind != MaterialKind.VIDEO_LINK) {
            problems.add(new Violation(at + ".watchToAnswer", ContentCodes.MATERIAL_FIELD_NOT_ALLOWED, "A "
                + kind + " material has no watchToAnswer"));
        } else if (material.watchToAnswer() && VideoEmbeds.trackablePlayer(material.url()).isEmpty()) {
            problems.add(new Violation(at + ".url", ContentCodes.MATERIAL_VIDEO_NOT_EMBEDDABLE,
                "Only a YouTube or Vimeo video can be the one to watch before answering"));
        }
        // Q75: the duration, as editing has it: a video's, within its range.
        if (material.vertical() && kind != MaterialKind.VIDEO_LINK) {
            problems.add(new Violation(at + ".vertical", ContentCodes.MATERIAL_FIELD_NOT_ALLOWED, "A "
                + kind + " material has no vertical"));
        }
        if (material.durationSec() != null && kind != MaterialKind.VIDEO_LINK) {
            problems.add(new Violation(at + ".durationSec", ContentCodes.MATERIAL_FIELD_NOT_ALLOWED, "A "
                + kind + " material has no durationSec"));
        } else if (material.durationSec() != null && (material.durationSec() < ContentLimits.MIN_VIDEO_SECONDS
            || material.durationSec() > ContentLimits.MAX_VIDEO_SECONDS)) {
            problems.add(new Violation(at + ".durationSec", ContentCodes.MATERIAL_DURATION_RANGE, "A video lasts "
                + ContentLimits.MIN_VIDEO_SECONDS + " to " + ContentLimits.MAX_VIDEO_SECONDS + " seconds"));
        }
        count(problems, at + ".images", material.images().size(), ContentLimits.MAX_IMAGES);
        for (int i = 0; i < material.images().size(); i++) {
            QuizFile.Image image = material.images().get(i);
            if (image.image() == null) {
                problems.add(value(at + ".images[" + i + "].image", "an image is needed"));
            }
            length(problems, at + ".images[" + i + "].caption", image.caption(), ContentLimits.CAPTION_LENGTH);
        }
    }

    private static void question(List<Violation> problems, String at, QuizFile.Question question, boolean survey) {
        length(problems, at + ".stem", question.stem(), ContentLimits.STEM_LENGTH);
        length(problems, at + ".explanation", question.explanation(), ContentLimits.EXPLANATION_LENGTH);
        Integer points = question.points();
        // A survey's question is worth 1 whatever the file says, as editing makes it (D-Q12-1).
        if (!survey && (points == null || points < ContentLimits.MIN_POINTS || points > ContentLimits.MAX_POINTS)) {
            problems.add(value(at + ".points", "between " + ContentLimits.MIN_POINTS + " and "
                + ContentLimits.MAX_POINTS));
        }
        String selection = question.selection();
        if (selection != null && (!survey || !QbContent.SINGLE.equals(selection)
            && !QbContent.MULTIPLE.equals(selection))) {
            problems.add(new Violation(at + ".selection", ContentCodes.SELECTION_NOT_ALLOWED, survey
                ? "SINGLE or MULTIPLE" : "A scored question has no selection"));
        }
        if (question.difficulty() != null && !QuestionDifficulty.known(question.difficulty())) {
            problems.add(value(at + ".difficulty", "EASY, MEDIUM or HARD"));
        }
        count(problems, at + ".options", question.options().size(), ContentLimits.MAX_OPTIONS);
        for (int o = 0; o < question.options().size(); o++) {
            QuizFile.Option option = question.options().get(o);
            length(problems, at + ".options[" + o + "].text", option.text(), ContentLimits.OPTION_LENGTH);
            if (survey && option.correct()) {
                problems.add(new Violation(at + ".options[" + o + "].correct", ContentCodes.SURVEY_SCORED,
                    "A survey's options have no correct one"));
            }
        }
    }

    private static void add(List<Use> uses, String key, String at, FileField field) {
        if (key != null) {
            uses.add(new Use(key, at, field));
        }
    }

    /** As the entities count: in characters (code points), not UTF-16 units. */
    private static void length(List<Violation> problems, String at, String text, int max) {
        if (text != null && text.codePointCount(0, text.length()) > max) {
            problems.add(value(at, "at most " + max + " characters"));
        }
    }

    /**
     * QB0 (version 5): the groups as the group processes keep them: at most the technical ceiling (the parameter's
     * limit only binds a new group), each with a UUID for its id, used once, and a name the processes take
     * ({@link QuestionGroups#nameProblems}); each question's group one of them.
     */
    private static void groups(List<Violation> problems, QuizFile file) {
        count(problems, "groups", file.groups().size(), ContentLimits.MAX_GROUPS_TECH);
        List<QuestionGroups.Group> kept = new ArrayList<>();
        for (int g = 0; g < file.groups().size(); g++) {
            QuizFile.Group group = file.groups().get(g);
            String at = "groups[" + g + "]";
            if (!uuid(group.id()) || QuestionGroups.find(kept, group.id()) != null) {
                problems.add(value(at + ".id", "a group's id is a UUID used once"));
                continue;
            }
            List<Violation> named = QuestionGroups.nameProblems(group.name(), kept, null);
            if (!named.isEmpty()) {
                problems.add(value(at + ".name", named.getFirst().message()));
                continue;
            }
            kept.add(new QuestionGroups.Group(group.id(), QuestionGroups.normalized(group.name())));
        }
        for (int q = 0; q < file.questions().size(); q++) {
            String group = file.questions().get(q).group();
            if (group != null && file.groups().stream().noneMatch(g -> group.equals(g.id()))) {
                problems.add(value("questions[" + q + "].group", "one of the file's groups"));
            }
        }
    }

    private static boolean uuid(String text) {
        if (text == null || text.length() != 36) {
            return false;
        }
        try {
            return java.util.UUID.fromString(text).toString().equals(text.toLowerCase(java.util.Locale.ROOT));
        } catch (IllegalArgumentException e) {
            return false;
        }
    }

    private static void count(List<Violation> problems, String at, int count, int max) {
        if (count > max) {
            problems.add(new Violation(at, ContentCodes.QUIZ_FILE_TOO_MANY, count + " " + at + ", at most " + max,
                Map.of("field", at, "count", count, "max", max)));
        }
    }

    /** Q100e: at most the products a quiz shows, and one for each question of the file. */
    private static void products(List<Violation> problems, QuizFile file) {
        int max = com.jabiz.quizbuks.page.QbSponsorProducts.MAX_QUIZ_PRODUCTS;
        if (file.products().quiz().size() > max) {
            problems.add(value("products.quiz", "at most " + max + " products"));
        }
        java.util.Set<Integer> seen = new java.util.HashSet<>();
        for (int i = 0; i < file.products().questions().size(); i++) {
            int no = file.products().questions().get(i).no();
            if (no < 1 || no > file.questions().size() || !seen.add(no)) {
                problems.add(value("products.questions[" + i + "].no", "a question of the file, once"));
            }
        }
    }

    private static Violation value(String at, String what) {
        return new Violation(at, ContentCodes.QUIZ_FILE_VALUE, at + ": " + what, Map.of("field", at));
    }
}
