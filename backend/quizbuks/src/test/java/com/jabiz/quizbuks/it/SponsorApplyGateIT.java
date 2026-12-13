package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.setup.QbParams;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.test.web.reactive.server.WebTestClient;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * F-S2c2b (D7), Q124: applying to become a Sponsor from the App (the Sponsor entry's signed-in join) is open only to
 * whoever passed the gate quiz the controlled parameter {@value QbParams#BECOME_SPONSOR_PUBLICATION} names, through
 * the platform's sign-up guard (its loads by the parameter's value, platform decision D80). Closed while the parameter
 * is absent (the default) and to whoever has not passed; a failed attempt does not open it. The recorded first pass
 * keeps it open when the quiz is published again and the parameter names the new one. An approved onboarding joins
 * without it (the first launch's sponsors, Q119m).
 */
// The Sponsor entry takes registrations (the signed-in join needs it), as in production.
@org.springframework.test.context.TestPropertySource(properties = "jabiz.security.entries.sponsor.self-registration=true")
// The tests share a schema, and so the parameter: the one that onboards before the gate is named runs first.
@org.junit.jupiter.api.TestMethodOrder(org.junit.jupiter.api.MethodOrderer.OrderAnnotation.class)
class SponsorApplyGateIT extends TreeItSupport {

    private WebTestClient.ResponseSpec join(String takerId) {
        return client.post().uri("/api/auth/account/entries/sponsor/join")
            .header(HttpHeaders.AUTHORIZATION, taker(takerId)).exchange();
    }

    private void refused(String takerId) {
        assertThat(join(takerId).expectStatus().isForbidden().expectBody(MAP).returnResult().getResponseBody()
            .toString()).contains("SIGN_UP_REFUSED");
    }

    private long roleRows(String userId) {
        return ((Number) query("SELECT count(*) AS n FROM sec_user_role_version WHERE user_id = ?::uuid", userId)
            .getFirst().get("n")).longValue();
    }

    private void joined(String takerId) {
        long before = roleRows(takerId);
        join(takerId).expectStatus().isNoContent();
        // The Sponsor entry's registration role is added to the account.
        assertThat(roleRows(takerId)).isGreaterThan(before);
    }

    @Test
    @org.junit.jupiter.api.Order(2)
    void theJoinIsOpenToWhoeverPassedTheGateQuiz() {
        String passer = verifiedUser(unique("q124-pass"));
        String other = verifiedUser(unique("q124-other"));
        String failed = verifiedUser(unique("q124-failed"));

        // Never passed: closed (no parameter or not).
        refused(passer);

        SponsorGate gate = sponsorGate();
        unlockSponsor(passer);
        profile(failed, "JP");
        assertThat(play(failed, gate.publicationId(), true, false)).containsEntry("passed", false);

        // Named: open to whoever passed it, closed to the others and to a failed attempt.
        refused(other);
        refused(failed);
        joined(passer);

        // The quiz published again (another publication named): the recorded pass still counts; the others stay out.
        String later = verifiedUser(unique("q124-later"));
        unlockSponsor(later);
        nameSponsorGate(java.util.UUID.randomUUID().toString());
        try {
            joined(later);
            refused(other);
            refused(failed);
        } finally {
            nameSponsorGate(gate.publicationId());
        }
    }

    @Test
    @org.junit.jupiter.api.Order(1)
    void anApprovedSponsorJoinsWithoutTheGate() {
        // The first launch's other sponsors are approved without the role (Q119m): they join as the direct one does,
        // the gate closed (no parameter) or not passed by them.
        String approved = verifiedUser(unique("q124-approved"));
        String another = verifiedUser(unique("q124-approved-2"));
        onboard(approved);
        onboard(another);
        joined(approved);
        sponsorGate();
        joined(another);
        // Joining again changes nothing.
        join(another).expectStatus().isNoContent();
    }
}
