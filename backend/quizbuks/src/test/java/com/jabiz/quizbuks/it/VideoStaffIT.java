package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.asset.AssetProcesses;
import com.jabiz.quizbuks.fee.DistributionPrices;
import com.jabiz.quizbuks.play.VideoViews;
import com.jabiz.quizbuks.publishing.VideoPublications;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.quizbuks.videoview.VideoViewRules;
import com.jabiz.runtime.test.TestTokens;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Q127 package F (docs/quizbuks/plans/impl/Q127.md §5.3, rule 7): exposure videos as the people who review and look
 * after them read them. The review queue and the list of every publication tell the three kinds apart and give a
 * video's viewers; one video's figures say what each taker costs, whose price that is and whether its Sponsor pays
 * none; the amounts are finance's; several videos are approved one request after another; and the Takers who watched
 * many videos in a day are listed. An operator's session reads its own Sponsors' only.
 */
class VideoStaffIT extends ExposureFeeItSupport {

    static final String CLIP = "https://www.bilibili.com/video/BV1GJ411x7h7";

    private static final java.util.Set<Class<?>> PRICED = java.util.concurrent.ConcurrentHashMap.newKeySet();

    /** The default operator's distribution price: a floor of 3 yen, the amount each taker of a video costs. */
    @BeforeEach
    void floor() {
        if (!PRICED.add(getClass())) {
            return;
        }
        run(DistributionPrices.SET, TestTokens.bearer(tokens, "q127f-hq", QbPermissions.FEE_MANAGE),
            body("operatorId", operatorOf(newSponsor(unique("q127f-probe"))), "rate", "0.05", "unitFloor", "3",
                "unitCeiling", "20", "minimumDeposit", 500, "reason", "Q127"));
    }

    static String operatorOf(String sponsor) {
        return String.valueOf(query("SELECT operator_id FROM qb_sponsor_operator WHERE user_id = ?", sponsor)
            .getFirst().get("operator_id"));
    }

    String sponsorWithCredit(String name) {
        String sponsor = reviewedSponsor(name);
        grant(sponsor, 100_000, clock.instant().plus(Duration.ofDays(400)));
        return sponsor;
    }

    /** A saved draft of an exposure video with a title and a lead in English and a title in Japanese. */
    String draft(String sponsor, long viewsPlanned) {
        String assetId = (String) run(AssetProcesses.SAVE, sponsorToken(sponsor), body("kind", "VIDEO_LINK", "name",
            "Clip", "language", "en", "url", CLIP, "durationSec", 95)).get("assetId");
        Map<String, Object> input = new LinkedHashMap<>();
        input.put("assetId", assetId);
        // In this order: the first language sent is the base one, whose title and lead the queue shows (Map.of has
        // no order of its own: with Japanese first the row had no lead).
        Map<String, Object> titles = new LinkedHashMap<>();
        titles.put("en", "How we roast");
        titles.put("ja", "焙煎のしかた");
        input.put("titles", titles);
        input.put("leads", Map.of("en", "Two minutes in the roastery"));
        input.put("viewsPlanned", viewsPlanned);
        return (String) run(VideoPublications.SAVE, sponsorToken(sponsor), input).get("publicationId");
    }

    /** Submitted and waiting for a person's review; the approval request. */
    String inReview(String sponsor, String publicationId) {
        autoApprove(false);
        Map<String, Object> submitted = submit(sponsorToken(sponsor), publicationId);
        assertThat(submitted).containsEntry("status", "PENDING_REVIEW");
        return (String) submitted.get("approvalRequestId");
    }

    String live(String sponsor, long viewsPlanned) {
        autoApprove(true);
        String publicationId = draft(sponsor, viewsPlanned);
        assertThat(submit(sponsorToken(sponsor), publicationId)).containsEntry("status", "LIVE");
        return publicationId;
    }

    void watch(String publicationId, String takerToken) {
        assertThat(run(VideoViews.REPORT, takerToken, body("publicationId", publicationId, "surface",
            VideoViewRules.MODE, "seconds", 30, "timer", VideoViewRules.PLAYER)).get("outcome"))
            .isEqualTo(VideoViewRules.COUNTED);
    }

    String finance() {
        return TestTokens.bearer(tokens, "q127f-finance", QbPermissions.ADMIN_FINANCE_READ,
            QbPermissions.ADMIN_PUBLICATION_READ);
    }

    String exposureAdmin() {
        return TestTokens.bearer(tokens, "q127f-exposure-admin", QbPermissions.ADMIN_EXPOSURE_READ);
    }

    static Map<String, Object> filter(String field, String op, Object value) {
        return Map.of("field", field, "op", op, "value", value);
    }

    static int number(Object value) {
        return new BigDecimal(String.valueOf(value)).intValueExact();
    }

    static Map<String, Object> of(String publicationId) {
        return Map.of("params", Map.of("publicationId", publicationId));
    }

    void refusedQuery(String id, String token, Map<String, Object> request) {
        client.post().uri("/api/queries/" + id).header(org.springframework.http.HttpHeaders.AUTHORIZATION, token)
            .contentType(org.springframework.http.MediaType.APPLICATION_JSON).bodyValue(request)
            .exchange().expectStatus().isForbidden();
    }

    @Test
    void theReviewQueueTellsAVideoApartAndSeveralAreApprovedOneAfterAnother() {
        String sponsor = sponsorWithCredit("q127f-review");
        String quiz = livePublication(sponsor, unique("Q127F quiz"));
        String first = draft(sponsor, 100);
        String second = draft(sponsor, 40);
        String firstRequest = inReview(sponsor, first);
        String secondRequest = inReview(sponsor, second);

        // The queue: both videos wait, each with what the reviewer decides by; the quiz that is on does not.
        List<Map<String, Object>> queue = items("qb.admin.publications", reviewer(), Map.of("params",
            Map.of("inReview", true), "filters", List.of(filter("publisherId", "eq", sponsor)), "limit", 50));
        assertThat(queue).extracting(row -> row.get("publicationId")).containsExactlyInAnyOrder(first, second);
        assertThat(queue).filteredOn(row -> first.equals(row.get("publicationId"))).singleElement()
            .satisfies(row -> {
                assertThat(row).containsEntry("kind", "VIDEO").containsEntry("video", CLIP)
                    .containsEntry("videoVertical", false).containsEntry("lead", "Two minutes in the roastery")
                    .containsEntry("name", "How we roast").containsEntry("approvalRequestId", firstRequest);
                assertThat(number(row.get("viewsPlanned"))).isEqualTo(100);
                assertThat(number(row.get("views"))).isZero();
                assertThat(number(row.get("videoDurationSec"))).isEqualTo(95);
            });
        // Every publication, by kind.
        Map<String, Object> ofSponsor = filter("publisherId", "eq", sponsor);
        assertThat(items("qb.admin.publications", reviewer(), Map.of("filters", List.of(ofSponsor,
            filter("kind", "eq", "VIDEO")), "limit", 50))).extracting(row -> row.get("publicationId"))
            .containsExactlyInAnyOrder(first, second);
        assertThat(items("qb.admin.publications", reviewer(), Map.of("filters", List.of(ofSponsor,
            filter("kind", "eq", "QUIZ")), "limit", 50))).singleElement().satisfies(row ->
                assertThat(row).containsEntry("publicationId", quiz).containsEntry("kind", "QUIZ")
                    .containsEntry("views", null).containsEntry("viewsPlanned", null).containsEntry("video", null)
                    .containsEntry("lead", null));

        // What each taker costs and whose price it is: the floor of the Sponsor's operator; it gave no end.
        assertThat(items("qb.admin.video-publication", reviewer(), of(first))).singleElement().satisfies(row -> {
            assertThat(row).containsEntry("publicationId", first).containsEntry("openEnded", true)
                .containsEntry("free", false).containsEntry("operatorId", operatorOf(sponsor));
            assertThat(row.get("operatorName")).isNotNull();
            assertThat(dec(row.get("unit"))).isEqualByComparingTo("3");
            assertThat(number(row.get("viewsPlanned"))).isEqualTo(100);
            assertThat(number(row.get("views"))).isZero();
            assertThat(number(row.get("remaining"))).isEqualTo(100);
        });
        // A quiz's publication has no row.
        assertThat(items("qb.admin.video-publication", reviewer(), of(quiz))).isEmpty();
        // The amounts are finance's: 100 takers at 3 yen and its tax set aside, nothing charged yet.
        assertThat(items("qb.admin.video-publication-fee", finance(), of(first))).singleElement().satisfies(row -> {
            assertThat(dec(row.get("frozen"))).isEqualByComparingTo("330");
            assertThat(dec(row.get("charged"))).isEqualByComparingTo("0");
            assertThat(dec(row.get("released"))).isEqualByComparingTo("0");
        });
        refusedQuery("qb.admin.video-publication-fee", reviewer(), of(first));
        refusedQuery("qb.admin.video-publication-fee", sponsorToken(sponsor), of(first));
        refusedQuery("qb.admin.video-publication", sponsorToken(sponsor), of(first));

        // Rule 7: the ones ticked are approved one request after another, each by the platform's decision.
        for (String requestId : List.of(firstRequest, secondRequest)) {
            decide(requestId, "APPROVE", null);
        }
        assertThat(items("qb.admin.publications", reviewer(), Map.of("filters", List.of(ofSponsor,
            filter("kind", "eq", "VIDEO")), "limit", 50))).extracting(row -> row.get("status"))
            .containsExactly("LIVE", "LIVE");
        assertThat(items("qb.admin.publications", reviewer(), Map.of("params", Map.of("inReview", true),
            "filters", List.of(ofSponsor), "limit", 50))).isEmpty();

        // Two takers watch the first: the list and the figures count them.
        watch(first, taker(newTaker(unique("t-q127f"), "JP")));
        watch(first, taker(newTaker(unique("t-q127f"), "JP")));
        assertThat(items("qb.admin.publications", reviewer(), Map.of("filters",
            List.of(filter("publicationId", "eq", first))))).singleElement().satisfies(row ->
                assertThat(number(row.get("views"))).isEqualTo(2));
        assertThat(items("qb.admin.video-publication", reviewer(), of(first))).singleElement().satisfies(row -> {
            assertThat(number(row.get("views"))).isEqualTo(2);
            assertThat(number(row.get("billable"))).isEqualTo(2);
            assertThat(number(row.get("remaining"))).isEqualTo(98);
        });
    }

    @Test
    void anOperatorReadsItsOwnSponsorsVideosOnly() {
        String sponsor = sponsorWithCredit("q127f-scope");
        String video = live(sponsor, 20);
        NewOperator other = newOperatorWithLead(operatorsAdmin(), unique("Q127F South"), null);
        String own = memberSession(newSponsor(unique("q127f-member")), operatorOf(sponsor));
        String foreign = memberSession(other.leadId(), other.operatorId());

        assertThat(items("qb.admin.video-publication", own, of(video))).hasSize(1);
        assertThat(items("qb.admin.video-publication", foreign, of(video))).isEmpty();
        assertThat(items("qb.admin.publications", foreign, Map.of("filters",
            List.of(filter("publicationId", "eq", video))))).isEmpty();
        // The member's list names the Sponsor by its company, as Takers read it, from the row itself (the member reads
        // no Sponsor's record), and tells that the video gave no end: the end kept for it is no date to show.
        assertThat(items("qb.admin.publications", own, Map.of("filters",
            List.of(filter("publicationId", "eq", video))))).singleElement().satisfies(row -> {
                assertThat(row).containsEntry("openEnded", true);
                assertThat(row.get("endAt")).isNotNull();
                assertThat((String) row.get("sponsorCompany")).isNotBlank();
                assertThat(row.get("sponsorCompany")).isEqualTo(items("qb.operator.sponsors", own,
                    Map.of("params", Map.of("userId", sponsor))).get(0).get("company"));
            });
        // An operator's member reads no amounts set aside or charged.
        refusedQuery("qb.admin.video-publication-fee", own, of(video));
    }

    @Test
    void aSponsorOnTheFreeListIsShownAsPayingNoExposureFee() {
        String free = sponsorWithCredit("q127f-free");
        setControlledParam(QbParams.EXPOSURE_VIDEO_FREE_PUBLISHERS, " " + free.toUpperCase() + " ,someone-else",
            QbParams.EXPOSURE_VIDEO_FREE_PUBLISHERS_KIND);
        try {
            String video = live(free, 50);
            assertThat(items("qb.admin.video-publication", reviewer(), of(video))).singleElement()
                .satisfies(row -> assertThat(row).containsEntry("free", true).containsEntry("unit", null));
            assertThat(items("qb.admin.video-publication-fee", finance(), of(video))).singleElement()
                .satisfies(row -> assertThat(dec(row.get("frozen"))).isEqualByComparingTo("0"));
        } finally {
            setControlledParam(QbParams.EXPOSURE_VIDEO_FREE_PUBLISHERS, "",
                QbParams.EXPOSURE_VIDEO_FREE_PUBLISHERS_KIND);
        }
    }

    @Test
    void theTakersWhoWatchedManyVideosInADayAreListed() {
        String north = sponsorWithCredit("q127f-many-a");
        String west = sponsorWithCredit("q127f-many-b");
        String a = live(north, 10);
        String b = live(north, 10);
        String c = live(west, 10);
        String busyId = newTaker(unique("t-q127f-busy"), "JP");
        String calmId = newTaker(unique("t-q127f-calm"), "JP");
        for (String video : List.of(a, b, c)) {
            watch(video, taker(busyId));
        }
        watch(a, taker(calmId));

        // Three videos of two Sponsors in one day; one video a day is not listed.
        List<Map<String, Object>> rows = items("qb.admin.video-view-suspicious", exposureAdmin(),
            Map.of("params", Map.of(), "limit", 100));
        assertThat(rows).filteredOn(row -> busyId.equals(row.get("userId"))).singleElement().satisfies(row -> {
            assertThat(number(row.get("views"))).isEqualTo(3);
            assertThat(number(row.get("publishers"))).isEqualTo(2);
            assertThat(row.get("day")).isNotNull();
        });
        assertThat(rows).noneMatch(row -> calmId.equals(row.get("userId")));
        // Only the days of at least so many.
        assertThat(items("qb.admin.video-view-suspicious", exposureAdmin(), Map.of("params", Map.of("least", 4),
            "limit", 100))).noneMatch(row -> busyId.equals(row.get("userId")));
        assertThat(items("qb.admin.video-view-suspicious", exposureAdmin(), Map.of("params", Map.of("least", 1),
            "filters", List.of(filter("userId", "eq", calmId))))).hasSize(1);

        // The Sponsors' operator reads them; another operator none; a Sponsor or a Taker cannot.
        assertThat(items("qb.admin.video-view-suspicious", memberSession(newSponsor(unique("q127f-m")),
            operatorOf(north)), Map.of("params", Map.of(), "limit", 100)))
            .anyMatch(row -> busyId.equals(row.get("userId")));
        NewOperator other = newOperatorWithLead(operatorsAdmin(), unique("Q127F East"), null);
        assertThat(items("qb.admin.video-view-suspicious", memberSession(other.leadId(), other.operatorId()),
            Map.of("params", Map.of(), "limit", 100))).noneMatch(row -> busyId.equals(row.get("userId")));
        refusedQuery("qb.admin.video-view-suspicious", sponsorToken(north), Map.of());
        refusedQuery("qb.admin.video-view-suspicious", taker(busyId), Map.of());
    }
}
