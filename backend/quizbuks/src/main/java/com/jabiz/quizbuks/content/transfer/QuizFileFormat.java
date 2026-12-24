package com.jabiz.quizbuks.content.transfer;

import com.jabiz.quizbuks.content.QbContent;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.UnaryOperator;

/**
 * The versions of the quiz file format and how each is read (docs/quizbuks/plans/Q16-quiz-transfer.md): a file names
 * its format ({@value #FORMAT}) and its {@code formatVersion}. A version this system reads is first brought up to
 * {@link #CURRENT} by the upgrades of each later version, one after the other, then read into a {@link QuizFile}. A
 * file of a newer version (made by a later QuizBuks) or older than {@link #OLDEST} is refused with the reason.
 *
 * <p>Changing the format: add the new version's number as {@code CURRENT}, put an upgrade from the previous version
 * into {@link #UPGRADES} (a plain change of the document's map), and change {@link #readCurrent} and the export
 * together. Raise {@code OLDEST} only to drop a version for good.
 */
public final class QuizFileFormat {

    public static final String FORMAT = "quizbuks.quiz";
    /**
     * The version the export writes and {@link #readCurrent} reads. Version 2 (Q73a) adds the base language
     * ({@code quiz.language}) and the other languages ({@code translations}), both optional; version 3 (Q100e) the
     * sponsor's products the quiz shows ({@code products}), optional; version 4 (Q119b) each question's explanation
     * ({@code questions[].explanation}, and its translations {@code q<n>.explanation}), optional; version 5 (QB0) the
     * groups of the questions ({@code groups}, a list of {@code id} and {@code name}), each question's
     * ({@code questions[].group}) and the AI's questions not confirmed yet ({@code questions[].aiUnconfirmed}), all
     * optional.
     */
    public static final int CURRENT = 5;
    /** The oldest version still read. */
    public static final int OLDEST = 1;

    /**
     * The upgrade from each version to the next, by the version it starts from. Version 1 to 2 changes nothing: a
     * file of version 1 is a quiz of its base language only, without saying which; nor 2 to 3: a file of version 2
     * shows no products; nor 3 to 4: a file of version 3 has no explanations. A version 3 reader refuses a version 4
     * file rather than drop its explanations unsaid (D-Q119b-2); nor 4 to 5: a file of version 4 has no groups, and a
     * version 4 reader refuses a version 5 file rather than drop its groups and the AI's marks unsaid.
     */
    static final Map<Integer, UnaryOperator<Map<String, Object>>> UPGRADES = Map.of(1, document -> document,
        2, document -> document, 3, document -> document, 4, document -> document);

    /** Whether a file can be imported, and why not. */
    public enum Status { SUPPORTED, NOT_A_QUIZ_FILE, TOO_NEW, TOO_OLD, INVALID }

    /**
     * What reading a file found.
     *
     * @param version  the file's own format version; null when it names none
     * @param readers  the versions it went through on the way to the current one, its own first ({@code [1]} for a
     *                 current file); empty when it was not read
     * @param file     the quiz, when {@code SUPPORTED}
     * @param problem  why it was not read, otherwise null
     */
    public record Reading(Status status, Integer version, List<Integer> readers, QuizFile file, String problem) {
        public Reading {
            readers = List.copyOf(readers);
        }

        public boolean supported() {
            return status == Status.SUPPORTED;
        }
    }

    private QuizFileFormat() {}

    /** Reads a file's document (its JSON as maps and lists); never throws for what the file says. */
    public static Reading read(Map<String, ?> document) {
        return read(document, CURRENT, OLDEST, UPGRADES);
    }

    /** {@link #read(Map)} with the versions given: the tests try the upgrade chain before a second version exists. */
    static Reading read(Map<String, ?> document, int current, int oldest,
        Map<Integer, UnaryOperator<Map<String, Object>>> upgrades) {
        if (document == null || !FORMAT.equals(document.get("format"))) {
            return new Reading(Status.NOT_A_QUIZ_FILE, null, List.of(), null, "The file is not a QuizBuks quiz file");
        }
        if (!(document.get("formatVersion") instanceof Number n) || n.doubleValue() != n.intValue()) {
            return new Reading(Status.INVALID, null, List.of(), null, "The file names no whole formatVersion");
        }
        int version = n.intValue();
        if (version > current) {
            return new Reading(Status.TOO_NEW, version, List.of(), null, "Format version " + version
                + " is newer than this system reads (" + current + ")");
        }
        if (version < oldest) {
            return new Reading(Status.TOO_OLD, version, List.of(), null, "Format version " + version
                + " is older than this system still reads (" + oldest + ")");
        }
        Map<String, Object> upgraded = new LinkedHashMap<>(document);
        List<Integer> readers = new ArrayList<>(List.of(version));
        for (int v = version; v < current; v++) {
            UnaryOperator<Map<String, Object>> upgrade = upgrades.get(v);
            if (upgrade == null) {
                throw new IllegalStateException("No upgrade from quiz file version " + v);
            }
            upgraded = upgrade.apply(upgraded);
            readers.add(v + 1);
        }
        try {
            return new Reading(Status.SUPPORTED, version, readers, readCurrent(upgraded), null);
        } catch (IllegalArgumentException | ClassCastException malformed) {
            return new Reading(Status.INVALID, version, readers, null, malformed.getMessage());
        }
    }

    /** The current version's document as a quiz; a value of the wrong shape is {@link IllegalArgumentException}. */
    static QuizFile readCurrent(Map<String, ?> document) {
        Map<String, ?> quiz = map(document.get("quiz"), "quiz");
        String kind = text(quiz.get("kind"), "quiz.kind");
        if (!QbContent.KIND_QUIZ.equals(kind) && !QbContent.KIND_SURVEY.equals(kind)) {
            throw new IllegalArgumentException("quiz.kind must be QUIZ or SURVEY");
        }
        List<QuizFile.Material> materials = new ArrayList<>();
        int m = 0;
        for (Map<String, ?> material : maps(document.get("materials"), "materials")) {
            materials.add(material(material, "materials[" + m++ + "]"));
        }
        List<QuizFile.Question> questions = new ArrayList<>();
        int q = 0;
        for (Map<String, ?> question : maps(document.get("questions"), "questions")) {
            String at = "questions[" + q++ + "]";
            List<QuizFile.Option> options = new ArrayList<>();
            int o = 0;
            for (Map<String, ?> option : maps(question.get("options"), at + ".options")) {
                String optionAt = at + ".options[" + o++ + "]";
                Object correct = option.get("correct");
                if (correct != null && !(correct instanceof Boolean)) {
                    throw new IllegalArgumentException(optionAt + ".correct must be true or false");
                }
                options.add(new QuizFile.Option(text(option.get("text"), optionAt + ".text"),
                    text(option.get("image"), optionAt + ".image"), Boolean.TRUE.equals(correct)));
            }
            questions.add(new QuizFile.Question(text(question.get("stem"), at + ".stem"),
                text(question.get("image"), at + ".image"), whole(question.get("points"), at + ".points"),
                text(question.get("selection"), at + ".selection"), options,
                text(question.get("difficulty"), at + ".difficulty"),
                text(question.get("explanation"), at + ".explanation"), text(question.get("group"), at + ".group"),
                Boolean.TRUE.equals(flag(question.get("aiUnconfirmed"), at + ".aiUnconfirmed"))));
        }
        // QB0 (version 5): the groups of the questions, in their order.
        List<QuizFile.Group> groups = new ArrayList<>();
        int g = 0;
        for (Map<String, ?> group : maps(document.get("groups"), "groups")) {
            String at = "groups[" + g++ + "]";
            groups.add(new QuizFile.Group(text(group.get("id"), at + ".id"), text(group.get("name"), at + ".name")));
        }
        Map<String, QuizFile.FileEntry> files = new LinkedHashMap<>();
        Object listed = document.get("files");
        if (listed != null) {
            for (Map.Entry<String, ?> entry : map(listed, "files").entrySet()) {
                String at = "files." + entry.getKey();
                Map<String, ?> file = map(entry.getValue(), at);
                Integer size = whole(file.get("size"), at + ".size");
                files.put(entry.getKey(), new QuizFile.FileEntry(text(file.get("name"), at + ".name"),
                    text(file.get("type"), at + ".type"), size == null ? -1 : size));
            }
        }
        Map<String, QuizFile.Language> translations = new LinkedHashMap<>();
        Object given = document.get("translations");
        if (given != null) {
            for (Map.Entry<String, ?> entry : map(given, "translations").entrySet()) {
                String at = "translations." + entry.getKey();
                Map<String, ?> language = map(entry.getValue(), at);
                List<QuizFile.NumberedMaterial> own = new ArrayList<>();
                int n = 0;
                for (Map<String, ?> material : maps(language.get("materials"), at + ".materials")) {
                    String materialAt = at + ".materials[" + n++ + "]";
                    Integer no = whole(material.get("no"), materialAt + ".no");
                    if (no == null) {
                        throw new IllegalArgumentException(materialAt + ".no must be a whole number");
                    }
                    own.add(new QuizFile.NumberedMaterial(no, material(material, materialAt)));
                }
                translations.put(entry.getKey(), new QuizFile.Language(texts(language.get("texts"), at + ".texts"),
                    texts(language.get("images"), at + ".images"), own,
                    texts(language.get("hashes"), at + ".hashes")));
            }
        }
        return new QuizFile(kind, text(quiz.get("title"), "quiz.title"), text(quiz.get("intro"), "quiz.intro"),
            text(quiz.get("cover"), "quiz.cover"), whole(quiz.get("timeLimitSec"), "quiz.timeLimitSec"), materials,
            questions, files, text(quiz.get("language"), "quiz.language"), translations,
            products(document.get("products")), flag(quiz.get("shuffleQuestions"), "quiz.shuffleQuestions"),
            groups);
    }

    /** F-S7: an optional true or false. */
    private static Boolean flag(Object value, String at) {
        if (value != null && !(value instanceof Boolean)) {
            throw new IllegalArgumentException(at + " must be true or false");
        }
        return (Boolean) value;
    }

    private static QuizFile.Products products(Object value) {
        if (value == null) {
            return QuizFile.Products.NONE;
        }
        Map<String, ?> products = map(value, "products");
        List<QuizFile.ProductRef> quiz = new ArrayList<>();
        int i = 0;
        for (Map<String, ?> ref : maps(products.get("quiz"), "products.quiz")) {
            quiz.add(productRef(ref, "products.quiz[" + i++ + "]"));
        }
        List<QuizFile.QuestionProduct> questions = new ArrayList<>();
        i = 0;
        for (Map<String, ?> link : maps(products.get("questions"), "products.questions")) {
            String at = "products.questions[" + i++ + "]";
            Integer no = whole(link.get("no"), at + ".no");
            if (no == null) {
                throw new IllegalArgumentException(at + ".no must be a whole number");
            }
            questions.add(new QuizFile.QuestionProduct(no, productRef(map(link.get("product"), at + ".product"),
                at + ".product")));
        }
        return new QuizFile.Products(quiz, questions);
    }

    private static QuizFile.ProductRef productRef(Map<String, ?> ref, String at) {
        String code = text(ref.get("code"), at + ".code");
        String productId = text(ref.get("productId"), at + ".productId");
        if (code == null && productId == null) {
            throw new IllegalArgumentException(at + " names a product by its code or its productId");
        }
        return new QuizFile.ProductRef(code, productId);
    }

    private static QuizFile.Material material(Map<String, ?> material, String at) {
        List<QuizFile.Image> images = new ArrayList<>();
        int i = 0;
        for (Map<String, ?> image : maps(material.get("images"), at + ".images")) {
            String imageAt = at + ".images[" + i++ + "]";
            images.add(new QuizFile.Image(text(image.get("image"), imageAt + ".image"),
                text(image.get("caption"), imageAt + ".caption")));
        }
        Object watch = material.get("watchToAnswer");
        if (watch != null && !(watch instanceof Boolean)) {
            throw new IllegalArgumentException(at + ".watchToAnswer must be true or false");
        }
        Object vertical = material.get("vertical");
        if (vertical != null && !(vertical instanceof Boolean)) {
            throw new IllegalArgumentException(at + ".vertical must be true or false");
        }
        return new QuizFile.Material(text(material.get("kind"), at + ".kind"),
            text(material.get("title"), at + ".title"), text(material.get("description"), at + ".description"),
            text(material.get("body"), at + ".body"), text(material.get("url"), at + ".url"),
            text(material.get("pdf"), at + ".pdf"), text(material.get("audio"), at + ".audio"), images,
            Boolean.TRUE.equals(watch), whole(material.get("durationSec"), at + ".durationSec"),
            Boolean.TRUE.equals(vertical));
    }

    /** An object of texts by key (blank ones left out); none when absent. */
    private static Map<String, String> texts(Object value, String at) {
        Map<String, String> texts = new LinkedHashMap<>();
        if (value == null) {
            return texts;
        }
        for (Map.Entry<String, ?> entry : map(value, at).entrySet()) {
            String text = text(entry.getValue(), at + "." + entry.getKey());
            if (text != null) {
                texts.put(entry.getKey(), text);
            }
        }
        return texts;
    }

    @SuppressWarnings("unchecked")
    private static Map<String, ?> map(Object value, String at) {
        if (value instanceof Map<?, ?> map) {
            return (Map<String, ?>) map;
        }
        throw new IllegalArgumentException(at + " must be an object");
    }

    private static List<Map<String, ?>> maps(Object value, String at) {
        if (value == null) {
            return List.of();
        }
        if (!(value instanceof List<?> list)) {
            throw new IllegalArgumentException(at + " must be a list");
        }
        List<Map<String, ?>> maps = new ArrayList<>();
        for (int i = 0; i < list.size(); i++) {
            maps.add(map(list.get(i), at + "[" + i + "]"));
        }
        return maps;
    }

    /** Text as editing keeps it: blank is none ({@code QuizEditing.text}). */
    private static String text(Object value, String at) {
        if (value == null || value instanceof String) {
            String text = (String) value;
            return text == null || text.isBlank() ? null : text;
        }
        throw new IllegalArgumentException(at + " must be text");
    }

    private static Integer whole(Object value, String at) {
        if (value == null) {
            return null;
        }
        if (value instanceof Number n && n.doubleValue() == n.longValue() && n.longValue() >= Integer.MIN_VALUE
            && n.longValue() <= Integer.MAX_VALUE) {
            return n.intValue();
        }
        throw new IllegalArgumentException(at + " must be a whole number");
    }
}
