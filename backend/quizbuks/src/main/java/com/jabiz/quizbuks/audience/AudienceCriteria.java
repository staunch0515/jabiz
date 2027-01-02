package com.jabiz.quizbuks.audience;

import com.jabiz.entity.Violation;

import jakarta.validation.constraints.Size;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;

/**
 * The checks of what a publication asks of takers and of what a taker tells, by the conditions there are
 * ({@link AudienceCatalog}). No condition asks what Japan's APPI counts as requiring special care (health, creed,
 * record and the like); the page that adds one says so.
 */
public final class AudienceCriteria {

    /**
     * Q119r: the taker's city, as the code of the city list's entry ({@code CN:上海}: the country, then the list's
     * Chinese name, unique in its country where the English is not), written with the profile.
     */
    public static final String CITY = "city";
    /**
     * The taker's postal code ({@code US:98122}, {@code JP:1500001}: the country, then the code in capitals without
     * spaces or hyphens), written with the profile like the city.
     */
    public static final String POSTAL = "postal";

    /**
     * Q119r: the language an account without one counts as: the application's default
     * ({@code jabiz.i18n.default-locale}, which {@code AudienceLanguageCheck} compares at startup); the plugin
     * {@code audience/language} writes the same.
     */
    public static final String FALLBACK_LANGUAGE = "en";

    /** The youngest age a taker's birth year may give (the terms' minimum age). */
    public static final int MIN_AGE = 13;
    /** The earliest birth year a taker may give. */
    public static final int EARLIEST_BIRTH_YEAR = 1900;
    /** How many conditions (options and ranges together) one publication may set. */
    public static final int MAX_CONDITIONS = 100;

    /**
     * A publication's condition as the processes take it: options of a {@link AudienceCriterion.Kind#SET} criterion,
     * the bounds of a {@link AudienceCriterion.Kind#RANGE} one, or the parameters of a
     * {@link AudienceCriterion.Kind#PARAMS} one by name (a list's id, or a whole number).
     */
    public record ConditionInput(String key, @Size(max = 20) List<String> options, Integer min, Integer max,
        @Size(max = 10) Map<String, Object> params) {
        public ConditionInput {
            // Not List.copyOf: a null option is the checks' to report (QB_AUDIENCE_OPTION), not an exception.
            options = options == null ? null : Collections.unmodifiableList(new ArrayList<>(options));
        }

        public ConditionInput(String key, List<String> options, Integer min, Integer max) {
            this(key, options, min, max, null);
        }
    }

    /** What a taker tells of one criterion: their options, or their number (a birth year). */
    public record AnswerInput(String key, @Size(max = 20) List<String> options, Integer number) {
        public AnswerInput {
            options = options == null ? null : Collections.unmodifiableList(new ArrayList<>(options));
        }
    }

    /**
     * Every problem of a publication's conditions at once, with the paths the page knows ({@code criteria[0].min}).
     *
     * @param find   what a condition of a key may say: the catalogue's, and the publisher's own items they may choose
     * @param listed the ids found of each list read from the data ({@link AudienceCriterion#lists})
     */
    public static List<Violation> conditionProblems(List<ConditionInput> conditions,
        Function<String, Optional<AudienceCriterion>> find, Map<AudienceCriterion.Values, Set<String>> listed) {
        List<Violation> problems = new ArrayList<>();
        if (conditions == null) {
            return problems;
        }
        Set<String> seen = new HashSet<>();
        int count = 0;
        for (int i = 0; i < conditions.size(); i++) {
            ConditionInput condition = conditions.get(i);
            String path = "criteria[" + i + "]";
            String key = condition == null ? null : condition.key();
            Optional<AudienceCriterion> criterion = key == null ? Optional.empty() : find.apply(key);
            if (criterion.isEmpty()) {
                problems.add(violation(path + ".key", AudienceCodes.UNKNOWN, "No criterion of this name",
                    Map.of("key", String.valueOf(key))));
                continue;
            }
            if (!seen.add(criterion.get().key())) {
                problems.add(violation(path + ".key", AudienceCodes.REPEATED, "The criterion is set twice",
                    Map.of("key", criterion.get().key())));
                continue;
            }
            if (criterion.get().kind() == AudienceCriterion.Kind.PARAMS) {
                problems.addAll(paramProblems(criterion.get(), condition, path, listed));
                count++;
                continue;
            }
            if (condition.params() != null && !condition.params().isEmpty()) {
                problems.add(violation(path + ".params", AudienceCodes.PARAM, "The criterion takes no parameters",
                    Map.of("key", criterion.get().key())));
            }
            if (criterion.get().kind() == AudienceCriterion.Kind.SET) {
                List<String> options = condition.options() == null ? List.of() : condition.options();
                if (options.isEmpty() || condition.min() != null || condition.max() != null) {
                    problems.add(violation(path + ".options", AudienceCodes.OPTIONS_REQUIRED, "Choose at least one "
                        + "option", Map.of("key", criterion.get().key())));
                }
                for (String option : options) {
                    if (!criterion.get().allows(option, listed)) {
                        problems.add(violation(path + ".options", AudienceCodes.OPTION, "Not an option of the "
                            + "criterion", Map.of("key", criterion.get().key(), "option", String.valueOf(option))));
                    }
                }
                count += new HashSet<>(options).size();
            } else {
                Integer min = condition.min();
                Integer max = condition.max();
                if (min == null || max == null || (condition.options() != null && !condition.options().isEmpty())) {
                    problems.add(violation(path + ".min", AudienceCodes.RANGE_REQUIRED, "Give both bounds",
                        Map.of("key", criterion.get().key())));
                } else if (min > max || min < criterion.get().min() || max > criterion.get().max()) {
                    problems.add(violation(path + ".min", AudienceCodes.RANGE, "The bounds are outside "
                        + criterion.get().min() + " to " + criterion.get().max() + " or reversed",
                        Map.of("key", criterion.get().key(), "min", criterion.get().min(),
                            "max", criterion.get().max())));
                }
                count++;
            }
        }
        if (count > MAX_CONDITIONS) {
            problems.add(violation("criteria", AudienceCodes.TOO_MANY, "More than " + MAX_CONDITIONS
                + " conditions", Map.of("max", MAX_CONDITIONS)));
        }
        return List.copyOf(problems);
    }

    /** Every parameter given once and as its definition says; nothing else. */
    private static List<Violation> paramProblems(AudienceCriterion criterion, ConditionInput condition, String path,
        Map<AudienceCriterion.Values, Set<String>> listed) {
        List<Violation> problems = new ArrayList<>();
        Map<String, Object> given = condition.params() == null ? Map.of() : condition.params();
        for (AudienceCriterion.Param param : criterion.params()) {
            Object value = given.get(param.name());
            boolean fine = param.values() != null
                ? value instanceof String id && listed.getOrDefault(param.values(), Set.of()).contains(id)
                : value instanceof Integer number && number >= param.min() && number <= param.max();
            if (!fine) {
                Map<String, Object> says = new LinkedHashMap<>(Map.of("key", criterion.key(), "param", param.name()));
                if (param.values() == null) {
                    says.put("min", param.min());
                    says.put("max", param.max());
                }
                problems.add(violation(path + ".params." + param.name(), AudienceCodes.PARAM,
                    param.values() == null ? "A whole number from " + param.min() + " to " + param.max()
                        : "Not a value of its list", says));
            }
        }
        Set<String> names = criterion.params().stream().map(AudienceCriterion.Param::name)
            .collect(java.util.stream.Collectors.toSet());
        if (!names.containsAll(given.keySet()) || condition.min() != null || condition.max() != null
            || (condition.options() != null && !condition.options().isEmpty())) {
            problems.add(violation(path + ".params", AudienceCodes.PARAM, "The criterion takes its parameters only",
                Map.of("key", criterion.key())));
        }
        return problems;
    }

    /**
     * Every problem of what a taker tells at once ({@code profileAnswers[0].number}), by the conditions there are
     * ({@code find}); {@code year} bounds a birth year.
     */
    public static List<Violation> answerProblems(List<AnswerInput> answers,
        Function<String, Optional<AudienceCriterion>> find, int year) {
        List<Violation> problems = new ArrayList<>();
        if (answers == null) {
            return problems;
        }
        Set<String> seen = new HashSet<>();
        for (int i = 0; i < answers.size(); i++) {
            AnswerInput answer = answers.get(i);
            String path = "profileAnswers[" + i + "]";
            // Q119r: a city comes with the profile, the computed ones from what the taker did: never told here.
            Optional<AudienceCriterion> criterion = (answer == null || answer.key() == null
                ? Optional.<AudienceCriterion>empty() : find.apply(answer.key()))
                .filter(c -> c.source() == AudienceCriterion.Source.ANSWER);
            if (criterion.isEmpty()) {
                problems.add(violation(path + ".key", AudienceCodes.UNKNOWN, "No criterion of this name",
                    Map.of("key", String.valueOf(answer == null ? null : answer.key()))));
                continue;
            }
            if (!seen.add(criterion.get().key())) {
                problems.add(violation(path + ".key", AudienceCodes.REPEATED, "The criterion is told twice",
                    Map.of("key", criterion.get().key())));
                continue;
            }
            if (criterion.get().kind() == AudienceCriterion.Kind.SET) {
                List<String> options = answer.options() == null ? List.of() : answer.options();
                if (answer.number() != null || (!criterion.get().multiple() && options.size() > 1)) {
                    problems.add(violation(path + ".options", AudienceCodes.ONE_OPTION, "Choose one option",
                        Map.of("key", criterion.get().key())));
                }
                for (String option : options) {
                    if (!criterion.get().allows(option)) {
                        problems.add(violation(path + ".options", AudienceCodes.OPTION, "Not an option of the "
                            + "criterion", Map.of("key", criterion.get().key(), "option", String.valueOf(option))));
                    }
                }
            } else if (answer.number() != null || (answer.options() != null && !answer.options().isEmpty())) {
                // A range is told by a number only: options are never stored for it.
                boolean birth = criterion.get().measure() == AudienceCriterion.Measure.YEARS_SINCE;
                int least = birth ? EARLIEST_BIRTH_YEAR : criterion.get().min();
                int most = birth ? year - MIN_AGE : criterion.get().max();
                if (answer.number() == null || answer.number() < least || answer.number() > most
                    || (answer.options() != null && !answer.options().isEmpty())) {
                    problems.add(violation(path + ".number", birth ? AudienceCodes.BIRTH_YEAR : AudienceCodes.NUMBER,
                        (birth ? "A birth year" : "A whole number") + " from " + least + " to " + most,
                        Map.of("min", least, "max", most)));
                }
            }
        }
        return List.copyOf(problems);
    }

    private static Violation violation(String field, String code, String message, Map<String, Object> params) {
        return new Violation(field, code, message, params);
    }

    private AudienceCriteria() {}
}
