package com.jabiz.quizbuks.criterion;

import java.util.List;

/** The rule codes of the custom items (Q119d), each with its texts in the three languages. */
public final class CriterionCodes {

    /** The question is blank in every language. */
    public static final String QUESTION_REQUIRED = "QB_CRITERION_QUESTION_REQUIRED";
    /** The short name is blank in every language, or too long (Q119q). */
    public static final String NAME_REQUIRED = "QB_CRITERION_NAME_REQUIRED";
    /** Not one of SINGLE, MULTI or NUMBER, or a change of kind the item does not allow ({@link CriterionRules#kindChange}). */
    public static final String KIND = "QB_CRITERION_KIND";
    /** An item of options has from two to {@link CriterionRules#MAX_OPTIONS}; a number has none. */
    public static final String OPTIONS = "QB_CRITERION_OPTIONS";
    /** An option's name is blank in every language, or too long. */
    public static final String OPTION_TEXT = "QB_CRITERION_OPTION_TEXT";
    /** Somebody answered the item: its options are only added, never removed. */
    public static final String OPTION_IN_USE = "QB_CRITERION_OPTION_IN_USE";
    /** An option's code that the item does not have. */
    public static final String OPTION_UNKNOWN = "QB_CRITERION_OPTION_UNKNOWN";
    /** A number's bounds: both given, from 0 to 999999, the lower under the upper. */
    public static final String BOUNDS = "QB_CRITERION_BOUNDS";
    /** A number's bounds are set when the item is made. */
    public static final String BOUNDS_FIXED = "QB_CRITERION_BOUNDS_FIXED";
    /** The breaks the numbers are counted by: ascending, within the bounds, at most {@link CriterionRules#MAX_BREAKS}. */
    public static final String BREAKS = "QB_CRITERION_BREAKS";
    /** The Sponsor has {@code qb.criterion.custom.max} items. */
    public static final String LIMIT = "QB_CRITERION_LIMIT";
    /** The item changed since the caller read it. */
    public static final String CHANGED = "QB_CRITERION_CHANGED";
    /** A disabled item is neither changed, nor answered, nor chosen for a publication. */
    public static final String DISABLED = "QB_CRITERION_DISABLED";
    /** An answer that is not an option of the item, more than one of a single choice, or a number out of its bounds. */
    public static final String ANSWER = "QB_CRITERION_ANSWER";
    /** The Sponsor has no item of this key, or the item is given twice. */
    public static final String UNKNOWN = "QB_CRITERION_UNKNOWN";
    /** The taker's answers to custom items would be more than {@link CriterionRules#MAX_ANSWER_ROWS} rows. */
    public static final String ANSWERS_TOO_MANY = "QB_CRITERION_ANSWERS_TOO_MANY";
    /** Neither a Sponsor's page nor a publication of theirs was given, or it names nobody. */
    public static final String SPONSOR = "QB_CRITERION_SPONSOR";

    public static final List<String> CODES = List.of(QUESTION_REQUIRED, NAME_REQUIRED, KIND, OPTIONS, OPTION_TEXT, OPTION_IN_USE,
        OPTION_UNKNOWN, BOUNDS, BOUNDS_FIXED, BREAKS, LIMIT, CHANGED, DISABLED, ANSWER, UNKNOWN, ANSWERS_TOO_MANY,
        SPONSOR);

    private CriterionCodes() {
    }
}
