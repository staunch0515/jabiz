package com.jabiz.quizbuks.audience;

import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.regex.Pattern;

/**
 * One kind of condition a publication may set on takers, as the checks need it: a plugin's ({@link AudiencePlugins}),
 * one kept as data ({@link AudienceCatalog}) or a Sponsor's own item ({@code criterion.CriterionRules}). A taker who has
 * nothing under its key never meets it: the more a profile tells, the more publications it opens. Whether a taker meets
 * one is the templates' alone ({@code qb.system.audience-match} and those built with it, {@code audience/README.md}).
 *
 * @param key      the name shared by the profile's rows and the publications' conditions
 * @param kind     options, a range, or named parameters
 * @param source   where a taker's rows of it come from
 * @param multiple whether a taker may have several options (interests) or one (gender)
 * @param options  the options of a {@link Kind#SET} criterion with a fixed list; empty otherwise
 * @param pattern  the form every option has, when they are no fixed list (a postal code); null otherwise
 * @param values   the list the options of a {@link Kind#SET} criterion are of (the publisher's quizzes); null otherwise
 * @param min      the lowest bound a {@link Kind#RANGE} takes
 * @param max      the highest bound a {@link Kind#RANGE} takes
 * @param measure  how a {@link Kind#RANGE} reads the profile's number
 * @param params   the parameters of a {@link Kind#PARAMS} criterion
 */
public record AudienceCriterion(String key, Kind kind, Source source, boolean multiple, List<String> options,
    Pattern pattern, Values values, Integer min, Integer max, Measure measure, List<Param> params) {

    /** Options to choose among, a number within bounds, or parameters the criterion's calculation takes. */
    public enum Kind { SET, RANGE, PARAMS }

    /**
     * How a range reads the profile's number: as it is, or as the years since it, so that an age follows the calendar
     * while the profile keeps the birth year. The templates read it from the condition's row.
     */
    public enum Measure { VALUE, YEARS_SINCE }

    /**
     * Where a taker's rows come from. {@link #ANSWER}: what they tell ({@code QB_PROFILE_ATTRIBUTES_SAVE});
     * {@link #PROFILE}: written with their profile ({@code QB_PROFILE_SAVE}: the city, the postal code);
     * {@link #COMPUTED}: never stored, worked out by the plugin's calculation from what they did.
     */
    public enum Source { ANSWER, PROFILE, COMPUTED }

    /** A list options come from: the rows of {@code kind} of a template the caller (a Sponsor) may run. */
    public record Values(String template, String kind) {
        public Values {
            Objects.requireNonNull(template, "template must not be null");
            Objects.requireNonNull(kind, "kind must not be null");
        }
    }

    /** One parameter: a value of a list, or a whole number within bounds. */
    public record Param(String name, Values values, Integer min, Integer max) {
        public Param {
            Objects.requireNonNull(name, "name must not be null");
            if ((values == null) != (min != null && max != null && min <= max)) {
                throw new IllegalArgumentException("A parameter has a list or two bounds: " + name);
            }
        }
    }

    public AudienceCriterion {
        Objects.requireNonNull(key, "key must not be null");
        Objects.requireNonNull(kind, "kind must not be null");
        Objects.requireNonNull(source, "source must not be null");
        options = List.copyOf(options == null ? List.of() : options);
        params = List.copyOf(params == null ? List.of() : params);
        int lists = (options.isEmpty() ? 0 : 1) + (pattern == null ? 0 : 1) + (values == null ? 0 : 1);
        boolean bounds = min != null && max != null && min <= max && measure != null;
        boolean none = min == null && max == null && measure == null;
        boolean sound = switch (kind) {
            case SET -> lists == 1 && none && params.isEmpty();
            case RANGE -> lists == 0 && bounds && params.isEmpty();
            case PARAMS -> lists == 0 && none && !params.isEmpty();
        };
        if (!sound) {
            throw new IllegalArgumentException("A criterion has one list of options, two bounds or parameters, as its "
                + "kind says: " + key);
        }
    }

    /** Options of a fixed list: one per taker, or several. */
    public static AudienceCriterion options(String key, Source source, boolean multiple, List<String> options) {
        return new AudienceCriterion(key, Kind.SET, source, multiple, options, null, null, null, null, null, null);
    }

    /** Options of one form. */
    public static AudienceCriterion open(String key, Source source, boolean multiple, String pattern) {
        return new AudienceCriterion(key, Kind.SET, source, multiple, null, Pattern.compile(pattern), null, null, null,
            null, null);
    }

    /** Options of a list read from the data. */
    public static AudienceCriterion listed(String key, Source source, boolean multiple, Values values) {
        return new AudienceCriterion(key, Kind.SET, source, multiple, null, null, values, null, null, null, null);
    }

    /** A number of the taker's, read by {@code measure}. */
    public static AudienceCriterion range(String key, Source source, int min, int max, Measure measure) {
        return new AudienceCriterion(key, Kind.RANGE, source, false, null, null, null, min, max, measure, null);
    }

    /** What a calculation takes by name. */
    public static AudienceCriterion params(String key, Source source, List<Param> params) {
        return new AudienceCriterion(key, Kind.PARAMS, source, false, null, null, null, null, null, null, params);
    }

    /**
     * Whether {@code option} is one of the criterion's: in its list, of its form, or (a list read from the data) among
     * {@code listed}, the ids found of each list; nothing is when its list was not read.
     */
    public boolean allows(String option, Map<Values, java.util.Set<String>> listed) {
        if (option == null) {
            return false;
        }
        return values != null ? listed.getOrDefault(values, java.util.Set.of()).contains(option)
            : pattern != null ? pattern.matcher(option).matches() : options.contains(option);
    }

    /** The same for a criterion whose options are no list read from the data. */
    public boolean allows(String option) {
        return allows(option, Map.of());
    }

    /** Every list the criterion's values are checked against. */
    public List<Values> lists() {
        return values != null ? List.of(values)
            : params.stream().map(Param::values).filter(Objects::nonNull).distinct().toList();
    }
}
