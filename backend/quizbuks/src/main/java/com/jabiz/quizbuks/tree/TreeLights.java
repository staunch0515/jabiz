package com.jabiz.quizbuks.tree;

import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

/**
 * What a subject has lit, and what a node is to a person (F-S2b1, F-S2d), in plain Java: a node is lit while a lit
 * record of it has no revocation (lighting is permanent in the first launch, A2-12: no validity, no rule version). A
 * node is named by its graph and its id together: ids are unique within a graph only (an operator's copy keeps its
 * template's ids). One definition; the templates that decide who may see or start a publication bound to a node
 * ({@code qb.app.feed}, {@code qb.app.publication}, {@code qb.app.publication-tiers}, {@code qb.app.inbox},
 * {@code qb.system.audience-count}) write the same rule, compared by {@code TreeLightsIT}.
 */
public final class TreeLights {

    private TreeLights() {}

    /**
     * Q121c: whether a pass lights the node now, as {@link TreeLighting} decides it: the node is in effect, has a
     * condition, and the condition holds with a pass, the nodes it names that are lit ({@code litRefs}, by node id) and
     * the achievements it names that are held ({@code held}, Q118a2-2).
     * The result page tells a lighting still to come (the event not handled yet) from none with it; change both together.
     */
    public static boolean passLights(boolean active, String condition, Set<String> litRefs, Set<String> held) {
        if (!active || condition == null || condition.isBlank()) {
            return false;
        }
        try {
            return TreeRules.holds(TreeCondition.parse(TreeProcesses.parse(condition)), Set.copyOf(litRefs), Set.copyOf(held), true);
        } catch (RuntimeException e) {
            // A condition the lighting cannot read lights nothing (the daily check reports it).
            return false;
        }
    }

    /**
     * A node of a graph. Written {@code <graph>/<node>} where a node row keeps what must be lit before answering; an
     * entry without the graph (a reference that names no single graph) names no node.
     */
    public record NodeRef(String treeId, String nodeId) {

        /** The written form. */
        public String key() {
            return treeId + "/" + nodeId;
        }

        /** The node an entry names, if it names one. */
        public static Optional<NodeRef> parse(String text) {
            if (text == null) {
                return Optional.empty();
            }
            int slash = text.indexOf('/');
            if (slash <= 0 || slash == text.length() - 1 || text.indexOf('/', slash + 1) >= 0) {
                return Optional.empty();
            }
            return Optional.of(new NodeRef(text.substring(0, slash), text.substring(slash + 1)));
        }
    }

    /** The prefix of an entry to be met before answering that names an achievement (Q118a2-2). */
    public static final String ACHIEVEMENT_PREFIX = "a:";

    /** Q118a2-2: what an entry to be met before answering asks for: a node lit or an achievement held. */
    public sealed interface Requirement {

        /** A node of a graph lit. */
        record Node(NodeRef node) implements Requirement {}

        /** An achievement held. */
        record Achievement(String achievementId) implements Requirement {}

        /** What the entry asks for; none for an entry that names neither (a bare id, never met). */
        static Optional<Requirement> parse(String entry) {
            if (entry != null && entry.startsWith(ACHIEVEMENT_PREFIX) && entry.length() > ACHIEVEMENT_PREFIX.length()) {
                return Optional.of(new Achievement(entry.substring(ACHIEVEMENT_PREFIX.length())));
            }
            return NodeRef.parse(entry).map(Node::new);
        }

        /** Whether it is met by these nodes lit and achievements held. */
        default boolean metBy(Set<NodeRef> litNow, Set<String> held) {
            return switch (this) {
                case Node n -> litNow.contains(n.node());
                case Achievement a -> held.contains(a.achievementId());
            };
        }
    }

    /** The entry an achievement to be held before answering is written as. */
    public static String achievementEntry(String achievementId) {
        return ACHIEVEMENT_PREFIX + achievementId;
    }

    /** A lit record as the rule sees it, with the achievement it froze (Q118a2, none for no achievement). */
    public record Lit(String litId, String treeId, String nodeId, String achievementId) {

        /** A lit record that froze no achievement. */
        public Lit(String litId, String treeId, String nodeId) {
            this(litId, treeId, nodeId, null);
        }
    }

    /**
     * What a node is to a person (the spec's three states): its prerequisites (what must be lit before answering) not
     * all lit; open to be lit (a challenge, under way or not; F-S3 shows finer states of it); or lit.
     */
    public enum State { UNMET, OPEN, LIT }

    /** The nodes lit now: those with a lit record not revoked (revocations name lit records). */
    public static Set<NodeRef> litNow(Collection<Lit> lits, Collection<String> revokedLitIds) {
        Set<String> revoked = Set.copyOf(revokedLitIds);
        Set<NodeRef> lit = new LinkedHashSet<>();
        for (Lit record : lits) {
            if (!revoked.contains(record.litId())) {
                lit.add(new NodeRef(record.treeId(), record.nodeId()));
            }
        }
        return Set.copyOf(lit);
    }

    /** Q118d: an award as the rule sees it: the achievement got (by a node lit or by the answers). */
    public record Award(String awardId, String achievementId) {}

    /**
     * The one definition of "holds an achievement" (Q118a2-2; Q118d: awards, whatever way they were got): the
     * achievements of the awards with no revocation (revocations name awards). The templates write the same rule.
     */
    public static Set<String> held(Collection<Award> awards, Collection<String> revokedAwardIds) {
        Set<String> revoked = Set.copyOf(revokedAwardIds);
        Set<String> held = new LinkedHashSet<>();
        for (Award award : awards) {
            if (award.achievementId() != null && !revoked.contains(award.awardId())) {
                held.add(award.achievementId());
            }
        }
        return Set.copyOf(held);
    }

    /**
     * The entries to be met before answering that are not met now, in their order; an entry that names neither a node
     * nor an achievement is never met (the daily check reports it).
     */
    public static List<String> unmet(List<String> beforeAnswer, Set<NodeRef> litNow, Set<String> held) {
        List<String> unmet = new ArrayList<>();
        for (String entry : beforeAnswer) {
            if (!Requirement.parse(entry).map(r -> r.metBy(litNow, held)).orElse(false)) {
                unmet.add(entry);
            }
        }
        return List.copyOf(unmet);
    }

    /** What the node is to a person with these nodes lit and achievements held. */
    public static State state(NodeRef node, List<String> beforeAnswer, Set<NodeRef> litNow, Set<String> held) {
        if (litNow.contains(node)) {
            return State.LIT;
        }
        return unmet(beforeAnswer, litNow, held).isEmpty() ? State.OPEN : State.UNMET;
    }

    /**
     * Whether a person sees a publication (F-S2d): one bound to a node whose prerequisites they have not all lit is
     * as if it did not exist, unless they have an attempt of it already (their own result stays theirs). Only the
     * prerequisites count: a revocation does not reach the nodes lit after it (no cascade), and a publication of such
     * a node is hidden again by its own prerequisites.
     *
     * @param beforeAnswer the bound node's prerequisites (null: the publication is bound to no node)
     */
    public static boolean visible(List<String> beforeAnswer, Set<NodeRef> litNow, Set<String> held,
        boolean attempted) {
        return beforeAnswer == null || attempted || unmet(beforeAnswer, litNow, held).isEmpty();
    }
}
