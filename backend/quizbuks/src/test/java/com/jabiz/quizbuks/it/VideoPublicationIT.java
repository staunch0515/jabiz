package com.jabiz.quizbuks.it;

import com.jabiz.job.JobDefinition;
import com.jabiz.quizbuks.asset.AssetProcesses;
import com.jabiz.quizbuks.block.BlockProcesses;
import com.jabiz.quizbuks.play.PlayCodes;
import com.jabiz.quizbuks.play.VideoViews;
import com.jabiz.quizbuks.publishing.PublicationSharedVideos;
import com.jabiz.quizbuks.publishing.PublishingCodes;
import com.jabiz.quizbuks.publishing.VideoPublications;
import com.jabiz.quizbuks.videoview.VideoViewRules;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.TestPropertySource;

import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Q127 (docs/quizbuks/plans/impl/Q127.md): video publications. One video of the sponsor's library with its title in up
 * to three languages, no questions and no reward; submitted, reviewed, paused and ended as any publication; watched
 * once a taker ({@code QB_VIDEO_VIEW_REPORT}), by the definitions of "who may see it" a start uses, each of them
 * checked here; ended by the sponsor, or by the minute's job once the planned viewers have all watched.
 */
// The addresses are ForeignVideoIT's: Japan, unless a test says where it is.
@TestPropertySource(properties = {"jabiz.geoip.database=src/test/resources/geoip/test-countries.csv",
    "jabiz.security.trusted-proxies=10.0.0.0/8"})
@Import(ForeignVideoIT.Connection.class)
class VideoPublicationIT extends PlayItSupport {

    /** A site mainland China plays (F-S11): the tests' unknown address counts as mainland China. */
    static final String VIDEO = "https://www.bilibili.com/video/BV1GJ411x7h7";
    /** One it does not. */
    static final String FOREIGN = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";

    @Autowired
    @Qualifier("qbVideoEndsJob")
    JobDefinition<VideoPublications.EndInput> endsJob;

    @AfterEach
    void onlyInserted() {
        ForeignVideoIT.address = ForeignVideoIT.JAPAN;
        assertNothingUpdated();
    }

    // ---- the world --------------------------------------------------------------------------------------------------

    String asset(String sponsor, String url, Integer durationSec) {
        return (String) run(AssetProcesses.SAVE, sponsorToken(sponsor), body("kind", "VIDEO_LINK", "name", "Clip",
            "language", "en", "url", url, "durationSec", durationSec)).get("assetId");
    }

    static Map<String, Object> draftOf(String assetId, long viewsPlanned) {
        Map<String, Object> input = new LinkedHashMap<>();
        input.put("assetId", assetId);
        input.put("titles", texts("en", "How we roast", "zh", "我们怎样烘焙"));
        input.put("leads", Map.of("en", "Two minutes in the roastery"));
        input.put("viewsPlanned", viewsPlanned);
        return input;
    }

    /** A video publication of the sponsor's, live; {@code more} over the draft's values. */
    String liveVideo(String sponsor, String url, long viewsPlanned, Map<String, Object> more) {
        Map<String, Object> input = draftOf(asset(sponsor, url, 95), viewsPlanned);
        input.putAll(more);
        Map<String, Object> saved = run(VideoPublications.SAVE, sponsorToken(sponsor), input);
        assertThat((List<?>) saved.get("problems")).isEmpty();
        String publicationId = (String) saved.get("publicationId");
        assertThat(submit(sponsorToken(sponsor), publicationId).get("status")).isEqualTo("LIVE");
        return publicationId;
    }

    String liveVideo(String sponsor, long viewsPlanned) {
        return liveVideo(sponsor, VIDEO, viewsPlanned, Map.of());
    }

    Map<String, Object> report(String token, String publicationId, String surface, int seconds) {
        return run(VideoViews.REPORT, token, body("publicationId", publicationId, "surface", surface, "seconds",
            seconds, "timer", VideoViewRules.PLAYER));
    }

    Object watch(String token, String publicationId) {
        return report(token, publicationId, VideoViewRules.MODE, 30).get("outcome");
    }

    static List<Map<String, Object>> views(String publicationId) {
        return query("SELECT * FROM qb_video_view WHERE publication_id = ? ORDER BY viewed_at", publicationId);
    }

    void runEnds() {
        execute("UPDATE jabiz_shedlock SET lock_until = locked_at");
        jobRunner.run(endsJob, clock.instant());
    }

    String newTakerToken(String name) {
        return taker(newTaker(unique("t-q127-" + name), "JP"));
    }

    @SuppressWarnings("unchecked")
    static List<Object> problemCodes(Map<String, Object> output) {
        return ((List<Map<String, Object>>) output.get("problems")).stream().map(p -> p.get("code")).toList();
    }

    // ---- the draft, the submission, the card ------------------------------------------------------------------------

    @Test
    void aDraftSaysItsProblemsAndGoesOnAsAVideoCard() {
        String sponsor = newSponsor(unique("s-q127-draft"));
        String token = sponsorToken(sponsor);

        // A title alone: the video and the planned viewers are missing.
        Map<String, Object> first = run(VideoPublications.SAVE, token, body("titles", Map.of("zh", "我们怎样烘焙")));
        String publicationId = (String) first.get("publicationId");
        assertThat(problemCodes(first)).containsExactlyInAnyOrder(PublishingCodes.VIDEO_REQUIRED,
            PublishingCodes.VIEWS_REQUIRED);
        assertThat(first).containsEntry("status", "DRAFT").containsEntry("revision", 1);
        assertThat(first.get("languages")).isEqualTo(List.of("zh"));
        assertThat(codes(refused("QB_PUBLICATION_SUBMIT", token, body("publicationId", publicationId), 422)))
            .contains(PublishingCodes.VIDEO_REQUIRED, PublishingCodes.VIEWS_REQUIRED);

        // No title at all, a lead without its title, another's revision: refused.
        assertThat(codes(refused(VideoPublications.SAVE, token, body("publicationId", publicationId,
            "titles", Map.of()), 422))).containsExactly(PublishingCodes.TITLE_REQUIRED);
        assertThat(codes(refused(VideoPublications.SAVE, token, body("publicationId", publicationId,
            "titles", Map.of("zh", "标题"), "leads", Map.of("ja", "説明")), 422)))
            .containsExactly(PublishingCodes.LEAD_WITHOUT_TITLE);
        refused(VideoPublications.SAVE, token, body("publicationId", publicationId, "baseRevision", 7,
            "titles", Map.of("zh", "标题")), 422);
        // Another sponsor's draft, or another's asset: as good as none.
        refused(VideoPublications.SAVE, sponsorToken(sponsorB()), body("publicationId", publicationId,
            "titles", Map.of("zh", "标题")), 404);
        refused(VideoPublications.SAVE, token, body("publicationId", publicationId, "titles", Map.of("zh", "标题"),
            "assetId", asset(sponsorB(), VIDEO, 60)), 404);

        // The whole draft: the base language stays the first one written.
        Map<String, Object> input = draftOf(asset(sponsor, VIDEO, 95), 500);
        input.put("publicationId", publicationId);
        input.put("baseRevision", 1);
        Map<String, Object> saved = run(VideoPublications.SAVE, token, input);
        assertThat(problemCodes(saved)).isEmpty();
        assertThat(saved.get("languages")).isEqualTo(List.of("zh", "en"));
        assertThat(saved).containsEntry("revision", 2);
        assertThat(row(publicationId)).containsEntry("form", "VIDEO").containsEntry("name", "我们怎样烘焙")
            .containsEntry("video", VIDEO).containsEntry("reward_method", "NONE")
            .containsEntry("languages", "zh,en");
        assertThat(query("SELECT 1 FROM qb_asset_use WHERE target_kind = 'PUBLICATION_VIDEO' AND target_id = ?",
            publicationId)).hasSize(1);
        // The same again changes nothing.
        input.put("baseRevision", 2);
        input.remove("assetId");
        assertThat(run(VideoPublications.SAVE, token, input)).containsEntry("revision", 2);
        // The page opens a draft from the check: the save's shape, with the seconds a Taker watches for it to count.
        Map<String, Object> checked = run("QB_PUBLICATION_CHECK", token, body("publicationId", publicationId));
        assertThat(problemCodes(checked)).isEmpty();
        assertThat(checked).containsEntry("languages", List.of("zh", "en")).containsEntry("exposureSeconds", 10);
        assertThat((Map<String, Object>) checked.get("video")).containsEntry("url", VIDEO)
            .containsEntry("durationSec", 95).containsEntry("vertical", false);
        assertThat(saved).containsEntry("exposureSeconds", 10);

        // What is a quiz's is refused on it.
        assertThat(codes(refused("QB_PUBLICATION_SAVE", token, body("publicationId", publicationId, "name", "x"),
            422))).containsExactly(PublishingCodes.IS_VIDEO);
        assertThat(codes(refused(PublicationSharedVideos.SET, token, body("publicationId", publicationId,
            "sharedVideoId", null), 422))).containsExactly(PublishingCodes.IS_VIDEO);

        Instant now = clock.instant();
        assertThat(submit(token, publicationId)).containsEntry("status", "LIVE");
        Map<String, Object> card = card(publicationId);
        assertThat(card).containsEntry("kind", "VIDEO").containsEntry("status", "LIVE")
            .containsEntry("name", "我们怎样烘焙").containsEntry("quiz_title", "我们怎样烘焙")
            .containsEntry("reward_method", "NONE").containsEntry("language", "zh")
            .containsEntry("audience", "PUBLIC").containsEntry("regions", "GLOBAL")
            .containsEntry("foreign_video", false);
        assertThat(card.get("version_id")).isNull();
        assertThat(((Number) card.get("views_planned")).longValue()).isEqualTo(500);
        assertThat(String.valueOf(card.get("translations"))).contains("How we roast", "Two minutes in the roastery");
        // It starts as it goes on, and without an end of its own runs the longest.
        Map<String, Object> stored = row(publicationId);
        assertThat(instant(stored.get("start_at"))).isEqualTo(now);
        assertThat(instant(stored.get("end_at"))).isEqualTo(now.plus(Duration.ofDays(366)));
        assertThat(query("SELECT next_due_at FROM qb_publication_schedule WHERE publication_id = ?::uuid",
            publicationId)).singleElement().satisfies(r -> assertThat(instant(r.get("next_due_at")))
                .isEqualTo(now.plus(Duration.ofDays(366))));

        // Frozen as any publication; nothing to answer.
        assertThat(codes(refused(VideoPublications.SAVE, token, body("publicationId", publicationId,
            "titles", Map.of("zh", "新标题")), 422))).containsExactly(PublishingCodes.NOT_DRAFT);
        assertThat(codes(refused("QB_ATTEMPT_START", newTakerToken("start"), body("publicationId", publicationId),
            422))).containsExactly(PlayCodes.VIDEO_ONLY);
        // The App's home lists it as a video card (package C; who sees it where: VideoAudienceIT).
        Map<String, Object> feed = new LinkedHashMap<>();
        feed.put("at", clock.instant().toString());
        feed.put("country", "JP");
        assertThat(items("qb.app.feed", newTakerToken("feed"), Map.of("params", feed, "limit", 200)))
            .filteredOn(row -> publicationId.equals(row.get("publicationId"))).singleElement()
            .satisfies(row -> assertThat(row).containsEntry("kind", "VIDEO").containsEntry("questionCount", 0));
    }

    /**
     * The walk of 2026-12-28 (6): a portrait file stored by pasting its link was registered as landscape (only a
     * Shorts address counted as upright). The page reads the file's shape when the link is saved; the draft copies it.
     */
    @Test
    @SuppressWarnings("unchecked")
    void aVideoFilesShapeIsKeptWithItsLinkAndCopiedToTheDraft() {
        String sponsor = newSponsor(unique("s-q127-shape"));
        String token = sponsorToken(sponsor);
        String file = "https://cdn.example.com/q127/" + unique("portrait") + ".mp4";
        Map<String, Object> made = run(AssetProcesses.SAVE, token, body("kind", "VIDEO_LINK", "name", "Portrait clip",
            "language", "en", "url", file, "durationSec", 48, "vertical", true));
        String assetId = (String) made.get("assetId");
        assertThat(query("SELECT vertical FROM qb_asset WHERE asset_id = ?", assetId).getFirst())
            .containsEntry("vertical", true);
        Map<String, Object> saved = run(VideoPublications.SAVE, token, draftOf(assetId, 50));
        Map<String, Object> checked = run("QB_PUBLICATION_CHECK", token,
            body("publicationId", saved.get("publicationId")));
        assertThat((Map<String, Object>) checked.get("video")).containsEntry("url", file)
            .containsEntry("vertical", true);

        // Saved again without the shape (its name changed): the link is the same, so is the shape.
        Map<String, Object> renamed = run(AssetProcesses.SAVE, token, body("assetId", assetId, "kind", "VIDEO_LINK",
            "name", "Portrait clip, renamed", "language", "en", "url", file, "durationSec", 48, "baseRevision", 1));
        assertThat(query("SELECT vertical FROM qb_asset WHERE asset_id = ?", assetId).getFirst())
            .containsEntry("vertical", true);
        // Another link without a shape: none is known of it. A landscape file says so.
        String other = "https://cdn.example.com/q127/" + unique("other") + ".mp4";
        run(AssetProcesses.SAVE, token, body("assetId", assetId, "kind", "VIDEO_LINK", "name", "Another clip",
            "language", "en", "url", other, "durationSec", 48, "baseRevision", renamed.get("revision")));
        assertThat(query("SELECT vertical FROM qb_asset WHERE asset_id = ?", assetId).getFirst())
            .containsEntry("vertical", null);
        String wide = (String) run(AssetProcesses.SAVE, token, body("kind", "VIDEO_LINK", "name", "Wide clip",
            "language", "en", "url", "https://cdn.example.com/q127/" + unique("wide") + ".mp4", "durationSec", 48,
            "vertical", false)).get("assetId");
        Map<String, Object> wideDraft = run(VideoPublications.SAVE, token, draftOf(wide, 50));
        assertThat((Map<String, Object>) run("QB_PUBLICATION_CHECK", token,
            body("publicationId", wideDraft.get("publicationId"))).get("video")).containsEntry("vertical", false);
        // No shape of anything but a video link.
        String link = (String) run(AssetProcesses.SAVE, token, body("kind", "LINK", "name", "Shop", "language", "en",
            "url", "https://shop.example/q127", "vertical", true)).get("assetId");
        assertThat(query("SELECT vertical FROM qb_asset WHERE asset_id = ?", link).getFirst())
            .containsEntry("vertical", null);
    }

    @Test
    void aCopyKeepsTheVideoAndADraftIsDeletedWithItsUse() {
        String sponsor = newSponsor(unique("s-q127-copy"));
        String token = sponsorToken(sponsor);
        String source = liveVideo(sponsor, 300);

        Map<String, Object> copy = run("QB_PUBLICATION_COPY", token, body("publicationId", source));
        String copyId = (String) copy.get("publicationId");
        assertThat(problemCodes(copy)).isEmpty();
        Map<String, Object> stored = row(copyId);
        assertThat(stored).containsEntry("form", "VIDEO").containsEntry("video", VIDEO)
            .containsEntry("status", "DRAFT").containsEntry("reward_method", "NONE");
        // Its start is written when it goes on; the longest run was no end of the source's own.
        assertThat(stored.get("start_at")).isNull();
        assertThat(stored.get("end_at")).isNull();
        assertThat(((Number) stored.get("views_planned")).longValue()).isEqualTo(300);

        run("QB_PUBLICATION_DELETE", token, body("publicationId", copyId));
        assertThat(row(copyId)).containsEntry("is_deleted", true);
        assertThat(query("SELECT 1 FROM qb_asset_use WHERE target_kind = 'PUBLICATION_VIDEO' AND target_id = ?",
            copyId)).isEmpty();
    }

    @Test
    void aReviewedVideoGoesOnWhenApprovedAndBackToItsDraftWhenRejected() {
        String sponsor = newSponsor(unique("s-q127-review"));
        String token = sponsorToken(sponsor);
        autoApprove(false);
        try {
            Map<String, Object> saved = run(VideoPublications.SAVE, token, draftOf(asset(sponsor, VIDEO, 95), 20));
            String approved = (String) saved.get("publicationId");
            Map<String, Object> submitted = submit(token, approved);
            assertThat(submitted).containsEntry("status", "PENDING_REVIEW");
            // In review it is not on: nothing is watched, and its page has no card yet.
            refused(VideoViews.REPORT, newTakerToken("early"), body("publicationId", approved, "surface", "MODE",
                "seconds", 30), 404);
            clock.advance(Duration.ofHours(3));
            Instant approvedAt = clock.instant();
            decide((String) submitted.get("approvalRequestId"), "APPROVE", null);
            Map<String, Object> stored = row(approved);
            // It starts when it goes on, not when it was submitted.
            assertThat(stored).containsEntry("status", "LIVE");
            assertThat(instant(stored.get("start_at"))).isEqualTo(approvedAt);
            assertThat(instant(stored.get("end_at"))).isEqualTo(approvedAt.plus(Duration.ofDays(366)));
            assertThat(card(approved)).containsEntry("kind", "VIDEO").containsEntry("status", "LIVE");

            // The clock moved past the first token's life.
            token = sponsorToken(sponsor);
            String rejected = (String) run(VideoPublications.SAVE, token,
                draftOf(asset(sponsor, VIDEO, 95), 20)).get("publicationId");
            decide((String) submit(token, rejected).get("approvalRequestId"), "REJECT", "Not this one");
            assertThat(row(rejected)).containsEntry("status", "DRAFT").containsEntry("reject_reason", "Not this one");
            // A draft again: changed and submitted anew.
            Map<String, Object> again = draftOf(null, 30);
            again.put("publicationId", rejected);
            assertThat(problemCodes(run(VideoPublications.SAVE, token, again))).isEmpty();
        } finally {
            autoApprove(true);
        }
    }

    // ---- watched ----------------------------------------------------------------------------------------------------

    @Test
    void watchingCountsOnceATakerAndNeverThePublisher() {
        String sponsor = newSponsor(unique("s-q127-watch"));
        String publicationId = liveVideo(sponsor, 100);
        String takerId = newTaker(unique("t-q127-watch"), "JP");
        String token = taker(takerId);

        // The home page's preview is no place that counts; too short is not watched.
        assertThat(report(token, publicationId, "HOME", 30).get("outcome")).isEqualTo(VideoViewRules.WRONG_SURFACE);
        assertThat(report(token, publicationId, VideoViewRules.MODE, 3).get("outcome"))
            .isEqualTo(VideoViewRules.TOO_SHORT);
        assertThat(views(publicationId)).isEmpty();

        Map<String, Object> counted = report(token, publicationId, VideoViewRules.PAGE, 12);
        assertThat(counted).containsEntry("outcome", VideoViewRules.COUNTED);
        assertThat(counted.get("viewedAt")).isNotNull();
        assertThat(views(publicationId)).singleElement().satisfies(view -> assertThat(view)
            .containsEntry("user_id", takerId).containsEntry("publisher_id", sponsor)
            .containsEntry("surface", "PAGE").containsEntry("timer", "PLAYER"));
        // Again: the same moment, no second row.
        Map<String, Object> again = report(token, publicationId, VideoViewRules.MODE, 60);
        assertThat(again).containsEntry("outcome", VideoViewRules.ALREADY)
            .containsEntry("viewedAt", counted.get("viewedAt"));
        assertThat(views(publicationId)).hasSize(1);

        // The publisher's own watching never counts; a quiz is no video; none is 404.
        assertThat(watch(taker(sponsor), publicationId)).isEqualTo(VideoViewRules.EXCLUDED);
        String quiz = livePublication(sponsorA(), unique("Q127 quiz"));
        assertThat(watch(token, quiz)).isEqualTo(VideoViewRules.NOT_VIDEO);
        refused(VideoViews.REPORT, token, body("publicationId", java.util.UUID.randomUUID().toString(), "surface",
            "MODE", "seconds", 30), 404);
        assertThat(views(publicationId)).hasSize(1);
    }

    @Test
    void whoMaySeeItIsDecidedAsAStartDecidesIt() {
        String sponsor = newSponsor(unique("s-q127-who"));
        String jp = newTakerToken("jp");

        // Regions: aimed at the US only, a taker in Japan is not among them.
        String usOnly = liveVideo(sponsor, VIDEO, 100, Map.of("regions", List.of("US")));
        assertThat(watch(jp, usOnly)).isEqualTo(VideoViewRules.NOT_VISIBLE);
        assertThat(watch(taker(newTaker(unique("t-q127-us"), "US")), usOnly)).isEqualTo(VideoViewRules.COUNTED);

        // A foreign video from mainland China (the tests' unknown address): kept out.
        String foreign = liveVideo(sponsor, FOREIGN, 100, Map.of());
        assertThat(card(foreign)).containsEntry("foreign_video", true);
        ForeignVideoIT.address = ForeignVideoIT.UNKNOWN;
        assertThat(watch(jp, foreign)).isEqualTo(VideoViewRules.NOT_VISIBLE);
        ForeignVideoIT.address = ForeignVideoIT.JAPAN;

        // Blocked by the taker: not counted until unblocked.
        String blocked = liveVideo(sponsor, 100);
        Map<String, Object> block = run(BlockProcesses.ADD, jp, body("publicationId", blocked, "kind",
            "PUBLICATION"));
        assertThat(watch(jp, blocked)).isEqualTo(VideoViewRules.NOT_VISIBLE);
        run(BlockProcesses.REMOVE, jp, body("blockId", block.get("blockId")));
        assertThat(watch(jp, blocked)).isEqualTo(VideoViewRules.COUNTED);

        // Only by a link: watched from the link, it counts as any.
        String linkOnly = liveVideo(sponsor, VIDEO, 100, Map.of("placement", "LINK_ONLY"));
        assertThat(card(linkOnly)).containsEntry("placement", "LINK_ONLY");
        assertThat(watch(jp, linkOnly)).isEqualTo(VideoViewRules.COUNTED);

        // Paused: not on; resumed: counts.
        String paused = liveVideo(sponsor, 100);
        run("QB_PUBLICATION_PAUSE", sponsorToken(sponsor), body("publicationId", paused));
        assertThat(watch(jp, paused)).isEqualTo(VideoViewRules.NOT_LIVE);
        run("QB_PUBLICATION_RESUME", sponsorToken(sponsor), body("publicationId", paused));
        assertThat(watch(jp, paused)).isEqualTo(VideoViewRules.COUNTED);
    }

    @Test
    void conditionsKeepOutTheTakersWhoDoNotMeetThem() {
        String sponsor = newSponsor(unique("s-q127-cond"));
        String token = sponsorToken(sponsor);
        Map<String, Object> saved = run(VideoPublications.SAVE, token, draftOf(asset(sponsor, VIDEO, 95), 100));
        String publicationId = (String) saved.get("publicationId");
        Map<String, Object> condition = new HashMap<>();
        condition.put("key", "gender");
        condition.put("options", List.of("FEMALE"));
        condition.put("min", null);
        condition.put("max", null);
        run("QB_PUBLICATION_AUDIENCE_SAVE", token, body("publicationId", publicationId, "criteria",
            List.of(condition)));
        assertThat(submit(token, publicationId)).containsEntry("status", "LIVE");

        String meets = newTakerToken("female");
        Map<String, Object> answer = new HashMap<>();
        answer.put("key", "gender");
        answer.put("options", List.of("FEMALE"));
        answer.put("number", null);
        run("QB_PROFILE_ATTRIBUTES_SAVE", meets, body("profileAnswers", List.of(answer)));
        assertThat(watch(newTakerToken("unanswered"), publicationId)).isEqualTo(VideoViewRules.NOT_VISIBLE);
        assertThat(watch(meets, publicationId)).isEqualTo(VideoViewRules.COUNTED);
    }

    @Test
    void anInvitedVideoCountsItsInviteesOnlyAndMarksTheInvitation() {
        String sponsor = newSponsor(unique("s-q127-inv"));
        String token = sponsorToken(sponsor);
        String inviteeName = unique("t-q127-invitee");
        // The invitee's address is verified (an account merely carrying the address is not the invitee).
        String inviteeId = verifiedUser(inviteeName);
        profile(inviteeId, "JP");
        String invitee = taker(inviteeId);
        Map<String, Object> input = draftOf(asset(sponsor, VIDEO, 95), 10);
        input.put("audience", "INVITED");
        String publicationId = (String) run(VideoPublications.SAVE, token, input).get("publicationId");
        run("QB_INVITATION_ADD", token, body("publicationId", publicationId, "emails",
            List.of(inviteeName.toLowerCase() + "@example.com")));
        assertThat(submit(token, publicationId)).containsEntry("status", "LIVE");

        assertThat(watch(newTakerToken("stranger"), publicationId)).isEqualTo(VideoViewRules.NOT_VISIBLE);
        assertThat(watch(invitee, publicationId)).isEqualTo(VideoViewRules.COUNTED);
        assertThat(query("SELECT status FROM qb_invitation WHERE publication_id = ?::uuid", publicationId))
            .singleElement().satisfies(row -> assertThat(row).containsEntry("status", "VIEWED"));
    }

    // ---- the ends ---------------------------------------------------------------------------------------------------

    @Test
    void itEndsWhenThePlannedViewersHaveAllWatched() {
        String sponsor = newSponsor(unique("s-q127-full"));
        String publicationId = liveVideo(sponsor, 2);
        assertThat(watch(newTakerToken("one"), publicationId)).isEqualTo(VideoViewRules.COUNTED);
        runEnds();
        assertThat(status(publicationId)).isEqualTo("LIVE");

        assertThat(watch(newTakerToken("two"), publicationId)).isEqualTo(VideoViewRules.COUNTED);
        // Before the minute's job ends it, one more is recorded (and not charged: package B).
        assertThat(watch(newTakerToken("three"), publicationId)).isEqualTo(VideoViewRules.COUNTED);
        runEnds();
        assertThat(row(publicationId)).containsEntry("status", "ENDED").containsEntry("end_reason", "VIEWS");
        assertThat(card(publicationId)).containsEntry("status", "ENDED");
        assertThat(watch(newTakerToken("late"), publicationId)).isEqualTo(VideoViewRules.NOT_LIVE);
        assertThat(views(publicationId)).hasSize(3);
        // Again: nothing more to end.
        runEnds();
        assertThat(row(publicationId)).containsEntry("end_reason", "VIEWS");
    }

    @Test
    void theSponsorEndsTheirOwnVideoAndNoQuiz() {
        String sponsor = newSponsor(unique("s-q127-end"));
        String token = sponsorToken(sponsor);
        String publicationId = liveVideo(sponsor, 50);

        refused(VideoPublications.END, sponsorToken(sponsorB()), body("publicationId", publicationId), 404);
        run("QB_PUBLICATION_PAUSE", token, body("publicationId", publicationId));
        assertThat(run(VideoPublications.END, token, body("publicationId", publicationId)))
            .containsEntry("status", "ENDED");
        assertThat(row(publicationId)).containsEntry("end_reason", "PUBLISHER");
        assertThat(codes(refused(VideoPublications.END, token, body("publicationId", publicationId), 422)))
            .containsExactly(PublishingCodes.NOT_RUNNING);

        String quiz = livePublication(sponsor, unique("Q127 own quiz"));
        assertThat(codes(refused(VideoPublications.END, token, body("publicationId", quiz), 422)))
            .containsExactly(PublishingCodes.NOT_VIDEO);
        assertThat(status(quiz)).isEqualTo("LIVE");
    }

    static Instant instant(Object value) {
        return value instanceof Instant i ? i : value instanceof java.time.OffsetDateTime o ? o.toInstant()
            : value instanceof java.sql.Timestamp t ? t.toInstant() : Instant.parse(String.valueOf(value));
    }
}
