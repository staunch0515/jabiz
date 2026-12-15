package com.jabiz.quizbuks.it;

import static org.assertj.core.api.Assertions.assertThat;

import com.jabiz.quizbuks.page.SponsorPageProcesses;
import com.jabiz.quizbuks.setup.QbParams;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * The official Sponsor is an ordinary Sponsor (the requester, 2026-12-15; taker canvas v277): wherever a Sponsor shows
 * its name, picture or mini site, the official Sponsor shows its own, from the same columns. A certificate of the
 * platform's map is issued by the official Sponsor (㊸b ㊸c): its company, the same avatar file and mini site as on
 * its quizzes (①e ㊹), in the App's achievements (⑲c) and on the public verify page.
 */
class OfficialIssuerIT extends NodeCertificateItSupport {

    private static String publisherOf(String publicationId) {
        return String.valueOf(query("SELECT publisher_id FROM qb_publication_card WHERE publication_id = CAST(? AS uuid)",
            publicationId).getFirst().get("publisher_id"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void thePlatformMapsCertificateIsIssuedByTheOfficialSponsorWithTheSamePictureAndSite() {
        Gate gate = gate(names("Fair dealing"));
        String owner = publisherOf(gate.publicationId());
        setControlledParam(QbParams.ACHIEVEMENT_OFFICIAL_OWNER, owner, QbParams.ACHIEVEMENT_OFFICIAL_OWNER_KIND);
        String ownerToken = sponsorToken(owner);
        String avatar = (String) upload(com.jabiz.quizbuks.identity.QbAccounts.AVATAR_POLICY,
            com.jabiz.runtime.test.FileSamples.jpeg(256, 256), "avatar.jpg", "image/jpeg", ownerToken)
            .expectStatus().isCreated().expectBody(MAP).returnResult().getResponseBody().get("fileId");
        saveSponsorProfile(ownerToken, body("displayName", "Study", "company", "Study Well Official", "intro", "Hello",
            "avatar", avatar));
        String handle = "official-" + UUID.randomUUID().toString().substring(0, 8);
        run(SponsorPageProcesses.SAVE, ownerToken, body("handle", handle, "language", "en", "headline", "Learn",
            "website", "https://example.com"));
        Map<String, Object> submitted = run(SponsorPageProcesses.SUBMIT, ownerToken, body());
        run("APPROVAL_DECIDE", sponsorReviewer(), body("requestId", submitted.get("approvalRequestId"),
            "decision", "APPROVE"));
        deliverEvents();

        String ann = newTaker("official-issuer-ann", "JP");
        String token = taker(ann);
        // The quiz names and draws its Sponsor as any quiz does (㊹, ①e).
        Map<String, Object> detail = items("qb.app.publication", token, Map.of("params", Map.of("publicationId",
            gate.publicationId(), "at", clock.instant().toString(), "country", "JP"))).getFirst();
        assertThat(detail).containsEntry("sponsorCompany", "Study Well Official").containsEntry("sponsorAvatar", avatar)
            .containsEntry("sponsorHandle", handle);

        light(gate, ann);

        // The certificate: issued by the official Sponsor's company, frozen as lit.
        Map<String, Object> row = only(certificateRows(ann));
        assertThat(row).containsEntry("issuer_name", "Study Well Official");

        // ⑲c: the App's achievement, its issuer named, drawn and linked from the official Sponsor's own row.
        Map<String, Object> held = items("qb.app.achievements", token, Map.of("params", Map.of("held", true),
            "limit", 100)).stream().filter(a -> gate.treeId().equals(a.get("litTreeId"))).findFirst().orElseThrow();
        assertThat(held).containsEntry("issuerName", "Study Well Official").containsEntry("issuerAvatar", avatar)
            .containsEntry("issuerHandle", handle);

        // ㊸c: the public verify page's issuer, the same file and site.
        List<Map<String, Object>> earned = publicItems("qb.public.certificate-earned", "p.key=" + row.get("verify_key"));
        assertThat(earned).singleElement().satisfies(e -> assertThat(e).containsEntry("issuerLogo", avatar)
            .containsEntry("issuerHandle", handle));
    }
}
