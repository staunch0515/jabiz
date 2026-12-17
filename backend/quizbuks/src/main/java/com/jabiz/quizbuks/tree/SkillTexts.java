package com.jabiz.quizbuks.tree;

import com.jabiz.entity.Violation;
import com.jabiz.quizbuks.content.ContentLanguages;
import com.jabiz.quizbuks.content.QbContent;
import com.jabiz.quizbuks.publishing.PublicationLanguages;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * The texts of a Sponsor's map and achievements in the Sponsor's language and their translations (boards S13t and
 * S13bt, canvas 1797405637-bf39): the original is written in the Sponsor's language ({@code QbSponsor.language}), never
 * in the page's; each translation records the hash of the original it was made from
 * ({@link ContentLanguages#sourceHash}), as a quiz's do ({@code TextTranslations}).
 *
 * <p>A row keeps two things: its translations with their hashes ({@code translations}, stored as a publication's,
 * {@code {language: {field: {text, hash}}}}), which the editor reads, and the texts Takers read ({@code name},
 * {@code description}, a node's {@code certificateNames}: {@code I18nText}), which hold the original and only the
 * translations made from the present original. A translation whose original changed is kept for the Sponsor to look
 * at, while Takers of that language see the original, as they do where there is none ({@code qb_text}).
 *
 * <p>The rules of a save are {@link #row}'s. Pure Java.
 */
public final class SkillTexts {

    public static final String NAME = "name";
    public static final String DESCRIPTION = "description";
    /** A node's name on its certificate (none: the node's name). */
    public static final String CERTIFICATE = "certificate";
    public static final List<String> FIELDS = List.of(NAME, DESCRIPTION, CERTIFICATE);

    public static final String LANGUAGE_INVALID = "QB_SKILL_TEXT_LANGUAGE";
    public static final String FIELD_INVALID = "QB_SKILL_TEXT_FIELD";
    public static final String TOO_LONG = "QB_SKILL_TEXT_TOO_LONG";
    public static final String NO_SOURCE = "QB_SKILL_TEXT_NO_SOURCE";

    /** The language of a Sponsor with none recorded (from before Q119h): Japanese, as their products' pages. */
    public static final String FALLBACK_LANGUAGE = "ja";

    /** The Sponsor's language: their recorded one, else {@link #FALLBACK_LANGUAGE}. */
    public static String base(Object sponsorLanguage) {
        String language = sponsorLanguage == null ? null : sponsorLanguage.toString().strip();
        return language != null && QbContent.LANGUAGES.contains(language) ? language : FALLBACK_LANGUAGE;
    }

    /** The longest text of a field. */
    public static int maxLength(String field) {
        return DESCRIPTION.equals(field) ? QbTrees.DESCRIPTION_LENGTH : QbTrees.NAME_LENGTH;
    }

    /** A text, stripped, or null when blank. */
    static String text(Object value) {
        return value == null || value.toString().isBlank() ? null : value.toString().strip();
    }

    /**
     * The language a field's original is in: the Sponsor's when the texts have one there, else (a row written before
     * S13t, in the page's language then) the first written in the order of the languages' codes, as Takers'
     * {@code qb_text} takes it when the author's is missing. None when there is no text.
     */
    public static String source(String base, Map<String, String> texts) {
        if (texts == null) {
            return null;
        }
        if (text(texts.get(base)) != null) {
            return base;
        }
        for (String language : new java.util.TreeSet<>(texts.keySet())) {
            if (text(texts.get(language)) != null) {
                return language;
            }
        }
        return null;
    }

    /** A field's original ({@link #source}); none when there is no text. */
    public static String original(String base, Map<String, String> texts) {
        String source = source(base, texts);
        return source == null ? null : text(texts.get(source));
    }

    /**
     * A translation given alone (the editor's translation view, the AI's adopted text): of the map (no node), a node
     * (its id, or a new node's key in the save) or, for an achievement, of the row saved (no node).
     */
    public record Translation(@jakarta.validation.constraints.Size(max = 64) String node,
        @jakarta.validation.constraints.NotBlank @jakarta.validation.constraints.Size(max = 2) String language,
        @jakarta.validation.constraints.NotBlank @jakarta.validation.constraints.Size(max = 16) String field,
        @jakarta.validation.constraints.Size(max = QbTrees.DESCRIPTION_LENGTH) String text) {}

    /**
     * A row after a save: what Takers read of each field ({@code I18nText}: the original and the translations made
     * from it; none for a field without original), the translations to store, and what refuses the translations given
     * alone.
     */
    public record Row(Map<String, Map<String, String>> shown, String translations, List<Violation> problems) {}

    /**
     * One row's save.
     * <ol>
     *   <li>The texts the row had (Takers' texts, {@code before}) that are not yet translations (written before S13t)
     *       become translations of the original they were written beside.</li>
     *   <li>A text of another language given with the original (a save of the whole map, a package's import) that
     *       differs from the translation kept becomes a translation of the present original; one equal to it, or left
     *       out, keeps the one kept.</li>
     *   <li>Each translation given alone is set (made from the present original, also when it is the same text again:
     *       "no change needed") or removed (blank); one refused is reported and left out.</li>
     *   <li>Translations of a field without original, or in its original's language, are dropped.</li>
     * </ol>
     *
     * @param given  by field, the texts saved ({@code I18nText}); every field of the row (null: no original)
     * @param before by field, what Takers read of the row before (none for a new row)
     * @param stored the translations the row had, as stored
     * @param alone  the translations given alone for this row
     * @param path   where a problem of a translation given alone is reported
     */
    public static Row row(String base, Map<String, Map<String, String>> given,
        Map<String, Map<String, String>> before, Object stored, List<Translation> alone, String path) {
        Map<String, Map<String, PublicationLanguages.Text>> out = copy(parse(stored));
        Map<String, String> sources = new LinkedHashMap<>();
        Map<String, String> originals = new LinkedHashMap<>();
        given.forEach((field, texts) -> {
            sources.put(field, source(base, texts));
            originals.put(field, original(base, texts));
        });
        before.forEach((field, texts) -> {
            String hash = ContentLanguages.sourceHash(original(base, texts));
            if (texts == null || hash == null) {
                return;
            }
            texts.forEach((language, value) -> {
                String text = text(value);
                if (text != null && QbContent.LANGUAGES.contains(language)
                    && !language.equals(sources.get(field))
                    && !out.getOrDefault(language, Map.of()).containsKey(field)) {
                    out.computeIfAbsent(language, l -> new LinkedHashMap<>())
                        .put(field, new PublicationLanguages.Text(text, hash));
                }
            });
        });
        given.forEach((field, texts) -> {
            String hash = ContentLanguages.sourceHash(originals.get(field));
            if (texts == null || hash == null) {
                return;
            }
            texts.forEach((language, value) -> {
                String text = text(value);
                if (text == null || language.equals(sources.get(field)) || !QbContent.LANGUAGES.contains(language)) {
                    return;
                }
                PublicationLanguages.Text old = out.getOrDefault(language, Map.of()).get(field);
                if (old == null || !text.equals(old.text())) {
                    out.computeIfAbsent(language, l -> new LinkedHashMap<>())
                        .put(field, new PublicationLanguages.Text(text, hash));
                }
            });
        });
        List<Violation> problems = new ArrayList<>();
        List<String> fields = List.copyOf(given.keySet());
        for (int i = 0; i < alone.size(); i++) {
            Translation translation = alone.get(i);
            String field = translation.field();
            List<Violation> refused = problems(path + "[" + i + "]", sources.get(field), translation.language(),
                field, translation.text(), fields, originals.get(field));
            problems.addAll(refused);
            if (!refused.isEmpty()) {
                continue;
            }
            String text = text(translation.text());
            if (text == null) {
                Map<String, PublicationLanguages.Text> texts = out.get(translation.language());
                if (texts != null) {
                    texts.remove(field);
                }
            } else {
                out.computeIfAbsent(translation.language(), l -> new LinkedHashMap<>())
                    .put(field, new PublicationLanguages.Text(text, ContentLanguages.sourceHash(originals.get(field))));
            }
        }
        Map<String, Map<String, PublicationLanguages.Text>> kept = new LinkedHashMap<>();
        out.forEach((language, texts) -> {
            Map<String, PublicationLanguages.Text> left = new LinkedHashMap<>();
            texts.forEach((field, text) -> {
                if (fields.contains(field) && originals.get(field) != null && !language.equals(sources.get(field))) {
                    left.put(field, text);
                }
            });
            if (!left.isEmpty()) {
                kept.put(language, left);
            }
        });
        Map<String, Map<String, String>> shown = new LinkedHashMap<>();
        for (String field : fields) {
            shown.put(field, shown(sources.get(field), originals.get(field), kept, field));
        }
        return new Row(shown, toJson(kept), List.copyOf(problems));
    }

    /**
     * What Takers read of a field: the original and the translations made from it. None when there is no original.
     */
    static Map<String, String> shown(String source, String original,
        Map<String, Map<String, PublicationLanguages.Text>> translations, String field) {
        if (original == null) {
            return null;
        }
        Map<String, String> out = new LinkedHashMap<>();
        out.put(source, original);
        String hash = ContentLanguages.sourceHash(original);
        translations.forEach((language, texts) -> {
            PublicationLanguages.Text text = texts.get(field);
            if (!language.equals(source) && text != null && text(text.text()) != null
                && Objects.equals(hash, text.hash())) {
                out.put(language, text(text.text()));
            }
        });
        return out;
    }

    /**
     * What a translation given alone is refused for: a language that is not another of the platform's than the
     * original's, a field the row does not take, a text longer than its field's, a field with no original.
     */
    static List<Violation> problems(String path, String source, String language, String field, String value,
        List<String> fields, String original) {
        List<Violation> problems = new ArrayList<>();
        if (language == null || language.equals(source) || !QbContent.LANGUAGES.contains(language)) {
            problems.add(new Violation(path + ".language", LANGUAGE_INVALID, "Not another language of the platform: "
                + language, Map.of("language", String.valueOf(language))));
        }
        if (!fields.contains(field)) {
            problems.add(new Violation(path + ".field", FIELD_INVALID, "Not a text of this: " + field,
                Map.of("field", String.valueOf(field))));
            return problems;
        }
        String text = text(value);
        if (text != null && text.length() > maxLength(field)) {
            problems.add(new Violation(path + ".text", TOO_LONG, "The translation is " + text.length()
                + " characters, more than " + maxLength(field), Map.of("length", text.length(),
                "max", maxLength(field))));
        }
        if (text != null && original == null) {
            problems.add(new Violation(path + ".field", NO_SOURCE, "There is no original to translate",
                Map.of("field", field)));
        }
        return problems;
    }

    /** The stored translations (none: empty). */
    public static Map<String, Map<String, PublicationLanguages.Text>> parse(Object stored) {
        return PublicationLanguages.parse(stored);
    }

    /** The translations to store (none: null). */
    public static String toJson(Map<String, Map<String, PublicationLanguages.Text>> translations) {
        return PublicationLanguages.toJson(translations);
    }

    private static Map<String, Map<String, PublicationLanguages.Text>> copy(
        Map<String, Map<String, PublicationLanguages.Text>> kept) {
        Map<String, Map<String, PublicationLanguages.Text>> out = new LinkedHashMap<>();
        kept.forEach((language, texts) -> out.put(language, new LinkedHashMap<>(texts)));
        return out;
    }

    private SkillTexts() {}
}
