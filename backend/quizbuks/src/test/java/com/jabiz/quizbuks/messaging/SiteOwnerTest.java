package com.jabiz.quizbuks.messaging;

import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/** What readers of a legal text see of who runs the site, filled in or not (the SQL twin: {@code LegalIT}). */
class SiteOwnerTest {

    static final String TEXT = "Run by 【運営者名】.\n\n- Name: 【運営者名】\n- Address: 【住所】\n- Head: 【代表者名】\n"
        + "- Tel: 【電話番号】 (or mail)\n- Mail: a@example.com\n- No.: 【適格請求書発行事業者登録番号】\n\nEnd";

    @Test
    void aDetailNotGivenLeavesNoBlank() {
        assertThat(SiteOwner.fill(TEXT, "en", SiteOwner.Details.NONE))
            .isEqualTo("Run by QuizBuks.\n\n- Name: QuizBuks\n- Mail: a@example.com\n\nEnd");
    }

    @Test
    void theDetailsAreInTheTextsLanguageElseInJapanese() {
        SiteOwner.Details owner = new SiteOwner.Details(Map.of("ja", "見本社", "en", "Mihon $1"), Map.of("ja", "見本 太郎"),
            Map.of("en", "1 Mihon"), " ", "T1234567890123");
        assertThat(SiteOwner.fill(TEXT, "en", owner)).isEqualTo("Run by Mihon $1.\n\n- Name: Mihon $1\n"
            + "- Address: 1 Mihon\n- Head: 見本 太郎\n- Mail: a@example.com\n- No.: T1234567890123\n\nEnd");
        assertThat(SiteOwner.fill(TEXT, "zh", owner)).startsWith("Run by 見本社.");
    }
}
