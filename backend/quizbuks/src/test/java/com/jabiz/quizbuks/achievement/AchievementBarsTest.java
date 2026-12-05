package com.jabiz.quizbuks.achievement;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.Test;

class AchievementBarsTest {

    @Test
    void aManualRevocationBarsItsAchievement() {
        assertThat(AchievementBars.barred(List.of(new AchievementBars.Revocation(QbAchievements.MANUAL, "a1"))))
            .containsExactly("a1");
    }

    @Test
    void aRevocationThatFollowedItsLitRecordBarsNothing() {
        assertThat(AchievementBars.barred(List.of(
            new AchievementBars.Revocation(QbAchievements.LIT, "a1"),
            // Written before Q118d-2: no kind, read as LIT.
            new AchievementBars.Revocation(null, null),
            new AchievementBars.Revocation(QbAchievements.MANUAL, "a2")))).containsExactly("a2");
    }

    @Test
    void noRevocationsNoBars() {
        assertThat(AchievementBars.barred(List.of())).isEmpty();
    }
}
