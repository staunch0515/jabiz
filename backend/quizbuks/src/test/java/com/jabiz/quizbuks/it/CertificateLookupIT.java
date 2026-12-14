package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.runtime.test.TestTokens;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Looking a certificate up (F-S5a, docs/quizbuks/plans/impl/F-S5.md §2.4): the platform's administrators find any by its
 * number or its holder, with the state of its lighting; an operator's members find only those of the maps they look
 * after (their Sponsors' maps), never another operator's or the platform's.
 */
class CertificateLookupIT extends NodeCertificateItSupport {

    private String reader() {
        return TestTokens.bearer(tokens, "fs5a-lookup-reader", QbPermissions.ADMIN_USERS_READ);
    }

    private static Map<String, Object> byKey(String key) {
        return Map.of("filters", List.of(Map.of("field", "verifyKey", "op", "eq", "value", key)), "limit", 100);
    }

    /**
     * A Sponsor's own map of one node issuing a certificate, reviewed by {@code reviewer}, a live publication bound to
     * it, and the Taker {@code takerName} passing it: the Taker's certificate as written.
     */
    private Map<String, Object> litOwnMap(String owner, String reviewer, String name, String takerName) {
        String token = sponsorToken(owner);
        Map<String, Object> tree = run(com.jabiz.quizbuks.tree.TreeProcesses.CREATE, token, body("ownerKind",
            "SPONSOR", "name", name(name + " graph")));
        Map<String, Object> node = node(null, "own", "Own", all(passed()));
        node.put("certificateNames", names(name + " certificate"));
        Map<String, Object> saved = save(token, tree, List.of(node));
        decide(reviewer, submit(token, saved).get("approvalRequestId"), "APPROVE", null);
        @SuppressWarnings("unchecked")
        String ownNode = ((Map<String, String>) saved.get("nodeIds")).get("own");
        String publication = liveBound(owner, unique(name), String.valueOf(tree.get("treeId")), ownNode,
            Map.of("tiers", List.of(body("fromScore", 0, "toScore", 5, "reward", 0))));
        String taker = newTaker(takerName, "JP");
        assertThat(play(taker, publication, true, true)).containsEntry("passed", true);
        deliverEvents();
        return only(certificateRows(taker));
    }

    @Test
    void theAdministratorFindsAnyCertificateByItsNumberAndAnOperatorOnlyItsOwn() {
        // Q125c: Sponsors light no node; the operator's certificate is a Taker's of its Sponsor's own map.
        NewOperator operator = officialOperator("FS5a lookup");
        String member = memberSession(operator.leadId(), operator.operatorId());
        String sponsor = sponsorOf(operator, "s-fs5a-lookup");
        Map<String, Object> ownRow = litOwnMap(sponsor, member, "FS5a lookup", "fs5a-lookup-cat");
        String ownKey = (String) ownRow.get("verify_key");
        String cat = String.valueOf(ownRow.get("user_id"));
        String treeId = String.valueOf(ownRow.get("tree_id"));

        // A Taker's certificate of the platform's own map.
        Gate gate = gate(names("Platform"));
        String ann = newTaker("fs5a-lookup-ann", "JP");
        light(gate, ann);
        String platformsKey = (String) only(certificateRows(ann)).get("verify_key");

        // The platform's administrators: by number, with the state of the lighting; by holder.
        assertThat(items("qb.admin.certificates", reader(), byKey(ownKey))).singleElement().satisfies(row ->
            assertThat(row).containsEntry("source", "NODE").containsEntry("subjectKind", "USER")
                .containsEntry("userId", cat).containsEntry("treeId", treeId)
                .containsEntry("revokedAt", null)
                .containsEntry("issuerName", ownRow.get("issuer_name")));
        assertThat(items("qb.admin.certificates", reader(), Map.of("params", Map.of("userId", ann))))
            .singleElement().satisfies(row -> assertThat(row).containsEntry("verifyKey", platformsKey)
                .containsEntry("subjectKind", "USER"));
        revoke(ownRow.get("lit_id"));
        assertThat(items("qb.admin.certificates", reader(), byKey(ownKey))).singleElement().satisfies(row ->
            assertThat(row.get("revokedAt")).isNotNull());
        assertThat(items("qb.admin.certificates", reader(), byKey("0".repeat(32)))).isEmpty();

        // The operator's member: its Sponsor's map's certificate, not the platform's map's.
        assertThat(items("qb.operator.certificates", member, byKey(ownKey))).singleElement().satisfies(row ->
            assertThat(row).containsEntry("userId", cat).containsEntry("treeId", treeId)
                .containsEntry("holderName", ownRow.get("holder_name")));
        assertThat(items("qb.operator.certificates", member, byKey(platformsKey))).isEmpty();
        assertThat(items("qb.operator.certificates", member, Map.of("params", Map.of("userId", ann)))).isEmpty();

        // Another operator's member finds neither.
        NewOperator other = officialOperator("FS5a lookup other");
        String stranger = memberSession(other.leadId(), other.operatorId());
        assertThat(items("qb.operator.certificates", stranger, byKey(ownKey))).isEmpty();
        assertThat(items("qb.operator.certificates", stranger, byKey(platformsKey))).isEmpty();
        assertThat(items("qb.operator.certificates", stranger, Map.of("params", Map.of("userId", cat)))).isEmpty();

        // The platform's own operator looks after the Sponsors who signed up by themselves: it finds a certificate of
        // such a Sponsor's own map (below) and still not another operator's Sponsor's.
        String platformMember = platformOperatorMember();
        assertThat(items("qb.operator.certificates", platformMember, byKey(ownKey))).isEmpty();
    }

    @Test
    void anOperatorFindsTheCertificatesOfItsSponsorsOwnMaps() {
        String owner = newSponsor("fs5a-lookup-owner");
        Map<String, Object> written = litOwnMap(owner, platformOperatorMember(), "Lookup", "fs5a-lookup-bob");
        String bob = String.valueOf(written.get("user_id"));
        String key = (String) written.get("verify_key");

        // The Sponsor has no operator of their own but the platform's: its member finds it, another operator's not.
        assertThat(items("qb.operator.certificates", platformOperatorMember(), byKey(key))).singleElement()
            .satisfies(row -> assertThat(row).containsEntry("userId", bob).containsEntry("subjectKind", "USER"));
        NewOperator other = officialOperator("FS5a lookup own");
        assertThat(items("qb.operator.certificates", memberSession(other.leadId(), other.operatorId()), byKey(key)))
            .isEmpty();
    }
}
