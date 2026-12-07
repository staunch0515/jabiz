package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.setup.QbParams;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Where each reward paid by the platform stands (T1, board ⑯c; template {@code qb.app.platform-reward-states}): held
 * back with the day it is free, held by a dispute without a day, free to transfer, or transferred, by the rule the
 * transfers and the wallet use (Q10b).
 */
class PlatformRewardStatesIT extends PayoutItSupport {

    private Map<String, Map<String, Object>> states(String taker, List<String> attempts) {
        List<Map<String, Object>> rows = items("qb.app.platform-reward-states", taker(taker),
            Map.of("params", Map.of("at", now().toString(), "attempts", attempts)));
        return rows.stream().collect(Collectors.toMap(row -> String.valueOf(row.get("attemptId")), Function.identity()));
    }

    private String paidTopUp(String sponsor) {
        String topUpId = openTopUp(sponsor, 5000);
        deliver(event(eventId(), "checkout.session.completed", completed(topUpId)));
        return topUpId;
    }

    private String rewarded(String taker, String publicationId) {
        Map<String, Object> out = play(taker, publicationId, true, true);
        assertThat(out).containsEntry("rewardStatus", "PAID");
        deliverEvents();
        return (String) out.get("attemptId");
    }

    @Test
    void heldFreeAndTransferredRewardByReward() {
        param(QbParams.TRANSFER_FEE, "0");
        param(QbParams.TRANSFER_REVIEW_ABOVE, "50000");
        param(QbParams.TRANSFER_THRESHOLD, "100");
        param(QbParams.TRANSFER_HOLD_DAYS, "7");
        transfersOn();
        String sponsor = newSponsor("s-states");
        paidTopUp(sponsor);
        String taker = payee("t-states");
        enabledPayee(taker);

        // The first reward, transferred after its hold.
        String first = rewarded(taker, livePublication(sponsor, "States first"));
        advance(Duration.ofDays(8));
        runTransfers();
        assertThat(transfersOf(taker)).hasSize(1);
        runJobs();
        param(QbParams.TRANSFER_ENABLED, "false");

        // The second, past its hold and still here; the third, within it.
        String second = rewarded(taker, livePublication(sponsor, "States second"));
        advance(Duration.ofDays(8));
        Instant thirdPaid = now();
        String third = rewarded(taker, livePublication(sponsor, "States third"));

        Map<String, Map<String, Object>> states = states(taker, List.of(first, second, third));
        assertThat(states).hasSize(3);
        assertThat(states.get(first)).containsEntry("state", "TRANSFERRED");
        assertThat(states.get(first).get("freeFrom")).isNull();
        assertThat(states.get(second)).containsEntry("state", "TRANSFERABLE");
        assertThat(states.get(third)).containsEntry("state", "HELD");
        assertThat(Instant.parse(String.valueOf(states.get(third).get("freeFrom"))))
            .isBetween(thirdPaid.plus(Duration.ofDays(7)), thirdPaid.plus(Duration.ofDays(7)).plus(Duration.ofMinutes(5)));
        assertThat(money(states.get(second).get("amount"))).isEqualByComparingTo("100");

        // Only the attempts asked for, and only the caller's.
        assertThat(states(taker, List.of(second))).containsOnlyKeys(second);
        String other = payee("t-states-other");
        assertThat(states(other, List.of(first, second, third))).isEmpty();
    }

    @Test
    void aDisputedSponsorsRewardIsHeldWithoutADay() {
        param(QbParams.TRANSFER_HOLD_DAYS, "7");
        String sponsor = newSponsor("s-states-disputed");
        String topUpId = paidTopUp(sponsor);
        String taker = payee("t-states-disputed");
        String attempt = rewarded(taker, livePublication(sponsor, "States disputed"));
        Map<String, Object> dispute = new LinkedHashMap<>();
        dispute.put("id", "dp_states");
        dispute.put("object", "dispute");
        dispute.put("charge", "ch_" + topUpId.replace("-", ""));
        dispute.put("payment_intent", paymentOf(topUpId));
        dispute.put("amount", topUp(topUpId).get("amount"));
        dispute.put("currency", "jpy");
        dispute.put("status", "needs_response");
        dispute.put("livemode", false);
        deliver(event(eventId(), "charge.dispute.created", dispute));
        advance(Duration.ofDays(8));

        Map<String, Object> state = states(taker, List.of(attempt)).get(attempt);
        assertThat(state).containsEntry("state", "HELD");
        assertThat(state.get("freeFrom")).isNull();
    }
}
