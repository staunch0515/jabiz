package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.content.ContentLanguages;
import com.jabiz.quizbuks.page.SponsorPageProcesses;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * One rule for the language of what a taker reads (the three languages, package 1, 2026-12-14): everything in the
 * taker's interface language (the request's, which templates read as {@code :__language}, 17zz61); a text without a
 * translation into it is shown in its author's original language, never in a fixed order of languages. The Sponsor
 * page's 往来 ({@code qb.app.sponsor-events}) showed "怎样推荐朋友" to a taker reading English.
 */
class ViewerLanguageIT extends PayoutItSupport {

    /** An approved Sponsor's published page, written in Chinese; returns its handle. */
    private String publishedPage(String sponsor) {
        String token = sponsorToken(sponsor);
        saveSponsorProfile(token, body("displayName", "Ann", "company", "Tea House", "intro", "Hello"));
        String handle = "vl-" + UUID.randomUUID().toString().substring(0, 8);
        run(SponsorPageProcesses.SAVE, token, body("handle", handle, "language", "zh", "headline", "茶叶",
            "website", "https://example.com"));
        Map<String, Object> submitted = run(SponsorPageProcesses.SUBMIT, token, body());
        run("APPROVAL_DECIDE", sponsorReviewer(), body("requestId", submitted.get("approvalRequestId"),
            "decision", "APPROVE"));
        deliverEvents();
        return handle;
    }

    /**
     * A quiz written in {@code base}, translated completely into {@code other} when given (two questions, the first
     * option of each right, as {@link #answers}); its version's key.
     */
    @SuppressWarnings("unchecked")
    private String quizIn(String token, String base, String other) {
        String quizId = (String) run("QB_QUIZ_SAVE", token, body("title", "首都", "language", base,
            "timeLimitSec", 300, "shuffleQuestions", false)).get("quizId");
        Map<String, Object> q1 = run("QB_QUESTION_SAVE", token, body("quizId", quizId, "stem", "法国的首都？",
            "points", 2, "options", List.of(body("text", "巴黎", "correct", true), body("text", "里昂"))));
        Map<String, Object> q2 = run("QB_QUESTION_SAVE", token, body("quizId", quizId, "stem", "日本的首都？",
            "points", 3, "options", List.of(body("text", "东京", "correct", true), body("text", "大阪"))));
        if (other != null) {
            List<String> o1 = (List<String>) q1.get("partIds");
            List<String> o2 = (List<String>) q2.get("partIds");
            run("QB_QUIZ_LANGUAGES_SET", token, body("quizId", quizId, "languages", List.of(other)));
            List<Map<String, Object>> entries = new ArrayList<>(List.of(
                body("key", ContentLanguages.TITLE, "text", "Capitals"),
                body("key", ContentLanguages.stem(q1.get("itemId")), "text", "Capital of France?"),
                body("key", ContentLanguages.optionText(o1.get(0)), "text", "Paris"),
                body("key", ContentLanguages.optionText(o1.get(1)), "text", "Lyon"),
                body("key", ContentLanguages.stem(q2.get("itemId")), "text", "Capital of Japan?"),
                body("key", ContentLanguages.optionText(o2.get(0)), "text", "Tokyo"),
                body("key", ContentLanguages.optionText(o2.get(1)), "text", "Osaka")));
            run("QB_TRANSLATION_SAVE", token, body("quizId", quizId, "language", other, "entries", entries));
        }
        return (String) run("QB_QUIZ_PUBLISH_VERSION", token, body("quizId", quizId)).get("versionId");
    }

    /** A live publication of the version named {@code name}, offered in {@code languages}, with these translations. */
    private String live(String sponsor, String versionId, String name, List<String> languages,
        Map<String, Object> translations) {
        String token = sponsorToken(sponsor);
        Instant now = clock.instant();
        Map<String, Object> save = complete(versionId, name, now, now.plus(Duration.ofDays(7)));
        save.put("regions", List.of("GLOBAL"));
        save.put("maxWinners", 1000);
        save.put("languages", languages);
        if (!translations.isEmpty()) {
            save.put("translations", translations);
        }
        String publicationId = (String) run("QB_PUBLICATION_SAVE", token, save).get("publicationId");
        assertThat(submit(token, publicationId).get("status")).isEqualTo("LIVE");
        return publicationId;
    }

    /** The titles of the 往来's results, as a taker reading {@code language} gets them. */
    @SuppressWarnings("unchecked")
    private List<Object> resultTitles(String token, String handle, String language) {
        Map<String, Object> page = client.post().uri("/api/queries/qb.app.sponsor-events")
            .contentType(MediaType.APPLICATION_JSON).header(HttpHeaders.AUTHORIZATION, token)
            .header(HttpHeaders.ACCEPT_LANGUAGE, language)
            .bodyValue(Map.of("params", Map.of("handle", handle), "limit", 50)).exchange().expectStatus().isOk()
            .expectBody(MAP).returnResult().getResponseBody();
        return ((List<Map<String, Object>>) page.get("items")).stream()
            .filter(row -> "RESULT".equals(row.get("kind"))).map(row -> row.get("title")).toList();
    }

    @Test
    void theEventsNameEachPublicationInTheTakersLanguageElseInItsOriginal() {
        String sponsor = newSponsor(unique("s-vl"));
        credit(sponsor, 50_000);
        String handle = publishedPage(sponsor);
        String token = sponsorToken(sponsor);

        // Written in Chinese and translated into English; another in Chinese only.
        String both = live(sponsor, quizIn(token, "zh", "en"), "怎样推荐朋友", List.of("zh", "en"),
            Map.of("en", Map.of("name", "How to refer a friend")));
        String chineseOnly = live(sponsor, quizIn(token, "zh", null), "只有中文的问答", List.of("zh"), Map.of());

        String takerId = newTaker(unique("t-vl"), "JP");
        assertThat(play(takerId, both, true, true)).containsEntry("passed", true);
        clock.advance(Duration.ofMinutes(1));
        assertThat(play(takerId, chineseOnly, true, true)).containsEntry("passed", true);
        String taker = taker(takerId);

        assertThat(resultTitles(taker, handle, "en"))
            .containsExactlyInAnyOrder("How to refer a friend", "只有中文的问答");
        assertThat(resultTitles(taker, handle, "zh")).containsExactlyInAnyOrder("怎样推荐朋友", "只有中文的问答");
        // No Japanese: the author's original (Chinese), not English first.
        assertThat(resultTitles(taker, handle, "ja")).containsExactlyInAnyOrder("怎样推荐朋友", "只有中文的问答");
    }

    /** Rows of a template as a taker reading {@code language} gets them. */
    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> rowsIn(String template, String token, Map<String, Object> params,
        String language) {
        Map<String, Object> page = client.post().uri("/api/queries/" + template)
            .contentType(MediaType.APPLICATION_JSON).header(HttpHeaders.AUTHORIZATION, token)
            .header(HttpHeaders.ACCEPT_LANGUAGE, language)
            .bodyValue(Map.of("params", params, "limit", 200)).exchange().expectStatus().isOk()
            .expectBody(MAP).returnResult().getResponseBody();
        return (List<Map<String, Object>>) page.get("items");
    }

    /** The public Sponsor page's company, as a visitor whose interface is {@code language} gets it. */
    @SuppressWarnings("unchecked")
    private Object pageCompany(String handle, String language) {
        Map<String, Object> page = client.get().uri("/api/public/queries/qb.public.sponsor-page?p.handle=" + handle)
            .header(HttpHeaders.ACCEPT_LANGUAGE, language).exchange().expectStatus().isOk().expectBody(MAP).returnResult().getResponseBody();
        return ((List<Map<String, Object>>) page.get("items")).getFirst().get("company");
    }

    /**
     * Package 2 (S33i): the company's name in the taker's interface language, else as written: the home's card, the
     * quiz's page and the Sponsor page's head (the official Sponsor showed 「好好学习吧平台官方」 in English).
     */
    @Test
    void theCompanyIsNamedInTheTakersLanguageElseAsWritten() {
        String sponsor = newSponsor(unique("s-vn"));
        credit(sponsor, 50_000);
        String handle = publishedPage(sponsor);
        String token = sponsorToken(sponsor);
        saveSponsorProfile(token, body("displayName", "Ann", "company", "云岭茶舍", "intro", "Hello",
            "companyNames", Map.of("en", Map.of("text", "Yunling Teahouse"))));
        String publicationId = live(sponsor, quizIn(token, "zh", "en"), "云岭的茶", List.of("zh", "en"),
            Map.of("en", Map.of("name", "Yunling tea")));
        String taker = taker(newTaker(unique("t-vn"), "JP"));

        for (var expected : List.of(List.of("en", "Yunling Teahouse"), List.of("zh", "云岭茶舍"),
                List.of("ja", "云岭茶舍"))) {
            String language = expected.get(0);
            Object named = expected.get(1);
            assertThat(rowsIn("qb.app.feed", taker, Map.of("at", clock.instant().toString(), "country", "JP"),
                language)).filteredOn(row -> publicationId.equals(row.get("publicationId"))).singleElement()
                .satisfies(row -> assertThat(row.get("sponsorCompany")).as(language).isEqualTo(named));
            assertThat(rowsIn("qb.app.publication", taker,
                Map.of("publicationId", publicationId, "at", clock.instant().toString(), "country", "JP"), language))
                .singleElement().satisfies(row -> assertThat(row.get("sponsorCompany")).as(language)
                    .isEqualTo(named));
            assertThat(pageCompany(handle, language)).as(language).isEqualTo(named);
        }

        // A brand name not translated is the same in every language.
        saveSponsorProfile(token, body("displayName", "Ann", "company", "云岭茶舍", "intro", "Hello",
            "companyNames", Map.of("en", Map.of("text", "Yunling Teahouse")), "companyUntranslated", true));
        assertThat(pageCompany(handle, "en")).isEqualTo("云岭茶舍");
    }

    /** A public template's rows, as a visitor whose interface is {@code language} gets them. */
    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> publicRows(String template, String query, String language) {
        Map<String, Object> page = client.get().uri("/api/public/queries/" + template + "?" + query)
            .header(HttpHeaders.ACCEPT_LANGUAGE, language)
            .exchange().expectStatus().isOk().expectBody(MAP).returnResult().getResponseBody();
        return (List<Map<String, Object>>) page.get("items");
    }

    /**
     * Package 3: the rest of what a taker reads of a quiz, its prize and its Sponsor follows the interface language
     * too, else the original: the record of answers, the Kudos ledger and the prize list (the company there was always
     * the one written), and the public share page, in the visitor's interface language (a link's ?lang= no longer picks it).
     */
    @Test
    void theTakersListsAndTheSharePageNameTheQuizAndTheCompanyInTheirLanguage() {
        String sponsor = newSponsor(unique("s-v3"));
        credit(sponsor, 50_000);
        publishedPage(sponsor);
        String token = sponsorToken(sponsor);
        saveSponsorProfile(token, body("displayName", "Ann", "company", "云岭茶舍", "intro", "Hello",
            "companyNames", Map.of("en", Map.of("text", "Yunling Teahouse"))));
        String publicationId = live(sponsor, quizIn(token, "zh", "en"), "云岭的茶", List.of("zh", "en"),
            Map.of("en", Map.of("name", "Yunling tea")));
        String takerId = newTaker(unique("t-v3"), "JP");
        assertThat(play(takerId, publicationId, true, true)).containsEntry("passed", true);
        String taker = taker(takerId);

        for (var expected : List.of(List.of("en", "Yunling tea", "Yunling Teahouse"),
                List.of("ja", "云岭的茶", "云岭茶舍"), List.of("zh", "云岭的茶", "云岭茶舍"))) {
            String language = expected.get(0);
            String name = expected.get(1);
            String company = expected.get(2);
            assertThat(rowsIn("qb.app.history", taker, Map.of("at", clock.instant().toString()), language))
                .filteredOn(row -> publicationId.equals(row.get("publicationId"))).singleElement()
                .satisfies(row -> assertThat(row.get("sponsorCompany")).as(language).isEqualTo(company));
            assertThat(rowsIn("qb.app.ledger", taker, Map.of(), language))
                .filteredOn(row -> publicationId.equals(String.valueOf(row.get("publicationId")))).isNotEmpty()
                .allSatisfy(row -> {
                    assertThat(row.get("name")).as(language).isEqualTo(name);
                    assertThat(row.get("sponsorCompany")).as(language).isEqualTo(company);
                });
            // Signed out: the interface's language; a share link's ?lang= (old clients still pass it as language)
            // no longer picks the texts (the one rule, 2026-12-14).
            assertThat(publicRows("qb.public.publication", "p.publicationId=" + publicationId, language))
                .singleElement().satisfies(row -> {
                    assertThat(row.get("name")).as(language).isEqualTo(name);
                    assertThat(row.get("sponsorCompany")).as(language).isEqualTo(company);
                });
            assertThat(publicRows("qb.public.publication", "p.publicationId=" + publicationId + "&p.language="
                + language, "zh")).singleElement()
                .satisfies(row -> assertThat(row.get("name")).as("?lang=" + language).isEqualTo("云岭的茶"));
        }
    }

    /**
     * Package 3 (LANG-1's known limit): a Sponsor's achievement written in Chinese and translated into Japanese only is
     * shown to a taker reading English in Chinese, its author's language, never in Japanese because "ja" sorts first;
     * the template gives the text, no longer every language for the page to choose from.
     */
    @Test
    void anAchievementWithoutTheTakersLanguageIsShownAsItsAuthorWroteIt() {
        String sponsor = newSponsor(unique("s-va"));
        String handle = publishedPage(sponsor);
        String token = sponsorToken(sponsor);
        Map<String, Object> input = new java.util.LinkedHashMap<>();
        input.put("name", Map.of("zh", "品茶师", "ja", "利き茶師"));
        input.put("description", Map.of("zh", "喝过十种茶"));
        String achievementId = (String) run(com.jabiz.quizbuks.achievement.AchievementProcesses.SAVE, token, input)
            .get("achievementId");
        String taker = taker(newTaker(unique("t-va"), "JP"));

        for (var expected : List.of(List.of("en", "品茶师"), List.of("ja", "利き茶師"), List.of("zh", "品茶师"))) {
            assertThat(rowsIn("qb.app.sponsor-achievements", taker, Map.of("handle", handle), expected.get(0)))
                .filteredOn(row -> achievementId.equals(row.get("achievementId"))).singleElement()
                .satisfies(row -> {
                    assertThat(row.get("name")).as(expected.get(0)).isEqualTo(expected.get(1));
                    assertThat(row.get("description")).as(expected.get(0)).isEqualTo("喝过十种茶");
                });
        }
    }

    private Object text(String sql, Object... args) {
        return query("SELECT " + sql + " AS t", args).getFirst().get("t");
    }

    /** The database's {@code qb_text} (V176) on each way texts are stored, and its fallbacks; as content.QbTexts. */
    @Test
    void theDatabasesTextFunctionReadsEveryShape() {
        String card = "{\"en\":{\"name\":\"How to refer a friend\",\"prizeName\":\" \"}}";
        String withHashes = "{\"en\":{\"name\":{\"text\":\"How to refer a friend\",\"hash\":\"h\"}},"
            + "\"ja\":{\"intro\":{\"text\":\"紹介\",\"hash\":\"h\"}}}";
        for (String stored : List.of(card, withHashes)) {
            assertThat(text("qb_text(CAST(? AS jsonb), 'name', ?, ?)", stored, "en", "怎样推荐朋友"))
                .isEqualTo("How to refer a friend");
            assertThat(text("qb_text(CAST(? AS jsonb), 'name', ?, ?)", stored, "ja", "怎样推荐朋友"))
                .isEqualTo("怎样推荐朋友");
        }
        assertThat(text("qb_text(CAST(? AS jsonb), 'intro', ?, ?)", withHashes, "ja", "介绍")).isEqualTo("紹介");
        assertThat(text("qb_text(CAST(? AS jsonb), 'prizeName', ?, ?)", card, "en", "一杯茶")).isEqualTo("一杯茶");
        assertThat(text("qb_text(CAST(NULL AS jsonb), 'name', ?, ?)", "en", "茶")).isEqualTo("茶");

        String texts = "{\"zh\":\"茶的成就\",\"en\":\"Tea\",\"ja\":\"\"}";
        assertThat(text("qb_text(CAST(? AS jsonb), ?, ?)", texts, "en", "zh")).isEqualTo("Tea");
        assertThat(text("qb_text(CAST(? AS jsonb), ?, ?)", texts, "ja", "zh")).isEqualTo("茶的成就");
        assertThat(text("qb_text(CAST(? AS jsonb), ?, CAST(NULL AS text))", texts, "ja")).isEqualTo("Tea");
        assertThat(text("qb_text(CAST(? AS jsonb), ?, CAST(NULL AS text))", "{\"zh\":\"只有中文\"}", "en"))
            .isEqualTo("只有中文");
        assertThat(text("qb_text(CAST(? AS jsonb), ?, ?)", "\"plain\"", "en", "zh")).isNull();

        // V178 (package 3): translations kept without their original ({language: text}, field null).
        String flat = "{\"en\":\"Yunling Teahouse\",\"ja\":\" \"}";
        assertThat(text("qb_text(CAST(? AS jsonb), CAST(NULL AS text), ?, ?)", flat, "en", "云岭茶舍"))
            .isEqualTo("Yunling Teahouse");
        assertThat(text("qb_text(CAST(? AS jsonb), CAST(NULL AS text), ?, ?)", flat, "ja", "云岭茶舍"))
            .isEqualTo("云岭茶舍");
        assertThat(text("qb_text(CAST(NULL AS jsonb), CAST(NULL AS text), ?, ?)", "en", "云岭茶舍"))
            .isEqualTo("云岭茶舍");
    }
}
