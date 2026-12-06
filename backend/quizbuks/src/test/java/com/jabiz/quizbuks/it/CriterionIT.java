package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.audience.AudienceMatch;
import com.jabiz.quizbuks.audience.QbAudience;
import com.jabiz.quizbuks.criterion.CriterionCodes;
import com.jabiz.quizbuks.criterion.CriterionStats;
import com.jabiz.runtime.test.TestTokens;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Custom items (Q119d, docs/quizbuks/plans/impl/Q119d.md): a Sponsor's own questions, answered by takers once for that
 * Sponsor, matched as any criterion by their keys; the counts the Sponsor is given (after each condition, and the daily
 * figures), the home's prompt, and who reads what.
 */
class CriterionIT extends PlayItSupport {

    @Test
    void aSponsorKeepsTheirItemsOptionsOnlyAddedOnceAnswered() {
        String sponsor = newSponsor("s-crit-keep");
        credit(sponsor, 1_000);
        String token = sponsorToken(sponsor);
        Map<String, Object> teas = run("QB_SPONSOR_CRITERION_SAVE", token, item("MULTI", "Which teas do you buy?",
            List.of(option(null, "Green"), option(null, "Black")), null, null));
        String itemId = (String) teas.get("itemId");
        String key = (String) teas.get("criterionKey");
        assertThat(key).matches("c-[0-9a-f]{32}");
        Map<String, Object> cups = run("QB_SPONSOR_CRITERION_SAVE", token, item("NUMBER", "Cups a week?", List.of(),
            0, 50));
        // The caller's own only, in their order.
        List<Map<String, Object>> mine = items("qb.sponsor.criteria", token, Map.of());
        assertThat(mine).extracting(row -> row.get("criterionKey")).containsExactly(key, cups.get("criterionKey"));
        assertThat(String.valueOf(mine.getFirst().get("options"))).contains("\"o1\"", "\"o2\"");
        assertThat(items("qb.sponsor.criteria", sponsorToken(newSponsor("s-crit-other")), Map.of())).isEmpty();
        refused("QB_SPONSOR_CRITERION_DISABLE", sponsorToken(newSponsor("s-crit-other2")), body("itemId", itemId),
            404);
        // A publication of theirs uses it; a taker answers.
        String publicationId = liveWith(sponsor, "Tea lovers", condition(key, List.of("o2"), null, null));
        String taker = taker(newTaker("t-crit-keep-" + UUID.randomUUID(), "JP"));
        run("QB_CRITERION_ANSWERS_SAVE", taker, customAnswers(publicationId, answer(key, List.of("o2"), null)));
        // Answered: an option is added, the names corrected, none removed.
        Map<String, Object> change = item("MULTI", "Which teas do you buy most?", List.of(option("o1", "Green tea"),
            option("o2", "Black tea"), option(null, "Pu-erh")), null, null);
        change.put("itemId", itemId);
        assertThat(run("QB_SPONSOR_CRITERION_SAVE", token, change)).containsEntry("revision", 2);
        Map<String, Object> removing = item("MULTI", "Teas", List.of(option("o1", "Green"), option(null, "Oolong")),
            null, null);
        removing.put("itemId", itemId);
        assertThat(codes(refused("QB_SPONSOR_CRITERION_SAVE", token, removing, 422)))
            .containsExactly(CriterionCodes.OPTION_IN_USE);
        // Q119q: answered, several options no longer become one (an answer may hold several).
        Map<String, Object> toSingle = new HashMap<>(change);
        toSingle.put("answerKind", "SINGLE");
        toSingle.put("baseRevision", null);
        assertThat(codes(refused("QB_SPONSOR_CRITERION_SAVE", token, toSingle, 422)))
            .containsExactly(CriterionCodes.KIND);
        // Disabled: not chosen for new publications, nor answered; the live one keeps its condition.
        run("QB_SPONSOR_CRITERION_DISABLE", token, body("itemId", itemId));
        String draft = draft(token, version(token, "Tea draft quiz"), "Tea draft");
        assertThat(codes(refused("QB_PUBLICATION_AUDIENCE_SAVE", token, conditions(draft, condition(key,
            List.of("o1"), null, null)), 422))).contains(CriterionCodes.DISABLED);
        assertThat(codes(refused("QB_CRITERION_ANSWERS_SAVE", taker, customAnswers(publicationId,
            answer(key, List.of("o1"), null)), 422))).containsExactly(CriterionCodes.DISABLED);
        assertThat(feedIds(taker)).contains(publicationId);
        run("QB_SPONSOR_CRITERION_ENABLE", token, body("itemId", itemId));
        // Another Sponsor's item is not a condition of theirs.
        String stranger = sponsorToken(newSponsor("s-crit-stranger"));
        String foreign = draft(stranger, version(stranger, "Foreign quiz"), "Foreign");
        assertThat(codes(refused("QB_PUBLICATION_AUDIENCE_SAVE", stranger, conditions(foreign, condition(key,
            List.of("o1"), null, null)), 422))).contains("QB_AUDIENCE_UNKNOWN");
    }

    @Test
    void aTakerAnswersOncePerSponsorAndTheFeedFollowsWithAPromptBeforeIt() {
        String sponsor = newSponsor("s-crit-play");
        credit(sponsor, 1_000);
        String token = sponsorToken(sponsor);
        String key = (String) run("QB_SPONSOR_CRITERION_SAVE", token, item("NUMBER", "Cups a week?", List.of(), 0,
            50)).get("criterionKey");
        String publicationId = liveWith(sponsor, "Three cups", condition(key, null, 3, 50));
        String takerId = newTaker("t-crit-play-" + UUID.randomUUID(), "JP");
        String taker = taker(takerId);
        // Not answered: not listed, but the prompt names the item; the page shows it and it cannot be started.
        assertThat(feedIds(taker)).doesNotContain(publicationId);
        List<Map<String, Object>> prompts = feed(taker, "JP", Map.of("prompts", true));
        assertThat(prompts).filteredOn(row -> publicationId.equals(String.valueOf(row.get("publicationId"))))
            .singleElement().satisfies(row -> assertThat(row.get("promptKeys")).isEqualTo(key));
        refused("QB_ATTEMPT_START", taker, body("publicationId", publicationId), 422);
        // The questions, by a publication of the Sponsor's (never their id).
        List<Map<String, Object>> asked = items("qb.app.sponsor-criteria", taker, Map.of("params",
            Map.of("publicationId", publicationId)));
        assertThat(asked).singleElement().satisfies(row -> {
            assertThat(row.get("criterionKey")).isEqualTo(key);
            assertThat(row).doesNotContainKey("ownerId");
        });
        // Too few cups: still not; then enough: listed, no prompt, and it starts.
        run("QB_CRITERION_ANSWERS_SAVE", taker, customAnswers(publicationId, answer(key, null, 2)));
        assertThat(feedIds(taker)).doesNotContain(publicationId);
        assertThat(feed(taker, "JP", Map.of("prompts", true))).noneMatch(row -> publicationId.equals(
            String.valueOf(row.get("publicationId"))));
        assertThat(codes(refused("QB_CRITERION_ANSWERS_SAVE", taker, customAnswers(publicationId,
            answer(key, null, 51)), 422))).containsExactly(CriterionCodes.ANSWER);
        run("QB_CRITERION_ANSWERS_SAVE", taker, customAnswers(publicationId, answer(key, null, 4)));
        assertThat(feedIds(taker)).contains(publicationId);
        // With customKeys, each card names its custom items (the page of questions counts what clearing would hide);
        // without, none.
        assertThat(feed(taker, "JP", Map.of("customKeys", true)))
            .filteredOn(row -> publicationId.equals(String.valueOf(row.get("publicationId"))))
            .singleElement().satisfies(row -> assertThat(row.get("customKeys")).isEqualTo(key));
        assertThat(feed(taker, "JP", Map.of()))
            .filteredOn(row -> publicationId.equals(String.valueOf(row.get("publicationId"))))
            .singleElement().satisfies(row -> assertThat(row.get("customKeys")).isNull());
        assertThat(items("qb.app.sponsor-criteria", taker, Map.of("params", Map.of("publicationId", publicationId)))
            .getFirst().get("myNumber")).satisfies(n -> assertThat(((Number) n).intValue()).isEqualTo(4));
        // The profile lists the Sponsor answered, reached by their publication (no page yet), never by their id.
        assertThat(items("qb.app.criterion-sponsors", taker, Map.of())).singleElement().satisfies(row -> {
            assertThat(String.valueOf(row.get("publicationId"))).isEqualTo(publicationId);
            assertThat(((Number) row.get("answered")).intValue()).isEqualTo(1);
            assertThat(((Number) row.get("active")).intValue()).isEqualTo(1);
            assertThat(row).doesNotContainKey("ownerId");
        });
        // The profile's own save keeps the answers to custom items.
        run("QB_PROFILE_ATTRIBUTES_SAVE", taker, body("profileAnswers", List.of(answer("gender", List.of("FEMALE"),
            null))));
        assertThat(rows(QbAudience.MY_ATTRIBUTE_DATASET, taker)).extracting(row -> row.get("criterionKey"))
            .containsExactlyInAnyOrder("gender", key);
        assertThat(start(taker, publicationId)).containsKey("attemptId");
        // Cleared: every answer to the Sponsor's items goes; what was told stays out of the summary.
        run("QB_CRITERION_ANSWERS_CLEAR", taker, body("publicationId", publicationId));
        assertThat(rows(QbAudience.MY_ATTRIBUTE_DATASET, taker)).extracting(row -> row.get("criterionKey"))
            .containsExactly("gender");
        assertThat(items("qb.app.criterion-sponsors", taker, Map.of())).isEmpty();
        assertThat(query("SELECT CAST(input_summary AS text) AS s FROM op_process WHERE process_name = ? "
            + "AND actor_id = ?", "QB_CRITERION_ANSWERS_SAVE", takerId)).isNotEmpty()
            .allSatisfy(row -> assertThat(String.valueOf(row.get("s"))).doesNotContain(key));
        assertThat(codes(refused("QB_CRITERION_ANSWERS_SAVE", taker, body("handle", "no-such-page",
            "customAnswers", List.of()), 422))).containsExactly(CriterionCodes.SPONSOR);
    }

    @Test
    void aDisabledItemIsNoLongerPromptedButItsAnswersStayVisibleAndClearable() {
        String sponsor = newSponsor("s-crit-off");
        credit(sponsor, 1_000);
        String token = sponsorToken(sponsor);
        Map<String, Object> teas = run("QB_SPONSOR_CRITERION_SAVE", token, item("MULTI", "Which teas?",
            List.of(option(null, "Green"), option(null, "Black")), null, null));
        String teasKey = (String) teas.get("criterionKey");
        String cupsKey = (String) run("QB_SPONSOR_CRITERION_SAVE", token, item("NUMBER", "Cups a week?", List.of(),
            0, 50)).get("criterionKey");
        String publicationId = liveWith(sponsor, "Green only", condition(teasKey, List.of("o1"), null, null));
        String taker = taker(newTaker("t-crit-off-" + UUID.randomUUID(), "JP"));
        run("QB_CRITERION_ANSWERS_SAVE", taker, customAnswers(publicationId, answer(cupsKey, null, 4)));
        assertThat(feed(taker, "JP", Map.of("prompts", true)))
            .anyMatch(row -> publicationId.equals(String.valueOf(row.get("publicationId"))));
        // Both disabled: the publication that froze "teas" is not prompted (it can no longer be answered)...
        run("QB_SPONSOR_CRITERION_DISABLE", token, body("itemId", teas.get("itemId"), "baseRevision", 1));
        Map<String, Object> cups = items("qb.sponsor.criteria", token, Map.of()).stream()
            .filter(row -> cupsKey.equals(row.get("criterionKey"))).findFirst().orElseThrow();
        run("QB_SPONSOR_CRITERION_DISABLE", token, body("itemId", cups.get("itemId"), "baseRevision",
            cups.get("revision")));
        assertThat(feed(taker, "JP", Map.of("prompts", true)))
            .noneMatch(row -> publicationId.equals(String.valueOf(row.get("publicationId"))));
        // ...but the answered one still shows, disabled, on the questions page and in the profile, and clears.
        assertThat(items("qb.app.sponsor-criteria", taker, Map.of("params", Map.of("publicationId", publicationId))))
            .singleElement().satisfies(row -> {
                assertThat(row.get("criterionKey")).isEqualTo(cupsKey);
                assertThat(row.get("status")).isEqualTo("DISABLED");
            });
        assertThat(items("qb.app.criterion-sponsors", taker, Map.of())).singleElement()
            .satisfies(row -> assertThat(((Number) row.get("active")).intValue()).isZero());
        run("QB_CRITERION_ANSWERS_CLEAR", taker, body("publicationId", publicationId));
        assertThat(items("qb.app.criterion-sponsors", taker, Map.of())).isEmpty();
    }

    @Test
    void theCountGivesEachConditionsRunningTotalAndAgreesWithTheJavaMatch() {
        String sponsor = newSponsor("s-crit-count");
        credit(sponsor, 1_000);
        String token = sponsorToken(sponsor);
        String key = (String) run("QB_SPONSOR_CRITERION_SAVE", token, item("SINGLE", "Do you brew at home?",
            List.of(option(null, "Yes"), option(null, "No")), null, null)).get("criterionKey");
        // Takers name the Sponsor by a publication of theirs that has a card (a live one).
        String publicationId = liveWith(sponsor, "Count", condition("gender", List.of("FEMALE"), null, null),
            condition(key, List.of("o1"), null, null));
        String marker = UUID.randomUUID().toString().substring(0, 8);
        for (int i = 0; i < 4; i++) {
            String taker = taker(newTaker("t-crit-count-" + marker + "-" + i, "JP"));
            run("QB_PROFILE_ATTRIBUTES_SAVE", taker, body("profileAnswers", List.of(answer("gender",
                List.of(i < 3 ? "FEMALE" : "MALE"), null))));
            if (i < 2) {
                run("QB_CRITERION_ANSWERS_SAVE", taker, customAnswers(publicationId, answer(key, List.of("o1"),
                    null)));
            }
        }
        Map<String, Object> count = run("QB_AUDIENCE_COUNT", token, body("publicationId", publicationId, "order",
            List.of("gender", key)));
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> steps = (List<Map<String, Object>>) count.get("steps");
        assertThat(steps).extracting(step -> step.get("key")).containsExactly("gender", key);
        // The exact template agrees with the Java match, and step i with the first i conditions.
        String auditor = TestTokens.bearer(tokens, "criterion-auditor", QbPermissions.AUDIENCE_SYSTEM);
        Map<String, Object> params = new HashMap<>();
        params.put("publicationId", publicationId);
        params.put("at", clock.instant().toString());
        params.put("publisherId", sponsor);
        params.put("order", "gender," + key);
        Map<String, Object> exact = items("qb.system.audience-count", auditor, Map.of("params", params)).getFirst();
        int year = clock.instant().atZone(ZoneOffset.UTC).getYear();
        List<AudienceMatch.ConditionRow> all = conditionRows(publicationId);
        long total = javaCount(all, sponsor, year);
        long genderOnly = javaCount(all.stream().filter(row -> row.key().equals("gender")).toList(), sponsor, year);
        assertThat(((Number) exact.get("takers")).longValue()).isEqualTo(total);
        assertThat(String.valueOf(exact.get("steps"))).isEqualTo(genderOnly + "," + total);
        // Q119p: the regions' row's count, before any condition: at least those meeting the first, rounded.
        long reached = ((Number) exact.get("reached")).longValue();
        assertThat(reached).isGreaterThanOrEqualTo(Math.max(total, genderOnly));
        @SuppressWarnings("unchecked")
        Map<String, Object> regions = (Map<String, Object>) count.get("reached");
        assertThat(regions.get("key")).isEqualTo("regions");
        assertThat(regions.get("count") == null ? regions.get("fewerThan") : regions.get("count"))
            .isEqualTo(reached < 20 ? 20 : (int) (reached - reached % 10));
    }

    @Test
    void theDailyFiguresCountAnswersByOptionAndHideSmallOnes() {
        String sponsor = newSponsor("s-crit-stats");
        credit(sponsor, 1_000);
        String token = sponsorToken(sponsor);
        Map<String, Object> saved = run("QB_SPONSOR_CRITERION_SAVE", token, item("SINGLE", "Morning or evening?",
            List.of(option(null, "Morning"), option(null, "Evening")), null, null));
        String key = (String) saved.get("criterionKey");
        String publicationId = liveWith(sponsor, "Stats", condition(key, List.of("o1"), null, null));
        String marker = UUID.randomUUID().toString().substring(0, 8);
        for (int i = 0; i < 6; i++) {
            String taker = taker(newTaker("t-crit-stats-" + marker + "-" + i, "JP"));
            run("QB_CRITERION_ANSWERS_SAVE", taker, customAnswers(publicationId, answer(key,
                List.of(i < 5 ? "o1" : "o2"), null)));
        }
        runAsSystem(CriterionStats.REFRESH, body("ownerId", sponsor, "scheduledTime", clock.instant().toString()));
        Map<String, Object> row = items("qb.sponsor.criteria", token, Map.of()).getFirst();
        String figures = String.valueOf(row.get("figures"));
        assertThat(figures).contains("\"*\": 6", "\"o1\": 5", "\"o2\": null");
        // Q119q (board S19c): each use named, with its state and the options its condition chose.
        assertThat(String.valueOf(row.get("usedBy"))).contains("\"id\": \"" + publicationId + "\"",
            "\"name\": \"Stats\"", "\"codes\": [\"o1\"]").containsPattern("\"status\": \"(LIVE|SCHEDULED)\"");
        assertThat(row.get("name")).asString().contains("Morning or evening?");
        // Nobody but the process reads the figures' dataset or the items' one.
        for (String reader : List.of(token, taker(u1()))) {
            queryDataset("urn:jabiz:dataset:default:QbSponsorCriterionStat", reader).expectStatus().isForbidden();
        }
    }

    @Test
    void anItemHasAShortNameAndChangesKindOnlyWhereTheAnswersStayValid() {
        String sponsor = newSponsor("s-crit-kind");
        credit(sponsor, 1_000);
        String token = sponsorToken(sponsor);
        // The short name: required, at most 30 characters, returned beside the question.
        Map<String, Object> nameless = item("SINGLE", "How often do you drink tea?", List.of(option(null, "Daily"),
            option(null, "Weekly")), null, null);
        nameless.remove("name");
        assertThat(codes(refused("QB_SPONSOR_CRITERION_SAVE", token, nameless, 422)))
            .containsExactly(CriterionCodes.NAME_REQUIRED);
        Map<String, Object> tooLong = new HashMap<>(nameless);
        tooLong.put("name", Map.of("en", "x".repeat(31)));
        assertThat(codes(refused("QB_SPONSOR_CRITERION_SAVE", token, tooLong, 422)))
            .containsExactly(CriterionCodes.NAME_REQUIRED);
        Map<String, Object> single = new HashMap<>(nameless);
        single.put("name", Map.of("en", "Tea habit", "zh", "喝茶习惯"));
        Map<String, Object> saved = run("QB_SPONSOR_CRITERION_SAVE", token, single);
        String itemId = (String) saved.get("itemId");
        String key = (String) saved.get("criterionKey");
        Map<String, Object> row = items("qb.sponsor.criteria", token, Map.of()).getFirst();
        assertThat(String.valueOf(row.get("name"))).contains("\"zh\": \"喝茶习惯\"", "\"en\": \"Tea habit\"");
        assertThat(row.get("usedBy")).isNull();
        // Nobody answered: one option becomes several and back.
        Map<String, Object> change = new HashMap<>(single);
        change.put("itemId", itemId);
        change.put("options", List.of(option("o1", "Daily"), option("o2", "Weekly")));
        change.put("answerKind", "MULTI");
        assertThat(run("QB_SPONSOR_CRITERION_SAVE", token, change)).containsEntry("revision", 2);
        change.put("answerKind", "SINGLE");
        assertThat(run("QB_SPONSOR_CRITERION_SAVE", token, change)).containsEntry("revision", 3);
        // Options never become a number, nor a number options.
        change.put("answerKind", "NUMBER");
        change.put("options", List.of());
        change.put("min", 0);
        change.put("max", 10);
        assertThat(codes(refused("QB_SPONSOR_CRITERION_SAVE", token, change, 422))).contains(CriterionCodes.KIND);
        Map<String, Object> cups = run("QB_SPONSOR_CRITERION_SAVE", token, item("NUMBER", "Cups a week?", List.of(),
            0, 50));
        Map<String, Object> cupsToOptions = item("SINGLE", "Cups a week?", List.of(option(null, "Few"),
            option(null, "Many")), null, null);
        cupsToOptions.put("itemId", cups.get("itemId"));
        assertThat(codes(refused("QB_SPONSOR_CRITERION_SAVE", token, cupsToOptions, 422)))
            .contains(CriterionCodes.KIND);
        // Answered: one option still becomes several (every answer given is one of them).
        String publicationId = liveWith(sponsor, "Tea habits", condition(key, List.of("o1"), null, null));
        String taker = taker(newTaker("t-crit-kind-" + UUID.randomUUID(), "JP"));
        run("QB_CRITERION_ANSWERS_SAVE", taker, customAnswers(publicationId, answer(key, List.of("o1"), null)));
        change.put("answerKind", "MULTI");
        change.put("options", List.of(option("o1", "Daily"), option("o2", "Weekly")));
        change.remove("min");
        change.remove("max");
        assertThat(run("QB_SPONSOR_CRITERION_SAVE", token, change)).containsEntry("revision", 4);
        assertThat(items("qb.sponsor.criteria", token, Map.of()).getFirst()).containsEntry("answerKind", "MULTI");
        assertThat(feedIds(taker)).contains(publicationId);
    }

    // ---- helpers -------------------------------------------------------------------------------------------------

    private static List<AudienceMatch.ConditionRow> conditionRows(String publicationId) {
        return query("SELECT criterion_key, value_code, min_value, max_value FROM qb_publication_criterion "
            + "WHERE publication_id = ?::uuid", publicationId).stream()
            .map(row -> new AudienceMatch.ConditionRow((String) row.get("criterion_key"),
                (String) row.get("value_code"), integer(row.get("min_value")), integer(row.get("max_value"))))
            .toList();
    }

    /** The Java match over every complete, unbanned profile that can answer (as the count template). */
    private static long javaCount(List<AudienceMatch.ConditionRow> conditions, String sponsor, int year) {
        long count = 0;
        for (Map<String, Object> profile : latest("qb_profile_version", "profile_id", "country_code IS NOT NULL")) {
            String userId = (String) profile.get("user_id");
            if (userId.equals(sponsor) || !canAnswer(userId)) {
                continue;
            }
            List<AudienceMatch.ProfileRow> rows = query("SELECT criterion_key, value_code, value_number "
                + "FROM qb_profile_attribute WHERE user_id = ?", userId).stream()
                .map(row -> new AudienceMatch.ProfileRow((String) row.get("criterion_key"),
                    (String) row.get("value_code"), integer(row.get("value_number")))).toList();
            if (AudienceMatch.matches(conditions, rows, year)) {
                count++;
            }
        }
        return count;
    }

    private static boolean canAnswer(String userId) {
        List<Map<String, Object>> users = latest("sec_user_version", "user_id", "user_id = '" + userId + "'");
        if (users.isEmpty()) {
            return false;
        }
        Map<String, Object> user = users.getFirst();
        return Boolean.TRUE.equals(user.get("enabled")) && user.get("verified_email") != null
            && String.valueOf(user.get("verified_email")).equalsIgnoreCase(String.valueOf(user.get("email")));
    }

    private static Integer integer(Object value) {
        return value instanceof BigDecimal d ? d.intValueExact() : value == null ? null : ((Number) value).intValue();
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
        run("QB_PUBLICATION_AUDIENCE_SAVE", token, conditions(publicationId, criteria));
        assertThat(run("QB_PUBLICATION_SUBMIT", token, body("publicationId", publicationId)).get("status"))
            .isIn("LIVE", "SCHEDULED");
        return publicationId;
    }

    private List<String> feedIds(String token) {
        return feed(token, "JP", Map.of()).stream().map(row -> String.valueOf(row.get("publicationId"))).toList();
    }

    private static Map<String, Object> item(String kind, String question, List<Map<String, Object>> options,
        Integer min, Integer max) {
        Map<String, Object> item = new HashMap<>();
        item.put("answerKind", kind);
        item.put("name", Map.of("en", question.length() > 30 ? question.substring(0, 30) : question));
        item.put("question", Map.of("en", question));
        item.put("options", options);
        item.put("min", min);
        item.put("max", max);
        return item;
    }

    private static Map<String, Object> option(String code, String name) {
        Map<String, Object> option = new HashMap<>();
        option.put("code", code);
        option.put("name", Map.of("en", name));
        return option;
    }

    @SafeVarargs
    private static Map<String, Object> customAnswers(String publicationId, Map<String, Object>... answers) {
        return body("publicationId", publicationId, "customAnswers", List.of(answers));
    }

    private static Map<String, Object> answer(String key, List<String> options, Integer number) {
        Map<String, Object> answer = new HashMap<>();
        answer.put("key", key);
        answer.put("options", options);
        answer.put("number", number);
        return answer;
    }

    @SafeVarargs
    private static Map<String, Object> conditions(String publicationId, Map<String, Object>... criteria) {
        return body("publicationId", publicationId, "criteria", new ArrayList<>(List.of(criteria)));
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
