package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.quizbuks.wallet.WalletCodes;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Staging reset, 2026-12-14: the top-up's four amounts were left proposals, and the Sponsor's top-up dialog showed
 * "Business parameter qb.topup.min has no value in effect at …". A top-up whose limits have no value is refused with
 * 422 {@code QB_TOPUP_UNAVAILABLE} (launch checklist E-6), never with the parameter's name or a time.
 */
class TopUpParamsUnsetIT extends TopUpItSupport {

    private static final List<String> LIMITS = List.of(QbParams.TOPUP_MIN, QbParams.TOPUP_MAX,
        QbParams.TOPUP_NEW_SPONSOR_DAYS, QbParams.TOPUP_NEW_SPONSOR_MAX_TOTAL);

    /** The installation publishes every proposal but the top-up's four limits, which stay unpublished. */
    @Override
    @SuppressWarnings("unchecked")
    protected void publishProposals(Map<String, Object> setupOutput) {
        List<Object> ids = (List<Object>) setupOutput.get("proposals");
        List<String> keys = (List<String>) setupOutput.get("paramsProposed");
        for (int i = 0; i < ids.size(); i++) {
            if (i < keys.size() && LIMITS.contains(keys.get(i))) {
                continue;
            }
            run("CONTROL_CHANGE_PUBLISH", financeAdmin(), body("changeId", ids.get(i)));
        }
    }

    @Test
    void aTopUpWithoutItsLimitsIsUnavailableWithoutNamingTheParameters() {
        String sponsor = newSponsor("s-unset");
        Map<String, Object> refused = refused("QB_TOPUP_START", sponsorToken(sponsor), body("amount", 1000), 422);
        assertThat(codes(refused)).containsExactly(WalletCodes.TOPUP_UNAVAILABLE);
        assertThat(String.valueOf(refused)).doesNotContain("qb.topup", "has no value", "PARAM_NOT_FOUND");
    }
}
