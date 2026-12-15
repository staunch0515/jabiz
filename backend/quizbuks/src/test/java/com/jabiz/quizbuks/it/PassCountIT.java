package com.jabiz.quizbuks.it;

import static org.assertj.core.api.Assertions.assertThat;

import com.jabiz.quizbuks.setup.QbParams;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/**
 * The requester's decision of 2026-12-15 (one-source audit §2.1): what a publication shows of how many is the number
 * of Takers who passed it (「N 人合格」), not the submissions (a fail counts nothing, a fail and then a pass counts one),
 * and every page reads it from one place, the publication counter's {@code passes}: the home, the start page, the
 * Sponsor's rows (which its preview reads), its analytics beside the snapshot, the Sponsor in the App and the
 * operators' list all return the same number.
 */
class PassCountIT extends TreeItSupport {

    private static String publisherOf(String publicationId) {
        return String.valueOf(query("SELECT publisher_id FROM qb_publication_card WHERE publication_id = CAST(? AS uuid)",
            publicationId).getFirst().get("publisher_id"));
    }

    private String newTaker(String name) {
        String taker = verifiedUser(unique(name));
        profile(taker, "JP");
        return taker;
    }

    private static int count(Object value) {
        return value == null ? -1 : ((Number) value).intValue();
    }

    private Map<String, Object> only(List<Map<String, Object>> rows, String publicationId) {
        return rows.stream().filter(row -> publicationId.equals(String.valueOf(row.get("publicationId")))).findFirst()
            .orElseThrow(() -> new AssertionError("no row of " + publicationId + " in " + rows));
    }

    @Test
    void everyPageShowsTheTakersWhoPassed_onceEach() {
        // The official Sponsor's free quiz may be tried again after a fail (Q126): one Taker can submit it twice.
        Gate gate = gate();
        String publicationId = gate.publicationId();
        String sponsor = publisherOf(publicationId);
        setControlledParam(QbParams.ACHIEVEMENT_OFFICIAL_OWNER, sponsor, QbParams.ACHIEVEMENT_OFFICIAL_OWNER_KIND);

        // A fails, then passes: one.
        String a = taker(newTaker("pc-a"));
        assertThat(submit(a, (String) start(a, publicationId).get("attemptId"), answers(true, false)))
            .containsEntry("passed", false);
        assertThat(submit(a, (String) start(a, publicationId).get("attemptId"), answers(true, true)))
            .containsEntry("passed", true);
        // B fails twice: none.
        String b = taker(newTaker("pc-b"));
        for (int i = 0; i < 2; i++) {
            assertThat(submit(b, (String) start(b, publicationId).get("attemptId"), answers(false, false)))
                .containsEntry("passed", false);
        }
        // C passes at once: one.
        String c = taker(newTaker("pc-c"));
        assertThat(submit(c, (String) start(c, publicationId).get("attemptId"), answers(true, true)))
            .containsEntry("passed", true);
        // Five submissions, two Takers passed.
        assertThat(count(query("SELECT completions FROM qb_publication_counter WHERE publication_id = CAST(? AS uuid)",
            publicationId).getFirst().get("completions"))).isEqualTo(5);

        String viewer = taker(newTaker("pc-viewer"));
        String at = clock.instant().toString();
        // The home's card (and so search, the shorts and the maps, which draw it).
        // As a Taker in Japan, as the other feed tests read it: without a country the feed lists GLOBAL ones only.
        assertThat(count(only(feed(viewer, "JP", Map.of()), publicationId).get("passes"))).as("home").isEqualTo(2);
        // The start page.
        assertThat(count(items("qb.app.publication", viewer, Map.of("params", Map.of("publicationId", publicationId,
            "at", at, "country", "JP"))).getFirst().get("passes"))).as("start page").isEqualTo(2);
        // The Sponsor's rows, the detail and the preview (which read them).
        String sponsorToken = sponsorToken(sponsor);
        assertThat(count(only(items("qb.sponsor.publications", sponsorToken, Map.of("limit", 200)), publicationId)
            .get("passes"))).as("sponsor's rows").isEqualTo(2);
        // The analytics beside its snapshot (the job has not run: the snapshot says nothing yet).
        assertThat(count(items("qb.sponsor.analytics.overview", sponsorToken,
            Map.of("params", Map.of("publicationId", publicationId))).getFirst().get("passed")))
            .as("analytics").isEqualTo(2);
        // The Sponsor's own publications in the App.
        assertThat(count(only(items("qb.app.sponsor-publications", taker(sponsor), Map.of("limit", 200)),
            publicationId).get("passes"))).as("sponsor in the app").isEqualTo(2);
        // The operators' list.
        assertThat(count(items("qb.admin.publications", admin(), body("filters", List.of(body("field",
            "publicationId", "op", "eq", "value", publicationId)), "limit", 10)).getFirst().get("passes")))
            .as("operators").isEqualTo(2);
    }
}
