package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.publishing.DigitalDelivery;
import com.jabiz.quizbuks.publishing.RewardMethod;
import com.jabiz.quizbuks.publishing.RewardMethodProcesses;
import com.jabiz.quizbuks.region.RegionCodes;
import com.jabiz.quizbuks.reward.DigitalPrizeProcesses;
import com.jabiz.runtime.test.TestTokens;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;

import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static com.jabiz.quizbuks.it.ForeignVideoIT.HONG_KONG;
import static com.jabiz.quizbuks.it.ForeignVideoIT.JAPAN;
import static com.jabiz.quizbuks.it.ForeignVideoIT.UNKNOWN;
import static org.assertj.core.api.Assertions.assertThat;

/**
 * IP-REGION (docs/quizbuks/plans/impl/IP-REGION.md): a publication that looks at the address is started, and its
 * digital prize opened the first time, only from an address in its regions, whatever the profile says; an unknown
 * address is refused. The addresses are {@link ForeignVideoIT}'s; the publication is for Japan.
 */
@SpringBootTest(properties = {"jabiz.geoip.database=src/test/resources/geoip/test-countries.csv",
    "jabiz.security.trusted-proxies=10.0.0.0/8"})
@Import(ForeignVideoIT.Connection.class)
class AddressRegionsIT extends PlayItSupport {

    private static final String CODE = "https://gift.example/claim?code=ONE";

    @BeforeEach
    void fromJapan() {
        ForeignVideoIT.address = JAPAN;
    }

    @AfterEach
    void backToJapan() {
        ForeignVideoIT.address = JAPAN;
        assertNothingUpdated();
    }

    /** A live quiz for {@code regions} that gives a code, looking at the address when {@code byAddress}. */
    private String giftQuiz(String name, List<String> regions, boolean byAddress) {
        String sponsor = newSponsor(unique("s-ip"));
        String token = sponsorToken(sponsor);
        run(RewardMethodProcesses.SET, TestTokens.bearer(tokens, "ip-admin", QbPermissions.ADMIN_REWARD_METHODS),
            body("userId", sponsor, "methods", List.of(RewardMethod.DIGITAL_PRIZE), "note", "IP-REGION test"));
        Map<String, Object> save = complete(version(token, name + " quiz"), name, clock.instant(),
            clock.instant().plus(Duration.ofDays(7)));
        save.put("regions", regions);
        save.put("regionsByAddress", byAddress);
        save.put("rewardMethod", RewardMethod.DIGITAL_PRIZE);
        save.put("digitalDelivery", DigitalDelivery.SHARED);
        save.put("prizeName", "Gift card");
        save.put("digitalContent", CODE);
        String publicationId = (String) run("QB_PUBLICATION_SAVE", token, save).get("publicationId");
        assertThat(submit(token, publicationId)).containsEntry("status", "LIVE");
        return publicationId;
    }

    private Map<String, Object> page(String token, String publicationId, String addressCountry) {
        Map<String, Object> params = new LinkedHashMap<>();
        params.put("publicationId", publicationId);
        params.put("at", clock.instant().toString());
        params.put("country", "JP");
        if (addressCountry != null) {
            params.put("addressCountry", addressCountry);
        }
        return items("qb.app.publication", token, Map.of("params", params)).getFirst();
    }

    @Test
    void aStartFromOutsideTheRegionsOrFromAnUnknownAddressIsRefusedWhateverTheProfileSays() {
        autoApprove(true);
        String strict = giftQuiz("Strict", List.of("JP"), true);
        String ordinary = giftQuiz("Ordinary", List.of("JP"), false);
        assertThat(card(strict)).containsEntry("regions_by_address", true);
        assertThat(card(ordinary)).containsEntry("regions_by_address", false);
        // The profile says Japan.
        String token = taker(newTaker(unique("t-ip"), "JP"));
        for (String elsewhere : new String[] {HONG_KONG, UNKNOWN}) {
            ForeignVideoIT.address = elsewhere;
            assertThat(codes(refused("QB_ATTEMPT_START", token, body("publicationId", strict), 422)))
                .containsExactly(RegionCodes.ADDRESS);
        }
        // One that does not look at the address goes by the profile, as ever.
        ForeignVideoIT.address = HONG_KONG;
        assertThat(start(token, ordinary)).containsEntry("resumed", false);
        ForeignVideoIT.address = JAPAN;
        assertThat(start(token, strict)).containsEntry("resumed", false);
        // The address is asked besides the profile, not instead of it.
        String abroad = taker(newTaker(unique("t-ip-us"), "US"));
        assertThat(codes(refused("QB_ATTEMPT_START", abroad, body("publicationId", strict), 422)))
            .doesNotContain(RegionCodes.ADDRESS).isNotEmpty();
    }

    @Test
    void thePageSaysSoBeforeTheStart() {
        autoApprove(true);
        String strict = giftQuiz("Strict page", List.of("JP"), true);
        String ordinary = giftQuiz("Ordinary page", List.of("JP"), false);
        String token = taker(newTaker(unique("t-ip-page"), "JP"));
        assertThat(page(token, strict, "JP")).containsEntry("addressBlocked", false).containsEntry("canStart", true);
        assertThat(page(token, strict, "HK")).containsEntry("addressBlocked", true).containsEntry("canStart", false);
        assertThat(page(token, strict, "ZZ")).containsEntry("addressBlocked", true).containsEntry("canStart", false);
        assertThat(page(token, strict, null)).containsEntry("addressBlocked", false);
        assertThat(page(token, ordinary, "HK")).containsEntry("addressBlocked", false).containsEntry("canStart", true);
    }

    @Test
    void theCodeIsFirstOpenedInTheRegionsOnly() {
        autoApprove(true);
        String strict = giftQuiz("Strict prize", List.of("JP"), true);
        String token = taker(newTaker(unique("t-ip-prize"), "JP"));
        String attemptId = (String) start(token, strict).get("attemptId");
        clock.advance(Duration.ofSeconds(1));
        submit(token, attemptId, answers(true, true));
        Map<String, Object> prize = body("digitalPrizeId", String.valueOf(latest("qb_digital_prize_version",
            "digital_prize_id", "attempt_id = '" + attemptId + "'").getFirst().get("digital_prize_id")));
        for (String elsewhere : new String[] {HONG_KONG, UNKNOWN}) {
            ForeignVideoIT.address = elsewhere;
            Map<String, Object> refusal = refused(DigitalPrizeProcesses.OPEN, token, prize, 422);
            assertThat(codes(refusal)).containsExactly(RegionCodes.PRIZE_ADDRESS);
            assertThat(refusal.toString()).doesNotContain("gift.example");
        }
        ForeignVideoIT.address = JAPAN;
        assertThat(run(DigitalPrizeProcesses.OPEN, token, prize)).containsEntry("prizeContent", CODE);
        // Seen once, it is read again anywhere.
        ForeignVideoIT.address = HONG_KONG;
        assertThat(run(DigitalPrizeProcesses.OPEN, token, prize)).containsEntry("prizeContent", CODE);
    }

    @Test
    void theSettingIsKeptOnlyWithRegionsThatLeaveSomebodyOutAndIsCopied() {
        autoApprove(true);
        String everyone = giftQuiz("Everyone", List.of("GLOBAL"), true);
        assertThat(card(everyone)).containsEntry("regions_by_address", false);
        ForeignVideoIT.address = UNKNOWN;
        assertThat(start(taker(newTaker(unique("t-ip-all"), "JP")), everyone)).containsEntry("resumed", false);
        ForeignVideoIT.address = JAPAN;
        String strict = giftQuiz("Strict copied", List.of("JP"), true);
        String sponsor = String.valueOf(card(strict).get("publisher_id"));
        Object copy = run("QB_PUBLICATION_COPY", sponsorToken(sponsor), body("publicationId", strict))
            .get("publicationId");
        assertThat(latest("qb_publication_version", "publication_id", "publication_id = '" + copy + "'").getFirst())
            .containsEntry("regions_by_address", true);
    }
}
