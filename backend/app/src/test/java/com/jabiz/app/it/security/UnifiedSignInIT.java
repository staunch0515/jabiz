package com.jabiz.app.it.security;

import com.icegreen.greenmail.junit5.GreenMailExtension;
import com.icegreen.greenmail.util.ServerSetup;
import com.jabiz.app.it.fixture.ItSignInFixtures;
import com.jabiz.security.SignUpAttempt;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.RegisterExtension;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.reactive.server.WebTestClient;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * One "continue" for signing in and signing up (docs/design/10-security.md section 15.19; decision D84): the entry
 * takes no password registration; a link to an address nobody has opens the account only once its owner gives a name
 * (asked with a dry-run check, the link unused until then); a user of another entry joins by link, through the sign-up
 * guards and the four eyes on protected grants; entries without it are as before.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.MOCK, properties = {"it.sql-log.enabled=true",
    "jabiz.mail.enabled=true", "jabiz.mail.from=jabiz@example.com", "jabiz.mail.base-url=https://app.example.com",
    "spring.mail.host=localhost", "spring.mail.port=3051", SignUpItSupport.ENTRY_PROPERTIES_REGISTRATION,
    SignUpItSupport.ENTRY_PROPERTIES_ADMIN, SignUpItSupport.ENTRY_PROPERTIES_LOOSE,
    "jabiz.security.entries.portal.email-link=true",
    "jabiz.security.entries.one.accepted-roles=" + UnifiedSignInIT.MEMBER,
    "jabiz.security.entries.one.self-registration=true",
    "jabiz.security.entries.one.registration-roles=" + UnifiedSignInIT.MEMBER,
    "jabiz.security.entries.one.email-link=true",
    "jabiz.security.entries.one.unified-sign-in=true",
    "jabiz.security.entries.pw.accepted-roles=" + UnifiedSignInIT.MEMBER,
    "jabiz.security.entries.pw.self-registration=true",
    "jabiz.security.entries.pw.registration-roles=" + UnifiedSignInIT.MEMBER,
    "jabiz.security.entries.pw.email-link=true",
    "jabiz.security.entries.pw.unified-sign-in=true",
    "jabiz.security.entries.pw.sign-up-password=true",
    "jabiz.security.entries.gold.accepted-roles=" + UnifiedSignInIT.GOLD_ROLE,
    "jabiz.security.entries.gold.self-registration=true",
    "jabiz.security.entries.gold.registration-roles=" + UnifiedSignInIT.GOLD_ROLE,
    "jabiz.security.entries.gold.email-link=true",
    "jabiz.security.entries.gold.unified-sign-in=true",
    "jabiz.security.protected-grants.always=true"})
@Import(SignUpItSupport.FixedTimeLimits.class)
class UnifiedSignInIT extends SignUpItSupport {

    @RegisterExtension
    static final GreenMailExtension MAIL = new GreenMailExtension(new ServerSetup(3051, null, ServerSetup.PROTOCOL_SMTP));

    static final String ONE = "one";
    static final String MEMBER = "IT_ONE_MEMBER";
    static final String GOLD = "gold";
    /** An entry whose link sign-up sets the password too (decision D101). */
    static final String PW = "pw";
    static final String GOLD_ROLE = "IT_GOLD";

    static final Pattern LINK = Pattern.compile(
        "https://app\\.example\\.com/(?:portal/)?auth/email-link\\?entry=([a-z0-9-]+)&token=([A-Za-z0-9_-]+)");

    @Override
    GreenMailExtension mail() {
        return MAIL;
    }

    @BeforeEach
    void entryRoles() {
        if (query("SELECT 1 FROM sec_role_version WHERE role_code = ?", MEMBER).isEmpty()) {
            createRole(MEMBER, "it.member");
            // Protected: whoever gets it may post to the books (decision D48).
            createRole(GOLD_ROLE, "ledger.post");
        }
    }

    private void ask(String entry, String email) {
        anonymous("/api/auth/email-link", Map.of("entry", entry, "email", email)).expectStatus().isAccepted();
        deliver();
    }

    private WebTestClient.ResponseSpec check(String token) {
        return anonymous("/api/auth/email-link/check", Map.of("token", token));
    }

    private boolean signUp(String token) {
        return Boolean.TRUE.equals(checked(token).get("signUp"));
    }

    private Map<String, Object> checked(String token) {
        return check(token).expectStatus().isOk().expectBody(MAP).returnResult().getResponseBody();
    }

    private WebTestClient.ResponseSpec confirm(String token, String displayName, String locale) {
        return confirm(token, displayName, locale, null);
    }

    private WebTestClient.ResponseSpec confirm(String token, String displayName, String locale, String password) {
        Map<String, Object> body = new HashMap<>();
        if (password != null) {
            body.put("password", password);
        }
        body.put("token", token);
        if (displayName != null) {
            body.put("displayName", displayName);
        }
        if (locale != null) {
            body.put("locale", locale);
        }
        return anonymous("/api/auth/email-link/confirm", body);
    }

    private static List<SignUpAttempt> seen(String email) {
        return ItSignInFixtures.SEEN_SIGN_UPS.getOrDefault(email.toLowerCase(), List.of());
    }

    /**
     * The check tells the link's holder when the link was asked for and from which browser (decision D87): codes, not
     * the User-Agent; the request's input does not hold them.
     */
    @Test
    void theCheckTellsWhenAndFromWhichBrowserTheLinkWasAskedFor() {
        String email = address("browser");
        String firefox = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0";
        client.post().uri("/api/auth/email-link").contentType(org.springframework.http.MediaType.APPLICATION_JSON)
            .header("User-Agent", firefox).bodyValue(Map.of("entry", ONE, "email", email)).exchange()
            .expectStatus().isAccepted();
        deliver();
        Map<String, Object> checked = checked(token(LINK, email));
        assertThat(checked).containsEntry("requestedBrowser", "FIREFOX").containsEntry("requestedOs", "WINDOWS");
        // When the mail was recorded, that is asked for.
        assertThat(query("SELECT 1 FROM sys_mail_message WHERE lower(address) = ? AND created_time = ?::timestamptz",
            email.toLowerCase(), String.valueOf(checked.get("requestedAt")))).hasSize(1);
        assertThat(query("SELECT 1 FROM op_process WHERE process_name = 'SPONSOR_EMAIL_LINK_SEND'"
            + " AND (input_summary::text ILIKE '%firefox%' OR input_summary::text ILIKE '%windows%')")).isEmpty();
    }

    @Test
    void aNewAddressFinishesSigningUpBeforeTheAccountExists() {
        String email = address("fresh");
        ask(ONE, email);
        String token = token(LINK, email);

        // Asked as often as the page likes: nothing changes, the link stays good.
        // The link's address, to its holder (decision D86).
        assertThat(checked(token)).containsEntry("signUp", true).containsEntry("join", false)
            .containsEntry("email", email);
        assertThat(signUp(token)).isTrue();
        assertThat(userOf(email)).isNull();

        // No name: refused, the link unused.
        Map<String, Object> problem = confirm(token, "  ", null).expectStatus().isEqualTo(422).expectBody(MAP)
            .returnResult().getResponseBody();
        assertThat(String.valueOf(problem.get("violations"))).contains("REQUIRED").contains("displayName");
        assertThat(userOf(email)).isNull();
        assertThat(refusal(confirm(token, "x".repeat(201), null), 400)).isEqualTo("INVALID_VALUE");
        assertThat(refusal(confirm(token, "Sora", "xx"), 400)).isEqualTo("INVALID_VALUE");

        Map<String, Object> session = confirm(token, " Sora ", "ja").expectStatus().isOk().expectBody(MAP)
            .returnResult().getResponseBody();
        assertThat(session).containsEntry("status", "SIGNED_IN").containsKey("accessToken");
        Map<String, Object> user = userOf(email);
        assertThat(user).containsEntry("verified_email", email).containsEntry("password_hash", null)
            .containsEntry("registered_email", null);
        assertThat(query("""
            SELECT display_name, locale FROM sec_user_version WHERE user_id = ?::uuid ORDER BY version_no DESC
            LIMIT 1""", user.get("user_id")).getFirst()).containsEntry("display_name", "Sora")
            // The language the link was asked for in, which its mail went in, not the opening page's (D99 item 4).
            .containsEntry("locale", "en");
        assertThat(rolesOf((String) user.get("user_id"))).containsExactly(MEMBER);
        // Opened by a link: no password yet, which the account page says (17zz36).
        assertThat(get("/api/auth/me", bearerOf(session)).expectStatus().isOk().expectBody(MAP).returnResult()
            .getResponseBody()).containsEntry("passwordSet", false);
        // Asked on every check too, so that a refusal shows before the name is asked for.
        assertThat(seen(email)).hasSize(4).allSatisfy(attempt -> {
            assertThat(attempt.path()).isEqualTo(SignUpAttempt.Path.EMAIL_LINK);
            assertThat(attempt.userId()).isNull();
        });

        // Used: the check and the link are no good any more. The check also says the address (decision D86).
        Map<String, Object> used = check(token).expectStatus().isEqualTo(422).expectBody(MAP).returnResult()
            .getResponseBody();
        assertThat(ruleCode(used)).isEqualTo("TOKEN_INVALID");
        assertThat(used).containsEntry("email", email);
        assertThat(refusal(confirm(token, "Sora", null), 422)).isEqualTo("TOKEN_INVALID");

        // Next time the address is an account's: a sign-in link, no name asked.
        ask(ONE, email);
        String again = token(LINK, email);
        assertThat(checked(again)).containsEntry("signUp", false).containsEntry("join", false)
            .containsEntry("email", email);
        assertThat(confirm(again, null, null).expectStatus().isOk().expectBody(MAP).returnResult()
            .getResponseBody()).containsEntry("status", "SIGNED_IN");
    }

    /**
     * Where the entry asks for it (decision D101), the link's sign-up sets the password in the same step: checked as a
     * reset is (400, the link unused), hashed, never recorded; the account then signs in with it.
     */
    @Test
    void anEntryAskingForThePasswordSetsItOnSigningUp() {
        assertThat(client.get().uri("/api/auth/entries/" + PW).exchange().expectStatus().isOk().expectBody(MAP).returnResult()
            .getResponseBody()).containsEntry("signUpPassword", true).containsEntry("passwordMinLength", 10);
        assertThat(client.get().uri("/api/auth/entries/" + ONE).exchange().expectStatus().isOk().expectBody(MAP).returnResult()
            .getResponseBody()).containsEntry("signUpPassword", false);

        String email = address("withpw");
        ask(PW, email);
        String token = token(LINK, email);
        assertThat(checked(token)).containsEntry("signUp", true);

        // None, or too short: 400 with the field, no account, the link unused.
        Map<String, Object> missing = confirm(token, "Sora", null).expectStatus().isBadRequest().expectBody(MAP)
            .returnResult().getResponseBody();
        assertThat(String.valueOf(missing.get("violations"))).contains("password").contains("PASSWORD_TOO_SHORT");
        Map<String, Object> shortOne = confirm(token, "Sora", null, "123456789").expectStatus().isBadRequest()
            .expectBody(MAP).returnResult().getResponseBody();
        assertThat(String.valueOf(shortOne.get("violations"))).contains("password").contains("PASSWORD_TOO_SHORT");
        assertThat(userOf(email)).isNull();
        // The name is still asked first: no hashing for a step that is refused anyway.
        assertThat(String.valueOf(confirm(token, null, null, "123456789").expectStatus().isEqualTo(422)
            .expectBody(MAP).returnResult().getResponseBody().get("violations"))).contains("displayName");
        assertThat(checked(token)).containsEntry("signUp", true);

        String password = "kyoto 2026 maple";
        Map<String, Object> session = confirm(token, "Sora", null, password).expectStatus().isOk().expectBody(MAP)
            .returnResult().getResponseBody();
        assertThat(session).containsEntry("status", "SIGNED_IN");
        Map<String, Object> user = userOf(email);
        assertThat((String) user.get("password_hash")).startsWith("$2");
        assertThat(get("/api/auth/me", bearerOf(session)).expectStatus().isOk().expectBody(MAP).returnResult()
            .getResponseBody()).containsEntry("passwordSet", true);
        assertThat(query("SELECT password_changed_at FROM sec_user_version WHERE user_id = ?::uuid ORDER BY"
            + " version_no DESC LIMIT 1", user.get("user_id")).getFirst().get("password_changed_at")).isNotNull();
        // Next time: the address and this password sign in.
        assertThat(loginTo(email, password, PW).expectStatus().isOk().expectBody(MAP).returnResult()
            .getResponseBody()).containsEntry("status", "SIGNED_IN");
        // Never in the records.
        assertThat(query("SELECT 1 FROM op_process WHERE input_summary::text LIKE ?", "%" + password + "%"))
            .isEmpty();
        assertThat(query("SELECT 1 FROM op_process WHERE input_summary::text LIKE '%123456789%'")).isEmpty();

        // A sign-in link ignores a password: it never changes the account's.
        ask(PW, email);
        String again = token(LINK, email);
        assertThat(checked(again)).containsEntry("signUp", false);
        String hash = (String) user.get("password_hash");
        assertThat(confirm(again, null, null, "another long password").expectStatus().isOk().expectBody(MAP)
            .returnResult().getResponseBody()).containsEntry("status", "SIGNED_IN");
        assertThat(userOf(email)).containsEntry("password_hash", hash);
    }

    /** Where the entry does not ask (the default), a password given on signing up is ignored: no password, as before. */
    @Test
    void anEntryNotAskingIgnoresAPassword() {
        String email = address("nopw");
        ask(ONE, email);
        String token = token(LINK, email);
        assertThat(confirm(token, "Sora", null, "kyoto 2026 maple").expectStatus().isOk().expectBody(MAP)
            .returnResult().getResponseBody()).containsEntry("status", "SIGNED_IN");
        assertThat(userOf(email)).containsEntry("password_hash", null);
    }

    @Test
    void aUserOfAnotherEntryJoinsByLink() {
        String email = address("joiner");
        String userId = createUserWithEmail(unique("joiner"), email, PASSWORD);
        verifyEmail(userId);
        assign(userId, roleId(CUSTOMER), null);

        ask(ONE, email);
        String token = token(LINK, email);
        // A join, said before anything changes (17zz35).
        assertThat(checked(token)).containsEntry("signUp", false).containsEntry("join", true)
            .containsEntry("email", email);
        // The check is a dry run: no role yet.
        assertThat(rolesOf(userId)).containsExactly(CUSTOMER);

        assertThat(confirm(token, null, null).expectStatus().isOk().expectBody(MAP).returnResult()
            .getResponseBody()).containsEntry("status", "SIGNED_IN");
        assertThat(rolesOf(userId)).containsExactlyInAnyOrder(CUSTOMER, MEMBER);
        // The password stays: a verified account is not taken over.
        assertThat(userOf(email).get("password_hash")).isNotNull();
        assertThat(seen(email)).filteredOn(attempt -> attempt.path() == SignUpAttempt.Path.EMAIL_LINK)
            .isNotEmpty().allSatisfy(attempt -> assertThat(attempt.userId()).isEqualTo(userId));
    }

    @Test
    void aJoinTakesOverAnAccountSomebodyRegisteredWithoutTheMailbox() {
        // Registered at the portal with a password, never verified: whoever owns the mailbox takes it on joining.
        String email = address("claimjoin");
        register(PORTAL, email, PASSWORD).expectStatus().isAccepted();
        String userId = (String) userOf(email).get("user_id");
        ask(ONE, email);
        assertThat(confirm(token(LINK, email), null, null).expectStatus().isOk().expectBody(MAP).returnResult()
            .getResponseBody()).containsEntry("status", "SIGNED_IN");
        assertThat(userOf(email)).containsEntry("user_id", userId).containsEntry("password_hash", null)
            .containsEntry("verified_email", email);
        assertThat(rolesOf(userId)).containsExactlyInAnyOrder(CUSTOMER, MEMBER);
        assertThat(refusal(loginTo(email, PASSWORD, PORTAL), 401)).isEqualTo("LOGIN_FAILED");
    }

    @Test
    void aJoinIsAskedOfTheGuardsAndProtectedGrantsNeedApproval() {
        String refused = address(ItSignInFixtures.SIGN_UP_REFUSED_PREFIX + "-join");
        String refusedId = createUserWithEmail(unique("refused"), refused, PASSWORD);
        verifyEmail(refusedId);
        assign(refusedId, roleId(CUSTOMER), null);
        ask(ONE, refused);
        String token = token(LINK, refused);
        assertThat(refusal(confirm(token, null, null), 403)).isEqualTo("SIGN_UP_REFUSED");
        assertThat(rolesOf(refusedId)).containsExactly(CUSTOMER);

        String gold = address("gold");
        String goldId = createUserWithEmail(unique("gold"), gold, PASSWORD);
        verifyEmail(goldId);
        assign(goldId, roleId(CUSTOMER), null);
        ask(GOLD, gold);
        assertThat(refusal(confirm(token(LINK, gold), null, null), 422))
            .isEqualTo("PROTECTED_CHANGE_REQUIRES_APPROVAL");
        assertThat(rolesOf(goldId)).containsExactly(CUSTOMER);
    }

    @Test
    void aLinkThatCannotBeUsedTellsItsAddressAndNothingMore() {
        String email = address("stale");
        ask(ONE, email);
        String first = token(LINK, email);
        ask(ONE, email);
        String second = token(LINK, email);
        assertThat(second).isNotEqualTo(first);
        // Both hold until one is used (D53); once the second is, the first cannot be: the same 422, with the address
        // to send a new one to (decision D86).
        confirm(second, "Ann", null).expectStatus().isOk();
        Map<String, Object> superseded = check(first).expectStatus().isEqualTo(422).expectBody(MAP).returnResult()
            .getResponseBody();
        assertThat(ruleCode(superseded)).isEqualTo("TOKEN_INVALID");
        assertThat(superseded).containsEntry("email", email);
        // A token nobody issued, or of another purpose: no address.
        Map<String, Object> unknown = check("not-a-token-anybody-issued").expectStatus().isEqualTo(422).expectBody(MAP)
            .returnResult().getResponseBody();
        assertThat(ruleCode(unknown)).isEqualTo("TOKEN_INVALID");
        assertThat(unknown).doesNotContainKey("email");
        // The address is told only in the answer: no record of opening links holds it.
        assertThat(query("SELECT count(*) AS n FROM op_process o WHERE o.process_name = ? AND row_to_json(o)::text"
            + " LIKE ?", "SPONSOR_EMAIL_LINK_OPEN", "%" + email + "%").getFirst().get("n")).isEqualTo(0L);
    }

    @Test
    void theEntryTakesNoPasswordRegistrationAndTellsTheFrontEnd() {
        assertThat(refusal(register(ONE, address("pw"), PASSWORD), 422)).isEqualTo("SIGN_UP_DISABLED");
        assertThat(client.get().uri("/api/auth/entries/one").exchange().expectStatus().isOk().expectBody(MAP)
            .returnResult().getResponseBody()).containsEntry("unifiedSignIn", true)
            // What the pages say of links and passwords (17zz36): the settings, not text of their own.
            .containsEntry("emailLinkTtlSeconds", 900).containsEntry("passwordResetTtlSeconds", 3600)
            .containsEntry("passwordMinLength", 10);
        assertThat(client.get().uri("/api/auth/entries/portal").exchange().expectStatus().isOk().expectBody(MAP)
            .returnResult().getResponseBody()).containsEntry("unifiedSignIn", false);
    }

    @Test
    void elsewhereALinkStillOpensTheAccountAtOnceAndNobodyJoins() {
        // The portal is as before: an address nobody has gets its account on using the link, without a name.
        String email = address("portal");
        ask(PORTAL, email);
        String token = token(LINK, email);
        assertThat(signUp(token)).isFalse();
        assertThat(confirm(token, null, null).expectStatus().isOk().expectBody(MAP).returnResult()
            .getResponseBody()).containsEntry("status", "SIGNED_IN");
        assertThat(rolesOf((String) userOf(email).get("user_id"))).containsExactly(CUSTOMER);

        // A member of the unified entry at the portal: the portal does not accept the role, and nobody joins it by link.
        String member = address("member");
        ask(ONE, member);
        confirm(token(LINK, member), "Mei", null).expectStatus().isOk();
        ask(PORTAL, member);
        assertThat(to(member)).hasSize(1);
    }
}
