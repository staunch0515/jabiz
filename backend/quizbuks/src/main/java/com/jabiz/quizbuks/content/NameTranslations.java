package com.jabiz.quizbuks.content;

import com.jabiz.entity.Violation;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * A short text written by a person in the other languages (three languages, package 2), pure Java: an operator's
 * name, a benefit's name, and the copies an archive keeps of a card's translations. Stored as {@code {language:
 * text}} (the shape of the platform's {@code I18nText}), without the text's own language, which stays in its column;
 * no AI and no hash: nobody but the writer fills these, and a copy is frozen as it was.
 */
public final class NameTranslations {

    /** A language that is not one of the platform's, or the text's own. */
    public static final String LANGUAGE_INVALID = "QB_NAME_TRANSLATION_LANGUAGE";
    /** A translation longer than the text's limit. */
    public static final String TOO_LONG = "QB_NAME_TRANSLATION_TOO_LONG";

    private static final JsonMapper JSON = JsonMapper.builder().build();

    /** The stored translations, empty when none or unreadable. */
    public static Map<String, String> parse(Object stored) {
        if (!(stored instanceof String text) || text.isBlank()) {
            return Map.of();
        }
        try {
            Map<String, Object> raw = JSON.readValue(text, new TypeReference<Map<String, Object>>() {});
            Map<String, String> out = new LinkedHashMap<>();
            raw.forEach((language, value) -> {
                if (value instanceof String s && !s.isBlank()) {
                    out.put(language, s);
                }
            });
            return out;
        } catch (RuntimeException e) {
            return Map.of();
        }
    }

    /**
     * The translations to store, in the platform's order, blank ones dropped; null when none is left (a column with
     * nothing in it, as before package 2).
     */
    public static String toJson(Map<String, String> translations, String language) {
        if (translations == null) {
            return null;
        }
        Map<String, String> out = new LinkedHashMap<>();
        for (String other : QbContent.LANGUAGES) {
            String text = translations.get(other);
            if (!other.equals(language) && text != null && !text.isBlank()) {
                out.put(other, text.strip());
            }
        }
        return out.isEmpty() ? null : JSON.writeValueAsString(out);
    }

    /** Problems with translations given for {@code field}, the text in {@code language} limited to {@code max}. */
    public static List<Violation> problems(String field, String language, Map<String, String> translations,
        int max) {
        List<Violation> problems = new ArrayList<>();
        if (translations == null) {
            return problems;
        }
        translations.forEach((other, text) -> {
            if (!QbContent.LANGUAGES.contains(other) || other.equals(language)) {
                problems.add(new Violation(field + "." + other, LANGUAGE_INVALID, "Not another language of the text: "
                    + other, Map.of("language", String.valueOf(other))));
            } else if (text != null && text.strip().codePointCount(0, text.strip().length()) > max) {
                problems.add(new Violation(field + "." + other, TOO_LONG, "The text in " + other + " is longer than "
                    + max + " characters", Map.of("language", other, "max", max)));
            }
        });
        return problems;
    }

    /**
     * The copy an archive keeps of one field of a card's translations ({@code {language: {field: text}}}, Q73b): what
     * the Taker was shown in each language when the prize was won.
     */
    @SuppressWarnings("unchecked")
    public static String fromCard(Object cardTranslations, String field) {
        Map<String, Object> all;
        if (cardTranslations instanceof Map<?, ?> map) {
            all = (Map<String, Object>) map;
        } else if (cardTranslations instanceof String text && !text.isBlank()) {
            try {
                all = JSON.readValue(text, new TypeReference<Map<String, Object>>() {});
            } catch (RuntimeException e) {
                return null;
            }
        } else {
            return null;
        }
        Map<String, String> out = new LinkedHashMap<>();
        for (String language : QbContent.LANGUAGES) {
            if (all.get(language) instanceof Map<?, ?> texts && texts.get(field) instanceof String s && !s.isBlank()) {
                out.put(language, s);
            }
        }
        return out.isEmpty() ? null : JSON.writeValueAsString(out);
    }

    private NameTranslations() {}
}
