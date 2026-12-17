package com.jabiz.quizbuks.setup;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.Iterator;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The kinds the administration extension's switch pages give when their change creates a parameter whose setup value
 * was never published (staging, 2026-12-16: "a change that creates it gives its valueKind") are the ones QB_SETUP
 * proposes: {@code admin-extension/src/switch-param-kinds.json} against {@link QbParams#ALL}.
 */
class SwitchParamKindsTest {

    private static final Path KINDS = Path.of("admin-extension/src/switch-param-kinds.json");

    @Test
    void theExtensionsKindsAreTheSetups() throws IOException {
        ObjectMapper mapper = new ObjectMapper();
        Map<String, QbParams.Param> params = new HashMap<>();
        QbParams.ALL.forEach(param -> params.put(param.key(), param));
        JsonNode kinds = mapper.readTree(KINDS.toFile());
        assertThat(kinds.size()).isPositive();
        for (Iterator<Map.Entry<String, JsonNode>> it = kinds.fields(); it.hasNext(); ) {
            Map.Entry<String, JsonNode> entry = it.next();
            QbParams.Param param = params.get(entry.getKey());
            assertThat(param).as("%s is a parameter of QbParams.ALL", entry.getKey()).isNotNull();
            assertThat(QbParams.CONTROLLED).as("%s is controlled", entry.getKey()).contains(entry.getKey());
            assertThat(entry.getValue().get("valueKind")).as("%s's kind", entry.getKey())
                .isEqualTo(mapper.valueToTree(param.valueKind()));
            assertThat(entry.getValue().get("description").asText()).as("%s's description", entry.getKey())
                .isEqualTo(param.description());
        }
    }
}
