package com.jabiz.quizbuks.achievement;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Q118d (docs/quizbuks/plans/Q118-multiple-trees.md §2.6): an achievement's rule on the answers to its owner's
 * publications. One item or several, all to be met: attempts finished, passed, with a perfect score, the average share of
 * the full score over at least {@code averageMin} attempts, and the Kudos the rewards were worth. It may be limited to the
 * publications bound to one of the owner's maps ({@code treeId}) and to the attempts submitted from a time
 * ({@code since}). Stored as JSON on the achievement ({@code recordRule}).
 *
 * <p>Three items only the official Sponsor's achievements ({@code qb.achievement.official-owner}) may have (the requester,
 * 2026-12-13: the platform's levels and achievements, ㊸ / ㊸c): {@code allPublishers} counts the answers to every
 * Sponsor's publications, not the owner's own; {@code sinceScholar} counts only those submitted from the moment the person
 * lit the node {@code qb.tree.gate.scholar-node} names (none before it, and none at all while they have not), so the pass
 * that made them a scholar never counts; {@code conditionOnly} makes the achievement one that only conditions read
 * (the levels' steps): it is never listed to its holder, never issues a certificate and never announces itself.
 *
 * @param finished       attempts finished (submitted and scored), at least
 * @param passed         of them passed, at least
 * @param perfect        of them with the full score, at least
 * @param averagePercent the average of score / full score, in percent, at least (with {@code averageMin})
 * @param averageMin     the attempts the average needs, at least
 * @param kudos          the Kudos the rewards of them were worth, at least
 */
public record RecordRule(Integer finished, Integer passed, Integer perfect, Integer averagePercent,
    Integer averageMin, BigDecimal kudos, String treeId, Instant since, boolean allPublishers, boolean sinceScholar,
    boolean conditionOnly) {

    /** A rule of the owner's own publications (Q118d), with none of the official items. */
    public RecordRule(Integer finished, Integer passed, Integer perfect, Integer averagePercent, Integer averageMin,
        BigDecimal kudos, String treeId, Instant since) {
        this(finished, passed, perfect, averagePercent, averageMin, kudos, treeId, since, false, false, false);
    }

    public static final String FINISHED = "finished";
    public static final String PASSED = "passed";
    public static final String PERFECT = "perfect";
    public static final String AVERAGE_PERCENT = "averagePercent";
    public static final String AVERAGE_MIN = "averageMin";
    public static final String KUDOS = "kudos";
    public static final String TREE_ID = "treeId";
    public static final String SINCE = "since";
    public static final String ALL_PUBLISHERS = "allPublishers";
    public static final String SINCE_SCHOLAR = "sinceScholar";
    public static final String CONDITION_ONLY = "conditionOnly";
    /** The items only the official Sponsor's achievements may have. */
    public static final List<String> OFFICIAL_ITEMS = List.of(ALL_PUBLISHERS, SINCE_SCHOLAR, CONDITION_ONLY);

    /** The largest count an item may ask for. */
    public static final int MAX_COUNT = 100_000;
    public static final BigDecimal MAX_KUDOS = new BigDecimal("1000000000");

    /** The rule written as a map (JSON), the items it has only. */
    public Map<String, Object> toMap() {
        Map<String, Object> map = new LinkedHashMap<>();
        put(map, FINISHED, finished);
        put(map, PASSED, passed);
        put(map, PERFECT, perfect);
        put(map, AVERAGE_PERCENT, averagePercent);
        put(map, AVERAGE_MIN, averageMin);
        put(map, KUDOS, kudos == null ? null : kudos.stripTrailingZeros().toPlainString());
        put(map, TREE_ID, treeId);
        put(map, SINCE, since == null ? null : since.toString());
        put(map, ALL_PUBLISHERS, allPublishers ? Boolean.TRUE : null);
        put(map, SINCE_SCHOLAR, sinceScholar ? Boolean.TRUE : null);
        put(map, CONDITION_ONLY, conditionOnly ? Boolean.TRUE : null);
        return map;
    }

    private static void put(Map<String, Object> map, String key, Object value) {
        if (value != null) {
            map.put(key, value);
        }
    }

    /** The rule a map writes; an unknown key, a value of the wrong kind or no item at all is refused. */
    public static RecordRule parse(Map<String, ?> map) {
        for (String key : map.keySet()) {
            if (!List.of(FINISHED, PASSED, PERFECT, AVERAGE_PERCENT, AVERAGE_MIN, KUDOS, TREE_ID, SINCE, ALL_PUBLISHERS,
                SINCE_SCHOLAR, CONDITION_ONLY).contains(key)) {
                throw new IllegalArgumentException("unknown item " + key);
            }
        }
        RecordRule rule = new RecordRule(count(map.get(FINISHED)), count(map.get(PASSED)), count(map.get(PERFECT)),
            count(map.get(AVERAGE_PERCENT)), count(map.get(AVERAGE_MIN)), amount(map.get(KUDOS)),
            text(map.get(TREE_ID)), time(map.get(SINCE)), flag(map.get(ALL_PUBLISHERS)), flag(map.get(SINCE_SCHOLAR)),
            flag(map.get(CONDITION_ONLY)));
        List<String> problems = rule.problems();
        if (!problems.isEmpty()) {
            throw new IllegalArgumentException(String.join(", ", problems));
        }
        return rule;
    }

    /** What is wrong with the rule; none for a rule that can be met. */
    public List<String> problems() {
        List<String> problems = new ArrayList<>();
        if (finished == null && passed == null && perfect == null && averagePercent == null && kudos == null) {
            problems.add("no item");
        }
        for (Integer count : new Integer[] {finished, passed, perfect, averageMin}) {
            if (count != null && (count < 1 || count > MAX_COUNT)) {
                problems.add("a count out of 1.." + MAX_COUNT);
            }
        }
        if (averagePercent != null && (averagePercent < 1 || averagePercent > 100)) {
            problems.add("averagePercent out of 1..100");
        }
        if ((averagePercent == null) != (averageMin == null)) {
            problems.add("averagePercent and averageMin go together");
        }
        if (kudos != null && (kudos.signum() <= 0 || kudos.compareTo(MAX_KUDOS) > 0
            || kudos.stripTrailingZeros().scale() > 0)) {
            problems.add("kudos a whole number from 1");
        }
        if (treeId != null && treeId.isBlank()) {
            problems.add("treeId blank");
        }
        if (allPublishers && treeId != null) {
            problems.add("allPublishers and treeId do not go together");
        }
        return List.copyOf(problems);
    }

    /**
     * The counts the rule reads: all the owner's publications ({@code ""}), or those of its scope. Rules of the same
     * scope share one count.
     */
    public String scopeKey() {
        List<String> parts = new ArrayList<>();
        if (treeId != null) {
            parts.add("tree:" + treeId);
        }
        if (since != null) {
            parts.add("since:" + since);
        }
        if (allPublishers) {
            parts.add("all");
        }
        if (sinceScholar) {
            parts.add("scholar");
        }
        return String.join("|", parts);
    }

    private static Integer count(Object value) {
        return switch (value) {
            case null -> null;
            case Integer i -> i;
            case Long l when l >= Integer.MIN_VALUE && l <= Integer.MAX_VALUE -> l.intValue();
            case Number n when n.doubleValue() == Math.rint(n.doubleValue()) && Math.abs(n.doubleValue()) < 1e9 ->
                n.intValue();
            case String s when s.matches("-?\\d{1,9}") -> Integer.parseInt(s);
            default -> throw new IllegalArgumentException("not a whole number: " + value);
        };
    }

    /** Whether the rule has any item only the official Sponsor's achievements may have. */
    public boolean official() {
        return allPublishers || sinceScholar || conditionOnly;
    }

    private static boolean flag(Object value) {
        return switch (value) {
            case null -> false;
            case Boolean b -> b;
            case String s when s.equals("true") || s.equals("false") -> Boolean.parseBoolean(s);
            default -> throw new IllegalArgumentException("not true or false: " + value);
        };
    }

    private static BigDecimal amount(Object value) {
        try {
            return value == null ? null : new BigDecimal(String.valueOf(value));
        } catch (NumberFormatException e) {
            throw new IllegalArgumentException("not a number: " + value, e);
        }
    }

    private static String text(Object value) {
        if (value != null && !(value instanceof String)) {
            throw new IllegalArgumentException("not a text: " + value);
        }
        return (String) value;
    }

    private static Instant time(Object value) {
        try {
            return value == null ? null : Instant.parse(String.valueOf(value));
        } catch (RuntimeException e) {
            throw new IllegalArgumentException("not a time: " + value, e);
        }
    }
}
