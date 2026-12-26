package com.jabiz.quizbuks.it;

import com.icegreen.greenmail.junit5.GreenMailExtension;
import com.icegreen.greenmail.util.GreenMailUtil;
import com.icegreen.greenmail.util.ServerSetup;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.RegisterExtension;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.reactive.server.WebTestClient;

import java.time.Duration;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * A publication's share link (docs/quizbuks/plans/Q15-share-link.md): anybody reads a live publication's page through
 * the public template, with a whitelist of its fields and the sponsor's company only, and nothing while it is
 * scheduled, once it is paused, or when it is unknown; the app's entry signs in by a mailed link (platform decision D54) that leads back to the
 * publication's page, opening a verified taker's account for an address nobody uses.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.MOCK, properties = {
    "jabiz.mail.enabled=true", "jabiz.mail.from=quizbuks@example.com",
    "jabiz.mail.base-url=https://quizbuks.example.com",
    "spring.mail.host=localhost", "spring.mail.port=3047",
    "jabiz.security.entries.app.self-registration=true"})
class ShareLinkIT extends PlayItSupport {

    @RegisterExtension
    static final GreenMailExtension MAIL = new GreenMailExtension(new ServerSetup(3047, null,
        ServerSetup.PROTOCOL_SMTP));

    static final String TEMPLATE = "qb.public.publication";

    /** The mailed sign-in link; the platform adds the mail's language last (`ui=`, D99). */
    static final Pattern LINK = Pattern.compile(
        "https://quizbuks\\.example\\.com/taker/auth/email-link\\?entry=app&token=([A-Za-z0-9_-]+)&to=([^&)\\s]*)"
            + "(?:&ui=([a-z]{2}))?");

    /** Anonymous: the public template's answer (no token). */
    private WebTestClient.ResponseSpec publicQuery(String query) {
        return client.get().uri("/api/public/queries/" + TEMPLATE + "?" + query).exchange();
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> page(String publicationId) {
        return (List<Map<String, Object>>) publicQuery("p.publicationId=" + publicationId).expectStatus().isOk()
            .expectBody(MAP).returnResult().getResponseBody().get("items");
    }

    @Test
    void aLivePublicationShowsAnybodyItsWhitelistOnly() {
        String publicationId = livePublication(sponsorA(), "Shared");
        assertThat(page(publicationId)).singleElement().satisfies(row -> {
            assertThat(row).containsOnlyKeys("publicationId", "name", "quizTitle", "kind", "startAt", "endAt",
                "timeLimitSec", "questionCount", "pickCount", "fullScore", "passScore", "maxReward", "rewardMethod",
                "redeemDescription", "prizeName", "digitalDelivery", "digitalDescription", "sponsorCompany",
                // Q75: whether the video must be watched first, and how long it is.
                "watchRequired", "videoDurationSec",
                // Q60a-2: the sponsor's published page (public itself), none here.
                "sponsorHandle",
                "sponsorAvatar",
                // Q115: the cover, a public file (none here).
                "cover",
                // F-S11: asked from mainland China, whether its video cannot be played there (not asked here: false).
                "regionBlocked",
                // Q127: a video publication's lead, player and orientation; none of a quiz's (its video is its page's).
                "introLead", "video", "videoVertical");
            assertThat(row).containsEntry("introLead", null).containsEntry("video", null)
                .containsEntry("videoVertical", null);
            assertThat(row).containsEntry("publicationId", publicationId).containsEntry("name", "Shared")
                .containsEntry("kind", "QUIZ").containsEntry("questionCount", 2);
            assertThat(row.get("sponsorCompany")).isNotNull();
            assertThat(row.get("sponsorHandle")).isNull();
        });
        // Nothing of the sponsor or the regions in the answer, whatever is asked.
        String raw = publicQuery("p.publicationId=" + publicationId)
            .expectStatus().isOk().expectBody(String.class).returnResult().getResponseBody();
        assertThat(raw).doesNotContain("publisherId").doesNotContain("publisherKind").doesNotContain("regions")
            .doesNotContain("GLOBAL")
            .doesNotContain("tiers").doesNotContain("budget");

        // Neither the sponsor's id nor the regions can be filtered or sorted on: they are not results.
        publicQuery("p.publicationId=" + publicationId + "&filter=publisherId:eq:" + sponsorA()).expectStatus()
            .isBadRequest();
        publicQuery("p.publicationId=" + publicationId + "&sort=publisherId").expectStatus().isBadRequest();
        // Scheduled, unknown, or paused: no row.
        String later = livePublication(sponsorA(), "Later",
            Map.of("startAt", clock.instant().plus(Duration.ofDays(1))));
        assertThat(page(later)).isEmpty();
        assertThat(page(UUID.randomUUID().toString())).isEmpty();
        run("QB_PUBLICATION_PAUSE", sponsorToken(sponsorA()), body("publicationId", publicationId));
        assertThat(page(publicationId)).isEmpty();
    }

    @Test
    void aShareLinkOpensATakersAccountAndLeadsBackToThePublication() {
        String publicationId = livePublication(sponsorA(), "Linked");
        Map<String, Object> entry = client.get().uri("/api/auth/entries/app").exchange().expectStatus().isOk()
            .expectBody(MAP).returnResult().getResponseBody();
        // Q113f-2: one "continue" signs in and signs up (platform D84); nobody registers with a password at the app.
        assertThat(entry).containsEntry("emailLink", true).containsEntry("unifiedSignIn", true);
        client.post().uri("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
            .bodyValue(Map.of("entry", "app", "email", unique("pw").toLowerCase() + "@example.com",
                "password", "correct horse battery"))
            .exchange().expectStatus().isEqualTo(422);
        // Q119h (board S2): the sponsor entry has a mailed sign-in link too, but keeps signing up with a password.
        assertThat(client.get().uri("/api/auth/entries/sponsor").exchange().expectStatus().isOk()
            .expectBody(MAP).returnResult().getResponseBody()).containsEntry("emailLink", true)
            .containsEntry("unifiedSignIn", false);

        String email = unique("shared").toLowerCase() + "@example.com";
        client.post().uri("/api/auth/email-link").contentType(MediaType.APPLICATION_JSON)
            .bodyValue(Map.of("entry", "app", "email", email, "to", "/taker/p/" + publicationId)).exchange()
            .expectStatus().isAccepted();
        deliverEvents();
        Matcher link = LINK.matcher(textTo(email));
        assertThat(link.find()).as("a sign-in link").isTrue();
        assertThat(link.group(2)).isEqualTo("%2Ftaker%2Fp%2F" + publicationId);
        assertThat(link.group(3)).as("the mail's language on the link (D99)").isEqualTo("en");

        // A new address finishes signing up first: the link asks for a name, and stays good until it has one.
        assertThat(client.post().uri("/api/auth/email-link/check").contentType(MediaType.APPLICATION_JSON)
            .bodyValue(Map.of("token", link.group(1))).exchange().expectStatus().isOk().expectBody(MAP)
            .returnResult().getResponseBody()).containsEntry("signUp", true);
        client.post().uri("/api/auth/email-link/confirm").contentType(MediaType.APPLICATION_JSON)
            .bodyValue(Map.of("token", link.group(1))).exchange().expectStatus().isEqualTo(422);
        Map<String, Object> session = client.post().uri("/api/auth/email-link/confirm")
            .contentType(MediaType.APPLICATION_JSON)
            // The app sets the password on the welcome step (board ㉟b2, platform D101).
            .bodyValue(Map.of("token", link.group(1), "displayName", "Sora", "locale", "ja", "password", "sora-pass-2026"))
            .exchange()
            .expectStatus().isOk().expectBody(MAP).returnResult().getResponseBody();
        assertThat(session).containsEntry("status", "SIGNED_IN");
        Map<String, Object> me = client.get().uri("/api/auth/me")
            .header("Authorization", "Bearer " + session.get("accessToken")).exchange().expectStatus().isOk()
            .expectBody(MAP).returnResult().getResponseBody();
        // A verified taker of the app: the welcome step (country and terms) comes next, then the publication.
        assertThat(me).containsEntry("emailVerified", true).containsEntry("entry", "app");
        assertThat(me.get("roles")).isEqualTo(List.of("QB_TAKER"));
    }

    /** The text of the newest mail to an address. */
    private static String textTo(String address) {
        List<MimeMessage> mails = Arrays.stream(MAIL.getReceivedMessages()).filter(m -> {
            try {
                return m.getAllRecipients()[0].toString().equalsIgnoreCase(address);
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
        }).toList();
        assertThat(mails).as("mail to " + address).isNotEmpty();
        return GreenMailUtil.getBody(mails.getLast()).replace("=\r\n", "").replace("=3D", "=");
    }
}
