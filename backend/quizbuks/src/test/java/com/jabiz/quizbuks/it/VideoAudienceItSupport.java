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
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;

import static org.assertj.core.api.Assertions.assertThat;

/** What the tests of "who may see a video publication" share (Q127 package C, {@link VideoAudienceIT}). */
abstract class VideoAudienceItSupport extends TreeItSupport {

    /** A site mainland China plays (F-S11): the tests' unknown address counts as mainland China. */
    static final String VIDEO = "https://www.bilibili.com/video/BV1GJ411x7h7";
    /** One it does not. */
    static final String FOREIGN = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";

    static final Map<String, Object> FREE = Map.of("tiers", List.of(body("fromScore", 0, "toScore", 5,
        "reward", 0)));


    // ---- the world --------------------------------------------------------------------------------------------------

    String asset(String sponsor, String url) {
        return (String) run(AssetProcesses.SAVE, sponsorToken(sponsor), body("kind", "VIDEO_LINK", "name", "Clip",
            "language", "en", "url", url, "durationSec", 95)).get("assetId");
    }

    Map<String, Object> draftOf(String sponsor, String url) {
        Map<String, Object> input = new LinkedHashMap<>();
        input.put("assetId", asset(sponsor, url));
        input.put("titles", Map.of("en", "How we roast", "zh", "我们怎样烘焙", "ja", "焙煎のしかた"));
        input.put("leads", Map.of("en", "Two minutes in the roastery", "zh", "烘焙间里的两分钟"));
        input.put("viewsPlanned", 100L);
        return input;
    }

    /** A video publication of the sponsor's, live; {@code more} over the draft's values. */
    String liveVideo(String sponsor, String url, Map<String, Object> more) {
        Map<String, Object> input = draftOf(sponsor, url);
        input.putAll(more);
        Map<String, Object> saved = run(VideoPublications.SAVE, sponsorToken(sponsor), input);
        assertThat((List<?>) saved.get("problems")).isEmpty();
        String publicationId = (String) saved.get("publicationId");
        assertThat(submit(sponsorToken(sponsor), publicationId).get("status")).isEqualTo("LIVE");
        return publicationId;
    }

    String liveVideo(String sponsor) {
        return liveVideo(sponsor, VIDEO, Map.of());
    }

    /** A live video publication for whoever meets the conditions. */
    @SafeVarargs
    final String liveVideoFor(String sponsor, Map<String, Object>... criteria) {
        String token = sponsorToken(sponsor);
        String publicationId = (String) run(VideoPublications.SAVE, token, draftOf(sponsor, VIDEO))
            .get("publicationId");
        run("QB_PUBLICATION_AUDIENCE_SAVE", token, body("publicationId", publicationId, "criteria",
            new ArrayList<>(List.of(criteria))));
        assertThat(submit(token, publicationId)).containsEntry("status", "LIVE");
        return publicationId;
    }

    Object watch(String token, String publicationId) {
        return run(VideoViews.REPORT, token, body("publicationId", publicationId, "surface", VideoViewRules.MODE,
            "seconds", 30, "timer", VideoViewRules.PLAYER)).get("outcome");
    }

    List<String> listed(String token, String country, Map<String, Object> more, String language) {
        return feedIn(token, country, more, language).stream().map(row -> String.valueOf(row.get("publicationId")))
            .toList();
    }

    /** The publication's page for the taker: its row, or null when the template gives none. */
    Map<String, Object> page(String token, String country, String publicationId, Map<String, Object> more) {
        Map<String, Object> params = new LinkedHashMap<>();
        params.put("publicationId", publicationId);
        params.put("at", clock.instant().toString());
        params.put("country", country);
        params.putAll(more);
        List<Map<String, Object>> rows = items("qb.app.publication", token, Map.of("params", params));
        assertThat(rows).hasSizeLessThanOrEqualTo(1);
        return rows.isEmpty() ? null : rows.getFirst();
    }

    /**
     * The three assertions of a case, the report last (a counted one takes the publication off the home).
     *
     * @param canView what the page says; null: the page gives no row
     */
    void sees(String as, String token, String country, String publicationId, Map<String, Object> more,
        boolean onTheHome, Boolean canView, String outcome) {
        assertThat(listed(token, country, more, null).contains(publicationId)).as(as + ": on the home")
            .isEqualTo(onTheHome);
        Map<String, Object> page = page(token, country, publicationId, more);
        if (canView == null) {
            assertThat(page).as(as + ": the page").isNull();
        } else {
            assertThat(page).as(as + ": the page").isNotNull().containsEntry("kind", "VIDEO")
                .containsEntry("canView", canView).containsEntry("canStart", false);
        }
        assertThat(watch(token, publicationId)).as(as + ": the report").isEqualTo(outcome);
    }

    void sees(String as, String token, String publicationId, boolean onTheHome, Boolean canView, String outcome) {
        sees(as, token, "JP", publicationId, Map.of(), onTheHome, canView, outcome);
    }

    /** Whoever meets the conditions sees, opens and is counted; whoever does not sees it nowhere and is not. */
    void matchedOnly(String as, String publicationId, String meets, String misses) {
        // The page shows a public publication to whoever has its link, saying it is not for them (matched false).
        assertThat(page(misses, "JP", publicationId, Map.of())).as(as).containsEntry("matched", false);
        sees(as + ", not met", misses, publicationId, false, false, VideoViewRules.NOT_VISIBLE);
        sees(as + ", met", meets, publicationId, true, true, VideoViewRules.COUNTED);
    }

    String newTakerToken(String name) {
        return taker(newTaker(unique("t-q127c-" + name), "JP"));
    }

    /** A taker whose address is verified (awards and tiers go to verified accounts). */
    String verifiedTaker(String name) {
        String userId = newTaker(unique("t-q127c-" + name), "JP");
        List<String> columns = query("SELECT column_name FROM information_schema.columns WHERE table_schema = "
            + "current_schema() AND table_name = 'sec_user_version' AND column_name NOT IN ('row_id', 'version_no', "
            + "'verified_email') ORDER BY ordinal_position").stream().map(row -> (String) row.get("column_name"))
            .toList();
        String list = String.join(", ", columns);
        execute("INSERT INTO sec_user_version (" + list + ", version_no, verified_email) SELECT " + list
            + ", version_no + 1, email FROM sec_user_version WHERE user_id = ?::uuid ORDER BY version_no DESC LIMIT 1",
            userId);
        return userId;
    }

    void locale(String userId, String locale) {
        client.post().uri("/api/auth/account/locale").contentType(MediaType.APPLICATION_JSON)
            .header(HttpHeaders.AUTHORIZATION, taker(userId)).bodyValue(Map.of("locale", locale)).exchange()
            .expectStatus().is2xxSuccessful();
    }

    String achievement(String token, String name) {
        Map<String, Object> input = new LinkedHashMap<>();
        input.put("name", Map.of("en", name));
        return (String) run(AchievementProcesses.SAVE, token, input).get("achievementId");
    }

    Map<String, Object> graph(String token, String name, String kind, List<Map<String, Object>> nodes) {
        Map<String, Object> tree = run(TreeProcesses.CREATE, token, body("ownerKind", "SPONSOR", "name", name(name)));
        Map<String, Object> input = new LinkedHashMap<>();
        input.put("treeId", tree.get("treeId"));
        input.put("baseRevision", tree.get("revision"));
        input.put("name", name(name));
        if (kind != null) {
            input.put("kind", kind);
        }
        input.put("nodes", nodes);
        Map<String, Object> saved = run(TreeProcesses.SAVE, token, input);
        assertThat((List<?>) saved.get("problems")).isEmpty();
        decide(platformOperatorMember(), submit(token, saved).get("approvalRequestId"), "APPROVE", null);
        return saved;
    }

    @SuppressWarnings("unchecked")
    static Map<String, String> nodeIds(Map<String, Object> saved) {
        return (Map<String, String>) saved.get("nodeIds");
    }

    static Map<String, Object> answer(String key, List<String> options, Integer number) {
        Map<String, Object> answer = new HashMap<>();
        answer.put("key", key);
        answer.put("options", options);
        answer.put("number", number);
        return answer;
    }

    static Map<String, Object> condition(String key, List<String> options, Integer min, Integer max) {
        Map<String, Object> condition = new HashMap<>();
        condition.put("key", key);
        condition.put("options", options);
        condition.put("min", min);
        condition.put("max", max);
        return condition;
    }
}
