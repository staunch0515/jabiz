package com.jabiz.quizbuks.content;

import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

import java.util.Map;
import java.util.TreeMap;

/**
 * The one way to take a text in the reader's language (the three languages, package 1, 2026-12-14): the translation
 * into the reader's language when there is one, else the text in its author's original language; never a fixed order
 * of languages. The same as the database's {@code qb_text} (migration V176) and the apps' {@code qb/text.ts}: change
 * the three together. Pure Java.
 */
public final class QbTexts {

    /**
     * The language the platform writes its own texts in (its templates' maps, written by the requester in Chinese, the
     * first-launch configuration's): their original when a map of the platform is not translated into the reader's
     * language (the three languages, package 3). Templates write it as {@code 'zh'} beside a reference to this.
     */
    public static final String PLATFORM_ORIGINAL = "zh";

    /**
     * The language the legal texts govern in where the reader's is missing: English, noted, the confirmed exception
     * to the one rule (board ㊺; the apps' {@code LEGAL_ORIGINAL}).
     */
    public static final String LEGAL_ORIGINAL = "en";

    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final TypeReference<Map<String, Object>> OBJECT = new TypeReference<>() {};

    private QbTexts() {}

    /**
     * A field of a publication, a card or a Sponsor's texts in {@code reader}'s language: its translation
     * ({@code translations}: {language: {field: text}} or {language: {field: {text, hash}}}, as JSON or parsed), else
     * {@code original} (the field itself, written in the author's language). With no {@code field} the translations
     * are kept without their original, {language: text} (package 2's names, {@link NameTranslations}; V178).
     */
    public static String in(Object translations, String field, String reader, Object original) {
        Map<String, Object> all = object(translations);
        if (field == null) {
            String text = reader == null ? null : written(all.get(reader));
            return text != null ? text : original == null ? null : original.toString();
        }
        if (reader != null && all.get(reader) instanceof Map<?, ?> texts) {
            Object text = texts.get(field);
            if (text instanceof Map<?, ?> withHash) {
                text = withHash.get("text");
            }
            if (text != null && !text.toString().isBlank()) {
                return text.toString();
            }
        }
        return original == null ? null : original.toString();
    }

    /**
     * A text in several languages ({language: text}, as JSON or parsed) in {@code reader}'s language: the reader's,
     * else the author's ({@code author}, when known), else, the author's language unknown, the first written in the
     * order of the languages' codes; null when none is written.
     */
    public static String in(Object texts, String reader, String author) {
        Map<String, Object> all = object(texts);
        for (String language : new String[] {reader, author}) {
            String text = language == null ? null : written(all.get(language));
            if (text != null) {
                return text;
            }
        }
        for (Object value : new TreeMap<>(all).values()) {
            String text = written(value);
            if (text != null) {
                return text;
            }
        }
        return null;
    }

    private static String written(Object value) {
        return value instanceof String text && !text.isBlank() ? text : null;
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> object(Object value) {
        if (value instanceof Map<?, ?> map) {
            return (Map<String, Object>) map;
        }
        if (value == null || value.toString().isBlank()) {
            return Map.of();
        }
        try {
            Map<String, Object> parsed = JSON.readValue(value.toString(), OBJECT);
            return parsed == null ? Map.of() : parsed;
        } catch (RuntimeException notAnObject) {
            return Map.of();
        }
    }
}
