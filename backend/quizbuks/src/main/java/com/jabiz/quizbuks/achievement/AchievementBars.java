package com.jabiz.quizbuks.achievement;

import com.jabiz.runtime.EntityInstance;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * Q118d-2 (docs/quizbuks/plans/impl/Q118d-2.md §1, decision C): an award revoked by hand bars the person from getting
 * the same achievement again, by any way (a node lit that grants it, the owner's rule on the answers). A revocation
 * that followed its lit record ({@link QbAchievements#LIT}, or none before Q118d-2) bars nothing: another way may give
 * it again. The one definition: every way of writing an award asks it ({@code QB_ACHIEVEMENT_EVALUATE},
 * {@code QB_TREE_EVALUATE}, the award a lit record gives again when another is revoked), and the templates that list
 * awards due write the same condition ({@code kind = 'MANUAL'}). Holding an achievement is unchanged
 * ({@code tree.TreeLights#held}).
 */
public final class AchievementBars {

    /** A revocation of one of the person's awards: its kind and, for a manual one, the achievement. */
    public record Revocation(String kind, String achievementId) {}

    private AchievementBars() {}

    /** The achievements the person is barred from. */
    public static Set<String> barred(Collection<Revocation> revocations) {
        Set<String> barred = new LinkedHashSet<>();
        for (Revocation revocation : revocations) {
            if (QbAchievements.MANUAL.equals(revocation.kind()) && revocation.achievementId() != null) {
                barred.add(revocation.achievementId());
            }
        }
        return barred;
    }

    /** The same, from the rows of {@code QbAchievementAwardRevocation}. */
    public static Set<String> barredBy(List<EntityInstance> revocationRows) {
        return barred(revocationRows.stream().map(row -> new Revocation(text(row.get("kind")),
            text(row.get("achievementId")))).toList());
    }

    private static String text(Object value) {
        return value == null ? null : String.valueOf(value);
    }
}
