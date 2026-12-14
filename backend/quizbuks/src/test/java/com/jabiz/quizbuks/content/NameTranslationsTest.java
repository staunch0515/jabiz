package com.jabiz.quizbuks.content;

import com.jabiz.entity.Violation;
import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/** Three languages, package 2: the {@code {language: text}} slots of operators, benefits and prize archives. */
class NameTranslationsTest {

    @Test
    void storesTheOtherLanguagesInThePlatformsOrder() {
        Map<String, String> given = new LinkedHashMap<>();
        given.put("en", " Yunling ");
        given.put("zh", "云岭");
        given.put("ja", "  ");
        assertThat(NameTranslations.toJson(given, "zh")).isEqualTo("{\"en\":\"Yunling\"}");
        assertThat(NameTranslations.toJson(Map.of("zh", "云岭"), "zh")).isNull();
        assertThat(NameTranslations.toJson(null, "zh")).isNull();
        assertThat(NameTranslations.parse("{\"en\":\"Yunling\"}")).containsExactly(Map.entry("en", "Yunling"));
        assertThat(NameTranslations.parse(null)).isEmpty();
        assertThat(NameTranslations.parse("not json")).isEmpty();
    }

    @Test
    void refusesTheOwnOrAnUnknownLanguageAndTooLongATranslation() {
        assertThat(NameTranslations.problems("nameTranslations", "zh", Map.of("zh", "云岭"), 10))
            .extracting(Violation::ruleCode).containsExactly(NameTranslations.LANGUAGE_INVALID);
        assertThat(NameTranslations.problems("nameTranslations", "zh", Map.of("ko", "운령"), 10))
            .extracting(Violation::ruleCode).containsExactly(NameTranslations.LANGUAGE_INVALID);
        assertThat(NameTranslations.problems("nameTranslations", "zh", Map.of("en", "x".repeat(11)), 10))
            .extracting(Violation::ruleCode).containsExactly(NameTranslations.TOO_LONG);
        assertThat(NameTranslations.problems("nameTranslations", null, Map.of("zh", "云岭", "en", "Yunling"), 10))
            .isEmpty();
        assertThat(NameTranslations.problems("nameTranslations", "zh", null, 10)).isEmpty();
    }

    @Test
    void copiesOneFieldOfACardsTranslations() {
        String card = "{\"ja\":{\"redeemDescription\":\"お茶一杯\",\"name\":\"x\"},\"en\":{\"name\":\"y\"}}";
        assertThat(NameTranslations.fromCard(card, "redeemDescription")).isEqualTo("{\"ja\":\"お茶一杯\"}");
        assertThat(NameTranslations.fromCard(Map.of("en", Map.of("redeemDescription", "A cup of tea")),
            "redeemDescription")).isEqualTo("{\"en\":\"A cup of tea\"}");
        assertThat(NameTranslations.fromCard(card, "digitalDescription")).isNull();
        assertThat(NameTranslations.fromCard(null, "redeemDescription")).isNull();
    }
}
