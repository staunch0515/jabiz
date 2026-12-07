package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.tree.TreeProcesses;
import com.jabiz.quizbuks.tree.TreeRules;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * T1 (boards ⑮ ⑮e, ⑯): what the taker's profile and Kudos pages read. {@code qb.app.activity}: finished and passed
 * attempts, the heat map's days in the caller's zone, the active days and the streak; {@code qb.app.frequent-sponsors}:
 * the Sponsors answered most with the caller's tier there; {@code qb.app.trees}' last lit node; {@code qb.app.ledger}'s
 * Sponsor of a reward.
 */
class TakerProfileIT extends TreeItSupport {

    private static final JsonMapper JSON = JsonMapper.builder().build();

    private Map<String, Object> activity(String token, String zone) {
        return items("qb.app.activity", token, Map.of("params", Map.of("at", clock.instant().toString(), "zone", zone)))
            .getFirst();
    }

    private static long number(Map<String, Object> row, String key) {
        return ((Number) row.get(key)).longValue();
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> days(Map<String, Object> row) {
        return JSON.readValue(String.valueOf(row.get("days")), List.class);
    }

    @Test
    void aNewTakerHasNothing() {
        Map<String, Object> row = activity(taker(newTaker(unique("t-t1-new"), "JP")), "UTC");
        assertThat(number(row, "answered")).isZero();
        assertThat(number(row, "passed")).isZero();
        assertThat(number(row, "activeDays")).isZero();
        assertThat(number(row, "streak")).isZero();
        assertThat(days(row)).isEmpty();
    }

    @Test
    void finishedAttemptsCountByDayInTheCallersZoneAndTheStreakRunsUpToTodayOrYesterday() {
        String sponsor = newSponsor(unique("s-t1-activity"));
        credit(sponsor, 50_000);
        List<String> publications = new java.util.ArrayList<>();
        for (int i = 0; i < 5; i++) {
            publications.add(livePublication(sponsor, unique("T1 activity " + i), Map.of("regions", List.of("GLOBAL"))));
        }
        String takerId = newTaker(unique("t-t1-activity"), "JP");
        String token = taker(takerId);

        // Day 1: a pass and a fail; one more started and left open (not finished: not counted).
        assertThat(play(takerId, publications.get(0), true, true)).containsEntry("passed", true);
        assertThat(play(takerId, publications.get(1), false, false)).containsEntry("passed", false);
        start(token, publications.get(2));
        Instant first = clock.instant();
        Map<String, Object> row = activity(token, "UTC");
        assertThat(number(row, "answered")).isEqualTo(2);
        assertThat(number(row, "passed")).isEqualTo(1);
        assertThat(number(row, "activeDays")).isEqualTo(1);
        assertThat(number(row, "streak")).isEqualTo(1);
        assertThat(days(row)).containsExactly(Map.of("d", LocalDate.ofInstant(first, ZoneId.of("UTC")).toString(),
            "n", 2));

        // The day is the caller's: 25 hours apart, the two zones never name the same date.
        for (String zone : List.of("Pacific/Kiritimati", "Pacific/Pago_Pago")) {
            assertThat(days(activity(token, zone))).as(zone)
                .containsExactly(Map.of("d", LocalDate.ofInstant(first, ZoneId.of(zone)).toString(), "n", 2));
        }

        // A day later the first token has expired: each read signs in afresh.
        // The next day, nothing yet: the streak still counts yesterday; once answered, two days.
        clock.advance(Duration.ofDays(1));
        assertThat(number(activity(taker(takerId), "UTC"), "streak")).isEqualTo(1);
        assertThat(play(takerId, publications.get(3), true, true)).containsEntry("passed", true);
        row = activity(taker(takerId), "UTC");
        assertThat(number(row, "streak")).isEqualTo(2);
        assertThat(number(row, "activeDays")).isEqualTo(2);
        assertThat(number(row, "answered")).isEqualTo(3);
        assertThat(number(row, "passed")).isEqualTo(2);

        // A day missed breaks it; a new day starts again at one.
        clock.advance(Duration.ofDays(2));
        assertThat(number(activity(taker(takerId), "UTC"), "streak")).isZero();
        assertThat(play(takerId, publications.get(4), true, true)).containsEntry("passed", true);
        assertThat(number(activity(taker(takerId), "UTC"), "streak")).isEqualTo(1);

        // The heat map is 84 days: after 12 weeks only the last day is left in it; the totals keep everything.
        clock.advance(Duration.ofDays(84));
        // Published now: the first ones have closed by this time.
        String late = livePublication(sponsor, unique("T1 activity late"), Map.of("regions", List.of("GLOBAL")));
        assertThat(play(takerId, late, true, true)).containsEntry("passed", true);
        row = activity(taker(takerId), "UTC");
        assertThat(days(row)).hasSize(1);
        assertThat(number(row, "activeDays")).isEqualTo(1);
        assertThat(number(row, "answered")).isEqualTo(5);

        // Only the caller's own.
        assertThat(number(activity(taker(newTaker(unique("t-t1-other"), "JP")), "UTC"), "answered")).isZero();
    }

    private Map<String, Object> tiers(String sponsor) {
        String token = sponsorToken(sponsor);
        Map<String, Object> tree = run(TreeProcesses.CREATE, token, body("ownerKind", "SPONSOR", "name",
            name("Levels")));
        Map<String, Object> input = new LinkedHashMap<>();
        input.put("treeId", tree.get("treeId"));
        input.put("baseRevision", tree.get("revision"));
        input.put("name", name("Levels"));
        input.put("kind", TreeRules.KIND_TIERS);
        input.put("nodes", List.of(node(null, "junior", "Junior tea lover", all(passed())),
            node(null, "middle", "Middle tea lover", all(lit("junior", true), passed()))));
        Map<String, Object> saved = run(TreeProcesses.SAVE, token, input);
        assertThat((List<?>) saved.get("problems")).isEmpty();
        Map<String, Object> submitted = submit(token, saved);
        decide(platformOperatorMember(), submitted.get("approvalRequestId"), "APPROVE", null);
        @SuppressWarnings("unchecked")
        Map<String, String> ids = (Map<String, String>) saved.get("nodeIds");
        return Map.of("treeId", String.valueOf(tree.get("treeId")), "junior", ids.get("junior"), "middle",
            ids.get("middle"));
    }

    @Test
    void theSponsorsAnsweredMostComeFirstWithTheTierLitLastThere() {
        String tea = newSponsor(unique("s-t1-tea"));
        String coffee = newSponsor(unique("s-t1-coffee"));
        credit(tea, 50_000);
        credit(coffee, 50_000);
        Map<String, Object> levels = tiers(tea);
        String treeId = (String) levels.get("treeId");
        String junior = liveBound(tea, unique("T1 junior"), treeId, (String) levels.get("junior"));
        String middle = liveBound(tea, unique("T1 middle"), treeId, (String) levels.get("middle"));
        String brew = livePublication(coffee, unique("T1 brew"), Map.of("regions", List.of("GLOBAL")));
        String takerId = newTaker(unique("t-t1-sponsors"), "JP");
        String token = taker(takerId);

        assertThat(items("qb.app.frequent-sponsors", token, Map.of())).isEmpty();

        assertThat(play(takerId, brew, true, true)).containsEntry("passed", true);
        clock.advance(Duration.ofMinutes(1));
        assertThat(play(takerId, junior, true, true)).containsEntry("passed", true);
        deliverEvents();
        // One each: the one answered last first; the tier is the one node lit.
        List<Map<String, Object>> rows = items("qb.app.frequent-sponsors", token, Map.of());
        assertThat(rows).extracting(row -> row.get("sponsorId")).containsExactlyInAnyOrder(tea, coffee);
        Map<String, Object> teaRow = rows.stream().filter(row -> tea.equals(row.get("sponsorId"))).findFirst()
            .orElseThrow();
        assertThat(String.valueOf(teaRow.get("tier"))).contains("Junior tea lover");
        assertThat(rows.stream().filter(row -> coffee.equals(row.get("sponsorId"))).findFirst().orElseThrow()
            .get("tier")).isNull();

        clock.advance(Duration.ofMinutes(1));
        assertThat(play(takerId, middle, true, true)).containsEntry("passed", true);
        deliverEvents();
        rows = items("qb.app.frequent-sponsors", token, Map.of());
        assertThat(rows.getFirst()).containsEntry("sponsorId", tea);
        assertThat(number(rows.getFirst(), "attempts")).isEqualTo(2);
        assertThat(String.valueOf(rows.getFirst().get("tier"))).contains("Middle tea lover");

        // The skills list: the tier graph with both lit, the last one named.
        Map<String, Object> graph = items("qb.app.trees", token, Map.of("limit", 50)).stream()
            .filter(row -> treeId.equals(row.get("treeId"))).findFirst().orElseThrow();
        assertThat(number(graph, "litNodes")).isEqualTo(2);
        assertThat(String.valueOf(graph.get("lastLitName"))).contains("Middle tea lover");
        assertThat(graph.get("lastLitAt")).isNotNull();

        // Only the caller's own.
        assertThat(items("qb.app.frequent-sponsors", taker(newTaker(unique("t-t1-none"), "JP")), Map.of())).isEmpty();
    }

    @Test
    void aRewardInTheLedgerNamesTheSponsorThatPaidIt() {
        String sponsor = newSponsor(unique("s-t1-ledger"));
        credit(sponsor, 50_000);
        String publication = livePublication(sponsor, unique("T1 ledger"), Map.of("regions", List.of("GLOBAL")));
        String takerId = newTaker(unique("t-t1-ledger"), "JP");
        assertThat(play(takerId, publication, true, true)).containsEntry("passed", true);
        String company = String.valueOf(latest("qb_sponsor_version", "company", "user_id = '" + sponsor + "'")
            .getFirst().get("company"));
        List<Map<String, Object>> rows = items("qb.app.ledger", taker(takerId), Map.of("limit", 10));
        assertThat(rows).singleElement().satisfies(row -> {
            assertThat(row).containsEntry("type", "REWARD").containsEntry("sponsorCompany", company);
            assertThat(row.get("method")).isNull();
        });
    }
}
