package com.jabiz.quizbuks.audience;

import com.jabiz.quizbuks.audience.AudienceMatch.ProfileRow;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.time.YearMonth;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class AudienceDerivedTest {

    @Test
    void theLanguageIsThePartBeforeTheRegionElseTheFallback() {
        assertThat(AudienceDerived.language("zh-CN")).isEqualTo("zh");
        assertThat(AudienceDerived.language(" ja_JP ")).isEqualTo("ja");
        assertThat(AudienceDerived.language("EN")).isEqualTo("en");
        assertThat(AudienceDerived.language(null)).isEqualTo(AudienceCriteria.FALLBACK_LANGUAGE);
        assertThat(AudienceDerived.language("  ")).isEqualTo(AudienceCriteria.FALLBACK_LANGUAGE);
    }

    @Test
    void tenureCountsFromTheGateElseTheProfile() {
        Instant gate = Instant.parse("2026-06-30T23:00:00Z");
        Instant profile = Instant.parse("2025-01-10T00:00:00Z");
        assertThat(tenure(AudienceDerived.rows(new AudienceDerived.Sources("zh", gate, profile, List.of(), List.of()))))
            .isEqualTo(AudienceCriterion.monthNumber(YearMonth.of(2026, 6)));
        assertThat(tenure(AudienceDerived.rows(new AudienceDerived.Sources("zh", null, profile, List.of(), List.of()))))
            .isEqualTo(AudienceCriterion.monthNumber(YearMonth.of(2025, 1)));
        assertThat(AudienceDerived.rows(new AudienceDerived.Sources(null, null, null, null, null)))
            .extracting(ProfileRow::key).containsExactly("language", "passes");
    }

    @Test
    void passesAreDistinctPublicationsCappedAndAchievementsOneRowEach() {
        List<ProfileRow> rows = AudienceDerived.rows(new AudienceDerived.Sources("ja", null, null,
            List.of("p1", "p2", "p1"), List.of("b", "a")));
        assertThat(rows).containsExactly(
            new ProfileRow("language", "ja", null),
            new ProfileRow("passes", null, 2),
            new ProfileRow("platformAchievement", "a", null),
            new ProfileRow("platformAchievement", "b", null));
        List<String> many = java.util.stream.IntStream.range(0, AudienceCriteria.MAX_PASSES + 5)
            .mapToObj(Integer::toString).toList();
        assertThat(AudienceDerived.rows(new AudienceDerived.Sources(null, null, null, many, List.of())))
            .filteredOn(r -> r.key().equals("passes")).extracting(ProfileRow::number)
            .containsExactly(AudienceCriteria.MAX_PASSES);
    }

    @Test
    void onlyDerivedKeysNeedTheSources() {
        assertThat(AudienceDerived.needed(List.of("gender", "city", "c-0123"))).isFalse();
        assertThat(AudienceDerived.needed(List.of("gender", "passes"))).isTrue();
        assertThat(AudienceDerived.derived("language")).isTrue();
        assertThat(AudienceDerived.derived("city")).isFalse();
    }

    @Test
    void theRowsOfThePublishersOwnAreOneEachSortedAndTheCountCapped() {
        AudienceDerived.Here here = new AudienceDerived.Here(List.of("q2", "q1", "q2"), List.of("q1"), 1500,
            List.of("n1"), List.of());
        List<ProfileRow> rows = AudienceDerived.rows(new AudienceDerived.Sources(null, null, null, List.of(), List.of(),
            here));
        assertThat(rows).contains(new ProfileRow("hereAnswered", "q1", null), new ProfileRow("hereAnswered", "q2", null),
            new ProfileRow("herePassed", "q1", null), new ProfileRow("hereAnswers", null, 1000),
            new ProfileRow("hereTier", "n1", null));
        assertThat(rows).filteredOn(row -> row.key().equals("hereAnswered")).hasSize(2);
        assertThat(rows).noneMatch(row -> row.key().equals("hereAchievement"));
        // Nothing done with them: the count is 0, so 「至少 1 次」 leaves them out; no sources read, no rows.
        assertThat(AudienceDerived.rows(new AudienceDerived.Sources(null, null, null, List.of(), List.of(),
            new AudienceDerived.Here(List.of(), List.of(), 0, List.of(), List.of()))))
            .contains(new ProfileRow("hereAnswers", null, 0));
        assertThat(AudienceDerived.rows(new AudienceDerived.Sources(null, null, null, List.of(), List.of())))
            .noneMatch(row -> AudienceDerived.here(row.key()));
        assertThat(AudienceDerived.needed(List.of("hereTier"))).isTrue();
        assertThat(AudienceDerived.here("hereTier")).isTrue();
        assertThat(AudienceDerived.here("passes")).isFalse();
    }

    private static Integer tenure(List<ProfileRow> rows) {
        return rows.stream().filter(r -> r.key().equals("tenure")).findFirst().orElseThrow().number();
    }
}
