package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.fee.AudienceRefundJob;
import com.jabiz.quizbuks.fee.FeeProcesses;
import com.jabiz.quizbuks.fee.Prepayments;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.quizbuks.wallet.QbWallets;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The requester, 2026-12-28 ("改成从实际上线算起"): a quiz publication's audience fee is for the days from the moment
 * it really goes on (approved and started) to its end. The submission still sets aside the whole planned run (the
 * review may take no time); a review that ends after the planned start charges the days that are left, and what the
 * days lost to the review froze goes back, with the rest, to where it came from (gift to its lot, cash to cash) when
 * the publication ended. The price of a day, the counting of days (whole days rounded up, at least one), an end
 * before its time and a pause are as they were.
 *
 * <p>The drafts here start a day after they are made and run seven days at 100 a day: 700 and 70 tax set aside.
 */
class AudienceFeeFromLiveIT extends CreditNoteItSupport {

    static List<Map<String, Object>> audienceCharges(String sponsor) {
        return query("SELECT * FROM qb_fee_charge_version WHERE sponsor_id = ? AND kind = 'AUDIENCE'", sponsor);
    }

    /** The audience fee's row of qb.sponsor.publication-prepayments, as the Sponsor's page reads it. */
    Map<String, Object> audienceRow(String sponsor, String publicationId) {
        return items("qb.sponsor.publication-prepayments", sponsorToken(sponsor), Map.of("params",
            Map.of("publicationId", publicationId))).stream()
            .filter(row -> "AUDIENCE".equals(row.get("purpose"))).findFirst().orElseThrow();
    }

    static BigDecimal dec(Object value) {
        return new BigDecimal(String.valueOf(value));
    }

    /** Submitted for a person's review at {@code clock.instant()}; the approval request. */
    String inReview(String sponsor, String publicationId) {
        Map<String, Object> submitted = submit(sponsorToken(sponsor), publicationId);
        assertThat(submitted).containsEntry("status", "PENDING_REVIEW");
        assertThat(prepayments(publicationId)).singleElement().satisfies(p ->
            assertThat((BigDecimal) p.get("amount")).isEqualByComparingTo(SET_ASIDE));
        return String.valueOf(submitted.get("approvalRequestId"));
    }

    /** Past its end: the minute's job ends it and the daily job's item gives back what its audience fee still holds. */
    void endAndRelease(String sponsor, String publicationId, Instant after) {
        clock.set(after);
        runTick();
        assertThat(status(publicationId)).isEqualTo("ENDED");
        systemRun(Prepayments.RELEASE_ITEM, body("publicationId", publicationId, "sponsorId", sponsor,
            "purpose", "AUDIENCE"));
        assertThat(prepayments(publicationId)).singleElement()
            .satisfies(row -> assertThat(row).containsEntry("status", "RELEASED")
                .containsEntry("release_reason", "ENDED"));
    }

    // ---- on time: as it was ---------------------------------------------------------------------------------

    @Test
    void approvedBeforeItsPlannedStartItPaysTheWholeRun() {
        autoApprove(false);
        try {
            String sponsor = reviewedSponsor("af-on-time");
            String grantId = grant(sponsor, 2_000, clock.instant().plus(Duration.ofDays(90)));
            String publicationId = audienceDraft(sponsor, "AF on time");
            String requestId = inReview(sponsor, publicationId);
            // Approved the same day: it waits for its start, and nothing is charged before.
            decide(requestId, "APPROVE", null);
            assertThat(status(publicationId)).isEqualTo("SCHEDULED");
            assertThat(audienceCharges(sponsor)).isEmpty();
            // The minute's job puts it on some minutes after the planned start: still the seven days.
            goLive(publicationId);
            assertThat(audienceCharges(sponsor)).singleElement().satisfies(charge -> {
                assertThat(dec(charge.get("amount"))).isEqualByComparingTo("700");
                assertThat(dec(charge.get("total"))).isEqualByComparingTo(SET_ASIDE);
            });
            assertThat(prepayments(publicationId)).singleElement().satisfies(p ->
                assertThat((BigDecimal) p.get("remaining")).isEqualByComparingTo("0"));
            assertThat(remainingOf(grantId)).isEqualByComparingTo("1230");
            assertThat(differences(sponsor)).isEmpty();
        } finally {
            autoApprove(true);
        }
    }

    @Test
    void approvedAnHourAfterItsPlannedStartTheDaysLeftAreStillSeven() {
        autoApprove(false);
        try {
            Instant made = clock.instant();
            String sponsor = reviewedSponsor("af-hour");
            grant(sponsor, 2_000, made.plus(Duration.ofDays(90)));
            String publicationId = audienceDraft(sponsor, "AF an hour late");
            String requestId = inReview(sponsor, publicationId);
            // Six days and twenty-three hours are left: seven days, counted as the submission counted them.
            clock.set(made.plus(Duration.ofDays(1)).plus(Duration.ofHours(1)));
            decide(requestId, "APPROVE", null);
            assertThat(status(publicationId)).isEqualTo("LIVE");
            assertThat(audienceCharges(sponsor)).singleElement().satisfies(charge ->
                assertThat(dec(charge.get("total"))).isEqualByComparingTo(SET_ASIDE));
            assertThat(differences(sponsor)).isEmpty();
        } finally {
            autoApprove(true);
        }
    }

    // ---- late: the days left ---------------------------------------------------------------------------------

    /** Approved two days and an hour after the planned start: five days are left (four and twenty-three hours). */
    String approvedTwoDaysLate(String sponsor, String name, Instant made) {
        String publicationId = audienceDraft(sponsor, name);
        String requestId = inReview(sponsor, publicationId);
        clock.set(made.plus(Duration.ofDays(3)).plus(Duration.ofHours(1)));
        decide(requestId, "APPROVE", null);
        assertThat(status(publicationId)).isEqualTo("LIVE");
        assertThat(audienceCharges(sponsor)).singleElement().satisfies(charge -> {
            assertThat(dec(charge.get("amount"))).isEqualByComparingTo("500");
            assertThat(dec(charge.get("total"))).isEqualByComparingTo("550");
        });
        // What the two days of review froze is still set aside until the publication ended.
        assertThat(prepayments(publicationId)).singleElement().satisfies(p ->
            assertThat((BigDecimal) p.get("remaining")).isEqualByComparingTo("220"));
        // What the Sponsor's page reads: 770 set aside, 550 paid (five days, not the seven), 220 still held.
        assertThat(audienceRow(sponsor, publicationId)).containsEntry("status", "OPEN").satisfies(row -> {
            assertThat(dec(row.get("amount"))).isEqualByComparingTo("770");
            assertThat(dec(row.get("charged"))).isEqualByComparingTo("550");
            assertThat(dec(row.get("remaining"))).isEqualByComparingTo("220");
        });
        assertThat(differences(sponsor)).isEmpty();
        return publicationId;
    }

    @Test
    void approvedTwoDaysLateAGiftPaysFiveDaysAndTheTwoGoBackToItsLot() {
        autoApprove(false);
        try {
            Instant made = clock.instant();
            String sponsor = reviewedSponsor("af-gift");
            String grantId = grant(sponsor, 2_000, made.plus(Duration.ofDays(90)));
            String publicationId = approvedTwoDaysLate(sponsor, "AF gift", made);
            assertThat(remainingOf(grantId)).isEqualByComparingTo("1230");

            endAndRelease(sponsor, publicationId, made.plus(Duration.ofDays(9)));
            assertThat(remainingOf(grantId)).isEqualByComparingTo("1450");
            assertThat(audienceRow(sponsor, publicationId)).containsEntry("status", "RELEASED").satisfies(row -> {
                assertThat(dec(row.get("charged"))).isEqualByComparingTo("550");
                assertThat(dec(row.get("released"))).isEqualByComparingTo("220");
                assertThat(dec(row.get("remaining"))).isEqualByComparingTo("0");
            });
            assertThat(ledger("2180", sponsor)).isEqualByComparingTo("0");
            assertThat(differences(sponsor)).isEmpty();
            everyPostingHasItsKind();
        } finally {
            autoApprove(true);
        }
    }

    @Test
    void approvedTwoDaysLateAGiftBookedAsADiscountGoesBackToItsLotToo() {
        autoApprove(false);
        try {
            Instant made = clock.instant();
            String sponsor = reviewedSponsor("af-discount");
            String lotId = discountLot(sponsor, 2_000, made.plus(Duration.ofDays(90)));
            String publicationId = approvedTwoDaysLate(sponsor, "AF discount", made);

            endAndRelease(sponsor, publicationId, made.plus(Duration.ofDays(9)));
            assertThat(remainingOf(lotId)).isEqualByComparingTo("1450");
            assertThat(ledger("2180", sponsor)).isEqualByComparingTo("0");
            assertThat(differences(sponsor)).isEmpty();
            everyPostingHasItsKind();
        } finally {
            autoApprove(true);
        }
    }

    @Test
    void approvedTwoDaysLateCashPaysFiveDaysAndTheTwoGoBackToCash() {
        autoApprove(false);
        try {
            Instant made = clock.instant();
            String sponsor = reviewedSponsor("af-cash");
            cash(sponsor, 1_000);
            String publicationId = approvedTwoDaysLate(sponsor, "AF cash", made);
            assertThat(balance(sponsor, QbWallets.CASH)).isEqualByComparingTo("230");

            endAndRelease(sponsor, publicationId, made.plus(Duration.ofDays(9)));
            assertThat(balance(sponsor, QbWallets.CASH)).isEqualByComparingTo("450");
            assertThat(ledger("2180", sponsor)).isEqualByComparingTo("0");
            assertThat(differences(sponsor)).isEmpty();
            everyPostingHasItsKind();
        } finally {
            autoApprove(true);
        }
    }

    // ---- after the planned end: as it was -------------------------------------------------------------------------

    @Test
    void approvedAfterItsPlannedEndItGoesBackToTheDraftAndPaysNothing() {
        autoApprove(false);
        try {
            Instant made = clock.instant();
            String sponsor = reviewedSponsor("af-over");
            String grantId = grant(sponsor, 2_000, made.plus(Duration.ofDays(90)));
            String publicationId = audienceDraft(sponsor, "AF over");
            String requestId = inReview(sponsor, publicationId);
            clock.set(made.plus(Duration.ofDays(8)).plus(Duration.ofHours(1)));
            decide(requestId, "APPROVE", null);
            assertThat(status(publicationId)).isEqualTo("DRAFT");
            assertThat(prepayments(publicationId)).singleElement().satisfies(p -> assertThat(p)
                .containsEntry("status", "RELEASED").containsEntry("release_reason", "REVIEW_EXPIRED"));
            assertThat(audienceCharges(sponsor)).isEmpty();
            assertThat(remainingOf(grantId)).isEqualByComparingTo("2000");
            assertThat(differences(sponsor)).isEmpty();
        } finally {
            autoApprove(true);
        }
    }

    // ---- ended before its time: the days used are counted from the real start ------------------------------------

    @Test
    void endedEarlyAfterALateStartTheDaysUsedAreCountedFromWhenItWentOn() {
        param(QbParams.AUDIENCE_REFUND_UNUSED_DAYS, "true");
        autoApprove(false);
        try {
            Instant made = clock.instant();
            String sponsor = reviewedSponsor("af-early");
            cash(sponsor, 1_000);
            credit(sponsor, 10_000);
            String publicationId = oneWinnerAudienceDraft(sponsor, "AF early");
            String requestId = inReview(sponsor, publicationId);
            clock.set(made.plus(Duration.ofDays(3)).plus(Duration.ofHours(1)));
            decide(requestId, "APPROVE", null);
            assertThat(status(publicationId)).isEqualTo("LIVE");
            assertThat(audienceCharges(sponsor)).singleElement().satisfies(charge ->
                assertThat(dec(charge.get("amount"))).isEqualByComparingTo("500"));
            // Its one place is won the hour it went on: one day used of the five it paid for.
            clock.advance(Duration.ofHours(1));
            assertThat(play(womanTaker("t-af-early"), publicationId, true, true)).containsEntry("passed", true);
            assertThat(row(publicationId)).containsEntry("status", "ENDED").containsEntry("end_reason", "QUOTA");

            Map<String, Object> ref = body("prepaymentId", String.valueOf(prepayments(publicationId).getFirst()
                .get("prepayment_id")), "publicationId", publicationId, "sponsorId", sponsor, "endedAt",
                clock.instant().toString());
            assertThat(((FeeProcesses.ItemOutput) systemRun(AudienceRefundJob.ITEM, ref)).outcome())
                .isEqualTo("REFUNDED");
            assertThat(notes(sponsor)).singleElement().satisfies(note -> {
                assertThat((BigDecimal) note.get("used_days")).isEqualByComparingTo("1");
                // Four of the five days: 400 and 40 tax.
                assertThat((BigDecimal) note.get("total")).isEqualByComparingTo("440");
            });
            assertThat(differences(sponsor)).isEmpty();
        } finally {
            autoApprove(true);
        }
    }
}
