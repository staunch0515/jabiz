package com.jabiz.quizbuks.it;

import static org.assertj.core.api.Assertions.assertThat;

import com.jabiz.quizbuks.page.QbSponsorPages;
import com.jabiz.quizbuks.page.SponsorPageProcesses;
import com.jabiz.quizbuks.tree.TreeNodeStates;
import com.jabiz.quizbuks.tree.TreeProcesses;
import com.jabiz.quizbuks.tree.TreeRules;
import com.jabiz.quizbuks.tree.TreeSupport;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

/**
 * F-S3a: what the graph pages read (docs/quizbuks/plans/impl/F-S3.md §2). A person's five states come from
 * {@code qb.app.tree} (the facts) and {@code qb.app.feed} with its {@code tree} parameter (what they can start), as the
 * pages classify them with {@link TreeNodeStates}; the Sponsor's graphs, versions and nodes; the nodes the wizard
 * offers; and support's recorded read of one person ({@code QB_SUPPORT_TREE_STATE}), limited to the operator's own.
 */
class TreeStatesIT extends TreeItSupport {

    private static final JsonMapper JSON = JsonMapper.builder().build();

    private List<Map<String, Object>> graph(String token, String treeId) {
        return items("qb.app.tree", token, Map.of("params", Map.of("treeId", treeId), "limit", 500));
    }

    /** Each node's state as the pages show it: the template's facts, and whether the feed has a row of it. */
    @SuppressWarnings("unchecked")
    private Map<String, String> states(String token, String treeId) {
        Set<Object> startable = Set.copyOf(feed(token, "JP", Map.of("tree", treeId)).stream()
            .map(row -> row.get("treeNodeId")).toList());
        Map<String, String> states = new LinkedHashMap<>();
        for (Map<String, Object> row : graph(token, treeId)) {
            List<String> unmet = JSON.readValue(String.valueOf(row.get("unmet")), List.class);
            List<Map<String, Object>> refs = JSON.readValue(String.valueOf(row.get("refs")), List.class);
            List<String> litRefs = new ArrayList<>();
            refs.stream().filter(ref -> Boolean.TRUE.equals(ref.get("lit")))
                .forEach(ref -> litRefs.add(String.valueOf(ref.get("node"))));
            Map<String, Object> condition = JSON.readValue(String.valueOf(row.get("condition")), Map.class);
            states.put(String.valueOf(row.get("nodeId")), TreeNodeStates.of(new TreeNodeStates.Facts(
                Boolean.TRUE.equals(row.get("lit")), unmet, startable.contains(row.get("nodeId")),
                com.jabiz.quizbuks.tree.TreeCondition.parse(condition), Set.copyOf(litRefs),
                heldAchievements(row.get("achievements")))).name());
        }
        return states;
    }

    /** Q118a2-2: the achievements the condition names that the person holds, as the pages read them. */
    @SuppressWarnings("unchecked")
    private static Set<String> heldAchievements(Object column) {
        if (column == null) {
            return Set.of();
        }
        List<Map<String, Object>> achievements = JSON.readValue(String.valueOf(column), List.class);
        Set<String> held = new java.util.LinkedHashSet<>();
        achievements.stream().filter(a -> Boolean.TRUE.equals(a.get("held")))
            .forEach(a -> held.add(String.valueOf(a.get("achievement"))));
        return held;
    }

    @Test
    void aPersonsNodesShowTheFiveStatesFromTheTemplatesAndTheFeed() {
        String sponsor = newSponsor(unique("s-fs3-states"));
        credit(sponsor, 10_000);
        Map3 map = map(sponsor);
        String basics = liveBound(sponsor, "States basics", map.treeId(), map.basics());
        String advanced = liveBound(sponsor, "States advanced", map.treeId(), map.advanced());
        String userId = newTaker(unique("t-fs3-states"), "JP");
        String mine = taker(userId);

        // Nothing lit: basics can be answered, advanced is locked behind basics, expert misses both nodes.
        assertThat(states(mine, map.treeId())).containsExactly(Map.entry(map.basics(), "CAN_ANSWER"),
            Map.entry(map.advanced(), "LOCKED"), Map.entry(map.expert(), "MISSING"));
        assertThat(graph(mine, map.treeId())).filteredOn(row -> map.advanced().equals(row.get("nodeId")))
            .singleElement().satisfies(row -> {
                assertThat(row.get("unmet")).isEqualTo("[\"" + map.treeId() + "/" + map.basics() + "\"]");
                assertThat(row).containsEntry("lit", false);
                assertThat(String.valueOf(row.get("treeName"))).contains("Coffee");
            });
        // "My graphs" lists a Sponsor's graph once the person has answered or lit something in it.
        assertThat(myTrees(mine)).doesNotContain(map.treeId());
        // Q122d: asked by its id (the skills page opened at it from a link), the graph is answered all the same,
        // nothing lit yet; an id that is no graph Takers light answers nothing.
        assertThat(items("qb.app.trees", mine, Map.of("params", Map.of("treeId", map.treeId()), "limit", 10)))
            .singleElement().satisfies(row -> assertThat(row).containsEntry("treeId", map.treeId())
                .containsEntry("nodes", 3).containsEntry("litNodes", 0));
        assertThat(items("qb.app.trees", mine, Map.of("params", Map.of("treeId", UUID.randomUUID().toString()),
            "limit", 10))).isEmpty();
        // The feed's tree parameter lists only the graph's publications the person can start.
        assertThat(feed(mine, "JP", Map.of("tree", map.treeId()))).extracting(row -> row.get("publicationId"))
            .containsExactly(basics);

        // Basics passed: lit; advanced opens and can be answered; expert still misses advanced.
        assertThat(play(userId, basics, true, true)).containsEntry("passed", true);
        deliverEvents();
        assertThat(states(mine, map.treeId())).containsExactly(Map.entry(map.basics(), "LIT"),
            Map.entry(map.advanced(), "CAN_ANSWER"), Map.entry(map.expert(), "MISSING"));
        assertThat(myTrees(mine)).contains(map.treeId());
        assertThat(items("qb.app.trees", mine, Map.of("limit", 500)))
            .filteredOn(row -> map.treeId().equals(row.get("treeId"))).singleElement()
            .satisfies(row -> assertThat(row).containsEntry("nodes", 3).containsEntry("litNodes", 1));

        // Another person fails advanced: one attempt only, so nothing left to start, and only a pass missing.
        String other = newTaker(unique("t-fs3-waiting"), "JP");
        play(other, basics, true, true);
        deliverEvents();
        assertThat(play(other, advanced, false, false)).containsEntry("passed", false);
        assertThat(states(taker(other), map.treeId())).containsEntry(map.advanced(), "WAITING");

        // The first passes advanced: advanced and expert (both its nodes now lit) are lit.
        play(userId, advanced, true, true);
        deliverEvents();
        deliverEvents();
        assertThat(states(mine, map.treeId())).containsExactly(Map.entry(map.basics(), "LIT"),
            Map.entry(map.advanced(), "LIT"), Map.entry(map.expert(), "LIT"));
        // Expert's condition names both, resolved to this graph, both lit.
        assertThat(graph(mine, map.treeId())).filteredOn(row -> map.expert().equals(row.get("nodeId")))
            .singleElement().satisfies(row -> assertThat(String.valueOf(row.get("refs")))
                .contains("\"lit\": true").doesNotContain("\"lit\": false"));
    }

    @Test
    void aGateNodeSaysWhatItOpensAndAnotherGraphIsNotRead() {
        Gate gate = gate();
        nameGate("qb.tree.gate.referrer-node", gate);
        String mine = taker(newTaker(unique("t-fs3-gate"), "JP"));
        assertThat(graph(mine, gate.treeId())).singleElement()
            .satisfies(row -> assertThat(row).containsEntry("gates", "qb.tree.gate.referrer-node"));
        // The platform's graphs Takers light are everybody's.
        assertThat(myTrees(mine)).contains(gate.treeId());
        // A graph that is not one Takers light in effect gives no rows (a draft, another kind or none).
        Map<String, Object> draft = run(TreeProcesses.CREATE, sponsorToken(newSponsor(unique("s-fs3-draft"))),
            body("ownerKind", "SPONSOR", "name", name("Draft")));
        assertThat(graph(mine, String.valueOf(draft.get("treeId")))).isEmpty();
    }

    @Test
    void theSponsorReadsItsOwnGraphsVersionsAndNodesAndTheNodesItMayBind() {
        String sponsor = newSponsor(unique("s-fs3-own"));
        credit(sponsor, 10_000);
        String token = sponsorToken(sponsor);
        Map3 map = map(sponsor);
        String ownBasics = liveBound(sponsor, "Own basics", map.treeId(), map.basics());

        Map<String, Object> mineRow = items("qb.sponsor.trees", token, Map.of("limit", 50)).stream()
            .filter(row -> map.treeId().equals(row.get("treeId"))).findFirst().orElseThrow();
        assertThat(mineRow).containsEntry("status", "ACTIVE").containsEntry("currentVersionNo", 1)
            .containsEntry("nodes", 3).containsEntry("runningBound", 1).containsEntry("openVersionId", null);
        // Another Sponsor reads none of it.
        String stranger = sponsorToken(newSponsor(unique("s-fs3-stranger")));
        assertThat(items("qb.sponsor.trees", stranger, Map.of("limit", 50)))
            .noneMatch(row -> map.treeId().equals(row.get("treeId")));
        assertThat(items("qb.sponsor.tree-versions", stranger, Map.of("params", Map.of("treeId", map.treeId()))))
            .isEmpty();

        // A new draft sent back (another Sponsor's: one graph each): the open version with the reviewer's reason, and
        // the history.
        String drafter = sponsorToken(newSponsor(unique("s-fs3-drafter")));
        Map<String, Object> tree = run(TreeProcesses.CREATE, drafter, body("ownerKind", "SPONSOR", "name",
            name("Tea")));
        Map<String, Object> saved = save(drafter, tree, List.of(node(null, "one", "One", all(passed()))));
        Map<String, Object> submitted = submit(drafter, saved);
        decide(platformOperatorMember(), submitted.get("approvalRequestId"), "REJECT", "Name the node better");
        String treeId = String.valueOf(tree.get("treeId"));
        assertThat(items("qb.sponsor.trees", drafter, Map.of("limit", 50))).filteredOn(row -> treeId.equals(
            row.get("treeId"))).singleElement().satisfies(row -> assertThat(row)
                .containsEntry("openStatus", "REJECTED").containsEntry("rejectReason", "Name the node better")
                .containsEntry("currentVersionId", null));
        List<Map<String, Object>> versions = items("qb.sponsor.tree-versions", drafter, Map.of("params",
            Map.of("treeId", treeId)));
        assertThat(versions).singleElement().satisfies(row -> assertThat(row).containsEntry("status", "REJECTED"));

        // The version's nodes: one lit person is under the minimum group (no count); the bound publication counts.
        String versionId = String.valueOf(mineRow.get("currentVersionId"));
        String userId = newTaker(unique("t-fs3-own"), "JP");
        play(userId, ownBasics, true, true);
        deliverEvents();
        assertThat(items("qb.sponsor.tree", token, Map.of("params", Map.of("versionId", versionId))))
            .filteredOn(row -> map.basics().equals(row.get("nodeId"))).singleElement()
            .satisfies(row -> assertThat(row).containsEntry("inEffect", true).containsEntry("litCount", null)
                .containsEntry("runningBound", 1));
        assertThat(items("qb.sponsor.tree", stranger, Map.of("params", Map.of("versionId", versionId)))).isEmpty();

        // The wizard offers the nodes asking for a pass of the own graph (not expert's, which asks none).
        assertThat(items("qb.sponsor.tree-bindable-nodes", token, Map.of("limit", 500)))
            .filteredOn(row -> map.treeId().equals(row.get("treeId"))).extracting(row -> row.get("nodeId"))
            .containsExactlyInAnyOrder(map.basics(), map.advanced());
        assertThat(items("qb.sponsor.tree-bindable-nodes", stranger, Map.of("limit", 500)))
            .noneMatch(row -> map.treeId().equals(row.get("treeId")));
    }

    @Test
    void anOperatorsDirectSponsorMayBindThePlatformsNodes() {
        Gate gate = gate();
        NewOperator operator = officialOperator("FS3 bind");
        assertThat(items("qb.sponsor.tree-bindable-nodes", sponsorToken(operator.leadId()), Map.of("limit", 500)))
            .extracting(row -> row.get("nodeId")).contains(gate.nodeId());
        assertThat(items("qb.sponsor.tree-bindable-nodes", sponsorToken(newSponsor(unique("s-fs3-not-direct"))),
            Map.of("limit", 500))).noneMatch(row -> gate.treeId().equals(row.get("treeId")));
    }

    @Test
    @SuppressWarnings("unchecked")
    void aSponsorsDraftKeepsTheReferencesToThePlatformsNodesItHasButAddsNone() {
        Gate gate = gate();
        String sponsor = newSponsor(unique("s-fs3e-ref"));
        String token = sponsorToken(sponsor);
        Map3 own = map(sponsor);
        List<Map<String, Object>> offered = items("qb.sponsor.tree-referenceable-nodes", token, Map.of("limit", 500));
        // The platform's graph Takers light, in effect, for any Sponsor: the editor reads it for the names of the
        // references a version in effect has (Q118: it no longer offers them); never a Sponsor's graph.
        assertThat(offered).filteredOn(row -> gate.treeId().equals(row.get("treeId"))).singleElement()
            .satisfies(row -> assertThat(row).containsEntry("nodeId", gate.nodeId()));
        assertThat(offered).noneMatch(row -> own.treeId().equals(row.get("treeId")));

        // Q118: a new reference to another graph's node is a problem; the draft cannot be submitted with it.
        Map<String, Object> tree = run(TreeProcesses.CREATE, token, body("ownerKind", "SPONSOR", "name", name("Ref")));
        Map<String, Object> saved = save(token, tree, List.of(node(null, "after", "After the gate",
            all(lit(gate.nodeId(), true), passed()))));
        assertThat((List<?>) saved.get("problems")).singleElement().satisfies(problem -> assertThat(
            (Map<String, Object>) problem).containsEntry("code", TreeRules.OTHER_GRAPH).containsEntry("params",
            Map.of("node", gate.nodeId())));
        assertThat(codes(refused(TreeProcesses.SUBMIT, token, body("treeId", tree.get("treeId"), "baseRevision",
            saved.get("revision")), 422))).contains(TreeRules.OTHER_GRAPH);

        // A version in effect that names it (made before Q118) keeps it: the same condition saves and submits.
        execute("UPDATE qb_tree_node_def SET condition = ? WHERE version_id::text = (SELECT current_version_id::text "
            + "FROM qb_tree WHERE tree_id::text = ?) AND node_id::text = ?", "{\"op\":\"ALL\",\"items\":[{\"node\":\""
            + gate.nodeId() + "\",\"beforeAnswer\":true},{\"passed\":true}]}", own.treeId(), own.basics());
        Map<String, Object> ownTree = body("treeId", own.treeId(), "revision", query("SELECT revision FROM qb_tree "
            + "WHERE tree_id::text = ?", own.treeId()).getFirst().get("revision"));
        Map<String, Object> kept = save(token, ownTree, List.of(
            node(own.basics(), null, "Basics", all(lit(gate.nodeId(), true), passed())),
            node(own.advanced(), null, "Advanced", all(lit(own.basics(), true), passed())),
            node(own.expert(), null, "Expert", all(lit(own.basics(), false), lit(own.advanced(), false)))));
        assertThat((List<?>) kept.get("problems")).isEmpty();
        // Naming it from another node is new.
        Map<String, Object> added = save(token, body("treeId", own.treeId(), "revision", kept.get("revision")),
            List.of(node(own.basics(), null, "Basics", all(lit(gate.nodeId(), true), passed())),
                node(own.advanced(), null, "Advanced", all(lit(own.basics(), true), lit(gate.nodeId(), true),
                    passed())),
                node(own.expert(), null, "Expert", all(lit(own.basics(), false), lit(own.advanced(), false)))));
        assertThat((List<?>) added.get("problems")).singleElement().satisfies(problem -> assertThat(
            (Map<String, Object>) problem).containsEntry("nodeId", own.advanced())
            .containsEntry("code", TreeRules.OTHER_GRAPH));
    }

    @Test
    @SuppressWarnings("unchecked")
    void supportReadsOnePersonsLightingRecordedAndAnotherOperatorFindsNothing() {
        String sponsor = newSponsor(unique("s-fs3-support"));
        credit(sponsor, 10_000);
        Map3 map = map(sponsor);
        String basics = liveBound(sponsor, "Support basics", map.treeId(), map.basics());
        String userId = newTaker(unique("t-fs3-support"), "JP");
        play(userId, basics, true, true);
        deliverEvents();

        // The Sponsor's operator (the platform's default): the states and the lit record.
        Map<String, Object> shown = run(TreeSupport.PROCESS, platformOperatorMember(), body("userId", userId,
            "treeId", map.treeId()));
        List<Map<String, Object>> nodes = (List<Map<String, Object>>) shown.get("nodes");
        assertThat(nodes).extracting(node -> node.get("nodeId"), node -> node.get("state")).containsExactly(
            org.assertj.core.groups.Tuple.tuple(map.basics(), "LIT"),
            org.assertj.core.groups.Tuple.tuple(map.advanced(), "OPEN"),
            org.assertj.core.groups.Tuple.tuple(map.expert(), "OPEN"));
        assertThat((List<?>) nodes.getFirst().get("lits")).hasSize(1);
        // Every read is in the record of processes, its summary only the two ids.
        assertThat(query("SELECT count(*) AS n FROM op_process WHERE process_name = ? AND input_summary::text LIKE ?",
            TreeSupport.PROCESS, "%" + userId + "%").getFirst().get("n")).isEqualTo(1L);

        // Another operator's member: as if the graph did not exist. A person without the permission: refused.
        NewOperator other = officialOperator("FS3 support other");
        refused(TreeSupport.PROCESS, memberSession(other.leadId(), other.operatorId()), body("userId", userId,
            "treeId", map.treeId()), 404);
        refused(TreeSupport.PROCESS, taker(newTaker(unique("t-fs3-nosy"), "JP")), body("userId", userId,
            "treeId", map.treeId()), 403);
    }

    @Test
    void theMapsPageReadsHowManyHaveLitEachNodeFromTheMinimumGroupUp() {
        String sponsor = newSponsor(unique("s-q122d-count"));
        credit(sponsor, 10_000);
        Map3 map = map(sponsor);
        String basics = liveBound(sponsor, "Count basics", map.treeId(), map.basics());
        List<String> takers = new ArrayList<>();
        for (int i = 0; i < 3; i++) {
            String userId = newTaker(unique("t-q122d-count-" + i), "JP");
            assertThat(play(userId, basics, true, true)).containsEntry("passed", true);
            takers.add(userId);
        }
        deliverEvents();
        String mine = taker(takers.getFirst());
        // Under the minimum group (5): no count at all.
        assertThat(litCounts(mine, map.treeId())).isEmpty();
        setParam(com.jabiz.quizbuks.setup.QbParams.STATS_MIN_GROUP, "3");
        try {
            // From it up: the lit node only, by person.
            assertThat(litCounts(mine, map.treeId())).singleElement().satisfies(row -> {
                assertThat(row).containsEntry("nodeId", map.basics());
                assertThat(((Number) row.get("litCount")).intValue()).isEqualTo(3);
            });
            // A graph that is not one Takers see in effect has none.
            assertThat(litCounts(mine, UUID.randomUUID().toString())).isEmpty();
        } finally {
            setParam(com.jabiz.quizbuks.setup.QbParams.STATS_MIN_GROUP, "5");
        }
        // The node rows carry the achievement columns (none granted here) and the map row the Sponsor's page handle.
        assertThat(graph(mine, map.treeId())).allSatisfy(row -> assertThat(row)
            .containsKeys("achievementId", "achievementName").containsEntry("achievementId", null));
        assertThat(items("qb.app.trees", mine, Map.of("limit", 500)))
            .filteredOn(row -> map.treeId().equals(row.get("treeId"))).singleElement()
            .satisfies(row -> assertThat(row).containsKeys("sponsorAvatar", "sponsorHandle"));
    }

    private List<Map<String, Object>> litCounts(String token, String treeId) {
        return items("qb.app.tree-lit-counts", token, Map.of("params", Map.of("treeId", treeId), "limit", 500));
    }

    @Test
    void theSponsorsPageListsItsGraphsToAnyoneSignedInOncePublished() {
        String sponsor = newSponsor(unique("s-fs3-page"));
        Map3 map = map(sponsor);
        String token = sponsorToken(sponsor);
        String handle = "fs3-" + UUID.randomUUID().toString().substring(0, 8);
        run(SponsorPageProcesses.SAVE, token, body("handle", handle, "language", "en", "headline", "Coffee",
            "website", "https://example.com/shop"));
        String mine = taker(newTaker(unique("t-fs3-page"), "JP"));
        // A draft page is nobody's to find.
        assertThat(pageTrees(mine, handle)).isEmpty();
        assertThat(publicTree(handle)).isEmpty();

        Map<String, Object> submitted = run(SponsorPageProcesses.SUBMIT, token, body());
        assertThat(submitted).containsEntry("status", QbSponsorPages.PENDING);
        run("APPROVAL_DECIDE", sponsorReviewer(), body("requestId", submitted.get("approvalRequestId"),
            "decision", "APPROVE"));
        deliverEvents();
        // Published: the Sponsor's graph, though the person has neither answered nor lit anything in it; only it.
        assertThat(pageTrees(mine, handle)).singleElement().satisfies(row -> assertThat(row)
            .containsEntry("treeId", map.treeId()).containsEntry("ownerKind", "SPONSOR")
            .containsEntry("nodes", 3).containsEntry("litNodes", 0));
        assertThat(myTrees(mine)).doesNotContain(map.treeId());
        assertThat(pageTrees(mine, "fs3-nobody")).isEmpty();
        // Signed out: the same graph's nodes, their names and conditions, nobody's lighting.
        assertThat(publicTree(handle)).extracting(row -> row.get("nodeId"))
            .containsExactlyInAnyOrder(map.basics(), map.advanced(), map.expert());
        assertThat(publicTree(handle)).allSatisfy(row -> assertThat(row)
            .containsOnlyKeys("treeId", "ownerKind", "treeName", "treeDescription", "nodeId", "name", "description",
                "condition", "seq", "refs", "achievements")
            .containsEntry("treeId", map.treeId()));
        assertThat(publicTree(handle)).filteredOn(row -> map.expert().equals(row.get("nodeId"))).singleElement()
            .satisfies(row -> assertThat(String.valueOf(row.get("refs"))).contains(map.basics())
                .doesNotContain("\"lit\": true"));
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> publicTree(String handle) {
        Map<String, Object> page = client.get().uri(b -> b.path("/api/public/queries/qb.public.sponsor-page-tree")
                .queryParam("p.handle", "{handle}").queryParam("limit", 500).build(handle))
            .exchange().expectStatus().isOk().expectBody(MAP).returnResult().getResponseBody();
        return (List<Map<String, Object>>) page.get("items");
    }

    private List<Map<String, Object>> pageTrees(String token, String handle) {
        return items("qb.app.trees", token, Map.of("params", Map.of("handle", handle), "limit", 500));
    }

    /**
     * The three languages, package 3: the "my maps" list gives a map's name and description in the Taker's interface
     * language, else as written; one text each, never every language for the page to choose from (#1111 found the
     * template giving the whole of them on the base branch).
     */
    @Test
    void aMapIsNamedInTheTakersInterfaceLanguageElseAsWritten() {
        String sponsor = newSponsor(unique("s-trees-lang"));
        String token = sponsorToken(sponsor);
        Map<String, Object> tree = run(TreeProcesses.CREATE, token, body("ownerKind", "SPONSOR", "name",
            Map.of("zh", "咖啡", "ja", "コーヒー", "en", "Coffee")));
        Map<String, Object> input = new LinkedHashMap<>();
        input.put("treeId", tree.get("treeId"));
        input.put("baseRevision", tree.get("revision"));
        input.put("name", Map.of("zh", "咖啡", "ja", "コーヒー", "en", "Coffee"));
        input.put("description", Map.of("zh", "从豆子到杯子"));
        input.put("nodes", List.of(node(null, "basics", "Basics", all(passed()))));
        Map<String, Object> saved = run(TreeProcesses.SAVE, token, input);
        assertThat((List<?>) saved.get("problems")).isEmpty();
        decide(platformOperatorMember(), submit(token, saved).get("approvalRequestId"), "APPROVE", null);
        String taker = taker(newTaker(unique("t-trees-lang"), "JP"));

        for (var expected : List.of(List.of("en", "Coffee"), List.of("ja", "コーヒー"), List.of("zh", "咖啡"))) {
            assertThat(itemsIn("qb.app.trees", taker, Map.of("params", Map.of("treeId", tree.get("treeId")),
                "limit", 10), expected.get(0))).singleElement().satisfies(row -> {
                    assertThat(row.get("name")).as(expected.get(0)).isEqualTo(expected.get(1));
                    // Written in Chinese only: in Chinese to every reader.
                    assertThat(row.get("description")).as(expected.get(0)).isEqualTo("从豆子到杯子");
                });
        }
    }

    private List<Object> myTrees(String token) {
        return items("qb.app.trees", token, Map.of("limit", 500)).stream().map(row -> row.get("treeId")).toList();
    }
}
