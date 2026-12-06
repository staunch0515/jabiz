package com.jabiz.quizbuks.criterion;

import com.jabiz.entity.Violation;
import com.jabiz.quizbuks.audience.AudienceCriterion;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The custom items' rules in plain Java (Q119d): what an item may say and how it changes, and what a taker may answer.
 * An item of options has from two to {@link #MAX_OPTIONS} options, each with a short code ({@code o1}, {@code o2}…,
 * never reused) that the answers and the conditions store; once somebody answered, its options are only added (their
 * names may be corrected), never removed, so that no answer loses its meaning. A number has bounds set when it is made
 * and up to {@link #MAX_BREAKS} breaks the Sponsor's figures count it by.
 */
public final class CriterionRules {

    public static final int MIN_OPTIONS = 2;
    public static final int MAX_OPTIONS = 20;
    public static final int MAX_BREAKS = 5;
    /** The largest number an answer may be (the columns hold six digits). */
    public static final int MAX_NUMBER = 999_999;
    /** A figure under this is not shown to the Sponsor (the daily count keeps it as none). */
    public static final int MIN_SHOWN = 5;
    /**
     * How many rows a taker's answers to custom items may make, over every Sponsor: the start reads the caller's rows
     * with the conditions in one statement, at most {@link #MAX_CALLER_ROWS}, the built-in criteria's few included.
     */
    public static final int MAX_ANSWER_ROWS = 900;
    public static final int MAX_CALLER_ROWS = 1000;
    /**
     * The billing key on a custom item's criterion. The fee does not go by it: each item is a line of its own, managed
     * and priced as the rule {@value QbSponsorCriteria#RULE_KEY} ({@code AudienceBilling.quote}, Q119d §9).
     */
    public static final String BILLING_KEY = "audience." + QbSponsorCriteria.RULE_KEY;

    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final Pattern CODE = Pattern.compile("o([1-9][0-9]{0,3})");

    private CriterionRules() {
    }

    /** One option as stored: its code and its name by language. */
    public record Option(String code, Map<String, String> name) {
        public Option {
            name = name == null ? Map.of() : Map.copyOf(name);
        }
    }

    /** One option as a Sponsor gives it: an existing one's code (none for a new one) and its name by language. */
    public record OptionInput(String code, Map<String, String> name) {}

    /** An item as the rules need it. */
    public record Item(String key, String kind, List<Option> options, Integer min, Integer max, List<Integer> breaks,
        String status) {
        public Item {
            options = options == null ? List.of() : List.copyOf(options);
            breaks = breaks == null ? List.of() : List.copyOf(breaks);
        }

        public boolean active() {
            return QbSponsorCriteria.ACTIVE.equals(status);
        }
    }

    /** What the save makes of the input: the problems at once, else the options to store (new ones coded). */
    public record Saved(List<Violation> problems, List<Option> options, List<Integer> breaks) {}

    /** Texts by language as stored: those not blank, stripped; none when none is left. */
    public static Map<String, String> texts(Map<String, String> given) {
        if (given == null) {
            return null;
        }
        Map<String, String> kept = new LinkedHashMap<>();
        given.forEach((language, text) -> {
            if (language != null && text != null && !text.isBlank()) {
                kept.put(language, text.strip());
            }
        });
        return kept.isEmpty() ? null : Map.copyOf(kept);
    }

    /**
     * The checks of a new item ({@code existing} null) or a change of one: every problem at once, with the paths the
     * page knows ({@code options[2].name}). {@code answered}: somebody answered the existing item.
     */
    public static Saved save(String kind, Map<String, String> question, List<OptionInput> options, Integer min,
        Integer max, List<Integer> breaks, Map<String, String> unit, Item existing, boolean answered) {
        List<Violation> problems = new ArrayList<>();
        if (texts(question) == null) {
            problems.add(violation("question", CriterionCodes.QUESTION_REQUIRED, "The question is blank"));
        } else if (texts(question).values().stream().anyMatch(t -> t.length() > QbSponsorCriteria.QUESTION_LENGTH)) {
            problems.add(violation("question", CriterionCodes.QUESTION_REQUIRED, "The question is too long"));
        }
        if (unit != null && texts(unit) != null
            && texts(unit).values().stream().anyMatch(t -> t.length() > QbSponsorCriteria.UNIT_LENGTH)) {
            problems.add(violation("unit", CriterionCodes.BOUNDS, "The unit is too long"));
        }
        if (kind == null || !QbSponsorCriteria.KINDS.contains(kind)
            || (existing != null && !kindChange(existing.kind(), kind, answered))) {
            problems.add(violation("answerKind", CriterionCodes.KIND, "Not a kind of item, or not this item's"));
            return new Saved(List.copyOf(problems), List.of(), List.of());
        }
        if (QbSponsorCriteria.NUMBER.equals(kind)) {
            if (options != null && !options.isEmpty()) {
                problems.add(violation("options", CriterionCodes.OPTIONS, "A number has no options"));
            }
            if (existing != null && (!java.util.Objects.equals(existing.min(), min)
                || !java.util.Objects.equals(existing.max(), max))) {
                problems.add(violation("min", CriterionCodes.BOUNDS_FIXED, "A number's bounds are set when made"));
            } else if (min == null || max == null || min < 0 || max > MAX_NUMBER || min >= max) {
                problems.add(violation("min", CriterionCodes.BOUNDS, "Bounds from 0 to " + MAX_NUMBER));
            }
            List<Integer> given = breaks == null ? List.of() : breaks;
            boolean ascending = true;
            for (int i = 1; i < given.size(); i++) {
                ascending &= given.get(i) != null && given.get(i - 1) != null && given.get(i) > given.get(i - 1);
            }
            if (given.size() > MAX_BREAKS || !ascending || given.stream().anyMatch(b -> b == null
                || min == null || max == null || b <= min || b > max)) {
                problems.add(violation("breaks", CriterionCodes.BREAKS, "Ascending breaks within the bounds"));
            }
            return new Saved(List.copyOf(problems), List.of(), List.copyOf(given));
        }
        if (min != null || max != null || (breaks != null && !breaks.isEmpty())) {
            problems.add(violation("min", CriterionCodes.BOUNDS, "Options have no bounds"));
        }
        List<OptionInput> given = options == null ? List.of() : options;
        if (given.size() < MIN_OPTIONS || given.size() > MAX_OPTIONS) {
            problems.add(violation("options", CriterionCodes.OPTIONS, "From " + MIN_OPTIONS + " to " + MAX_OPTIONS
                + " options"));
        }
        Map<String, Option> had = new LinkedHashMap<>();
        if (existing != null) {
            existing.options().forEach(option -> had.put(option.code(), option));
        }
        int next = had.keySet().stream().mapToInt(CriterionRules::number).max().orElse(0) + 1;
        Set<String> seen = new HashSet<>();
        List<Option> stored = new ArrayList<>();
        for (int i = 0; i < given.size(); i++) {
            OptionInput option = given.get(i);
            String path = "options[" + i + "]";
            Map<String, String> name = texts(option == null ? null : option.name());
            if (name == null || name.values().stream().anyMatch(t -> t.length() > QbSponsorCriteria.OPTION_LENGTH)) {
                problems.add(violation(path + ".name", CriterionCodes.OPTION_TEXT, "An option needs a name"));
            }
            String code = option == null ? null : option.code();
            if (code != null && !code.isBlank()) {
                if (!had.containsKey(code) || !seen.add(code)) {
                    problems.add(violation(path + ".code", CriterionCodes.OPTION_UNKNOWN, "Not an option of the item"));
                    continue;
                }
            } else {
                code = "o" + next++;
            }
            stored.add(new Option(code, name));
        }
        if (answered) {
            for (String code : had.keySet()) {
                if (!seen.contains(code)) {
                    problems.add(violation("options", CriterionCodes.OPTION_IN_USE, "Answered: options are only added"));
                    break;
                }
            }
        }
        return new Saved(List.copyOf(problems), List.copyOf(stored), List.of());
    }

    /**
     * Whether a saved item may change from one kind to another (Q119q, board S19c: 怎么答 stays open). One option to
     * several always: every answer given is still one. Several to one only while nobody answered: an answer may hold
     * several. A number never becomes options nor back: its bounds and ranges are set when made, and the publications'
     * conditions on it are ranges, not codes.
     */
    public static boolean kindChange(String from, String to, boolean answered) {
        if (from.equals(to)) {
            return true;
        }
        if (QbSponsorCriteria.SINGLE.equals(from) && QbSponsorCriteria.MULTI.equals(to)) {
            return true;
        }
        return QbSponsorCriteria.MULTI.equals(from) && QbSponsorCriteria.SINGLE.equals(to) && !answered;
    }

    /** The short name's problem (Q119q): blank in every language, or longer than its length in one; none when fine. */
    public static Violation name(Map<String, String> name) {
        Map<String, String> kept = texts(name);
        if (kept == null || kept.values().stream().anyMatch(t -> t.length() > QbSponsorCriteria.NAME_LENGTH)) {
            return violation("name", CriterionCodes.NAME_REQUIRED, "The short name is blank or too long");
        }
        return null;
    }

    private static int number(String code) {
        Matcher m = CODE.matcher(code == null ? "" : code);
        return m.matches() ? Integer.parseInt(m.group(1)) : 0;
    }

    /** The criterion an item is to matching: options by their codes, or a number read as it is. */
    public static AudienceCriterion criterion(Item item) {
        if (QbSponsorCriteria.NUMBER.equals(item.kind())) {
            return AudienceCriterion.range(item.key(), item.min(), item.max(), AudienceCriterion.Measure.VALUE,
                BILLING_KEY);
        }
        return AudienceCriterion.options(item.key(), QbSponsorCriteria.MULTI.equals(item.kind()), BILLING_KEY,
            item.options().stream().map(Option::code).toArray(String[]::new));
    }

    /** One answer of a taker's: an item's key with its options' codes, or its number. */
    public record AnswerInput(String key, List<String> options, Integer number) {}

    /**
     * The checks of a taker's answers to one Sponsor's items: every problem at once ({@code customAnswers[1].number}).
     * Only an active item is answered.
     */
    public static List<Violation> answerProblems(List<AnswerInput> answers, Map<String, Item> items) {
        List<Violation> problems = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (int i = 0; i < answers.size(); i++) {
            AnswerInput answer = answers.get(i);
            String path = "customAnswers[" + i + "]";
            Item item = answer == null ? null : items.get(answer.key());
            if (item == null || !seen.add(item.key())) {
                problems.add(violation(path + ".key", CriterionCodes.UNKNOWN, "Not an item of the Sponsor's"));
                continue;
            }
            if (!item.active()) {
                problems.add(violation(path + ".key", CriterionCodes.DISABLED, "The item is no longer asked"));
                continue;
            }
            List<String> options = answer.options() == null ? List.of() : answer.options();
            if (QbSponsorCriteria.NUMBER.equals(item.kind())) {
                if (!options.isEmpty() || (answer.number() != null
                    && (answer.number() < item.min() || answer.number() > item.max()))) {
                    problems.add(violation(path + ".number", CriterionCodes.ANSWER, "A number from " + item.min()
                        + " to " + item.max()));
                }
                continue;
            }
            Set<String> codes = new HashSet<>(item.options().stream().map(Option::code).toList());
            if (answer.number() != null || (QbSponsorCriteria.SINGLE.equals(item.kind()) && options.size() > 1)
                || options.stream().anyMatch(code -> code == null || !codes.contains(code))) {
                problems.add(violation(path + ".options", CriterionCodes.ANSWER, "Not the item's options"));
            }
        }
        return List.copyOf(problems);
    }

    /** The bucket of a number by the breaks: b0 under the first, b1 from it under the next, and so on. */
    public static String bucketOf(List<Integer> breaks, int number) {
        int index = 0;
        for (Integer at : breaks) {
            if (number >= at) {
                index++;
            }
        }
        return "b" + index;
    }

    /** A daily figure as kept: none under {@link #MIN_SHOWN}. */
    public static Long shown(long takers) {
        return takers < MIN_SHOWN ? null : takers;
    }

    public static String optionsJson(List<Option> options) {
        return JSON.writeValueAsString(options);
    }

    public static List<Option> options(Object json) {
        if (json == null || String.valueOf(json).isBlank()) {
            return List.of();
        }
        return JSON.readValue(String.valueOf(json), new TypeReference<List<Option>>() {});
    }

    public static String breaksJson(List<Integer> breaks) {
        return breaks == null || breaks.isEmpty() ? null : JSON.writeValueAsString(breaks);
    }

    public static List<Integer> breaks(Object json) {
        if (json == null || String.valueOf(json).isBlank()) {
            return List.of();
        }
        return JSON.readValue(String.valueOf(json), new TypeReference<List<Integer>>() {});
    }

    private static Violation violation(String field, String code, String message) {
        return new Violation(field, code, message, Map.of());
    }
}
