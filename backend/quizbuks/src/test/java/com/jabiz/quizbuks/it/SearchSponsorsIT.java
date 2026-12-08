package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.block.BlockProcesses;
import com.jabiz.quizbuks.page.SponsorPageProcesses;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The search's tab "Sponsors" (Q122a, board ⑫; docs/quizbuks/plans/impl/Q122a.md §3.1): {@code qb.app.search-sponsors}
 * finds the Sponsors whose published page matches the words, by the company, the headline or the handle, in any
 * case; not a page that is not published, nor a Sponsor the taker blocked; each with how many of its public
 * publications are live, the most first; and counts them all for the tab. T3: a Sponsor without a published page is
 * found by its company too while it has a live public publication (the name on its cards).
 */
class SearchSponsorsIT extends PlayItSupport {

    private static final String TEMPLATE = "qb.app.search-sponsors";

    @AfterEach
    void onlyInserted() {
        assertAccountsOnlyInserted();
    }

    /** A word of the test's own, so that the other tests' Sponsors never match it. */
    private static String word() {
        return "w" + UUID.randomUUID().toString().replace("-", "").substring(0, 10);
    }

    /** An approved Sponsor whose company is {@code company}, with a published page; returns its handle. */
    private String publishedPage(String sponsor, String company, String headline) {
        String token = sponsorToken(sponsor);
        saveSponsorProfile(token, body("displayName", "Ann", "company", company, "intro", "Hello"));
        String handle = "q122-" + UUID.randomUUID().toString().substring(0, 8);
        run(SponsorPageProcesses.SAVE, token, body("handle", handle, "language", "en", "headline", headline,
            "website", "https://example.com"));
        Map<String, Object> submitted = run(SponsorPageProcesses.SUBMIT, token, body());
        run("APPROVAL_DECIDE", sponsorReviewer(), body("requestId", submitted.get("approvalRequestId"),
            "decision", "APPROVE"));
        deliverEvents();
        return handle;
    }

    private Map<String, Object> search(String token, String q, boolean count) {
        Map<String, Object> params = new LinkedHashMap<>();
        params.put("q", q);
        params.put("at", clock.instant().toString());
        Map<String, Object> request = new LinkedHashMap<>();
        request.put("params", params);
        request.put("limit", 20);
        if (count) request.put("count", true);
        return template(TEMPLATE, token, request);
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> found(String token, String q) {
        return (List<Map<String, Object>>) search(token, q, false).get("items");
    }

    @Test
    void findsPublishedPagesByCompanyHeadlineOrHandleWithTheirLivePublications() {
        String word = word();
        String busy = newSponsor(unique("s-q122-busy"));
        String quiet = newSponsor(unique("s-q122-quiet"));
        String unpublished = newSponsor(unique("s-q122-draft"));
        String busyHandle = publishedPage(busy, "Tea House " + word.toUpperCase(), "Leaves");
        String quietHandle = publishedPage(quiet, "Quiet Shop", "All about " + word);
        // A page saved but never published is not found.
        run(SponsorPageProcesses.SAVE, sponsorToken(unpublished), body("handle", "q122-" + word, "language", "en",
            "headline", word, "website", "https://example.com"));

        credit(busy, 20_000);
        String first = livePublication(busy, "First " + word);
        livePublication(busy, "Second " + word);
        String taker = taker(newTaker(unique("t-q122"), "JP"));

        // By the company (in another case) and by the headline; the one with more live publications first.
        assertThat(found(taker, word)).extracting(row -> row.get("handle")).containsExactly(busyHandle, quietHandle);
        assertThat(found(taker, word).getFirst()).containsEntry("company", "Tea House " + word.toUpperCase())
            .containsEntry("open", 2).containsEntry("sponsorId", busy).containsOnlyKeys("sponsorId", "handle", "company", "avatar", "open");
        assertThat(found(taker, word).get(1)).containsEntry("open", 0);
        // By the handle.
        assertThat(found(taker, busyHandle)).extracting(row -> row.get("handle")).containsExactly(busyHandle);
        // The tab's number.
        assertThat(search(taker, word, true)).containsEntry("total", 2);

        // A paused publication is not live.
        run("QB_PUBLICATION_PAUSE", sponsorToken(busy), body("publicationId", first));
        assertThat(found(taker, word).getFirst()).containsEntry("handle", busyHandle).containsEntry("open", 1);

        // A Sponsor the taker blocked is not found (F-S8), for that taker only.
        credit(quiet, 20_000);
        String quietPublication = livePublication(quiet, "Quiet " + word);
        run(BlockProcesses.ADD, taker, body("publicationId", quietPublication, "kind", "SPONSOR"));
        assertThat(found(taker, word)).extracting(row -> row.get("handle")).containsExactly(busyHandle);
        String other = taker(newTaker(unique("t-q122-other"), "JP"));
        assertThat(found(other, word)).extracting(row -> row.get("handle"))
            .containsExactlyInAnyOrder(busyHandle, quietHandle);
    }

    /** T3 (walk 2026-12-07): the company on the cards finds its Sponsor, with or without a published page. */
    @Test
    void findsASponsorWithoutAPageByTheCompanyOnItsCards() {
        String word = word();
        String live = newSponsor(unique("s-t3-live"));
        String idle = newSponsor(unique("s-t3-idle"));
        saveSponsorProfile(sponsorToken(live), body("displayName", "Ann", "company", "Demo " + word + " Co", "intro", "Hi"));
        saveSponsorProfile(sponsorToken(idle), body("displayName", "Bo", "company", "Idle " + word, "intro", "Hi"));
        credit(live, 20_000);
        livePublication(live, "Plain name");
        String taker = taker(newTaker(unique("t-t3"), "JP"));

        // No page: found by the company while something is live, with no handle; the one with nothing live is not.
        List<Map<String, Object>> rows = found(taker, word.toUpperCase());
        assertThat(rows).extracting(row -> row.get("sponsorId")).containsExactly(live);
        assertThat(rows.getFirst()).containsEntry("company", "Demo " + word + " Co").containsEntry("open", 1)
            .containsEntry("handle", null);
        assertThat(search(taker, word, true)).containsEntry("total", 1);
    }

    /** Q122a (decision 5): the tab "Quizzes" finds a Sponsor's publications by its company too (`qb.app.feed`'s `q`). */
    @Test
    void theQuizzesAreFoundByTheirSponsorsCompany() {
        String word = word();
        String sponsor = newSponsor(unique("s-q122-feed"));
        publishedPage(sponsor, "Leaf " + word.toUpperCase(), "Hello");
        credit(sponsor, 20_000);
        String publication = livePublication(sponsor, "Plain name");
        String taker = taker(newTaker(unique("t-q122-feed"), "JP"));
        assertThat(feed(taker, "JP", Map.of("q", word))).extracting(row -> row.get("publicationId"))
            .containsExactly(publication);
        assertThat(feed(taker, "JP", Map.of("q", "%" + word))).isEmpty();
    }

    @Test
    void takesTheWordsLiterally() {
        String word = word();
        String sponsor = newSponsor(unique("s-q122-pct"));
        publishedPage(sponsor, "Shop " + word, "Hello");
        String taker = taker(newTaker(unique("t-q122-pct"), "JP"));
        // As qb.app.feed: % and _ match only themselves.
        assertThat(found(taker, "%" + word)).isEmpty();
        assertThat(found(taker, word.substring(0, 4) + "_")).isEmpty();
    }
}
