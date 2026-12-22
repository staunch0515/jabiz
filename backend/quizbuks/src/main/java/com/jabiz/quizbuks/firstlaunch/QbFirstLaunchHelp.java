package com.jabiz.quizbuks.firstlaunch;

import com.jabiz.firstlaunch.FirstLaunchConfig;
import com.jabiz.quizbuks.messaging.QbLegal;
import tools.jackson.core.JacksonException;
import tools.jackson.dataformat.yaml.YAMLMapper;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * The help centre's questions and answers the first launch publishes (the requester, 2026-12-15: a reset publishes
 * everything itself, nothing is left for people to publish). The configuration's {@code help} names files of its
 * directory; each file is one audience's entries, in the order they are shown:
 *
 * <pre>
 * audience: APP            # APP, SPONSOR or OPERATOR
 * entries:
 *   - category: ACCOUNT    # one of the audience's categories ({@link #CATEGORIES})
 *     question: {zh: …, ja: …, en: …}
 *     answer:   {zh: …, ja: …, en: …}   # Markdown
 * </pre>
 *
 * Every entry is written in all three languages (the requester: Chinese, Japanese and English are the default
 * everywhere), within the entity's lengths. Each entry is saved as published by {@code QB_FIRST_LAUNCH_FAQ}; its order is
 * the files' order, then the entries' (step {@value #SEQ_STEP}).
 */
final class QbFirstLaunchHelp {

    /** The languages every entry is written in. */
    static final List<String> LANGUAGES = List.of("zh", "ja", "en");
    /** Between two entries' {@code seq}: room for the content administrators to put one in between later. */
    static final int SEQ_STEP = 10;
    /** The most entries a configuration publishes: more is a mistake (a file listed twice), not a help centre. */
    static final int MAX_ENTRIES = 500;

    /**
     * The categories each audience's help centre shows: the app's four (Q7-7), the Sponsor help's seven areas (Q119h);
     * the operators' page shows any. {@code ALL} is not written here: the two help centres share no category, so an
     * entry for both is written in each file.
     */
    static final Map<String, Set<String>> CATEGORIES = Map.of(
        QbLegal.AUDIENCE_APP, Set.of("ACCOUNT", "QUIZ_RULES", "REWARDS", "OTHER"),
        QbLegal.AUDIENCE_SPONSOR, Set.of("START", "QUIZZES", "PUBLISH", "SKILLS", "TAKERS", "MONEY", "COMPANY"),
        QbLegal.AUDIENCE_OPERATOR, Set.copyOf(QbLegal.FAQ_CATEGORIES));

    private static final Set<String> FILE_KEYS = Set.of("audience", "entries");
    private static final Set<String> ENTRY_KEYS = Set.of("category", "question", "answer");
    private static final YAMLMapper YAML = YAMLMapper.builder().build();

    /**
     * An entry as it is published.
     *
     * @param audience  its audience
     * @param category  its category
     * @param question  the question by language
     * @param answer    the answer (Markdown) by language
     * @param seq       its place in the help centre
     */
    record Entry(String audience, String category, Map<String, String> question, Map<String, String> answer,
        int seq) {}

    private QbFirstLaunchHelp() {}

    /** The files {@code help} names, as written (null when there is no {@code help}). */
    static List<String> files(Map<String, Object> document) {
        Object help = document.get("help");
        if (help == null) {
            return null;
        }
        return QbFirstLaunchConfig.texts(help);
    }

    /** Every entry of the files, in order; only called once {@link #check} found no problem. */
    static List<Entry> entries(FirstLaunchConfig config) {
        List<Entry> entries = new ArrayList<>();
        List<String> files = files(config.document());
        if (files == null) {
            return entries;
        }
        for (String file : files) {
            Map<String, Object> read = QbFirstLaunchConfig.map(parse(config, file));
            String audience = QbFirstLaunchConfig.text(read.get("audience"));
            for (Object written : QbFirstLaunchConfig.list(read.get("entries"))) {
                Map<String, Object> entry = QbFirstLaunchConfig.map(written);
                entries.add(new Entry(audience, QbFirstLaunchConfig.text(entry.get("category")),
                    texts(entry.get("question")), texts(entry.get("answer")), (entries.size() + 1) * SEQ_STEP));
            }
        }
        return entries;
    }

    /** The problems of {@code help} and its files, each at its place ({@code help[0].entries[3].answer.ja}). */
    static void check(FirstLaunchConfig config, List<QbFirstLaunchChecks.Problem> problems) {
        Object help = config.document().get("help");
        if (help == null) {
            return;
        }
        if (!(help instanceof List<?> listed)) {
            problems.add(new QbFirstLaunchChecks.Problem("help", "shape", Map.of("shape", "list")));
            return;
        }
        int count = 0;
        for (int f = 0; f < listed.size(); f++) {
            String place = "help[" + f + "]";
            String file = listed.get(f) == null ? "" : String.valueOf(listed.get(f)).strip();
            if (file.isEmpty() || !config.files().exists(file)) {
                problems.add(new QbFirstLaunchChecks.Problem(place, "helpFile", Map.of("path", file)));
                continue;
            }
            Object parsed;
            try {
                parsed = parse(config, file);
            } catch (JacksonException | IllegalArgumentException e) {
                problems.add(new QbFirstLaunchChecks.Problem(place, "helpYaml", Map.of("path", file)));
                continue;
            }
            if (!(parsed instanceof Map<?, ?> fields)) {
                problems.add(new QbFirstLaunchChecks.Problem(place, "shape", Map.of("shape", "map")));
                continue;
            }
            unknown(place, fields, FILE_KEYS, problems);
            String audience = QbFirstLaunchConfig.text(fields.get("audience"));
            Set<String> categories = audience == null ? null : CATEGORIES.get(audience);
            if (categories == null) {
                problems.add(new QbFirstLaunchChecks.Problem(place + ".audience", "helpAudience",
                    Map.of("value", String.valueOf(audience))));
            }
            if (!(fields.get("entries") instanceof List<?> entries) || entries.isEmpty()) {
                problems.add(new QbFirstLaunchChecks.Problem(place + ".entries", "shape", Map.of("shape", "list")));
                continue;
            }
            for (int i = 0; i < entries.size(); i++) {
                count++;
                String at = place + ".entries[" + i + "]";
                if (!(entries.get(i) instanceof Map<?, ?> entry)) {
                    problems.add(new QbFirstLaunchChecks.Problem(at, "shape", Map.of("shape", "map")));
                    continue;
                }
                unknown(at, entry, ENTRY_KEYS, problems);
                String category = QbFirstLaunchConfig.text(entry.get("category"));
                if (categories != null && (category == null || !categories.contains(category))) {
                    problems.add(new QbFirstLaunchChecks.Problem(at + ".category", "helpCategory",
                        Map.of("value", String.valueOf(category), "audience", audience)));
                }
                text(at + ".question", entry.get("question"), QbLegal.QUESTION_LENGTH, problems);
                text(at + ".answer", entry.get("answer"), QbLegal.ANSWER_LENGTH, problems);
            }
        }
        if (count > MAX_ENTRIES) {
            problems.add(new QbFirstLaunchChecks.Problem("help", "helpTooMany", Map.of("max", MAX_ENTRIES)));
        }
    }

    /** The configured question or answer: every language written, none longer than the entity takes. */
    private static void text(String place, Object written, int max, List<QbFirstLaunchChecks.Problem> problems) {
        if (!(written instanceof Map<?, ?> byLanguage)) {
            problems.add(new QbFirstLaunchChecks.Problem(place, "shape", Map.of("shape", "map")));
            return;
        }
        unknown(place, byLanguage, Set.copyOf(LANGUAGES), problems);
        List<String> missing = LANGUAGES.stream().filter(language -> byLanguage.get(language) == null
            || String.valueOf(byLanguage.get(language)).isBlank()).toList();
        if (!missing.isEmpty()) {
            problems.add(new QbFirstLaunchChecks.Problem(place, "helpLanguages",
                Map.of("languages", String.join(", ", missing))));
        }
        for (String language : LANGUAGES) {
            Object text = byLanguage.get(language);
            if (text != null && String.valueOf(text).strip().length() > max) {
                problems.add(new QbFirstLaunchChecks.Problem(place + "." + language, "helpLength",
                    Map.of("max", max)));
            }
        }
    }

    private static void unknown(String place, Map<?, ?> fields, Set<String> known,
        List<QbFirstLaunchChecks.Problem> problems) {
        fields.keySet().stream().map(String::valueOf).filter(key -> !known.contains(key))
            .forEach(key -> problems.add(new QbFirstLaunchChecks.Problem(place + "." + key, "unknownKey",
                Map.of("key", key))));
    }

    private static Object parse(FirstLaunchConfig config, String file) {
        return YAML.readValue(config.files().read(file), Object.class);
    }

    private static Map<String, String> texts(Object written) {
        Map<String, String> texts = new LinkedHashMap<>();
        QbFirstLaunchConfig.map(written).forEach((language, text) -> {
            if (text != null && !String.valueOf(text).isBlank()) {
                texts.put(language, String.valueOf(text).strip());
            }
        });
        return texts;
    }
}
