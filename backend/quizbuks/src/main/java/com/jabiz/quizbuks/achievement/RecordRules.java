package com.jabiz.quizbuks.achievement;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Set;

/**
 * Q118d (docs/quizbuks/plans/Q118-multiple-trees.md §2.6): what a person's answers to an owner's publications count, and
 * whether a rule on them is met, in plain Java. The one definition of which attempts count ({@link #counts}): finished
 * and scored, not a survey, not answered for a Sponsor ({@code onBehalfOf}), the owner's own, and within the rule's
 * scope. Counted again from the attempts on every evaluation, never added to: a run that repeats counts the same.
 */
public final class RecordRules {

    /** The reward statuses whose reward counts as Kudos got (the four ways a reward is worth Kudos; pending: not yet). */
    public static final Set<String> KUDOS_STATUSES = Set.of("PAID", "CASH", "REDEEM", "DIGITAL");

    private RecordRules() {}

    /**
     * An attempt as the rules see it.
     *
     * @param publisherId  the owner of the publication answered
     * @param survey       whether the publication is a survey (not scored: never counted)
     * @param treeId       the map the publication is bound to (none for none)
     * @param onBehalfOf   the Sponsor it was answered for (never counted)
     * @param submittedAt  when it was submitted (none: not finished)
     * @param score        the score (none: not scored)
     * @param fullScore    the full score
     * @param rewardStatus the reward's status
     * @param reward       the reward's worth in Kudos
     */
    public record Attempt(String publisherId, boolean survey, String treeId, String onBehalfOf, Instant submittedAt,
        BigDecimal score, BigDecimal fullScore, boolean passed, String rewardStatus, BigDecimal reward) {}

    /** What a person's answers counted: finished, passed, perfect, the sum of the shares in percent, the Kudos got. */
    public record Tally(int finished, int passed, int perfect, BigDecimal percentSum, BigDecimal kudos) {

        public static final Tally NONE = new Tally(0, 0, 0, BigDecimal.ZERO, BigDecimal.ZERO);

        public Tally {
            percentSum = percentSum == null ? BigDecimal.ZERO : percentSum;
            kudos = kudos == null ? BigDecimal.ZERO : kudos;
        }

        /** The average share of the full score in percent, rounded down; 0 for no attempt. */
        public int average() {
            return finished == 0 ? 0 : percentSum.divide(BigDecimal.valueOf(finished), 0, RoundingMode.DOWN).intValue();
        }
    }

    /** One item of a rule: how far the person is ({@code done}) of what it asks ({@code need}). */
    public record Item(String item, long done, long need) {

        public boolean met() {
            return done >= need;
        }
    }

    /** Whether an attempt counts for a rule of this owner and scope (a rule without {@code sinceScholar}). */
    public static boolean counts(Attempt attempt, String ownerId, RecordRule scope) {
        return counts(attempt, ownerId, scope, null);
    }

    /**
     * Whether an attempt counts for a rule of this owner and scope. {@code scholarSince} is when the person lit the
     * scholar's gate node (none: not lit), read only by a rule with {@code sinceScholar}; {@code allPublishers} counts
     * every publisher's publication, not only the owner's.
     */
    public static boolean counts(Attempt attempt, String ownerId, RecordRule scope, Instant scholarSince) {
        if (attempt.survey() || attempt.onBehalfOf() != null || attempt.submittedAt() == null
            || attempt.score() == null || attempt.fullScore() == null || attempt.fullScore().signum() <= 0
            || ownerId == null || (!scope.allPublishers() && !ownerId.equals(attempt.publisherId()))) {
            return false;
        }
        if (scope.treeId() != null && !scope.treeId().equals(attempt.treeId())) {
            return false;
        }
        if (scope.sinceScholar() && (scholarSince == null || attempt.submittedAt().isBefore(scholarSince))) {
            return false;
        }
        return scope.since() == null || !attempt.submittedAt().isBefore(scope.since());
    }

    /** What the attempts that count for this owner and the rule's scope add up to (no {@code sinceScholar}). */
    public static Tally tally(Collection<Attempt> attempts, String ownerId, RecordRule scope) {
        return tally(attempts, ownerId, scope, null);
    }

    /** What the attempts that count for this owner and the rule's scope add up to. */
    public static Tally tally(Collection<Attempt> attempts, String ownerId, RecordRule scope, Instant scholarSince) {
        int finished = 0;
        int passed = 0;
        int perfect = 0;
        BigDecimal percentSum = BigDecimal.ZERO;
        BigDecimal kudos = BigDecimal.ZERO;
        for (Attempt attempt : attempts) {
            if (!counts(attempt, ownerId, scope, scholarSince)) {
                continue;
            }
            finished++;
            if (attempt.passed()) {
                passed++;
            }
            if (attempt.score().compareTo(attempt.fullScore()) >= 0) {
                perfect++;
            }
            percentSum = percentSum.add(attempt.score().multiply(BigDecimal.valueOf(100))
                .divide(attempt.fullScore(), 4, RoundingMode.HALF_EVEN));
            if (attempt.reward() != null && KUDOS_STATUSES.contains(attempt.rewardStatus())) {
                kudos = kudos.add(attempt.reward());
            }
        }
        return new Tally(finished, passed, perfect, percentSum, kudos);
    }

    /** Each item of the rule and how far the tally is; the average's item counts once it has its attempts. */
    public static List<Item> progress(RecordRule rule, Tally tally) {
        List<Item> items = new ArrayList<>();
        if (rule.finished() != null) {
            items.add(new Item(RecordRule.FINISHED, tally.finished(), rule.finished()));
        }
        if (rule.passed() != null) {
            items.add(new Item(RecordRule.PASSED, tally.passed(), rule.passed()));
        }
        if (rule.perfect() != null) {
            items.add(new Item(RecordRule.PERFECT, tally.perfect(), rule.perfect()));
        }
        if (rule.averagePercent() != null) {
            items.add(new Item(RecordRule.AVERAGE_MIN, tally.finished(), rule.averageMin()));
            items.add(new Item(RecordRule.AVERAGE_PERCENT, tally.finished() == 0 ? 0 : tally.average(),
                rule.averagePercent()));
        }
        if (rule.kudos() != null) {
            items.add(new Item(RecordRule.KUDOS, tally.kudos().longValue(), rule.kudos().longValue()));
        }
        return List.copyOf(items);
    }

    /** Whether the tally meets every item of the rule. */
    public static boolean met(RecordRule rule, Tally tally) {
        return progress(rule, tally).stream().allMatch(Item::met);
    }
}
