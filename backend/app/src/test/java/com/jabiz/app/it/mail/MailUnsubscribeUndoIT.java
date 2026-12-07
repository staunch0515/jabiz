package com.jabiz.app.it.mail;

import com.jabiz.app.it.security.SecurityItSupport;
import com.jabiz.context.RequestContext;
import com.jabiz.runtime.erasure.AccountErasure;
import com.jabiz.runtime.process.ProcessExecutor;
import com.jabiz.runtime.security.JwtService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpHeaders;

import java.time.Duration;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The undo of an unsubscribe link (docs/design/18-numbering-approvals-tasks.md section 5.6; decision D92): only the
 * very token that turned a template off, for its user (or plain address), within the window, restores that one
 * preference; repeating either changes nothing; the answers name the template and the masked address, nothing more,
 * and open no session.
 */
@SpringBootTest
class MailUnsubscribeUndoIT extends SecurityItSupport {

    private static final String UNSUBSCRIBE = "/api/auth/mail/unsubscribe";
    private static final String RESUBSCRIBE = "/api/auth/mail/resubscribe";

    @Autowired
    JwtService jwt;

    @Autowired
    ProcessExecutor executor;

    private record User(String id, String email) {}

    @SuppressWarnings("unchecked")
    private User user() {
        String name = unique("undo");
        String email = name.toLowerCase(Locale.ROOT) + "@example.com";
        Map<String, Object> input = new HashMap<>();
        input.put("userName", name);
        input.put("email", email);
        Map<String, Object> result = post("/api/processes/SEC_USER_CREATE/latest", admin(), input)
            .expectStatus().isOk().expectBody(MAP).returnResult().getResponseBody();
        return new User((String) ((Map<String, Object>) result.get("output")).get("userId"), email);
    }

    /** A fresh token: tokens are issued to the second, so the clock moves on first. */
    private String token(String userId, String template) {
        clock.advance(Duration.ofSeconds(1));
        return jwt.issueUnsubscribe(userId, template);
    }

    private Map<String, Object> link(String path, String token) {
        return post(path, null, Map.of("token", token)).expectStatus().isOk()
            .expectHeader().doesNotExist(HttpHeaders.SET_COOKIE).expectBody(MAP).returnResult().getResponseBody();
    }

    private String refused(String path, String token) {
        return ruleCode(post(path, null, Map.of("token", token)).expectStatus().isEqualTo(422).expectBody(MAP)
            .returnResult().getResponseBody());
    }

    /** The user's latest choice of the template, or null for none. */
    private Object subscribed(String userId, String template) {
        List<Map<String, Object>> rows = query("SELECT subscribed, is_deleted FROM sec_user_mail_preference_version"
            + " WHERE user_id = ?::uuid AND template = ? ORDER BY row_id DESC LIMIT 1", userId, template);
        return rows.isEmpty() || Boolean.TRUE.equals(rows.getFirst().get("is_deleted")) ? null
            : rows.getFirst().get("subscribed");
    }

    private static String masked(String email) {
        return email.charAt(0) + "***" + email.substring(email.indexOf('@'));
    }

    @Test
    void theSameLinkUndoesOnlyItsOwnTemplateAndRepeatingChangesNothing() {
        User user = user();
        String offers = token(user.id(), "it.offers");
        String news = token(user.id(), "it.news");

        Map<String, Object> answer = link(UNSUBSCRIBE, offers);
        // The template's name and the masked address, nothing more: whoever holds a link may not be its owner.
        assertThat(answer).containsExactlyInAnyOrderEntriesOf(Map.of("displayName", "Offers for customers",
            "address", masked(user.email())));
        assertThat(answer.toString()).doesNotContain(user.email()).doesNotContain(user.id());
        link(UNSUBSCRIBE, news);
        assertThat(subscribed(user.id(), "it.offers")).isEqualTo(false);
        assertThat(subscribed(user.id(), "it.news")).isEqualTo(false);

        assertThat(link(RESUBSCRIBE, offers)).isEqualTo(answer);
        assertThat(subscribed(user.id(), "it.offers")).isEqualTo(true);
        // Only that one: the other template stays off.
        assertThat(subscribed(user.id(), "it.news")).isEqualTo(false);
        // Idempotent: the second undo answers alike and writes nothing.
        int versions = query("SELECT 1 FROM sec_user_mail_preference_version WHERE user_id = ?::uuid", user.id())
            .size();
        assertThat(link(RESUBSCRIBE, offers)).isEqualTo(answer);
        assertThat(query("SELECT 1 FROM sec_user_mail_preference_version WHERE user_id = ?::uuid", user.id()))
            .hasSize(versions);
        // The link still unsubscribes, and can undo that again.
        link(UNSUBSCRIBE, offers);
        assertThat(subscribed(user.id(), "it.offers")).isEqualTo(false);
        link(RESUBSCRIBE, offers);
        assertThat(subscribed(user.id(), "it.offers")).isEqualTo(true);
        // One row per link, by the hash of its token: never the token or the address.
        assertThat(query("SELECT token_hash, template FROM sys_mail_unsubscribe_link WHERE user_id = ?::uuid",
            user.id())).hasSize(2).allSatisfy(row -> assertThat(row.get("token_hash").toString())
            .hasSize(64).isNotEqualTo(offers));
    }

    @Test
    void aLinkThatNeverUnsubscribedUndoesNothing() {
        User user = user();
        // Turned off by another link of the same template, not by this one.
        post("/api/auth/mail/unsubscribe", null, Map.of("token", token(user.id(), "it.offers"))).expectStatus().isOk();
        String unused = token(user.id(), "it.offers");
        assertThat(refused(RESUBSCRIBE, unused)).isEqualTo("TOKEN_INVALID");
        assertThat(subscribed(user.id(), "it.offers")).isEqualTo(false);
        // Nor does a forged or empty one.
        assertThat(refused(RESUBSCRIBE, unused + "x")).isEqualTo("TOKEN_INVALID");
        assertThat(refused(RESUBSCRIBE, "")).isEqualTo("TOKEN_INVALID");
        // A template that is no notification has no link to undo.
        assertThat(refused(RESUBSCRIBE, token(user.id(), "it.verify"))).isEqualTo("TOKEN_INVALID");
    }

    @Test
    void theUndoLastsSevenDaysFromTheLatestUnsubscribe() {
        User user = user();
        String offers = token(user.id(), "it.offers");
        link(UNSUBSCRIBE, offers);
        clock.advance(Duration.ofDays(6));
        link(RESUBSCRIBE, offers);
        assertThat(subscribed(user.id(), "it.offers")).isEqualTo(true);

        // Unsubscribing again starts the window anew; past it, the link undoes nothing.
        link(UNSUBSCRIBE, offers);
        clock.advance(Duration.ofDays(7).plusSeconds(1));
        assertThat(refused(RESUBSCRIBE, offers)).isEqualTo("TOKEN_INVALID");
        assertThat(subscribed(user.id(), "it.offers")).isEqualTo(false);
        // The link itself still unsubscribes (it never expires), and so may undo once more.
        link(UNSUBSCRIBE, offers);
        link(RESUBSCRIBE, offers);
        assertThat(subscribed(user.id(), "it.offers")).isEqualTo(true);
    }

    @Test
    void anotherTemplatesOrAnotherUsersTokenUndoesNothing() {
        User user = user();
        User other = user();
        link(UNSUBSCRIBE, token(user.id(), "it.offers"));

        // The same user's link of another template: before and after it unsubscribed that one, it never turns this
        // one on.
        String news = token(user.id(), "it.news");
        assertThat(refused(RESUBSCRIBE, news)).isEqualTo("TOKEN_INVALID");
        link(UNSUBSCRIBE, news);
        link(RESUBSCRIBE, news);
        assertThat(subscribed(user.id(), "it.news")).isEqualTo(true);
        assertThat(subscribed(user.id(), "it.offers")).isEqualTo(false);

        // Another user's link of the same template, used by them: it undoes theirs, never this user's.
        String theirs = token(other.id(), "it.offers");
        assertThat(refused(RESUBSCRIBE, theirs)).isEqualTo("TOKEN_INVALID");
        link(UNSUBSCRIBE, theirs);
        assertThat(link(RESUBSCRIBE, theirs)).containsEntry("address", masked(other.email()));
        assertThat(subscribed(other.id(), "it.offers")).isEqualTo(true);
        assertThat(subscribed(user.id(), "it.offers")).isEqualTo(false);
    }

    @Test
    void aPlainAddressesLinkUndoesItsOptOut() {
        String address = unique("Plain").toLowerCase(Locale.ROOT) + "@Example.com";
        clock.advance(Duration.ofSeconds(1));
        String prospect = jwt.issueAddressUnsubscribe(address, "it.prospect");
        Map<String, Object> answer = link(UNSUBSCRIBE, prospect);
        assertThat(answer).containsEntry("address", masked(address));
        assertThat(answer.toString()).doesNotContain(address);
        assertThat(query("SELECT 1 FROM sys_mail_address_optout WHERE address = ?", address.toLowerCase(Locale.ROOT)))
            .hasSize(1);
        // The link's row holds nothing of the address.
        assertThat(query("SELECT * FROM sys_mail_unsubscribe_link WHERE template = 'it.prospect'"
            + " AND user_id IS NULL")).isNotEmpty().allSatisfy(row -> assertThat(row.toString())
            .doesNotContainIgnoringCase(address));

        assertThat(link(RESUBSCRIBE, prospect)).isEqualTo(answer);
        assertThat(query("SELECT 1 FROM sys_mail_address_optout WHERE address = ?", address.toLowerCase(Locale.ROOT)))
            .isEmpty();
        assertThat(link(RESUBSCRIBE, prospect)).isEqualTo(answer);

        // Another address's link undoes nothing of this one.
        link(UNSUBSCRIBE, prospect);
        clock.advance(Duration.ofSeconds(1));
        String another = jwt.issueAddressUnsubscribe("x" + address, "it.prospect");
        assertThat(refused(RESUBSCRIBE, another)).isEqualTo("TOKEN_INVALID");
        assertThat(query("SELECT 1 FROM sys_mail_address_optout WHERE address = ?", address.toLowerCase(Locale.ROOT)))
            .hasSize(1);
    }

    @Test
    void anErasedAccountsLinksUndoNothing() {
        User user = user();
        String offers = token(user.id(), "it.offers");
        link(UNSUBSCRIBE, offers);
        asRequest(RequestContext.system(Locale.ENGLISH, "it-undo"), executor.execute(AccountErasure.ERASE,
            new AccountErasure.EraseInput(UUID.fromString(user.id()), "it-support"))).block();
        assertThat(query("SELECT 1 FROM sys_mail_unsubscribe_link WHERE user_id = ?::uuid", user.id())).isEmpty();
        assertThat(refused(RESUBSCRIBE, offers)).isEqualTo("TOKEN_INVALID");
        // Nor does the link unsubscribe again: nothing of the account comes back.
        assertThat(refused(UNSUBSCRIBE, offers)).isEqualTo("TOKEN_INVALID");
        assertThat(query("SELECT 1 FROM sys_mail_unsubscribe_link WHERE user_id = ?::uuid", user.id())).isEmpty();
        assertThat(query("SELECT 1 FROM sec_user_mail_preference_version WHERE user_id = ?::uuid"
            + " AND NOT is_deleted AND row_id > (SELECT max(row_id) FROM sec_user_mail_preference_version"
            + " WHERE user_id = ?::uuid AND is_deleted)", user.id(), user.id())).isEmpty();
    }
}
