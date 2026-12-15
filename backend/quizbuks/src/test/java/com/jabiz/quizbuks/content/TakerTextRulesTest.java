package com.jabiz.quizbuks.content;

import com.jabiz.entity.EntityDefinition;
import com.jabiz.entity.i18n.I18nText;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** The three languages, package 4: each rule of {@link TakerTextRules} catches its violation and lets the exits by. */
class TakerTextRulesTest {

    private static final EntityDefinition CARD = EntityDefinition.define("Card", eb -> {
        eb.physicalTable("t_card");
        eb.primaryKey("cardId");
        eb.field("cardId", f -> f.physicalColumn("card_id").required(true).asSemanticIdentity("urn:card"));
        eb.field("name", f -> f.physicalColumn("name").asText(100));
        eb.field("prizeName", f -> f.physicalColumn("prize_name").asText(100));
        eb.field("code", f -> f.physicalColumn("code").asText(10));
        eb.field("translations", f -> f.physicalColumn("translations").asText(null, true));
    });

    private static final EntityDefinition SPONSOR = EntityDefinition.define("Sponsor", eb -> {
        eb.physicalTable("t_sponsor");
        eb.primaryKey("sponsorId");
        eb.field("sponsorId", f -> f.physicalColumn("sponsor_id").required(true).asSemanticIdentity("urn:sponsor"));
        eb.field("company", f -> f.physicalColumn("company").asText(100));
        eb.field("companyTranslations", f -> f.physicalColumn("company_translations").asText(null, true));
        eb.field("motto", f -> f.physicalColumn("motto").apply(I18nText.of(100)));
        eb.field("topic", f -> f.physicalColumn("topic").apply(I18nText.of(100).required("zh", "ja", "en")));
    });

    private static final TakerTextRules RULES = new TakerTextRules(List.of(CARD, SPONSOR));

    private static List<String> codes(String sql) {
        return RULES.check("qb.app.x", sql, 1).stream().map(f -> f.code() + " " + f.column()).toList();
    }

    @Test
    void anOriginalShownAsWrittenIsReported() {
        assertThat(codes("SELECT c.{{Card.name}} AS name, c.{{Card.code}} AS code FROM {{Card}} c"))
            .containsExactly("ORIGINAL name");
        assertThat(codes("SELECT s.{{Sponsor.company}} AS sponsorCompany FROM {{Sponsor}} s"))
            .containsExactly("ORIGINAL sponsorCompany");
    }

    @Test
    void aTextThroughQbTextIsNot() {
        assertThat(codes("SELECT qb_text(CAST(c.{{Card.translations}} AS jsonb), 'name', :__language, "
            + "CAST(c.{{Card.name}} AS text)) AS name FROM {{Card}} c")).isEmpty();
        assertThat(codes("SELECT coalesce(qb_text(CAST(s.{{Sponsor.motto}} AS jsonb), :__language, 'zh'), '') AS m "
            + "FROM {{Sponsor}} s")).isEmpty();
    }

    @Test
    void aLanguagePickedByHandIsReported() {
        assertThat(codes("SELECT coalesce(CAST(c.{{Card.translations}} AS jsonb) -> :__language ->> 'name', "
            + "c.{{Card.name}}) AS name FROM {{Card}} c")).containsExactly("PICK name", "ORIGINAL name");
        assertThat(codes("SELECT coalesce(CAST(s.{{Sponsor.motto}} AS jsonb) ->> 'en', "
            + "CAST(s.{{Sponsor.motto}} AS jsonb) ->> 'zh') AS motto FROM {{Sponsor}} s"))
            .containsExactly("PICK motto", "PICK motto");
        assertThat(codes("SELECT (SELECT e.value FROM jsonb_each_text(CAST(s.{{Sponsor.motto}} AS jsonb)) e LIMIT 1) "
            + "AS motto FROM {{Sponsor}} s")).containsExactly("PICK Sponsor.motto");
    }

    @Test
    void aTextInSeveralLanguagesShownWholeIsReportedUnlessEveryLanguageIsRequired() {
        assertThat(codes("SELECT s.{{Sponsor.motto}} AS motto, s.{{Sponsor.topic}} AS topic FROM {{Sponsor}} s"))
            .containsExactly("WHOLE motto");
    }

    @Test
    void conditionsAndHandingOnAreNotShowing() {
        assertThat(codes("SELECT c.{{Card.code}} AS code FROM {{Card}} c "
            + "WHERE lower(c.{{Card.name}}) LIKE :q OR CAST(c.{{Card.translations}} AS jsonb) ->> 'en' LIKE :q "
            + "AND EXISTS (SELECT 1 FROM jsonb_each_text(CAST(c.{{Card.translations}} AS jsonb)) e)")).isEmpty();
        assertThat(codes("WITH x AS (SELECT c.{{Card.name}} AS name, c.{{Card.translations}} AS tr FROM {{Card}} c) "
            + "SELECT qb_text(CAST(x.tr AS jsonb), 'name', :__language, x.name) AS name FROM x")).isEmpty();
        assertThat(codes("SELECT c.{{Card.code}} FROM {{Card}} c ORDER BY c.{{Card.name}}")).isEmpty();
    }

    @Test
    void commentsAndStringsAreNotRead() {
        assertThat(codes("-- c.{{Card.name}} AS name, :language\nSELECT 'c.{{Card.name}}' AS x FROM {{Card}} c"))
            .isEmpty();
    }

    @Test
    void aLanguageTheRequestPassesIsReportedUnlessOnlyTestedForNull() {
        assertThat(codes("SELECT qb_text(CAST(c.{{Card.translations}} AS jsonb), 'name', CAST(:language AS text), "
            + "c.{{Card.name}}) AS name FROM {{Card}} c")).containsExactly("LANGUAGE_PARAM :language");
        assertThat(codes("SELECT c.{{Card.code}} FROM {{Card}} c WHERE CAST(:lang AS text) = 'ja'"))
            .containsExactly("LANGUAGE_PARAM :lang");
        assertThat(codes("SELECT c.{{Card.code}} FROM {{Card}} c WHERE (CAST(:languages AS text) IS NULL "
            + "OR CAST(:languages AS text) IS NOT NULL) AND :__language IS NOT NULL")).isEmpty();
    }

    @Test
    void theFindingsNameTheTemplateColumnAndLine() {
        TakerTextRules.Finding finding = RULES.check("qb.app.x", "SELECT\n  c.{{Card.prizeName}} AS prize\nFROM {{Card}} c",
            10).getFirst();
        assertThat(finding.key()).isEqualTo("qb.app.x | prize | ORIGINAL | Card.prizeName");
        assertThat(finding.line()).isEqualTo(11);
    }

    @Test
    void onlyTheTemplatesATakerReads() {
        assertThat(TakerTextRules.takerReads("qb.app.feed")).isTrue();
        assertThat(TakerTextRules.takerReads("qb.public.publication")).isTrue();
        assertThat(TakerTextRules.takerReads("qb.me.support")).isTrue();
        assertThat(TakerTextRules.takerReads("qb.sponsor.todo")).isFalse();
    }
}
