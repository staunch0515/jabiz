package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.achievement.AchievementProcesses;
import com.jabiz.quizbuks.achievement.AchievementRecords;
import com.jabiz.quizbuks.page.SponsorPageProcesses;
import com.jabiz.quizbuks.tree.TreeProcesses;
import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * T1 ⑮d: how an achievement is earned, as its public page reads it ({@code qb.public.certificate-earned}): the issuer's
 * logo and page, the map and node of a node's certificate and a live publication lighting it, or a record's rule; only
 * catalog columns, nothing of the holder, and nothing at all for a certificate not shared.
 */
class CertificateEarnedIT extends NodeCertificateItSupport {

    static final Set<String> COLUMNS = Set.of("source", "issuerLogo", "issuerHandle", "treeName", "nodeName",
        "recordRule", "publicationId", "publicationName", "cover");

    private List<Map<String, Object>> earned(Object key) {
        return publicItems("qb.public.certificate-earned", "p.key=" + key + "&p.language=zh");
    }

    private String achievement(String token, String name, Map<String, Object> rule) {
        Map<String, Object> input = new LinkedHashMap<>();
        input.put("name", Map.of("en", name));
        if (rule != null) {
            input.put("recordRule", rule);
        }
        return (String) run(AchievementProcesses.SAVE, token, input).get("achievementId");
    }

    private String publishedPage(String sponsor) {
        String token = sponsorToken(sponsor);
        saveSponsorProfile(token, body("displayName", "Ann", "company", "Tea House", "intro", "Hello"));
        String handle = "t1d-" + UUID.randomUUID().toString().substring(0, 8);
        run(SponsorPageProcesses.SAVE, token, body("handle", handle, "language", "en", "headline", "Leaves",
            "website", "https://example.com"));
        Map<String, Object> submitted = run(SponsorPageProcesses.SUBMIT, token, body());
        run("APPROVAL_DECIDE", sponsorReviewer(), body("requestId", submitted.get("approvalRequestId"),
            "decision", "APPROVE"));
        deliverEvents();
        return handle;
    }

    private static void assertCatalogOnly(Map<String, Object> row, String taker) {
        assertThat(row.keySet()).isSubsetOf(COLUMNS);
        assertThat(String.valueOf(row.values())).doesNotContain(taker).doesNotContain("Taker JP");
    }

    @Test
    @SuppressWarnings("unchecked")
    void aNodesCertificateNamesItsMapNodeIssuerAndAPublicationLightingIt() {
        String owner = newSponsor(unique("s-t1d-node"));
        String token = sponsorToken(owner);
        String handle = publishedPage(owner);
        String badge = achievement(token, "Old tree seeker", null);
        Map<String, Object> tree = run(TreeProcesses.CREATE, token, body("ownerKind", "SPONSOR", "name",
            name("Tea hill")));
        Map<String, Object> oldTrees = node(null, "old", "Old trees", all(passed()));
        oldTrees.put("achievementId", badge);
        Map<String, Object> saved = save(token, tree, List.of(oldTrees));
        assertThat((List<?>) saved.get("problems")).isEmpty();
        String nodeId = ((Map<String, String>) saved.get("nodeIds")).get("old");
        decide(platformOperatorMember(), submit(token, saved).get("approvalRequestId"), "APPROVE", null);
        String treeId = String.valueOf(tree.get("treeId"));
        Map<String, Object> free = Map.of("tiers", List.of(body("fromScore", 0, "toScore", 5, "reward", 0)));
        String quizName = unique("The mountain behind a leaf");
        String publicationId = liveBound(owner, quizName, treeId, nodeId, free);

        String taker = newTaker(unique("t-t1d-node"), "JP");
        assertThat(play(taker, publicationId, true, true)).containsEntry("passed", true);
        deliverEvents();
        Map<String, Object> certificate = only(certificateRows(taker));
        Object key = certificate.get("verify_key");

        assertThat(earned(key)).singleElement().satisfies(row -> {
            assertCatalogOnly(row, taker);
            assertThat(row).containsEntry("source", "NODE").containsEntry("issuerHandle", handle)
                .containsEntry("publicationId", publicationId).containsEntry("publicationName", quizName)
                .containsEntry("recordRule", null);
            // The version in effect is named by TreeItSupport#save ("Coffee"), not by the create.
            assertThat(String.valueOf(row.get("treeName"))).contains("Coffee");
            assertThat(String.valueOf(row.get("nodeName"))).contains("Old trees");
        });

        // Not shared: nothing.
        run("QB_CERTIFICATE_SHARE_SET", taker(taker), body("certificateId", certificate.get("certificate_id"),
            "shared", false));
        assertThat(earned(key)).isEmpty();
        // An unknown key: nothing.
        assertThat(earned("0".repeat(32))).isEmpty();
    }

    @Test
    void aRecordsCertificateGivesItsRuleAndIssuer() {
        String owner = newSponsor(unique("s-t1d-record"));
        credit(owner, 10_000);
        String handle = publishedPage(owner);
        String badge = achievement(sponsorToken(owner), "Once", Map.of("finished", 1));
        String taker = newTaker(unique("t-t1d-record"), "JP");
        play(taker, livePublication(owner, unique("T1 record")), true, false);
        systemRun(AchievementRecords.EVALUATE, body("subjectKind", "USER", "subjectId", taker));
        deliverEvents();
        Object key = only(query("SELECT verify_key FROM qb_certificate WHERE user_id = ? AND achievement_id = ?",
            taker, badge)).get("verify_key");

        assertThat(earned(key)).singleElement().satisfies(row -> {
            assertCatalogOnly(row, taker);
            assertThat(row).containsEntry("source", "RECORD").containsEntry("issuerHandle", handle)
                .containsEntry("treeName", null).containsEntry("nodeName", null)
                .containsEntry("publicationId", null);
            assertThat(String.valueOf(row.get("recordRule"))).contains("\"finished\"").contains("1");
        });
    }
}
