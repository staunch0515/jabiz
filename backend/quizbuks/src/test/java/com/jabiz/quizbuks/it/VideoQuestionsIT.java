package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.asset.AssetProcesses;
import com.jabiz.quizbuks.content.QuizProcesses;
import com.jabiz.quizbuks.publishing.PublishingCodes;
import com.jabiz.quizbuks.publishing.VideoPublications;
import com.jabiz.quizbuks.publishing.VideoQuestions;
import com.jabiz.runtime.test.TestTokens;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Q127 G (docs/quizbuks/plans/impl/Q127.md §4, board V4q): 「给这条视频加上题目」. From a submitted video publication of
 * the caller's, one quiz draft with the video as its material and the video's titles and leads as the quiz's title and
 * introduction in each language; asked again, the same draft; nothing of the publication changes but the draft it
 * keeps.
 */
class VideoQuestionsIT extends PlayItSupport {

    static final String VIDEO = "https://www.bilibili.com/video/BV1GJ411x7h7";

    @AfterEach
    void onlyInserted() {
        assertNothingUpdated();
    }

    String asset(String sponsor) {
        return (String) run(AssetProcesses.SAVE, sponsorToken(sponsor), body("kind", "VIDEO_LINK", "name", "Clip",
            "language", "en", "url", VIDEO, "durationSec", 95)).get("assetId");
    }

    Map<String, Object> draftOf(String assetId) {
        Map<String, Object> input = new LinkedHashMap<>();
        input.put("assetId", assetId);
        // In order: the first language written is the video's base.
        Map<String, String> titles = new LinkedHashMap<>();
        titles.put("en", "How we roast");
        titles.put("zh", "我们怎样烘焙");
        titles.put("ja", "焙煎のしかた");
        Map<String, String> leads = new LinkedHashMap<>();
        leads.put("en", "Two minutes in the roastery");
        leads.put("zh", "在烘焙间的两分钟");
        input.put("titles", titles);
        input.put("leads", leads);
        input.put("viewsPlanned", 50);
        return input;
    }

    String draft(String sponsor, String assetId) {
        Map<String, Object> saved = run(VideoPublications.SAVE, sponsorToken(sponsor), draftOf(assetId));
        assertThat((List<?>) saved.get("problems")).isEmpty();
        return (String) saved.get("publicationId");
    }

    String live(String sponsor, String assetId) {
        String publicationId = draft(sponsor, assetId);
        assertThat(submit(sponsorToken(sponsor), publicationId).get("status")).isEqualTo("LIVE");
        return publicationId;
    }

    Map<String, Object> quiz(Object quizId) {
        return latest("qb_quiz_version", "quiz_id", "quiz_id = '" + quizId + "'").getFirst();
    }

    static Map<String, String> translations(Object quizId, String language) {
        Map<String, String> texts = new LinkedHashMap<>();
        latest("qb_content_translation_version", "translation_id", "quiz_id = '" + quizId + "' AND language = '"
            + language + "'").forEach(row -> texts.put((String) row.get("element_key"), (String) row.get("text")));
        return texts;
    }

    @Test
    void theDraftCarriesTheVideoAndItsTextsAndIsMadeOnce() {
        String sponsor = newSponsor(unique("s-q127g-make"));
        String token = sponsorToken(sponsor);
        String assetId = asset(sponsor);
        String publicationId = live(sponsor, assetId);
        Map<String, Object> before = row(publicationId);

        Map<String, Object> made = run(VideoQuestions.ADD, token, body("publicationId", publicationId, "title",
            "Roasting, the questions", "kind", "SURVEY"));
        assertThat(made).containsEntry("created", true);
        String quizId = (String) made.get("quizId");

        // The quiz: the title asked, the video's lead as its introduction, the video's base language (the first of
        // those it has a title in, here en) as its base.
        assertThat(quiz(quizId)).containsEntry("title", "Roasting, the questions").containsEntry("kind", "SURVEY")
            .containsEntry("intro", "Two minutes in the roastery").containsEntry("language", "en")
            .containsEntry("owner_id", sponsor).containsEntry("status", "DRAFT");
        // Its one material is the publication's video, recorded as one more place the asset is used.
        assertThat(latest("qb_material_version", "material_id", "quiz_id = '" + quizId + "'")).singleElement()
            .satisfies(material -> {
                assertThat(material).containsEntry("kind", "VIDEO_LINK").containsEntry("url", VIDEO);
                assertThat(String.valueOf(material.get("duration_sec"))).startsWith("95");
                assertThat(query("SELECT 1 FROM qb_asset_use WHERE asset_id = ? AND target_kind = 'MATERIAL' "
                    + "AND target_id = ?", assetId, String.valueOf(material.get("material_id")))).hasSize(1);
            });
        // The other languages: the title in each, the introduction where the video has a lead.
        assertThat(translations(quizId, "zh")).containsEntry("quiz.title", "我们怎样烘焙")
            .containsEntry("quiz.intro", "在烘焙间的两分钟");
        assertThat(translations(quizId, "ja")).containsEntry("quiz.title", "焙煎のしかた").doesNotContainKey("quiz.intro");

        // The publication keeps the draft and is otherwise as it was.
        Map<String, Object> after = row(publicationId);
        assertThat(after).containsEntry("questions_quiz_id", quizId).containsEntry("status", "LIVE")
            .containsEntry("video", before.get("video")).containsEntry("views_planned", before.get("views_planned"))
            .containsEntry("start_at", before.get("start_at")).containsEntry("end_at", before.get("end_at"));

        // Asked again, whatever is asked: the same draft, as it is.
        assertThat(run(VideoQuestions.ADD, token, body("publicationId", publicationId, "title", "Another",
            "kind", "QUIZ"))).containsEntry("quizId", quizId).containsEntry("created", false);
        assertThat(quiz(quizId)).containsEntry("title", "Roasting, the questions").containsEntry("kind", "SURVEY");
        assertThat(row(publicationId)).containsEntry("revision", after.get("revision"));
    }

    @Test
    void theTitleDefaultsToTheVideosAndARemovedDraftIsMadeAnew() {
        String sponsor = newSponsor(unique("s-q127g-again"));
        String token = sponsorToken(sponsor);
        String publicationId = live(sponsor, asset(sponsor));

        String first = (String) run(VideoQuestions.ADD, token, body("publicationId", publicationId)).get("quizId");
        assertThat(quiz(first)).containsEntry("title", "How we roast").containsEntry("kind", "QUIZ");

        run(QuizProcesses.DELETE, token, body("quizId", first));
        Map<String, Object> second = run(VideoQuestions.ADD, token, body("publicationId", publicationId));
        assertThat(second).containsEntry("created", true);
        assertThat(second.get("quizId")).isNotEqualTo(first);
        assertThat(row(publicationId)).containsEntry("questions_quiz_id", second.get("quizId"));
    }

    @Test
    void itIsMadeWhileInReviewAndAfterTheEnd() {
        String sponsor = newSponsor(unique("s-q127g-states"));
        String token = sponsorToken(sponsor);
        autoApprove(false);
        try {
            String reviewed = draft(sponsor, asset(sponsor));
            Map<String, Object> submitted = submit(token, reviewed);
            assertThat(submitted).containsEntry("status", "PENDING_REVIEW");
            assertThat(run(VideoQuestions.ADD, token, body("publicationId", reviewed)))
                .containsEntry("created", true);
            // What the reviewer approves is what was submitted: the draft kept beside it is no part of it.
            decide((String) submitted.get("approvalRequestId"), "APPROVE", null);
            assertThat(row(reviewed)).containsEntry("status", "LIVE");
        } finally {
            autoApprove(true);
        }

        // Ended: the button is still there, and the draft is made from what the publication copied.
        token = sponsorToken(sponsor);
        String ended = live(sponsor, asset(sponsor));
        run(VideoPublications.END, token, body("publicationId", ended));
        Map<String, Object> made = run(VideoQuestions.ADD, token, body("publicationId", ended));
        assertThat(made).containsEntry("created", true);
        assertThat(latest("qb_material_version", "material_id", "quiz_id = '" + made.get("quizId") + "'"))
            .singleElement().satisfies(material -> assertThat(material).containsEntry("url", VIDEO));
        assertThat(row(ended)).containsEntry("status", "ENDED").containsEntry("questions_quiz_id", made.get("quizId"));
    }

    @Test
    void onlyTheOwnersSubmittedVideoWithBothPermissions() {
        String sponsor = newSponsor(unique("s-q127g-refuse"));
        String token = sponsorToken(sponsor);
        String assetId = asset(sponsor);
        String publicationId = live(sponsor, assetId);

        // Another sponsor's: as good as none.
        refused(VideoQuestions.ADD, sponsorToken(sponsorB()), body("publicationId", publicationId), 404);
        // Each permission alone is not enough.
        refused(VideoQuestions.ADD, TestTokens.bearer(tokens, sponsor, QbPermissions.PUBLICATION_WRITE),
            body("publicationId", publicationId), 403);
        refused(VideoQuestions.ADD, TestTokens.bearer(tokens, sponsor, QbPermissions.CONTENT_WRITE),
            body("publicationId", publicationId), 403);
        // A draft has no such button; a quiz's publication is no video; a kind that is none.
        assertThat(codes(refused(VideoQuestions.ADD, token, body("publicationId", draft(sponsor, assetId)),
            422))).containsExactly(PublishingCodes.VIDEO_NOT_SUBMITTED);
        credit(sponsor, 10_000);
        assertThat(codes(refused(VideoQuestions.ADD, token, body("publicationId",
            livePublication(sponsor, unique("Q127G quiz"))), 422))).containsExactly(PublishingCodes.NOT_VIDEO);
        refused(VideoQuestions.ADD, token, body("publicationId", publicationId, "kind", "VIDEO"), 400);
        // Nothing was made.
        assertThat(row(publicationId).get("questions_quiz_id")).isNull();
    }
}
