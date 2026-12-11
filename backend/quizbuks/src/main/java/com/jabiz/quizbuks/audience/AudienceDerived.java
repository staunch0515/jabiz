package com.jabiz.quizbuks.audience;

import java.time.Instant;
import java.time.YearMonth;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.TreeSet;

/**
 * Q119r: a taker's rows of the derived criteria (board S11's 使用的语言 and 在好好学习吧), never stored: worked out from
 * their account and what they did, and matched as if they were profile rows ({@link AudienceMatch}). The templates
 * that list and count ({@code qb.app.feed}, {@code qb.app.publication}, {@code qb.system.audience-count}) write the
 * same in SQL; {@code AudienceIT} compares them.
 *
 * <ul>
 *   <li>{@code language}: the account's language (its mail language, the part before "-"), else
 *       {@link AudienceCriteria#FALLBACK_LANGUAGE};</li>
 *   <li>{@code tenure}: the month the taker became a scholar, as {@link AudienceCriterion#monthNumber}: their first
 *       lighting (not revoked) of the scholar gate's node ({@code qb.tree.gate.scholar-node}), else their profile's
 *       creation; none without a profile;</li>
 *   <li>{@code passes}: how many publications they passed (their own attempts, not a Sponsor's on their behalf), at
 *       most {@link AudienceCriteria#MAX_PASSES};</li>
 *   <li>{@code platformAchievement}: the achievements of the official Sponsor ({@code qb.achievement.official-owner})
 *       they hold now (an award not revoked);</li>
 *   <li>P30, 「在我这里」, only for the publication's publisher ({@link Here}; the templates' {@code m_owner}):
 *       {@code hereAnswered} / {@code herePassed} the quizzes of their own submitted (passed) attempts at its
 *       publications (not on their behalf; an expired attempt is not submitted), {@code hereAnswers} how many such
 *       attempts (at most {@link AudienceCriteria#MAX_HERE_ANSWERS}), {@code hereTier} the nodes of its graphs they lit
 *       (not revoked) and {@code hereAchievement} its achievements they hold.</li>
 * </ul>
 */
public final class AudienceDerived {

    /**
     * What the rows come from.
     *
     * @param locale               the account's language, as stored (null: none chosen)
     * @param scholarSince         the first lighting of the scholar gate's node not revoked; null for none
     * @param profileCreatedAt     the profile's creation; null without a profile
     * @param passedPublications   the publications of the taker's passed attempts
     * @param platformAchievements the official Sponsor's achievements the taker holds
     */
    public record Sources(String locale, Instant scholarSince, Instant profileCreatedAt,
        Collection<String> passedPublications, Collection<String> platformAchievements, Here here) {

        public Sources(String locale, Instant scholarSince, Instant profileCreatedAt,
            Collection<String> passedPublications, Collection<String> platformAchievements) {
            this(locale, scholarSince, profileCreatedAt, passedPublications, platformAchievements, null);
        }
    }

    /**
     * P30: what the taker did with one publisher (the publication's), for 「在我这里」.
     *
     * @param answeredQuizzes the publisher's quizzes of the taker's own submitted attempts
     * @param passedQuizzes   of those, the ones passed
     * @param submitted       how many own submitted attempts at the publisher's publications
     * @param litNodes        the nodes of the publisher's graphs the taker lit, not revoked
     * @param achievements    the publisher's achievements the taker holds (an award not revoked)
     */
    public record Here(Collection<String> answeredQuizzes, Collection<String> passedQuizzes, int submitted,
        Collection<String> litNodes, Collection<String> achievements) {}

    /** The derived rows, one per criterion (several achievements). */
    public static List<AudienceMatch.ProfileRow> rows(Sources sources) {
        List<AudienceMatch.ProfileRow> rows = new ArrayList<>();
        rows.add(new AudienceMatch.ProfileRow(AudienceCriteria.LANGUAGE, language(sources.locale()), null));
        Instant since = sources.scholarSince() != null ? sources.scholarSince() : sources.profileCreatedAt();
        if (since != null) {
            rows.add(new AudienceMatch.ProfileRow(AudienceCriteria.TENURE, null,
                AudienceCriterion.monthNumber(YearMonth.from(since.atZone(ZoneOffset.UTC)))));
        }
        int passes = sources.passedPublications() == null ? 0 : Set.copyOf(sources.passedPublications()).size();
        rows.add(new AudienceMatch.ProfileRow(AudienceCriteria.PASSES, null,
            Math.min(passes, AudienceCriteria.MAX_PASSES)));
        if (sources.platformAchievements() != null) {
            for (String achievement : new TreeSet<>(sources.platformAchievements())) {
                rows.add(new AudienceMatch.ProfileRow(AudienceCriteria.PLATFORM_ACHIEVEMENT, achievement, null));
            }
        }
        Here here = sources.here();
        if (here != null) {
            options(rows, AudienceCriteria.HERE_ANSWERED, here.answeredQuizzes());
            options(rows, AudienceCriteria.HERE_PASSED, here.passedQuizzes());
            rows.add(new AudienceMatch.ProfileRow(AudienceCriteria.HERE_ANSWERS, null,
                Math.min(Math.max(here.submitted(), 0), AudienceCriteria.MAX_HERE_ANSWERS)));
            options(rows, AudienceCriteria.HERE_TIER, here.litNodes());
            options(rows, AudienceCriteria.HERE_ACHIEVEMENT, here.achievements());
        }
        return List.copyOf(rows);
    }

    private static void options(List<AudienceMatch.ProfileRow> rows, String key, Collection<String> options) {
        if (options != null) {
            new TreeSet<>(options).forEach(option -> rows.add(new AudienceMatch.ProfileRow(key, option, null)));
        }
    }

    /** P30: whether a criterion's rows are the publication's publisher's (「在我这里」). */
    public static boolean here(String key) {
        return AudienceCriteria.HERE_KEYS.contains(key);
    }

    /** The language of a stored locale ({@code zh-CN} → {@code zh}); none → the fallback. */
    public static String language(String locale) {
        String text = locale == null ? "" : locale.trim();
        if (text.isEmpty()) {
            return AudienceCriteria.FALLBACK_LANGUAGE;
        }
        return text.replace('_', '-').split("-", -1)[0].toLowerCase(Locale.ROOT);
    }

    /** Whether conditions name a derived criterion (only then does a process read the sources). */
    public static boolean needed(Collection<String> conditionKeys) {
        return conditionKeys.stream().anyMatch(AudienceDerived::derived);
    }

    /** Whether a criterion's rows are derived. */
    public static boolean derived(String key) {
        return AudienceCriteria.find(key).map(c -> c.source() == AudienceCriterion.Source.DERIVED).orElse(false);
    }

    private AudienceDerived() {}
}
