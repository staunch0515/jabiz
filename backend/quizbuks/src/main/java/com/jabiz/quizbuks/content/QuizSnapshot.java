package com.jabiz.quizbuks.content;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.TreeMap;
import java.util.UUID;

/**
 * The whole content of a quiz at one moment (docs/quizbuks/plans/Q3-content.md, D-Q3-2): what a version keeps,
 * and the draft as a version would keep it. Questions, options, materials and images are numbered from 1 in their
 * order ({@code no}), never by their keys: answers refer to them by these numbers, and the numbers of a version never
 * change. Files are their {@code fileId}s.
 */
public record QuizSnapshot(String title, String intro, UUID cover, Integer timeLimitSec, boolean aiGenerated,
    List<Material> materials, List<Question> questions, boolean survey, Map<String, Language> translations,
    boolean fixedOrder, List<QuestionGroups.Group> groups) {

    /**
     * The version of this format, written into every snapshot. A survey's snapshot adds its kind and its questions'
     * selection (Q12); a scored quiz's has neither key, so its text and hash are what they were before surveys.
     */
    public static final int SCHEMA = 1;

    /**
     * The version of the format of a snapshot with translations (Q73a): the same keys, and {@code translations}.
     * A snapshot without translations stays of {@link #SCHEMA}, its text and hash what they were.
     */
    public static final int SCHEMA_LANGUAGES = 2;

    public QuizSnapshot {
        materials = List.copyOf(Objects.requireNonNull(materials, "materials must not be null"));
        questions = List.copyOf(Objects.requireNonNull(questions, "questions must not be null"));
        translations = translations == null ? Map.of() : Collections.unmodifiableMap(new LinkedHashMap<>(translations));
        // F-S7: a survey is never shuffled, so it keeps no setting of its own.
        fixedOrder = fixedOrder && !survey;
        groups = groups == null ? List.of() : List.copyOf(groups);
    }

    /** As before QB: no groups of questions. */
    public QuizSnapshot(String title, String intro, UUID cover, Integer timeLimitSec, boolean aiGenerated,
        List<Material> materials, List<Question> questions, boolean survey, Map<String, Language> translations,
        boolean fixedOrder) {
        this(title, intro, cover, timeLimitSec, aiGenerated, materials, questions, survey, translations, fixedOrder,
            List.of());
    }

    /**
     * As before F-S7: the questions are shuffled for each taker ({@code fixedOrder} false), which is also what a
     * snapshot written before F-S7 means (A2-14).
     */
    public QuizSnapshot(String title, String intro, UUID cover, Integer timeLimitSec, boolean aiGenerated,
        List<Material> materials, List<Question> questions, boolean survey, Map<String, Language> translations) {
        this(title, intro, cover, timeLimitSec, aiGenerated, materials, questions, survey, translations, false);
    }

    /**
     * F-S7: whether each taker is given the questions in an order of their own: a quiz not set to the fixed order; a
     * survey never.
     */
    public boolean shuffled() {
        return !survey && !fixedOrder;
    }

    /** F-S7: the same content with this order setting (ignored for a survey). */
    public QuizSnapshot withFixedOrder(boolean fixed) {
        return new QuizSnapshot(title, intro, cover, timeLimitSec, aiGenerated, materials, questions, survey,
            translations, fixed, groups);
    }

    /** QB0: the same content with these groups of questions. */
    public QuizSnapshot withGroups(List<QuestionGroups.Group> given) {
        return new QuizSnapshot(title, intro, cover, timeLimitSec, aiGenerated, materials, questions, survey,
            translations, fixedOrder, given);
    }

    /** The same content with these translations, its order setting kept. */
    public QuizSnapshot withTranslations(Map<String, Language> others) {
        return new QuizSnapshot(title, intro, cover, timeLimitSec, aiGenerated, materials, questions, survey, others,
            fixedOrder, groups);
    }

    /** A quiz or survey of its base language only. */
    public QuizSnapshot(String title, String intro, UUID cover, Integer timeLimitSec, boolean aiGenerated,
        List<Material> materials, List<Question> questions, boolean survey) {
        this(title, intro, cover, timeLimitSec, aiGenerated, materials, questions, survey, Map.of());
    }

    /**
     * The quiz in one of its other languages (Q73a, docs/quizbuks/plans/Q73-content-languages.md §2.3): the text
     * of every element by its key in the snapshot ({@code title}, {@code intro}, {@code q3.stem},
     * {@code q3.o2.text}), the images the language has of its own ({@code cover}, Q98b; {@code q3.image},
     * {@code q3.o2.image}), and the
     * materials it has of its own, each numbered as the base material it stands for. Whatever it lacks is the base's.
     */
    public record Language(Map<String, String> texts, Map<String, UUID> images, List<Material> materials) {
        public Language {
            texts = Collections.unmodifiableMap(new TreeMap<>(Objects.requireNonNull(texts, "texts")));
            images = Collections.unmodifiableMap(new TreeMap<>(Objects.requireNonNull(images, "images")));
            materials = List.copyOf(Objects.requireNonNull(materials, "materials"));
        }
    }

    /** The key of a question's text in a {@link Language}. */
    public static String stemKey(int question) {
        return "q" + question + ".stem";
    }

    /** Q119b: the key of a question's explanation in a {@link Language}. */
    public static String explanationKey(int question) {
        return "q" + question + ".explanation";
    }

    public static String questionImageKey(int question) {
        return "q" + question + ".image";
    }

    public static String optionTextKey(int question, int option) {
        return "q" + question + ".o" + option + ".text";
    }

    public static String optionImageKey(int question, int option) {
        return "q" + question + ".o" + option + ".image";
    }

    public static final String TITLE_KEY = "title";
    public static final String INTRO_KEY = "intro";
    /** Q98b: the key of a language's own cover among its {@link Language#images}. */
    public static final String COVER_KEY = "cover";

    /** A scored quiz. */
    public QuizSnapshot(String title, String intro, UUID cover, Integer timeLimitSec, boolean aiGenerated,
        List<Material> materials, List<Question> questions) {
        this(title, intro, cover, timeLimitSec, aiGenerated, materials, questions, false);
    }

    /**
     * A reference material; which content fields it uses depends on its {@code kind}
     * ({@link MaterialKind}).
     */
    public record Material(int no, String kind, String title, String description, String body, String url, UUID pdf,
        UUID audio, List<Image> images, boolean watchToAnswer, String language, Integer durationSec,
        boolean vertical) {
        public Material {
            Objects.requireNonNull(kind, "kind must not be null");
            images = List.copyOf(Objects.requireNonNull(images, "images must not be null"));
        }

        /** A material as before F-S10: not marked as a vertical video. */
        public Material(int no, String kind, String title, String description, String body, String url, UUID pdf,
            UUID audio, List<Image> images, boolean watchToAnswer, String language, Integer durationSec) {
            this(no, kind, title, description, body, url, pdf, audio, images, watchToAnswer, language, durationSec,
                false);
        }

        /** A material as before Q75: without a duration. */
        public Material(int no, String kind, String title, String description, String body, String url, UUID pdf,
            UUID audio, List<Image> images, boolean watchToAnswer, String language) {
            this(no, kind, title, description, body, url, pdf, audio, images, watchToAnswer, language, null);
        }

        /**
         * The same material with this duration (Q75: how long the video is, in seconds, as the sponsor gave it; a
         * version writes it on the video to watch only).
         */
        public Material withDuration(Integer seconds) {
            return new Material(no, kind, title, description, body, url, pdf, audio, images, watchToAnswer, language,
                seconds, vertical);
        }

        /** F-S10: the same material marked (or not) as a vertical video (a quiz file's {@code vertical}, 2026-12-24). */
        public Material withVertical(boolean marked) {
            return new Material(no, kind, title, description, body, url, pdf, audio, images, watchToAnswer, language,
                durationSec, marked);
        }

        /**
         * A material as a version keeps it; {@code language} is only set on a material read in one of the quiz's
         * other languages (Q73a: the language it is in there, not written into a snapshot).
         */
        public Material(int no, String kind, String title, String description, String body, String url, UUID pdf,
            UUID audio, List<Image> images, boolean watchToAnswer) {
            this(no, kind, title, description, body, url, pdf, audio, images, watchToAnswer, null);
        }

        /** A material that is not the video to watch (Q19). */
        public Material(int no, String kind, String title, String description, String body, String url, UUID pdf,
            UUID audio, List<Image> images) {
            this(no, kind, title, description, body, url, pdf, audio, images, false);
        }
    }

    /** One image of an image-group material, with its caption (the text alternative). */
    public record Image(int no, UUID image, String caption) {}

    /**
     * @param selection  a survey's question: {@code SINGLE} or {@code MULTIPLE} ({@link QbContent}); null for a scored
     *                   question (and for a survey's question not yet set, which a version does not accept)
     * @param difficulty F-S7: {@link QuestionDifficulty}'s code; null when not set
     * @param explanation Q119b: why the right answer is right (Markdown), shown once the attempt is finished; null when
     *                   not written
     * @param group      QB0: the id of the group it is in ({@link QuizSnapshot#groups}); null when in none
     */
    public record Question(int no, String stem, UUID image, int points, List<Option> options, String selection,
        String difficulty, String explanation, String group) {
        public Question {
            options = List.copyOf(Objects.requireNonNull(options, "options must not be null"));
        }

        /** As before QB: in no group. */
        public Question(int no, String stem, UUID image, int points, List<Option> options, String selection,
            String difficulty, String explanation) {
            this(no, stem, image, points, options, selection, difficulty, explanation, null);
        }

        /** As before Q119b: no explanation written. */
        public Question(int no, String stem, UUID image, int points, List<Option> options, String selection,
            String difficulty) {
            this(no, stem, image, points, options, selection, difficulty, null);
        }

        /** As before F-S7: no difficulty set. */
        public Question(int no, String stem, UUID image, int points, List<Option> options, String selection) {
            this(no, stem, image, points, options, selection, null);
        }

        /** A scored question. */
        public Question(int no, String stem, UUID image, int points, List<Option> options) {
            this(no, stem, image, points, options, null);
        }

        /**
         * How the question is answered, as the taker is told: a survey's question as set ({@code SINGLE} or
         * {@code MULTIPLE}); a scored one by its correct options (Q5, D-Q5-2): exactly one makes it a single choice,
         * several a multiple choice. Null only for a survey's question not yet set, which a version does not accept.
         */
        public String choice() {
            if (selection != null || options.stream().noneMatch(Option::correct)) {
                return selection;
            }
            return options.stream().filter(Option::correct).count() == 1 ? QbContent.SINGLE : QbContent.MULTIPLE;
        }

        /** Whether these chosen options answer the question (Q12: a single choice takes exactly one). */
        public boolean answeredBy(java.util.Collection<Integer> chosen) {
            return QbContent.SINGLE.equals(selection) ? chosen.size() == 1 : !chosen.isEmpty();
        }
    }

    public record Option(int no, String text, UUID image, boolean correct) {}

    /** {@code SURVEY} or {@code QUIZ} ({@link QbContent}). */
    public String kind() {
        return survey ? QbContent.KIND_SURVEY : QbContent.KIND_QUIZ;
    }

    /** The sum of the questions' points. */
    public int fullScore() {
        return questions.stream().mapToInt(Question::points).sum();
    }

    /**
     * The quiz with only the questions numbered in {@code nos}, in that order, keeping their numbers (Q81, D-Q81-4: an
     * attempt given k of the version's questions scores, shows and records them through this snapshot; the texts of a
     * language are keyed by the version's numbers, so a language is applied before the subset is taken).
     *
     * @throws IllegalArgumentException when a number is not a question's
     */
    public QuizSnapshot subset(List<Integer> nos) {
        Map<Integer, Question> byNo = new LinkedHashMap<>();
        questions.forEach(question -> byNo.put(question.no(), question));
        List<Question> chosen = new java.util.ArrayList<>();
        for (Integer no : nos) {
            Question question = byNo.get(no);
            if (question == null) {
                throw new IllegalArgumentException("The quiz has no question " + no);
            }
            chosen.add(question);
        }
        return new QuizSnapshot(title, intro, cover, timeLimitSec, aiGenerated, materials, chosen, survey,
            translations, fixedOrder, groups);
    }
}
