package com.jabiz.quizbuks.identity;

import com.jabiz.entity.Violation;
import com.jabiz.quizbuks.content.ContentLanguages;
import com.jabiz.quizbuks.content.QbContent;
import com.jabiz.quizbuks.content.QbTexts;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * A Sponsor's company or brand in three languages (three languages, package 2; boards S33i, S5bi), pure Java.
 *
 * <p>The name the Sponsor wrote ({@code company}, "你填的") is the original, in {@code companyLanguage}. Each of the
 * other two languages has at most one row, stored as the introduction's translations are ({@code {language: {company:
 * {text, hash, origin, confirmed}}}}): the text, the hash of the original it translates
 * ({@link ContentLanguages#sourceHash}), who wrote it ({@value #AI}: the AI, {@value #SPONSOR}: the Sponsor) and, for
 * an AI row, whether the Sponsor ticked "已确认". What a row shows ({@link #state}): "AI", "AI" ticked, "你改过", or
 * "原文改过" when it is not an unticked AI row and translates an older original. "名字不翻译" ({@code untranslated})
 * leaves no rows: every language shows the original.
 *
 * <p>The rules of a save ({@link #merge}): a row given as stored stays (its box as given); a different text is the
 * Sponsor's own; an empty one is left for the AI. When the original changes, the rows still marked AI and not ticked
 * are dropped for the AI to fill again; rows the Sponsor wrote or ticked stay, out of date, never changed for them.
 * Which rows are the AI's is never taken from the page: only {@link #fill} (the AI's job) writes one.
 */
public final class CompanyNames {

    /** The field of a row, as the introduction's is {@code intro}. */
    public static final String FIELD = "company";
    public static final String AI = "AI";
    public static final String SPONSOR = "SPONSOR";
    /** A row longer than the company's limit. */
    public static final String TOO_LONG = "QB_COMPANY_NAME_TOO_LONG";
    /** A language that is not one of the other two. */
    public static final String LANGUAGE_INVALID = "QB_COMPANY_NAME_LANGUAGE";

    /** What a row shows beside it. */
    public enum State { AI, CONFIRMED, EDITED, SOURCE_CHANGED }

    /** A stored row. */
    public record Row(String text, String hash, String origin, boolean confirmed) {}

    /**
     * What the page gives for a language: the text as shown, and whether its box is ticked ("已确认" on an AI row, and
     * on a row whose original changed: still right for the present one).
     */
    public record Given(String text, Boolean confirmed) {}

    /** The names as stored on the onboarding (or its change). */
    public record Stored(String language, String translations, Boolean untranslated) {

        /** Whether anything is stored (rows written before the three languages have none). */
        public boolean any() {
            return language != null || translations != null || untranslated != null;
        }
    }

    /** A save's outcome: the rows to store, and the languages left for the AI. */
    public record Merged(Map<String, Row> rows, List<String> toFill) {}

    private static final JsonMapper JSON = JsonMapper.builder().build();

    /** The language of the original: as stored, else the onboarding's main language, else Chinese. */
    public static String language(Object stored, Object mainLanguage) {
        if (stored != null && QbContent.LANGUAGES.contains(stored.toString())) {
            return stored.toString();
        }
        if (mainLanguage != null && QbContent.LANGUAGES.contains(mainLanguage.toString())) {
            return mainLanguage.toString();
        }
        return "zh";
    }

    /** The languages other than the original's, in the platform's order. */
    public static List<String> others(String language) {
        return QbContent.LANGUAGES.stream().filter(l -> !l.equals(language)).toList();
    }

    public static Map<String, Row> parse(Object json) {
        Map<String, Row> rows = new LinkedHashMap<>();
        if (json == null || json.toString().isBlank()) {
            return rows;
        }
        Map<String, Map<String, Map<String, Object>>> stored = JSON.readValue(json.toString(),
            new TypeReference<Map<String, Map<String, Map<String, Object>>>>() {});
        stored.forEach((language, fields) -> {
            Map<String, Object> row = fields == null ? null : fields.get(FIELD);
            if (row != null && row.get("text") != null) {
                rows.put(language, new Row(row.get("text").toString(), row.get("hash") == null ? null
                    : row.get("hash").toString(), AI.equals(row.get("origin")) ? AI : SPONSOR,
                    Boolean.TRUE.equals(row.get("confirmed"))));
            }
        });
        return rows;
    }

    /** As stored; null when there are no rows. Keys in the platform's order, so that equal rows store equal text. */
    public static String toJson(Map<String, Row> rows) {
        if (rows == null || rows.isEmpty()) {
            return null;
        }
        Map<String, Map<String, Map<String, Object>>> out = new LinkedHashMap<>();
        for (String language : QbContent.LANGUAGES) {
            Row row = rows.get(language);
            if (row == null) {
                continue;
            }
            Map<String, Object> fields = new LinkedHashMap<>();
            fields.put("text", row.text());
            fields.put("hash", row.hash());
            fields.put("origin", row.origin());
            if (row.confirmed()) {
                fields.put("confirmed", true);
            }
            out.put(language, Map.of(FIELD, fields));
        }
        return JSON.writeValueAsString(out);
    }

    /** What a row shows, beside the present original. */
    public static State state(Row row, String source) {
        boolean current = source != null && ContentLanguages.sourceHash(source).equals(row.hash());
        if (AI.equals(row.origin()) && !row.confirmed()) {
            return State.AI;
        }
        if (!current) {
            return State.SOURCE_CHANGED;
        }
        return AI.equals(row.origin()) ? State.CONFIRMED : State.EDITED;
    }

    /**
     * The rows after a save of {@code source} in {@code language}: the given ones ({@code null}: none given, the stored
     * ones kept) merged into the stored ones, by the rules above. None at all when the name is not translated.
     */
    public static Merged merge(String source, String language, boolean untranslated, Map<String, Given> given,
        Map<String, Row> stored) {
        if (untranslated || source == null || source.isBlank()) {
            return new Merged(Map.of(), List.of());
        }
        String hash = ContentLanguages.sourceHash(source.strip());
        Map<String, Row> rows = new LinkedHashMap<>();
        List<String> toFill = new ArrayList<>();
        for (String other : others(language)) {
            Row before = stored.get(other);
            Given asGiven = given == null ? null : given.get(other);
            Row after;
            if (asGiven == null) {
                after = before;
            } else if (asGiven.text() == null || asGiven.text().isBlank()) {
                after = null;
            } else if (before != null && asGiven.text().strip().equals(before.text())) {
                boolean ticked = Boolean.TRUE.equals(asGiven.confirmed());
                boolean current = hash.equals(before.hash());
                if (!current && ticked && !(AI.equals(before.origin()) && !before.confirmed())) {
                    // Still right for the present original: no longer "原文改过".
                    after = new Row(before.text(), hash, before.origin(), AI.equals(before.origin()));
                } else {
                    after = AI.equals(before.origin())
                        ? new Row(before.text(), before.hash(), AI, ticked) : before;
                }
            } else {
                after = new Row(asGiven.text().strip(), hash, SPONSOR, false);
            }
            // The AI fills again what is still its own and unticked, once the original changed.
            if (after != null && AI.equals(after.origin()) && !after.confirmed() && !hash.equals(after.hash())) {
                after = null;
            }
            if (after == null) {
                toFill.add(other);
            } else {
                rows.put(other, after);
            }
        }
        return new Merged(rows, toFill);
    }

    /** What a save is refused for: a language not one of the other two, a row longer than the company's limit. */
    public static List<Violation> problems(String language, Map<String, Given> given, int maxLength) {
        List<Violation> problems = new ArrayList<>();
        if (given == null) {
            return problems;
        }
        List<String> others = others(language);
        given.forEach((other, row) -> {
            if (!others.contains(other)) {
                problems.add(new Violation("companyNames." + other, LANGUAGE_INVALID, "Not one of the other "
                    + "languages of the name: " + other, Map.of("language", String.valueOf(other))));
            } else if (row != null && row.text() != null
                && row.text().strip().codePointCount(0, row.text().strip().length()) > maxLength) {
                problems.add(new Violation("companyNames." + other, TOO_LONG, "The name in " + other + " is longer "
                    + "than " + maxLength + " characters", Map.of("language", other, "max", maxLength)));
            }
        });
        return problems;
    }

    /**
     * The rows with the AI's {@code text} for {@code language}, made from the original whose hash is {@code hash};
     * null when it no longer applies: the name is not translated, the original changed, the language is the
     * original's, or the language has a row already (the Sponsor's, or the AI's of this original).
     */
    public static Map<String, Row> fill(Map<String, Row> rows, String source, String sourceLanguage,
        boolean untranslated, String language, String text, String hash, int maxLength) {
        if (untranslated || source == null || text == null || text.isBlank() || language.equals(sourceLanguage)
            || !others(sourceLanguage).contains(language) || rows.containsKey(language)
            || !ContentLanguages.sourceHash(source.strip()).equals(hash)
            || text.strip().codePointCount(0, text.strip().length()) > maxLength) {
            return null;
        }
        Map<String, Row> out = new LinkedHashMap<>(rows);
        out.put(language, new Row(text.strip(), hash, AI, false));
        return out;
    }

    /**
     * The rows of names written by whoever sets the Sponsor up (the first launch's package): each the Sponsor's own, of
     * the original {@code source}; null when there is none.
     */
    public static String written(String source, String language, Map<String, String> others) {
        if (source == null || others == null) {
            return null;
        }
        Map<String, Row> rows = new LinkedHashMap<>();
        String hash = ContentLanguages.sourceHash(source.strip());
        others.forEach((other, text) -> {
            if (!other.equals(language) && QbContent.LANGUAGES.contains(other) && text != null && !text.isBlank()) {
                rows.put(other, new Row(text.strip(), hash, SPONSOR, false));
            }
        });
        return toJson(rows);
    }

    /**
     * The company as a reader of {@code reader} sees it, the same as the templates' {@code CASE WHEN
     * companyUntranslated ... ELSE qb_text(companyTranslations, 'company', ...)}: the original when "名字不翻译", else its
     * row in the reader's language, else the original (through {@link QbTexts}, the one outlet).
     */
    public static String shown(Object company, Object translations, Object untranslated, String reader) {
        if (company == null) {
            return null;
        }
        if (Boolean.TRUE.equals(untranslated) || "true".equals(String.valueOf(untranslated))) {
            return company.toString();
        }
        return QbTexts.in(translations, FIELD, reader, company);
    }

    private CompanyNames() {}
}
