package com.jabiz.quizbuks.it;

import static org.assertj.core.api.Assertions.assertThat;

import com.jabiz.quizbuks.identity.AccountCodes;
import com.jabiz.quizbuks.identity.SponsorApprovals;
import com.jabiz.quizbuks.identity.SponsorDrafts;
import com.jabiz.quizbuks.identity.SponsorStatus;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.quizbuks.setup.QbRoles;
import java.util.Map;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestMethodOrder;

/**
 * Q119h (board S5): the Sponsor application's four steps on the server. Step ② is the gate of the controlled parameter
 * {@value QbParams#TREE_GATE_SPONSOR_APPLY}: no parameter, no gate; named, applying needs the node lit (422
 * {@code QB_SPONSOR_APPLY_GATE}; replaces D-Q69-9 for this path, plans/Q69-certifications.md), and the page's template
 * {@code qb.sponsor.apply-gate} says the same. Step ③ adds the website and the main language to the reviewed content,
 * and keeps a draft until the application is submitted.
 */
// The tests share a schema, and so the parameter: the one that starts without it runs first.
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class SponsorApplicationIT extends TreeItSupport {

    private static final String GATE_TEMPLATE = "qb.sponsor.apply-gate";

    private static Map<String, Object> application(String company) {
        return body("displayName", "Chen", "company", company, "intro", "We roast coffee.", "acceptTerms", true,
            "website", "https://morino-coffee.example", "language", "ja");
    }

    private String applicant(String name) {
        return userWithRole(unique(name), QbRoles.SPONSOR);
    }

    /** The questions a Taker answers in a publication, from its stored card (its pick count, else all of them). */
    private static int cardQuestions(String publicationId) {
        Map<String, Object> card = query("SELECT coalesce(pick_count, question_count) AS n FROM qb_publication_card "
            + "WHERE publication_id = CAST(? AS uuid)", publicationId).getFirst();
        return ((Number) card.get("n")).intValue();
    }

    private Map<String, Object> gateRow(String token) {
        return items(GATE_TEMPLATE, token, Map.of("params", Map.of("at", clock.instant().toString()))).getFirst();
    }

    @Test
    @Order(1)
    void applyingNeedsTheNamedNodeLitAndNothingWithoutAParameter() {
        // No parameter (the default): no gate, the application goes to review.
        String early = applicant("q119h-early");
        assertThat(gateRow(tokenOf(early, QbRoles.SPONSOR))).containsEntry("gated", false)
            .containsEntry("open", false).containsEntry("publicationId", null).containsEntry("questions", null);
        assertThat(run("QB_SPONSOR_APPLY", tokenOf(early, QbRoles.SPONSOR), application("Early Coffee")))
            .containsEntry("reviewStatus", SponsorStatus.PENDING);

        // Named: refused until lit; the page's template says so and names the publication to answer.
        Gate gate = gate();
        nameGate(QbParams.TREE_GATE_SPONSOR_APPLY, gate);
        String chen = applicant("q119h-chen");
        String token = tokenOf(chen, QbRoles.SPONSOR);
        assertThat(gateRow(token)).containsEntry("gated", true).containsEntry("open", false)
            .containsEntry("treeId", gate.treeId()).containsEntry("nodeId", gate.nodeId())
            .containsEntry("publicationId", gate.publicationId());
        // Q119n (board S5 「答 5 题」): the questions a Taker answers there, from the publication's card.
        assertThat(((Number) gateRow(token).get("questions")).intValue()).isEqualTo(cardQuestions(gate.publicationId()));
        assertThat(String.valueOf(refused("QB_SPONSOR_APPLY", token, application("Morino"), 422).get("violations")))
            .contains(AccountCodes.SPONSOR_APPLY_GATE);
        assertThat(onboardingOf(chen)).isNull();

        light(gate, chen);
        assertThat(gateRow(token)).containsEntry("gated", true).containsEntry("open", true);
        assertThat(run("QB_SPONSOR_APPLY", token, application("Morino")))
            .containsEntry("reviewStatus", SponsorStatus.PENDING);
    }

    @Test
    @Order(2)
    void theWebsiteAndLanguageAreReviewedAndTheDraftGoesOnApplying() {
        String chen = applicant("q119h-draft");
        String token = tokenOf(chen, QbRoles.SPONSOR);

        // Step ③ saved half done, then again: one row, the last save's fields.
        run(SponsorDrafts.SAVE, token, body("company", "Morino"));
        Map<String, Object> saved = run(SponsorDrafts.SAVE, token, body("displayName", "Chen", "company",
            "Morino Coffee", "website", "https://morino-coffee.example", "language", "ja"));
        assertThat(saved.get("savedAt")).isNotNull();
        assertThat(rows(SponsorDrafts.MY_DATASET, token)).singleElement().satisfies(row -> assertThat(row)
            .containsEntry("company", "Morino Coffee").containsEntry("language", "ja")
            .containsEntry("website", "https://morino-coffee.example"));
        // Only one's own: another Sponsor reads nothing of it.
        assertThat(rows(SponsorDrafts.MY_DATASET, tokenOf(applicant("q119h-other"), QbRoles.SPONSOR))).isEmpty();
        // The website's format is the public page's: https only.
        assertThat(String.valueOf(refused(SponsorDrafts.SAVE, token, body("website", "http://morino.example"), 400)
            .get("violations"))).contains("QB_SPONSOR_PAGE_WEBSITE_FORMAT");

        // Step ③ names the operator that will review: before applying, the operator of new Sponsors.
        Object defaultOperator = query("SELECT name FROM qb_operator WHERE default_for_new").getFirst().get("name");
        assertThat(gateRow(token)).containsEntry("operatorName", defaultOperator);

        // Step ②: the node lit (the gate named, as the first test leaves it).
        unlock(QbParams.TREE_GATE_SPONSOR_APPLY, chen);
        Map<String, Object> applied = run("QB_SPONSOR_APPLY", token, application("Morino Coffee"));
        assertThat(onboardingOf(chen)).containsEntry("website", "https://morino-coffee.example")
            .containsEntry("language", "ja");
        // Bound to the review: the request's content hash covers both.
        Map<String, Object> onboarding = onboardingOf(chen);
        String hash = SponsorApprovals.hash(SponsorApprovals.content("Chen", "Morino Coffee", "We roast coffee.",
            null, ((java.sql.Timestamp) onboarding.get("terms_accepted_at")).toInstant(), null, null,
            "https://morino-coffee.example", "ja"));
        assertThat(query("SELECT content_hash FROM sys_approval_request_version WHERE request_id = ?::uuid",
            applied.get("approvalRequestId")).getFirst().get("content_hash").toString().strip()).isEqualTo(hash);
        // Applied: the caller's own operator (the same one here).
        assertThat(gateRow(token)).containsEntry("operatorName", defaultOperator);
        // The draft has done its work.
        assertThat(query("SELECT 1 FROM qb_sponsor_application_draft WHERE user_id = ?", chen)).isEmpty();
    }
}
