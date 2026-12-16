package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.content.ContentLanguages;
import com.jabiz.quizbuks.content.VideoEmbeds;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 2026-12-16 (staging): a quiz written in Chinese whose Japanese translation has its own video of the material to watch.
 * The card froze the Chinese video; the start page took it for a shared video (no material) and led with it, then
 * listed the Japanese one under it. {@code qb.app.publication} now says whether the card's video is the shared one
 * ({@code videoShared}); it is not here, so the page leads with the language shown's own video of the material.
 */
class TranslatedVideoIT extends PlayItSupport {

    private static final String ZH = "https://media.example.com/v/46cc73b02907432a.mp4";
    private static final String JA = "https://media.example.com/v/5df3453e8406450b.mp4";
    private static final JsonMapper JSON = JsonMapper.builder().build();

    @BeforeEach
    void reviewedByDefault() {
        autoApprove(true);
    }

    @SuppressWarnings("unchecked")
    @Test
    void theCardsVideoIsTheAuthorsMaterialNotASharedVideoAndJapaneseShowsItsOwn() {
        String sponsor = newSponsor(unique("s-translated-video"));
        credit(sponsor, 100_000);
        String token = sponsorToken(sponsor);
        String quizId = (String) run("QB_QUIZ_SAVE", token, body("title", "吹风机", "language", "zh",
            "intro", "两道题。", "timeLimitSec", 300)).get("quizId");
        String base = (String) run("QB_MATERIAL_SAVE", token, body("quizId", quizId, "kind", "VIDEO_LINK",
            "title", "中文", "url", ZH, "watchToAnswer", true, "durationSec", 189)).get("itemId");
        Map<String, Object> q1 = run("QB_QUESTION_SAVE", token, body("quizId", quizId, "stem", "法国的首都？",
            "points", 2, "options", List.of(body("text", "巴黎", "correct", true), body("text", "里昂"))));
        Map<String, Object> q2 = run("QB_QUESTION_SAVE", token, body("quizId", quizId, "stem", "日本的首都？",
            "points", 3, "options", List.of(body("text", "东京", "correct", true), body("text", "大阪"))));
        List<String> o1 = (List<String>) q1.get("partIds");
        List<String> o2 = (List<String>) q2.get("partIds");
        run("QB_QUIZ_LANGUAGES_SET", token, body("quizId", quizId, "languages", List.of("ja")));
        run("QB_TRANSLATION_SAVE", token, body("quizId", quizId, "language", "ja", "entries", List.of(
            body("key", ContentLanguages.TITLE, "text", "ドライヤー"),
            body("key", ContentLanguages.INTRO, "text", "二問。"),
            body("key", ContentLanguages.stem(q1.get("itemId")), "text", "フランスの首都は？"),
            body("key", ContentLanguages.optionText(o1.get(0)), "text", "パリ"),
            body("key", ContentLanguages.optionText(o1.get(1)), "text", "リヨン"),
            body("key", ContentLanguages.stem(q2.get("itemId")), "text", "日本の首都は？"),
            body("key", ContentLanguages.optionText(o2.get(0)), "text", "東京"),
            body("key", ContentLanguages.optionText(o2.get(1)), "text", "大阪"))));
        run("QB_MATERIAL_SAVE", token, body("quizId", quizId, "kind", "VIDEO_LINK", "title", "日语", "url", JA,
            "variantOf", base, "language", "ja"));
        Map<String, Object> version = run("QB_QUIZ_PUBLISH_VERSION", token, body("quizId", quizId));
        assertThat(version.get("languages")).isEqualTo(List.of("zh", "ja"));

        Instant now = clock.instant();
        Map<String, Object> save = complete((String) version.get("versionId"), "吹风机", now, now.plus(Duration.ofDays(7)));
        save.put("regions", List.of("GLOBAL"));
        save.put("maxWinners", 1000);
        save.put("languages", List.of("zh", "ja"));
        save.put("translations", Map.of("ja", Map.of("name", "ドライヤー")));
        String publicationId = (String) run("QB_PUBLICATION_SAVE", token, save).get("publicationId");
        assertThat(submit(token, publicationId).get("status")).isEqualTo("LIVE");
        assertThat(card(publicationId)).containsEntry("video", VideoEmbeds.player(ZH).get())
            .containsEntry("shared_video_id", null);

        String taker = taker(newTaker(unique("t-translated-video"), "JP"));
        for (String language : List.of("zh", "ja")) {
            Map<String, Object> page = itemsIn("qb.app.publication", taker, Map.of("params", Map.of("publicationId",
                publicationId, "at", clock.instant().toString(), "country", "JP"), "limit", 1), language).getFirst();
            // The card's video, the author's material, is no shared video in either language.
            assertThat(page).as(language).containsEntry("video", VideoEmbeds.player(ZH).get())
                .containsEntry("videoShared", false).containsEntry("displayLanguage", language);
            List<Map<String, Object>> materials = JSON.readValue((String) page.get("materials"), List.class);
            // The material to watch in the language shown: its own video there (the page leads with it, once).
            assertThat(materials).as(language).singleElement().satisfies(m -> assertThat(m)
                .containsEntry("url", "ja".equals(language) ? JA : ZH).containsEntry("watchToAnswer", true));
        }
        assertNothingUpdated();
    }
}
