package com.jabiz.quizbuks.achievement;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Q118d: an achievement's rule on the answers, written and read as JSON. */
class RecordRuleTest {

    @Test
    void aRuleReadsBackAsWritten() {
        RecordRule rule = new RecordRule(10, 8, 2, 80, 5, new BigDecimal("500"), "t1",
            Instant.parse("2026-12-01T00:00:00Z"));
        Map<String, Object> map = rule.toMap();
        assertThat(map).containsKeys("finished", "passed", "perfect", "averagePercent", "averageMin", "kudos",
            "treeId", "since").containsEntry("kudos", "500").containsEntry("since", "2026-12-01T00:00:00Z");
        assertThat(RecordRule.parse(map)).isEqualTo(rule);
    }

    @Test
    void onlyTheItemsItHasAreWritten() {
        assertThat(new RecordRule(3, null, null, null, null, null, null, null).toMap())
            .containsExactly(Map.entry("finished", 3));
    }

    @Test
    void numbersMayComeAsJsonGivesThem() {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("finished", 3L);
        map.put("passed", 2.0);
        map.put("perfect", "1");
        map.put("kudos", 100);
        RecordRule rule = RecordRule.parse(map);
        assertThat(rule.finished()).isEqualTo(3);
        assertThat(rule.passed()).isEqualTo(2);
        assertThat(rule.perfect()).isEqualTo(1);
        assertThat(rule.kudos()).isEqualByComparingTo("100");
    }

    @Test
    void whatCannotBeMetIsRefused() {
        assertThatThrownBy(() -> RecordRule.parse(Map.of())).hasMessageContaining("no item");
        assertThatThrownBy(() -> RecordRule.parse(Map.of("treeId", "t1"))).hasMessageContaining("no item");
        assertThatThrownBy(() -> RecordRule.parse(Map.of("finished", 0))).hasMessageContaining("count");
        assertThatThrownBy(() -> RecordRule.parse(Map.of("finished", RecordRule.MAX_COUNT + 1)))
            .hasMessageContaining("count");
        assertThatThrownBy(() -> RecordRule.parse(Map.of("averagePercent", 80)))
            .hasMessageContaining("go together");
        assertThatThrownBy(() -> RecordRule.parse(Map.of("averageMin", 3, "finished", 1)))
            .hasMessageContaining("go together");
        assertThatThrownBy(() -> RecordRule.parse(Map.of("averagePercent", 101, "averageMin", 3)))
            .hasMessageContaining("1..100");
        assertThatThrownBy(() -> RecordRule.parse(Map.of("kudos", "1.5"))).hasMessageContaining("whole number");
        assertThatThrownBy(() -> RecordRule.parse(Map.of("kudos", 0))).hasMessageContaining("whole number");
        assertThatThrownBy(() -> RecordRule.parse(Map.of("finished", 1, "treeId", " ")))
            .hasMessageContaining("blank");
    }

    @Test
    void wrongKindsAndUnknownItemsAreRefused() {
        assertThatThrownBy(() -> RecordRule.parse(Map.of("finished", "many"))).hasMessageContaining("whole number");
        assertThatThrownBy(() -> RecordRule.parse(Map.of("finished", 1.5))).hasMessageContaining("whole number");
        assertThatThrownBy(() -> RecordRule.parse(Map.of("kudos", "lots"))).hasMessageContaining("not a number");
        assertThatThrownBy(() -> RecordRule.parse(Map.of("finished", 1, "treeId", 5)))
            .hasMessageContaining("not a text");
        assertThatThrownBy(() -> RecordRule.parse(Map.of("finished", 1, "since", "yesterday")))
            .hasMessageContaining("not a time");
        assertThatThrownBy(() -> RecordRule.parse(Map.of("finished", 1, "score", 5)))
            .hasMessageContaining("unknown item");
    }

    @Test
    void rulesOfTheSameScopeShareOneCount() {
        RecordRule all = new RecordRule(3, null, null, null, null, null, null, null);
        RecordRule other = new RecordRule(null, 2, null, null, null, null, null, null);
        assertThat(all.scopeKey()).isEqualTo("").isEqualTo(other.scopeKey());
        assertThat(new RecordRule(3, null, null, null, null, null, "t1", Instant.parse("2026-12-01T00:00:00Z"))
            .scopeKey()).isEqualTo("tree:t1|since:2026-12-01T00:00:00Z");
        assertThat(new RecordRule(3, null, null, null, null, null, null, Instant.parse("2026-12-01T00:00:00Z"))
            .scopeKey()).isEqualTo("since:2026-12-01T00:00:00Z");
    }

    @Test
    void theOfficialItemsAreWrittenOnlyWhenSetAndScopeTheCount() {
        RecordRule level = RecordRule.parse(Map.of("passed", 3, "allPublishers", true, "sinceScholar", "true",
            "conditionOnly", true));
        assertThat(level.allPublishers()).isTrue();
        assertThat(level.sinceScholar()).isTrue();
        assertThat(level.conditionOnly()).isTrue();
        assertThat(level.official()).isTrue();
        assertThat(level.toMap()).containsEntry("allPublishers", true).containsEntry("sinceScholar", true)
            .containsEntry("conditionOnly", true);
        assertThat(RecordRule.parse(level.toMap())).isEqualTo(level);
        // Condition-only does not change what is counted: it shares the certificate's count of the same scope.
        RecordRule certificate = RecordRule.parse(Map.of("passed", 5, "allPublishers", true, "sinceScholar", true));
        assertThat(certificate.scopeKey()).isEqualTo(level.scopeKey()).isEqualTo("all|scholar");
        assertThat(new RecordRule(null, 3, null, null, null, null, null, null).toMap())
            .doesNotContainKeys("allPublishers", "sinceScholar", "conditionOnly");
        assertThat(new RecordRule(null, 3, null, null, null, null, null, null).official()).isFalse();
        assertThatThrownBy(() -> RecordRule.parse(Map.of("passed", 1, "allPublishers", true, "treeId", "t1")))
            .hasMessageContaining("allPublishers and treeId");
        assertThatThrownBy(() -> RecordRule.parse(Map.of("passed", 1, "conditionOnly", "yes")))
            .hasMessageContaining("true or false");
    }
}
