package com.jabiz.quizbuks.content;

import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class QbTextsTest {

    private static final String CARD = "{\"en\":{\"name\":\"How to refer a friend\",\"prizeName\":\" \"}}";
    private static final String PUBLICATION = "{\"en\":{\"name\":{\"text\":\"How to refer a friend\",\"hash\":\"h\"}}}";

    @Test
    void aTranslatedFieldIsTheReadersElseTheOriginal() {
        for (String stored : new String[] {CARD, PUBLICATION}) {
            assertThat(QbTexts.in(stored, "name", "en", "怎样推荐朋友")).isEqualTo("How to refer a friend");
            // No Japanese: the author's original, not the English translation.
            assertThat(QbTexts.in(stored, "name", "ja", "怎样推荐朋友")).isEqualTo("怎样推荐朋友");
            assertThat(QbTexts.in(stored, "name", "zh", "怎样推荐朋友")).isEqualTo("怎样推荐朋友");
            assertThat(QbTexts.in(stored, "redeemDescription", "en", "茶杯")).isEqualTo("茶杯");
        }
        // A blank translation is none.
        assertThat(QbTexts.in(CARD, "prizeName", "en", "一杯茶")).isEqualTo("一杯茶");
        assertThat(QbTexts.in(Map.of("en", Map.of("name", "Tea")), "name", "en", "茶")).isEqualTo("Tea");
        assertThat(QbTexts.in(null, "name", "en", "茶")).isEqualTo("茶");
        assertThat(QbTexts.in("not json", "name", "en", "茶")).isEqualTo("茶");
        assertThat(QbTexts.in(CARD, "name", null, "茶")).isEqualTo("茶");
        assertThat(QbTexts.in(CARD, "name", "en", null)).isEqualTo("How to refer a friend");
        assertThat(QbTexts.in(null, "name", "en", null)).isNull();
    }

    /** Package 3 (V178): translations kept without their original, {language: text}: the reader's, else the original. */
    @Test
    void flatTranslationsAreTheReadersElseTheOriginal() {
        String flat = "{\"en\":\"Yunling Teahouse\",\"ja\":\" \"}";
        assertThat(QbTexts.in(flat, null, "en", "云岭茶舍")).isEqualTo("Yunling Teahouse");
        assertThat(QbTexts.in(flat, null, "ja", "云岭茶舍")).isEqualTo("云岭茶舍");
        assertThat(QbTexts.in(flat, null, "zh", "云岭茶舍")).isEqualTo("云岭茶舍");
        assertThat(QbTexts.in(null, null, "en", "云岭茶舍")).isEqualTo("云岭茶舍");
        assertThat(QbTexts.in(flat, null, null, "云岭茶舍")).isEqualTo("云岭茶舍");
    }

    @Test
    void aTextInSeveralLanguagesIsTheReadersElseTheAuthorsElseTheFirstWritten() {
        String texts = "{\"zh\":\"茶的成就\",\"en\":\"Tea\",\"ja\":\"\"}";
        assertThat(QbTexts.in(texts, "en", "zh")).isEqualTo("Tea");
        assertThat(QbTexts.in(texts, "ja", "zh")).isEqualTo("茶的成就");
        // The author's language unknown: the first written by code (en before zh), the blank ja none.
        assertThat(QbTexts.in(texts, "ja", null)).isEqualTo("Tea");
        assertThat(QbTexts.in(Map.of("zh", "只有中文"), "en", null)).isEqualTo("只有中文");
        assertThat(QbTexts.in("{}", "en", "zh")).isNull();
        assertThat(QbTexts.in(null, "en", "zh")).isNull();
    }
}
