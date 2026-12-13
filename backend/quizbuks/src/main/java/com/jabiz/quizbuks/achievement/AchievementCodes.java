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
    /** The rule has an item only the official Sponsor's achievements may have (RecordRule#OFFICIAL_ITEMS). */
    public static final String RULE_OFFICIAL = "QB_ACHIEVEMENT_RULE_OFFICIAL";

    /** Q118d-2: the award is revoked already. */
    public static final String ALREADY_REVOKED = "QB_ACHIEVEMENT_ALREADY_REVOKED";
    /** Q118d-2: a request to revoke the award is in review already. */
    public static final String REVOKE_PENDING = "QB_ACHIEVEMENT_REVOKE_PENDING";
    /** Q118d-2: one's own achievement is revoked by another member. */
    public static final String REVOKE_OWN = "QB_ACHIEVEMENT_REVOKE_OWN";
    /** Q118d-2: the achievement is being judged again already. */
    public static final String REAWARD_RUNNING = "QB_ACHIEVEMENT_REAWARD_RUNNING";
    /** Q118d-2: only an achievement in use with a rule on the answers is judged again. */
    public static final String REAWARD_NO_RULE = "QB_ACHIEVEMENT_REAWARD_NO_RULE";

    public static final List<String> CODES = List.of(NAME_REQUIRED, LIMIT, CHANGED, RETIRED, RULE_INVALID, RULE_TREE,
        RULE_OFFICIAL,
        ALREADY_REVOKED, REVOKE_PENDING, REVOKE_OWN, REAWARD_RUNNING, REAWARD_NO_RULE);

    private AchievementCodes() {
    }
}
