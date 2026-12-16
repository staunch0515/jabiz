package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.certification.CertificateProcesses;
import com.jabiz.quizbuks.setup.QbParams;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Every text a Taker sees in the interface language (the requester, 2026-12-16): a certificate's issuer is frozen
 * when issued in every language the issuer is named in (issuer_names, V179), and shown in the reader's language, else
 * as frozen. A certificate from before has its one name, shown as it is.
 */
class CertificateIssuerLanguagesIT extends NodeCertificateItSupport {

    private static String publisherOf(String publicationId) {
        return String.valueOf(query("SELECT publisher_id FROM qb_publication_card WHERE publication_id = CAST(? AS uuid)",
            publicationId).getFirst().get("publisher_id"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void theIssuerIsFrozenInEveryLanguageAndShownInTheReaders() {
        Gate gate = gate(names("Fair dealing"));
        String owner = publisherOf(gate.publicationId());
        setControlledParam(QbParams.ACHIEVEMENT_OFFICIAL_OWNER, owner, QbParams.ACHIEVEMENT_OFFICIAL_OWNER_KIND);
        saveSponsorProfile(sponsorToken(owner), body("displayName", "Study", "company", "好好学习吧平台官方",
            "intro", "Hello", "companyNames", Map.of("en", Map.of("text", "Study Well Official"))));

        String ann = newTaker("issuer-lang-ann", "JP");
        String token = taker(ann);
        light(gate, ann);

        Map<String, Object> row = only(certificateRows(ann));
        assertThat(row).containsEntry("issuer_name", "好好学习吧平台官方");
        assertThat(String.valueOf(row.get("issuer_names"))).contains("Study Well Official");

        for (var expected : List.of(List.of("en", "Study Well Official"), List.of("ja", "好好学习吧平台官方"),
                List.of("zh", "好好学习吧平台官方"))) {
            String language = expected.get(0);
            String issuer = expected.get(1);
            assertThat(itemsIn("qb.app.achievements", token, Map.of("params", Map.of("held", true), "limit", 100),
                language)).filteredOn(a -> gate.treeId().equals(a.get("litTreeId"))).singleElement()
                .satisfies(a -> assertThat(a.get("issuerName")).as(language).isEqualTo(issuer));
            assertThat((List<Map<String, Object>>) runIn(CertificateProcesses.MINE, token, body(), language)
                .get("certificates")).singleElement()
                .satisfies(c -> assertThat(c.get("issuerName")).as(language).isEqualTo(issuer));
            assertThat(publicItems("qb.public.certificate", "p.key=" + row.get("verify_key"), language))
                .singleElement().satisfies(c -> assertThat(c.get("issuerName")).as(language).isEqualTo(issuer));
        }

        // A certificate issued before keeps its one name in every language.
        execute("UPDATE qb_certificate SET issuer_names = NULL WHERE CAST(certificate_id AS text) = ?",
            String.valueOf(row.get("certificate_id")));
        assertThat(publicItems("qb.public.certificate", "p.key=" + row.get("verify_key"), "en")).singleElement()
            .satisfies(c -> assertThat(c.get("issuerName")).isEqualTo("好好学习吧平台官方"));
    }
}
