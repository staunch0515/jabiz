package com.jabiz.quizbuks.tree;

import com.jabiz.quizbuks.identity.QbAccounts;
import com.jabiz.quizbuks.identity.SponsorStatus;
import com.jabiz.quizbuks.operator.QbOperators;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.security.GuardParam;
import com.jabiz.security.SignInLoad;
import com.jabiz.security.SignUpAttempt;
import com.jabiz.security.SignUpDecision;
import com.jabiz.security.SignUpGuard;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Map;
import java.util.function.Function;

/**
 * Becoming a Sponsor (F-S2c2b, D7; every path since the requester's decision of 2026-12-13, audit A-04): an account
 * gets the Sponsor entry's registration role only while it has lit the node the controlled parameter
 * {@value QbParams#TREE_GATE_SPONSOR_APPLY} names, by the rule of the other gates ({@link TreeGates#open}: a node in
 * effect of a platform map Takers light, a lit record of that map and node without a revocation). The first launch
 * names it (the official platform map, ㊸).
 * <ul>
 *   <li>Named: a join (the App's "成为发起方", the Sponsor pages' mailed join) needs the node lit; a new account (a
 *       registration at the Sponsor pages, a mailed sign-in link, an identity provider, another platform's token) has
 *       lit nothing and is refused alike for every address ({@value #REASON_NEW}: register in the App first).</li>
 *   <li>Named but malformed: closed on every path.</li>
 *   <li>Not named (a system the first launch did not set up: development and tests): the App's join is closed, as
 *       before; the other paths are not gated, as before.</li>
 * </ul>
 * An operator's own Sponsor (F-S1: its first lead's account) joins without it: that is how
 * the lead gets the Sponsor role. So does an account whose onboarding is approved (the first launch's other sponsors
 * of an operator, Q119m, written approved without the role): it was reviewed already, and the App's "my sponsor" page
 * offers it the join.
 *
 * <p>Read by the platform before the check (platform decision D80, design 10 §15.18): the node's row and its map by
 * the parameter's value (not the user's rows), the user's lit records of that map and node, and the user's revocations
 * (a few: one per revoked record).
 */
@Component
class SponsorApplyGuard implements SignUpGuard {

    static final String SPONSOR_ENTRY = "sponsor";
    static final String DIRECT_OF = "directSponsorOf";
    static final String ONBOARDING = "sponsorOnboarding";
    static final String TREE = "gateTree";
    static final String NODE = "gateNode";
    static final String LITS = "gateLits";
    static final String REVOCATIONS = "gateRevocations";
    /** The refusal's code: its texts are {@code SIGN_UP_REFUSED.reason.<code>} in the three languages. */
    static final String REASON = "qb.certification-required";
    /** The refusal of a new account while the gate is named: it lights the node in the App first. */
    static final String REASON_NEW = "qb.sponsor-node-required";

    private static final String GATE = QbParams.TREE_GATE_SPONSOR_APPLY;
    private static final Function<Object, Object> TREE_OF = value ->
        TreeGates.parse(value).map(TreeGates.GateNode::treeId).orElse(null);
    private static final Function<Object, Object> NODE_OF = value ->
        TreeGates.parse(value).map(TreeGates.GateNode::nodeId).orElse(null);

    @Override
    public List<GuardParam> params() {
        return List.of(GuardParam.optional(GATE));
    }

    @Override
    public List<SignInLoad> loads() {
        return List.of(SignInLoad.of(DIRECT_OF, QbOperators.defaultDataset(QbOperators.OPERATOR), "directSponsorId"),
            SignInLoad.of(ONBOARDING, QbAccounts.defaultDataset(QbAccounts.SPONSOR), "userId"),
            SignInLoad.global(TREE, QbTrees.defaultDataset(QbTrees.TREE)).whereParam("treeId", GATE, TREE_OF),
            SignInLoad.global(NODE, QbTrees.defaultDataset(QbTrees.NODE)).whereParam("treeId", GATE, TREE_OF)
                .whereParam("nodeId", GATE, NODE_OF),
            SignInLoad.of(LITS, QbTrees.defaultDataset(QbTrees.LIT), "subjectId").whereParam("treeId", GATE, TREE_OF)
                .whereParam("nodeId", GATE, NODE_OF),
            SignInLoad.of(REVOCATIONS, QbTrees.defaultDataset(QbTrees.REVOCATION), "subjectId"));
    }

    @Override
    public SignUpDecision check(SignUpAttempt attempt) {
        if (!SPONSOR_ENTRY.equals(attempt.entry())) {
            return SignUpDecision.ALLOW;
        }
        if (attempt.existingUser() && (!attempt.rows(DIRECT_OF).isEmpty() || attempt.rows(ONBOARDING).stream()
            .anyMatch(row -> SponsorStatus.APPROVED.equals(row.get("reviewStatus"))))) {
            return SignUpDecision.ALLOW;
        }
        Object value = attempt.params().find(GATE, Object.class).orElse(null);
        boolean named = value != null && !value.toString().isBlank();
        if (!named) {
            // Not set up: the App's join stays closed (it would only send people to a node nobody can light).
            return attempt.path() == SignUpAttempt.Path.SIGNED_IN_JOIN ? SignUpDecision.refuse(REASON)
                : SignUpDecision.ALLOW;
        }
        if (!attempt.existingUser()) {
            return SignUpDecision.refuse(REASON_NEW);
        }
        return open(attempt) ? SignUpDecision.ALLOW : SignUpDecision.refuse(REASON);
    }

    private static boolean open(SignUpAttempt attempt) {
        if (TreeGates.parse(attempt.params().find(GATE, Object.class).orElse(null)).isEmpty()) {
            return false;
        }
        Map<String, Object> tree = first(attempt.rows(TREE));
        Map<String, Object> node = first(attempt.rows(NODE));
        // A Taker's map is lit by people: the user's records of it are theirs as a person (a Sponsor's id is the same
        // account, but a platform map Takers light has no Sponsor's records).
        List<String> lits = attempt.rows(LITS).stream().filter(row -> QbTrees.USER.equals(row.get("subjectKind")))
            .map(row -> String.valueOf(row.get("litId"))).toList();
        List<String> revoked = attempt.rows(REVOCATIONS).stream()
            .filter(row -> QbTrees.USER.equals(row.get("subjectKind")))
            .map(row -> String.valueOf(row.get("litId"))).toList();
        return TreeGates.open(tree == null ? null : new TreeGates.Tree(String.valueOf(tree.get("ownerKind")),
                String.valueOf(tree.get("subjectKind")), String.valueOf(tree.get("status"))),
            node == null ? null : (Boolean) node.get("active"), lits, revoked);
    }

    private static Map<String, Object> first(List<Map<String, Object>> rows) {
        return rows.isEmpty() ? null : rows.getFirst();
    }
}
