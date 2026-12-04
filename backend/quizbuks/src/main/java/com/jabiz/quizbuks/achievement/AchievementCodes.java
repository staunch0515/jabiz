package com.jabiz.quizbuks.achievement;

import java.util.List;

/** The rule codes of the achievements (Q118a2), each with its texts in the three languages. */
public final class AchievementCodes {

    /** Every language given is blank, or none is given. */
    public static final String NAME_REQUIRED = "QB_ACHIEVEMENT_NAME_REQUIRED";
    /** The catalog has {@code qb.achievement.sponsor.max} achievements. */
    public static final String LIMIT = "QB_ACHIEVEMENT_LIMIT";
    /** The achievement changed since the caller read it. */
    public static final String CHANGED = "QB_ACHIEVEMENT_CHANGED";
    /** A retired achievement is not renamed. */
    public static final String RETIRED = "QB_ACHIEVEMENT_RETIRED";

    /** Q118d: the rule on the answers cannot be met (no item, a count out of range, an unknown item...). */
    public static final String RULE_INVALID = "QB_ACHIEVEMENT_RULE_INVALID";
    /** Q118d: the rule is limited to a map that is not the owner's. */
    public static final String RULE_TREE = "QB_ACHIEVEMENT_RULE_TREE";

    public static final List<String> CODES = List.of(NAME_REQUIRED, LIMIT, CHANGED, RETIRED, RULE_INVALID, RULE_TREE);

    private AchievementCodes() {
    }
}
