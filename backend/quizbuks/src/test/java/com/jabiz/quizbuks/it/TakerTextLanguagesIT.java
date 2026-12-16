package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.content.ContentLanguages;
import com.jabiz.quizbuks.page.SponsorPageProcesses;
import com.jabiz.quizbuks.referral.ReferralProcesses;
import com.jabiz.quizbuks.reward.DigitalPrizeProcesses;
import com.jabiz.quizbuks.reward.PassProcesses;
import com.jabiz.quizbuks.reward.RedemptionProcesses;
import com.jabiz.quizbuks.publishing.RewardMethod;
import com.jabiz.quizbuks.publishing.RewardMethodProcesses;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.runtime.test.TestTokens;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Every text a Taker sees in the interface language, else as its author wrote it (the requester, 2026-12-16): the
 * prize's words and the Sponsor's company on the result page, the referral's page and links, the code a Taker scans,
 * the counter's check of a pass, an opened digital prize, the inbox's messages, and a series' name. Each read here in
 * English (translated) and Japanese (not translated: the Sponsor's Chinese, never English first).
 */
class TakerTextLanguagesIT extends TreeItSupport {

    private static final String COMPANY = "云岭茶舍";
    private static final String COMPANY_EN = "Yunling Teahouse";

    private String methodsAdmin() {
        return TestTokens.bearer(tokens, "lang-admin", QbPermissions.ADMIN_REWARD_METHODS,
            QbPermissions.ADMIN_USERS_READ, QbPermissions.ADMIN_PUBLICATION_READ);
    }

    /** An approved Sponsor whose company is written in Chinese and named in English, allowed every method. */
    private String writingSponsor(String name) {
        String sponsor = newSponsor(unique(name));
        credit(sponsor, 50_000);
        String token = sponsorToken(sponsor);
        saveSponsorProfile(token, body("displayName", "Ann", "company", "Tea House", "intro", "Hello"));
        String handle = "tl-" + UUID.randomUUID().toString().substring(0, 8);
        run(SponsorPageProcesses.SAVE, token, body("handle", handle, "language", "zh", "headline", "茶叶",
            "website", "https://example.com"));
        Map<String, Object> submitted = run(SponsorPageProcesses.SUBMIT, token, body());
        run("APPROVAL_DECIDE", sponsorReviewer(), body("requestId", submitted.get("approvalRequestId"),
            "decision", "APPROVE"));
        deliverEvents();
        saveSponsorProfile(token, body("displayName", "Ann", "company", COMPANY, "intro", "Hello",
            "companyNames", Map.of("en", Map.of("text", COMPANY_EN))));
        run(RewardMethodProcesses.SET, methodsAdmin(), body("userId", sponsor, "methods", List.of(RewardMethod.PLATFORM,
            RewardMethod.OFFLINE_REDEEM, RewardMethod.DIGITAL_PRIZE), "note", "three languages"));
        return sponsor;
    }

    /** A quiz written in Chinese and translated into English (two questions, the first option right); its version. */
    @SuppressWarnings("unchecked")
    private String quiz(String token) {
        String quizId = (String) run("QB_QUIZ_SAVE", token, body("title", "首都", "language", "zh",
            "timeLimitSec", 300, "shuffleQuestions", false)).get("quizId");
        Map<String, Object> q1 = run("QB_QUESTION_SAVE", token, body("quizId", quizId, "stem", "法国的首都？",
            "points", 2, "options", List.of(body("text", "巴黎", "correct", true), body("text", "里昂"))));
        Map<String, Object> q2 = run("QB_QUESTION_SAVE", token, body("quizId", quizId, "stem", "日本的首都？",
            "points", 3, "options", List.of(body("text", "东京", "correct", true), body("text", "大阪"))));
        List<String> o1 = (List<String>) q1.get("partIds");
        List<String> o2 = (List<String>) q2.get("partIds");
        run("QB_QUIZ_LANGUAGES_SET", token, body("quizId", quizId, "languages", List.of("en")));
        List<Map<String, Object>> entries = new ArrayList<>(List.of(
            body("key", ContentLanguages.TITLE, "text", "Capitals"),
            body("key", ContentLanguages.stem(q1.get("itemId")), "text", "Capital of France?"),
            body("key", ContentLanguages.optionText(o1.get(0)), "text", "Paris"),
            body("key", ContentLanguages.optionText(o1.get(1)), "text", "Lyon"),
            body("key", ContentLanguages.stem(q2.get("itemId")), "text", "Capital of Japan?"),
            body("key", ContentLanguages.optionText(o2.get(0)), "text", "Tokyo"),
            body("key", ContentLanguages.optionText(o2.get(1)), "text", "Osaka")));
        run("QB_TRANSLATION_SAVE", token, body("quizId", quizId, "language", "en", "entries", entries));
        return (String) run("QB_QUIZ_PUBLISH_VERSION", token, body("quizId", quizId)).get("versionId");
    }

    /** A live publication offered in Chinese and English, with these fields and English texts. */
    private String live(String sponsor, String name, Map<String, Object> fields, Map<String, Object> english) {
        String token = sponsorToken(sponsor);
        Instant now = clock.instant();
        Map<String, Object> save = complete(quiz(token), name, now, now.plus(Duration.ofDays(7)));
        save.put("regions", List.of("GLOBAL"));
        save.put("maxWinners", 1000);
        save.put("languages", List.of("zh", "en"));
        save.putAll(fields);
        save.put("translations", Map.of("en", english));
        String publicationId = (String) run("QB_PUBLICATION_SAVE", token, save).get("publicationId");
        assertThat(submit(token, publicationId).get("status")).isEqualTo("LIVE");
        return publicationId;
    }

    private String attemptOf(String takerId, String publicationId) {
        return String.valueOf(query("SELECT attempt_id FROM qb_attempt WHERE user_id = ? AND publication_id = ?::uuid",
            takerId, publicationId).getFirst().get("attempt_id"));
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> part(Map<String, Object> output, String key) {
        return (Map<String, Object>) output.get(key);
    }

    /** No row of an append-only table was changed or removed by the test's processes. */
    private static void appendOnly(String table) {
        assertThat(query("SELECT n_tup_upd + n_tup_del AS n FROM pg_stat_user_tables WHERE relname = ?", table))
            .allSatisfy(row -> assertThat(((Number) row.get("n")).longValue()).as(table).isZero());
    }

    /**
     * Items 1, 4 and 5: a prize at the Sponsor's place, on the result page, when the Taker scans the Sponsor's code
     * and when the counter reads the Taker's pass.
     */
    @Test
    @SuppressWarnings("unchecked")
    void aPrizeAtTheSponsorsPlaceIsDescribedInTheTakersLanguage() {
        String sponsor = writingSponsor("s-tl-redeem");
        String publicationId = live(sponsor, "云岭的茶", body("rewardMethod", RewardMethod.OFFLINE_REDEEM,
            "redeemDescription", "到店领一杯古树普洱", "prizeName", "一杯普洱"),
            body("name", "Yunling tea", "redeemDescription", "A cup of old-tree pu-erh at our shop",
                "prizeName", "A cup of pu-erh"));
        String takerId = newTaker(unique("t-tl-redeem"), "JP");
        assertThat(play(takerId, publicationId, true, true)).containsEntry("rewardStatus", "REDEEM");
        String token = taker(takerId);
        String attemptId = attemptOf(takerId, publicationId);
        String redemptionId = String.valueOf(latest("qb_redemption_version", "redemption_id",
            "attempt_id = '" + attemptId + "'").getFirst().get("redemption_id"));

        Map<String, Object> en = part(runIn("QB_ATTEMPT_RESULT", token, body("attemptId", attemptId), "en"),
            "redeem");
        assertThat(en).containsEntry("description", "A cup of old-tree pu-erh at our shop")
            .containsEntry("sponsorCompany", COMPANY_EN).containsEntry("prizeName", "A cup of pu-erh");
        Map<String, Object> ja = part(runIn("QB_ATTEMPT_RESULT", token, body("attemptId", attemptId), "ja"),
            "redeem");
        assertThat(ja).containsEntry("description", "到店领一杯古树普洱").containsEntry("sponsorCompany", COMPANY)
            .containsEntry("prizeName", "一杯普洱");

        // The Sponsor's code, scanned by the Taker (QB_REDEEM_TOKEN_CHECK).
        String key = (String) run(RedemptionProcesses.ISSUE, sponsorToken(sponsor), body("kind", "ROTATING"))
            .get("redeemKey");
        Map<String, Object> scannedEn = runIn(RedemptionProcesses.CHECK, token, body("scannedKey", key), "en");
        assertThat(scannedEn).containsEntry("sponsorCompany", COMPANY_EN);
        assertThat((List<Map<String, Object>>) scannedEn.get("prizes")).singleElement().satisfies(prize ->
            assertThat(prize).containsEntry("description", "A cup of old-tree pu-erh at our shop")
                .containsEntry("publicationName", "Yunling tea").containsEntry("prizeName", "A cup of pu-erh"));
        Map<String, Object> scannedJa = runIn(RedemptionProcesses.CHECK, token, body("scannedKey", key), "ja");
        assertThat(scannedJa).containsEntry("sponsorCompany", COMPANY);
        assertThat((List<Map<String, Object>>) scannedJa.get("prizes")).singleElement().satisfies(prize ->
            assertThat(prize).containsEntry("description", "到店领一杯古树普洱")
                .containsEntry("publicationName", "云岭的茶").containsEntry("prizeName", "一杯普洱"));

        // The counter reads the Taker's pass in the counter's own language.
        String pass = (String) run(PassProcesses.ISSUE, token, body("redemptionId", redemptionId)).get("passKey");
        assertThat(runIn(PassProcesses.CHECK, sponsorToken(sponsor), body("scannedPass", pass), "en"))
            .containsEntry("publicationName", "Yunling tea")
            .containsEntry("description", "A cup of old-tree pu-erh at our shop")
            .containsEntry("prizeName", "A cup of pu-erh");
        assertThat(runIn(PassProcesses.CHECK, sponsorToken(sponsor), body("scannedPass", pass), "ja"))
            .containsEntry("publicationName", "云岭的茶").containsEntry("description", "到店领一杯古树普洱")
            .containsEntry("prizeName", "一杯普洱");
        appendOnly("qb_redemption_version");
    }

    /** Items 1, 6 and 7: a digital prize on the result page, opened, and in the inbox's message. */
    @Test
    void aDigitalPrizeIsDescribedInTheTakersLanguage() {
        String sponsor = writingSponsor("s-tl-digital");
        String publicationId = live(sponsor, "云岭的会员", body("rewardMethod", RewardMethod.DIGITAL_PRIZE,
            "digitalDelivery", "SHARED", "digitalDescription", "一个月的会员", "digitalContent", "https://e.example/x",
            "prizeName", "会员"),
            body("name", "Yunling membership", "digitalDescription", "A month of membership", "prizeName",
                "Membership"));
        String takerId = newTaker(unique("t-tl-digital"), "JP");
        assertThat(play(takerId, publicationId, true, true)).containsEntry("rewardStatus", "DIGITAL");
        String token = taker(takerId);
        String attemptId = attemptOf(takerId, publicationId);
        String prizeId = String.valueOf(latest("qb_digital_prize_version", "digital_prize_id",
            "attempt_id = '" + attemptId + "'").getFirst().get("digital_prize_id"));

        assertThat(part(runIn("QB_ATTEMPT_RESULT", token, body("attemptId", attemptId), "en"), "digital"))
            .containsEntry("description", "A month of membership").containsEntry("sponsorCompany", COMPANY_EN);
        assertThat(part(runIn("QB_ATTEMPT_RESULT", token, body("attemptId", attemptId), "ja"), "digital"))
            .containsEntry("description", "一个月的会员").containsEntry("sponsorCompany", COMPANY);

        assertThat(runIn(DigitalPrizeProcesses.OPEN, token, body("digitalPrizeId", prizeId), "en"))
            .containsEntry("description", "A month of membership");
        assertThat(runIn(DigitalPrizeProcesses.OPEN, token, body("digitalPrizeId", prizeId), "ja"))
            .containsEntry("description", "一个月的会员");

        // The message is written once in every language: each in its own, else the Sponsor's. It names the prize by
        // its name (2026-12-16: the how-to-use text is optional, so the name is the only sure one).
        deliverEvents();
        Map<String, Object> message = InboxItSupport.messagesOf(takerId).stream()
            .filter(row -> "DIGITAL_DELIVERED".equals(row.get("kind"))).findFirst().orElseThrow();
        Map<String, Object> bodies = parse(message.get("body"));
        assertThat(String.valueOf(bodies.get("en"))).contains("You won Membership (worth").doesNotContain("会员");
        assertThat(String.valueOf(bodies.get("ja"))).contains("会员").doesNotContain("Membership");
        appendOnly("qb_digital_prize_version");
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> parse(Object json) {
        return tools.jackson.databind.json.JsonMapper.builder().build().readValue(String.valueOf(json), Map.class);
    }

    /** Items 2, 3 and 7: a referral's page, the referrer's links and the message of its reward. */
    @Test
    @SuppressWarnings("unchecked")
    void aReferralIsDescribedInTheTakersLanguage() {
        String sponsor = writingSponsor("s-tl-referral");
        Map<String, Object> referral = new LinkedHashMap<>();
        referral.put("quota", 5);
        referral.put("method", RewardMethod.OFFLINE_REDEEM);
        referral.put("amount", 300);
        referral.put("description", "送一包普洱茶");
        referral.put("referrerRequires", "NONE");
        referral.put("refereeRules", List.of());
        referral.put("days", 7);
        String publicationId = live(sponsor, "云岭的茶", body("referral", referral),
            body("name", "Yunling tea", "referralDescription", "A packet of pu-erh"));
        String referrer = newTaker(unique("t-tl-referrer"), "JP");
        unlock(QbParams.TREE_GATE_REFERRER, referrer);
        String key = (String) run(ReferralProcesses.LINK, taker(referrer), body("publicationId", publicationId))
            .get("linkKey");
        String friend = newTaker(unique("t-tl-friend"), "JP");
        run(ReferralProcesses.CLAIM, taker(friend), body("linkKey", key));
        play(friend, publicationId, true, true);
        String referralId = String.valueOf(query("SELECT referral_id FROM qb_referral WHERE publication_id = ? "
            + "AND referee_id = ?", publicationId, friend).getFirst().get("referral_id"));
        systemRun(ReferralProcesses.REWARD, body("referralId", referralId));

        Map<String, Object> en = runIn(ReferralProcesses.VIEW, taker(referrer), body("referralId", referralId), "en");
        assertThat(en).containsEntry("publicationName", "Yunling tea").containsEntry("sponsorName", COMPANY_EN);
        assertThat(part(en, "redeem")).containsEntry("description", "A packet of pu-erh")
            .containsEntry("sponsorCompany", COMPANY_EN);
        Map<String, Object> ja = runIn(ReferralProcesses.VIEW, taker(referrer), body("referralId", referralId), "ja");
        assertThat(ja).containsEntry("publicationName", "云岭的茶").containsEntry("sponsorName", COMPANY);
        assertThat(part(ja, "redeem")).containsEntry("description", "送一包普洱茶").containsEntry("sponsorCompany", COMPANY);

        for (var expected : List.of(List.of("en", "A packet of pu-erh"), List.of("ja", "送一包普洱茶"))) {
            List<Map<String, Object>> links = (List<Map<String, Object>>) templateIn("qb.app.referral-links",
                taker(referrer), Map.of("params", Map.of(), "limit", 50), expected.get(0)).get("items");
            assertThat(links).filteredOn(row -> publicationId.equals(String.valueOf(row.get("publicationId"))))
                .singleElement().satisfies(row -> assertThat(row.get("referralDescription")).as(expected.get(0))
                    .isEqualTo(expected.get(1)));
        }

        deliverEvents();
        List<Map<String, Object>> rewarded = InboxItSupport.messagesOf(referrer).stream()
            .filter(row -> String.valueOf(row.get("body")).contains("pu-erh")
                || String.valueOf(row.get("body")).contains("普洱")).toList();
        assertThat(rewarded).isNotEmpty().allSatisfy(message -> {
            Map<String, Object> bodies = parse(message.get("body"));
            assertThat(String.valueOf(bodies.get("en"))).contains("A packet of pu-erh");
            assertThat(String.valueOf(bodies.get("ja"))).contains("送一包普洱茶");
        });
    }

    /** Item 9: a series' name is translated as the publication's name is, and shown in the Taker's language. */
    @Test
    void aSeriesIsNamedInTheTakersLanguage() {
        String sponsor = writingSponsor("s-tl-series");
        String token = sponsorToken(sponsor);
        Instant now = clock.instant();
        Map<String, Object> save = complete(quiz(token), "云岭的茶", now, now.plus(Duration.ofDays(7)));
        save.put("regions", List.of("GLOBAL"));
        save.put("languages", List.of("zh", "en"));
        save.put("series", "一叶一山");
        save.put("issueNo", 3);
        save.put("translations", Map.of("en", Map.of("name", "Yunling tea")));
        String publicationId = (String) run("QB_PUBLICATION_SAVE", token, save).get("publicationId");
        // Offered in English, the series is one of the texts to translate.
        assertThat(codes(refused("QB_PUBLICATION_SUBMIT", token, body("publicationId", publicationId), 422)))
            .contains(com.jabiz.quizbuks.publishing.PublishingCodes.TEXT_MISSING);
        save.put("publicationId", publicationId);
        save.put("translations", Map.of("en", Map.of("name", "Yunling tea", "series", "One Leaf, One Mountain")));
        run("QB_PUBLICATION_SAVE", token, save);
        assertThat(submit(token, publicationId).get("status")).isEqualTo("LIVE");

        String taker = taker(newTaker(unique("t-tl-series"), "JP"));
        for (var expected : List.of(List.of("en", "One Leaf, One Mountain"), List.of("ja", "一叶一山"),
                List.of("zh", "一叶一山"))) {
            assertThat(itemsIn("qb.app.publication", taker, Map.of("params", Map.of("publicationId", publicationId,
                "at", clock.instant().toString(), "country", "JP"), "limit", 50), expected.get(0))).singleElement()
                .satisfies(row -> assertThat(row.get("series")).as(expected.get(0)).isEqualTo(expected.get(1)));
        }
    }
}
