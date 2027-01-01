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

/**
 * The registered criteria (docs/quizbuks/plans/Q47-audience.md, D-Q47-3) and the checks of what a publication sets
 * and what a taker tells. The four of Q47a ask nothing that Japan's APPI counts as requiring special care (health,
 * creed, record and the like); a new criterion must not either.
 */
public final class AudienceCriteria {

    public static final String GENDER = "gender";
    public static final String AGE = "age";
    public static final String OCCUPATION = "occupation";
    public static final String INTEREST = "interest";
    /**
     * Q119r: the taker's city, as the code of the city list's entry ({@code CN:上海}: the country, then the list's
     * Chinese name, unique in its country where the English is not), written with the profile.
     */
    public static final String CITY = "city";
    /**
     * The taker's postal code ({@code US:98122}, {@code JP:1500001}: the country, then the code in capitals without
     * spaces or hyphens), written with the profile like the city. Where a country's codes have one form it is checked,
     * so that the same place is never written in two ways; elsewhere letters and digits.
     */
    public static final String POSTAL = "postal";
    private static final String POSTAL_PATTERN = "US:[0-9]{5}|JP:[0-9]{7}|CN:[0-9]{6}|(?!US|JP|CN)[A-Z]{2}:[A-Z0-9]{3,10}";
    /** Q119r: the language of the taker's account (its mail language, else the application's default). */
    public static final String LANGUAGE = "language";
    /** Q119r: the months since the taker became a scholar (lit the scholar gate's node, else made their profile). */
    public static final String TENURE = "tenure";
    /** Q119r: how many publications the taker has passed, on the whole platform. */
    public static final String PASSES = "passes";
    /** Q119r: the platform's achievements (the official Sponsor's) the taker holds now. */
    public static final String PLATFORM_ACHIEVEMENT = "platformAchievement";
    /**
     * P30 (board S11's 「在我这里」): what the taker did with the publication's publisher, never with anybody else.
     * A quiz of the publisher's they submitted an attempt at (their own, not on their behalf) ...
     */
    public static final String HERE_ANSWERED = "hereAnswered";
    /** ... one they passed ... */
    public static final String HERE_PASSED = "herePassed";
    /** ... how many attempts at the publisher's publications they submitted ... */
    public static final String HERE_ANSWERS = "hereAnswers";
    /** ... the nodes of the publisher's graphs they lit (a tier graph's levels: 「是我的哪一层」) ... */
    public static final String HERE_TIER = "hereTier";
    /** ... and the publisher's achievements they hold. */
    public static final String HERE_ACHIEVEMENT = "hereAchievement";
    /** P30: the criteria whose rows are the publication's publisher's (the templates' {@code m_owner}). */
    public static final List<String> HERE_KEYS = List.of(HERE_ANSWERED, HERE_PASSED, HERE_ANSWERS, HERE_TIER,
        HERE_ACHIEVEMENT);
    /** P30: the most submitted attempts 「在这里答完几次」 names; a taker's number above it counts as it. */
    public static final int MAX_HERE_ANSWERS = 1000;
    private static final String ID_PATTERN = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

    /**
     * Q119r: the language an account without one counts as: the application's default
     * ({@code jabiz.i18n.default-locale}, which {@code AudienceLanguageCheck} compares at startup); the templates
     * write the same.
     */
    public static final String FALLBACK_LANGUAGE = "en";
    /** Q119r: the most months and passes a condition names; a taker's number above it counts as it. */
    public static final int MAX_TENURE_MONTHS = 120;
    public static final int MAX_PASSES = 1000;

    /** The youngest age a taker's birth year may give (the terms' minimum age). */
    public static final int MIN_AGE = 13;
    /** The earliest birth year a taker may give. */
    public static final int EARLIEST_BIRTH_YEAR = 1900;
    /** How many conditions (options and ranges together) one publication may set. */
    public static final int MAX_CONDITIONS = 100;

    /** In the order the pages show them. */
    public static final List<AudienceCriterion> ALL = List.of(
        AudienceCriterion.options(GENDER, false, "audience.gender", "FEMALE", "MALE", "OTHER", "NO_ANSWER"),
        // The profile keeps the birth year; a publication sets ages, read at the time a taker browses or starts.
        AudienceCriterion.range(AGE, MIN_AGE, 100, AudienceCriterion.Measure.YEARS_SINCE, "audience.age"),
        AudienceCriterion.options(OCCUPATION, false, "audience.occupation", "STUDENT", "EMPLOYEE", "CIVIL_SERVANT",
            "SELF_EMPLOYED", "PART_TIME", "HOMEMAKER", "RETIRED", "OTHER"),
        // Q119r: TEA (board S11's 茶).
        AudienceCriterion.options(INTEREST, true, "audience.interest", "FOOD", "TEA", "TRAVEL", "TECHNOLOGY",
            "CULTURE", "SPORTS", "FASHION", "BEAUTY", "FINANCE", "PARENTING", "GAMES", "MUSIC", "BOOKS", "OUTDOORS", "PETS"),
        // Q119r (board S11): a city of the city list, its country first (the code fits value_code's 64).
        AudienceCriterion.open(CITY, "[A-Z]{2}:[^:,]{1,61}", AudienceCriterion.Source.PROFILE, "audience.city"),
        AudienceCriterion.open(POSTAL, POSTAL_PATTERN, AudienceCriterion.Source.PROFILE, "audience.postal"),
        AudienceCriterion.options(LANGUAGE, false, "audience.language", "zh", "ja", "en")
            .from(AudienceCriterion.Source.DERIVED),
        AudienceCriterion.range(TENURE, 0, MAX_TENURE_MONTHS, AudienceCriterion.Measure.MONTHS_SINCE,
            "audience.tenure").from(AudienceCriterion.Source.DERIVED),
        AudienceCriterion.range(PASSES, 0, MAX_PASSES, AudienceCriterion.Measure.VALUE, "audience.passes")
            .from(AudienceCriterion.Source.DERIVED),
        AudienceCriterion.open(PLATFORM_ACHIEVEMENT, ID_PATTERN, AudienceCriterion.Source.DERIVED,
            "audience.platformAchievement"),
        // P30: 「在我这里」, the publisher's quizzes, tier levels and achievements (their own: QB_PUBLICATION_AUDIENCE_SAVE).
        AudienceCriterion.open(HERE_ANSWERED, ID_PATTERN, AudienceCriterion.Source.DERIVED, "audience.hereAnswered"),
        AudienceCriterion.open(HERE_PASSED, ID_PATTERN, AudienceCriterion.Source.DERIVED, "audience.herePassed"),
        AudienceCriterion.range(HERE_ANSWERS, 1, MAX_HERE_ANSWERS, AudienceCriterion.Measure.VALUE,
            "audience.hereAnswers").from(AudienceCriterion.Source.DERIVED),
        AudienceCriterion.open(HERE_TIER, ID_PATTERN, AudienceCriterion.Source.DERIVED, "audience.hereTier"),
        AudienceCriterion.open(HERE_ACHIEVEMENT, ID_PATTERN, AudienceCriterion.Source.DERIVED,
            "audience.hereAchievement"));

    /** Q119r: the keys a taker answers ({@code QB_PROFILE_ATTRIBUTES_SAVE} replaces these rows only). */
    public static final List<String> ANSWERED_KEYS = ALL.stream()
        .filter(c -> c.source() == AudienceCriterion.Source.ANSWER).map(AudienceCriterion::key).toList();

    private static final Map<String, AudienceCriterion> BY_KEY;

    static {
        Map<String, AudienceCriterion> byKey = new LinkedHashMap<>();
        ALL.forEach(c -> {
            if (byKey.put(c.key(), c) != null) {
                throw new IllegalStateException("Two criteria named " + c.key());
            }
        });
        BY_KEY = Map.copyOf(byKey);
    }

    public static Optional<AudienceCriterion> find(String key) {
        return Optional.ofNullable(key == null ? null : BY_KEY.get(key));
    }

    /** Q119d: the key every custom item is managed and charged as (criterion.QbSponsorCriteria.RULE_KEY). */
    public static final String CUSTOM_RULE = "custom";

    /**
     * The rules headquarters manage and price (Q47c): each built-in criterion, and the custom items as one. Their order
     * is the default one (until headquarters set their own), and is board S11's 「加条件」: 城市 · 邮编 · 年龄 · 性别 ·
     * 使用的语言 · 职业 · 兴趣, then 在我这里's five (P30), then 在好好学习吧's three, then the custom items (Q119r). Every criterion of {@link #ALL} is in it.
     */
    public static final List<String> RULE_KEYS = List.of(CITY, POSTAL, AGE, GENDER, LANGUAGE, OCCUPATION,
        INTEREST, HERE_ANSWERED, HERE_PASSED, HERE_ANSWERS, HERE_TIER, HERE_ACHIEVEMENT, TENURE, PASSES, PLATFORM_ACHIEVEMENT, CUSTOM_RULE);

    /** Whether a key is a rule's (a built-in criterion's, or the custom items'). */
    public static boolean isRule(String key) {
        return key != null && RULE_KEYS.contains(key);
    }

    /** The rule a criterion's key is managed and charged by: a custom item's (c-…) is the custom items' one. */
    public static String ruleOf(String criterionKey) {
        return criterionKey != null && criterionKey.startsWith("c-") ? CUSTOM_RULE : criterionKey;
    }

    /**
     * A publication's condition as the processes take it: options of a {@link AudienceCriterion.Kind#SET} criterion,
     * or the bounds of a {@link AudienceCriterion.Kind#RANGE} one.
     */
    public record ConditionInput(String key, @Size(max = 20) List<String> options, Integer min, Integer max) {
        public ConditionInput {
            // Not List.copyOf: a null option is the checks' to report (QB_AUDIENCE_OPTION), not an exception.
            options = options == null ? null : Collections.unmodifiableList(new ArrayList<>(options));
        }
    }

    /** What a taker tells of one criterion: their options, or their number (a birth year). */
    public record AnswerInput(String key, @Size(max = 20) List<String> options, Integer number) {
        public AnswerInput {
            options = options == null ? null : Collections.unmodifiableList(new ArrayList<>(options));
        }
    }

    /** Every problem of a publication's conditions at once, with the paths the page knows ({@code criteria[0].min}). */
    public static List<Violation> conditionProblems(List<ConditionInput> conditions) {
        return conditionProblems(conditions, Map.of());
    }

    /**
     * The same, with the publisher's custom items (Q119d) as further criteria by their keys (only those they may
     * choose: their own, active).
     */
    public static List<Violation> conditionProblems(List<ConditionInput> conditions,
        Map<String, AudienceCriterion> custom) {
        return conditionProblems(conditions, custom, Map.of());
    }

    /**
     * The same, where {@code allowed} names, for a criterion of open options, the only options that may be chosen now
     * (Q119r: the platform's achievements in use); a criterion it does not name takes any option of its form.
     */
    public static List<Violation> conditionProblems(List<ConditionInput> conditions,
        Map<String, AudienceCriterion> custom, Map<String, Set<String>> allowed) {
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
            Optional<AudienceCriterion> criterion = find(key).or(() -> Optional.ofNullable(
                key == null ? null : custom.get(key)));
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
            if (criterion.get().kind() == AudienceCriterion.Kind.SET) {
                List<String> options = condition.options() == null ? List.of() : condition.options();
                if (options.isEmpty() || condition.min() != null || condition.max() != null) {
                    problems.add(violation(path + ".options", AudienceCodes.OPTIONS_REQUIRED, "Choose at least one "
                        + "option", Map.of("key", criterion.get().key())));
                }
                Set<String> known = allowed.get(criterion.get().key());
                for (String option : options) {
                    if (!criterion.get().allows(option) || (known != null && !known.contains(option))) {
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

    /** Every problem of what a taker tells at once ({@code profileAnswers[0].number}); {@code year} bounds a birth year. */
    public static List<Violation> answerProblems(List<AnswerInput> answers, int year) {
        List<Violation> problems = new ArrayList<>();
        if (answers == null) {
            return problems;
        }
        Set<String> seen = new HashSet<>();
        for (int i = 0; i < answers.size(); i++) {
            AnswerInput answer = answers.get(i);
            String path = "profileAnswers[" + i + "]";
            // Q119r: a city comes with the profile, the derived ones from what the taker did: never told here.
            Optional<AudienceCriterion> criterion = find(answer == null ? null : answer.key())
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
                int latest = year - MIN_AGE;
                if (answer.number() == null || answer.number() < EARLIEST_BIRTH_YEAR || answer.number() > latest
                    || (answer.options() != null && !answer.options().isEmpty())) {
                    problems.add(violation(path + ".number", AudienceCodes.BIRTH_YEAR, "A birth year from "
                        + EARLIEST_BIRTH_YEAR + " to " + latest, Map.of("min", EARLIEST_BIRTH_YEAR, "max", latest)));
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
