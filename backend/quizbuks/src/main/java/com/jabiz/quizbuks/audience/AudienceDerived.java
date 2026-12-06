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
 *       they hold now (an award not revoked).</li>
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
        Collection<String> passedPublications, Collection<String> platformAchievements) {}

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
        return List.copyOf(rows);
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
