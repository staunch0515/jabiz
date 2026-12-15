package com.jabiz.quizbuks.content;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The three languages, package 4: the server's code takes a text in the reader's language only through
 * {@link QbTexts} (the one rule, {@code docs/quizbuks/plans/impl/LANG-1-one-rule.md}): no code reads a language by
 * its code from a text in several languages ({@code names.get("en")}), walks a fixed order of languages for the first
 * text written ({@code CODES.stream().map(names::get)}, a {@code FALLBACK} list) or keeps one of the old helpers
 * ({@code nameIn}, {@code titleIn}, {@code i18nOf}). A scan of {@code src/main/java}; each exception names its line.
 */
class TextPickingSourceTest {

    static final Path ROOT = Path.of("src/main/java/com/jabiz/quizbuks");
    static final String EXIT = "content/QbTexts.java";

    /** The rules: a name and the pattern of a line that breaks it. */
    static final Map<String, Pattern> RULES = Map.of(
        "BY_CODE", Pattern.compile("\\.(get|getOrDefault)\\(\\s*\"(en|zh|ja)\""),
        "FIXED_ORDER", Pattern.compile("CODES\\.stream\\(\\)\\.map\\(\\s*\\w+::get\\)"
            + "|\\b[A-Z_]*(FALLBACK|ORDER)[A-Z_]*\\s*=\\s*(List|Set|Stream)\\.of\\(\\s*\"(en|zh|ja)\""),
        "OLD_HELPER", Pattern.compile("\\b(nameIn|titleIn|i18nOf|pickLanguage)\\s*\\("));

    /** A finding: the file under {@link #ROOT}, the trimmed line, and the rule. */
    record Finding(String file, String text, String rule) {}

    /** Allowed for good, by file and line, with the reason. */
    static final Map<Finding, String> ALLOWED = Map.of(
        new Finding("usage/UsageConfig.java",
            "d.item(meter.code(), \"en\", meter.names().get(\"en\"), \"zh\", meter.names().get(\"zh\"),", "BY_CODE"),
        "Copies every language of a meter's name into a dictionary item (en, zh and ja side by side): no pick",
        new Finding("usage/UsageConfig.java", "\"ja\", meter.names().get(\"ja\"));", "BY_CODE"),
        "As the line before: the dictionary item's Japanese name");

    /**
     * Not yet changed (the three languages: the coordinating session gives them to package 3 or a follow-up). Only
     * shrinks: an entry that no longer matches fails, and {@link #PENDING_MAX} caps the count.
     */
    static final List<Finding> PENDING = List.of();
    static final int PENDING_MAX = 0;

    static List<Finding> findings(String file, String source) {
        if (file.equals(EXIT)) {
            return List.of();
        }
        List<Finding> found = new ArrayList<>();
        for (String raw : source.split("\n")) {
            String text = raw.strip();
            if (text.startsWith("//") || text.startsWith("*") || text.startsWith("/*")) {
                continue;
            }
            RULES.forEach((rule, pattern) -> {
                if (pattern.matcher(text).find()) {
                    found.add(new Finding(file, text, rule));
                }
            });
        }
        return found;
    }

    static List<Finding> all() {
        try (Stream<Path> files = Files.walk(ROOT)) {
            return files.filter(p -> p.toString().endsWith(".java")).sorted().flatMap(p -> {
                try {
                    return findings(ROOT.relativize(p).toString().replace('\\', '/'), Files.readString(p)).stream();
                } catch (IOException e) {
                    throw new UncheckedIOException(e);
                }
            }).toList();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    @Test
    void noCodePicksALanguageItself() {
        List<String> problems = all().stream()
            .filter(f -> !ALLOWED.containsKey(f) && !PENDING.contains(f))
            .map(f -> f.rule() + " | " + f.file() + " | " + f.text() + " | take the text through content.QbTexts")
            .toList();
        assertThat(problems).isEmpty();
    }

    @Test
    void everyExceptionStillNamesALine() {
        List<Finding> all = all();
        assertThat(Stream.concat(ALLOWED.keySet().stream(), PENDING.stream()).filter(e -> !all.contains(e)).toList())
            .as("exceptions that no longer match a line: delete them").isEmpty();
        assertThat(PENDING).hasSizeLessThanOrEqualTo(PENDING_MAX);
    }

    @Test
    void theRulesCatchAHandWrittenPick() {
        assertThat(findings("x/A.java", "Object name = names.get(\"en\");")).extracting(Finding::rule)
            .containsExactly("BY_CODE");
        assertThat(findings("x/A.java", "String t = titles.getOrDefault(\"zh\", \"\");")).extracting(Finding::rule)
            .containsExactly("BY_CODE");
        assertThat(findings("x/A.java", "return CODES.stream().map(texts::get).filter(Objects::nonNull).findFirst();"))
            .extracting(Finding::rule).containsExactly("FIXED_ORDER");
        assertThat(findings("x/A.java", "static final List<String> LANGUAGE_ORDER = List.of(\"en\", \"ja\", \"zh\");"))
            .extracting(Finding::rule).containsExactly("FIXED_ORDER");
        assertThat(findings("x/A.java", "String n = nameIn(names, language);")).extracting(Finding::rule)
            .containsExactly("OLD_HELPER");
    }

    @Test
    void theExitAndLanguageSetsAreNotPicks() {
        assertThat(findings(EXIT, "String text = texts.get(\"en\");")).isEmpty();
        assertThat(findings("x/A.java", "String n = QbTexts.in(names, language, author);")).isEmpty();
        assertThat(findings("x/A.java", "static final List<String> LANGUAGES = List.of(\"zh\", \"ja\", \"en\");"))
            .isEmpty();
        assertThat(findings("x/A.java", "// names.get(\"en\") would pick English")).isEmpty();
    }
}
