package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.quizbuks.wallet.KudosExchanges;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Q119f (S24, docs/quizbuks/plans/impl/Q119f.md section 2): the Sponsor's ledger of their three accounts,
 * {@code qb.sponsor.money-ledger}, with its totals {@code qb.sponsor.money-ledger-summary} and the parts of the most
 * still to pay, {@code qb.sponsor.money-outstanding}; each the caller's own.
 */
class MoneyLedgerIT extends AnalyticsItSupport {

    private static final String LEDGER = "qb.sponsor.money-ledger";
    private static final String SUMMARY = "qb.sponsor.money-ledger-summary";
    private static final String OUTSTANDING = "qb.sponsor.money-outstanding";
    private static boolean switched;

    @BeforeEach
    void switches() {
        if (!switched) {
            setControlledParam(QbParams.KUDOS_SELL_ENABLED, "true");
            switched = true;
        }
    }

    private Map<String, Object> period(Instant from, Instant to, Object... more) {
        Map<String, Object> params = new HashMap<>(Map.of("from", from.toString(), "to", to.toString()));
        for (int i = 0; i < more.length; i += 2) {
            params.put((String) more[i], more[i + 1]);
        }
        return params;
    }

    private List<Map<String, Object>> ledger(String sponsor, Map<String, Object> params) {
        return rows(LEDGER, sponsorToken(sponsor), params);
    }

    private static long n(Map<String, Object> row, String column) {
        return ((Number) row.get(column)).longValue();
    }

    private static List<Map<String, Object>> of(List<Map<String, Object>> rows, String kind, String account) {
        return rows.stream().filter(r -> kind.equals(r.get("kind")) && account.equals(r.get("account"))).toList();
    }

    private void winner(String publicationId) {
        String token = taker(newTaker(unique("t-q119f"), "JP"));
        String attemptId = (String) start(token, publicationId).get("attemptId");
        clock.advance(Duration.ofSeconds(1));
        submit(token, attemptId, answers(true, true));
        deliverEvents();
    }

    @Test
    void aNewSponsorHasNoRowsAndZeroTotals() {
        String sponsor = newSponsor(unique("s-q119f-none"));
        Instant now = clock.instant();
        assertThat(ledger(sponsor, period(now.minus(Duration.ofDays(31)), now.plusSeconds(60)))).isEmpty();
        Map<String, Object> sum = one(SUMMARY, sponsorToken(sponsor), period(now.minus(Duration.ofDays(31)),
            now.plusSeconds(60)));
        for (String column : List.of("incoming", "incomingYen", "rewards", "platformFees", "aiUsage", "walletOpening",
            "walletClosing", "feeOpening", "feeClosing", "aiOpening", "aiClosing")) {
            assertThat(n(sum, column)).as(column).isZero();
        }
        assertThat(rows(OUTSTANDING, sponsorToken(sponsor), Map.of())).isEmpty();
    }

    @Test
    void movesBetweenAccountsAreTwoRowsEachWithItsOwnBalanceAndNotIncome() {
        String sponsor = newSponsor(unique("s-q119f-move"));
        Instant from = clock.instant();
        credit(sponsor, 50_000);
        clock.advance(Duration.ofSeconds(1));
        run(KudosExchanges.SELL, sponsorToken(sponsor), body("amount", 20_000));
        clock.advance(Duration.ofSeconds(1));
        Instant to = clock.instant().plusSeconds(1);

        List<Map<String, Object>> rows = ledger(sponsor, period(from, to));
        Map<String, Object> in = of(rows, "OTHER_IN", "WALLET").getFirst();
        assertThat(n(in, "amount")).isEqualTo(50_000);
        assertThat(n(in, "balance")).isEqualTo(50_000);
        Map<String, Object> out = of(rows, "KUDOS_SELL", "WALLET").getFirst();
        assertThat(n(out, "amount")).isEqualTo(-20_000);
        assertThat(n(out, "balance")).isEqualTo(30_000);
        Map<String, Object> cash = of(rows, "KUDOS_SELL", "FEE").getFirst();
        assertThat(n(cash, "amount")).isEqualTo(20_000);
        assertThat(n(cash, "balance")).isEqualTo(20_000);
        assertThat(rows).as("newest first").first().satisfies(r -> assertThat(r.get("kind")).isEqualTo("KUDOS_SELL"));

        assertThat(ledger(sponsor, period(from, to, "account", "FEE")))
            .extracting(r -> r.get("account")).containsOnly("FEE");
        assertThat(ledger(sponsor, period(from, to, "account", "WALLET"))).hasSize(2);
        assertThat(ledger(sponsor, period(to, to.plusSeconds(60)))).as("another period").isEmpty();

        Map<String, Object> sum = one(SUMMARY, sponsorToken(sponsor), period(from, to));
        assertThat(n(sum, "incoming")).as("the credit only, not the sale").isEqualTo(50_000);
        assertThat(n(sum, "incomingYen")).as("the sale into the fee account is a move, not income").isZero();
        assertThat(n(sum, "walletClosing")).isEqualTo(30_000);
        assertThat(n(sum, "feeClosing")).isEqualTo(20_000);

        // The next period opens with the balances the last one closed with.
        Map<String, Object> next = one(SUMMARY, sponsorToken(sponsor), period(to, to.plusSeconds(60)));
        assertThat(n(next, "walletOpening")).isEqualTo(30_000);
        assertThat(n(next, "feeOpening")).isEqualTo(20_000);
        assertThat(n(next, "incoming")).isZero();

        String other = newSponsor(unique("s-q119f-move-other"));
        assertThat(ledger(other, period(from, to))).as("another sponsor's").isEmpty();
    }

    @Test
    void aPublicationsRewardsOfOneHourAreOneRowAndItsOutstandingIsTodays() {
        String sponsor = newSponsor(unique("s-q119f-rewards"));
        credit(sponsor, 100_000);
        Instant h = nextHour();
        at(h.plus(Duration.ofMinutes(1)));
        String publication = livePublication(sponsor, unique("Q119f rewards"), Map.of("regions", List.of("GLOBAL")));
        Instant from = clock.instant();
        winner(publication);
        winner(publication);
        winner(publication);
        Instant to = clock.instant().plusSeconds(1);

        List<Map<String, Object>> rows = ledger(sponsor, period(from, to));
        List<Map<String, Object>> rewards = of(rows, "REWARD", "WALLET");
        assertThat(rewards).as("one row for the hour").hasSize(1);
        Map<String, Object> reward = rewards.getFirst();
        assertThat(n(reward, "entries")).isEqualTo(3);
        assertThat(n(reward, "takers")).isEqualTo(3);
        assertThat(n(reward, "amount")).isNegative();
        assertThat(reward.get("publicationId")).isEqualTo(publication);
        assertThat(reward.get("userName")).as("a taker's name only when one").isNull();
        long walletNow = ((Number) query("SELECT balance FROM qb_wallet WHERE owner_id = ? AND kind = 'SPONSOR'",
            sponsor).getFirst().get("balance")).longValue();
        assertThat(n(reward, "balance")).as("the balance after the last of them").isEqualTo(walletNow);

        Map<String, Object> sum = one(SUMMARY, sponsorToken(sponsor), period(from, to));
        assertThat(n(sum, "rewards")).isEqualTo(-n(reward, "amount"));
        assertThat(ledger(sponsor, period(from, to, "publicationId", publication)))
            .allSatisfy(r -> assertThat(r.get("publicationId")).isEqualTo(publication));

        // The next hour's reward is a row of its own, with the taker's name and score.
        at(h.plus(Duration.ofMinutes(61)));
        winner(publication);
        List<Map<String, Object>> later = of(ledger(sponsor, period(from, clock.instant().plusSeconds(1))),
            "REWARD", "WALLET");
        assertThat(later).hasSize(2);
        Map<String, Object> single = later.getFirst();
        assertThat(n(single, "entries")).isEqualTo(1);
        assertThat(single.get("userKey")).isNotNull();
        assertThat(single.get("score")).isNotNull();
        assertThat(single.get("tierFrom")).as("the tier the reward came from (board S24: 60 分档)").isNotNull();

        // One taker's rewards: each a row of its own, none of the others'.
        List<Map<String, Object>> one = ledger(sponsor, period(from, clock.instant().plusSeconds(1),
            "userKey", single.get("userKey")));
        assertThat(one).hasSize(1).allSatisfy(r -> {
            assertThat(r.get("userKey")).isEqualTo(single.get("userKey"));
            assertThat(n(r, "entries")).isEqualTo(1);
        });

        long parts = rows(OUTSTANDING, sponsorToken(sponsor), Map.of()).stream()
            .mapToLong(r -> n(r, "outstanding")).sum();
        Map<String, Object> today = one("qb.sponsor.today", sponsorToken(sponsor),
            body("at", clock.instant().toString()));
        assertThat(parts).as("the parts of Today's figure").isEqualTo(n(today, "walletMaxOutstanding"));
    }
}
