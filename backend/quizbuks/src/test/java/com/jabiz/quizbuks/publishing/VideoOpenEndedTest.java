package com.jabiz.quizbuks.publishing;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Q127: a video publication that gave no end is written, going on, as ending {@link PublishingLimits#MAX_RUNNING}
 * after its start ({@link VideoReadiness#endOf}); the templates that say so ({@code openEnded}) read exactly that. One
 * judgement: every template with the column compares the end with the start plus that many days.
 */
class VideoOpenEndedTest {

    static final Path QUERIES = Path.of("src/main/resources/queries/qb");

    @Test
    void everyTemplateThatSaysOpenEndedReadsTheLongestRun() throws IOException {
        String longest = "interval '" + PublishingLimits.MAX_RUNNING.toDays() + " days'";
        List<Path> templates;
        try (Stream<Path> files = Files.walk(QUERIES)) {
            templates = files.filter(file -> file.toString().endsWith(".sql")).filter(file -> {
                try {
                    return Files.readString(file).contains("openEnded");
                } catch (IOException e) {
                    throw new java.io.UncheckedIOException(e);
                }
            }).toList();
        }
        assertThat(templates).extracting(file -> file.getFileName().toString()).contains("video-publication.sql");
        for (Path template : templates) {
            assertThat(Files.readString(template)).as(template.toString()).contains(longest);
        }
    }
}
