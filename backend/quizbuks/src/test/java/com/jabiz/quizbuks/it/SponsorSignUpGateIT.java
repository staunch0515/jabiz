package com.jabiz.quizbuks.it;

import com.icegreen.greenmail.junit5.GreenMailExtension;
import com.icegreen.greenmail.util.ServerSetup;
import com.jabiz.quizbuks.setup.QbRoles;
import jakarta.mail.BodyPart;
import jakarta.mail.Multipart;
import jakarta.mail.Part;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.RegisterExtension;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.reactive.server.WebTestClient;
import org.springframework.web.server.WebFilter;

import java.net.InetSocketAddress;
import java.time.Duration;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The requester's decision of 2026-12-13: becoming a Sponsor needs the gate quiz passed (Q124; once the official
 * platform map's node) on every path,
 * not only the App's signed-in join (SponsorApplyGateIT). Registration at {@code /sponsor/} and the join link it mails
 * go through the same sign-up guard ({@code tree.SponsorApplyGuard}, platform decision D66). Before the gate is named
 * they stay as they were (the App's join closed, the others open); once named, a new address is refused (it has passed
 * nothing: it starts in the App), and the mailed join takes whoever passed the quiz and refuses the others.
 */
@TestPropertySource(properties = {
    "jabiz.mail.enabled=true", "jabiz.mail.from=quizbuks@example.com",
    "jabiz.mail.base-url=https://quizbuks.example.com",
    "spring.mail.host=localhost", "spring.mail.port=3055",
    "jabiz.security.entries.app.unified-sign-in=false",
    "jabiz.security.entries.app.sign-up-password=false",
    "jabiz.security.entries.app.self-registration=true", "jabiz.security.entries.sponsor.self-registration=true",
    "jabiz.security.sign-up.rate-limit.per-address=1000", "jabiz.security.sign-up.rate-limit.per-email=100"})
// The tests share a schema, and so the gate: the one that starts before it is named runs first.
@org.junit.jupiter.api.TestMethodOrder(org.junit.jupiter.api.MethodOrderer.OrderAnnotation.class)
class SponsorSignUpGateIT extends TreeItSupport {

    @RegisterExtension
    static final GreenMailExtension MAIL = new GreenMailExtension(new ServerSetup(3055, null,
        ServerSetup.PROTOCOL_SMTP));

    private static final Pattern VERIFY_LINK = Pattern.compile("https://quizbuks\\.example\\.com/(?:taker/|sponsor/)?"
        + "auth/verify-email\\?entry=[a-z0-9-]+&token=([A-Za-z0-9_-]+)");
    private static final Pattern JOIN_LINK = Pattern.compile(
        "https://quizbuks\\.example\\.com/sponsor/auth/join\\?entry=sponsor&token=([A-Za-z0-9_-]+)");
    private static final AtomicInteger ADDRESSES = new AtomicInteger();
    /** A Sponsor onboarded before the gate was named (the tests share the schema, in order). */
    private static String onboardedBeforeTheGate;

    /** Anonymous requests, each test from an address of its own (the mock server has no connections). */
    private WebTestClient web;

    @BeforeEach
    void web() {
        int n = ADDRESSES.incrementAndGet();
        String address = "198.51.110." + (1 + n % 250);
        WebFilter connection = (exchange, chain) -> chain.filter(exchange.mutate().request(request -> request
            .remoteAddress(new InetSocketAddress(address, 40000))).build());
        web = WebTestClient.bindToApplicationContext(context).webFilter(connection).configureClient()
            .responseTimeout(Duration.ofSeconds(60)).defaultHeader(HttpHeaders.ACCEPT_LANGUAGE, "en").build();
    }

    private WebTestClient.ResponseSpec anonymous(String path, Map<String, ?> body) {
        return web.post().uri(path).contentType(MediaType.APPLICATION_JSON).bodyValue(body).exchange();
    }

    private WebTestClient.ResponseSpec register(String entry, String email) {
        return anonymous("/api/auth/register", Map.of("entry", entry, "email", email, "password", PASSWORD));
    }

    private WebTestClient.ResponseSpec joinByMail(String email) {
        return anonymous("/api/auth/join", Map.of("token", token(JOIN_LINK, email)));
    }

    private static Map<String, Object> refused(WebTestClient.ResponseSpec response) {
        Map<String, Object> problem = response.expectStatus().isForbidden().expectBody(MAP).returnResult()
            .getResponseBody();
        assertThat(refusalCode(problem)).isEqualTo("SIGN_UP_REFUSED");
        return problem;
    }

    private static String address(String prefix) {
        return unique(prefix).toLowerCase() + "@example.com";
    }

    private static String userIdOf(String email) {
        return String.valueOf(query("SELECT DISTINCT ON (user_id) user_id::text AS id FROM sec_user_version "
            + "WHERE lower(email) = lower(?) ORDER BY user_id, version_no DESC", email).getFirst().get("id"));
    }

    private static List<String> rolesOf(String userId) {
        return query("""
            SELECT r.role_code FROM (SELECT DISTINCT ON (user_role_id) role_id, is_deleted FROM sec_user_role_version
                WHERE user_id = ?::uuid ORDER BY user_role_id, version_no DESC) a
            JOIN (SELECT DISTINCT ON (role_id) role_id, role_code FROM sec_role_version
                ORDER BY role_id, version_no DESC) r ON r.role_id = a.role_id
            WHERE NOT a.is_deleted ORDER BY r.role_code""", userId).stream()
            .map(row -> String.valueOf(row.get("role_code"))).toList();
    }

    /** A Taker registered in the App, the address verified. */
    private String registeredTaker(String email) {
        register("app", email).expectStatus().isAccepted();
        deliverEvents();
        anonymous("/api/auth/verify-email", Map.of("token", token(VERIFY_LINK, email), "password", PASSWORD))
            .expectStatus().isNoContent();
        return userIdOf(email);
    }

    /** The Taker asks for the Sponsor entry at /sponsor/: the address is taken, so a join link is mailed. */
    private void askToJoin(String email) {
        register("sponsor", email).expectStatus().isAccepted();
        deliverEvents();
        assertThat(token(JOIN_LINK, email)).isNotBlank();
    }

    @Test
    @org.junit.jupiter.api.Order(1)
    void registeringAtTheSponsorEntryNeedsTheGateQuizPassed() {
        // Before the gate is named: registration and the mailed join stay as they were (open).
        // A Sponsor onboarded now never passes the gate quiz (aSponsorAlreadyIsMailedTheLinkWithoutAPass).
        onboardedBeforeTheGate = newSponsor(unique("q124-already"));
        String early = address("gate-early");
        String earlyId = registeredTaker(early);
        askToJoin(early);
        joinByMail(early).expectStatus().isNoContent();
        assertThat(rolesOf(earlyId)).contains(QbRoles.SPONSOR);
        register("sponsor", address("gate-new-early")).expectStatus().isAccepted();

        // Two Takers ask for the join link before the gate is named; only one of them passes its quiz.
        String lit = address("gate-lit");
        String litId = registeredTaker(lit);
        String other = address("gate-other");
        String otherId = registeredTaker(other);
        askToJoin(lit);
        askToJoin(other);

        sponsorGate();

        // A new address at /sponsor/ has passed nothing: refused, and told to start in the App.
        String fresh = address("gate-new");
        assertThat(refused(register("sponsor", fresh))).containsEntry("reason", "qb.sponsor-gate-required");
        assertThat(query("SELECT 1 FROM sec_user_version WHERE lower(email) = lower(?)", fresh)).isEmpty();
        // The address of an existing Taker is refused alike (the guard answers before the address is looked up).
        refused(register("sponsor", lit));

        // The mailed join: refused until the gate quiz is passed, then accepted with the same link.
        assertThat(refused(joinByMail(lit))).containsEntry("reason", "qb.certification-required");
        assertThat(rolesOf(litId)).containsExactly(QbRoles.TAKER);
        unlockSponsor(litId);
        joinByMail(lit).expectStatus().isNoContent();
        assertThat(rolesOf(litId)).containsExactlyInAnyOrder(QbRoles.TAKER, QbRoles.SPONSOR);

        refused(joinByMail(other));
        assertThat(rolesOf(otherId)).containsExactly(QbRoles.TAKER);

        // Whoever joined before the gate keeps the role and still signs in there.
        anonymous("/api/auth/login", Map.of("userName", early, "password", PASSWORD, "entry", "sponsor"))
            .expectStatus().isOk();
    }

    private static final Pattern SPONSOR_LINK = Pattern.compile("https://quizbuks\\.example\\.com/sponsor/"
        + "auth/email-link\\?entry=sponsor&token=([A-Za-z0-9_-]+)&to=([^)\\s&]*)");

    /**
     * Q124 (decision 5, board ㉕+h): who passed the gate quiz in the App joins the Sponsor entry (the guard allows it
     * now), asks for a one-time sign-in link to the Sponsor app, opens it on a computer and is signed in there with the
     * same account. Refused before the pass.
     */
    @Test
    @org.junit.jupiter.api.Order(2)
    void aPasserOpensTheSponsorAppFromTheMailedLink() {
        sponsorGate();
        String email = address("q124-mail");
        String takerId = registeredTaker(email);
        profile(takerId, "JP");
        assertThat(String.valueOf(refused(com.jabiz.quizbuks.identity.BecomeSponsorLinks.SEND, taker(takerId),
            Map.of(), 422).get("violations"))).contains(com.jabiz.quizbuks.identity.AccountCodes.SPONSOR_APPLY_GATE);

        unlockSponsor(takerId);
        // The pass page joins the Sponsor entry first (the platform's signed-in join, which the guard now allows), so
        // that the link signs in there: the platform's email link takes only an account holding the entry's role.
        client.post().uri("/api/auth/account/entries/sponsor/join").header(HttpHeaders.AUTHORIZATION, taker(takerId))
            .exchange().expectStatus().isNoContent();
        assertThat(rolesOf(takerId)).containsExactlyInAnyOrder(QbRoles.TAKER, QbRoles.SPONSOR);
        assertThat(run(com.jabiz.quizbuks.identity.BecomeSponsorLinks.SEND, taker(takerId), Map.of()))
            .containsEntry("sent", true);
        deliverEvents();
        assertThat(templatesTo(takerId)).contains(com.jabiz.quizbuks.identity.BecomeSponsorLinks.OPEN.name());
        String mailed = received(email).stream().map(SponsorSignUpGateIT::text)
            .filter(text -> SPONSOR_LINK.matcher(text).find()).findFirst().orElse("");
        Matcher link = SPONSOR_LINK.matcher(mailed);
        assertThat(link.find()).as(String.valueOf(received(email).stream().map(SponsorSignUpGateIT::text).toList()))
            .isTrue();
        assertThat(java.net.URLDecoder.decode(link.group(2), java.nio.charset.StandardCharsets.UTF_8))
            .isEqualTo("/sponsor/" + com.jabiz.quizbuks.identity.BecomeSponsorLinks.PAGE);
        assertThat(mailed).contains("quizbuks.example.com/sponsor");

        Map<String, Object> session = anonymous("/api/auth/email-link/confirm", Map.of("token", link.group(1)))
            .expectStatus().isOk().expectBody(MAP).returnResult().getResponseBody();
        assertThat(session).containsEntry("status", "SIGNED_IN");
    }

    /**
     * Q124 (board ㉕+g): a Sponsor already, onboarded before the gate (no pass), is mailed the link to open the Sponsor
     * app on a computer too.
     */
    @Test
    @org.junit.jupiter.api.Order(3)
    void aSponsorAlreadyIsMailedTheLinkWithoutAPass() {
        sponsorGate();
        assertThat(onboardedBeforeTheGate).as("onboarded by the first test, before the gate was named").isNotNull();
        assertThat(run(com.jabiz.quizbuks.identity.BecomeSponsorLinks.SEND, taker(onboardedBeforeTheGate), Map.of()))
            .containsKey("sent");
    }

    /**
     * Platform D104: a Taker signing in at {@code /sponsor/} with the right password is offered the join there (401
     * {@code JOIN_AVAILABLE} with a challenge) only once the gate quiz is passed; before, the guard refuses and the
     * sign-in is refused like a wrong password. Taking the offer gives the Sponsor role and signs in.
     */
    @Test
    @org.junit.jupiter.api.Order(4)
    void aPasserJoinsRightFromTheSponsorSignIn() {
        sponsorGate();
        String email = address("gate-sign-in");
        String takerId = registeredTaker(email);
        Map<String, Object> login = Map.of("userName", email, "password", PASSWORD, "entry", "sponsor");

        Map<String, Object> refusedSignIn = anonymous("/api/auth/login", login).expectStatus().isUnauthorized()
            .expectBody(MAP).returnResult().getResponseBody();
        assertThat(refusalCode(refusedSignIn)).isEqualTo("LOGIN_FAILED");
        assertThat(refusedSignIn).doesNotContainKey("challenge");
        assertThat(rolesOf(takerId)).containsExactly(QbRoles.TAKER);

        unlockSponsor(takerId);
        Map<String, Object> offer = anonymous("/api/auth/login", login).expectStatus().isUnauthorized()
            .expectBody(MAP).returnResult().getResponseBody();
        assertThat(refusalCode(offer)).isEqualTo("JOIN_AVAILABLE");
        assertThat(rolesOf(takerId)).containsExactly(QbRoles.TAKER);

        Map<String, Object> session = anonymous("/api/auth/challenge/join", Map.of("challenge", offer.get("challenge")))
            .expectStatus().isOk().expectBody(MAP).returnResult().getResponseBody();
        assertThat(session).containsKey("accessToken");
        assertThat(rolesOf(takerId)).containsExactlyInAnyOrder(QbRoles.TAKER, QbRoles.SPONSOR);
        anonymous("/api/auth/login", login).expectStatus().isOk();
    }

    /** Mail received at the address, oldest first. */
    private static List<MimeMessage> received(String address) {
        return Arrays.stream(MAIL.getReceivedMessages()).filter(message -> {
            try {
                return message.getAllRecipients()[0].toString().equalsIgnoreCase(address);
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
        }).toList();
    }

    /** The token of the latest link of the pattern mailed to the address. */
    private static String token(Pattern pattern, String address) {
        List<MimeMessage> mail = received(address);
        for (int i = mail.size() - 1; i >= 0; i--) {
            Matcher matcher = pattern.matcher(text(mail.get(i)));
            if (matcher.find()) {
                return matcher.group(1);
            }
        }
        throw new AssertionError("No link " + pattern + " in the mail to " + address);
    }

    private static String text(MimeMessage message) {
        try {
            String found = part(message);
            return found == null ? "" : found;
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private static String part(Part part) throws Exception {
        if (part.isMimeType("text/plain")) {
            return String.valueOf(part.getContent());
        }
        if (part.getContent() instanceof Multipart multipart) {
            for (int i = 0; i < multipart.getCount(); i++) {
                BodyPart child = multipart.getBodyPart(i);
                String found = part(child);
                if (found != null) {
                    return found;
                }
            }
        }
        return null;
    }
}
