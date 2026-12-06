package com.jabiz.quizbuks.audience;

import java.time.YearMonth;
import java.util.List;
import java.util.Objects;
import java.util.regex.Pattern;

/**
 * One kind of condition a publication may set on the takers' profiles (docs/quizbuks/plans/Q47-audience.md,
 * D-Q47-2). A taker's profile holds, under the same key, the options they chose ({@link Kind#SET}) or one number
 * ({@link Kind#RANGE}); a publication's condition names options (any of them matches) or bounds. A taker who told
 * nothing for the key never matches it: the more the profile tells, the more publications it opens.
 *
 * <p>Adding a criterion is registering one in {@link AudienceCriteria} with its messages; the matching
 * ({@link AudienceMatch}, the templates), the counting and the pages read these definitions and need no change.
 *
 * @param key        the name shared by the profile's rows and the publication's conditions
 * @param kind       options or a range
 * @param options    the options of a {@link Kind#SET} criterion, in the order the pages show them
 * @param multiple   whether a taker may choose several options (interests) or one (gender)
 * @param min        the lowest bound a publication may set ({@link Kind#RANGE})
 * @param max        the highest bound a publication may set ({@link Kind#RANGE})
 * @param measure    how a range reads the profile's number ({@link Kind#RANGE})
 * @param billingKey the item a publication using the criterion would be charged for (Q47c); null for a free one
 * @param source     where the profile's rows come from (Q119r): the taker's answers, their profile, or what they did
 * @param pattern    Q119r: for a {@link Kind#SET} criterion whose options are not a fixed list (a city, an
 *                   achievement), the form every option has; null for a fixed list
 */
public record AudienceCriterion(String key, Kind kind, List<String> options, boolean multiple, Integer min, Integer max,
    Measure measure, String billingKey, Source source, Pattern pattern) {

    /** Options to choose among, or a number within bounds. */
    public enum Kind { SET, RANGE }

    /**
     * How a range criterion reads the profile's number: as it is, or as the years since it, so that an age follows
     * the calendar while the profile keeps the birth year. The templates read it from the condition's row.
     */
    public enum Measure { VALUE, YEARS_SINCE, MONTHS_SINCE }

    /**
     * Q119r: where a taker's rows of the criterion come from. {@link #ANSWER}: what they tell
     * ({@code QB_PROFILE_ATTRIBUTES_SAVE}); {@link #PROFILE}: written with their profile ({@code QB_PROFILE_SAVE}, the
     * city); {@link #DERIVED}: never stored, worked out from their account and what they did, the same way by the
     * templates and {@link AudienceDerived}.
     */
    public enum Source { ANSWER, PROFILE, DERIVED }

    public AudienceCriterion {
        Objects.requireNonNull(key, "key must not be null");
        Objects.requireNonNull(kind, "kind must not be null");
        options = List.copyOf(options == null ? List.of() : options);
        source = source == null ? Source.ANSWER : source;
        if (kind == Kind.SET && (options.isEmpty() == (pattern == null) || min != null || max != null
            || measure != null)) {
            throw new IllegalArgumentException("An option criterion has options and no bounds: " + key);
        }
        if (kind == Kind.RANGE && (!options.isEmpty() || pattern != null || min == null || max == null || min > max
            || measure == null)) {
            throw new IllegalArgumentException("A range criterion has bounds and a measure, no options: " + key);
        }
    }

    /** An option criterion: one option per taker, or several. */
    public static AudienceCriterion options(String key, boolean multiple, String billingKey, String... options) {
        return new AudienceCriterion(key, Kind.SET, List.of(options), multiple, null, null, null, billingKey,
            Source.ANSWER, null);
    }

    /** Q119r: an option criterion whose options are not a fixed list but have a form ({@code pattern}). */
    public static AudienceCriterion open(String key, String pattern, Source source, String billingKey) {
        return new AudienceCriterion(key, Kind.SET, List.of(), true, null, null, null, billingKey, source,
            Pattern.compile(pattern));
    }

    /** Q119r: this criterion with its rows from {@code source}. */
    public AudienceCriterion from(Source source) {
        return new AudienceCriterion(key, kind, options, multiple, min, max, measure, billingKey, source, pattern);
    }

    /** Whether {@code option} is one of the criterion's: in its list, or of its form. */
    public boolean allows(String option) {
        return option != null && (pattern == null ? options.contains(option) : pattern.matcher(option).matches());
    }

    /** A range criterion on a number of the profile, read by {@code measure}. */
    public static AudienceCriterion range(String key, int min, int max, Measure measure, String billingKey) {
        return new AudienceCriterion(key, Kind.RANGE, List.of(), false, min, max, measure, billingKey, Source.ANSWER,
            null);
    }

    /**
     * The number a range compares, from the profile's number at {@code at}: the years since a year, the months since a
     * month (its number is {@link #monthNumber}; at most the range's top, so that 「至少 N」, stored as N to the top,
     * keeps holding: the templates write {@code LEAST(…, 120)}), or the number itself.
     */
    public int measured(int profileNumber, YearMonth at) {
        return switch (measure) {
            case YEARS_SINCE -> at.getYear() - profileNumber;
            case MONTHS_SINCE -> Math.min(monthNumber(at) - profileNumber, max);
            default -> profileNumber;
        };
    }

    /** Q119r: a month as one number (year × 12 + month − 1), which the templates write the same way. */
    public static int monthNumber(YearMonth month) {
        return month.getYear() * 12 + month.getMonthValue() - 1;
    }
}
