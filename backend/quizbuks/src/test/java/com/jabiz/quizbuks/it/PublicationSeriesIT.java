package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.publishing.PublishingCodes;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * P25 (sponsor boards S18, S19, S33; taker boards ② ⑱): a publication's series and issue number. Set on the draft
 * (both or neither), frozen at submission and on the card; a submitted issue is the only one of its number in its
 * series; a copy is the next issue. The sponsor's and the takers' templates carry them, and a graph's node waiting for
 * a scheduled issue says which (⑱).
 */
class PublicationSeriesIT extends TreeItSupport {

    private static Map<String, Object> inSeries(Map<String, Object> save, String series, Integer issueNo) {
        Map<String, Object> out = new LinkedHashMap<>(save);
        out.put("series", series);
        out.put("issueNo", issueNo);
        return out;
    }

    private Map<String, Object> liveNow(String versionId, String name) {
        Instant now = clock.instant();
        Map<String, Object> save = complete(versionId, name, now, now.plus(Duration.ofDays(7)));
        save.put("maxWinners", 1000);
        return save;
    }

    @Test
    void aSeriesIsSetOnTheDraftFrozenOnTheCardAndAnIssueIsTakenOnce() {
        autoApprove(true);
        String sponsor = newSponsor(unique("s-p25-series"));
        credit(sponsor, 10_000);
        String token = sponsorToken(sponsor);
        String versionId = version(token, "P25 series quiz");

        // Both or neither: a series without its issue (or the other way) is a problem of the draft, not a refusal.
        Map<String, Object> half = run("QB_PUBLICATION_SAVE", token,
            inSeries(liveNow(versionId, "P25 half"), "一叶一山", null));
        assertThat(String.valueOf(half.get("problems"))).contains(PublishingCodes.SERIES_PAIR);
        String halfId = (String) half.get("publicationId");
        assertThat(codes(refused("QB_PUBLICATION_SUBMIT", token, body("publicationId", halfId), 422)))
            .contains(PublishingCodes.SERIES_PAIR);
        // Out of range is refused by the field's rule; past three digits the column's precision answers first.
        assertThat(codes(refused("QB_PUBLICATION_SAVE", token,
            inSeries(liveNow(versionId, "P25 range"), "一叶一山", 0), 400)))
            .contains(PublishingCodes.ISSUE_RANGE);
        refused("QB_PUBLICATION_SAVE", token, inSeries(liveNow(versionId, "P25 range"), "一叶一山", 1000), 400);

        // Issue 3, trimmed, goes on: the card freezes it.
        Map<String, Object> saved = run("QB_PUBLICATION_SAVE", token,
            inSeries(liveNow(versionId, "一片叶子背后的山"), "  一叶一山 ", 3));
        assertThat((List<?>) saved.get("problems")).isEmpty();
        String third = (String) saved.get("publicationId");
        assertThat(row(third)).containsEntry("series", "一叶一山");
        assertThat(new BigDecimal(String.valueOf(row(third).get("issue_no")))).isEqualByComparingTo("3");
        assertThat(submit(token, third).get("status")).isEqualTo("LIVE");
        assertThat(card(third)).containsEntry("series", "一叶一山");
        assertThat(new BigDecimal(String.valueOf(card(third).get("issue_no")))).isEqualByComparingTo("3");

        // Another draft may say issue 3 meanwhile, but cannot be submitted as it.
        String again = (String) run("QB_PUBLICATION_SAVE", token,
            inSeries(liveNow(versionId, "P25 again"), "一叶一山", 3)).get("publicationId");
        assertThat(codes(refused("QB_PUBLICATION_SUBMIT", token, body("publicationId", again), 422)))
            .contains(PublishingCodes.ISSUE_TAKEN);
        // Another series, or no series, is not affected.
        String other = (String) run("QB_PUBLICATION_SAVE", token,
            inSeries(liveNow(versionId, "P25 other"), "别的系列", 3)).get("publicationId");
        assertThat(submit(token, other).get("status")).isEqualTo("LIVE");

        // Submitted, the series cannot change; a copy is the next issue, as a draft.
        Map<String, Object> change = inSeries(liveNow(versionId, "一片叶子背后的山"), "一叶一山", 5);
        change.put("publicationId", third);
        assertThat(codes(refused("QB_PUBLICATION_SAVE", token, change, 422))).containsExactly(PublishingCodes.NOT_DRAFT);
        String copy = (String) run("QB_PUBLICATION_COPY", token, body("publicationId", third)).get("publicationId");
        assertThat(row(copy)).containsEntry("series", "一叶一山").containsEntry("status", "DRAFT");
        // The drafts "again" (3) and "half" (none) do not raise it past 4: one after the highest, 3.
        assertThat(new BigDecimal(String.valueOf(row(copy).get("issue_no")))).isEqualByComparingTo("4");

        // The sponsor's list and the takers' detail page carry it (S19, S33, ②).
        assertThat(items("qb.sponsor.publications", token, Map.of("limit", 100)))
            .filteredOn(r -> third.equals(r.get("publicationId"))).singleElement()
            .satisfies(r -> assertThat(r).containsEntry("series", "一叶一山")
                .satisfies(m -> assertThat(new BigDecimal(String.valueOf(m.get("issueNo")))).isEqualByComparingTo("3")));
        String taker = taker(newTaker(unique("t-p25-series"), "JP"));
        Map<String, Object> detail = items("qb.app.publication", taker, Map.of("params", Map.of("publicationId",
            third, "at", clock.instant().toString(), "country", "JP"))).getFirst();
        assertThat(detail).containsEntry("series", "一叶一山");
        assertThat(new BigDecimal(String.valueOf(detail.get("issueNo")))).isEqualByComparingTo("3");
        // Without a series, nothing.
        String plain = (String) run("QB_PUBLICATION_SAVE", token, liveNow(versionId, "P25 plain"))
            .get("publicationId");
        submit(token, plain);
        assertThat(card(plain)).containsEntry("series", null).containsEntry("issue_no", null);
        assertNothingUpdated();
    }

    @Test
    void aNodeWaitingForAScheduledIssueSaysWhichAndNothingElseIsTold() {
        autoApprove(true);
        String sponsor = newSponsor(unique("s-p25-upcoming"));
        credit(sponsor, 10_000);
        Map3 map = map(sponsor);
        String token = sponsorToken(sponsor);
        Instant now = clock.instant();

        // Issue 4 scheduled tomorrow on "advanced", issue 5 the day after: the earliest is told.
        for (int issue : List.of(5, 4)) {
            Map<String, Object> save = bound(version(token, "P25 upcoming " + issue), "一片叶子背后的山 " + issue,
                map.treeId(), map.advanced());
            save.put("startAt", now.plus(Duration.ofDays(issue - 3)).toString());
            save.put("endAt", now.plus(Duration.ofDays(10)).toString());
            String id = (String) run("QB_PUBLICATION_SAVE", token, inSeries(save, "一叶一山", issue))
                .get("publicationId");
            assertThat(submit(token, id).get("status")).isEqualTo("SCHEDULED");
        }
        // On "basics" (expert asks for no pass, so nothing binds to it): a scheduled one in no series, a draft in a
        // series and a live issue in a series are never told.
        Map<String, Object> plain = bound(version(token, "P25 plain"), "P25 plain", map.treeId(), map.basics());
        plain.put("startAt", now.plus(Duration.ofDays(1)).toString());
        submit(token, (String) run("QB_PUBLICATION_SAVE", token, plain).get("publicationId"));
        run("QB_PUBLICATION_SAVE", token, inSeries(bound(version(token, "P25 draft"), "P25 draft", map.treeId(),
            map.basics()), "一叶一山", 9));
        liveBound(sponsor, "P25 live", map.treeId(), map.basics(), Map.of("series", "一叶一山", "issueNo", 3));

        String taker = taker(newTaker(unique("t-p25-upcoming"), "JP"));
        assertThat(items("qb.app.tree-upcoming", taker, Map.of("params", Map.of("treeId", map.treeId()),
            "limit", 100))).singleElement().satisfies(r -> {
                assertThat(r).containsEntry("nodeId", map.advanced()).containsEntry("series", "一叶一山");
                assertThat(new BigDecimal(String.valueOf(r.get("issueNo")))).isEqualByComparingTo("4");
            });
        assertNothingUpdated();
    }
}
