package com.jabiz.quizbuks.tree;

import com.jabiz.quizbuks.content.ContentLanguages;
import com.jabiz.quizbuks.publishing.PublicationLanguages;
import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/** Boards S13t, S13bt: the originals in the Sponsor's language, the translations with their originals' hashes. */
class SkillTextsTest {

    private static Map<String, Map<String, String>> fields(Map<String, String> name, Map<String, String> description) {
        Map<String, Map<String, String>> out = new LinkedHashMap<>();
        out.put(SkillTexts.NAME, name);
        out.put(SkillTexts.DESCRIPTION, description);
        return out;
    }

    private static SkillTexts.Translation en(String field, String text) {
        return new SkillTexts.Translation(null, "en", field, text);
    }

    @Test
    void theSponsorsLanguageIsTheOriginalsAndJapaneseWhenNoneIsRecorded() {
        assertThat(SkillTexts.base("zh")).isEqualTo("zh");
        assertThat(SkillTexts.base(null)).isEqualTo("ja");
        assertThat(SkillTexts.base("fr")).isEqualTo("ja");
        assertThat(SkillTexts.source("zh", Map.of("en", "Tea", "zh", "茶"))).isEqualTo("zh");
        // Written before S13t in the page's language: that one stays the original (as Takers' qb_text takes it).
        assertThat(SkillTexts.source("zh", Map.of("ja", "お茶", "en", "Tea"))).isEqualTo("en");
        assertThat(SkillTexts.original("zh", Map.of("ja", "お茶", "en", "Tea"))).isEqualTo("Tea");
    }

    @Test
    void aTranslationIsShownToTakersOnlyWhileItsOriginalIsUnchanged() {
        SkillTexts.Row first = SkillTexts.row("zh", fields(Map.of("zh", "高级茶客"), Map.of("zh", "能分辨六大茶类")),
            Map.of(), null, List.of(en(SkillTexts.NAME, "Tea Expert")), "translations");
        assertThat(first.problems()).isEmpty();
        assertThat(first.shown().get(SkillTexts.NAME)).containsExactly(Map.entry("zh", "高级茶客"),
            Map.entry("en", "Tea Expert"));
        // No translation of the description: Takers read the original.
        assertThat(first.shown().get(SkillTexts.DESCRIPTION)).containsExactly(Map.entry("zh", "能分辨六大茶类"));
        assertThat(SkillTexts.parse(first.translations()).get("en").get(SkillTexts.NAME))
            .isEqualTo(new PublicationLanguages.Text("Tea Expert", ContentLanguages.sourceHash("高级茶客")));

        // The original changes: the translation is kept (改过) but Takers of English see the original.
        SkillTexts.Row changed = SkillTexts.row("zh", fields(Map.of("zh", "资深茶客", "en", "Tea Expert"), null),
            first.shown(), first.translations(), List.of(), "translations");
        assertThat(changed.shown().get(SkillTexts.NAME)).containsExactly(Map.entry("zh", "资深茶客"));
        assertThat(SkillTexts.parse(changed.translations()).get("en").get(SkillTexts.NAME).hash())
            .isEqualTo(ContentLanguages.sourceHash("高级茶客"));
        // The description removed: its translations go with it.
        assertThat(changed.shown().get(SkillTexts.DESCRIPTION)).isNull();

        // "English不用改": the same text again, now made from the present original.
        SkillTexts.Row confirmed = SkillTexts.row("zh", fields(Map.of("zh", "资深茶客"), null), changed.shown(),
            changed.translations(), List.of(en(SkillTexts.NAME, "Tea Expert")), "translations");
        assertThat(confirmed.shown().get(SkillTexts.NAME)).containsEntry("en", "Tea Expert");

        // Cleared: gone.
        SkillTexts.Row cleared = SkillTexts.row("zh", fields(Map.of("zh", "资深茶客"), null), confirmed.shown(),
            confirmed.translations(), List.of(en(SkillTexts.NAME, " ")), "translations");
        assertThat(cleared.shown().get(SkillTexts.NAME)).containsExactly(Map.entry("zh", "资深茶客"));
        assertThat(cleared.translations()).isNull();
    }

    @Test
    void anotherLanguageGivenWithTheOriginalIsATranslationOfItWhenItChanged() {
        SkillTexts.Row row = SkillTexts.row("zh", fields(Map.of("zh", "茶", "ja", "お茶"), null), Map.of(), null,
            List.of(), "translations");
        assertThat(row.shown().get(SkillTexts.NAME)).containsEntry("ja", "お茶");
        assertThat(SkillTexts.parse(row.translations()).get("ja").get(SkillTexts.NAME).hash())
            .isEqualTo(ContentLanguages.sourceHash("茶"));
    }

    @Test
    void aRowWrittenBeforeKeepsItsTextsAsTranslationsOfTheOriginalBesideThem() {
        // The page was in English and the Sponsor's language is Chinese: the English text stays the original until a
        // Chinese one is written, and then the English one is a translation of the original it was written beside.
        Map<String, Map<String, String>> before = fields(Map.of("en", "Tea"), null);
        SkillTexts.Row same = SkillTexts.row("zh", before, before, null, List.of(), "translations");
        assertThat(same.shown().get(SkillTexts.NAME)).containsExactly(Map.entry("en", "Tea"));
        assertThat(same.translations()).isNull();

        SkillTexts.Row written = SkillTexts.row("zh", fields(Map.of("en", "Tea", "zh", "茶"), null), before, null,
            List.of(), "translations");
        assertThat(written.shown().get(SkillTexts.NAME)).containsExactly(Map.entry("zh", "茶"));
        assertThat(SkillTexts.parse(written.translations()).get("en").get(SkillTexts.NAME))
            .isEqualTo(new PublicationLanguages.Text("Tea", ContentLanguages.sourceHash("Tea")));
    }

    @Test
    void aTranslationGivenAloneIsRefusedInTheOriginalsLanguageTooLongOrWithoutOriginal() {
        SkillTexts.Row row = SkillTexts.row("zh", fields(Map.of("zh", "茶"), null), Map.of(), null, List.of(
            new SkillTexts.Translation(null, "zh", SkillTexts.NAME, "茶茶"),
            new SkillTexts.Translation(null, "en", "title", "Tea"),
            en(SkillTexts.NAME, "x".repeat(QbTrees.NAME_LENGTH + 1)),
            en(SkillTexts.DESCRIPTION, "About tea")), "translations");
        assertThat(row.problems()).extracting(v -> v.ruleCode()).containsExactly(SkillTexts.LANGUAGE_INVALID,
            SkillTexts.FIELD_INVALID, SkillTexts.TOO_LONG, SkillTexts.NO_SOURCE);
        assertThat(row.translations()).isNull();
    }
}
