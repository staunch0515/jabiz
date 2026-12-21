package com.jabiz.quizbuks.it;

import com.icegreen.greenmail.configuration.GreenMailConfiguration;
import com.icegreen.greenmail.junit5.GreenMailExtension;
import com.icegreen.greenmail.util.GreenMailUtil;
import com.icegreen.greenmail.util.ServerSetup;
import com.jabiz.job.JobDefinition;
import com.jabiz.quizbuks.invitation.InvitationProcesses;
import com.jabiz.runtime.job.JobRunner;
import com.jabiz.runtime.test.TestPushService;
import com.jabiz.runtime.task.MailMessage;
import com.jabiz.mail.MailSenderSettings;
import com.jabiz.runtime.task.MailSenderTimeouts;
import com.jabiz.runtime.task.MailSenders;
import jakarta.mail.Address;
import jakarta.mail.SendFailedException;
import jakarta.mail.internet.InternetAddress;
import org.eclipse.angus.mail.smtp.SMTPAddressFailedException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.RegisterExtension;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.time.Duration;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Invitation-only publications (docs/quizbuks/plans/Q25-invitations.md): a sponsor publishes for a list of addresses
 * instead of regions; the list grows within its limit and loses only invitations nobody started; sending queues one
 * mail per address within the sponsor's daily quota, and the job sends each with a one-time sign-in link (platform
 * decision D55) that opens the invitee's account at the publication's page; only an invitee starts the publication,
 * which neither the feed nor the public page lists; the answer's time, score and reward are written on the
 * invitation. The limits are lowered for the test.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.MOCK, properties = {
    "jabiz.mail.enabled=true", "jabiz.mail.from=quizbuks@example.com",
    "jabiz.mail.base-url=https://quizbuks.example.com",
    "spring.mail.host=localhost", "spring.mail.port=3048",
    "jabiz.security.entries.app.self-registration=true",
    "quizbuks.invitations.max-per-publication=4",
    "quizbuks.invitations.sends-per-day=3",
    // T2 (board ㉚): the invitation's push to an invitee who has an account.
    "spring.profiles.active=push", "JABIZ_PUSH_SUBJECT=mailto:push@example.com"})
class InvitationIT extends InboxItSupport {

    static final String[] VAPID = TestPushService.vapidKeys();

    @DynamicPropertySource
    static void pushKeys(DynamicPropertyRegistry registry) {
        registry.add("JABIZ_PUSH_PUBLIC_KEY", () -> VAPID[0]);
        registry.add("JABIZ_PUSH_PRIVATE_KEY", () -> VAPID[1]);
    }

    /** The push notifications queued for a user: their template and link. */
    private static List<String> pushesOf(String userId) {
        return query("""
            SELECT payload->>'template' AS template, payload->>'link' AS link FROM sys_outbox_event
            WHERE event_type = 'jabiz.push.queued' AND payload->>'userId' = ? ORDER BY event_seq""", userId).stream()
            .map(row -> row.get("template") + " " + row.get("link")).toList();
    }

    private static String userIdOf(String email) {
        List<Map<String, Object>> rows = query("SELECT DISTINCT ON (user_id) user_id::text AS id FROM "
            + "sec_user_version WHERE lower(email) = lower(?) ORDER BY user_id, version_no DESC", email);
        return rows.isEmpty() ? null : String.valueOf(rows.getFirst().get("id"));
    }

    /**
     * How long a test mail server may take to start. GreenMail's default (2 s) is too short on a busy CI runner: the
     * SMTPS server, which makes its key at startup, once missed it there and failed the class before any test ran.
     */
    static final long MAIL_SERVER_STARTUP_MILLIS = Duration.ofSeconds(20).toMillis();

    @RegisterExtension
    static final GreenMailExtension MAIL = new GreenMailExtension(patient(new ServerSetup(3048, null,
        ServerSetup.PROTOCOL_SMTP)));

    /** The sponsors' own server (Q29): invitations leave through it, never through the platform's. */
    @RegisterExtension
    static final GreenMailExtension SHOP = new GreenMailExtension(patient(new ServerSetup(3467, null,
        ServerSetup.PROTOCOL_SMTPS))).withConfiguration(GreenMailConfiguration.aConfig()
        .withUser("shop@example.com", "shop", "shop-secret-1"));

    /** The server's setup with the longer startup time. */
    static ServerSetup patient(ServerSetup setup) {
        setup.setServerStartupTimeout(MAIL_SERVER_STARTUP_MILLIS);
        return setup;
    }

    static final Pattern LINK = Pattern.compile(
        "https://quizbuks\\.example\\.com/taker/auth/email-link\\?entry=app&token=([A-Za-z0-9_-]+)&to=([^)\\s&]*)");
    static final Pattern UNSUBSCRIBE = Pattern.compile(
        "https://quizbuks\\.example\\.com/taker/mail/unsubscribe\\?token=([A-Za-z0-9_.-]+)");

    /**
     * Q119e-2: the sponsors' server answers RCPT TO for an address starting with "rejected" with 550 5.1.1, as Angus
     * Mail reports it (platform decision D87); every other mail goes out as before.
     */
    @TestConfiguration
    static class RefusingServer {

        @Bean
        @Primary
        MailSenders refusingMailSenders(MailSenderTimeouts timeouts,
            @Value("${jabiz.mail.senders.trust-all-for-tests:false}") boolean trustAll) {
            return new MailSenders(timeouts, trustAll) {
                @Override
                public void send(MailSenderSettings settings, String password, MailMessage message) throws Exception {
                    if (message.to().startsWith("rejected")) {
                        InternetAddress address = new InternetAddress(message.to());
                        throw new SendFailedException("Invalid Addresses",
                            new SMTPAddressFailedException(address, "RCPT TO:<" + message.to() + ">", 550,
                                "550 5.1.1 <" + message.to() + ">: Recipient address rejected: User unknown"),
                            new Address[0], new Address[0], new Address[] {address});
                    }
                    super.send(settings, password, message);
                }
            };
        }
    }

    @Autowired
    @Qualifier("qbInvitationMailJob")
    JobDefinition<InvitationProcesses.InvitationRef> mailJob;

    // ---- helpers ---------------------------------------------------------------------------------------------------

    private String invitedPublication(String sponsorId, String name) {
        return invitedPublication(sponsorId, name, Map.of());
    }

    private String invitedPublication(String sponsorId, String name, Map<String, Object> overrides) {
        Map<String, Object> values = new java.util.HashMap<>(Map.of("audience", "INVITED", "regions", List.of()));
        values.putAll(overrides);
        return livePublication(sponsorId, name, values);
    }

    private Map<String, Object> add(String sponsorId, String publicationId, List<String> emails) {
        return run("QB_INVITATION_ADD", sponsorToken(sponsorId), body("publicationId", publicationId, "emails",
            emails));
    }

    private Map<String, Object> send(String sponsorId, String publicationId) {
        return run("QB_INVITATION_SEND", sponsorToken(sponsorId), body("publicationId", publicationId));
    }

    /** The sponsor's verified mail server (Q29), which the invitations need. */
    private void shopServer(String sponsorId) {
        Map<String, Object> input = new java.util.LinkedHashMap<>();
        input.put("host", "localhost");
        input.put("port", 3467);
        input.put("tls", "SMTPS");
        input.put("username", "shop");
        input.put("password", "shop-secret-1");
        input.put("fromAddress", "shop@example.com");
        input.put("fromName", "The Shop");
        assertThat(run("QB_MAIL_SERVER_SET", sponsorToken(sponsorId), input)).containsEntry("verified", true);
    }

    /** Every mail received by either server (the platform's and the shop's). */
    private static List<MimeMessage> received() {
        List<MimeMessage> all = new java.util.ArrayList<>(Arrays.asList(MAIL.getReceivedMessages()));
        all.addAll(Arrays.asList(SHOP.getReceivedMessages()));
        return all;
    }

    /** Runs the mail job once and delivers the mail it records. */
    private JobRunner.JobRun runMailJob() {
        execute("UPDATE jabiz_shedlock SET lock_until = locked_at");
        JobRunner.JobRun run = jobs.execute(mailJob, clock.instant());
        deliverEvents();
        return run;
    }

    private static List<Map<String, Object>> invitations(String publicationId) {
        return query("SELECT invitation_id, email, status, sent_count, user_id, attempt_id, score, reward "
            + "FROM qb_invitation WHERE publication_id = CAST(? AS uuid) ORDER BY email", publicationId);
    }

    private static Map<String, Object> invitation(String publicationId, String email) {
        return invitations(publicationId).stream().filter(row -> email.equals(row.get("email"))).findFirst()
            .orElseThrow();
    }

    /** The text of the newest mail to an address. */
    private static String textTo(String address) {
        List<MimeMessage> mails = received().stream().filter(m -> {
            try {
                return m.getAllRecipients()[0].toString().equalsIgnoreCase(address);
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
        }).toList();
        assertThat(mails).as("mail to " + address).isNotEmpty();
        return GreenMailUtil.getBody(mails.getLast()).replace("=\r\n", "").replace("=3D", "=");
    }

    private static int mailsTo(String address) {
        return (int) received().stream().filter(m -> {
            try {
                return m.getAllRecipients()[0].toString().equalsIgnoreCase(address);
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
        }).count();
    }

    /** Opens the mailed link: the invitee's session at the app. */
    private String openLink(String address) {
        Matcher link = LINK.matcher(textTo(address));
        assertThat(link.find()).as("a sign-in link to " + address).isTrue();
        Map<String, Object> session = client.post().uri("/api/auth/email-link/confirm")
            // A new address finishes signing up with a name (Q113f-2, platform D84) and a password (board ㉟b2,
            // platform D101); an account's link ignores both.
            .contentType(MediaType.APPLICATION_JSON)
            .bodyValue(Map.of("token", link.group(1), "displayName", "Invitee", "password", "invitee-pass-2026"))
            .exchange().expectStatus().isOk().expectBody(MAP).returnResult().getResponseBody();
        assertThat(session).containsEntry("status", "SIGNED_IN");
        return "Bearer " + session.get("accessToken");
    }

    private Map<String, Object> page(String token, String publicationId) {
        List<Map<String, Object>> rows = items("qb.app.publication", token, Map.of("params", Map.of("publicationId",
            publicationId, "at", clock.instant().toString())));
        return rows.isEmpty() ? null : rows.getFirst();
    }

    private static String email(String prefix) {
        return unique(prefix).toLowerCase() + "@example.com";
    }

    // ---- tests -----------------------------------------------------------------------------------------------------

    @Test
    void anInvitedPublicationIsAnsweredByItsInviteesOnly() {
        String sponsor = sponsorA();
        credit(sponsor, 100_000);
        shopServer(sponsor);
        String publicationId = invitedPublication(sponsor, "Invited");
        assertThat(card(publicationId)).containsEntry("audience", "INVITED").containsEntry("regions", "GLOBAL");
        String alice = email("alice");
        String bob = email("bob");

        // The list: added in any case, duplicates and known addresses skipped, nothing but addresses.
        assertThat(add(sponsor, publicationId, List.of(" " + alice.toUpperCase() + " ", bob, alice)))
            .containsEntry("added", 2).containsEntry("skipped", 0).containsEntry("total", 2);
        assertThat(add(sponsor, publicationId, List.of(bob))).containsEntry("added", 0).containsEntry("skipped", 1)
            .containsEntry("total", 2);
        assertThat(codes(refused("QB_INVITATION_ADD", sponsorToken(sponsor), body("publicationId", publicationId,
            "emails", List.of("not an address")), 422))).containsExactly("QB_INVITATION_EMAIL");
        assertThat(invitations(publicationId)).extracting(row -> row.get("email"), row -> row.get("status"))
            .containsExactly(org.assertj.core.groups.Tuple.tuple(alice, "ADDED"),
                org.assertj.core.groups.Tuple.tuple(bob, "ADDED"));

        // Neither the feed nor the public page lists it; a taker who is not invited cannot start it.
        String stranger = taker(newTaker(unique("stranger"), "JP"));
        assertThat(feed(stranger, "JP", Map.of())).extracting(row -> row.get("publicationId"))
            .doesNotContain(publicationId);
        assertThat(page(stranger, publicationId)).isNull();
        assertThat(codes(refused("QB_ATTEMPT_START", stranger, body("publicationId", publicationId), 422)))
            .containsExactly("QB_NOT_INVITED");
        client.get().uri("/api/public/queries/qb.public.publication?p.publicationId=" + publicationId).exchange()
            .expectStatus().isOk().expectBody().jsonPath("$.items").isEmpty();

        // Nor the tiers (its card's GLOBAL stands in for no region, Q25 review M1).
        assertThat(items("qb.app.publication-tiers", stranger, Map.of("params", Map.of("publicationId", publicationId,
            "at", clock.instant().toString(), "country", "JP")))).isEmpty();
        // Since Q119e (B2) the sponsor may pick it for a notice; who receives one is tested below.
        assertThat(items("qb.sponsor.broadcast-publications", sponsorToken(sponsor), Map.of("params",
            Map.of("at", clock.instant().toString())))).filteredOn(row -> publicationId.equals(row.get("publicationId")))
            .singleElement().satisfies(row -> assertThat(row).containsEntry("audience", "INVITED"));
        // An account that merely carries the invited address, without having verified it, is not the invitee.
        String claimantName = unique("claimant");
        String claimant = taker(newTaker(claimantName, "JP"));
        add(sponsor, publicationId, List.of(claimantName.toLowerCase() + "@example.com"));
        assertThat(codes(refused("QB_ATTEMPT_START", claimant, body("publicationId", publicationId), 422)))
            .containsExactly("QB_NOT_INVITED");
        run("QB_INVITATION_REMOVE", sponsorToken(sponsor), body("invitationId",
            invitation(publicationId, claimantName.toLowerCase() + "@example.com").get("invitation_id")));

        // Sent: queued within the quota, then the job mails each with its sign-in link and an unsubscribe link.
        assertThat(send(sponsor, publicationId)).containsEntry("queued", 2).containsEntry("remainingToday", 1);
        assertThat(codes(refused("QB_INVITATION_SEND", sponsorToken(sponsor), body("publicationId", publicationId),
            422))).containsExactly("QB_INVITATION_NONE");
        JobRunner.JobRun run = runMailJob();
        assertThat(run.items().succeeded()).isEqualTo(2);
        assertThat(invitation(publicationId, alice)).containsEntry("status", "SENT");
        assertThat(((Number) invitation(publicationId, alice).get("sent_count")).intValue()).isEqualTo(1);
        String mail = textTo(alice);
        assertThat(mail).contains("Invited").contains("Kudos");
        assertThat(UNSUBSCRIBE.matcher(mail).find()).as("an unsubscribe link").isTrue();
        Matcher link = LINK.matcher(mail);
        assertThat(link.find()).isTrue();
        assertThat(link.group(2)).isEqualTo("%2Ftaker%2Fp%2F" + publicationId);
        // The link carries no language (the rule of 2026-12-14: the app follows the Taker's interface language).
        assertThat(mail).doesNotContain("&lang=");
        // Nothing waits any more: the job has nothing to do.
        assertThat(runMailJob().items().selected()).isZero();

        // Alice opens her link: a verified taker's account, the page shown to her, the attempt started on the
        // invitation, and the answer recorded on it.
        String aliceToken = openLink(alice);
        assertThat(page(aliceToken, publicationId)).isNull();
        run("QB_VIEW", aliceToken, body("publicationId", publicationId));
        assertThat(page(aliceToken, publicationId)).containsEntry("audience", "INVITED").containsEntry("invited", true)
            .containsEntry("canStart", true);
        assertThat(invitation(publicationId, alice).get("user_id")).isNotNull();
        String attemptId = (String) start(aliceToken, publicationId).get("attemptId");
        assertThat(invitation(publicationId, alice)).containsEntry("status", "STARTED")
            .containsEntry("attempt_id", attemptId);
        // Started: the sponsor may not remove it any more; Bob's, unanswered, goes.
        String aliceInvitation = String.valueOf(invitation(publicationId, alice).get("invitation_id"));
        assertThat(codes(refused("QB_INVITATION_REMOVE", sponsorToken(sponsor), body("invitationId",
            aliceInvitation), 422))).containsExactly("QB_INVITATION_STATE");
        clock.advance(Duration.ofSeconds(1));
        Map<String, Object> result = submit(aliceToken, attemptId, answers(true, true));
        assertThat(result).containsEntry("score", 5);
        Map<String, Object> answered = invitation(publicationId, alice);
        assertThat(answered).containsEntry("status", "ANSWERED");
        assertThat(((Number) answered.get("score")).intValue()).isEqualTo(5);
        assertThat(((Number) answered.get("reward")).intValue()).isEqualTo(((Number) result.get("reward"))
            .intValue());
        assertThat(items("qb.sponsor.invitations", sponsorToken(sponsor), Map.of("params", Map.of("publicationId",
            publicationId)))).extracting(row -> row.get("email"), row -> row.get("status"))
            .contains(org.assertj.core.groups.Tuple.tuple(alice, "ANSWERED"));
        assertThat(items("qb.sponsor.invitation-summary", sponsorToken(sponsor), Map.of("params",
            Map.of("publicationId", publicationId)))).singleElement().satisfies(row -> {
                assertThat(((Number) row.get("total")).intValue()).isEqualTo(2);
                assertThat(((Number) row.get("answered")).intValue()).isEqualTo(1);
                assertThat(((Number) row.get("sent")).intValue()).isEqualTo(1);
            });

        // Bob's invitation is removed; his link still signs him in, but the publication refuses him.
        String bobInvitation = String.valueOf(invitation(publicationId, bob).get("invitation_id"));
        run("QB_INVITATION_REMOVE", sponsorToken(sponsor), body("invitationId", bobInvitation));
        assertThat(invitations(publicationId)).hasSize(1);
        String bobToken = openLink(bob);
        assertThat(codes(refused("QB_ATTEMPT_START", bobToken, body("publicationId", publicationId), 422)))
            .containsExactly("QB_NOT_INVITED");
        assertThat(page(bobToken, publicationId)).isNull();

        // Another sponsor sees and changes nothing of the list.
        String other = sponsorB();
        refused("QB_INVITATION_ADD", sponsorToken(other), body("publicationId", publicationId, "emails",
            List.of(email("eve"))), 404);
        refused("QB_INVITATION_REMOVE", sponsorToken(other), body("invitationId", aliceInvitation), 404);
        assertThat(items("qb.sponsor.invitations", sponsorToken(other), Map.of("params", Map.of("publicationId",
            publicationId)))).isEmpty();

        // T2 (board ㉚): the first mails had no account to push to; Alice, now with an account on her verified
        // address, gets a push beside the next invitation's mail, leading to the publication.
        String aliceId = userIdOf(alice);
        // Alice also won prizes above (qb.prize-won): only the invitations are looked at here.
        assertThat(pushesOf(aliceId)).filteredOn(push -> push.startsWith("qb.invitation")).isEmpty();
        String next = invitedPublication(sponsor, "Invited again");
        add(sponsor, next, List.of(alice));
        assertThat(send(sponsor, next)).containsEntry("queued", 1);
        assertThat(runMailJob().items().succeeded()).isEqualTo(1);
        assertThat(pushesOf(aliceId)).filteredOn(push -> push.startsWith("qb.invitation"))
            .containsExactly("qb.invitation p/" + next);
    }

    @Test
    void theListAndTheDailySendsAreLimited() {
        String sponsor = newSponsor(unique("s-limits"));
        shopServer(sponsor);
        credit(sponsor, 100_000);
        String publicationId = invitedPublication(sponsor, "Limited");
        // Sent while live only: a scheduled publication's page shows nobody anything yet.
        String scheduled = invitedPublication(sponsor, "Scheduled",
            Map.of("startAt", clock.instant().plus(Duration.ofDays(1))));
        add(sponsor, scheduled, List.of(email("later")));
        assertThat(codes(refused("QB_INVITATION_SEND", sponsorToken(sponsor), body("publicationId", scheduled), 422)))
            .containsExactly("QB_INVITATION_NOT_OPEN");
        // Four at most on the list.
        assertThat(codes(refused("QB_INVITATION_ADD", sponsorToken(sponsor), body("publicationId", publicationId,
            "emails", List.of(email("a"), email("b"), email("c"), email("d"), email("e"))), 422)))
            .containsExactly("QB_INVITATION_LIMIT");
        assertThat(add(sponsor, publicationId, List.of(email("a"), email("b"), email("c"), email("d"))))
            .containsEntry("added", 4);
        assertThat(codes(refused("QB_INVITATION_ADD", sponsorToken(sponsor), body("publicationId", publicationId,
            "emails", List.of(email("e"))), 422))).containsExactly("QB_INVITATION_LIMIT");
        // Three sends a day: four wait, so nothing goes until tomorrow (the quota is the sponsor's across publications).
        assertThat(codes(refused("QB_INVITATION_SEND", sponsorToken(sponsor), body("publicationId", publicationId),
            422))).containsExactly("QB_INVITATION_QUOTA");
        String remove = String.valueOf(invitations(publicationId).getFirst().get("invitation_id"));
        run("QB_INVITATION_REMOVE", sponsorToken(sponsor), body("invitationId", remove));
        assertThat(send(sponsor, publicationId)).containsEntry("queued", 3).containsEntry("remainingToday", 0);
        // Paused before the job ran: no link goes out, the rows wait as ADDED for the sponsor to send again.
        run("QB_PUBLICATION_PAUSE", sponsorToken(sponsor), body("publicationId", publicationId));
        int mailsBefore = MAIL.getReceivedMessages().length;
        assertThat(runMailJob().items().succeeded()).isEqualTo(3);
        assertThat(invitations(publicationId)).extracting(row -> row.get("status")).containsOnly("ADDED");
        assertThat(MAIL.getReceivedMessages()).hasSize(mailsBefore);
        run("QB_PUBLICATION_RESUME", sponsorToken(sponsor), body("publicationId", publicationId));
        String another = invitedPublication(sponsor, "Limited too");
        add(sponsor, another, List.of(email("f")));
        assertThat(codes(refused("QB_INVITATION_SEND", sponsorToken(sponsor), body("publicationId", another), 422)))
            .containsExactly("QB_INVITATION_QUOTA");
        clock.advance(Duration.ofDays(1));
        assertThat(send(sponsor, another)).containsEntry("queued", 1).containsEntry("remainingToday", 2);
        assertThat(query("SELECT day, sent FROM qb_invitation_quota WHERE sponsor_id = ? ORDER BY day", sponsor))
            .hasSize(2);
    }

    /**
     * Q119e (S19b): a sent invitation is sent again only a day after the last time, three times at most, within the
     * day's quota; the list groups its rows as the page's filters do, says who passed and who took the prize, and a
     * bounced address (recorded by Q119e-2's delivery) is shown with its reason and may be removed.
     */
    @Test
    void anInvitationIsResentADayLaterThreeTimesAtMost() {
        String sponsor = newSponsor(unique("s-resend"));
        shopServer(sponsor);
        credit(sponsor, 100_000);
        String publicationId = invitedPublication(sponsor, "Resent",
            Map.of("endAt", clock.instant().plus(Duration.ofDays(10))));
        String alice = email("r-alice");
        String bob = email("r-bob");
        add(sponsor, publicationId, List.of(alice, bob));
        String aliceId = String.valueOf(invitation(publicationId, alice).get("invitation_id"));
        String bobId = String.valueOf(invitation(publicationId, bob).get("invitation_id"));
        // Not sent yet: there is nothing to send again.
        assertThat(codes(refused(InvitationProcesses.RESEND, sponsorToken(sponsor), body("invitationId", aliceId), 422)))
            .containsExactly("QB_INVITATION_STATE");
        assertThat(send(sponsor, publicationId)).containsEntry("queued", 2).containsEntry("remainingToday", 1);
        String day = String.valueOf(query("SELECT day FROM qb_invitation_quota WHERE sponsor_id = ?", sponsor)
            .getFirst().get("day"));
        assertThat(items("qb.sponsor.invitation-quota", sponsorToken(sponsor), Map.of("params", Map.of("day", day))))
            .singleElement().satisfies(row -> assertThat(((Number) row.get("sent")).intValue()).isEqualTo(2));
        runMailJob();
        assertThat(mailsTo(alice)).isEqualTo(1);
        // Too soon: a day must pass since the last send.
        assertThat(codes(refused(InvitationProcesses.RESEND, sponsorToken(sponsor), body("invitationId", aliceId), 422)))
            .containsExactly("QB_INVITATION_RESEND_TOO_SOON");

        // The next day: sent again, counted in the day's quota; once it is used up, nothing more goes.
        clock.advance(Duration.ofDays(1));
        assertThat(run(InvitationProcesses.RESEND, sponsorToken(sponsor), body("invitationId", aliceId)))
            .containsEntry("queued", 1).containsEntry("remainingToday", 2);
        assertThat(invitation(publicationId, alice)).containsEntry("status", "QUEUED");
        add(sponsor, publicationId, List.of(email("r-carol"), email("r-dave")));
        assertThat(send(sponsor, publicationId)).containsEntry("queued", 2).containsEntry("remainingToday", 0);
        assertThat(codes(refused(InvitationProcesses.RESEND, sponsorToken(sponsor), body("invitationId", bobId), 422)))
            .containsExactly("QB_INVITATION_QUOTA");
        runMailJob();
        assertThat(mailsTo(alice)).isEqualTo(2);
        assertThat(((Number) invitation(publicationId, alice).get("sent_count")).intValue()).isEqualTo(2);
        clock.advance(Duration.ofDays(1));
        run(InvitationProcesses.RESEND, sponsorToken(sponsor), body("invitationId", aliceId));
        runMailJob();
        assertThat(((Number) invitation(publicationId, alice).get("sent_count")).intValue()).isEqualTo(3);
        clock.advance(Duration.ofDays(1));
        assertThat(codes(refused(InvitationProcesses.RESEND, sponsorToken(sponsor), body("invitationId", aliceId), 422)))
            .containsExactly("QB_INVITATION_RESEND_LIMIT");
        // Another sponsor cannot send someone else's invitation.
        refused(InvitationProcesses.RESEND, sponsorToken(sponsorB()), body("invitationId", bobId), 404);

        // Bob's address bounces; the list shows it under 退回 with the reason, and it may be removed.
        execute("UPDATE qb_invitation SET status = 'BOUNCED', bounced_at = ?, bounce_reason = ? "
            + "WHERE CAST(invitation_id AS text) = ?", java.sql.Timestamp.from(clock.instant()),
            "550 5.1.1 no such user", bobId);
        assertThat(items("qb.sponsor.invitations", sponsorToken(sponsor), Map.of("params", Map.of("publicationId", publicationId,
            "group", "BOUNCED")))).singleElement().satisfies(row -> {
                assertThat(row).containsEntry("email", bob).containsEntry("status", "BOUNCED")
                    .containsEntry("bounceReason", "550 5.1.1 no such user");
                assertThat(row.get("bouncedAt")).isNotNull();
            });
        assertThat(items("qb.sponsor.invitations", sponsorToken(sponsor), Map.of("params", Map.of("publicationId", publicationId,
            "group", "SENT")))).extracting(row -> row.get("email")).hasSize(3).doesNotContain(bob);
        assertThat(items("qb.sponsor.invitations", sponsorToken(sponsor), Map.of("params", Map.of("publicationId", publicationId,
            "group", "UNSENT")))).isEmpty();
        assertThat(items("qb.sponsor.invitation-summary", sponsorToken(sponsor), Map.of("params",
            Map.of("publicationId", publicationId)))).singleElement().satisfies(row -> {
                assertThat(((Number) row.get("bounced")).intValue()).isEqualTo(1);
                assertThat(((Number) row.get("passed")).intValue()).isZero();
            });
        assertThat(items("qb.sponsor.invited-publications", sponsorToken(sponsor), Map.of("params", Map.of())))
            .filteredOn(row -> publicationId.equals(row.get("publicationId"))).singleElement()
            .satisfies(row -> {
                assertThat(((Number) row.get("listed")).intValue()).isEqualTo(4);
                // Credits are no named prize: the page calls it 奖品.
                assertThat(row.get("prize")).isNull();
                assertThat(row.get("prizeName")).isNull();
            });
        run("QB_INVITATION_REMOVE", sponsorToken(sponsor), body("invitationId", bobId));
        assertThat(invitations(publicationId)).extracting(row -> row.get("email")).doesNotContain(bob);

        // Alice answers and passes: the list says so.
        String aliceToken = openLink(alice);
        run("QB_VIEW", aliceToken, body("publicationId", publicationId));
        String attemptId = (String) start(aliceToken, publicationId).get("attemptId");
        clock.advance(Duration.ofSeconds(1));
        submit(aliceToken, attemptId, answers(true, true));
        assertThat(items("qb.sponsor.invitations", sponsorToken(sponsor), Map.of("params", Map.of("publicationId", publicationId,
            "group", "STARTED")))).singleElement().satisfies(row -> assertThat(row).containsEntry("email", alice)
                .containsEntry("passed", true));
        assertThat(items("qb.sponsor.invitation-summary", sponsorToken(sponsor), Map.of("params",
            Map.of("publicationId", publicationId)))).singleElement()
            .satisfies(row -> assertThat(((Number) row.get("passed")).intValue()).isEqualTo(1));
    }

    /**
     * Q119e-2 (board S19b): when the receiving server refuses an invitation's address as it is sent, the platform's
     * jabiz.mail.refused hands back the invitation's id and the invitation becomes BOUNCED with the reason: listed under
     * 退回, never resent, and removable. The refused mail stays counted in the day's quota. Only a sent invitation of
     * the template qb.invitation changes; a repeated delivery changes nothing.
     */
    @Test
    void anAddressTheServerRefusesIsBouncedWithTheReason() {
        String sponsor = newSponsor(unique("s-bounce"));
        shopServer(sponsor);
        credit(sponsor, 100_000);
        String publicationId = invitedPublication(sponsor, "Bounced",
            Map.of("endAt", clock.instant().plus(Duration.ofDays(10))));
        String good = email("b-good");
        String bad = "rejected-" + email("b-bad");
        add(sponsor, publicationId, List.of(good, bad));
        assertThat(send(sponsor, publicationId)).containsEntry("queued", 2);
        String badId = String.valueOf(invitation(publicationId, bad).get("invitation_id"));
        runMailJob();

        // The good address got its mail; the bad one was refused once, finally (not retried), with the row's id.
        assertThat(mailsTo(good)).isEqualTo(1);
        assertThat(mailsTo(bad)).isZero();
        assertThat(query("SELECT a.outcome FROM sys_mail_attempt a JOIN sys_mail_message m ON m.message_id = a.message_id "
            + "WHERE m.source_key = ?", badId)).extracting(row -> row.get("outcome")).containsExactly("REFUSED");
        assertThat(invitation(publicationId, good)).containsEntry("status", "SENT");
        Map<String, Object> bounced = query("SELECT status, sent_count, bounced_at, bounce_reason FROM qb_invitation "
            + "WHERE CAST(invitation_id AS text) = ?", badId).getFirst();
        assertThat(bounced).containsEntry("status", "BOUNCED").containsEntry("bounce_reason", "MAILBOX_UNKNOWN");
        assertThat(bounced.get("bounced_at")).isNotNull();
        assertThat(((Number) bounced.get("sent_count")).intValue()).isEqualTo(1);
        // Counted in the day's quota all the same: the server was tried.
        assertThat(((Number) query("SELECT sent FROM qb_invitation_quota WHERE sponsor_id = ?", sponsor).getFirst()
            .get("sent")).intValue()).isEqualTo(2);

        // The page's 退回: the row with its reason, and the summary's count.
        assertThat(items("qb.sponsor.invitations", sponsorToken(sponsor), Map.of("params", Map.of("publicationId",
            publicationId, "group", "BOUNCED")))).singleElement().satisfies(row -> {
                assertThat(row).containsEntry("email", bad).containsEntry("status", "BOUNCED")
                    .containsEntry("bounceReason", "MAILBOX_UNKNOWN");
                assertThat(row.get("bouncedAt")).isNotNull();
            });
        assertThat(items("qb.sponsor.invitation-summary", sponsorToken(sponsor), Map.of("params",
            Map.of("publicationId", publicationId)))).singleElement()
            .satisfies(row -> assertThat(((Number) row.get("bounced")).intValue()).isEqualTo(1));

        // A repeated delivery, another template's refusal with the same key, and one without a key change nothing;
        // neither does a refusal of a row that is not SENT (the good one, once started, below).
        runAsSystem(InvitationProcesses.BOUNCE, body("template", "qb.invitation", "sourceKey", badId, "reason",
            "POLICY"));
        runAsSystem(InvitationProcesses.BOUNCE, body("template", "qb.other", "sourceKey",
            String.valueOf(invitation(publicationId, good).get("invitation_id")), "reason", "POLICY"));
        runAsSystem(InvitationProcesses.BOUNCE, body("template", "qb.invitation", "reason", "POLICY"));
        runAsSystem(InvitationProcesses.BOUNCE, body("template", "qb.invitation", "sourceKey", "not-an-id", "reason",
            "POLICY"));
        assertThat(invitation(publicationId, good)).containsEntry("status", "SENT");
        assertThat(query("SELECT bounce_reason FROM qb_invitation WHERE CAST(invitation_id AS text) = ?", badId)
            .getFirst()).containsEntry("bounce_reason", "MAILBOX_UNKNOWN");
        // Only the platform and its consumers run it.
        refusedAsInternal(InvitationProcesses.BOUNCE, sponsorToken(sponsor), body("template", "qb.invitation",
            "sourceKey", badId, "reason", "POLICY"));

        // No 再发 for a bounced address, even a day later; it may be removed, and added again as a new row.
        clock.advance(Duration.ofDays(1));
        assertThat(codes(refused(InvitationProcesses.RESEND, sponsorToken(sponsor), body("invitationId", badId), 422)))
            .containsExactly("QB_INVITATION_STATE");
        run("QB_INVITATION_REMOVE", sponsorToken(sponsor), body("invitationId", badId));
        assertThat(invitations(publicationId)).extracting(row -> row.get("email")).containsExactly(good);

        // The good invitee starts: a late refusal of their row leaves it STARTED.
        String goodId = String.valueOf(invitation(publicationId, good).get("invitation_id"));
        String token = openLink(good);
        run("QB_VIEW", token, body("publicationId", publicationId));
        start(token, publicationId);
        runAsSystem(InvitationProcesses.BOUNCE, body("template", "qb.invitation", "sourceKey", goodId, "reason",
            "MAILBOX_UNKNOWN"));
        assertThat(invitation(publicationId, good)).containsEntry("status", "STARTED");
    }

    /**
     * Q119e B2 (refines D-Q25-8): a notice about an invited publication reaches only the invitees who opened their
     * invitation with an account, whatever their region; it is counted so.
     */
    @Test
    void aNoticeOfAnInvitedPublicationReachesItsInviteesOnly() {
        String sponsor = newSponsor(unique("s-notice"));
        shopServer(sponsor);
        credit(sponsor, 100_000);
        String publicationId = invitedPublication(sponsor, "Invited notice");
        String alice = email("n-alice");
        String bob = email("n-bob");
        add(sponsor, publicationId, List.of(alice, bob));
        send(sponsor, publicationId);
        runMailJob();
        String aliceToken = openLink(alice);
        run("QB_VIEW", aliceToken, body("publicationId", publicationId));
        String aliceId = String.valueOf(invitation(publicationId, alice).get("user_id"));
        // Sponsors' notices are promotions: they reach a taker with a profile made before they were sent.
        profile(aliceId, "JP");
        String stranger = taker(newTaker(unique("n-stranger"), "JP"));

        clock.advance(Duration.ofMinutes(1));
        String id = notice(sponsor, publicationId, List.of("GLOBAL"));
        assertThat(((Number) broadcast(id).get("audience_count")).longValue()).isEqualTo(1);
                assertThat(itemIds(inbox(aliceToken))).contains(id);
        assertThat(itemIds(inbox(stranger))).doesNotContain(id);
        assertThat(count(unread(stranger), "broadcasts")).isZero();
    }

    @Test
    void aPublicPublicationHasNoList() {
        String sponsor = sponsorA();
        String publicationId = livePublication(sponsor, "Open to all");
        assertThat(card(publicationId)).containsEntry("audience", "PUBLIC");
        assertThat(codes(refused("QB_INVITATION_ADD", sponsorToken(sponsor), body("publicationId", publicationId,
            "emails", List.of(email("x"))), 422))).containsExactly("QB_INVITATION_AUDIENCE");
        assertThat(codes(refused("QB_INVITATION_SEND", sponsorToken(sponsor), body("publicationId", publicationId),
            422))).containsExactly("QB_INVITATION_AUDIENCE");
        // An audience that is neither.
        assertThat(codes(refused("QB_PUBLICATION_SAVE", sponsorToken(sponsor), body("name", "Odd", "audience",
            "FRIENDS"), 422))).containsExactly("QB_PUBLICATION_AUDIENCE_INVALID");
    }

    /** The invitation names the company in the language it names the publication in, else as the Sponsor wrote it. */
    @Test
    void theInvitationNamesTheCompanyInThePublicationsLanguage() {
        String sponsor = newSponsor(unique("s-inv-company"));
        credit(sponsor, 100_000);
        String token = sponsorToken(sponsor);
        saveSponsorProfile(token, body("displayName", "Ann", "company", "Tea House", "intro", "Hello"));
        run(com.jabiz.quizbuks.page.SponsorPageProcesses.SAVE, token, body("handle", "inv-"
            + java.util.UUID.randomUUID().toString().substring(0, 8), "language", "zh", "headline", "茶叶"));
        Map<String, Object> submitted = run(com.jabiz.quizbuks.page.SponsorPageProcesses.SUBMIT, token, body());
        run("APPROVAL_DECIDE", sponsorReviewer(), body("requestId", submitted.get("approvalRequestId"),
            "decision", "APPROVE"));
        deliverEvents();
        saveSponsorProfile(token, body("displayName", "Ann", "company", "云岭茶舍", "intro", "Hello",
            "companyNames", Map.of("en", Map.of("text", "Yunling Teahouse"))));
        shopServer(sponsor);
        String publicationId = invitedPublication(sponsor, "Invited tea");
        assertThat(card(publicationId)).containsEntry("language", "en");
        String alice = email("alice-tea");
        add(sponsor, publicationId, List.of(alice));
        send(sponsor, publicationId);
        runMailJob();
        assertThat(textTo(alice)).contains("Yunling Teahouse").doesNotContain("云岭茶舍");
    }
}
