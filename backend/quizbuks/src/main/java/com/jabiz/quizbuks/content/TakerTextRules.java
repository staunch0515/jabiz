package com.jabiz.quizbuks.content;

import com.jabiz.entity.EntityDefinition;
import com.jabiz.entity.FieldDefinition;
import com.jabiz.entity.i18n.I18nText;
import com.jabiz.quizbuks.publishing.PublicationLanguages;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The three languages, package 4: what a template a Taker reads may not do with texts in several languages (the rule
 * of package 1, {@code docs/quizbuks/plans/impl/LANG-1-one-rule.md}): a shown text is in the reader's language only
 * through {@code qb_text(…, :__language, …)} (V176), never by picking a language itself or by a language the request
 * passes. Read by {@link TakerTextCheck} (startup and {@code platformCheck}). Pure Java; a lexical reading of the SQL,
 * not a parser: comments and string literals are blanked, then each reference to a field is placed by the nearest
 * keyword around it.
 *
 * <p>The codes:
 * <ul>
 *   <li>{@code PICK}: a value in several languages (an {@code I18nText} field, a {@code translations} or
 *       {@code *Translations} field) is opened in a shown column ({@code ->}, {@code ->>}, {@code #>>},
 *       {@code jsonb_each_text}, …) outside {@code qb_text}. Opening it in a condition (search, the feed's filter) is
 *       allowed.</li>
 *   <li>{@code WHOLE}: such a value is a shown column whole, outside {@code qb_text}; allowed for an {@code I18nText}
 *       field that requires every language (topics, countries, shared videos: any pick is the reader's text), and
 *       when handed on unchanged from a {@code WITH} part or a derived table.</li>
 *   <li>{@code ORIGINAL}: a text that has translations (a publication's or card's {@link #TRANSLATED} fields, a
 *       Sponsor page's headline, {@code x} beside {@code xTranslations}) is shown as it is, outside {@code qb_text}.
 *       Handing it on unchanged from a {@code WITH} part or a derived table is allowed (the outer query then shows
 *       it; this check does not follow it there).</li>
 *   <li>{@code LANGUAGE_PARAM}: the template reads a language the request passes ({@link #LANGUAGE_PARAMS}). Old
 *       clients may still send one: {@code CAST(:x AS text) IS [NOT] NULL} is allowed, as it reads no value.</li>
 * </ul>
 */
public final class TakerTextRules {

    /** Problem codes. */
    public static final String PICK = "PICK";
    public static final String ORIGINAL = "ORIGINAL";
    public static final String LANGUAGE_PARAM = "LANGUAGE_PARAM";
    public static final String WHOLE = "WHOLE";

    /** The templates a Taker (or anyone, publicly) reads: their ids start so. */
    public static final List<String> TAKER_PREFIXES = List.of("qb.app.", "qb.public.", "qb.me.");

    /** The parameters that are a language the request chose; the request's language is the platform's :__language. */
    public static final Set<String> LANGUAGE_PARAMS = Set.of("language", "languages", "lang", "langs", "locale",
        "uiLanguage", "shownLanguages", "contentLanguages");

    /**
     * The fields of an entity with a {@code translations} field that are its originals: the publication's texts
     * ({@link PublicationLanguages#FIELDS}), the card's copies of the version's title and lead, a Sponsor page's
     * headline and a product's name and description.
     */
    public static final Set<String> TRANSLATED;

    static {
        Set<String> translated = new LinkedHashSet<>(PublicationLanguages.FIELDS);
        translated.add(PublicationLanguages.QUIZ_TITLE);
        translated.add(PublicationLanguages.INTRO_LEAD);
        translated.add("headline");
        translated.add("description");
        TRANSLATED = Set.copyOf(translated);
    }

    /** One problem: the template, the column (its alias, else the field), the code, the field and the line. */
    public record Finding(String templateId, String column, String code, String field, int line, String message) {

        /** What an exception names: everything but the line, which moves. */
        public String key() {
            return templateId + " | " + column + " | " + code + " | " + field;
        }
    }

    private static final Pattern REFERENCE = Pattern.compile("\\{\\{([A-Za-z0-9_]+)\\.([A-Za-z0-9_]+)}}");
    private static final Pattern PARAM = Pattern.compile("(?<![:\\w]):([A-Za-z_][A-Za-z0-9_]*)");
    private static final Pattern CAST_END = Pattern.compile("(?i)AS\\s+[A-Za-z_]+\\s*\\)");
    private static final Pattern NULL_TEST = Pattern.compile(
        "(?i)(\\s+AS\\s+[A-Za-z_]+(\\s*\\[\\s*])?\\s*\\))?(::[A-Za-z_]+)?\\s+IS\\s+(NOT\\s+)?NULL\\b");
    private static final Pattern WORD = Pattern.compile("[A-Za-z_][A-Za-z0-9_]*");
    private static final Set<String> FILTER_WORDS = Set.of("WHERE", "ON", "HAVING", "WHEN", "AND", "OR", "NOT",
        "ORDER", "GROUP", "BY", "PARTITION", "USING", "EXISTS", "IN", "ANY", "ALL", "LIKE", "ILIKE", "IS");
    private static final Set<String> PICKING_FUNCTIONS = Set.of("jsonb_each_text", "jsonb_each", "json_each_text",
        "json_each", "jsonb_extract_path", "jsonb_extract_path_text", "json_extract_path", "json_extract_path_text",
        "jsonb_object_keys");
    private static final Set<String> DERIVED_OPENERS = Set.of("AS", "MATERIALIZED", "FROM", "JOIN", "LATERAL");

    private final Map<String, Set<String>> multilingual = new HashMap<>();
    private final Map<String, Set<String>> originals = new HashMap<>();
    private final Map<String, Set<String>> complete = new HashMap<>();

    /** The rules over these entities' fields. */
    public TakerTextRules(Collection<EntityDefinition> entities) {
        for (EntityDefinition entity : entities) {
            Set<String> multi = new LinkedHashSet<>();
            Set<String> orig = new LinkedHashSet<>();
            Set<String> all = new LinkedHashSet<>();
            for (FieldDefinition field : entity.fields.values()) {
                String name = field.name();
                if (I18nText.is(field.kind()) || name.equals("translations") || name.endsWith("Translations")) {
                    multi.add(name);
                }
                if (I18nText.is(field.kind()) && everyLanguage(field)) {
                    all.add(name);
                }
                if (name.endsWith("Translations")) {
                    String base = name.substring(0, name.length() - "Translations".length());
                    if (entity.fields.containsKey(base) && !I18nText.is(entity.fields.get(base).kind())) {
                        orig.add(base);
                    }
                }
            }
            if (entity.fields.containsKey("translations")) {
                for (String field : TRANSLATED) {
                    if (entity.fields.containsKey(field) && !I18nText.is(entity.fields.get(field).kind())) {
                        orig.add(field);
                    }
                }
            }
            multilingual.put(entity.name, Set.copyOf(multi));
            originals.put(entity.name, Set.copyOf(orig));
            complete.put(entity.name, Set.copyOf(all));
        }
    }

    /** Whether an I18nText field requires every language: shown whole, any app's pick gives the reader's text. */
    private static boolean everyLanguage(FieldDefinition field) {
        Object required = ((com.jabiz.entity.SemanticKind.Custom) field.kind()).params().get("requiredLanguages");
        return required instanceof Collection<?> languages
            && languages.containsAll(com.jabiz.i18n.PlatformLanguages.CODES);
    }

    /** Whether a template of that id is one a Taker reads. */
    public static boolean takerReads(String templateId) {
        return TAKER_PREFIXES.stream().anyMatch(templateId::startsWith);
    }

    /** Every problem in one template's SQL ({@code firstLine}: the file's line of the SQL's first line). */
    public List<Finding> check(String templateId, String sql, int firstLine) {
        String text = blank(sql);
        List<Finding> findings = new ArrayList<>();
        Matcher reference = REFERENCE.matcher(text);
        while (reference.find()) {
            String entity = reference.group(1);
            String field = reference.group(2);
            boolean multi = multilingual.getOrDefault(entity, Set.of()).contains(field);
            boolean original = originals.getOrDefault(entity, Set.of()).contains(field);
            if (!multi && !original) {
                continue;
            }
            Place place = place(text, reference.start(), reference.end());
            if (place.kind != Kind.DISPLAY) {
                continue;
            }
            int line = firstLine + lineOf(text, reference.start());
            String column = place.column != null ? place.column : entity + "." + field;
            if (multi && place.picked) {
                findings.add(new Finding(templateId, column, PICK, entity + "." + field, line, "line " + line + ": "
                    + entity + "." + field + " holds several languages and is opened here in a shown column; take "
                    + "the reader's text with qb_text(…, :__language, …) (V176) or pass the whole value to the app"));
            } else if (multi && !place.passedOn && !complete.getOrDefault(entity, Set.of()).contains(field)) {
                findings.add(new Finding(templateId, column, WHOLE, entity + "." + field, line, "line " + line + ": "
                    + entity + "." + field + " holds several languages and is shown whole; show the reader's text "
                    + "with qb_text(…, :__language, …) (V176)"));
            } else if (original && !multi && !place.passedOn) {
                findings.add(new Finding(templateId, column, ORIGINAL, entity + "." + field, line, "line " + line
                    + ": " + entity + "." + field + " has translations but is shown as written; show it through "
                    + "qb_text(translations, '" + field + "', :__language, " + field + ") (V176)"));
            }
        }
        Matcher param = PARAM.matcher(text);
        while (param.find()) {
            String name = param.group(1);
            if (!LANGUAGE_PARAMS.contains(name) || onlyNullChecked(text, param.start(), param.end())) {
                continue;
            }
            int line = firstLine + lineOf(text, param.start());
            findings.add(new Finding(templateId, ":" + name, LANGUAGE_PARAM, ":" + name, line, "line " + line + ": "
                + "the template reads the language the request passes (:" + name + "); the reader's language is the "
                + "platform's :__language (17zz61), the only one to show or filter by"));
        }
        return List.copyOf(findings);
    }

    private enum Kind { DISPLAY, FILTER, EXIT }

    private record Place(Kind kind, boolean picked, boolean passedOn, String column) {}

    /**
     * Where the reference at [start, end) stands: inside qb_text (EXIT), in a condition (FILTER) or in a select list
     * (DISPLAY); for DISPLAY, whether it is opened (a JSON operator after it or a picking function around it), whether
     * it is a bare item of a WITH part or a derived table, and the item's alias.
     */
    private static Place place(String text, int start, int end) {
        boolean picked = jsonOperatorAfter(text, end);
        int depth = 0;
        int exited = 0;
        int i = start - 1;
        while (i >= 0) {
            char c = text.charAt(i);
            if (c == ')') {
                depth++;
                i--;
            } else if (c == '(') {
                if (depth > 0) {
                    depth--;
                    i--;
                    continue;
                }
                String before = wordBefore(text, i);
                if (before.equalsIgnoreCase("qb_text")) {
                    return new Place(Kind.EXIT, false, false, null);
                }
                if (PICKING_FUNCTIONS.contains(before.toLowerCase(Locale.ROOT))) {
                    picked = true;
                }
                exited++;
                i--;
            } else if (depth == 0 && (Character.isLetter(c) || c == '_')) {
                int wordEnd = i + 1;
                while (i >= 0 && (Character.isLetterOrDigit(text.charAt(i)) || text.charAt(i) == '_')) {
                    i--;
                }
                String word = text.substring(i + 1, wordEnd).toUpperCase(Locale.ROOT);
                if (word.equals("SELECT")) {
                    String opener = openerOf(text, i);
                    if (opener.equals("IN") || opener.equals("EXISTS") || opener.equals("ANY")) {
                        return new Place(Kind.FILTER, false, false, null);
                    }
                    boolean passedOn = DERIVED_OPENERS.contains(opener) && !picked && bare(text, start, end);
                    return new Place(Kind.DISPLAY, picked, passedOn, alias(text, end, exited));
                }
                if (FILTER_WORDS.contains(word)) {
                    return new Place(Kind.FILTER, false, false, null);
                }
            } else {
                i--;
            }
        }
        return new Place(Kind.FILTER, false, false, null);
    }

    private static final Pattern BARE_BEFORE =
        Pattern.compile("(?is)(?:,|\\bSELECT|\\bDISTINCT)\\s*(?:CAST\\s*\\(\\s*)*(?:[A-Za-z_][A-Za-z0-9_]*\\.)?$");
    private static final Pattern BARE_AFTER = Pattern.compile(
        "(?is)^(?:\\s*::\\s*[A-Za-z_]+|\\s+AS\\s+[A-Za-z_]+\\s*\\))*\\s*(?:AS\\s+[A-Za-z_][A-Za-z0-9_]*\\s*)?(?:,|FROM\\b|\\)|$)");

    /** Whether the reference is a whole select item, but for casts and an alias. */
    private static boolean bare(String text, int start, int end) {
        String before = text.substring(Math.max(0, start - 300), start);
        String after = text.substring(end, Math.min(text.length(), end + 300));
        return BARE_BEFORE.matcher(before).find() && BARE_AFTER.matcher(after).find();
    }

    /** The word before the open parenthesis that holds the SELECT ending before {@code at}, upper case; "" at top. */
    private static String openerOf(String text, int at) {
        int depth = 0;
        for (int i = at; i >= 0; i--) {
            char c = text.charAt(i);
            if (c == ')') {
                depth++;
            } else if (c == '(') {
                if (depth == 0) {
                    return wordBefore(text, i).toUpperCase(Locale.ROOT);
                }
                depth--;
            }
        }
        return "";
    }

    private static String wordBefore(String text, int paren) {
        int i = paren - 1;
        while (i >= 0 && Character.isWhitespace(text.charAt(i))) {
            i--;
        }
        int wordEnd = i + 1;
        while (i >= 0 && (Character.isLetterOrDigit(text.charAt(i)) || text.charAt(i) == '_')) {
            i--;
        }
        return text.substring(i + 1, wordEnd);
    }

    /** Whether the reference is followed (past the casts' closing parts) by a JSON operator. */
    private static boolean jsonOperatorAfter(String text, int end) {
        int i = end;
        while (true) {
            while (i < text.length() && Character.isWhitespace(text.charAt(i))) {
                i++;
            }
            if (text.startsWith("::", i)) {
                i += 2;
                Matcher word = WORD.matcher(text).region(i, text.length());
                if (word.lookingAt()) {
                    i = word.end();
                    continue;
                }
            }
            Matcher as = CAST_END.matcher(text).region(i, text.length());
            if (as.lookingAt()) {
                i = as.end();
                continue;
            }
            if (i < text.length() && text.charAt(i) == ')') {
                i++;
                continue;
            }
            break;
        }
        return text.startsWith("->", i) || text.startsWith("#>", i);
    }

    /** The alias of the select item holding the position {@code end}, {@code exited} parentheses deep; null if none. */
    private static String alias(String text, int end, int exited) {
        int depth = exited;
        String alias = null;
        Matcher word = WORD.matcher(text);
        int i = end;
        while (i < text.length()) {
            char c = text.charAt(i);
            if (c == '(') {
                depth++;
                i++;
            } else if (c == ')') {
                depth--;
                if (depth < 0) {
                    break;
                }
                i++;
            } else if (depth == 0 && c == ',') {
                break;
            } else if (Character.isLetter(c) || c == '_') {
                word.region(i, text.length());
                word.lookingAt();
                String w = word.group();
                if (depth == 0) {
                    String upper = w.toUpperCase(Locale.ROOT);
                    if (upper.equals("FROM") || upper.equals("UNION") || upper.equals("WHERE")) {
                        break;
                    }
                    if (upper.equals("AS")) {
                        Matcher next = WORD.matcher(text).region(word.end(), text.length());
                        int j = word.end();
                        while (j < text.length() && Character.isWhitespace(text.charAt(j))) {
                            j++;
                        }
                        next.region(j, text.length());
                        if (next.lookingAt()) {
                            alias = next.group();
                            i = next.end();
                            continue;
                        }
                    }
                }
                i = word.end();
            } else {
                i++;
            }
        }
        return alias;
    }

    /** Whether the parameter at [start, end) is only tested for null: {@code [CAST(]:x[ AS type)] IS [NOT] NULL}. */
    private static boolean onlyNullChecked(String text, int start, int end) {
        Matcher after = NULL_TEST.matcher(text).region(end, text.length());
        return after.lookingAt();
    }

    private static int lineOf(String text, int at) {
        int line = 0;
        for (int i = 0; i < at; i++) {
            if (text.charAt(i) == '\n') {
                line++;
            }
        }
        return line;
    }

    /** The SQL with its comments and string literals blanked (newlines kept), so positions and lines stay. */
    static String blank(String sql) {
        StringBuilder out = new StringBuilder(sql);
        int i = 0;
        while (i < sql.length()) {
            if (sql.startsWith("--", i)) {
                while (i < sql.length() && sql.charAt(i) != '\n') {
                    out.setCharAt(i++, ' ');
                }
            } else if (sql.startsWith("/*", i)) {
                int close = sql.indexOf("*/", i + 2);
                int stop = close < 0 ? sql.length() : close + 2;
                for (; i < stop; i++) {
                    if (sql.charAt(i) != '\n') {
                        out.setCharAt(i, ' ');
                    }
                }
            } else if (sql.charAt(i) == '\'') {
                out.setCharAt(i++, ' ');
                while (i < sql.length()) {
                    if (sql.charAt(i) == '\'' && i + 1 < sql.length() && sql.charAt(i + 1) == '\'') {
                        out.setCharAt(i++, ' ');
                        out.setCharAt(i++, ' ');
                    } else if (sql.charAt(i) == '\'') {
                        out.setCharAt(i++, ' ');
                        break;
                    } else {
                        if (sql.charAt(i) != '\n') {
                            out.setCharAt(i, ' ');
                        }
                        i++;
                    }
                }
            } else {
                i++;
            }
        }
        return out.toString();
    }
}
