package com.jabiz.app.it.security;

import com.icegreen.greenmail.junit5.GreenMailExtension;
import com.icegreen.greenmail.util.ServerSetup;
import com.jabiz.runtime.erasure.AccountDeletionProcesses;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.RegisterExtension;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.reactive.server.WebTestClient;

import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Each entry's own waiting period before a requested deletion is carried out (docs/design/10-security.md section 17.5;
 * decision D88): the portal waits 30 days, the loose entry the global 14. A request signed in or by a mailed link
 * waits its entry's period; one an administrator schedules waits the longest of the entries the user may ask at, and
 * never less than the global one. The pages learn the period from the status and the entry.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.MOCK, properties = {
    "jabiz.mail.enabled=true", "jabiz.mail.from=jabiz@example.com", "jabiz.mail.base-url=https://app.example.com",
    "spring.mail.host=localhost", "spring.mail.port=3042", SignUpItSupport.ENTRY_PROPERTIES_REGISTRATION,
    SignUpItSupport.ENTRY_PROPERTIES_ADMIN, SignUpItSupport.ENTRY_PROPERTIES_LOOSE,
    "jabiz.security.entries.portal.account-deletion=true",
    "jabiz.security.entries.portal.account-deletion-cooling-off=P30D",
    "jabiz.security.entries.loose.account-deletion=true"})
@Import(SignUpItSupport.FixedTimeLimits.class)
class AccountDeletionCoolingOffIT extends SignUpItSupport {

    @RegisterExtension
    static final GreenMailExtension MAIL = new GreenMailExtension(new ServerSetup(3042, null, ServerSetup.PROTOCOL_SMTP));

    static final Pattern LINK = Pattern.compile(
        "https://app\\.example\\.com/(?:portal/)?auth/account-deletion\\?entry=([a-z]+)&token=([A-Za-z0-9_-]+)");

    static final Duration PORTAL_PERIOD = Duration.ofDays(30);
    static final Duration GLOBAL_PERIOD = Duration.ofDays(14);

    @DynamicPropertySource
    static void maintenance(DynamicPropertyRegistry registry) {
        registry.add("jabiz.erasure.datasource.url", () -> DB.r2dbcUrl() + "?schema=" + schema());
        registry.add("jabiz.erasure.datasource.username", DB::username);
        registry.add("jabiz.erasure.datasource.password", DB::password);
    }

    @Override
    GreenMailExtension mail() {
        return MAIL;
    }

    @BeforeEach
    void maintenanceRole() {
        execute("DO $$ BEGIN CREATE ROLE jabiz_maintenance; EXCEPTION WHEN duplicate_object THEN NULL; END $$");
        execute("DO $$ BEGIN EXECUTE 'GRANT jabiz_maintenance TO ' || quote_ident(current_user);"
            + " EXCEPTION WHEN OTHERS THEN NULL; END $$");
    }

    @Test
    void signedInTheRequestWaitsThePeriodOfTheEntry() {
        String atPortal = address("portaler");
        String portalUser = customer(atPortal);
        String portalBearer = bearerOf(sessionAt(atPortal, PORTAL));
        String atLoose = address("looser");
        String looseUser = customer(atLoose);
        String looseBearer = bearerOf(sessionAt(atLoose, LOOSE));

        assertThat(status(portalBearer)).containsEntry("available", true)
            .containsEntry("coolingOffSeconds", (int) PORTAL_PERIOD.toSeconds());
        assertThat(status(looseBearer)).containsEntry("coolingOffSeconds", (int) GLOBAL_PERIOD.toSeconds());

        Instant asked = clock.instant();
        Map<String, Object> requested = ask(portalBearer).expectStatus().isOk().expectBody(MAP).returnResult()
            .getResponseBody();
        assertThat(Instant.parse((String) requested.get("dueTime"))).isEqualTo(asked.plus(PORTAL_PERIOD));
        ask(looseBearer).expectStatus().isOk();
        assertThat(dueOf(portalUser)).isEqualTo(asked.plus(PORTAL_PERIOD));
        assertThat(dueOf(looseUser)).isEqualTo(asked.plus(GLOBAL_PERIOD));

        // The mail says the entry's date.
        deliver();
        assertThat(text(to(atPortal).getLast())).contains("will be deleted on "
            + asked.plus(PORTAL_PERIOD).toString().substring(0, 10));
    }

    @Test
    void byAMailedLinkTheRequestWaitsThePeriodOfTheEntryTheLinkWasSentFor() {
        String atPortal = address("webportal");
        String portalUser = customer(atPortal);
        String atLoose = address("webloose");
        String looseUser = customer(atLoose);

        askByMail(PORTAL, atPortal).expectStatus().isAccepted();
        askByMail(LOOSE, atLoose).expectStatus().isAccepted();
        deliver();
        Instant asked = clock.instant();
        confirm(token(LINK, atPortal)).expectStatus().isOk();
        confirm(token(LINK, atLoose)).expectStatus().isOk();

        assertThat(dueOf(portalUser)).isEqualTo(asked.plus(PORTAL_PERIOD));
        assertThat(dueOf(looseUser)).isEqualTo(asked.plus(GLOBAL_PERIOD));
    }

    @Test
    void anAdministratorsRequestWaitsTheLongestPeriodOfTheEntriesTheUserMayAskAt() {
        // A customer may ask at the portal (30 days) and the loose entry (14): the longer.
        String customer = customer(address("scheduled"));
        // Nobody accepts a user without roles: the global period.
        String roleless = createUser(unique("roleless"), PASSWORD);

        Instant asked = clock.instant();
        schedule(customer).expectStatus().isOk();
        schedule(roleless).expectStatus().isOk();

        assertThat(dueOf(customer)).isEqualTo(asked.plus(PORTAL_PERIOD));
        assertThat(dueOf(roleless)).isEqualTo(asked.plus(GLOBAL_PERIOD));
    }

    @Test
    void theEntrySaysItsPeriodToItsPages() {
        assertThat(entryInfo(PORTAL)).containsEntry("accountDeletionCoolingOffSeconds",
            (int) PORTAL_PERIOD.toSeconds());
        assertThat(entryInfo(LOOSE)).containsEntry("accountDeletionCoolingOffSeconds",
            (int) GLOBAL_PERIOD.toSeconds());
        // Where nobody asks, the global period.
        assertThat(entryInfo("admin")).containsEntry("accountDeletionCoolingOffSeconds",
            (int) GLOBAL_PERIOD.toSeconds());
    }

    // ================= helpers =================

    /** A customer at a verified address, signing in with {@link #PASSWORD}; returns the user id. */
    @SuppressWarnings("unchecked")
    private String customer(String email) {
        Map<String, Object> output = (Map<String, Object>) post("/api/processes/SEC_USER_CREATE/latest", admin(),
            Map.of("userName", email, "displayName", "Customer", "password", PASSWORD, "email", email))
            .expectStatus().isOk().expectBody(MAP).returnResult().getResponseBody().get("output");
        String userId = (String) output.get("userId");
        bypassingTheGuard("UPDATE sec_user_version SET verified_email = email WHERE user_id = '" + userId + "'");
        assign(userId, roleId(CUSTOMER), null);
        return userId;
    }

    private Map<String, Object> sessionAt(String email, String entry) {
        return loginTo(email, PASSWORD, entry).expectStatus().isOk().expectBody(MAP).returnResult().getResponseBody();
    }

    private Map<String, Object> status(String bearer) {
        return get("/api/auth/account/deletion", bearer).expectStatus().isOk().expectBody(MAP).returnResult()
            .getResponseBody();
    }

    private Map<String, Object> entryInfo(String entry) {
        return client.get().uri("/api/auth/entries/" + entry).exchange().expectStatus().isOk().expectBody(MAP)
            .returnResult().getResponseBody();
    }

    private WebTestClient.ResponseSpec ask(String bearer) {
        Map<String, Object> body = new HashMap<>();
        body.put("currentPassword", PASSWORD);
        body.put("acknowledgedNotices", List.of());
        return post("/api/auth/account/deletion", bearer, body);
    }

    private WebTestClient.ResponseSpec askByMail(String entry, String email) {
        return anonymous("/api/auth/account-deletion", Map.of("entry", entry, "email", email));
    }

    private WebTestClient.ResponseSpec confirm(String token) {
        return anonymous("/api/auth/account-deletion/confirm", Map.of("token", token, "acknowledgedNotices",
            List.of()));
    }

    private WebTestClient.ResponseSpec schedule(String userId) {
        return post("/api/processes/" + AccountDeletionProcesses.SCHEDULE + "/latest", bearer("security.user.erase"),
            Map.of("userId", userId));
    }

    private Instant dueOf(String userId) {
        Object due = query("SELECT due_time FROM sys_account_deletion WHERE user_id = ?::uuid", userId).getFirst()
            .get("due_time");
        return due instanceof OffsetDateTime time ? time.toInstant() : ((java.sql.Timestamp) due).toInstant();
    }

    private static void bypassingTheGuard(String statement) {
        try (java.sql.Connection connection = DB.connect(schema());
             java.sql.Statement sql = connection.createStatement()) {
            sql.execute("SET session_replication_role = replica");
            sql.execute(statement);
        } catch (java.sql.SQLException e) {
            throw new IllegalStateException(e);
        }
    }
}
