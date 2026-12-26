package com.jabiz.quizbuks.it;

import com.jabiz.job.JobDefinition;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.asset.AssetProcesses;
import com.jabiz.quizbuks.exposure.ExposureLowNotices;
import com.jabiz.quizbuks.fee.DistributionPrices;
import com.jabiz.quizbuks.fee.ExposureSettlements;
import com.jabiz.quizbuks.play.VideoViews;
import com.jabiz.quizbuks.publishing.PublicationExposureTopUp;
import com.jabiz.quizbuks.publishing.PublishingCodes;
import com.jabiz.quizbuks.publishing.VideoPublications;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.quizbuks.videoview.VideoViewRules;
import com.jabiz.runtime.test.TestTokens;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;

import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Q127 package B (docs/quizbuks/plans/impl/Q127.md, rules 2, 5 and 8): a video publication's exposure fee. The takers
 * it plans are frozen at its submission at the amount of the operator's distribution floor (another fee, the same
 * amount), each taker who watched is charged once by the exposure fee's own settlement, what nobody watched goes back
 * after the end, more takers are bought as more exposures are, and the Sponsors on the free list pay none.
 */
class VideoExposureFeeIT extends ExposureFeeItSupport {

    /** A site mainland China plays (F-S11): the tests' unknown address counts as mainland China. */
    static final String CLIP = "https://www.bilibili.com/video/BV1GJ411x7h7";

    private static final java.util.Set<Class<?>> PRICED = java.util.concurrent.ConcurrentHashMap.newKeySet();

    @Autowired
    JobDefinition<ExposureSettlements.SettleRef> qbExposureFinalJob;
    @Autowired
    JobDefinition<ExposureLowNotices.LowRef> qbExposureLowJob;
    @Autowired
    @Qualifier("qbVideoEndsJob")
    JobDefinition<VideoPublications.EndInput> endsJob;

    /** The default operator's distribution price: a floor of 3 yen (the exposure price list says 1: not used here). */
    @BeforeEach
    void floor() {
        if (!PRICED.add(getClass())) {
            return;
        }
        String operator = String.valueOf(query("SELECT operator_id FROM qb_sponsor_operator WHERE user_id = ?",
            newSponsor(unique("q127b-probe"))).getFirst().get("operator_id"));
        run(DistributionPrices.SET, TestTokens.bearer(tokens, "q127b-hq", QbPermissions.FEE_MANAGE),
            body("operatorId", operator, "rate", "0.05", "unitFloor", "3", "unitCeiling", "20", "minimumDeposit", 500,
                "reason", "Q127"));
    }

    String sponsorWithCredit(String name) {
        String sponsor = reviewedSponsor(name);
        grant(sponsor, 100_000, clock.instant().plus(Duration.ofDays(400)));
        return sponsor;
    }

    Map<String, Object> draftOf(String sponsor, long viewsPlanned) {
        String assetId = (String) run(AssetProcesses.SAVE, sponsorToken(sponsor), body("kind", "VIDEO_LINK", "name",
            "Clip", "language", "en", "url", CLIP, "durationSec", 95)).get("assetId");
        Map<String, Object> input = new LinkedHashMap<>();
        input.put("assetId", assetId);
        input.put("titles", Map.of("en", "How we roast"));
        input.put("viewsPlanned", viewsPlanned);
        return input;
    }

    String liveVideo(String sponsor, long viewsPlanned, Map<String, Object> more) {
        autoApprove(true);
        Map<String, Object> input = draftOf(sponsor, viewsPlanned);
        input.putAll(more);
        String publicationId = (String) run(VideoPublications.SAVE, sponsorToken(sponsor), input).get("publicationId");
        assertThat(submit(sponsorToken(sponsor), publicationId).get("status")).isEqualTo("LIVE");
        return publicationId;
    }

    void watch(String publicationId, int takers) {
        for (int i = 0; i < takers; i++) {
            assertThat(run(VideoViews.REPORT, taker(newTaker(unique("t-q127b"), "JP")), body("publicationId",
                publicationId, "surface", VideoViewRules.MODE, "seconds", 30, "timer", VideoViewRules.PLAYER))
                .get("outcome")).isEqualTo(VideoViewRules.COUNTED);
        }
    }

    void finalRun(Instant at) {
        clock.set(at);
        execute("UPDATE jabiz_shedlock SET lock_until = locked_at");
        jobRunner.execute(qbExposureFinalJob, at);
    }

    static Map<String, Object> publication(String publicationId) {
        return query("SELECT * FROM qb_publication_version WHERE publication_id = ?::uuid ORDER BY version_no DESC "
            + "LIMIT 1", publicationId).getFirst();
    }

    static List<Map<String, Object>> settlements(String publicationId) {
        return query("SELECT * FROM qb_exposure_settlement_version WHERE publication_id = ? ORDER BY period, row_id",
            publicationId);
    }

    static List<Map<String, Object>> exposureCharges(String sponsor) {
        return query("SELECT * FROM qb_fee_charge_version WHERE sponsor_id = ? AND kind = 'EXPOSURE'", sponsor);
    }

    @Test
    void thePlannedTakersAreFrozenAtTheFloorAndTheOnesWhoWatchedAreCharged() {
        String sponsor = sponsorWithCredit("q127b-fee");
        String publicationId = liveVideo(sponsor, 100, Map.of());

        // 100 takers at the floor of 3 yen: 300 and its tax, 330 set aside; no distribution fee, no price of the
        // exposure list (1 yen), not the fewest exposures a submission of a shared video buys.
        assertThat(dec(exposurePrepayment(publicationId).get("amount"))).isEqualByComparingTo("330");
        assertThat(prepayments(publicationId)).extracting(row -> row.get("purpose")).containsExactly("EXPOSURE");
        assertThat(dec(publication(publicationId).get("exposure_unit"))).isEqualByComparingTo("3");
        assertThat(dec(publication(publicationId).get("exposure_purchased"))).isEqualByComparingTo("100");
        assertThat(dec(card(publicationId).get("exposure_purchased"))).isEqualByComparingTo("100");
        assertThat(dec(card(publicationId).get("views_planned"))).isEqualByComparingTo("100");

        watch(publicationId, 4);
        // The Sponsor's page reads the takers who watched as the exposures counted.
        assertThat(items("qb.sponsor.publication-exposure", sponsorToken(sponsor), Map.of("params",
            Map.of("publicationId", publicationId)))).singleElement().satisfies(row ->
                assertThat(dec(row.get("counted"))).isEqualByComparingTo("4"));

        run(VideoPublications.END, sponsorToken(sponsor), body("publicationId", publicationId));
        finalRun(clock.instant().plus(Duration.ofHours(3)));
        // 4 watched: 12 yen and its tax (1), 13 of the 330; the rest goes back.
        assertThat(settlements(publicationId)).singleElement().satisfies(row -> {
            assertThat(row).containsEntry("final", true);
            assertThat(dec(row.get("to_count"))).isEqualByComparingTo("4");
            assertThat(dec(row.get("unit"))).isEqualByComparingTo("3");
            assertThat(dec(row.get("amount"))).isEqualByComparingTo("12");
            assertThat(dec(row.get("total"))).isEqualByComparingTo("13");
        });
        assertThat(exposureCharges(sponsor)).singleElement().satisfies(row ->
            assertThat(dec(row.get("total"))).isEqualByComparingTo("13"));
        assertThat(exposurePrepayment(publicationId)).containsEntry("status", "RELEASED");
        assertThat(differences(sponsor)).isEmpty();
        assertThat(exposureChecks(sponsor)).isEmpty();
        noUpdatesOrDeletes("qb_exposure_settlement_version");
        noUpdatesOrDeletes("qb_publication_version");
    }

    @Test
    void theViewsBeyondThePlanAreRecordedAndNotCharged() {
        String sponsor = sponsorWithCredit("q127b-full");
        String publicationId = liveVideo(sponsor, 2, Map.of());
        // Three watch before the minute's job ends it at its two planned.
        watch(publicationId, 3);
        execute("UPDATE jabiz_shedlock SET lock_until = locked_at");
        jobRunner.run(endsJob, clock.instant());
        assertThat(publication(publicationId)).containsEntry("status", "ENDED").containsEntry("end_reason", "VIEWS");

        finalRun(clock.instant().plus(Duration.ofHours(3)));
        // Two charged, the deposit used to the yen (6 and its tax: 0): the third is recorded only.
        assertThat(settlements(publicationId)).singleElement().satisfies(row -> {
            assertThat(dec(row.get("to_count"))).isEqualByComparingTo("2");
            assertThat(dec(row.get("amount"))).isEqualByComparingTo("6");
        });
        assertThat(query("SELECT 1 FROM qb_video_view WHERE publication_id = ?", publicationId)).hasSize(3);
        assertThat(exposurePrepayment(publicationId)).containsEntry("status", "RELEASED");
        assertThat(differences(sponsor)).isEmpty();
    }

    @Test
    void aLinkOnlyVideoPaysForItsTakersToo() {
        String sponsor = sponsorWithCredit("q127b-link");
        String publicationId = liveVideo(sponsor, 10, Map.of("placement", "LINK_ONLY"));
        assertThat(dec(exposurePrepayment(publicationId).get("amount"))).isEqualByComparingTo("33");
    }

    @Test
    void moreTakersAreBoughtAsMoreExposuresAre() {
        String sponsor = sponsorWithCredit("q127b-topup");
        String token = sponsorToken(sponsor);
        String publicationId = liveVideo(sponsor, 100, Map.of());

        Map<String, Object> quote = run(PublicationExposureTopUp.VIDEO_QUOTE, token, body("publicationId",
            publicationId, "additional", 50));
        // 50 more at 3 yen: 150 and its tax.
        assertThat(dec(quote.get("unit"))).isEqualByComparingTo("3");
        assertThat(dec(quote.get("amount"))).isEqualByComparingTo("150");
        assertThat(dec(quote.get("tax"))).isEqualByComparingTo("15");
        assertThat(dec(quote.get("total"))).isEqualByComparingTo("165");
        assertThat(dec(quote.get("shortfall"))).isEqualByComparingTo("0");
        // The plan the page showed is not the publication's: refused, nothing bought.
        assertThat(codes(refused(PublicationExposureTopUp.VIDEO_TOP_UP, token, body("publicationId", publicationId,
            "viewsPlanned", 90, "additional", 50), 422))).containsExactly(PublishingCodes.VIEWS_CHANGED);
        Map<String, Object> topped = run(PublicationExposureTopUp.VIDEO_TOP_UP, token, body("publicationId",
            publicationId, "viewsPlanned", 100, "additional", 50));
        assertThat(dec(topped.get("viewsPlanned"))).isEqualByComparingTo("150");
        assertThat(dec(topped.get("added"))).isEqualByComparingTo("50");
        // The plan and the purchase are one number, on the publication and on its card (the minute's job ends it at
        // the card's plan).
        assertThat(dec(publication(publicationId).get("views_planned"))).isEqualByComparingTo("150");
        assertThat(dec(publication(publicationId).get("exposure_purchased"))).isEqualByComparingTo("150");
        assertThat(dec(card(publicationId).get("views_planned"))).isEqualByComparingTo("150");
        assertThat(dec(card(publicationId).get("exposure_purchased"))).isEqualByComparingTo("150");
        assertThat(dec(exposurePrepayment(publicationId).get("amount"))).isEqualByComparingTo("495");
        assertThat(items("qb.sponsor.video-publication", token, Map.of("params", Map.of("publicationId",
            publicationId)))).singleElement().satisfies(row -> {
                assertThat(dec(row.get("viewsPlanned"))).isEqualByComparingTo("150");
                assertThat(dec(row.get("views"))).isEqualByComparingTo("0");
                assertThat(dec(row.get("remaining"))).isEqualByComparingTo("150");
                assertThat(dec(row.get("unit"))).isEqualByComparingTo("3");
                assertThat(dec(row.get("frozen"))).isEqualByComparingTo("495");
                assertThat(row).containsEntry("openEnded", true).containsEntry("status", "LIVE");
            });

        // No more than a video publication may plan; the exposures' own top-up is for quizzes, and this one for videos.
        long most = Long.parseLong(String.valueOf(paramValue(QbParams.VIDEO_VIEWS_MAX)).replace("\"", ""));
        assertThat(codes(refused(PublicationExposureTopUp.VIDEO_TOP_UP, token, body("publicationId", publicationId,
            "viewsPlanned", 150, "additional", most), 422))).containsExactly(PublishingCodes.VIEWS_RANGE);
        assertThat(codes(refused(PublicationExposureTopUp.TOP_UP, token, body("publicationId", publicationId,
            "expectedPurchased", 150, "additional", 10), 422))).containsExactly(PublishingCodes.IS_VIDEO);
        String quiz = livePublication(sponsor, unique("Q127b quiz"));
        assertThat(codes(refused(PublicationExposureTopUp.VIDEO_TOP_UP, token, body("publicationId", quiz,
            "viewsPlanned", 10, "additional", 10), 422))).containsExactly(PublishingCodes.NOT_VIDEO);
        // Ended, it plans no more.
        run(VideoPublications.END, token, body("publicationId", publicationId));
        assertThat(codes(refused(PublicationExposureTopUp.VIDEO_TOP_UP, token, body("publicationId", publicationId,
            "viewsPlanned", 150, "additional", 10), 422))).containsExactly(PublishingCodes.NOT_RUNNING);
        assertThat(differences(sponsor)).isEmpty();
    }

    @Test
    void aSponsorOnTheFreeListPaysNoExposureFee() {
        String free = sponsorWithCredit("q127b-free");
        String other = sponsorWithCredit("q127b-paying");
        setControlledParam(QbParams.EXPOSURE_VIDEO_FREE_PUBLISHERS, free, QbParams.EXPOSURE_VIDEO_FREE_PUBLISHERS_KIND);
        try {
            String publicationId = liveVideo(free, 100, Map.of());
            assertThat(prepayments(publicationId)).isEmpty();
            assertThat(publication(publicationId).get("exposure_purchased")).isNull();
            assertThat(publication(publicationId).get("exposure_unit")).isNull();
            // More takers are planned without a fee.
            assertThat(dec(run(PublicationExposureTopUp.VIDEO_QUOTE, sponsorToken(free), body("publicationId",
                publicationId, "additional", 20)).get("total"))).isEqualByComparingTo("0");
            assertThat(dec(run(PublicationExposureTopUp.VIDEO_TOP_UP, sponsorToken(free), body("publicationId",
                publicationId, "viewsPlanned", 100, "additional", 20)).get("viewsPlanned"))).isEqualByComparingTo("120");
            assertThat(dec(card(publicationId).get("views_planned"))).isEqualByComparingTo("120");
            assertThat(prepayments(publicationId)).isEmpty();
            // Nor a fee for its audience rules (rule 8).
            Map<String, Object> input = draftOf(free, 10);
            input.put("endAt", clock.instant().plus(Duration.ofDays(7)).toString());
            String ruled = (String) run(VideoPublications.SAVE, sponsorToken(free), input).get("publicationId");
            Map<String, Object> gender = new HashMap<>();
            gender.put("key", "gender");
            gender.put("options", List.of("FEMALE"));
            gender.put("min", null);
            gender.put("max", null);
            run("QB_PUBLICATION_AUDIENCE_SAVE", sponsorToken(free), body("publicationId", ruled, "criteria",
                List.of(gender)));
            assertThat(submit(sponsorToken(free), ruled)).containsEntry("status", "LIVE");
            assertThat(prepayments(ruled)).isEmpty();
            watch(publicationId, 2);
            run(VideoPublications.END, sponsorToken(free), body("publicationId", publicationId));
            finalRun(clock.instant().plus(Duration.ofHours(3)));
            assertThat(settlements(publicationId)).isEmpty();
            assertThat(exposureCharges(free)).isEmpty();
            assertThat(exposureChecks(free)).isEmpty();
            // The list names its Sponsors only.
            assertThat(dec(exposurePrepayment(liveVideo(other, 10, Map.of())).get("amount")))
                .isEqualByComparingTo("33");
        } finally {
            setControlledParam(QbParams.EXPOSURE_VIDEO_FREE_PUBLISHERS, "",
                QbParams.EXPOSURE_VIDEO_FREE_PUBLISHERS_KIND);
        }
    }

    @Test
    void theSponsorIsToldWhenFewOfThePlannedTakersAreLeft() {
        String sponsor = sponsorWithCredit("q127b-low");
        String publicationId = liveVideo(sponsor, 10, Map.of());
        watch(publicationId, 9);
        execute("UPDATE jabiz_shedlock SET lock_until = locked_at");
        jobRunner.run(qbExposureLowJob, clock.instant());
        // One left of ten (the ratio is 0.1): told once, as left/bought.
        assertThat(query("SELECT payload::jsonb ->> 'reason' AS reason FROM sys_outbox_event WHERE event_type = "
            + "'qb.publication.status' AND payload::jsonb ->> 'publicationId' = ? AND payload::jsonb ->> 'kind' = "
            + "'EXPOSURE_LOW'", publicationId)).singleElement().satisfies(row ->
                assertThat(row).containsEntry("reason", "1/10"));
    }

    /**
     * The review of #1249: a reviewed video publication starts when it is approved, and its fee by the day is for the
     * days from then, not from its submission.
     */
    @Test
    void aVideoSubmittedAgainAfterItWasSentBackShowsItsOwnPrepaymentOnly() {
        String sponsor = sponsorWithCredit("q127b-again");
        String token = sponsorToken(sponsor);
        autoApprove(false);
        try {
            String publicationId = (String) run(VideoPublications.SAVE, token, draftOf(sponsor, 10))
                .get("publicationId");
            Map<String, Object> first = submit(token, publicationId);
            decide((String) first.get("approvalRequestId"), "REJECT", "Not yet");
            assertThat(publication(publicationId)).containsEntry("status", "DRAFT");
            Map<String, Object> second = submit(sponsorToken(sponsor), publicationId);
            assertThat(second).containsEntry("status", "PENDING_REVIEW");
            // Two prepayments by now: the one given back, and the one of this submission.
            assertThat(prepayments(publicationId)).hasSize(2);
            assertThat(items("qb.sponsor.video-publication", sponsorToken(sponsor), Map.of("params",
                Map.of("publicationId", publicationId)))).singleElement().satisfies(row -> {
                    assertThat(dec(row.get("frozen"))).isEqualByComparingTo("33");
                    assertThat(dec(row.get("released"))).isEqualByComparingTo("0");
                });
            // On, more takers are planned: the top-up reads the prepayment that holds, not the one given back.
            decide((String) second.get("approvalRequestId"), "APPROVE", null);
            assertThat(dec(run(PublicationExposureTopUp.VIDEO_TOP_UP, sponsorToken(sponsor), body("publicationId",
                publicationId, "viewsPlanned", 10, "additional", 5)).get("viewsPlanned"))).isEqualByComparingTo("15");
            assertThat(differences(sponsor)).isEmpty();
        } finally {
            autoApprove(true);
        }
    }

    /** The audience fee's row of qb.sponsor.publication-prepayments, as the Sponsor's page reads it. */
    Map<String, Object> audienceRow(String sponsor, String publicationId) {
        return items("qb.sponsor.publication-prepayments", sponsorToken(sponsor), Map.of("params", Map.of("publicationId", publicationId))).stream()
            .filter(row -> "AUDIENCE".equals(row.get("purpose"))).findFirst().orElseThrow();
    }

    @Test
    void aReviewedVideoPaysItsAudienceFeeFromItsStart() {
        String sponsor = sponsorWithCredit("q127b-audience");
        String token = sponsorToken(sponsor);
        autoApprove(false);
        try {
            Instant submittedAt = clock.instant();
            Map<String, Object> input = draftOf(sponsor, 10);
            input.put("endAt", submittedAt.plus(Duration.ofDays(7)).toString());
            String publicationId = (String) run(VideoPublications.SAVE, token, input).get("publicationId");
            Map<String, Object> gender = new HashMap<>();
            gender.put("key", "gender");
            gender.put("options", List.of("FEMALE"));
            gender.put("min", null);
            gender.put("max", null);
            run("QB_PUBLICATION_AUDIENCE_SAVE", token, body("publicationId", publicationId, "criteria",
                List.of(gender)));
            Map<String, Object> submitted = submit(token, publicationId);
            assertThat(submitted).containsEntry("status", "PENDING_REVIEW");
            // Seven days at 100 a day and the tax are set aside: the review may take no time.
            Map<String, Object> audience = query("SELECT * FROM qb_prepayment WHERE publication_id = ? AND purpose = "
                + "'AUDIENCE'", publicationId).getFirst();
            assertThat(dec(audience.get("amount"))).isEqualByComparingTo(SET_ASIDE);

            // Two days and a bit in review: five days are left when it goes on.
            clock.advance(Duration.ofDays(2).plusHours(1));
            decide((String) submitted.get("approvalRequestId"), "APPROVE", null);
            assertThat(publication(publicationId)).containsEntry("status", "LIVE");
            assertThat(query("SELECT * FROM qb_fee_charge_version WHERE sponsor_id = ? AND kind = 'AUDIENCE'",
                sponsor)).singleElement().satisfies(row -> {
                    assertThat(dec(row.get("amount"))).isEqualByComparingTo("500");
                    assertThat(dec(row.get("total"))).isEqualByComparingTo("550");
                });
            // What the two days of review froze is still set aside, and goes back when the publication ended.
            assertThat(dec(query("SELECT remaining FROM qb_prepayment WHERE publication_id = ? AND purpose = "
                + "'AUDIENCE'", publicationId).getFirst().get("remaining"))).isEqualByComparingTo("220");
            assertThat(differences(sponsor)).isEmpty();
            // What the Sponsor's page reads: 770 set aside, 220 still held, 550 paid - five days, not the seven.
            assertThat(audienceRow(sponsor, publicationId)).containsEntry("status", "OPEN").satisfies(row -> {
                assertThat(dec(row.get("amount"))).isEqualByComparingTo("770");
                assertThat(dec(row.get("remaining"))).isEqualByComparingTo("220");
                assertThat(dec(row.get("charged"))).isEqualByComparingTo("550");
            });

            run(VideoPublications.END, sponsorToken(sponsor), body("publicationId", publicationId));
            clock.advance(Duration.ofHours(1));
            execute("UPDATE jabiz_shedlock SET lock_until = locked_at");
            jobRunner.execute(qbPrepaymentReleaseJob, clock.instant());
            assertThat(query("SELECT status FROM qb_prepayment WHERE publication_id = ? AND purpose = 'AUDIENCE'",
                publicationId).getFirst()).containsEntry("status", "RELEASED");
            // Given back, it holds nothing; what it paid is still the five days, and the two of the review went back.
            assertThat(audienceRow(sponsor, publicationId)).containsEntry("status", "RELEASED").satisfies(row -> {
                assertThat(dec(row.get("remaining"))).isEqualByComparingTo("0");
                assertThat(dec(row.get("charged"))).isEqualByComparingTo("550");
                assertThat(dec(row.get("released"))).isEqualByComparingTo("220");
            });
            assertThat(differences(sponsor)).isEmpty();
        } finally {
            autoApprove(true);
        }
    }

    @Test
    void theSponsorReadsTheTakersWhoWatchedByDay() {
        String sponsor = sponsorWithCredit("q127b-daily");
        String publicationId = liveVideo(sponsor, 100, Map.of());
        watch(publicationId, 2);
        clock.advance(Duration.ofDays(1));
        watch(publicationId, 3);
        Map<String, Object> params = Map.of("publicationId", publicationId, "at", clock.instant().toString());
        // The newest day first; the page's day is marked.
        List<Map<String, Object>> days = items("qb.sponsor.video-views-daily", sponsorToken(sponsor),
            Map.of("params", params));
        assertThat(days).hasSize(2);
        assertThat(dec(days.get(0).get("views"))).isEqualByComparingTo("3");
        assertThat(days.get(0)).containsEntry("today", true);
        assertThat(dec(days.get(1).get("views"))).isEqualByComparingTo("2");
        assertThat(days.get(1)).containsEntry("today", false);
        // Another Sponsor's publication finds nothing.
        assertThat(items("qb.sponsor.video-views-daily", sponsorToken(sponsorWithCredit("q127b-daily-other")),
            Map.of("params", params))).isEmpty();
    }

    @Test
    void aVideoNeedsThePriceItIsChargedAt() {
        // The Sponsor's own operator has no distribution price: nothing can be frozen, as a shared video without an
        // exposure price cannot be bought.
        String sponsor = pricedSponsor("q127b-unpriced");
        grant(sponsor, 10_000, clock.instant().plus(Duration.ofDays(400)));
        String publicationId = (String) run(VideoPublications.SAVE, sponsorToken(sponsor), draftOf(sponsor, 10))
            .get("publicationId");
        assertThat(codes(refused("QB_PUBLICATION_SUBMIT", sponsorToken(sponsor), body("publicationId",
            publicationId), 422))).containsExactly(PublishingCodes.VIDEO_PRICE_MISSING);
    }
}
