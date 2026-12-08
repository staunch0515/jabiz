package com.jabiz.quizbuks.identity;

import com.jabiz.security.erasure.ErasureLoad;
import com.jabiz.security.erasure.ErasureNotice;
import com.jabiz.security.erasure.ErasureSubject;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;

/** Q71: what a taker is told before asking for the deletion of their account (they inform, never refuse). */
class TakerErasureTest {

    /** F-M15 a: the loads count the open ones (their statuses: the loads' test below). */
    private static List<ErasureNotice> notices(long withdrawals, long cash, long vouchers) {
        return notices(withdrawals, cash, vouchers, 0);
    }

    private static List<ErasureNotice> notices(long withdrawals, long cash, long vouchers, long balance) {
        return TakerErasure.notices(new ErasureSubject("u1", Map.of(), Map.of(TakerErasure.TRANSFERS, withdrawals,
            TakerErasure.CASH, cash, TakerErasure.REDEMPTIONS, vouchers),
            Map.of(TakerErasure.BALANCE, BigDecimal.valueOf(balance))));
    }

    @Test
    void tellOfWithdrawalsUnderWayAndRewardsNotYetReceived() {
        List<ErasureNotice> notices = notices(2, 1, 1);
        assertThat(notices).extracting(ErasureNotice::code)
            .containsExactly(TakerErasure.NOTICE_WITHDRAWAL, TakerErasure.NOTICE_REWARDS);
        assertThat(notices.get(0).params()).containsEntry("count", 2L);
        assertThat(notices.get(1).params()).containsEntry("count", 2L);
    }

    /** Walk 12-08, board ㉖b: "你还有 120 平台支付学分和 1 份待领的奖品。删除后就不能再转出或领取。", only the parts that apply. */
    @Test
    void theKudosLeftAndThePrizesAreOneLineAndOnlyWhatApplies() {
        List<ErasureNotice> both = notices(0, 0, 1, 120);
        assertThat(both).extracting(ErasureNotice::code).containsExactly(TakerErasure.NOTICE_BALANCE_REWARDS);
        assertThat(both.getFirst().params()).containsEntry("balance", "120").containsEntry("count", 1L);
        assertThat(notices(0, 0, 0, 120)).extracting(ErasureNotice::code).containsExactly(TakerErasure.NOTICE_BALANCE);
        assertThat(notices(0, 1, 0, 0)).extracting(ErasureNotice::code).containsExactly(TakerErasure.NOTICE_REWARDS);
        assertThat(notices(1, 1, 0, 50)).extracting(ErasureNotice::code)
            .containsExactly(TakerErasure.NOTICE_WITHDRAWAL, TakerErasure.NOTICE_BALANCE_REWARDS);
    }

    @Test
    void sayNothingWhenNothingIsOpen() {
        assertThat(notices(0, 0, 0)).isEmpty();
    }

    @Test
    void theLoadsCountOnlyTheOpenOnes() {
        Map<String, ErasureLoad> loads = new TakerErasure().qbTakerPersonalData().loads().stream()
            .collect(Collectors.toMap(ErasureLoad::name, load -> load));
        assertThat(loads.values()).allSatisfy(load -> assertThat(load.kind()).isNotEqualTo(ErasureLoad.Kind.ROWS));
        assertThat(loads.get(TakerErasure.BALANCE).kind()).isEqualTo(ErasureLoad.Kind.SUM);
        assertThat(statuses(loads.get(TakerErasure.TRANSFERS))).isEqualTo(TakerErasure.OPEN_TRANSFERS);
        assertThat(statuses(loads.get(TakerErasure.CASH))).isEqualTo(TakerErasure.OPEN_CASH);
        assertThat(statuses(loads.get(TakerErasure.REDEMPTIONS))).isEqualTo(TakerErasure.OPEN_REDEMPTIONS);
    }

    static Set<Object> statuses(ErasureLoad load) {
        return load.conditions().stream().filter(condition -> condition.field().equals("status"))
            .flatMap(condition -> condition.values().stream()).collect(Collectors.toSet());
    }
}
