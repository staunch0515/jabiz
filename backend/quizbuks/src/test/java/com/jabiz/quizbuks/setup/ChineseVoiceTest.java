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
 * text as it was written), the Chinese first drafts of the help manuals and the help pages' drafts under
 * {@code docs/quizbuks/help} (the requester, 2026-12-05; the legal texts are not here: a change is a new version). The
 * folder is written with its slash so that tools/quizbuks/ci/scope.sh's list ({@code docs/quizbuks/help/*}) matches it:
 * the job docs runs this test when only a draft changes.
 */
class ChineseVoiceTest {

    @Test
    void theChineseMessagesSayNiNeverNin() throws IOException {
        for (Path source : List.of(Path.of("src/main/resources/messages_zh.properties"),
                Path.of("../quizbuks-shopify/src/main/resources/jabiz/quizbuks/shopify/messages_zh.properties"),
                Path.of("src/main/resources/quizbuks/help/manual-app.zh.md"),
                Path.of("src/main/resources/quizbuks/help/manual-sponsor.zh.md"))) {
            assertNoNin(source);
        }
        try (var drafts = Files.list(Path.of("../../docs/quizbuks/help/"))) {
            List<Path> markdown = drafts.filter(path -> path.toString().endsWith(".md")).sorted().toList();
            assertThat(markdown).isNotEmpty();
            for (Path source : markdown) {
                assertNoNin(source);
            }
        }
    }

    private static void assertNoNin(Path source) throws IOException {
        // A properties file's "#" starts a comment; a manual's starts a heading, which counts.
        boolean properties = source.toString().endsWith(".properties");
        List<String> formal = Files.readAllLines(source, StandardCharsets.UTF_8).stream()
            .filter(line -> !(properties && line.stripLeading().startsWith("#")) && line.contains("您")).toList();
        assertThat(formal).as(source.toString()).isEmpty();
    }
}
