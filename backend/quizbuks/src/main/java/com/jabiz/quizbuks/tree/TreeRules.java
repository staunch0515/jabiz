package com.jabiz.quizbuks.tree;

import com.jabiz.quizbuks.tree.TreeCondition.Group;
import com.jabiz.quizbuks.tree.TreeCondition.NodeLit;
import com.jabiz.quizbuks.tree.TreeCondition.Op;
import com.jabiz.quizbuks.tree.TreeCondition.Passed;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * The rules of knowledge graphs (F-S2, docs/quizbuks/plans/impl/F-S2.md §3), in plain Java: what a graph's nodes may
 * say, and whether a node's condition holds for a subject. The processes report every problem at once; the startup
 * check {@code QB_TREE} runs the same checks on the graphs in effect.
 */
public final class TreeRules {

    public static final String TOO_MANY_NODES = "QB_TREE_TOO_MANY_NODES";
    public static final String TOO_MANY_CONDITIONS = "QB_TREE_TOO_MANY_CONDITIONS";
    public static final String EMPTY_GROUP = "QB_TREE_EMPTY_GROUP";
    public static final String AT_LEAST_RANGE = "QB_TREE_AT_LEAST_RANGE";
    public static final String BEFORE_ANSWER_NESTED = "QB_TREE_BEFORE_ANSWER_NESTED";
    public static final String PASSED_TWICE = "QB_TREE_PASSED_TWICE";
    public static final String PASSED_BEFORE_ANSWER = "QB_TREE_PASSED_BEFORE_ANSWER";
    public static final String UNKNOWN_NODE = "QB_TREE_UNKNOWN_NODE";
    public static final String SPONSOR_NODE_IN_PLATFORM = "QB_TREE_SPONSOR_NODE_IN_PLATFORM";
    public static final String OTHER_SUBJECT = "QB_TREE_OTHER_SUBJECT";
    public static final String CYCLE = "QB_TREE_CYCLE";
    public static final String TOO_DEEP = "QB_TREE_TOO_DEEP";
    /** F-S2d: a node named that more than one graph the draft may use has (ids are unique within a graph only). */
    public static final String AMBIGUOUS_NODE = "QB_TREE_AMBIGUOUS_NODE";

    /** F-S4b: a grant on a graph that has none (only a platform template Sponsors light), or none allowed now. */
    public static final String GRANT_NOT_ALLOWED = "QB_TREE_GRANT_NOT_ALLOWED";
    /** F-S4b: a grant above {@code qb.tree.grant.max-per-node}. */
    public static final String GRANT_TOO_LARGE = "QB_TREE_GRANT_TOO_LARGE";
    /** F-S4b: a grant of no Kudos or a fraction of one. */
    public static final String GRANT_INVALID = "QB_TREE_GRANT_INVALID";
    /** F-S4b: an operator's copy keeps its template's grants (taken over with the template's nodes, never edited). */
    public static final String GRANT_COPY = "QB_TREE_GRANT_COPY";

    /** F-S5a: a certificate name that is blank in every language given, too long or in a language the platform lacks. */
    public static final String CERTIFICATE_INVALID = "QB_TREE_CERTIFICATE_INVALID";
    /** F-S5a: an operator's copy keeps its template's certificates (taken over with the template's nodes, never edited). */
    public static final String CERTIFICATE_COPY = "QB_TREE_CERTIFICATE_COPY";

    /**
     * Q118: a node of a Sponsor's graph names a node of another graph that its version in effect did not name there.
     * A Sponsor's graphs are joined only by achievements; the references the version in effect has stay as they are.
     */
    public static final String OTHER_GRAPH = "QB_TREE_OTHER_GRAPH";
    /** Q118a2: a node grants an achievement that is not one of the owner's in use. */
    public static final String ACHIEVEMENT_UNKNOWN = "QB_TREE_ACHIEVEMENT_UNKNOWN";
    /** Q118a2: only a Sponsor's own graph grants achievements. */
    public static final String ACHIEVEMENT_NOT_ALLOWED = "QB_TREE_ACHIEVEMENT_NOT_ALLOWED";

    /** Every code, for the messages' test. */
    public static final List<String> CODES = List.of(TOO_MANY_NODES, TOO_MANY_CONDITIONS, EMPTY_GROUP, AT_LEAST_RANGE,
        BEFORE_ANSWER_NESTED, PASSED_TWICE, PASSED_BEFORE_ANSWER, UNKNOWN_NODE, SPONSOR_NODE_IN_PLATFORM, OTHER_SUBJECT,
        CYCLE, TOO_DEEP, AMBIGUOUS_NODE, GRANT_NOT_ALLOWED, GRANT_TOO_LARGE, GRANT_INVALID, GRANT_COPY,
        CERTIFICATE_INVALID, CERTIFICATE_COPY, OTHER_GRAPH, ACHIEVEMENT_UNKNOWN, ACHIEVEMENT_NOT_ALLOWED);

    private TreeRules() {}

    /**
     * F-S4b: everything wrong with the grants of a draft that is not a copy ({@code grants}: each node's, none for no
     * grant). Only a platform template Sponsors light grants, each node at most {@code maxPerNode}; none may be set while
     * the parameter is not published ({@code maxPerNode} null). A grant is a whole positive number of Kudos.
     */
    public static List<Problem> grantProblems(boolean platform, Subject subject, Map<String, java.math.BigDecimal> grants,
        java.math.BigDecimal maxPerNode) {
        List<Problem> problems = new ArrayList<>();
        boolean granting = platform && subject == Subject.SPONSOR;
        grants.forEach((nodeId, amount) -> {
            if (amount == null) {
                return;
            }
            if (!granting || maxPerNode == null) {
                problems.add(new Problem(nodeId, GRANT_NOT_ALLOWED, Map.of()));
            } else if (amount.signum() <= 0 || amount.stripTrailingZeros().scale() > 0) {
                problems.add(new Problem(nodeId, GRANT_INVALID, Map.of()));
            } else if (amount.compareTo(maxPerNode) > 0) {
                problems.add(new Problem(nodeId, GRANT_TOO_LARGE, Map.of("max", maxPerNode.toPlainString())));
            }
        });
        return problems;
    }

    /**
     * F-S5a: the certificate names of a draft's nodes that cannot be (each node's, none or empty for no certificate): a
     * node that names one has at least one language with a text, none too long ({@code maxLength} code points) and
     * only languages the platform has. Who may set them is the caller's (a copy keeps its template's).
     */
    public static List<Problem> certificateProblems(Map<String, Map<String, String>> names, int maxLength) {
        List<Problem> problems = new ArrayList<>();
        names.forEach((nodeId, texts) -> {
            if (texts == null || texts.isEmpty()) {
                return;
            }
            boolean blank = texts.values().stream().allMatch(text -> text == null || text.isBlank());
            boolean tooLong = texts.values().stream().anyMatch(text -> text != null
                && text.codePointCount(0, text.length()) > maxLength);
            boolean unknown = texts.keySet().stream().anyMatch(language -> !com.jabiz.i18n.PlatformLanguages
                .isSupported(language));
            if (blank || tooLong || unknown) {
                problems.add(new Problem(nodeId, CERTIFICATE_INVALID, Map.of("max", maxLength)));
            }
        });
        return problems;
    }

    /** F-S5a: a certificate's names as they are stored: the texts that are not blank, none when there is none. */
    public static Map<String, String> certificateNames(Map<String, String> texts) {
        if (texts == null) {
            return null;
        }
        Map<String, String> kept = new LinkedHashMap<>();
        texts.forEach((language, text) -> {
            if (text != null && !text.isBlank()) {
                kept.put(language, text.strip());
            }
        });
        return kept.isEmpty() ? null : kept;
    }

    /** Who lights a graph's nodes. */
    public enum Subject { TAKER, SPONSOR }

    /** A graph as the rules see it: whether it is the platform's, who lights it, and its nodes' conditions. */
    public record Graph(String treeId, boolean platform, Subject subject, Map<String, TreeCondition> nodes) {
        public Graph {
            nodes = Map.copyOf(new LinkedHashMap<>(nodes));
        }
    }

    /** The limits (ordinary parameters, read by the processes). */
    public record Limits(int maxNodes, int maxConditionsPerNode, int maxDepth) {}

    /** One problem, on a node (null for the graph). */
    public record Problem(String nodeId, String code, Map<String, Object> params) {
        public Problem {
            params = Map.copyOf(params);
        }
    }

    /**
     * Everything wrong with {@code draft} given the other graphs in effect ({@code others}, which it may reference):
     * the limits, the three restrictions (before answering only in the outermost "all"; at most one pass, never
     * before answering), references to known nodes of graphs it may use, no cycle through any graph, and no chain
     * deeper than the limit.
     */
    public static List<Problem> check(Graph draft, List<Graph> others, Limits limits) {
        List<Problem> problems = new ArrayList<>();
        if (draft.nodes().size() > limits.maxNodes()) {
            problems.add(new Problem(null, TOO_MANY_NODES, Map.of("max", limits.maxNodes(),
                "count", draft.nodes().size())));
        }
        Map<String, List<Graph>> holders = holders(draft, others);
        for (Map.Entry<String, TreeCondition> node : draft.nodes().entrySet()) {
            String id = node.getKey();
            TreeCondition condition = node.getValue();
            int leaves = leaves(condition);
            if (leaves > limits.maxConditionsPerNode()) {
                problems.add(new Problem(id, TOO_MANY_CONDITIONS, Map.of("max", limits.maxConditionsPerNode(),
                    "count", leaves)));
            }
            shape(id, condition, true, problems);
            if (passes(condition) > 1) {
                problems.add(new Problem(id, PASSED_TWICE, Map.of()));
            }
            for (String ref : references(condition)) {
                List<Graph> found = draft.nodes().containsKey(ref) ? List.of(draft)
                    : holders.getOrDefault(ref, List.of());
                Graph target = found.size() == 1 ? found.getFirst() : null;
                if (found.isEmpty()) {
                    problems.add(new Problem(id, UNKNOWN_NODE, Map.of("node", ref)));
                } else if (target == null) {
                    problems.add(new Problem(id, AMBIGUOUS_NODE, Map.of("node", ref, "count", found.size())));
                } else if (target != draft) {
                    if (draft.platform() && !target.platform()) {
                        problems.add(new Problem(id, SPONSOR_NODE_IN_PLATFORM, Map.of("node", ref)));
                    } else if (target.subject() != draft.subject()) {
                        problems.add(new Problem(id, OTHER_SUBJECT, Map.of("node", ref)));
                    }
                }
            }
        }
        // Cycles and depth over every graph the draft can reach, with the draft in place of its graph in effect.
        Map<String, TreeCondition> all = new HashMap<>();
        for (Graph other : others) {
            if (!other.treeId().equals(draft.treeId())) {
                all.putAll(other.nodes());
            }
        }
        all.putAll(draft.nodes());
        Set<String> reported = new HashSet<>();
        Map<String, Integer> depth = new HashMap<>();
        for (String id : draft.nodes().keySet()) {
            List<String> cycle = cycleFrom(id, all);
            if (!cycle.isEmpty()) {
                if (reported.add(String.join(",", new java.util.TreeSet<>(cycle)))) {
                    problems.add(new Problem(id, CYCLE, Map.of("nodes", List.copyOf(cycle))));
                }
                continue;
            }
            int d = depth(id, all, depth, new HashSet<>());
            if (d > limits.maxDepth()) {
                problems.add(new Problem(id, TOO_DEEP, Map.of("max", limits.maxDepth(), "depth", d)));
            }
        }
        return List.copyOf(problems);
    }

    /**
     * Q118: the references of a Sponsor's draft to nodes of other graphs that are new: a node naming a node its own
     * graph lacks, which the same node of the version in effect ({@code inEffect}, empty for a first version) did not
     * name. Kept references stay valid (the requirement: existing ones are left alone, new ones refused); a node that
     * is new to the draft keeps none.
     */
    public static List<Problem> newReferencesToOtherGraphs(Graph draft, Map<String, TreeCondition> inEffect) {
        List<Problem> problems = new ArrayList<>();
        if (draft.platform()) {
            return problems;
        }
        for (Map.Entry<String, TreeCondition> node : draft.nodes().entrySet()) {
            TreeCondition had = inEffect.get(node.getKey());
            Set<String> kept = had == null ? Set.of() : references(had);
            for (String ref : references(node.getValue())) {
                if (!draft.nodes().containsKey(ref) && !kept.contains(ref)) {
                    problems.add(new Problem(node.getKey(), OTHER_GRAPH, Map.of("node", ref)));
                }
            }
        }
        return List.copyOf(problems);
    }

    /**
     * Q118a2: everything wrong with the achievements a draft's nodes grant ({@code granted}: by node, only those that
     * grant one): only a Sponsor's own graph grants them, each one of the owner's in use ({@code usable}).
     */
    public static List<Problem> achievementProblems(boolean sponsorGraph, Map<String, String> granted,
        Set<String> usable) {
        List<Problem> problems = new ArrayList<>();
        granted.forEach((nodeId, achievementId) -> {
            if (!sponsorGraph) {
                problems.add(new Problem(nodeId, ACHIEVEMENT_NOT_ALLOWED, Map.of()));
            } else if (!usable.contains(achievementId)) {
                problems.add(new Problem(nodeId, ACHIEVEMENT_UNKNOWN, Map.of("achievement", achievementId)));
            }
        });
        return List.copyOf(problems);
    }

    /** The other graphs that have each node id (never the draft's own: its draft replaces it). */
    private static Map<String, List<Graph>> holders(Graph draft, List<Graph> others) {
        Map<String, List<Graph>> holders = new HashMap<>();
        for (Graph other : others) {
            if (!other.treeId().equals(draft.treeId())) {
                other.nodes().keySet().forEach(node -> holders.computeIfAbsent(node, n -> new ArrayList<>())
                    .add(other));
            }
        }
        return holders;
    }

    /**
     * F-S2d: the graph each node the draft's conditions name is of: its own when it has the node, else the one other
     * graph it may use that has it. A node no graph or more than one has is left out ({@link #check} reports it).
     */
    public static Map<String, String> resolve(Graph draft, List<Graph> others) {
        Map<String, List<Graph>> holders = holders(draft, others);
        Map<String, String> resolved = new LinkedHashMap<>();
        for (TreeCondition condition : draft.nodes().values()) {
            for (String ref : references(condition)) {
                if (draft.nodes().containsKey(ref)) {
                    resolved.put(ref, draft.treeId());
                } else {
                    List<Graph> found = holders.getOrDefault(ref, List.of());
                    if (found.size() == 1) {
                        resolved.put(ref, found.getFirst().treeId());
                    }
                }
            }
        }
        return resolved;
    }

    private static void shape(String id, TreeCondition condition, boolean outermostAll, List<Problem> problems) {
        switch (condition) {
            case Group g -> {
                if (g.items().isEmpty()) {
                    problems.add(new Problem(id, EMPTY_GROUP, Map.of()));
                }
                if (g.op() == Op.AT_LEAST && (g.n() < 1 || g.n() > g.items().size())) {
                    problems.add(new Problem(id, AT_LEAST_RANGE, Map.of("n", g.n(), "count", g.items().size())));
                }
                boolean top = outermostAll && g.op() == Op.ALL;
                for (TreeCondition item : g.items()) {
                    // Only the outermost "all"'s own items may be "before answering".
                    shape(id, item, top && !(item instanceof Group), problems);
                }
            }
            case NodeLit lit -> {
                if (lit.beforeAnswer() && !outermostAll) {
                    problems.add(new Problem(id, BEFORE_ANSWER_NESTED, Map.of("node", lit.nodeId())));
                }
            }
            case Passed p -> {
                if (p.beforeAnswer()) {
                    problems.add(new Problem(id, PASSED_BEFORE_ANSWER, Map.of()));
                }
            }
        }
    }

    /** How many items (nodes and passes) the condition has, at every level. */
    public static int leaves(TreeCondition condition) {
        return switch (condition) {
            case Group g -> g.items().stream().mapToInt(TreeRules::leaves).sum();
            case NodeLit lit -> 1;
            case Passed p -> 1;
        };
    }

    private static int passes(TreeCondition condition) {
        return switch (condition) {
            case Group g -> g.items().stream().mapToInt(TreeRules::passes).sum();
            case NodeLit lit -> 0;
            case Passed p -> 1;
        };
    }

    /** Whether the condition asks for a pass: only such a node can have publications bound to it. */
    public static boolean asksForAPass(TreeCondition condition) {
        return passes(condition) > 0;
    }

    /** The nodes the condition names, in order, once each. */
    public static Set<String> references(TreeCondition condition) {
        Set<String> refs = new LinkedHashSet<>();
        collect(condition, refs);
        return refs;
    }

    private static void collect(TreeCondition condition, Set<String> refs) {
        switch (condition) {
            case Group g -> g.items().forEach(item -> collect(item, refs));
            case NodeLit lit -> refs.add(lit.nodeId());
            case Passed p -> { }
        }
    }

    /**
     * The nodes that must be lit before answering a publication bound to the node: the outermost "all"'s items
     * marked so (the node row keeps them for the start).
     */
    public static List<String> beforeAnswer(TreeCondition condition) {
        List<String> nodes = new ArrayList<>();
        if (condition instanceof Group g && g.op() == Op.ALL) {
            for (TreeCondition item : g.items()) {
                if (item instanceof NodeLit lit && lit.beforeAnswer()) {
                    nodes.add(lit.nodeId());
                }
            }
        } else if (condition instanceof NodeLit lit && lit.beforeAnswer()) {
            nodes.add(lit.nodeId());
        }
        return List.copyOf(nodes);
    }

    /** Whether the condition holds for a subject with these nodes lit and (or not) a pass on this node. */
    public static boolean holds(TreeCondition condition, Set<String> lit, boolean passed) {
        return switch (condition) {
            case Group g -> {
                long met = g.items().stream().filter(item -> holds(item, lit, passed)).count();
                yield switch (g.op()) {
                    case ALL -> met == g.items().size();
                    case ANY -> met >= 1;
                    case AT_LEAST -> met >= g.n();
                };
            }
            case NodeLit l -> lit.contains(l.nodeId());
            case Passed p -> passed;
        };
    }

    /** The first cycle through {@code start}, as the nodes on it (empty when none). */
    static List<String> cycleFrom(String start, Map<String, TreeCondition> nodes) {
        List<String> path = new ArrayList<>();
        return walk(start, start, nodes, path, new HashSet<>()) ? List.copyOf(path) : List.of();
    }

    private static boolean walk(String start, String at, Map<String, TreeCondition> nodes, List<String> path,
        Set<String> seen) {
        path.add(at);
        TreeCondition condition = nodes.get(at);
        if (condition != null) {
            for (String next : references(condition)) {
                if (next.equals(start)) {
                    return true;
                }
                if (seen.add(next) && walk(start, next, nodes, path, seen)) {
                    return true;
                }
            }
        }
        path.removeLast();
        return false;
    }

    /** The longest chain of references from the node (1 for a node naming none), the graph known to have no cycle. */
    static int depth(String id, Map<String, TreeCondition> nodes, Map<String, Integer> memo, Set<String> onPath) {
        Integer known = memo.get(id);
        if (known != null) {
            return known;
        }
        TreeCondition condition = nodes.get(id);
        int deepest = 0;
        if (condition != null && onPath.add(id)) {
            for (String next : references(condition)) {
                if (!onPath.contains(next)) {
                    deepest = Math.max(deepest, depth(next, nodes, memo, onPath));
                }
            }
            onPath.remove(id);
        }
        memo.put(id, deepest + 1);
        return deepest + 1;
    }
}
