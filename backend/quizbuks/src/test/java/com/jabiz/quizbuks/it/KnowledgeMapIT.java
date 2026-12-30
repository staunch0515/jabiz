package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.tree.TreeProcesses;
import com.jabiz.runtime.test.TestTokens;
import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Knowledge maps' definitions, versions and review (F-S2a, docs/quizbuks/plans/impl/F-S2.md): a Sponsor's own map
 * reviewed by their operator, the platform's template (lit by Takers, Q125c) reviewed by another administrator; the
 * drafts give every problem the rules find, and only the owner edits a map.
 */
class KnowledgeMapIT extends TreeItSupport {

    private Map<String, Object> treeRow(Object treeId) {
        return query("SELECT * FROM qb_tree WHERE tree_id = ?", String.valueOf(treeId)).getFirst();
    }

    private List<Map<String, Object>> nodes(Object treeId) {
        return query("SELECT node_id, active, before_answer, bindable FROM qb_tree_node WHERE tree_id = ? ORDER BY "
            + "created_in_version, node_id", String.valueOf(treeId));
    }

    @Test
    void aSponsorsMapIsReviewedByTheirOperatorAndPutsItsNodesInEffect() {
        String sponsor = newSponsor(unique("s-fs2-map"));
        String token = sponsorToken(sponsor);
        Map<String, Object> tree = run(TreeProcesses.CREATE, token, body("ownerKind", "SPONSOR", "name",
            name("Coffee")));
        assertThat(tree).containsEntry("status", "DRAFT").containsEntry("versionNo", 1);
        // Q118: up to ten maps of their own (qb.tree.sponsor.max-trees), then no more.
        for (int i = 2; i <= 10; i++) {
            assertThat(run(TreeProcesses.CREATE, token, body("ownerKind", "SPONSOR", "name", name("Tea " + i))))
                .containsEntry("status", "DRAFT");
        }
        assertThat(codes(refused(TreeProcesses.CREATE, token, body("ownerKind", "SPONSOR", "name", name("Tea 11")),
            422))).containsExactly("QB_TREE_LIMIT");

        // A draft with a cycle is saved, with its problems.
        Map<String, Object> saved = save(token, tree, List.of(
            node(null, "basics", "Basics", all(lit("advanced", false), passed())),
            node(null, "advanced", "Advanced", all(lit("basics", true), passed()))));
        assertThat(((List<?>) saved.get("problems")).stream().map(problem -> (Object) ((Map<?, ?>) problem).get("code"))
            .toList()).contains((Object) "QB_TREE_CYCLE");
        @SuppressWarnings("unchecked")
        Map<String, String> ids = (Map<String, String>) saved.get("nodeIds");
        assertThat(ids).containsOnlyKeys("basics", "advanced");
        // Submitting it is refused with the same problems.
        assertThat(codes(refused(TreeProcesses.SUBMIT, token, body("treeId", tree.get("treeId"), "baseRevision",
            saved.get("revision")), 422))).contains("QB_TREE_CYCLE");

        // Fixed: the advanced node needs the basics lit before answering.
        saved = save(token, saved, List.of(
            node(ids.get("basics"), null, "Basics", all(passed())),
            node(ids.get("advanced"), null, "Advanced", all(lit(ids.get("basics"), true), passed()))));
        assertThat((List<?>) saved.get("problems")).isEmpty();
        assertThat(saved.get("nodeIds")).isEqualTo(Map.of());
        // A stale revision is refused.
        assertThat(codes(refused(TreeProcesses.SUBMIT, token, body("treeId", tree.get("treeId"), "baseRevision",
            tree.get("revision")), 422))).containsExactly("QB_TREE_CHANGED");

        Map<String, Object> submitted = submit(token, saved);
        assertThat(submitted).containsEntry("status", "REVIEW").containsEntry("approval", "PENDING");
        assertThat(query("SELECT scope_name, scope_value FROM sys_approval_request_version WHERE request_id = "
            + "?::uuid", submitted.get("approvalRequestId")).getFirst())
            .containsEntry("scope_value", platformOperator());
        // Nothing is in effect before the review.
        assertThat(nodes(tree.get("treeId"))).isEmpty();

        decide(platformOperatorMember(), submitted.get("approvalRequestId"), "APPROVE", null);
        assertThat(treeRow(tree.get("treeId"))).containsEntry("current_version_id", submitted.get("versionId"));
        assertThat(nodes(tree.get("treeId"))).hasSize(2).allSatisfy(row -> assertThat(row)
            .containsEntry("active", true).containsEntry("bindable", true));
        assertThat(nodes(tree.get("treeId"))).filteredOn(row -> ids.get("advanced").equals(row.get("node_id")))
            .singleElement().satisfies(row -> assertThat(String.valueOf(row.get("before_answer")))
                .contains(ids.get("basics")));

        // Another Sponsor finds no map to edit.
        String other = newSponsor(unique("s-fs2-other"));
        refused(TreeProcesses.SAVE, sponsorToken(other), body("treeId", tree.get("treeId"), "name", name("Mine"),
            "nodes", List.of()), 404);
    }

    @Test
    void aVersionSentBackIsChangedAndSubmittedAgain() {
        String sponsor = newSponsor(unique("s-fs2-back"));
        String token = sponsorToken(sponsor);
        Map<String, Object> tree = run(TreeProcesses.CREATE, token, body("ownerKind", "SPONSOR", "name",
            name("Bread")));
        Map<String, Object> saved = save(token, tree, List.of(node(null, "a", "Sourdough", all(passed()))));
        Map<String, Object> submitted = submit(token, saved);
        decide(platformOperatorMember(), submitted.get("approvalRequestId"), "REJECT", "Name the starter");
        assertThat(query("SELECT status, reject_reason FROM qb_tree_version WHERE version_id = ?",
            submitted.get("versionId")).getFirst()).containsEntry("status", "REJECTED")
            .containsEntry("reject_reason", "Name the starter");

        // The version sent back is the draft: changed and submitted again, under the same number.
        Map<String, Object> current = Map.of("treeId", tree.get("treeId"), "revision",
            ((Number) treeRow(tree.get("treeId")).get("revision")).longValue());
        @SuppressWarnings("unchecked")
        String nodeId = (String) query("SELECT node_id FROM qb_tree_node_def WHERE version_id = ?",
            submitted.get("versionId")).getFirst().get("node_id");
        Map<String, Object> again = save(token, current, List.of(node(nodeId, null, "Sourdough starter",
            all(passed()))));
        assertThat(again).containsEntry("versionId", submitted.get("versionId")).containsEntry("versionNo", 1)
            .containsEntry("status", "DRAFT");
        Map<String, Object> resubmitted = submit(token, again);
        assertThat(resubmitted).containsEntry("status", "REVIEW");

        // A save of a version in review takes it back to its draft (the review is withdrawn).
        Map<String, Object> inReview = Map.of("treeId", tree.get("treeId"), "revision",
            resubmitted.get("revision"));
        save(token, inReview, List.of(node(nodeId, null, "Starter", all(passed()))));
        assertThat(query("SELECT status FROM sys_approval_request_version WHERE request_id = ?::uuid ORDER BY "
            + "version_no DESC LIMIT 1", resubmitted.get("approvalRequestId")).getFirst().get("status"))
            .isEqualTo("WITHDRAWN");
    }

    @Test
    void thePlatformsTemplateIsReviewedByAnotherAdministrator() {
        String writer = mapWriter();
        Map<String, Object> template = run(TreeProcesses.CREATE, writer, body("ownerKind", "PLATFORM",
            "subjectKind", "TAKER", "name", name("Learner skills")));
        Map<String, Object> saved = save(writer, template, List.of(
            node(null, "start", "Getting started", all(passed())),
            node(null, "next", "Running a quiz", all(lit("start", true), passed()))));
        Map<String, Object> submitted = submit(writer, saved);
        // The writer does not approve their own; another administrator does.
        assertThat(codes(refused("APPROVAL_DECIDE", writer, body("requestId", submitted.get("approvalRequestId"),
            "decision", "APPROVE"), 422))).containsExactly("APPROVAL_OWN_REQUEST");
        decide(mapWriter(), submitted.get("approvalRequestId"), "APPROVE", null);
        assertThat(nodes(template.get("treeId"))).hasSize(2);
        // A Sponsor cannot edit the platform's template.
        String sponsor = newSponsor(unique("s-fs2-notemplate"));
        refused(TreeProcesses.SAVE, sponsorToken(sponsor), body("treeId", template.get("treeId"), "name", name("x"),
            "nodes", List.of()), 404);
    }

    /** Q125c (the requester, 2026-12-13): Sponsors light no maps; a new template is lit by Takers only. */
    @Test
    void aNewTemplateIsLitByTakersOnly() {
        String writer = mapWriter();
        assertThat(codes(refused(TreeProcesses.CREATE, writer, body("ownerKind", "PLATFORM", "subjectKind",
            "SPONSOR", "name", name("Sponsor skills")), 422))).containsExactly("QB_TREE_STATE");
        // None given is Takers.
        Map<String, Object> template = run(TreeProcesses.CREATE, writer, body("ownerKind", "PLATFORM", "name",
            name("Unsaid")));
        assertThat(treeRow(template.get("treeId"))).containsEntry("subject_kind", "TAKER");
    }

    @Test
    void retiringAMapWithdrawsItsReviewAndRefusesFurtherEdits() {
        String sponsor = newSponsor(unique("s-fs2-retire"));
        String token = sponsorToken(sponsor);
        Map<String, Object> tree = run(TreeProcesses.CREATE, token, body("ownerKind", "SPONSOR", "name",
            name("Tea")));
        Map<String, Object> submitted = submit(token, save(token, tree, List.of(node(null, "a", "Green",
            all(passed())))));
        Map<String, Object> retired = run(TreeProcesses.RETIRE, token, body("treeId", tree.get("treeId"),
            "baseRevision", submitted.get("revision")));
        assertThat(retired).containsEntry("status", "RETIRED");
        assertThat(query("SELECT status FROM sys_approval_request_version WHERE request_id = ?::uuid ORDER BY "
            + "version_no DESC LIMIT 1", submitted.get("approvalRequestId")).getFirst().get("status"))
            .isEqualTo("WITHDRAWN");
        assertThat(codes(refused(TreeProcesses.SAVE, token, body("treeId", tree.get("treeId"), "baseRevision",
            retired.get("revision"), "name", name("Tea"), "nodes", List.of()), 422))).containsExactly("QB_TREE_STATE");
        // A retired map no longer counts against the limit.
        assertThat(run(TreeProcesses.CREATE, token, body("ownerKind", "SPONSOR", "name", name("Herbs"))))
            .containsEntry("status", "DRAFT");
    }

    @Test
    void onlyTheirWritersCreateThePlatformsTemplates() {
        String sponsor = newSponsor(unique("s-fs2-platform"));
        refused(TreeProcesses.CREATE, sponsorToken(sponsor), body("ownerKind", "PLATFORM", "subjectKind", "TAKER",
            "name", name("Mine")), 403);
    }
}
