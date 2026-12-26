package com.jabiz.quizbuks.videoview;

import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Q127: when a video publication watched counts. The cases are shared with the App's {@code videoview/rules.ts}
 * ({@code quizbuks-web/app/src/videoview/video-view-cases.json}), so that the App reports exactly what the server
 * counts.
 */
class VideoViewRulesTest {

    private static final Path CASES = Path.of("../../quizbuks-web/app/src/videoview/video-view-cases.json");

    private static JsonNode cases() throws IOException {
        return JsonMapper.builder().build().readTree(Files.readString(CASES));
    }

    private static Integer integer(JsonNode node) {
        return node == null || node.isNull() ? null : node.asInt();
    }

    private static String text(JsonNode node) {
        return node == null || node.isNull() ? null : node.asString();
    }

    @Test
    void theSharedCasesDecideAsTheRulesDo() throws IOException {
        JsonNode decide = cases().get("decide");
        assertThat(decide.size()).isGreaterThan(20);
        List<String> seen = new ArrayList<>();
        for (JsonNode c : decide) {
            JsonNode card = c.get("card");
            List<String> staff = new ArrayList<>();
            c.get("staffOf").forEach(s -> staff.add(s.asString()));
            String outcome = VideoViewRules.decide(new VideoViewRules.Card(text(card.get("publisherId")),
                    card.get("video").asBoolean(), card.get("live").asBoolean(), integer(card.get("durationSec"))),
                text(c.get("viewerId")), staff, c.get("visible").asBoolean(), text(c.get("surface")),
                c.get("reportedSec").asInt(), c.get("seconds").asInt(), c.get("alreadyCounted").asBoolean(),
                c.get("countedToday").asInt(), c.get("cap").asInt());
            assertThat(outcome).as(c.get("name").asString()).isEqualTo(c.get("expect").asString());
            seen.add(outcome);
        }
        // Every outcome has a case.
        assertThat(seen).containsAll(VideoViewRules.OUTCOMES);
    }

    @Test
    void theSecondsNeededAndTheDailyCap() throws IOException {
        for (JsonNode c : cases().get("neededSec")) {
            assertThat(VideoViewRules.neededSec(c.get("seconds").asInt(), integer(c.get("durationSec"))))
                .isEqualTo(c.get("expect").asInt());
        }
        for (JsonNode c : cases().get("dailyCap")) {
            assertThat(VideoViewRules.dailyCap(integer(c.get("parameter")))).isEqualTo(c.get("expect").asInt());
        }
    }
}
