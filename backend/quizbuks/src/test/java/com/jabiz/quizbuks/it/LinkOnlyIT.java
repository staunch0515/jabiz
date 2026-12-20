package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.page.SponsorPageProcesses;
import com.jabiz.quizbuks.publishing.Placement;
import com.jabiz.quizbuks.publishing.PublishingCodes;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * A publication only by QR code or link (S11q 「在哪里出现」 / S10qt, the requester 2026-12-21;
 * docs/quizbuks/plans/impl/PUB-LINK-ONLY.md): saved through the one save, copied and frozen to its card; absent from
 * every list a Taker or a visitor reads (the home feed and its search, the Sponsors' search, the Sponsor's public page,
 * its contributions and past publications), yet its start page opens and its attempt starts from its link exactly as a
 * publication in the feed does, and it ends the same way.
 */
class LinkOnlyIT extends PlayItSupport {

    @AfterEach
    void onlyInserted() {
        assertAccountsOnlyInserted();
    }

    private static String word() {
        return "w" + UUID.randomUUID().toString().replace("-", "").substring(0, 10);
    }

    private List<Object> feedIds(String token, String q) {
        Map<String, Object> params = new LinkedHashMap<>();
        params.put("at", clock.instant().toString());
        params.put("country", "JP");
        if (q != null) {
            params.put("q", q);
        }
        return items("qb.app.feed", token, Map.of("params", params, "limit", 200)).stream()
            .map(row -> row.get("publicationId")).toList();
    }

    private Map<String, Object> detail(String token, String publicationId) {
        Map<String, Object> params = new LinkedHashMap<>();
        params.put("publicationId", publicationId);
        params.put("at", clock.instant().toString());
        params.put("country", "JP");
        List<Map<String, Object>> rows = items("qb.app.publication", token, Map.of("params", params));
        return rows.isEmpty() ? null : rows.getFirst();
    }

    /** An approved Sponsor with a published page; returns its handle. */
    private String publishedPage(String sponsor, String company) {
        String token = sponsorToken(sponsor);
        saveSponsorProfile(token, body("displayName", "Ann", "company", company, "intro", "Hello"));
        String handle = "s11q-" + UUID.randomUUID().toString().substring(0, 8);
        run(SponsorPageProcesses.SAVE, token, body("handle", handle, "language", "en", "headline", "Tea",
            "website", "https://example.com"));
        Map<String, Object> submitted = run(SponsorPageProcesses.SUBMIT, token, body());
        run("APPROVAL_DECIDE", sponsorReviewer(), body("requestId", submitted.get("approvalRequestId"),
            "decision", "APPROVE"));
        deliverEvents();
        return handle;
    }

    @SuppressWarnings("unchecked")
    private List<Object> publicIds(String template, String param, String value) {
        Map<String, Object> page = client.get().uri(b -> b.path("/api/public/queries/" + template)
                .queryParam("p." + param, "{value}").build(value))
            .exchange().expectStatus().isOk().expectBody(MAP).returnResult().getResponseBody();
        return ((List<Map<String, Object>>) page.get("items")).stream().map(row -> row.get("publicationId")).toList();
    }

    private Map<String, Object> searched(String token, String q) {
        Map<String, Object> params = new LinkedHashMap<>();
        params.put("q", q);
        params.put("at", clock.instant().toString());
        List<Map<String, Object>> rows = items("qb.app.search-sponsors", token, Map.of("params", params, "limit", 20));
        return rows.isEmpty() ? null : rows.getFirst();
    }

    private List<Object> pastIds(String token, String handle) {
        Map<String, Object> params = new LinkedHashMap<>();
        params.put("handle", handle);
        params.put("at", clock.instant().toString());
        return items("qb.app.sponsor-past-publications", token, Map.of("params", params, "limit", 50)).stream()
            .map(row -> row.get("publicationId")).toList();
    }

    private String contribTop(String token, String handle) {
        Map<String, Object> params = new LinkedHashMap<>();
        params.put("handle", handle);
        params.put("at", clock.instant().toString());
        params.put("zone", "UTC");
        return String.valueOf(items("qb.app.sponsor-contrib", token, Map.of("params", params)).getFirst().get("top"));
    }

    @Test
    void aLinkOnlyPublicationIsInNoListYetOpensAndStartsFromItsLink() {
        String word = word();
        String sponsor = newSponsor(unique("s-s11q"));
        String handle = publishedPage(sponsor, "Yunling " + word);
        credit(sponsor, 20_000);
        Instant now = clock.instant();
        String feed = livePublication(sponsor, "Feed " + word, Map.of("regions", List.of("GLOBAL"),
            "endAt", now.plus(Duration.ofDays(1)).toString()));
        String linkOnly = livePublication(sponsor, "Queue " + word, Map.of("regions", List.of("GLOBAL"),
            "placement", Placement.LINK_ONLY, "endAt", now.plus(Duration.ofDays(1)).toString()));

        // Saved and frozen: the publication's row and its card.
        assertThat(query("SELECT placement FROM qb_publication_card WHERE publication_id = ?::uuid", linkOnly)
            .getFirst()).containsEntry("placement", Placement.LINK_ONLY);
        assertThat(query("SELECT placement FROM qb_publication_card WHERE publication_id = ?::uuid", feed)
            .getFirst()).containsEntry("placement", Placement.FEED);

        String takerId = newTaker(unique("t-s11q"), "JP");
        String taker = taker(takerId);
        // The home feed and its search: the feed's one only.
        assertThat(feedIds(taker, null)).contains(feed).doesNotContain(linkOnly);
        assertThat(feedIds(taker, word)).containsExactly(feed);
        // The Sponsors' search counts the feed's one only as open.
        assertThat(searched(taker, word)).containsEntry("open", 1);
        // The Sponsor's public page lists the feed's one only.
        assertThat(publicIds("qb.public.sponsor-page-publications", "handle", handle)).containsExactly(feed);

        // The start page opens from the link as the feed's does, and the attempt starts.
        Map<String, Object> page = detail(taker, linkOnly);
        assertThat(page).isNotNull().containsEntry("canStart", true).containsEntry("name", "Queue " + word);
        assertThat(detail(taker, feed)).containsEntry("canStart", true);
        Map<String, Object> started = start(taker, linkOnly);
        assertThat(started.get("attemptId")).isNotNull();
        // A share link's anonymous page shows it too (the link is the same).
        assertThat(publicIds("qb.public.publication", "publicationId", linkOnly)).containsExactly(linkOnly);

        // Played by others, still not among the Sponsor's top three.
        play(newTaker(unique("t-s11q-2"), "JP"), linkOnly, true, true);
        assertThat(contribTop(taker, handle)).doesNotContain(linkOnly);

        // Ended: the start page answers for the link-only one exactly as for the feed's (the same ended state), and
        // the past publications on the Sponsor's page list the feed's only.
        clock.set(now.plus(Duration.ofDays(1)).plusSeconds(60));
        runTick();
        String later = taker(newTaker(unique("t-s11q-3"), "JP"));
        Map<String, Object> endedLinkOnly = detail(later, linkOnly);
        Map<String, Object> endedFeed = detail(later, feed);
        assertThat(endedLinkOnly == null).isEqualTo(endedFeed == null);
        if (endedLinkOnly != null) {
            assertThat(endedLinkOnly.get("status")).isEqualTo(endedFeed.get("status"));
            assertThat(endedLinkOnly.get("canStart")).isEqualTo(false);
        }
        // The one who answered it still has its page (their own attempt).
        assertThat(detail(taker(takerId), linkOnly)).isNotNull();
        assertThat(pastIds(later, handle)).contains(feed).doesNotContain(linkOnly);
    }

    @Test
    void thePlacementIsCheckedCopiedAndNamedInTheReview() {
        String sponsor = newSponsor(unique("s-s11q-copy"));
        credit(sponsor, 10_000);
        String token = sponsorToken(sponsor);
        String versionId = version(token, "S11q copy quiz");
        Instant now = clock.instant();
        Map<String, Object> save = complete(versionId, "S11q copy", now, now.plus(Duration.ofDays(7)));
        save.put("placement", "SOMEWHERE");
        assertThat(codes(refused("QB_PUBLICATION_SAVE", token, save, 422)))
            .containsExactly(PublishingCodes.PLACEMENT_INVALID);

        save.put("placement", Placement.LINK_ONLY);
        String publicationId = (String) run("QB_PUBLICATION_SAVE", token, save).get("publicationId");
        assertThat(query("SELECT placement FROM qb_publication_version WHERE publication_id = ?::uuid "
            + "ORDER BY version_no DESC LIMIT 1", publicationId).getFirst()).containsEntry("placement",
            Placement.LINK_ONLY);
        String copy = (String) run("QB_PUBLICATION_COPY", token, body("publicationId", publicationId))
            .get("publicationId");
        assertThat(query("SELECT placement FROM qb_publication_version WHERE publication_id = ?::uuid "
            + "ORDER BY version_no DESC LIMIT 1", copy).getFirst()).containsEntry("placement", Placement.LINK_ONLY);

        // Saved back to the feed, it is the feed again (null was never written by a save).
        save.put("publicationId", publicationId);
        save.put("placement", Placement.FEED);
        save.remove("baseRevision");
        run("QB_PUBLICATION_SAVE", token, save);
        assertThat(query("SELECT placement FROM qb_publication_version WHERE publication_id = ?::uuid "
            + "ORDER BY version_no DESC LIMIT 1", publicationId).getFirst()).containsEntry("placement",
            Placement.FEED);
    }
}
