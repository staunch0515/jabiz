package com.jabiz.quizbuks.it;

import com.icegreen.greenmail.junit5.GreenMailExtension;
import com.icegreen.greenmail.util.ServerSetup;
import com.jabiz.job.JobDefinition;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.conversation.ConversationProcesses;
import com.jabiz.quizbuks.messaging.MailProcesses;
import com.jabiz.quizbuks.publishing.RewardMethod;
import com.jabiz.quizbuks.reward.RedemptionProcesses;
import com.jabiz.runtime.job.JobRunner;
import com.jabiz.runtime.test.TestTokens;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.RegisterExtension;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;

import java.time.Duration;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Q119v (the requester's ruling R2, board S38): the two notifications of the {@code sponsor} entry that something waits
 * for the Sponsor, {@code qb.prize-claim.waiting} (a Scholar's claim to confirm) and {@code qb.conversation.new} (a
 * Scholar started a conversation). Each goes at most once an hour per Sponsor and kind ({@code qb_mail_notice}); one
 * within the hour is marked pending and sent by the job {@value MailProcesses#WAITING_JOB} once the hour has passed,
 * only while something of its kind still waits.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.MOCK, properties = {
    "jabiz.mail.enabled=true", "jabiz.mail.from=quizbuks@example.com",
    "jabiz.mail.base-url=https://quizbuks.example.com",
    "spring.mail.host=localhost", "spring.mail.port=3054"})
class SponsorWaitingMailIT extends InboxItSupport {

    @RegisterExtension
    static final GreenMailExtension MAIL = new GreenMailExtension(new ServerSetup(3054, null,
        ServerSetup.PROTOCOL_SMTP));

    private static final String SPONSOR = "https://quizbuks.example.com/sponsor/";

    @Autowired
    @Qualifier("qbMailWaitingDueJob")
    JobDefinition<MailProcesses.WaitingDueInput> waitingDueJob;

    private JobRunner.JobRun runWaitingDue() {
        execute("UPDATE jabiz_shedlock SET lock_until = locked_at");
        JobRunner.JobRun run = jobs.execute(waitingDueJob, clock.instant());
        deliverEvents();
        return run;
    }

    private static String fresh(String prefix) {
        return prefix + "-" + UUID.randomUUID().toString().substring(0, 8);
    }

    private static Map<String, Object> notice(String recipientId, String kind) {
        return query("SELECT last_sent_at, pending FROM qb_mail_notice WHERE recipient_id = ? AND kind = ?",
            recipientId, kind).getFirst();
    }

    private static List<Object> sent(String userId, String template) {
        return query("""
            SELECT (SELECT a.outcome FROM sys_mail_attempt a WHERE a.message_id = m.message_id
                ORDER BY a.attempt_no DESC LIMIT 1) AS outcome
            FROM sys_mail_message m WHERE m.user_id = ?::uuid AND m.template = ?
            ORDER BY m.created_time, m.message_id""", userId, template).stream().map(row -> row.get("outcome"))
            .toList();
    }

    private static String lastText(String address) {
        MimeMessage message = Arrays.stream(MAIL.getReceivedMessages()).filter(m -> {
            try {
                return m.getAllRecipients()[0].toString().equalsIgnoreCase(address);
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
        }).reduce((a, b) -> b).orElseThrow();
        try {
            return com.icegreen.greenmail.util.GreenMailUtil.getBody(message).replace("=\r\n", "").replace("=3D", "=");
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    /** A Scholar who passed the Sponsor's prize publication, and the prize's redemption. */
    private record Winner(String userId, String redemptionId) {}

    private Winner winner(String publicationId, String printed) {
        String userId = newTaker(fresh("t-q119v"), "JP");
        String token = taker(userId);
        String attemptId = (String) start(token, publicationId).get("attemptId");
        clock.advance(Duration.ofSeconds(1));
        assertThat(submit(token, attemptId, answers(true, true))).containsEntry("rewardStatus", "REDEEM");
        deliverEvents();
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> prizes = (List<Map<String, Object>>) run(RedemptionProcesses.CHECK, token,
            body("scannedKey", printed)).get("prizes");
        return new Winner(userId, (String) prizes.getFirst().get("redemptionId"));
    }

    private void claim(Winner winner, String printed) {
        // A token issued now: the clock moves on by the hour, past an earlier token's life.
        assertThat(run(RedemptionProcesses.CLAIM, taker(winner.userId()), body("scannedKey", printed, "redemptionId",
            winner.redemptionId()))).containsEntry("status", "CLAIMED");
    }

    @Test
    void aClaimToConfirmIsMailedAtMostOnceAnHourAndTheDeferredOneOnlyWhileAClaimStillWaits() {
        String name = fresh("s-q119v-prize");
        String sponsor = newSponsor(name);
        run(com.jabiz.quizbuks.publishing.RewardMethodProcesses.SET, TestTokens.bearer(tokens, "q119v-admin",
            QbPermissions.ADMIN_REWARD_METHODS), body("userId", sponsor, "methods",
            List.of(RewardMethod.PLATFORM, RewardMethod.OFFLINE_REDEEM), "note", "Q119v"));
        Map<String, Object> overrides = new LinkedHashMap<>();
        overrides.put("regions", List.of("GLOBAL"));
        overrides.put("rewardMethod", RewardMethod.OFFLINE_REDEEM);
        overrides.put("redeemDescription", "A coffee at our counter");
        String publicationId = livePublication(sponsor, "Q119v prizes", overrides);
        String printed = (String) run(RedemptionProcesses.ISSUE, sponsorToken(sponsor), body("kind", "PRINTED"))
            .get("redeemKey");
        Winner aki = winner(publicationId, printed);
        Winner ren = winner(publicationId, printed);
        Winner yu = winner(publicationId, printed);
        String template = "qb.prize-claim.waiting";
        assertThat(sent(sponsor, template)).isEmpty();

        // The first claim: mailed at once, with the link to the prizes.
        claim(aki, printed);
        deliverEvents();
        assertThat(sent(sponsor, template)).containsExactly("SENT");
        assertThat(lastText(name.toLowerCase() + "@example.com")).contains(SPONSOR + "scholars/prizes");
        assertThat(notice(sponsor, MailProcesses.PRIZE_CLAIM_NOTICE)).containsEntry("pending", false);

        // Another within the hour: nothing sent, marked pending; the job finds nothing due before the hour.
        advance(Duration.ofMinutes(55));
        claim(ren, printed);
        deliverEvents();
        assertThat(sent(sponsor, template)).hasSize(1);
        assertThat(notice(sponsor, MailProcesses.PRIZE_CLAIM_NOTICE)).containsEntry("pending", true);
        runWaitingDue();
        assertThat(sent(sponsor, template)).hasSize(1);

        // The hour has passed and Ren's claim still waits: the deferred mail goes, the mark is cleared.
        advance(Duration.ofMinutes(6));
        assertThat(runWaitingDue().items().succeeded()).isPositive();
        assertThat(sent(sponsor, template)).containsExactly("SENT", "SENT");
        assertThat(notice(sponsor, MailProcesses.PRIZE_CLAIM_NOTICE)).containsEntry("pending", false);
        runWaitingDue();
        assertThat(sent(sponsor, template)).hasSize(2);

        // Within the new hour again, but the claim's ten minutes are over when the hour passes: only the mark goes.
        advance(Duration.ofMinutes(30));
        claim(yu, printed);
        deliverEvents();
        assertThat(notice(sponsor, MailProcesses.PRIZE_CLAIM_NOTICE)).containsEntry("pending", true);
        advance(Duration.ofMinutes(31));
        runWaitingDue();
        assertThat(sent(sponsor, template)).hasSize(2);
        assertThat(notice(sponsor, MailProcesses.PRIZE_CLAIM_NOTICE)).containsEntry("pending", false);
    }

    @Test
    void aNewConversationIsMailedAtMostOnceAnHourAndTheDeferredOneAfterTheHour() {
        String name = fresh("s-q119v-talk");
        String sponsor = newSponsor(name);
        credit(sponsor, 1_000);
        String publication = livePublication(sponsor, "Q119v talk", Map.of("regions", List.of("GLOBAL")));
        String first = newTaker(fresh("t-q119v-a"), "JP");
        String second = newTaker(fresh("t-q119v-b"), "JP");
        play(first, publication, true, true);
        play(second, publication, true, true);
        deliverEvents();
        String template = "qb.conversation.new";

        run(ConversationProcesses.OPEN, taker(first), body("publicationId", publication, "body", "Hello"));
        deliverEvents();
        assertThat(sent(sponsor, template)).containsExactly("SENT");
        assertThat(lastText(name.toLowerCase() + "@example.com")).contains(SPONSOR + "scholars/conversations");

        // A second Scholar within the hour: deferred.
        advance(Duration.ofMinutes(20));
        run(ConversationProcesses.OPEN, taker(second), body("publicationId", publication, "body", "Hi there"));
        deliverEvents();
        assertThat(sent(sponsor, template)).hasSize(1);
        assertThat(notice(sponsor, MailProcesses.CONVERSATION_NOTICE)).containsEntry("pending", true);

        advance(Duration.ofMinutes(41));
        assertThat(runWaitingDue().items().succeeded()).isPositive();
        assertThat(sent(sponsor, template)).containsExactly("SENT", "SENT");
        assertThat(notice(sponsor, MailProcesses.CONVERSATION_NOTICE)).containsEntry("pending", false);
    }
}
