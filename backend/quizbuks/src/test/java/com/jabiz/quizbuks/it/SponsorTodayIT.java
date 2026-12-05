package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.publishing.RewardMethod;
import com.jabiz.quizbuks.publishing.RewardMethodProcesses;
import com.jabiz.quizbuks.reward.RedemptionProcesses;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.runtime.test.TestTokens;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * What the Sponsor's "Today" says beyond the to-do counts (S1, docs/quizbuks/plans/impl/S1.md section 3, template
 * {@code qb.sponsor.today}): the claims at the counter, the Kudos wallet's runway and its warning, and the counts of
 * the publications by state; each the caller's own.
 */
class SponsorTodayIT extends AnalyticsItSupport {

    private static final String TODAY = "qb.sponsor.today";

    private Map<String, Object> today(String sponsor) {
        return one(TODAY, sponsorToken(sponsor), body("at", clock.instant().toString()));
    }

    private static long n(Map<String, Object> row, String column) {
        return ((Number) row.get(column)).longValue();
    }

    private String winner(String publicationId) {
        String taker = newTaker(unique("t-s1"), "JP");
        String token = taker(taker);
        String attemptId = (String) start(token, publicationId).get("attemptId");
        clock.advance(Duration.ofSeconds(1));
        submit(token, attemptId, answers(true, true));
        deliverEvents();
        return token;
    }

    @Test
    void aNewSponsorHasNothing() {
        Map<String, Object> row = today(newSponsor(unique("s-s1-none")));
        assertThat(row.get("claimsOldestAt")).isNull();
        assertThat(n(row, "claimsPublications")).isZero();
        assertThat(row.get("claimsPublicationName")).isNull();
        assertThat(n(row, "walletAvailable")).isZero();
        assertThat(n(row, "walletMaxOutstanding")).isZero();
        assertThat(n(row, "walletDailySpend")).isZero();
        assertThat(row.get("walletRunwayDays")).as("no spending: no runway").isNull();
        assertThat(n(row, "walletRunway")).isZero();
        for (String column : List.of("inReview", "scheduled", "drafts", "ended", "everSubmitted")) {
            assertThat(n(row, column)).as(column).isZero();
        }
    }

    @Test
    void theCountsAreTheCallersAndADraftIsNotASubmission() {
        String sponsor = newSponsor(unique("s-s1-counts"));
        String other = newSponsor(unique("s-s1-counts-other"));
        String token = sponsorToken(sponsor);
        draft(token, version(token, "S1 draft quiz"), "S1 draft");
        Map<String, Object> row = today(sponsor);
        assertThat(n(row, "drafts")).isEqualTo(1);
        assertThat(n(row, "everSubmitted")).as("a draft only").isZero();

        credit(sponsor, 100_000);
        livePublication(sponsor, "S1 live", Map.of("regions", List.of("GLOBAL")));
        row = today(sponsor);
        assertThat(n(row, "drafts")).isEqualTo(1);
        assertThat(n(row, "everSubmitted")).isEqualTo(1);
        assertThat(n(row, "inReview") + n(row, "scheduled") + n(row, "ended")).as("the live one is none of these")
            .isZero();
        assertThat(n(today(other), "drafts")).as("another sponsor's").isZero();
        assertThat(n(today(other), "everSubmitted")).isZero();
    }

    @Test
    void theWalletLastsAtTheLastSevenDaysPaceAndWarnsWithinTheNoticeDays() {
        String run = UUID.randomUUID().toString().substring(0, 8);
        String sponsor = newSponsor("s-s1-wallet-" + run);
        credit(sponsor, 100_000);
        Instant h = nextHour();
        at(h.plus(Duration.ofMinutes(1)));
        String publication = livePublication(sponsor, "S1 wallet " + run, Map.of("regions", List.of("GLOBAL")));
        Map<String, Object> before = today(sponsor);
        assertThat(n(before, "walletAvailable")).isPositive();
        assertThat(n(before, "walletMaxOutstanding")).as("its budget cap, nothing spent").isEqualTo(10_000);
        assertThat(before.get("walletRunwayDays")).isNull();
        assertThat(n(before, "walletRunway")).as("enough for all it may pay, no pace").isZero();

        // Seven winners of the full score (100 each): 700 in the last seven days, 100 a day.
        for (int i = 0; i < 7; i++) {
            winner(publication);
        }
        runAnalytics(h.plus(Duration.ofMinutes(30)));
        Map<String, Object> row = today(sponsor);
        assertThat(n(row, "walletDailySpend")).isEqualTo(100);
        assertThat(n(row, "walletMaxOutstanding")).isEqualTo(10_000 - 700);
        long available = n(row, "walletAvailable");
        assertThat(n(row, "walletRunwayDays")).isEqualTo(available / 100);
        assertThat(n(row, "walletRunway")).as("lasts far beyond the notice").isZero();

        // The notice days at least what it lasts: the warning.
        setParam(QbParams.SPONSOR_WALLET_RUNWAY_DAYS, String.valueOf(available / 100));
        assertThat(n(today(sponsor), "walletRunway")).isEqualTo(1);
        setParam(QbParams.SPONSOR_WALLET_RUNWAY_DAYS, "7");
        assertThat(n(today(sponsor), "walletRunway")).isZero();

        // Eight days on, the pace's window has passed the spending.
        at(clock.instant().plus(Duration.ofDays(8)));
        Map<String, Object> later = today(sponsor);
        assertThat(n(later, "walletDailySpend")).isZero();
        assertThat(later.get("walletRunwayDays")).isNull();
    }

    @Test
    void theWarningIsOnWhenTheRunningMayPayMoreThanIsAvailable() {
        String sponsor = newSponsor(unique("s-s1-short"));
        credit(sponsor, 1_000);
        livePublication(sponsor, "S1 short", Map.of("regions", List.of("GLOBAL")));
        Map<String, Object> row = today(sponsor);
        assertThat(n(row, "walletMaxOutstanding")).isGreaterThan(n(row, "walletAvailable"));
        assertThat(n(row, "walletRunway")).isEqualTo(1);
    }

    @Test
    void theClaimsAtTheCounterAreTheSponsorsWithTheOldestAndTheName() {
        String sponsor = newSponsor(unique("s-s1-claims"));
        run(RewardMethodProcesses.SET, TestTokens.bearer(tokens, "s1-admin", QbPermissions.ADMIN_REWARD_METHODS,
            QbPermissions.ADMIN_USERS_READ, QbPermissions.ADMIN_PUBLICATION_READ), body("userId", sponsor, "methods",
            List.of(RewardMethod.PLATFORM, RewardMethod.OFFLINE_REDEEM), "note", "S1"));
        credit(sponsor, 100);
        String token = sponsorToken(sponsor);
        String prize = livePublication(sponsor, "S1 coffee", Map.of("regions", List.of("GLOBAL"), "rewardMethod",
            RewardMethod.OFFLINE_REDEEM, "redeemDescription", "A coffee"));
        String taker = winner(prize);
        String printed = (String) run(RedemptionProcesses.ISSUE, token, body("kind", "PRINTED")).get("redeemKey");
        @SuppressWarnings("unchecked")
        String redemptionId = (String) ((List<Map<String, Object>>) run(RedemptionProcesses.CHECK, taker,
            body("scannedKey", printed)).get("prizes")).getFirst().get("redemptionId");
        assertThat(today(sponsor).get("claimsOldestAt")).isNull();
        Instant claimedAt = clock.instant();
        run(RedemptionProcesses.CLAIM, taker, body("scannedKey", printed, "redemptionId", redemptionId));

        Map<String, Object> row = today(sponsor);
        assertThat(Instant.parse(String.valueOf(row.get("claimsOldestAt")))).isEqualTo(claimedAt);
        assertThat(n(row, "claimsPublications")).isEqualTo(1);
        assertThat(row.get("claimsPublicationName")).isEqualTo("S1 coffee");
    }
}
