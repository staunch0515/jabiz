package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.play.PlayCodes;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.quizbuks.tree.TreeRevocations;
import com.jabiz.runtime.test.TestTokens;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Q123a (boards ㊸ ㊹ ㊹b ㊹c ㊹e ㉕b ㉕c): the scholar gate {@code qb.tree.gate.scholar-node}. Unlike the other gates,
 * absent means off (everyone answers); set, a new start of a Sponsor's quiz wants the node lit (422
 * {@code QB_NOT_SCHOLAR}), the gate's own map's quizzes stay open, a revocation closes it again, and a parameter naming
 * no node closes it to everyone. The page's templates (qb.app.platform-gates, qb.app.publication's treeOwnerKind and
 * nodeGates) say the same. One test: the parameter is the whole schema's.
 */
class ScholarGateIT extends TreeItSupport {

    private static final String KEY = QbParams.TREE_GATE_SCHOLAR;

    private Map<String, Map<String, Object>> gates(String taker) {
        return items("qb.app.platform-gates", taker(taker), Map.of("params", Map.of("at", clock.instant().toString())))
            .stream().collect(Collectors.toMap(row -> String.valueOf(row.get("gate")), row -> row));
    }

    private Map<String, Object> detail(String taker, String publicationId) {
        return items("qb.app.publication", taker(taker), Map.of("params", Map.of("publicationId", publicationId,
            "at", clock.instant().toString(), "country", "JP"))).getFirst();
    }

    private List<Object> refusal(String taker, String publicationId) {
        return codes(refused("QB_ATTEMPT_START", taker(taker), body("publicationId", publicationId), 422));
    }

    private String revoker() {
        return TestTokens.bearer(tokens, verifiedUser(unique("q123a-revoker")), QbPermissions.TREE_LIT_REVOKE,
            QbPermissions.TREES_READ, "approval.decide");
    }

    private void nameValue(String value) {
        Map<String, Object> change = run("CONTROL_CHANGE_PROPOSE", proposer(), body("targetEntity", "SysParam",
            "values", Map.of("paramKey", KEY, "value", value, "valueKind", QbParams.TREE_GATE_KIND),
            "reason", "Q123a gate"));
        run("CONTROL_CHANGE_PUBLISH", financeAdmin(), body("changeId", change.get("changeId")));
    }

    @Test
    void theScholarGateIsOffUntilNamedThenWantsItsNodeLit() {
        String sponsor = newSponsor(unique("s-q123a"));
        credit(sponsor, 100_000);
        String ordinary = livePublication(sponsor, unique("Ordinary"), Map.of("regions", List.of("GLOBAL")));
        Gate gate = gate();
        String newcomer = newTaker(unique("t-q123a-new"), "JP");
        String scholar = newTaker(unique("t-q123a-lit"), "JP");

        // Absent (the default): off. Everyone answers; the page says the gate is not enabled.
        assertThat(start(taker(newcomer), ordinary)).containsKey("attemptId");
        assertThat(gates(newcomer).get("scholar")).containsEntry("enabled", false).containsEntry("gateOpen", false);
        // Q124: becoming a Sponsor is a gate quiz of its own, no node of the map: the template has the scholar's row alone.
        assertThat(gates(newcomer)).containsOnlyKeys("scholar");
        // The official quiz's page: a platform map's node, which opens nothing while no gate names it.
        assertThat(detail(newcomer, gate.publicationId())).containsEntry("treeOwnerKind", "PLATFORM")
            .containsEntry("nodeGates", null);

        // Named: a newcomer cannot start a Sponsor's quiz (the one in progress is not asked again)...
        nameGate(KEY, gate);
        String other = livePublication(sponsor, unique("Other"), Map.of("regions", List.of("GLOBAL")));
        assertThat(refusal(newcomer, other)).containsExactly(PlayCodes.NOT_SCHOLAR);
        assertThat(gates(newcomer).get("scholar")).containsEntry("enabled", true).containsEntry("gateOpen", false)
            .containsEntry("treeId", gate.treeId()).containsEntry("nodeId", gate.nodeId())
            .containsEntry("publicationId", gate.publicationId()).containsEntry("litAt", null);
        assertThat(detail(newcomer, gate.publicationId())).containsEntry("nodeGates", KEY);
        // ...but the gate map's own quiz is open to them, and passing it lights the node and opens the gate.
        light(gate, scholar);
        assertThat(start(taker(scholar), other)).containsKey("attemptId");
        assertThat(gates(scholar).get("scholar")).containsEntry("gateOpen", true);
        assertThat(gates(scholar).get("scholar").get("litAt")).isNotNull();

        // Revoked (four eyes): closed again.
        String third = livePublication(sponsor, unique("Third"), Map.of("regions", List.of("GLOBAL")));
        Object litId = query("SELECT lit_id FROM qb_tree_lit_version WHERE subject_id = ? AND node_id = ?", scholar,
            gate.nodeId()).getFirst().get("lit_id");
        Map<String, Object> asked = run(TreeRevocations.REVOKE, revoker(), body("litId", litId, "reason",
            "Answers shared"));
        decide(revoker(), asked.get("approvalRequestId"), "APPROVE", null);
        assertThat(refusal(scholar, third)).containsExactly(PlayCodes.NOT_SCHOLAR);
        assertThat(gates(scholar).get("scholar")).containsEntry("gateOpen", false);

        // Malformed: closed to everyone, the official quiz too (no map is the gate's).
        String lit = newTaker(unique("t-q123a-lit2"), "JP");
        light(gate, lit);
        nameValue(gate.treeId().toUpperCase() + "/" + gate.nodeId());
        assertThat(refusal(lit, third)).containsExactly(PlayCodes.NOT_SCHOLAR);
        assertThat(gates(lit).get("scholar")).containsEntry("enabled", true).containsEntry("gateOpen", false)
            .containsEntry("treeId", null);
    }
}
