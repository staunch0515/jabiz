package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.publishing.RewardMethod;
import com.jabiz.quizbuks.reward.CashRewardProcesses;
import com.jabiz.quizbuks.reward.RedemptionProcesses;
import com.jabiz.runtime.test.TestTokens;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The Sponsor console's 领奖 page (Q119e, boards S15–17): one queue of what waits on the sponsor (in-store claims,
 * cash rewards owed, digital prizes owed by hand; disputes apart), its counts, what was done since a time and how,
 * and the prizes still to be won. The digital rows are covered by {@link DigitalPrizeIT}'s dispute.
 */
class PrizeQueueIT extends PlayItSupport {

    private String methodsAdmin() {
        return TestTokens.bearer(tokens, "q119e-admin", QbPermissions.ADMIN_REWARD_METHODS,
            QbPermissions.ADMIN_USERS_READ, QbPermissions.ADMIN_PUBLICATION_READ);
    }

    private void allow(String sponsor, String... methods) {
        run(com.jabiz.quizbuks.publishing.RewardMethodProcesses.SET, methodsAdmin(), body("userId", sponsor, "methods",
            List.of(methods), "note", "Q119e test"));
    }

    private List<Map<String, Object>> rows(String template, String token, Map<String, Object> params) {
        Map<String, Object> given = new java.util.LinkedHashMap<>(params);
        // S-5: the counts of claims that wait read them at the client's now.
        if (AT_TEMPLATES.contains(template)) {
            given.putIfAbsent("at", clock.instant().toString());
        }
        return items(template, token, Map.of("params", given, "limit", 200));
    }

    private static final java.util.Set<String> AT_TEMPLATES = java.util.Set.of("qb.sponsor.prize-queue",
        "qb.sponsor.prize-queue-counts", "qb.sponsor.publication-prizes", "qb.sponsor.todo", "qb.sponsor.today");

    private String publication(String sponsor, String name, String method) {
        Map<String, Object> overrides = new java.util.LinkedHashMap<>();
        overrides.put("regions", List.of("GLOBAL"));
        overrides.put("rewardMethod", method);
        if (RewardMethod.OFFLINE_REDEEM.equals(method)) {
            overrides.put("redeemDescription", "A coffee at our counter");
            overrides.put("prizeName", "Coffee");
        }
        return livePublication(sponsor, name, overrides);
    }

    /** A taker who passed: their token and the attempt. */
    private record Winner(String token, String attemptId) {}

    private Winner winner(String name, String publicationId) {
        String token = taker(newTaker(name, "JP"));
        String attemptId = (String) start(token, publicationId).get("attemptId");
        clock.advance(Duration.ofSeconds(1));
        submit(token, attemptId, answers(true, true));
        deliverEvents();
        return new Winner(token, attemptId);
    }

    @SuppressWarnings("unchecked")
    private static String prizeOf(Map<String, Object> checked) {
        return (String) ((List<Map<String, Object>>) checked.get("prizes")).getFirst().get("redemptionId");
    }

    private static int number(Map<String, Object> row, String key) {
        return ((Number) row.get(key)).intValue();
    }

    @Test
    void theQueueHoldsWhatWaitsOnTheSponsorAndTheDoneListSaysHowEachWent() {
        String sponsor = newSponsor("s-q119e-prizes");
        allow(sponsor, RewardMethod.PLATFORM, RewardMethod.OFFLINE_REDEEM, RewardMethod.SPONSOR_CASH);
        String token = sponsorToken(sponsor);
        Instant since = clock.instant();
        String store = publication(sponsor, "Coffee week", RewardMethod.OFFLINE_REDEEM);
        String cash = publication(sponsor, "Cash quiz", RewardMethod.SPONSOR_CASH);
        Winner mei = winner("t-q119e-mei", cash);
        Winner aki = winner("t-q119e-aki", store);
        Winner ren = winner("t-q119e-ren", store);

        // Aki scans the printed code: a claim waits for the sponsor; Mei's cash is owed.
        String printed = (String) run(RedemptionProcesses.ISSUE, token, body("kind", "PRINTED")).get("redeemKey");
        String akiPrize = prizeOf(run(RedemptionProcesses.CHECK, aki.token(), body("scannedKey", printed)));
        run(RedemptionProcesses.CLAIM, aki.token(), body("scannedKey", printed, "redemptionId", akiPrize));
        List<Map<String, Object>> queue = rows("qb.sponsor.prize-queue", token, Map.of());
        assertThat(queue).extracting(row -> row.get("kind")).containsExactly("CASH", "STORE");
        assertThat(queue.getLast()).containsEntry("itemId", akiPrize).containsEntry("status", "CLAIMED")
            .containsEntry("publicationName", "Coffee week").containsEntry("description", "Coffee")
            .containsEntry("passed", true).containsEntry("disputed", false);
        assertThat(queue.getLast().get("deadline")).isNotNull();
        assertThat(queue.getFirst()).containsEntry("status", "DUE").containsEntry("publicationName", "Cash quiz");
        assertThat(number(queue.getFirst(), "amount")).isEqualTo(100);
        assertThat(rows("qb.sponsor.prize-queue", token, Map.of("filter", "STORE"))).singleElement()
            .satisfies(row -> assertThat(row).containsEntry("itemId", akiPrize));
        assertThat(rows("qb.sponsor.prize-queue", token, Map.of("filter", "CASH"))).singleElement()
            .satisfies(row -> assertThat(row).containsEntry("kind", "CASH"));
        assertThat(rows("qb.sponsor.prize-queue", token, Map.of("filter", "DISPUTE"))).isEmpty();
        assertThat(rows("qb.sponsor.prize-queue-counts", token, Map.of())).singleElement().satisfies(row -> {
            assertThat(number(row, "waiting")).isEqualTo(2);
            assertThat(number(row, "store")).isEqualTo(1);
            assertThat(number(row, "cash")).isEqualTo(1);
            assertThat(number(row, "digital")).isZero();
            assertThat(number(row, "disputes")).isZero();
        });
        // Q119s (S12 「N 份已领 · N 份等你确认」): the store publication's prizes, per publication: none handed over yet,
        // Aki's claim waiting; the cash publication has none; another sponsor reads 0 / 0.
        assertThat(rows("qb.sponsor.publication-prizes", token, Map.of("publicationId", store))).singleElement()
            .satisfies(row -> {
                assertThat(number(row, "collected")).isZero();
                assertThat(number(row, "waiting")).isEqualTo(1);
            });
        assertThat(rows("qb.sponsor.publication-prizes", token, Map.of("publicationId", cash))).singleElement()
            .satisfies(row -> assertThat(number(row, "waiting") + number(row, "collected")).isZero());
        // Another sponsor sees none of it.
        String other = sponsorToken(sponsorB());
        assertThat(rows("qb.sponsor.prize-queue", other, Map.of())).extracting(row -> row.get("publicationId"))
            .doesNotContain(store, cash);
        assertThat(rows("qb.sponsor.prizes-done", other, Map.of("since", since.toString())))
            .extracting(row -> row.get("publicationId")).doesNotContain(store, cash);

        // Ren scans the counter's rotating code (handed over at once); the sponsor confirms Aki's and pays Mei.
        String rotating = (String) run(RedemptionProcesses.ISSUE, token, body("kind", "ROTATING")).get("redeemKey");
        String renPrize = prizeOf(run(RedemptionProcesses.CHECK, ren.token(), body("scannedKey", rotating)));
        run(RedemptionProcesses.CLAIM, ren.token(), body("scannedKey", rotating, "redemptionId", renPrize));
        run(RedemptionProcesses.CONFIRM, token, body("redemptionId", akiPrize));
        String cashRewardId = (String) rows("qb.sponsor.prize-queue", token, Map.of("filter", "CASH")).getFirst()
            .get("itemId");
        run(CashRewardProcesses.MARK_PAID, token, body("cashRewardId", cashRewardId));
        assertThat(rows("qb.sponsor.prize-queue", token, Map.of())).isEmpty();
        assertThat(rows("qb.sponsor.prize-queue-counts", token, Map.of())).singleElement()
            .satisfies(row -> assertThat(number(row, "waiting")).isZero());
        // Both handed over (one confirmed, one scanned): two collected, none waiting; not another sponsor's to read.
        assertThat(rows("qb.sponsor.publication-prizes", token, Map.of("publicationId", store))).singleElement()
            .satisfies(row -> {
                assertThat(number(row, "collected")).isEqualTo(2);
                assertThat(number(row, "waiting")).isZero();
            });
        assertThat(rows("qb.sponsor.publication-prizes", other, Map.of("publicationId", store))).singleElement()
            .satisfies(row -> assertThat(number(row, "waiting") + number(row, "collected")).isZero());

        List<Map<String, Object>> done = rows("qb.sponsor.prizes-done", token, Map.of("since", since.toString()));
        assertThat(done).extracting(row -> row.get("itemId"), row -> row.get("how")).containsExactlyInAnyOrder(
            org.assertj.core.groups.Tuple.tuple(renPrize, "SCANNED"),
            org.assertj.core.groups.Tuple.tuple(akiPrize, "SELF"),
            org.assertj.core.groups.Tuple.tuple(cashRewardId, "PAID"));
        // P24: a store prize is named by the publication's prize name, as board S15 does (「古树普洱试饮装 1 份」).
        assertThat(done).filteredOn(row -> "STORE".equals(row.get("kind"))).extracting(row -> row.get("description"))
            .containsOnly("Coffee");
        // By who handed it over (Q119g S34 看交付记录): the sponsor's own confirmation only; a scanned one and cash are
        // nobody's at the counter; someone who handed nothing over has none.
        assertThat(rows("qb.sponsor.prizes-done", token, Map.of("since", since.toString(), "handledBy", "SELF")))
            .extracting(row -> row.get("itemId")).containsExactly(akiPrize);
        assertThat(rows("qb.sponsor.prizes-done", token, Map.of("since", since.toString(), "handledBy", "no-such-user")))
            .isEmpty();
        assertThat(rows("qb.sponsor.prizes-done", token, Map.of("since", since.toString(), "q", "Cash")))
            .singleElement().satisfies(row -> assertThat(row).containsEntry("kind", "CASH"));
        assertThat(rows("qb.sponsor.prizes-done", token, Map.of("since", clock.instant().plusSeconds(1).toString())))
            .isEmpty();

        // The stock: the store publication's prizes, two of its most won; a cash publication has none.
        // An invited publication's prize is named by its prize name on the invitation lists (board S19b, Q123e), its
        // description standing in on a publication from before the name.
        String invited = livePublication(sponsor, "Members only", Map.of("audience", "INVITED", "regions", List.of(),
            "rewardMethod", RewardMethod.OFFLINE_REDEEM, "prizeName", "Gift box",
            "redeemDescription", "Show the invitation at the counter for a gift box"));
        assertThat(rows("qb.sponsor.invited-publications", token, Map.of())).singleElement().satisfies(row ->
            assertThat(row).containsEntry("publicationId", invited).containsEntry("prizeName", "Gift box")
                .containsEntry("prize", "Show the invitation at the counter for a gift box"));
        assertThat(rows("qb.sponsor.prize-stock", token, Map.of())).extracting(row -> row.get("publicationId"))
            .containsExactlyInAnyOrder(store, invited);
        assertThat(rows("qb.sponsor.prize-stock", token, Map.of())).filteredOn(row -> invited.equals(row.get("publicationId")))
            .singleElement().satisfies(row -> assertThat(row).containsEntry("prizeName", "Gift box")
                .containsEntry("prize", "Show the invitation at the counter for a gift box"));
        assertThat(rows("qb.sponsor.prize-stock", token, Map.of())).filteredOn(row -> store.equals(row.get("publicationId")))
            .singleElement().satisfies(row -> {
            assertThat(row).containsEntry("publicationId", store).containsEntry("prize", "A coffee at our counter");
            // Walk B S15-1: the name first (the description only stands in for a publication without one).
            assertThat(row).containsEntry("prizeName", "Coffee");
            assertThat(number(row, "winners")).isEqualTo(2);
            assertThat(number(row, "maxWinners")).isEqualTo(1000);
        });
    }

    /**
     * S-5 (walk 12-07: 今天 said three Takers wait at the counter while 领奖 drew the same three as 已过期): a claim past
     * its time to confirm waits nowhere, by one condition in every count, before the job takes it back.
     */
    @Test
    void aClaimPastItsTimeToConfirmWaitsOnNoPage() {
        String sponsor = newSponsor("s-s5-lapsed");
        allow(sponsor, RewardMethod.OFFLINE_REDEEM);
        String token = sponsorToken(sponsor);
        String store = publication(sponsor, "Tea at the counter", RewardMethod.OFFLINE_REDEEM);
        Winner aki = winner("t-s5-aki", store);
        String printed = (String) run(RedemptionProcesses.ISSUE, token, body("kind", "PRINTED")).get("redeemKey");
        String akiPrize = prizeOf(run(RedemptionProcesses.CHECK, aki.token(), body("scannedKey", printed)));
        run(RedemptionProcesses.CLAIM, aki.token(), body("scannedKey", printed, "redemptionId", akiPrize));

        assertThat(waitingEverywhere(token, store)).containsOnly(1);
        clock.advance(com.jabiz.quizbuks.reward.QbRewards.PRINTED_CLAIM_LIFE.plusSeconds(1));
        assertThat(waitingEverywhere(token, store)).containsOnly(0);
    }

    /** The claims waiting, as 今天 (todo, today), the 领奖 queue and its chip, and S12's tile count them. */
    private List<Integer> waitingEverywhere(String token, String publicationId) {
        Map<String, Object> todo = rows("qb.sponsor.todo", token, Map.of()).getFirst();
        Map<String, Object> today = rows("qb.sponsor.today", token, Map.of()).getFirst();
        int todayClaims = today.get("claimsOldestAt") == null ? 0 : number(today, "claimsPublications");
        return List.of(number(todo, "claimsToConfirm"), todayClaims,
            number(rows("qb.sponsor.prize-queue-counts", token, Map.of()).getFirst(), "store"),
            rows("qb.sponsor.prize-queue", token, Map.of("filter", "STORE")).size(),
            number(rows("qb.sponsor.publication-prizes", token, Map.of("publicationId", publicationId)).getFirst(),
                "waiting"));
    }
}
