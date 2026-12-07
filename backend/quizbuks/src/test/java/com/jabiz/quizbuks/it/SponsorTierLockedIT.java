package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.page.SponsorPageProcesses;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * T4b (board ㉑d 体系): {@code qb.app.sponsor-tier-locked} tells a 学者 below a level how many quizzes that level
 * opens (bound to a node that wants it lit before answering) and their highest reward, and nothing else of them.
 */
class SponsorTierLockedIT extends TreeItSupport {

    private String publishedPage(String sponsor) {
        String token = sponsorToken(sponsor);
        saveSponsorProfile(token, body("displayName", "Ann", "company", "Tea House", "intro", "Hello"));
        String handle = "t4l-" + UUID.randomUUID().toString().substring(0, 8);
        run(SponsorPageProcesses.SAVE, token, body("handle", handle, "language", "en", "headline", "Leaves",
            "website", "https://example.com"));
        Map<String, Object> submitted = run(SponsorPageProcesses.SUBMIT, token, body());
        run("APPROVAL_DECIDE", sponsorReviewer(), body("requestId", submitted.get("approvalRequestId"),
            "decision", "APPROVE"));
        deliverEvents();
        return handle;
    }

    private List<Map<String, Object>> locked(String token, String handle, String treeId) {
        return items("qb.app.sponsor-tier-locked", token, Map.of("params", Map.of("handle", handle, "treeId", treeId,
            "at", clock.instant().toString(), "country", "JP"), "limit", 100));
    }

    private static Map<String, Object> tiers(long reward) {
        return Map.of("tiers", List.of(body("fromScore", 0, "toScore", 5, "reward", reward)));
    }

    @Test
    void aLevelNotReachedSaysOnlyHowManyAndTheHighestReward() {
        String sponsor = newSponsor(unique("s-t4l"));
        credit(sponsor, 50_000);
        String handle = publishedPage(sponsor);
        Map3 map = map(sponsor);
        String low = unique("T4L low");
        String high = unique("T4L high");
        String lowId = liveBound(sponsor, low, map.treeId(), map.advanced(), tiers(300));
        String highId = liveBound(sponsor, high, map.treeId(), map.advanced(), tiers(800));
        String taker = newTaker(unique("t-t4l"), "JP");

        // Advanced wants basics lit before answering, and the 学者 has not lit it: its two quizzes are hidden ...
        List<Map<String, Object>> feed = items("qb.app.feed", taker(taker), Map.of("params", Map.of(
            "at", clock.instant().toString(), "country", "JP", "tree", map.treeId()), "limit", 100));
        assertThat(feed).extracting(row -> row.get("publicationId")).doesNotContain(lowId, highId);

        // ... and basics' line has their number and the highest reward, nothing of them else.
        List<Map<String, Object>> rows = locked(taker(taker), handle, map.treeId());
        assertThat(rows).singleElement().satisfies(row -> {
            assertThat(row).containsOnlyKeys("nodeId", "going", "topReward");
            assertThat(row).containsEntry("nodeId", map.basics());
            assertThat(((Number) row.get("going")).longValue()).isEqualTo(2);
            assertThat(((Number) row.get("topReward")).longValue()).isEqualTo(800);
        });
        String all = String.valueOf(rows);
        assertThat(all).doesNotContain(lowId, highId, low, high);

        // Another Sponsor's handle, or an unknown one: nothing.
        assertThat(locked(taker(taker), "t4l-nobody", map.treeId())).isEmpty();
    }
}
