package com.jabiz.quizbuks.play;

import com.jabiz.entity.Violation;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinitionBuilder;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.quizbuks.tree.QbTrees;
import com.jabiz.quizbuks.tree.TreeGates;
import com.jabiz.quizbuks.wallet.QbWallets;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.process.steps.QueryEntities;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.function.Predicate;

/**
 * The scholar gate of the start (Q123a, boards ㊸ ㊹e; the "正式身份" of the platform map Takers light): while the
 * controlled parameter {@code qb.tree.gate.scholar-node} is set, a new start is refused (422 {@code QB_NOT_SCHOLAR})
 * unless the caller has lit its node now ({@link TreeGates#open}) or the publication is bound to a node of the gate's
 * own map (the official quizzes that make one a scholar, and the others of that map, which have their own conditions).
 *
 * <p>Unlike the other gates, an absent (or empty) parameter turns the gate off: everyone answers (the requester's
 * decision of 2026-12-05). A parameter that names no node in effect, or is malformed, closes it to everyone, and the
 * daily check reports it ({@code GATE_INVALID}).
 *
 * <p>Statements: the parameter's row comes with the start's first read (no statement more); the node, its map and the
 * caller's lit records and revocations of it are one statement more before the lock, sent only when the gate is set,
 * the start is new and the card is not on the gate's map. Without the parameter the statement budget is unchanged.
 */
public final class ScholarGate {

    static final String PARAM = "play.scholarParam";
    private static final String TREE = "play.scholarTree";
    private static final String NODE = "play.scholarNode";
    private static final String LITS = "play.scholarLits";
    private static final String REVOCATIONS = "play.scholarRevocations";

    private ScholarGate() {}

    /** The parameter's row, to be read in the start's first statement. */
    public static QueryEntities.Metadata<ProcessContext> param() {
        return QueryEntities.query(QbWallets.PARAMS_NOW, ctx -> EntityQuery.builder()
            .where(new QueryPredicate.In("paramKey", new ArrayList<>(List.of(QbParams.TREE_GATE_SCHOLAR,
                // Q124: the gate quiz's parameter in the same statement (SponsorGate); Q126: and the official
                // Sponsor's (Retakes).
                QbParams.BECOME_SPONSOR_PUBLICATION, QbParams.ACHIEVEMENT_OFFICIAL_OWNER))))
            .limit(3).build(), PARAM);
    }

    /**
     * The node, its map and the caller's lighting of it, when the gate is to be asked.
     *
     * @param card     the card read before the lock
     * @param starting whether this is a new start
     */
    public static <I, O> void load(ProcessDefinitionBuilder<I, O, ProcessContext> pb,
        Function<ProcessContext, EntityInstance> card, Predicate<ProcessContext> starting) {
        pb.step("Load the scholar gate's node and the caller's lighting of it", QueryEntities.<ProcessContext>all(
            QueryEntities.query(QbTrees.defaultDataset(QbTrees.TREE), ctx -> {
                TreeGates.GateNode gate = asked(ctx, card, starting);
                return EntityQuery.builder().where(new QueryPredicate.In("treeId",
                    gate == null ? List.of() : List.of((Object) gate.treeId()))).limit(1).build();
            }, TREE),
            QueryEntities.query(QbTrees.defaultDataset(QbTrees.NODE), ctx -> {
                TreeGates.GateNode gate = asked(ctx, card, starting);
                return EntityQuery.builder().where(new QueryPredicate.And(List.of(
                    new QueryPredicate.In("treeId", gate == null ? List.of() : List.of((Object) gate.treeId())),
                    new QueryPredicate.Eq("nodeId", gate == null ? "" : gate.nodeId())))).limit(1).build();
            }, NODE),
            QueryEntities.query(QbTrees.MY_LITS, ctx -> {
                TreeGates.GateNode gate = asked(ctx, card, starting);
                return EntityQuery.builder().where(new QueryPredicate.And(List.of(
                    new QueryPredicate.In("subjectKind", gate == null ? List.of() : List.of(QbTrees.USER)),
                    new QueryPredicate.Eq("treeId", gate == null ? "" : gate.treeId()),
                    new QueryPredicate.Eq("nodeId", gate == null ? "" : gate.nodeId())))).limit(TreeGate.MAX_ROWS).build();
            }, LITS),
            QueryEntities.query(QbTrees.MY_REVOCATIONS, ctx -> EntityQuery.builder().where(new QueryPredicate.In(
                "subjectKind", asked(ctx, card, starting) == null ? List.of() : List.of(QbTrees.USER)))
                .limit(TreeGate.MAX_ROWS).build(), REVOCATIONS)));
    }

    /** Refuses a new start the gate keeps out (422 {@code QB_NOT_SCHOLAR}). */
    public static void refuse(ProcessContext ctx, EntityInstance card, boolean starting) {
        if (!starting || card == null || SponsorGate.is(ctx, card.get("publicationId"))) {
            // Q124 (decision 6): the gate quiz to become a Sponsor is open to who is not a scholar yet.
            return;
        }
        String value = value(ctx);
        if (value == null) {
            return;
        }
        TreeGates.GateNode gate = TreeGates.parse(value).orElse(null);
        if (gate != null && onGateMap(card, gate)) {
            return;
        }
        if (gate == null || !open(ctx)) {
            ctx.reject(new Violation("publicationId", PlayCodes.NOT_SCHOLAR, "Become a scholar first: light the "
                + "platform map's node that makes one", Map.of()));
        }
    }

    /** The parameter's value; null when it is absent or empty (the gate is off). */
    static String value(ProcessContext ctx) {
        return paramValue(ctx, QbParams.TREE_GATE_SCHOLAR);
    }

    /** The value of one of the parameters {@link #param} read; null when it is absent or empty. */
    static String paramValue(ProcessContext ctx, String key) {
        for (EntityInstance row : PlaySteps.list(ctx, PARAM)) {
            if (key.equals(row.get("paramKey")) && row.get("value") != null) {
                String text = String.valueOf((Object) row.get("value"));
                return text.isBlank() ? null : text.strip();
            }
        }
        return null;
    }

    private static boolean onGateMap(EntityInstance card, TreeGates.GateNode gate) {
        return card.get("treeNodeId") != null && gate.treeId().equals(String.valueOf((Object) card.get("treeId")));
    }

    private static TreeGates.GateNode asked(ProcessContext ctx, Function<ProcessContext, EntityInstance> card,
        Predicate<ProcessContext> starting) {
        if (!starting.test(ctx)) {
            return null;
        }
        String value = value(ctx);
        TreeGates.GateNode gate = value == null ? null : TreeGates.parse(value).orElse(null);
        EntityInstance found = card.apply(ctx);
        return gate == null || found == null || onGateMap(found, gate)
            || SponsorGate.is(ctx, found.get("publicationId")) ? null : gate;
    }

    private static boolean open(ProcessContext ctx) {
        EntityInstance tree = PlaySteps.first(ctx, TREE);
        EntityInstance node = PlaySteps.first(ctx, NODE);
        List<String> lits = new ArrayList<>();
        for (EntityInstance lit : PlaySteps.list(ctx, LITS)) {
            lits.add(String.valueOf(lit.id()));
        }
        List<String> revoked = new ArrayList<>();
        for (EntityInstance revocation : PlaySteps.list(ctx, REVOCATIONS)) {
            revoked.add(String.valueOf((Object) revocation.get("litId")));
        }
        return TreeGates.open(tree == null ? null : new TreeGates.Tree(String.valueOf((Object) tree.get("ownerKind")),
                String.valueOf((Object) tree.get("subjectKind")), String.valueOf((Object) tree.get("status"))),
            node == null ? null : (Boolean) node.get("active"), lits, revoked);
    }
}
