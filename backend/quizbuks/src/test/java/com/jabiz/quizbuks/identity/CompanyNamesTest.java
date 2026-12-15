package com.jabiz.quizbuks.identity;

import com.jabiz.quizbuks.content.ContentLanguages;
import com.jabiz.quizbuks.identity.CompanyNames.Given;
import com.jabiz.quizbuks.identity.CompanyNames.Row;
import com.jabiz.quizbuks.identity.CompanyNames.State;
import org.junit.jupiter.api.Test;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/** The rules of the company's three names (boards S33i, S5bi): who wrote a row, and what a new original does. */
class CompanyNamesTest {

    private static final String ORIGINAL = "云岭茶舍";
    private static final String HASH = ContentLanguages.sourceHash(ORIGINAL);
    private static final int MAX = AccountLimits.COMPANY_LENGTH;

    @Test
    void theOriginalsLanguageIsAsStoredElseTheMainLanguageElseChinese() {
        assertThat(CompanyNames.language("ja", "en")).isEqualTo("ja");
        assertThat(CompanyNames.language(null, "en")).isEqualTo("en");
        assertThat(CompanyNames.language(null, null)).isEqualTo("zh");
        assertThat(CompanyNames.others("zh")).containsExactly("ja", "en");
    }

    @Test
    void aFirstSaveLeavesTheOtherTwoForTheAi() {
        var merged = CompanyNames.merge(ORIGINAL, "zh", false, null, Map.of());
        assertThat(merged.rows()).isEmpty();
        assertThat(merged.toFill()).containsExactly("ja", "en");
    }

    @Test
    void untranslatedLeavesNoRowsAndNothingForTheAi() {
        Map<String, Row> stored = Map.of("ja", new Row("雲嶺茶舎", HASH, CompanyNames.AI, false));
        var merged = CompanyNames.merge(ORIGINAL, "zh", true, Map.of("ja", new Given("雲嶺茶舎", true)), stored);
        assertThat(merged.rows()).isEmpty();
        assertThat(merged.toFill()).isEmpty();
    }

    @Test
    void theAiFillsOnlyAMissingRowOfThePresentOriginal() {
        Map<String, Row> rows = CompanyNames.fill(Map.of(), ORIGINAL, "zh", false, "ja", "雲嶺茶舎", HASH, MAX);
        assertThat(rows).containsEntry("ja", new Row("雲嶺茶舎", HASH, CompanyNames.AI, false));
        assertThat(CompanyNames.state(rows.get("ja"), ORIGINAL)).isEqualTo(State.AI);
        // the original changed since the job started: nothing
        assertThat(CompanyNames.fill(Map.of(), "新名字", "zh", false, "ja", "雲嶺茶舎", HASH, MAX)).isNull();
        // the Sponsor wrote that row meanwhile: theirs stays
        Map<String, Row> theirs = Map.of("ja", new Row("ウンレイ", HASH, CompanyNames.SPONSOR, false));
        assertThat(CompanyNames.fill(theirs, ORIGINAL, "zh", false, "ja", "雲嶺茶舎", HASH, MAX)).isNull();
        // not translated, or the original's own language
        assertThat(CompanyNames.fill(Map.of(), ORIGINAL, "zh", true, "ja", "雲嶺茶舎", HASH, MAX)).isNull();
        assertThat(CompanyNames.fill(Map.of(), ORIGINAL, "zh", false, "zh", "云岭", HASH, MAX)).isNull();
    }

    @Test
    void tickingAnAiRowConfirmsItAndChangingItMakesItTheSponsors() {
        Map<String, Row> stored = Map.of("ja", new Row("雲嶺茶舎", HASH, CompanyNames.AI, false),
            "en", new Row("Yunling Tea", HASH, CompanyNames.AI, false));
        var merged = CompanyNames.merge(ORIGINAL, "zh", false,
            Map.of("ja", new Given("雲嶺茶舎", true), "en", new Given("Yunling Teahouse", false)), stored);
        assertThat(CompanyNames.state(merged.rows().get("ja"), ORIGINAL)).isEqualTo(State.CONFIRMED);
        assertThat(merged.rows().get("en")).isEqualTo(new Row("Yunling Teahouse", HASH, CompanyNames.SPONSOR, false));
        assertThat(CompanyNames.state(merged.rows().get("en"), ORIGINAL)).isEqualTo(State.EDITED);
        assertThat(merged.toFill()).isEmpty();
    }

    @Test
    void theOriginalChangedTheAiRedoesOnlyItsUntickedRows() {
        Map<String, Row> stored = new HashMap<>();
        stored.put("ja", new Row("雲嶺茶舎", HASH, CompanyNames.AI, false));
        stored.put("en", new Row("Yunling Teahouse", HASH, CompanyNames.SPONSOR, false));
        var merged = CompanyNames.merge("云岭茶屋", "zh", false, null, stored);
        assertThat(merged.toFill()).containsExactly("ja");
        assertThat(merged.rows()).containsOnlyKeys("en");
        assertThat(CompanyNames.state(merged.rows().get("en"), "云岭茶屋")).isEqualTo(State.SOURCE_CHANGED);

        // a ticked AI row stays too, as "原文改过"
        stored.put("ja", new Row("雲嶺茶舎", HASH, CompanyNames.AI, true));
        merged = CompanyNames.merge("云岭茶屋", "zh", false, null, stored);
        assertThat(merged.toFill()).isEmpty();
        assertThat(CompanyNames.state(merged.rows().get("ja"), "云岭茶屋")).isEqualTo(State.SOURCE_CHANGED);
    }

    @Test
    void tickingARowWhoseOriginalChangedMakesItCurrentAgain() {
        Map<String, Row> stored = Map.of("en", new Row("Yunling Teahouse", HASH, CompanyNames.SPONSOR, false));
        var merged = CompanyNames.merge("云岭茶屋", "zh", false, Map.of("en", new Given("Yunling Teahouse", true)),
            stored);
        assertThat(CompanyNames.state(merged.rows().get("en"), "云岭茶屋")).isEqualTo(State.EDITED);
    }

    @Test
    void anEmptyRowGoesBackToTheAi() {
        Map<String, Row> stored = Map.of("en", new Row("Yunling Teahouse", HASH, CompanyNames.SPONSOR, false));
        var merged = CompanyNames.merge(ORIGINAL, "zh", false, Map.of("en", new Given(" ", null)), stored);
        assertThat(merged.toFill()).containsExactly("ja", "en");
    }

    @Test
    void thePageCannotMarkItsOwnTextAsTheAis() {
        // a text other than the stored one is the Sponsor's, whatever the box says
        var merged = CompanyNames.merge(ORIGINAL, "zh", false, Map.of("ja", new Given("偽物", true)), Map.of());
        assertThat(merged.rows().get("ja").origin()).isEqualTo(CompanyNames.SPONSOR);
    }

    @Test
    void storedRowsReadBackAsWritten() {
        Map<String, Row> rows = Map.of("en", new Row("Yunling Teahouse", HASH, CompanyNames.SPONSOR, false),
            "ja", new Row("雲嶺茶舎", HASH, CompanyNames.AI, true));
        String json = CompanyNames.toJson(rows);
        assertThat(json).startsWith("{\"ja\":{\"company\":{\"text\":\"雲嶺茶舎\"");
        assertThat(CompanyNames.parse(json)).isEqualTo(rows);
        assertThat(CompanyNames.toJson(Map.of())).isNull();
        assertThat(CompanyNames.parse(null)).isEmpty();
    }

    @Test
    void problemsAreTheLanguagesAndTheLength() {
        var problems = CompanyNames.problems("zh", Map.of("zh", new Given("x", null),
            "en", new Given("x".repeat(MAX + 1), null)), MAX);
        assertThat(problems).extracting(v -> v.ruleCode())
            .containsExactlyInAnyOrder(CompanyNames.LANGUAGE_INVALID, CompanyNames.TOO_LONG);
        assertThat(CompanyNames.problems("zh", null, MAX)).isEqualTo(List.of());
    }
}
