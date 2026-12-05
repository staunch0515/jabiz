package com.jabiz.quizbuks.publishing;

import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class PrizeNamesTest {

    @Test
    void theNameWrittenElseTheDescriptionsFirstSentence() {
        assertThat(PrizeNames.of(" 拿铁一杯 ", "到店出示。")).isEqualTo("拿铁一杯");
        assertThat(PrizeNames.of(null, "拿铁一杯。到店出示即可")).isEqualTo("拿铁一杯");
        assertThat(PrizeNames.of("  ", "A coffee! At the counter")).isEqualTo("A coffee");
        assertThat(PrizeNames.of(null, "One line\nanother")).isEqualTo("One line");
        assertThat(PrizeNames.of(null, "No end at all")).isEqualTo("No end at all");
        assertThat(PrizeNames.of(null, "A 1.5 kg bag of beans. At the counter.")).isEqualTo("A 1.5 kg bag of beans");
        assertThat(PrizeNames.of(null, "  ")).isNull();
        assertThat(PrizeNames.of(null, "。rest")).isNull();
    }

    @Test
    void aLongFirstSentenceIsCutWithAnEllipsis() {
        String long50 = "字".repeat(50);
        String name = PrizeNames.fromDescription(long50 + "。");
        assertThat(name).hasSize(PrizeNames.LENGTH).endsWith("…");
        assertThat(PrizeNames.fromDescription("字".repeat(PrizeNames.LENGTH))).doesNotEndWith("…");
    }

    @Test
    void onlyAPrizeAtTheSponsorsPlaceOrADigitalOneIsNamed() {
        assertThat(PrizeNames.named(RewardMethod.OFFLINE_REDEEM)).isTrue();
        assertThat(PrizeNames.named(RewardMethod.DIGITAL_PRIZE)).isTrue();
        assertThat(PrizeNames.named(RewardMethod.SPONSOR_CASH)).isFalse();
        assertThat(PrizeNames.named(RewardMethod.PLATFORM)).isFalse();
        assertThat(PrizeNames.named(null)).isFalse();
    }

    @Test
    void aNameTakenFromTheDescriptionIsTranslatedWithIt() {
        var given = Map.of("ja", Map.of("redeemDescription", "ラテ一杯。店頭で"),
            "en", Map.of("redeemDescription", "A latte. At the counter", "prizeName", "Latte"));
        var out = PrizeNames.withNames(given, PublicationLanguages.REDEEM_DESCRIPTION);
        assertThat(out.get("ja")).containsEntry("prizeName", "ラテ一杯");
        assertThat(out.get("en")).containsEntry("prizeName", "Latte");
        assertThat(PrizeNames.withNames(null, PublicationLanguages.REDEEM_DESCRIPTION)).isNull();
    }
}
