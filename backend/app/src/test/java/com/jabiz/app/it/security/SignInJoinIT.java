package com.jabiz.app.it.security;

import com.icegreen.greenmail.junit5.GreenMailExtension;
import com.icegreen.greenmail.util.ServerSetup;
import com.jabiz.app.it.fixture.ItSignInFixtures;
import com.jabiz.runtime.security.SecurityEntities;
import com.jabiz.security.SignUpAttempt;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.RegisterExtension;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;

import java.time.Duration;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Joining an entry right from its sign-in (decision D104; docs/design/10-security.md section 15.15): an account whose
 * password (and second factor, where it has one) is right but which lacks the entry's roles is answered 401
 * {@code JOIN_AVAILABLE} with a join challenge; {@code POST /api/auth/challenge/join} gives the registration roles and
 * signs in. Everyone else is refused as before. {@value #CLUB} takes registrations with {@value #MEMBER};
 * {@value #GUILD} with {@value #GUILD_ROLE}, which requires a second factor; {@value #VIP} with {@value #VIP_ROLE},
 * which holds a protected permission (no setup window).
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.MOCK, properties = {
    "jabiz.mail.enabled=true", "jabiz.mail.from=jabiz@example.com", "jabiz.mail.base-url=https://app.example.com",
    "spring.mail.host=localhost", "spring.mail.port=3048", SignUpItSupport.ENTRY_PROPERTIES_REGISTRATION,
    SignUpItSupport.ENTRY_PROPERTIES_ADMIN, SignUpItSupport.ENTRY_PROPERTIES_LOOSE,
    "jabiz.security.entries.club.accepted-roles=" + SignInJoinIT.MEMBER,
    "jabiz.security.entries.club.self-registration=true",
    "jabiz.security.entries.club.registration-roles=" + SignInJoinIT.MEMBER,
    "jabiz.security.entries.guild.accepted-roles=" + SignInJoinIT.GUILD_ROLE,
    "jabiz.security.entries.guild.self-registration=true",
    "jabiz.security.entries.guild.registration-roles=" + SignInJoinIT.GUILD_ROLE,
    "jabiz.security.entries.vip.accepted-roles=" + SignInJoinIT.VIP_ROLE,
    "jabiz.security.entries.vip.self-registration=true",
    "jabiz.security.entries.vip.registration-roles=" + SignInJoinIT.VIP_ROLE,
    "jabiz.security.entries.closed.accepted-roles=" + SignInJoinIT.MEMBER,
    "jabiz.security.protected-grants.always=true"})
@Import(SignUpItSupport.FixedTimeLimits.class)
class SignInJoinIT extends SignUpItSupport {

    @RegisterExtension
    static final GreenMailExtension MAIL = new GreenMailExtension(new ServerSetup(3048, null, ServerSetup.PROTOCOL_SMTP));

    static final String CLUB = "club";
    static final String MEMBER = "IT_JOIN_MEMBER";
    static final String GUILD = "guild";
    static final String GUILD_ROLE = "IT_JOIN_GUILD";
    static final String VIP = "vip";
    static final String VIP_ROLE = "IT_JOIN_VIP";
    static final String CLOSED = "closed";

    @Override
    GreenMailExtension mail() {
        return MAIL;
    }

    @BeforeEach
    void entryRoles() {
        if (query("SELECT 1 FROM sec_role_version WHERE role_code = ?", MEMBER).isEmpty()) {
            createRole(MEMBER, "it.member");
            createRole(VIP_ROLE, "ledger.post");
            String guild = String.valueOf(insert(SecurityEntities.ROLE_DATASET, Map.of("roleCode", GUILD_ROLE,
                "labels", Map.of("en", "Guild"), "enabled", true, "requireMfa", true), null).get("id"));
            insert(SecurityEntities.ROLE_PERMISSION_DATASET, Map.of("roleId", guild, "permission", "it.guild"), null);
        }
    }

    /** A portal customer with a verified address; returns the user id. */
    private String verifiedCustomer(String email) {
        register(PORTAL, email, PASSWORD).expectStatus().isAccepted();
        deliver();
        anonymous("/api/auth/verify-email", Map.of("token", token(VERIFY_LINK, email), "password", PASSWORD))
            .expectStatus().isNoContent();
        return String.valueOf(userOf(email).get("user_id"));
    }

    /** The problem of a refused sign-in. */
    private Map<String, Object> refused(String name, String password, String entry) {
        return loginTo(name, password, entry).expectStatus().isUnauthorized().expectBody(MAP).returnResult()
            .getResponseBody();
    }

    private Map<String, Object> joinOffer(String name, String entry) {
        Map<String, Object> problem = refused(name, PASSWORD, entry);
        assertThat(ruleCode(problem)).isEqualTo("JOIN_AVAILABLE");
        assertThat(problem.get("challenge")).isInstanceOf(String.class);
        assertThat(problem.get("challengeExpiresAt")).isNotNull();
        return problem;
    }

    private org.springframework.test.web.reactive.server.WebTestClient.ResponseSpec join(Object challenge) {
        return anonymous("/api/auth/challenge/join", Map.of("challenge", challenge));
    }

    private static List<String> outcomes(String userId) {
        return query("SELECT outcome FROM sec_login_record_version WHERE user_id = ?::uuid ORDER BY attempt_no",
            userId).stream().map(row -> String.valueOf(row.get("outcome"))).toList();
    }

    private static List<SignUpAttempt> seen(String email, SignUpAttempt.Path path) {
        return ItSignInFixtures.SEEN_SIGN_UPS.getOrDefault(email.toLowerCase(), List.of()).stream()
            .filter(attempt -> attempt.path() == path).toList();
    }

    @Test
    void aPasswordSignInOffersTheJoinAndTheJoinSignsIn() {
        String email = address("joiner");
        String userId = verifiedCustomer(email);

        Map<String, Object> offer = joinOffer(email, CLUB);
        // Nothing is given before the join is taken.
        assertThat(rolesOf(userId)).containsExactly(CUSTOMER);
        assertThat(outcomes(userId)).last().isEqualTo("JOIN_OFFERED");

        Map<String, Object> session = join(offer.get("challenge")).expectStatus().isOk().expectBody(MAP)
            .returnResult().getResponseBody();
        assertThat(session).containsEntry("status", "SIGNED_IN");
        assertThat(session.get("roles")).isEqualTo(List.of(MEMBER));
        assertThat(rolesOf(userId)).containsExactly(CUSTOMER, MEMBER);
        Map<String, Object> me = get("/api/auth/me", bearerOf(session)).expectStatus().isOk().expectBody(MAP)
            .returnResult().getResponseBody();
        assertThat(me).containsEntry("entry", CLUB).containsEntry("userId", userId);
        assertThat(me.get("mfaAt")).isNull();
        assertThat(outcomes(userId)).last().isEqualTo("SUCCESS");
        // The user's operation, as when joining signed in; the guards were asked at the offer and at the join.
        assertThat(query("SELECT actor_id FROM op_process WHERE process_name = 'SPONSOR_SIGN_IN_JOIN'"
            + " AND actor_id = ?", userId)).hasSize(1);
        assertThat(seen(email, SignUpAttempt.Path.SIGN_IN_JOIN)).hasSize(2).allSatisfy(attempt -> {
            assertThat(attempt.entry()).isEqualTo(CLUB);
            assertThat(attempt.userId()).isEqualTo(userId);
            assertThat(attempt.emailVerified()).isTrue();
        });

        // Spent: the same challenge again is refused; the user now simply signs in.
        assertThat(ruleCode(join(offer.get("challenge")).expectStatus().isUnauthorized().expectBody(MAP)
            .returnResult().getResponseBody())).isEqualTo("LOGIN_FAILED");
        assertThat(session(email, PASSWORD, CLUB)).containsEntry("status", "SIGNED_IN");
    }

    @Test
    void anAccountWithASecondFactorIsOfferedTheJoinOnlyAfterItsCode() {
        String email = address("second");
        String userId = verifiedCustomer(email);
        String secret = enrollMfa(bearerOf(session(email, PASSWORD, PORTAL)));
        clock.advance(Duration.ofSeconds(30));

        Map<String, Object> first = session(email, PASSWORD, CLUB);
        assertThat(first).containsEntry("status", "MFA_REQUIRED");
        assertThat(rolesOf(userId)).containsExactly(CUSTOMER);
        Map<String, Object> offer = anonymous("/api/auth/challenge/verify", Map.of("challenge", first.get("challenge"),
            "code", totp(secret))).expectStatus().isUnauthorized().expectBody(MAP).returnResult().getResponseBody();
        assertThat(ruleCode(offer)).isEqualTo("JOIN_AVAILABLE");
        assertThat(offer.get("challenge")).isInstanceOf(String.class);

        Map<String, Object> session = join(offer.get("challenge")).expectStatus().isOk().expectBody(MAP)
            .returnResult().getResponseBody();
        assertThat(session).containsEntry("status", "SIGNED_IN");
        assertThat(rolesOf(userId)).containsExactly(CUSTOMER, MEMBER);
        // The code passed at the offer counts for the session.
        assertThat(get("/api/auth/me", bearerOf(session)).expectBody(MAP).returnResult().getResponseBody()
            .get("mfaAt")).isNotNull();
        assertThat(query("SELECT factor FROM sec_login_record_version WHERE user_id = ?::uuid"
            + " ORDER BY attempt_no DESC LIMIT 1", userId).getFirst()).containsEntry("factor", "TOTP");
    }

    @Test
    void aRoleThatRequiresASecondFactorAsksForItsEnrolmentAfterTheJoin() {
        String email = address("guild");
        String userId = verifiedCustomer(email);
        Map<String, Object> offer = joinOffer(email, GUILD);
        Map<String, Object> next = join(offer.get("challenge")).expectStatus().isOk().expectBody(MAP).returnResult()
            .getResponseBody();
        assertThat(next).containsEntry("status", "MFA_ENROLLMENT_REQUIRED");
        assertThat(next.get("challenge")).isInstanceOf(String.class);
        assertThat(next.get("accessToken")).isNull();
        assertThat(rolesOf(userId)).containsExactly(CUSTOMER, GUILD_ROLE);
    }

    @Test
    void aGuardsRefusalLeavesTheGeneralRefusal() {
        String email = address("blocked");
        String userId = verifiedCustomer(email);
        insert(SecurityEntities.USER_IDENTITY_DATASET, Map.of("userId", userId, "provider",
            ItSignInFixtures.SIGN_UP_BLOCKED, "subject", unique("s")), null);

        Map<String, Object> problem = refused(email, PASSWORD, CLUB);
        assertThat(ruleCode(problem)).isEqualTo("LOGIN_FAILED");
        assertThat(problem).doesNotContainKey("challenge");
        assertThat(outcomes(userId)).last().isEqualTo("NO_ROLE");
        assertThat(seen(email, SignUpAttempt.Path.SIGN_IN_JOIN)).hasSize(1);
        assertThat(rolesOf(userId)).containsExactly(CUSTOMER);
    }

    @Test
    void aWrongPasswordAnUnverifiedAddressAndAClosedEntryAreRefusedAsBefore() {
        String email = address("wrong");
        String userId = verifiedCustomer(email);
        Map<String, Object> wrong = refused(email, "not the password", CLUB);
        assertThat(ruleCode(wrong)).isEqualTo("LOGIN_FAILED");
        assertThat(wrong).doesNotContainKey("challenge");
        assertThat(outcomes(userId)).last().isEqualTo("BAD_CREDENTIALS");
        // An entry that takes no registrations offers nothing.
        assertThat(ruleCode(refused(email, PASSWORD, CLOSED))).isEqualTo("LOGIN_FAILED");

        // Not verified: the mailed join stays the way (as when joining signed in, decision D66).
        String unverified = address("unverified");
        register(PORTAL, unverified, PASSWORD).expectStatus().isAccepted();
        Map<String, Object> notVerified = refused(unverified, PASSWORD, CLUB);
        assertThat(ruleCode(notVerified)).isEqualTo("LOGIN_FAILED");
        assertThat(notVerified).doesNotContainKey("challenge");
    }

    @Test
    void anExpiredOrForeignChallengeDoesNotJoin() {
        String email = address("late");
        String userId = verifiedCustomer(email);
        Object challenge = joinOffer(email, CLUB).get("challenge");
        // The challenge-ttl of the tests is the default, 5 minutes.
        clock.advance(Duration.ofMinutes(5));
        assertThat(ruleCode(join(challenge).expectStatus().isUnauthorized().expectBody(MAP).returnResult()
            .getResponseBody())).isEqualTo("CHALLENGE_EXPIRED");
        assertThat(rolesOf(userId)).containsExactly(CUSTOMER);

        // A second step's challenge is not a join's, and a later sign-in replaces an offer.
        String other = address("other");
        String otherId = verifiedCustomer(other);
        String secret = enrollMfa(bearerOf(session(other, PASSWORD, PORTAL)));
        clock.advance(Duration.ofSeconds(30));
        Object verify = session(other, PASSWORD, CLUB).get("challenge");
        assertThat(ruleCode(join(verify).expectStatus().isUnauthorized().expectBody(MAP).returnResult()
            .getResponseBody())).isEqualTo("LOGIN_FAILED");
        Object offer = anonymous("/api/auth/challenge/verify", Map.of("challenge", verify, "code", totp(secret)))
            .expectStatus().isUnauthorized().expectBody(MAP).returnResult().getResponseBody().get("challenge");
        session(other, PASSWORD, PORTAL);
        assertThat(ruleCode(join(offer).expectStatus().isUnauthorized().expectBody(MAP).returnResult()
            .getResponseBody())).isEqualTo("LOGIN_FAILED");
        assertThat(rolesOf(otherId)).containsExactly(CUSTOMER);
    }

    @Test
    void aProtectedRegistrationRoleStillNeedsApproval() {
        String email = address("vip");
        String userId = verifiedCustomer(email);
        Object challenge = joinOffer(email, VIP).get("challenge");
        assertThat(ruleCode(join(challenge).expectStatus().isEqualTo(422).expectBody(MAP).returnResult()
            .getResponseBody())).isEqualTo("PROTECTED_CHANGE_REQUIRES_APPROVAL");
        assertThat(rolesOf(userId)).containsExactly(CUSTOMER);
    }
}
