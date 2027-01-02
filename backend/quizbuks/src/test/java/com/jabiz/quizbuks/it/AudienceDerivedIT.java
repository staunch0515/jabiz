package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.achievement.AchievementProcesses;
import com.jabiz.quizbuks.audience.AudienceCodes;
import com.jabiz.quizbuks.identity.AccountCodes;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.quizbuks.tree.TreeProcesses;
import com.jabiz.runtime.test.TestTokens;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Q119r (board S11 「加条件」): the criteria that are not answers. 城市 is the profile's city from the list (a key the
 * profile save writes); 使用的语言, 成为学者多久, 一共合格几次 and 有平台的某个成就 are derived from the account and what
 * the scholar did ({@code audience/README.md}). The count agrees with asking each taker, the start refuses whom they leave out, and the save takes the platform's
 * achievements only. One class: the scholar gate and the official owner are the schema's parameters.
 */
class AudienceDerivedIT extends TreeItSupport {

    @Test
    void theCityIsTheProfilesKeyWrittenAndClearedWithTheProfile() {
        String taker = newTaker(unique("t-q119r-city"), "JP");
        String token = taker(taker);
        run("QB_PROFILE_SAVE", token, profileInput("JP", "Tokyo", "JP:东京"));
        assertThat(cityRows(taker)).containsExactly("JP:东京");
        // A city of another country than the profile's, or not of the list's form: refused, nothing changed.
        assertThat(codes(refused("QB_PROFILE_SAVE", token, profileInput("JP", "Shanghai", "CN:上海"), 422)))
            .containsExactly(AccountCodes.CITY_KEY);
        assertThat(codes(refused("QB_PROFILE_SAVE", token, profileInput("JP", "Tokyo", "Tokyo"), 422)))
            .containsExactly(AccountCodes.CITY_KEY);
        assertThat(cityRows(taker)).containsExactly("JP:东京");
        // Another city replaces it; a city typed in (no key) clears it.
        run("QB_PROFILE_SAVE", token, profileInput("JP", "Osaka", "JP:大阪"));
        assertThat(cityRows(taker)).containsExactly("JP:大阪");
        run("QB_PROFILE_SAVE", token, profileInput("JP", "Kanazawa-ish", null));
        assertThat(cityRows(taker)).isEmpty();
        // The answers' save never touches it.
        run("QB_PROFILE_SAVE", token, profileInput("JP", "Osaka", "JP:大阪"));
        run("QB_PROFILE_ATTRIBUTES_SAVE", token, body("profileAnswers", List.of()));
        assertThat(cityRows(taker)).containsExactly("JP:大阪");
        assertThat(codes(refused("QB_PROFILE_ATTRIBUTES_SAVE", token, body("profileAnswers", List.of(
            answer("city", List.of("JP:东京"), null), answer("passes", null, 3))), 422)))
            .containsExactly(AudienceCodes.UNKNOWN, AudienceCodes.UNKNOWN);
    }

    /** The postal code: a row of matching like the city's, written with the profile and aimed at like any other. */
    @Test
    void thePostalCodeIsWrittenWithTheProfileAndAimedAtLikeTheCity() {
        String taker = newTaker(unique("t-postal"), "US");
        String token = taker(taker);
        run("QB_PROFILE_SAVE", token, postalInput("US", "98122"));
        assertThat(placeRows(taker, "postal")).containsExactly("US:98122");
        // Not of the country's form: refused, nothing changed.
        for (String wrong : List.of("9812", "98122-1234", "1500001")) {
            assertThat(codes(refused("QB_PROFILE_SAVE", token, postalInput("US", wrong), 422)))
                .containsExactly(AccountCodes.POSTAL_CODE);
        }
        assertThat(placeRows(taker, "postal")).containsExactly("US:98122");
        // A page that does not send it leaves it; with the city, each has its row.
        run("QB_PROFILE_SAVE", token, profileInput("US", "Seattle", "US:西雅图"));
        assertThat(placeRows(taker, "postal")).containsExactly("US:98122");
        assertThat(cityRows(taker)).containsExactly("US:西雅图");

        String sponsor = newSponsor(unique("s-postal"));
        credit(sponsor, 100_000);
        String near = liveWith(sponsor, "Near the shop", condition("postal", List.of("US:98102", "US:98122"), null, null));
        String elsewhere = newTaker(unique("t-postal-far"), "US");
        run("QB_PROFILE_SAVE", taker(elsewhere), postalInput("US", "10001"));
        assertThat(feed(token, "US", Map.of())).extracting(row -> row.get("publicationId")).contains(near);
        assertThat(feed(taker(elsewhere), "US", Map.of())).extracting(row -> row.get("publicationId"))
            .doesNotContain(near);
        Map<String, Object> page = Map.of("publicationId", near, "at", clock.instant().toString(), "country", "US");
        assertThat(items("qb.app.publication", token, Map.of("params", page))).singleElement()
            .satisfies(row -> assertThat(row).containsEntry("matched", true));
        assertThat(items("qb.app.publication", taker(elsewhere), Map.of("params", page))).singleElement()
            .satisfies(row -> assertThat(row).containsEntry("matched", false));

        // Another country's code goes with the country; blank clears it.
        run("QB_PROFILE_SAVE", token, profileInput("JP", null, null));
        assertThat(placeRows(taker, "postal")).isEmpty();
        run("QB_PROFILE_SAVE", token, postalInput("JP", "1500001"));
        assertThat(placeRows(taker, "postal")).containsExactly("JP:1500001");
        run("QB_PROFILE_SAVE", token, postalInput("JP", ""));
        assertThat(placeRows(taker, "postal")).isEmpty();
    }

    @Test
    void theDerivedCriteriaAgreeBetweenTheTemplatesAndJavaAndTheStartFollowsThem() {
        String sponsor = newSponsor(unique("s-q119r"));
        credit(sponsor, 100_000);
        String token = sponsorToken(sponsor);

        // A taker who never lights the gate: counted from the profile's creation (the months themselves are
        // AudienceDerivedTest's and AudienceMatchTest's; the clock stays put here).
        String early = newTaker(unique("t-q119r-early"), "JP");
        locale(early, "zh");

        // The scholar gate and the official Sponsor's achievement, granted by passing their quiz.
        Gate gate = gate();
        nameGate(QbParams.TREE_GATE_SCHOLAR, gate);
        // The official Sponsor writes in Japanese (the three languages: the editor's fallback for their names).
        String officialOwner = newSponsorIn(unique("s-q119r-official"), "ja");
        String officialToken = sponsorToken(officialOwner);
        String platformFriend = achievement(officialToken, "Platform friend");
        String notPlatform = achievement(token, "Not the platform's");
        setControlledParam(QbParams.ACHIEVEMENT_OFFICIAL_OWNER, officialOwner, QbParams.ACHIEVEMENT_OFFICIAL_OWNER_KIND);
        Map<String, Object> grant = node(null, "grant", "Friend", all(passed()));
        grant.put("achievementId", platformFriend);
        Map<String, Object> tree = inEffect(officialToken, "Friends", List.of(grant));
        @SuppressWarnings("unchecked")
        String grantNode = ((Map<String, String>) tree.get("nodeIds")).get("grant");
        String friendQuiz = liveBound(officialOwner, unique("Friend quiz"), String.valueOf(tree.get("treeId")),
            grantNode, Map.of("tiers", List.of(body("fromScore", 0, "toScore", 5, "reward", 0))));

        // Takers: a new scholar (lit now, one pass) in Japanese; another who also holds the platform's achievement
        // (two passes, account language unset). The early one never lights it: their month is their profile's.
        String fresh = newTaker(unique("t-q119r-fresh"), "JP");
        locale(fresh, "ja");
        String friend = newTaker(unique("t-q119r-friend"), "JP");
        light(gate, fresh, friend);
        assertThat(play(friend, friendQuiz, true, true)).containsEntry("passed", true);
        deliverEvents();
        deliverEvents();

        List<List<Map<String, Object>>> conditionSets = List.of(
            List.of(condition("language", List.of("ja"), null, null)),
            List.of(condition("language", List.of("zh", "en"), null, null)),
            List.of(condition("tenure", null, 1, 120)),
            List.of(condition("tenure", null, 0, 120)),
            List.of(condition("passes", null, 1, 1000)),
            List.of(condition("passes", null, 2, 1000)),
            List.of(condition("platformAchievement", List.of(platformFriend), null, null)),
            List.of(condition("platformAchievement", List.of(platformFriend), null, null),
                condition("language", List.of("en"), null, null), condition("passes", null, 2, 2)));
        String auditor = TestTokens.bearer(tokens, "q119r-auditor", QbPermissions.AUDIENCE_SYSTEM);
        for (List<Map<String, Object>> set : conditionSets) {
            String publicationId = draft(token, version(token, "Derived quiz"), "Derived");
            Map<String, Object> input = body("publicationId", publicationId, "criteria", new ArrayList<>(set));
            run("QB_PUBLICATION_AUDIENCE_SAVE", token, input);
            Map<String, Object> params = new HashMap<>();
            params.put("publicationId", publicationId);
            params.put("at", clock.instant().toString());
            params.put("publisherId", sponsor);
            Object counted = items("qb.system.audience-count", auditor, Map.of("params", params)).getFirst()
                .get("takers");
            assertThat(((Number) counted).longValue()).as(String.valueOf(set))
                .isEqualTo(matchedOneByOne(publicationId, sponsor));
        }
        // The start asks the same: the holder starts, the scholar without it is refused.
        String forFriends = liveWith(sponsor, "For platform friends",
            condition("platformAchievement", List.of(platformFriend), null, null), condition("passes", null, 2, 10));
        assertThat(start(taker(friend), forFriends)).containsKey("attemptId");
        assertThat(codes(refused("QB_ATTEMPT_START", taker(fresh), body("publicationId", forFriends), 422)))
            .containsExactly(AudienceCodes.NOT_MATCHED);
        String inJapanese = liveWith(sponsor, "In Japanese", condition("language", List.of("ja"), null, null),
            condition("tenure", null, 0, 0));
        assertThat(start(taker(fresh), inJapanese)).containsKey("attemptId");
        assertThat(codes(refused("QB_ATTEMPT_START", taker(friend), body("publicationId", inJapanese), 422)))
            .containsExactly(AudienceCodes.NOT_MATCHED);

        // The save takes the platform's achievements only; the list offers them to any Sponsor.
        String other = draft(token, version(token, "Wrong achievement"), "Wrong");
        assertThat(codes(refused("QB_PUBLICATION_AUDIENCE_SAVE", token, body("publicationId", other, "criteria",
            List.of(condition("platformAchievement", List.of(notPlatform), null, null))), 422)))
            .containsExactly(AudienceCodes.OPTION);
        assertThat(items("qb.sponsor.platform-achievements", token, Map.of("limit", 100)))
            .extracting(row -> row.get("valueId"), row -> row.get("original"))
            .containsExactly(org.assertj.core.groups.Tuple.tuple(platformFriend, "ja"));
    }

    private static Integer integer(Object value) {
        return value instanceof BigDecimal d ? d.intValueExact() : value == null ? null : ((Number) value).intValue();
    }

    private List<String> cityRows(String userId) {
        return placeRows(userId, "city");
    }

    private Map<String, Object> postalInput(String country, String postalCode) {
        Map<String, Object> input = profileInput(country, null, null);
        input.put("postalCode", postalCode);
        return input;
    }

    private List<String> placeRows(String userId, String criterion) {
        return query("SELECT value_code FROM qb_profile_attribute WHERE user_id = ? AND criterion_key = ?",
            userId, criterion).stream().map(row -> (String) row.get("value_code")).toList();
    }

    private Map<String, Object> profileInput(String country, String city, String cityKey) {
        Map<String, Object> input = new HashMap<>();
        input.put("displayName", "Q119r");
        input.put("countryCode", country);
        input.put("city", city);
        input.put("cityKey", cityKey);
        input.put("preferredCurrency", "JPY");
        return input;
    }

    /**
     * A caller who is not a platform user (an id that is no UUID: an installer, a replayed scenario's actor) has no
     * account: the feed and the page read as before, with no derived rows, instead of failing for want of a scope.
     */
    @Test
    void aCallerWithoutAnAccountStillReadsTheFeedAndThePage() {
        String sponsor = newSponsor(unique("s-q119r-noacc"));
        credit(sponsor, 100_000);
        String open = liveWith(sponsor, "Open to all");
        String caller = TestTokens.bearer(tokens, "q119r-installer", "*");
        Map<String, Object> params = Map.of("publicationId", open, "at", clock.instant().toString(), "country", "JP");
        assertThat(items("qb.app.publication", caller, Map.of("params", params))).singleElement()
            .satisfies(row -> assertThat(row).containsEntry("canStart", true));
        assertThat(items("qb.app.feed", caller, Map.of("params", Map.of("at", clock.instant().toString(),
            "country", "JP")))).extracting(row -> row.get("publicationId")).contains(open);
    }

    private void locale(String userId, String locale) {
        client.post().uri("/api/auth/account/locale").contentType(MediaType.APPLICATION_JSON)
            .header(HttpHeaders.AUTHORIZATION, taker(userId)).bodyValue(Map.of("locale", locale)).exchange()
            .expectStatus().is2xxSuccessful();
    }

    private String achievement(String token, String name) {
        Map<String, Object> input = new LinkedHashMap<>();
        input.put("name", Map.of("en", name));
        return (String) run(AchievementProcesses.SAVE, token, input).get("achievementId");
    }

    private Map<String, Object> inEffect(String token, String name, List<Map<String, Object>> nodes) {
        Map<String, Object> tree = run(TreeProcesses.CREATE, token, body("ownerKind", "SPONSOR", "name", name(name)));
        Map<String, Object> saved = save(token, tree, nodes);
        assertThat((List<?>) saved.get("problems")).isEmpty();
        decide(platformOperatorMember(), submit(token, saved).get("approvalRequestId"), "APPROVE", null);
        return saved;
    }

    @SafeVarargs
    private String liveWith(String sponsorId, String name, Map<String, Object>... criteria) {
        String token = sponsorToken(sponsorId);
        String versionId = version(token, name + " quiz");
        Instant now = clock.instant();
        Map<String, Object> save = complete(versionId, name, now, now.plus(Duration.ofDays(7)));
        save.put("maxWinners", 1000);
        save.put("regions", List.of("GLOBAL"));
        String publicationId = (String) run("QB_PUBLICATION_SAVE", token, save).get("publicationId");
        run("QB_PUBLICATION_AUDIENCE_SAVE", token, body("publicationId", publicationId, "criteria",
            new ArrayList<>(List.of(criteria))));
        assertThat(run("QB_PUBLICATION_SUBMIT", token, body("publicationId", publicationId)).get("status"))
            .isIn("LIVE", "SCHEDULED");
        return publicationId;
    }

    private static Map<String, Object> answer(String key, List<String> options, Integer number) {
        Map<String, Object> answer = new HashMap<>();
        answer.put("key", key);
        answer.put("options", options);
        answer.put("number", number);
        return answer;
    }

    private static Map<String, Object> condition(String key, List<String> options, Integer min, Integer max) {
        Map<String, Object> condition = new HashMap<>();
        condition.put("key", key);
        condition.put("options", options);
        condition.put("min", min);
        condition.put("max", max);
        return condition;
    }
}
