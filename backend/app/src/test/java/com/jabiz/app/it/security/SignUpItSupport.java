package com.jabiz.app.it.security;

import com.icegreen.greenmail.junit5.GreenMailExtension;
import com.jabiz.app.commerce.PortalOrders;
import com.jabiz.runtime.event.OutboxDeliverer;
import com.jabiz.runtime.security.SecurityEntities;
import jakarta.mail.BodyPart;
import jakarta.mail.Multipart;
import jakarta.mail.Part;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.BeforeEach;
import com.jabiz.runtime.security.SignUpRateLimits;
import com.jabiz.security.Base32;
import com.jabiz.security.Totp;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.test.web.reactive.server.WebTestClient;
import org.springframework.web.server.WebFilter;

import java.net.InetSocketAddress;
import java.time.Duration;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Self-registration, verification and password reset against a local SMTP server (docs/design/10-security.md section
 * 15; decision D36; ROADMAP phase 16b-2). The application's {@code portal} entry registers customers with the role
 * {@value #CUSTOMER}, created here once per test class (each class has its own schema); the administration accepts
 * {@value #BACK_OFFICE} only ({@link #ENTRY_PROPERTIES}), and {@value #LOOSE} accepts customers without a verified
 * address (where somebody who registered an address of somebody else can sign in). The mock server has no
 * connections: a test filter sets the client's address from a header, and every client address is drawn from one
 * counter, so that the rate limit of one client never carries over. The rate limits run on a time of the tests' own
 * ({@link FixedTimeLimits}), which does not move by itself.
 */
abstract class SignUpItSupport extends SecurityItSupport {

    /** Turns registration on, with the administration limited to the back office; for {@code @SpringBootTest}. */
    static final String ENTRY_PROPERTIES_REGISTRATION = "jabiz.security.entries.portal.self-registration=true";
    static final String ENTRY_PROPERTIES_ADMIN = "jabiz.security.entries.admin.accepted-roles=IT_BACK_OFFICE";
    static final String ENTRY_PROPERTIES_LOOSE = "jabiz.security.entries.loose.accepted-roles=CUSTOMER";
    /** All three, for reading. */
    static final String[] ENTRY_PROPERTIES = {ENTRY_PROPERTIES_REGISTRATION, ENTRY_PROPERTIES_ADMIN,
        ENTRY_PROPERTIES_LOOSE};

    static final String CUSTOMER = "CUSTOMER";
    static final String BACK_OFFICE = "IT_BACK_OFFICE";
    static final String PORTAL = "portal";
    static final String LOOSE = "loose";
    static final String PASSWORD = "correct horse battery";
    static final String CONNECTION = "X-It-Connection";

    /**
     * The links of the platform's mail: below the entry's frontend ({entryUrl}, decision D43 item 4), {@code /portal/}
     * for the portal, the root for the other entries.
     */
    static final Pattern VERIFY_LINK = Pattern.compile(
        "https://app\\.example\\.com/(?:portal/)?auth/verify-email\\?entry=([a-z0-9-]+)&token=([A-Za-z0-9_-]+)");
    static final Pattern JOIN_LINK = Pattern.compile(
        "https://app\\.example\\.com/(?:portal/)?auth/join\\?entry=([a-z0-9-]+)&token=([A-Za-z0-9_-]+)");
    static final Pattern RESET_LINK = Pattern.compile(
        "https://app\\.example\\.com/(?:portal/)?auth/password-reset\\?entry=([a-z0-9-]+)&token=([A-Za-z0-9_-]+)");

    private static final AtomicInteger ADDRESSES = new AtomicInteger();

    /**
     * The sign-up rate limits on a time of the tests' own: buckets fill only when a test advances {@link #NANOS}, never
     * because a slow test took long.
     */
    @TestConfiguration
    static class FixedTimeLimits {

        static final AtomicLong NANOS = new AtomicLong();

        @Bean
        @Primary
        SignUpRateLimits fixedTimeSignUpRateLimits() {
            return new SignUpRateLimits(20, 3, Duration.ofHours(1), NANOS::get);
        }
    }

    @Autowired
    OutboxDeliverer deliverer;

    /** The client address of the current test's requests. */
    String clientAddress;

    abstract GreenMailExtension mail();

    /** A client address no other request of this run had. */
    static String nextClient() {
        int n = ADDRESSES.incrementAndGet();
        return "198.51." + (n / 250) + "." + (1 + n % 250);
    }

    @BeforeEach
    @Override
    protected void client() {
        clientAddress = nextClient();
        WebFilter connection = (exchange, chain) -> {
            String address = exchange.getRequest().getHeaders().getFirst(CONNECTION);
            String chosen = address != null ? address : clientAddress;
            return chain.filter(exchange.mutate().request(request -> request
                .remoteAddress(new InetSocketAddress(chosen, 40000))).build());
        };
        client = WebTestClient.bindToApplicationContext(context).webFilter(connection).build();
    }

    @BeforeEach
    void customerRole() {
        if (query("SELECT 1 FROM sec_role_version WHERE role_code = ?", CUSTOMER).isEmpty()) {
            createRole(CUSTOMER, PortalOrders.PERMISSION);
            createRole(BACK_OFFICE, "*");
        }
    }

    static String address(String prefix) {
        return unique(prefix).toLowerCase() + "@example.com";
    }

    WebTestClient.ResponseSpec anonymous(String path, Map<String, ?> body) {
        return client.post().uri(path).contentType(MediaType.APPLICATION_JSON).bodyValue(body).exchange();
    }

    WebTestClient.ResponseSpec register(String entry, String email, String password) {
        Map<String, Object> body = new HashMap<>();
        body.put("entry", entry);
        body.put("email", email);
        body.put("password", password);
        return anonymous("/api/auth/register", body);
    }

    WebTestClient.ResponseSpec loginTo(String name, String password, String entry) {
        Map<String, Object> body = new HashMap<>(Map.of("userName", name, "password", password));
        if (entry != null) {
            body.put("entry", entry);
        }
        return anonymous("/api/auth/login", body);
    }

    String refusal(WebTestClient.ResponseSpec response, int status) {
        return ruleCode(response.expectStatus().isEqualTo(status).expectBody(MAP).returnResult().getResponseBody());
    }

    int deliver() {
        return deliverer.deliverPending().block();
    }

    /** Mail received at the address, oldest first. */
    List<MimeMessage> to(String address) {
        return Arrays.stream(mail().getReceivedMessages()).filter(message -> {
            try {
                return message.getAllRecipients()[0].toString().equalsIgnoreCase(address);
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
        }).toList();
    }

    /** The token of the link in the latest mail to the address that has one of the pattern. */
    String token(Pattern pattern, String address) {
        List<MimeMessage> received = to(address);
        for (int i = received.size() - 1; i >= 0; i--) {
            Matcher matcher = pattern.matcher(text(received.get(i)));
            if (matcher.find()) {
                return matcher.group(2);
            }
        }
        throw new AssertionError("No link " + pattern + " in the mail to " + address);
    }

    /** The plain text of a mail. */
    static String text(MimeMessage message) {
        try {
            return part(message, "text/plain");
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private static String part(Part part, String type) throws Exception {
        if (part.isMimeType(type)) {
            return String.valueOf(part.getContent());
        }
        if (part.getContent() instanceof Multipart multipart) {
            for (int i = 0; i < multipart.getCount(); i++) {
                BodyPart child = multipart.getBodyPart(i);
                String found = part(child, type);
                if (found != null) {
                    return found;
                }
            }
        }
        return null;
    }

    /** The user of an address (current version), or null. */
    static Map<String, Object> userOf(String email) {
        List<Map<String, Object>> rows = query("""
            SELECT DISTINCT ON (user_id) user_id::text AS user_id, user_name, email, registered_email, verified_email,
                   email_verified_at,
                   password_hash, password_changed_at, enabled, is_deleted
            FROM sec_user_version WHERE lower(email) = lower(?) ORDER BY user_id, version_no DESC""", email);
        assertThat(rows).hasSizeLessThanOrEqualTo(1);
        return rows.isEmpty() ? null : rows.getFirst();
    }

    /** The role codes the user is assigned (current versions). */
    static List<String> rolesOf(String userId) {
        return query("""
            SELECT r.role_code FROM (SELECT DISTINCT ON (user_role_id) role_id, is_deleted FROM sec_user_role_version
                WHERE user_id = ?::uuid ORDER BY user_role_id, version_no DESC) a
            JOIN (SELECT DISTINCT ON (role_id) role_id, role_code FROM sec_role_version
                ORDER BY role_id, version_no DESC) r ON r.role_id = a.role_id
            WHERE NOT a.is_deleted ORDER BY r.role_code""", userId).stream()
            .map(row -> String.valueOf(row.get("role_code"))).toList();
    }

    /** Marks a user's current address verified (the test fixture's process, as an administrator). */
    void verifyEmail(String userId) {
        post("/api/processes/IT_EMAIL_VERIFY/latest", admin(), Map.of("userId", userId)).expectStatus().isOk();
    }

    /** A user created by an administrator, with an address and a password; returns the user id. */
    @SuppressWarnings("unchecked")
    String createUserWithEmail(String name, String email, String password) {
        Map<String, Object> input = new HashMap<>(Map.of("userName", name, "displayName", name, "email", email));
        if (password != null) {
            input.put("password", password);
        }
        Map<String, Object> result = post("/api/processes/SEC_USER_CREATE/latest", admin(), input)
            .expectStatus().isOk().expectBody(MAP).returnResult().getResponseBody();
        return (String) ((Map<String, Object>) result.get("output")).get("userId");
    }

    /** The role id of a code. */
    static String roleId(String code) {
        return String.valueOf(query("SELECT role_id::text AS id FROM sec_role_version WHERE role_code = ?", code)
            .getFirst().get("id"));
    }

    /** Sets up a second factor in the session; returns its secret. */
    String enrollMfa(String bearer) {
        String secret = (String) post("/api/auth/mfa/enroll", bearer, Map.of()).expectStatus().isOk()
            .expectBody(MAP).returnResult().getResponseBody().get("secret");
        post("/api/auth/mfa/enroll/confirm", bearer, Map.of("code", totp(secret))).expectStatus().isOk();
        return secret;
    }

    String totp(String secret) {
        return Totp.code(Base32.decode(secret), Totp.step(clock.instant()));
    }

    /** Whether the user has a second factor (current version). */
    static boolean hasMfa(String userId) {
        return !query("""
            SELECT 1 FROM (SELECT DISTINCT ON (user_mfa_id) is_deleted FROM sec_user_mfa_version
                WHERE user_id = ?::uuid ORDER BY user_mfa_id, version_no DESC) m WHERE NOT m.is_deleted""", userId)
            .isEmpty();
    }

    /** Changes a user's attributes as an administrator (holder of {@code security.user.write}). */
    void updateUser(String userId, Map<String, Object> attributes) {
        Map<String, Object> user = get("/api/datasets/" + userDataset() + "/entities/" + userId, admin())
            .expectStatus().isOk().expectBody(MAP).returnResult().getResponseBody();
        post("/api/datasets/" + userDataset() + "/commit", admin(), Map.of("changes", List.of(Map.of(
            "action", "UPDATE", "id", userId, "version", user.get("version"), "attributes", attributes))))
            .expectStatus().isOk();
    }

    Map<String, Object> session(String name, String password, String entry) {
        return loginTo(name, password, entry).expectStatus().isOk().expectBody(MAP).returnResult().getResponseBody();
    }

    static String userDataset() {
        return SecurityEntities.USER_DATASET;
    }
}
