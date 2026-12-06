package com.jabiz.quizbuks.audience;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class AudienceCountTest {

    @Test
    void underTheThresholdOnlySaysFewer() {
        assertThat(AudienceCount.of(0)).isEqualTo(new AudienceCount(null, 20, java.util.List.of()));
        assertThat(AudienceCount.of(19)).isEqualTo(new AudienceCount(null, 20, java.util.List.of()));
    }

    @Test
    void otherwiseRoundsDownToTens() {
        assertThat(AudienceCount.of(20)).isEqualTo(new AudienceCount(20L, null, java.util.List.of()));
        assertThat(AudienceCount.of(29)).isEqualTo(new AudienceCount(20L, null, java.util.List.of()));
        assertThat(AudienceCount.of(1234)).isEqualTo(new AudienceCount(1230L, null, java.util.List.of()));
    }

    @org.junit.jupiter.api.Test
    void roundsEveryStepAsTheTotal() {
        AudienceCount count = AudienceCount.of(25, java.util.List.of("gender", "c-ab"), java.util.List.of(1234L, 7L));
        assertThat(count.count()).isEqualTo(20L);
        assertThat(count.steps()).containsExactly(new AudienceCount.Step("gender", 1230L, null),
            new AudienceCount.Step("c-ab", null, 20));
    }

    @org.junit.jupiter.api.Test
    void theRegionsReachIsRoundedAsTheStepsAre() {
        assertThat(AudienceCount.of(25, java.util.List.of(), java.util.List.of(), 9_612L).reached())
            .isEqualTo(new AudienceCount.Step("regions", 9_610L, null));
        assertThat(AudienceCount.of(5, java.util.List.of(), java.util.List.of(), 7L).reached())
            .isEqualTo(new AudienceCount.Step("regions", null, 20));
        assertThat(AudienceCount.of(5).reached()).isNull();
    }
}
