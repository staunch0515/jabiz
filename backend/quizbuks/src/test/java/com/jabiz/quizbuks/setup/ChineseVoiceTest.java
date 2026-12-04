package com.jabiz.quizbuks.setup;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * QuizBuks speaks to everybody as "你", never "您" (Q123d; the requester, 2026-12; the platform did so in 17zz37): the
 * Chinese messages of the application and its Shopify module, mail texts' defaults included (MailText keeps an edited
 * text as it was written), and the Chinese first drafts of the help manuals (the requester, 2026-12-05).
 */
class ChineseVoiceTest {

    @Test
    void theChineseMessagesSayNiNeverNin() throws IOException {
        for (Path source : List.of(Path.of("src/main/resources/messages_zh.properties"),
                Path.of("../quizbuks-shopify/src/main/resources/jabiz/quizbuks/shopify/messages_zh.properties"),
                Path.of("src/main/resources/quizbuks/help/manual-app.zh.md"),
                Path.of("src/main/resources/quizbuks/help/manual-sponsor.zh.md"))) {
            // A properties file's "#" starts a comment; a manual's starts a heading, which counts.
            boolean properties = source.toString().endsWith(".properties");
            List<String> formal = Files.readAllLines(source, StandardCharsets.UTF_8).stream()
                .filter(line -> !(properties && line.stripLeading().startsWith("#")) && line.contains("您")).toList();
            assertThat(formal).as(source.toString()).isEmpty();
        }
    }
}
