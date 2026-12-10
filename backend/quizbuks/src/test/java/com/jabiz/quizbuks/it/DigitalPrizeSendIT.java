package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.publishing.DigitalDelivery;
import com.jabiz.quizbuks.publishing.RewardMethod;
import com.jabiz.quizbuks.publishing.RewardMethodProcesses;
import com.jabiz.quizbuks.reward.DigitalPrizeProcesses;
import com.jabiz.quizbuks.reward.DigitalPrizeStatus;
import com.jabiz.quizbuks.reward.RewardCodes;
import com.jabiz.runtime.test.TestTokens;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * A digital prize the sponsor sends by hand (plan Q33 D-Q33-6, board S15–17b): the winner's prize is owed until the
 * sponsor writes its content in the 领奖 queue and sends it. The content is sealed for the prize's handler, kept from
 * every record (only its last four characters stay for the sponsor), and opened by the winner alone; the winner then
 * has {@code qb.reward.cash.confirm-days} to confirm it. Found undelivered after a dispute, it is owed and sent again.
 */
class DigitalPrizeSendIT extends PlayItSupport {

    private static final String CONTENT = "Class on 12/14 19:00: https://tea.example/class/7Q2M";

    private String digitalAdmin() {
        return TestTokens.bearer(tokens, "q33b-admin", QbPermissions.ADMIN_REWARD_METHODS, QbPermissions.DIGITAL_RESOLVE,
            QbPermissions.ADMIN_USERS_READ, QbPermissions.ADMIN_PUBLICATION_READ);
    }

    private Map<String, Object> prize(String attemptId) {
        return latest("qb_digital_prize_version", "digital_prize_id", "attempt_id = '" + attemptId + "'").getFirst();
    }

    private List<Map<String, Object>> rows(String template, String token, Map<String, Object> params) {
        Map<String, Object> given = new LinkedHashMap<>(params);
        if (template.equals("qb.sponsor.prize-queue")) {
            given.putIfAbsent("at", clock.instant().toString());
        }
        return items(template, token, Map.of("params", given, "limit", 200));
    }

    private static List<String> summaries(String process) {
        return query("SELECT coalesce(input_summary::text, '') AS s "
            + "FROM op_process WHERE process_name = ? ORDER BY process_seq_id", process)
            .stream().map(row -> (String) row.get("s")).toList();
    }

    private static Instant at(Object value) {
        return value instanceof java.sql.Timestamp time ? time.toInstant()
            : value instanceof java.time.OffsetDateTime time ? time.toInstant()
            : value instanceof String text ? Instant.parse(text) : (Instant) value;
    }

    /** A live publication whose prize the sponsor sends, and a winner of it: their id, token and attempt. */
    private String[] won(String sponsor, String name) {
        run(RewardMethodProcesses.SET, digitalAdmin(), body("userId", sponsor, "methods",
            List.of(RewardMethod.PLATFORM, RewardMethod.DIGITAL_PRIZE), "note", "Q33b test"));
        Map<String, Object> overrides = new LinkedHashMap<>();
        overrides.put("regions", List.of("GLOBAL"));
        overrides.put("rewardMethod", RewardMethod.DIGITAL_PRIZE);
        overrides.put("digitalDelivery", DigitalDelivery.SPONSOR_SENT);
        overrides.put("prizeName", "Tea class");
        overrides.put("digitalDescription", "An online tea class, about an hour");
        String publicationId = livePublication(sponsor, name, overrides);
        String takerId = newTaker(unique("t-q33b"), "JP");
        String token = taker(takerId);
        String attemptId = (String) start(token, publicationId).get("attemptId");
        clock.advance(Duration.ofSeconds(1));
        assertThat(submit(token, attemptId, answers(true, true))).containsEntry("rewardStatus", "DIGITAL");
        deliverEvents();
        return new String[] {takerId, token, attemptId, publicationId};
    }

    @Test
    @SuppressWarnings("unchecked")
    void theSponsorSendsAnOwedPrizeSealedAndTheWinnerOpensAndConfirmsIt() {
        String sponsor = newSponsor(unique("s-q33b"));
        String sponsorToken = sponsorToken(sponsor);
        String[] winner = won(sponsor, "Send week");
        String takerId = winner[0];
        String token = winner[1];
        String attemptId = winner[2];
        Map<String, Object> owed = prize(attemptId);
        assertThat(owed).containsEntry("status", "DUE").containsEntry("delivery", "SPONSOR_SENT")
            .containsEntry("sealed_content", null);
        String digitalPrizeId = String.valueOf(owed.get("digital_prize_id"));

        // The queue says what the page needs: a prize the sponsor sends (by its name, as board S15–17b writes
        // 「茶会线上课 1 节」), and the days the taker has to confirm.
        assertThat(rows("qb.sponsor.prize-queue", sponsorToken, Map.of("filter", "DIGITAL"))).singleElement()
            .satisfies(row -> assertThat(row).containsEntry("itemId", digitalPrizeId).containsEntry("status", "DUE")
                .containsEntry("description", "Tea class")
                .containsEntry("delivery", "SPONSOR_SENT").containsEntry("confirmDays", 7));
        // 「奖品还剩」 names it the same way.
        assertThat(rows("qb.sponsor.prize-stock", sponsorToken, Map.of())).singleElement()
            .satisfies(row -> assertThat(row).containsEntry("prizeName", "Tea class")
                .containsEntry("prize", "An online tea class, about an hour"));

        // Nobody else sends it: another sponsor (404), the taker (403); nothing to send is refused before it runs.
        refused(DigitalPrizeProcesses.SEND, sponsorToken(sponsorB()), body("digitalPrizeId", digitalPrizeId,
            "sentPrizeContent", CONTENT), 404);
        refused(DigitalPrizeProcesses.SEND, token, body("digitalPrizeId", digitalPrizeId,
            "sentPrizeContent", CONTENT), 403);
        refused(DigitalPrizeProcesses.SEND, sponsorToken, body("digitalPrizeId", digitalPrizeId,
            "sentPrizeContent", "  "), 400);
        refused(DigitalPrizeProcesses.SEND, sponsorToken, body("digitalPrizeId", digitalPrizeId,
            "sentPrizeContent", "x".repeat(501)), 400);
        refused(DigitalPrizeProcesses.SEND, sponsorToken, body("digitalPrizeId", digitalPrizeId,
            "sentPrizeContent", CONTENT, "note", "n".repeat(201)), 400);
        refused(DigitalPrizeProcesses.SEND, sponsorToken, body("digitalPrizeId", UUID.randomUUID().toString(),
            "sentPrizeContent", CONTENT), 404);

        clock.advance(Duration.ofHours(2));
        // A token lasts less than the hours gone by: both signed again.
        sponsorToken = sponsorToken(sponsor);
        token = taker(takerId);
        assertThat(run(DigitalPrizeProcesses.SEND, sponsorToken, body("digitalPrizeId", digitalPrizeId,
            "sentPrizeContent", "  " + CONTENT + "\n", "note", " The link ends after 12/14 ")))
            .containsEntry("status", "DELIVERED");
        Map<String, Object> sent = prize(attemptId);
        assertThat(sent).containsEntry("status", "DELIVERED").containsEntry("delivered_by", DigitalPrizeStatus.BY_SPONSOR)
            .containsEntry("hint", "…7Q2M").containsEntry("send_note", "The link ends after 12/14");
        assertThat((String) sent.get("sealed_content")).isNotBlank().doesNotContain("7Q2M");
        assertThat(at(sent.get("delivered_at"))).isEqualTo(clock.instant());
        assertThat(at(sent.get("confirm_by"))).isEqualTo(clock.instant().plus(Duration.ofDays(7)));
        // The content is in no record: the operation's summary and its kept output.
        assertThat(summaries(DigitalPrizeProcesses.SEND)).isNotEmpty()
            .allSatisfy(s -> assertThat(s).doesNotContain("7Q2M").doesNotContain("tea.example"));
        assertThat(query("SELECT coalesce(r.output::text, '') AS s FROM op_process_result r JOIN op_process p "
            + "ON p.process_seq_id = r.process_seq_id WHERE p.process_name = ?", DigitalPrizeProcesses.SEND))
            .allSatisfy(row -> assertThat((String) row.get("s")).doesNotContain("tea.example"));
        assertThat(query("SELECT payload::text AS s FROM sys_outbox_event WHERE event_type = ?",
            DigitalPrizeProcesses.SENT_EVENT)).isNotEmpty()
            .allSatisfy(row -> assertThat((String) row.get("s")).doesNotContain("tea.example"));
        // Sent once: not again.
        assertThat(codes(refused(DigitalPrizeProcesses.SEND, sponsorToken, body("digitalPrizeId", digitalPrizeId,
            "sentPrizeContent", CONTENT), 422))).containsExactly(RewardCodes.DIGITAL_STATE);

        // Out of the queue, into what was done today: with its hint and the taker's time to confirm.
        assertThat(rows("qb.sponsor.prize-queue", sponsorToken, Map.of())).isEmpty();
        assertThat(rows("qb.sponsor.prizes-done", sponsorToken, Map.of())).singleElement().satisfies(row ->
            assertThat(row).containsEntry("kind", "DIGITAL").containsEntry("how", "SENT").containsEntry("hint", "…7Q2M")
                .containsEntry("description", "Tea class").containsEntry("confirmed", false).doesNotContainKey("sealedContent"));

        // The taker is told, opens it (the content as sent, stripped) and confirms it.
        deliverEvents();
        assertThat(InboxItSupport.kindsOf(takerId)).containsExactly("DIGITAL_DUE", "DIGITAL_DELIVERED");
        assertThat(InboxItSupport.messagesOf(takerId)).allSatisfy(message ->
            assertThat(String.valueOf(message.get("body"))).doesNotContain("tea.example"));
        Map<String, Object> view = (Map<String, Object>) run("QB_ATTEMPT_RESULT", token, body("attemptId", attemptId))
            .get("digital");
        // Taker canvas v250: the sponsor's note reaches the taker, on the result (③) and in the history (⑯f).
        assertThat(view).containsEntry("status", "DELIVERED").containsEntry("hint", "…7Q2M")
            .containsEntry("sponsorNote", "The link ends after 12/14").doesNotContainKey("prizeContent");
        assertThat(rows("qb.app.history", token, Map.of("at", clock.instant().toString()))).singleElement()
            .satisfies(row -> assertThat(row).containsEntry("digitalStatus", "DELIVERED")
                .containsEntry("digitalNote", "The link ends after 12/14"));
        Map<String, Object> opened = (Map<String, Object>) runWithKey(DigitalPrizeProcesses.OPEN, token,
            body("digitalPrizeId", digitalPrizeId), UUID.randomUUID().toString()).get("output");
        assertThat(opened).containsEntry("prizeContent", CONTENT).containsEntry("status", "DELIVERED");
        assertThat(run(DigitalPrizeProcesses.CONFIRM, token, body("digitalPrizeId", digitalPrizeId)))
            .containsEntry("status", "CONFIRMED");
        assertThat(rows("qb.sponsor.prizes-done", sponsorToken, Map.of())).singleElement()
            .satisfies(row -> assertThat(row).containsEntry("confirmed", true));
        deliverEvents();
        assertThat(InboxItSupport.kindsOf(sponsor)).contains("DIGITAL_CONFIRMED");

        // Only ever inserted into: owed, sent, opened, confirmed.
        assertThat(query("SELECT count(*) AS n FROM qb_digital_prize_version WHERE attempt_id = ?", attemptId)
            .getFirst().get("n")).isEqualTo(4L);
        assertThat(query("SELECT coalesce(n_tup_upd, 0) + coalesce(n_tup_del, 0) AS changed FROM pg_stat_user_tables "
            + "WHERE schemaname = current_schema() AND relname = 'qb_digital_prize_version'").getFirst().get("changed"))
            .satisfies(changed -> assertThat(((Number) changed).longValue()).isZero());
        assertBooksBalance();
    }

    @Test
    void aPrizeFoundUndeliveredIsSentAgainEvenPastItsTimeToSend() {
        String sponsor = newSponsor(unique("s-q33b-again"));
        String sponsorToken = sponsorToken(sponsor);
        String[] winner = won(sponsor, "Again week");
        String token = winner[1];
        String attemptId = winner[2];
        String digitalPrizeId = String.valueOf(prize(attemptId).get("digital_prize_id"));
        run(DigitalPrizeProcesses.SEND, sponsorToken, body("digitalPrizeId", digitalPrizeId,
            "sentPrizeContent", "FIRST-CODE-AAAA", "note", "Use it at the till"));
        run(DigitalPrizeProcesses.DISPUTE, token, body("digitalPrizeId", digitalPrizeId, "note", "It did not work"));
        // Disputed: the platform decides; the sponsor cannot send over it.
        assertThat(codes(refused(DigitalPrizeProcesses.SEND, sponsorToken, body("digitalPrizeId", digitalPrizeId,
            "sentPrizeContent", "SECOND-CODE-BBBB"), 422))).containsExactly(RewardCodes.DIGITAL_STATE);
        assertThat(run(DigitalPrizeProcesses.RESOLVE, digitalAdmin(), body("digitalPrizeId", digitalPrizeId,
            "resolution", "UNDELIVERED"))).containsEntry("status", "DUE");
        // What was sent goes, its note with it: the taker is not shown a note for a prize they do not have.
        assertThat(prize(attemptId)).containsEntry("send_note", null).containsEntry("hint", null);

        // Owed again and past its time to send (the page says 已过期): it still sends.
        clock.advance(Duration.ofDays(4));
        assertThat(at(prize(attemptId).get("send_by"))).isBefore(clock.instant());
        sponsorToken = sponsorToken(sponsor);
        assertThat(run(DigitalPrizeProcesses.SEND, sponsorToken, body("digitalPrizeId", digitalPrizeId,
            "sentPrizeContent", "SECOND-CODE-BBBB", "note", "Sorry for the wait"))).containsEntry("status", "DELIVERED");
        assertThat(prize(attemptId)).containsEntry("hint", "…BBBB").containsEntry("send_note", "Sorry for the wait");
        assertThat(run(DigitalPrizeProcesses.OPEN, taker(winner[0]), body("digitalPrizeId", digitalPrizeId)))
            .containsEntry("prizeContent", "SECOND-CODE-BBBB");
    }
}
