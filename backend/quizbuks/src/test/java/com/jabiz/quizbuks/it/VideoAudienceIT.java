package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.achievement.AchievementProcesses;
import com.jabiz.quizbuks.asset.AssetProcesses;
import com.jabiz.quizbuks.audience.AudienceCriteria;
import com.jabiz.quizbuks.block.BlockProcesses;
import com.jabiz.quizbuks.play.VideoViews;
import com.jabiz.quizbuks.publishing.VideoPublications;
import com.jabiz.quizbuks.region.RegionExceptions;
import com.jabiz.quizbuks.reward.StaffProcesses;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.quizbuks.topic.TopicProcesses;
import com.jabiz.quizbuks.tree.TreeProcesses;
import com.jabiz.quizbuks.tree.TreeRules;
import com.jabiz.quizbuks.videoview.VideoViewRules;
import com.jabiz.runtime.test.TestTokens;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Q127 package C (docs/quizbuks/plans/impl/Q127.md §1 rule 6, §5.1): "who may see" a video publication, each way of
 * it, on the takers' templates. Every case asserts three things of one taker and one video publication: whether the
 * home lists it ({@code qb.app.feed}), what its page gives ({@code qb.app.publication}: no row, or {@code canView}) and
 * what {@code QB_VIDEO_VIEW_REPORT} makes of their watching. The templates' conditions are the feed's and the page's
 * own (a video publication is a card like any), the report's are a start's ({@code VideoViews.visible}); this class is
 * where the two are compared for video publications. Where they differ by design it is written at the case: the
 * home's own filters (placement, the interface language, the strict mode, one's own publications) are not "who may
 * see it" and a link still shows and counts it.
 */
// The addresses are ForeignVideoIT's: Japan, unless a test says where it is.
@TestPropertySource(properties = {"jabiz.geoip.database=src/test/resources/geoip/test-countries.csv",
    "jabiz.security.trusted-proxies=10.0.0.0/8"})
@Import(ForeignVideoIT.Connection.class)
class VideoAudienceIT extends VideoAudienceItSupport {

    @AfterEach
    void onlyInserted() {
        ForeignVideoIT.address = ForeignVideoIT.JAPAN;
        assertNothingUpdated();
    }

    // ---- 1, 2: public or invited; on the home or by its link only ---------------------------------------------------

    @Test
    void anInvitedVideoIsItsInviteesAndALinkOnlyOneIsNeverListed() {
        String sponsor = newSponsor(unique("s-q127c-inv"));
        String token = sponsorToken(sponsor);
        String inviteeName = unique("t-q127c-invitee");
        String inviteeId = verifiedUser(inviteeName);
        profile(inviteeId, "JP");
        Map<String, Object> input = draftOf(sponsor, VIDEO);
        input.put("audience", "INVITED");
        String invited = (String) run(VideoPublications.SAVE, token, input).get("publicationId");
        run("QB_INVITATION_ADD", token, body("publicationId", invited, "emails",
            List.of(inviteeName.toLowerCase() + "@example.com")));
        assertThat(submit(token, invited)).containsEntry("status", "LIVE");

        // 1: never on the home (reached from its mail); the invitee's link shows and counts it, a stranger's nothing.
        String stranger = newTakerToken("stranger");
        refused("QB_VIEW", stranger, body("publicationId", invited), 404);
        sees("invited, a stranger", stranger, invited, false, null, VideoViewRules.NOT_VISIBLE);
        // Opening its link claims the invitation for the account (QB_VIEW, as the App's page does before it reads).
        run("QB_VIEW", taker(inviteeId), body("publicationId", invited));
        assertThat(page(taker(inviteeId), "JP", invited, Map.of())).containsEntry("invited", true);
        sees("invited, the invitee", taker(inviteeId), invited, false, true, VideoViewRules.COUNTED);

        // 2: only by its QR code or link: in no list, the link shows and counts it.
        String linkOnly = liveVideo(sponsor, VIDEO, Map.of("placement", "LINK_ONLY"));
        String jp = newTakerToken("link");
        assertThat(listed(jp, "JP", Map.of("includeAnswered", true), null)).doesNotContain(linkOnly);
        sees("link only", jp, linkOnly, false, true, VideoViewRules.COUNTED);
    }

    // ---- 3, 10, 11, 12: the region, the state, the interface language, mainland China -------------------------------

    @Test
    void theRegionTheStateTheLanguageAndAForeignVideoDecideIt() {
        String sponsor = newSponsor(unique("s-q127c-where"));
        String token = sponsorToken(sponsor);
        String jp = newTakerToken("jp");

        // 3: aimed at the US only.
        String usOnly = liveVideo(sponsor, VIDEO, Map.of("regions", List.of("US")));
        sees("another region", jp, usOnly, false, null, VideoViewRules.NOT_VISIBLE);
        sees("its region", taker(newTaker(unique("t-q127c-us"), "US")), "US", usOnly, Map.of(), true, true,
            VideoViewRules.COUNTED);

        // 10: paused it is nowhere; resumed it is back; ended by its Sponsor it is gone.
        String paused = liveVideo(sponsor);
        run("QB_PUBLICATION_PAUSE", token, body("publicationId", paused));
        sees("paused", jp, paused, false, null, VideoViewRules.NOT_LIVE);
        run("QB_PUBLICATION_RESUME", token, body("publicationId", paused));
        String other = newTakerToken("resumed");
        sees("resumed", other, paused, true, true, VideoViewRules.COUNTED);
        run(VideoPublications.END, token, body("publicationId", paused));
        sees("ended", jp, paused, false, null, VideoViewRules.NOT_LIVE);
        // Whoever watched it still opens its row (their record links to it); it can no longer be watched as a view.
        assertThat(page(other, "JP", paused, Map.of())).containsEntry("canView", false).containsKey("viewedAt");

        // 11: titled in Chinese only, the home of a Japanese interface does not list it, a Chinese one does. The
        // language is the home's filter, not who may see it: its link shows it and the watching counts.
        Map<String, Object> zhOnly = draftOf(sponsor, VIDEO);
        zhOnly.put("titles", Map.of("zh", "只有中文"));
        zhOnly.put("leads", Map.of());
        String chinese = (String) run(VideoPublications.SAVE, token, zhOnly).get("publicationId");
        assertThat(submit(token, chinese)).containsEntry("status", "LIVE");
        Map<String, Object> byLanguage = Map.of("languages", "ui");
        String threeLanguages = liveVideo(sponsor);
        assertThat(listed(jp, "JP", byLanguage, "ja")).doesNotContain(chinese).contains(threeLanguages);
        assertThat(feedIn(jp, "JP", byLanguage, "zh")).filteredOn(row -> chinese.equals(row.get("publicationId")))
            .singleElement().satisfies(row -> assertThat(row).containsEntry("name", "只有中文")
                .containsEntry("kind", "VIDEO").containsEntry("rewardMethod", "NONE"));
        sees("another language", jp, chinese, true, true, VideoViewRules.COUNTED);

        // 12: a foreign video from mainland China (the page passes what the platform said of the address; the report
        // reads the address itself).
        Map<String, Object> mainland = Map.of("mainlandChina", true);
        String foreign = liveVideo(sponsor, FOREIGN, Map.of());
        assertThat(page(jp, "JP", foreign, mainland)).containsEntry("regionBlocked", true);
        ForeignVideoIT.address = ForeignVideoIT.UNKNOWN;
        sees("a foreign video", jp, "JP", foreign, mainland, false, false, VideoViewRules.NOT_VISIBLE);
        // With an exception of headquarters for the Sponsor it is as any.
        run(RegionExceptions.ADD, TestTokens.bearer(tokens, "q127c-region", QbPermissions.ADMIN_REGION_READ,
            QbPermissions.ADMIN_REGION_WRITE), body("kind", "SPONSOR", "sponsorId", sponsor, "reason", "Licensed"));
        sees("a foreign video with an exception", jp, "JP", foreign, mainland, true, true, VideoViewRules.COUNTED);
        ForeignVideoIT.address = ForeignVideoIT.JAPAN;
    }

    // ---- 13, 14, 15, 16: blocks, the strict mode, one's own and a staff member's -------------------------------------

    @Test
    void blocksTheStrictModeTheOwnerAndTheStaff() {
        String sponsor = newSponsor(unique("s-q127c-who"));
        String token = sponsorToken(sponsor);
        String publicationId = liveVideo(sponsor);
        String jp = newTakerToken("blocks");

        // 13: blocked, the publication then its Sponsor: off the home, the page says so, not counted.
        for (String kind : List.of("PUBLICATION", "SPONSOR")) {
            Map<String, Object> block = run(BlockProcesses.ADD, jp, body("publicationId", publicationId, "kind", kind));
            assertThat(page(jp, "JP", publicationId, Map.of())).as(kind).containsEntry("blocked", true);
            sees("blocked " + kind, jp, publicationId, false, false, VideoViewRules.NOT_VISIBLE);
            run(BlockProcesses.REMOVE, jp, body("blockId", block.get("blockId")));
        }
        // A video publication has no quiz and no shared video's provider to block.
        assertThat(page(jp, "JP", publicationId, Map.of())).containsEntry("quizId", null)
            .containsEntry("videoProviderId", null);

        // 14: the strict mode lists only what shares a word with the topics liked: a video publication has no words, so
        // the home of a taker in strict mode never lists one (as a quiz without words). It is the home's filter: the
        // link shows it and the watching counts.
        String strict = newTakerToken("strict");
        String word = "q127c-coffee";
        if (query("SELECT 1 FROM qb_topic WHERE topic_id = ?", word).isEmpty()) {
            run(TopicProcesses.ADD, TestTokens.bearer(tokens, "q127c-topics", QbPermissions.ADMIN_TOPIC_READ,
                QbPermissions.ADMIN_TOPIC_WRITE), body("topicId", word, "nameZh", "咖啡", "nameJa", "コーヒー",
                "nameEn", "Coffee"));
        }
        run("QB_SETTINGS_SAVE", strict, body("likedTopics", List.of(word), "strictTopics", true));
        sees("strict mode", strict, publicationId, false, true, VideoViewRules.COUNTED);

        // 15: the publisher never finds their own on the home, opens it, and is never counted; a member of their staff
        // is a taker like any on the home and the page, and is never counted either.
        sees("the publisher", taker(sponsor), publicationId, false, true, VideoViewRules.EXCLUDED);
        String staffId = newTaker(unique("t-q127c-staff"), "JP");
        run(StaffProcesses.ADD, token, body("userId", staffId));
        sees("a staff member", taker(staffId), publicationId, true, true, VideoViewRules.EXCLUDED);
        assertThat(query("SELECT user_id FROM qb_video_view WHERE publication_id = ?", publicationId))
            .extracting(row -> row.get("user_id")).doesNotContain(sponsor, staffId);

        // Unblocked, the first taker is as any.
        sees("unblocked", jp, publicationId, true, true, VideoViewRules.COUNTED);
    }

    // ---- 17: what was watched ---------------------------------------------------------------------------------------

    @Test
    void aWatchedVideoLeavesTheHomeAndIsInTheRecordAmongTheAttempts() {
        String sponsor = newSponsor(unique("s-q127c-seen"));
        credit(sponsor, 10_000);
        String publicationId = liveVideo(sponsor);
        String quiz = livePublication(sponsor, unique("Q127c quiz"));
        String takerId = newTaker(unique("t-q127c-seen"), "JP");
        String token = taker(takerId);

        assertThat(feed(token, "JP", Map.of())).filteredOn(row -> publicationId.equals(row.get("publicationId")))
            .singleElement().satisfies(row -> assertThat(row).containsEntry("kind", "VIDEO")
                .containsEntry("viewedAt", null).containsEntry("introLead", "Two minutes in the roastery")
                .containsEntry("myAttemptId", null).containsKey("video").containsKey("videoDurationSec"));
        // The list's filter by kind: what is to be answered, and the videos.
        Map<String, Object> answerable = Map.of("params", Map.of("at", clock.instant().toString(), "country", "JP"),
            "filters", List.of(Map.of("field", "kind", "op", "in", "values", List.of("QUIZ", "SURVEY"))), "limit", 200);
        assertThat(items("qb.app.feed", token, answerable)).extracting(row -> String.valueOf(row.get("publicationId")))
            .contains(quiz).doesNotContain(publicationId);

        play(takerId, quiz, true, true);
        advance(java.time.Duration.ofMinutes(5));
        sees("not watched yet", token, publicationId, true, true, VideoViewRules.COUNTED);

        // Off the home; with the answered ones it is listed again, saying when it was watched.
        assertThat(listed(token, "JP", Map.of(), null)).doesNotContain(publicationId, quiz);
        assertThat(feed(token, "JP", Map.of("includeAnswered", true)))
            .filteredOn(row -> publicationId.equals(row.get("publicationId"))).singleElement()
            .satisfies(row -> assertThat(row.get("viewedAt")).isNotNull());
        // Its page still opens, and says so; watching again is not counted again.
        assertThat(page(token, "JP", publicationId, Map.of())).containsEntry("canView", true)
            .satisfies(row -> assertThat(row.get("viewedAt")).isNotNull());
        assertThat(watch(token, publicationId)).isEqualTo(VideoViewRules.ALREADY);

        // The record: the two kinds of rows by their time, the newest first.
        Map<String, Object> params = Map.of("at", clock.instant().toString());
        List<Map<String, Object>> record = items("qb.app.history", token, Map.of("params", params, "limit", 50));
        assertThat(record).extracting(row -> row.get("entry"), row -> String.valueOf(row.get("publicationId")),
                row -> row.get("category"), row -> row.get("kind"))
            .containsExactly(org.assertj.core.groups.Tuple.tuple("VIEW", publicationId, "VIEWED", "VIDEO"),
                org.assertj.core.groups.Tuple.tuple("ATTEMPT", quiz, "PASSED", "QUIZ"));
        Map<String, Object> view = record.getFirst();
        Object viewId = query("SELECT CAST(view_id AS text) AS id FROM qb_video_view WHERE publication_id = ?",
            publicationId).getFirst().get("id");
        assertThat(view).containsEntry("rowId", viewId).containsEntry("status", "VIEWED")
            .containsEntry("attemptId", null).containsEntry("reward", null).containsEntry("rewardStatus", null)
            .containsEntry("answeredCount", null).containsEntry("name", "How we roast")
            .containsKey("video").containsKey("videoDurationSec").containsEntry("videoVertical", false);
        assertThat(view.get("at")).isNotNull();
        Map<String, Object> attempt = record.get(1);
        assertThat(attempt).containsEntry("rowId", attempt.get("attemptId")).containsEntry("at",
            attempt.get("startedAt"));
        // The tabs filter by category: a watched row is in none of them but "all".
        for (String category : List.of("PASSED", "FAILED", "IN_PROGRESS", "TIMED_OUT")) {
            assertThat(items("qb.app.history", token, Map.of("params", params, "filters", List.of(Map.of("field",
                "category", "op", "eq", "value", category)), "limit", 50))).as(category)
                .noneMatch(row -> "VIEW".equals(row.get("entry")));
        }
        // What was answered only (the profile's "answered lately" and its count).
        assertThat(((Number) template("qb.app.history", token, Map.of("params", params, "filters", List.of(Map.of(
            "field", "entry", "op", "eq", "value", "ATTEMPT")), "limit", 50, "count", true)).get("total")).intValue())
            .isEqualTo(1);
        // Another taker's record has neither.
        assertThat(items("qb.app.history", newTakerToken("other"), Map.of("params", params, "limit", 50))).isEmpty();
    }

    // ---- 4, 9: what takers told, the city, and the count ------------------------------------------------------------

    @Test
    void whatTakersToldAndTheirCityDecideItAndTheCountReadsTheSame() {
        String sponsor = newSponsor(unique("s-q127c-told"));
        String female = newTakerToken("female");
        run("QB_PROFILE_ATTRIBUTES_SAVE", female, body("profileAnswers", List.of(answer("gender", List.of("FEMALE"),
            null))));
        String women = liveVideoFor(sponsor, condition("gender", List.of("FEMALE"), null, null));
        matchedOnly("an answer", women, female, newTakerToken("untold"));

        String tokyoId = newTaker(unique("t-q127c-tokyo"), "JP");
        Map<String, Object> profile = new HashMap<>();
        profile.put("displayName", "Q127c");
        profile.put("countryCode", "JP");
        profile.put("city", "Tokyo");
        profile.put("cityKey", "JP:东京");
        profile.put("preferredCurrency", "JPY");
        run("QB_PROFILE_SAVE", taker(tokyoId), profile);
        String inTokyo = liveVideoFor(sponsor, condition("city", List.of("JP:东京"), null, null));
        matchedOnly("the city", inTokyo, taker(tokyoId), newTakerToken("elsewhere"));

        // 9: the estimate of a video draft's audience is the owner's, rounded, as a quiz draft's.
        String token = sponsorToken(sponsor);
        String draft = (String) run(VideoPublications.SAVE, token, draftOf(sponsor, VIDEO)).get("publicationId");
        run("QB_PUBLICATION_AUDIENCE_SAVE", token, body("publicationId", draft, "criteria",
            new ArrayList<>(List.of(condition("gender", List.of("FEMALE"), null, null)))));
        assertThat(run("QB_AUDIENCE_COUNT", token, body("publicationId", draft))).containsKey("fewerThan");
        refused("QB_AUDIENCE_COUNT", sponsorToken(newSponsor(unique("s-q127c-told-other"))), body("publicationId",
            draft), 404);
    }

    // ---- 6: "with me": what the taker did with this Sponsor ---------------------------------------------------------

    @Test
    void whatTheTakerDidWithTheSponsorDecidesIt() {
        String sponsor = newSponsor(unique("s-q127c-here"));
        credit(sponsor, 100_000);
        String token = sponsorToken(sponsor);
        String teaFriend = achievement(token, "Tea friend");
        Map<String, Object> guestNode = node(null, "guest", "Guest", all(passed()));
        guestNode.put("achievementId", teaFriend);
        Map<String, Object> tiers = graph(token, "Tea levels", TreeRules.KIND_TIERS, List.of(guestNode));
        String guest = nodeIds(tiers).get("guest");
        String guestPub = liveBound(sponsor, unique("Q127c guest"), String.valueOf(tiers.get("treeId")), guest, FREE);
        String guestQuiz = String.valueOf(card(guestPub).get("quiz_id"));

        String regular = verifiedTaker("regular");
        assertThat(play(regular, guestPub, true, true)).containsEntry("passed", true);
        deliverEvents();
        deliverEvents();
        String stranger = taker(verifiedTaker("stranger"));

        // A video publication has no quiz of its own: the items read what the taker did at the Sponsor's quizzes.
        matchedOnly("answered here", liveVideoFor(sponsor, condition("hereAnswered", List.of(guestQuiz), null, null)),
            taker(regular), stranger);
        matchedOnly("a level here", liveVideoFor(sponsor, condition("hereTier", List.of(guest), null, null)),
            taker(regular), stranger);
        matchedOnly("an achievement here", liveVideoFor(sponsor, condition("hereAchievement", List.of(teaFriend),
            null, null)), taker(regular), stranger);
    }

    // ---- 7: the Sponsor's own questions -----------------------------------------------------------------------------

    @Test
    void aCustomItemDecidesItAndTheHomePromptsForItsAnswer() {
        String sponsor = newSponsor(unique("s-q127c-custom"));
        String token = sponsorToken(sponsor);
        Map<String, Object> item = new HashMap<>();
        item.put("answerKind", "NUMBER");
        item.put("name", Map.of("en", "Cups a week?"));
        item.put("question", Map.of("en", "Cups a week?"));
        item.put("options", List.of());
        item.put("min", 0);
        item.put("max", 50);
        String key = (String) run("QB_SPONSOR_CRITERION_SAVE", token, item).get("criterionKey");
        String publicationId = liveVideoFor(sponsor, condition(key, null, 3, 50));

        // Not answered: not listed, and the home's prompt names the item; the page of the Sponsor's questions opens by
        // the video publication, and an answer that meets the condition lists it.
        String taker = newTakerToken("cups");
        assertThat(feed(taker, "JP", Map.of("prompts", true)))
            .filteredOn(row -> publicationId.equals(String.valueOf(row.get("publicationId")))).singleElement()
            .satisfies(row -> assertThat(row).containsEntry("promptKeys", key).containsEntry("kind", "VIDEO"));
        String few = newTakerToken("few");
        run("QB_CRITERION_ANSWERS_SAVE", few, body("publicationId", publicationId, "customAnswers",
            List.of(answer(key, null, 1))));
        run("QB_CRITERION_ANSWERS_SAVE", taker, body("publicationId", publicationId, "customAnswers",
            List.of(answer(key, null, 4))));
        assertThat(feed(taker, "JP", Map.of("prompts", true)))
            .noneMatch(row -> publicationId.equals(String.valueOf(row.get("publicationId"))));
        matchedOnly("a custom item", publicationId, taker, few);
        // The Sponsors whose questions the taker answered: the way to this one's page of questions is the video
        // publication (the Sponsor has no page and nothing else).
        assertThat(items("qb.app.criterion-sponsors", taker, Map.of("limit", 20)))
            .extracting(row -> String.valueOf(row.get("publicationId"))).contains(publicationId);
    }

    // ---- the Sponsor's page and the page of who is not signed in ---------------------------------------------------

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> anybody(String template, String param, String value) {
        Map<String, Object> page = client.get().uri(b -> b.path("/api/public/queries/" + template)
                .queryParam("p." + param, "{value}").build(value))
            .exchange().expectStatus().isOk().expectBody(MAP).returnResult().getResponseBody();
        return (List<Map<String, Object>>) page.get("items");
    }

    @Test
    void theSponsorsPageListsItsVideosAndAnybodyReadsOneByItsLink() {
        String sponsor = newSponsor(unique("s-q127c-page"));
        String token = sponsorToken(sponsor);
        String handle = "q127c-" + java.util.UUID.randomUUID().toString().substring(0, 8);
        run(com.jabiz.quizbuks.page.SponsorPageProcesses.SAVE, token, body("handle", handle, "language", "en",
            "headline", "Roastery", "website", "https://example.com"));
        run("APPROVAL_DECIDE", sponsorReviewer(), body("requestId", run(
            com.jabiz.quizbuks.page.SponsorPageProcesses.SUBMIT, token, body()).get("approvalRequestId"),
            "decision", "APPROVE"));
        deliverEvents();
        String live = liveVideo(sponsor);
        String linkOnly = liveVideo(sponsor, VIDEO, Map.of("placement", "LINK_ONLY"));
        String ended = liveVideo(sponsor);
        String viewer = newTakerToken("page");
        assertThat(watch(viewer, ended)).isEqualTo(VideoViewRules.COUNTED);
        run(VideoPublications.END, token, body("publicationId", ended));

        // Anybody's page of the Sponsor: the one in progress, as a video card; nothing only by its link, nothing ended.
        assertThat(anybody("qb.public.sponsor-page-publications", "handle", handle)).singleElement()
            .satisfies(row -> assertThat(row).containsEntry("publicationId", live).containsEntry("kind", "VIDEO")
                .containsEntry("videoDurationSec", 95).containsEntry("name", "How we roast"));
        // A signed-in taker's: those in progress are the home's, of this Sponsor.
        assertThat(feed(viewer, "JP", Map.of("sponsor", handle))).extracting(row -> row.get("publicationId"))
            .containsExactly(live);
        // The past ones: the ended video, saying when this taker watched it; another taker's says nothing.
        Map<String, Object> past = Map.of("handle", handle, "at", clock.instant().toString());
        assertThat(items("qb.app.sponsor-past-publications", viewer, Map.of("params", past, "limit", 50)))
            .singleElement().satisfies(row -> {
                assertThat(row).containsEntry("publicationId", ended).containsEntry("kind", "VIDEO")
                    .containsEntry("videoDurationSec", 95);
                assertThat(row.get("viewedAt")).isNotNull();
                // Ended before its planned end (a year on): listed under the day it was ended, with its player.
                assertThat(java.time.Instant.parse(String.valueOf(row.get("endAt"))))
                    .isBeforeOrEqualTo(clock.instant());
                assertThat(String.valueOf(row.get("video"))).isNotEqualTo("null");
            });
        assertThat(items("qb.app.sponsor-past-publications", newTakerToken("page-other"), Map.of("params", past,
            "limit", 50))).singleElement().satisfies(row -> assertThat(row).containsEntry("viewedAt", null));
        assertThat(items("qb.app.sponsor-past-publications", viewer, Map.of("params", past, "filters", List.of(
            Map.of("field", "kind", "op", "in", "values", List.of("QUIZ", "SURVEY"))), "limit", 50))).isEmpty();

        // The page of who is not signed in (②v): the title, the lead and the player; of a video only by its link too.
        for (String publicationId : List.of(live, linkOnly)) {
            assertThat(anybody("qb.public.publication", "publicationId", publicationId)).singleElement()
                .satisfies(row -> {
                    assertThat(row).containsEntry("kind", "VIDEO").containsEntry("name", "How we roast")
                        .containsEntry("introLead", "Two minutes in the roastery").containsEntry("videoVertical", false)
                        .containsEntry("rewardMethod", "NONE").containsEntry("questionCount", 0);
                    assertThat(String.valueOf(row.get("video"))).contains("BV1GJ411x7h7");
                });
        }
        // Ended, it is nobody's page.
        assertThat(anybody("qb.public.publication", "publicationId", ended)).isEmpty();
    }
}
