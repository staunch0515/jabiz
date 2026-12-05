package com.jabiz.quizbuks.it;

import com.jabiz.job.JobDefinition;
import com.jabiz.quizbuks.content.ContentCodes;
import com.jabiz.quizbuks.sponsorpackage.PackageImportCodes;
import com.jabiz.quizbuks.sponsorpackage.PackageImportProcesses;
import com.jabiz.quizbuks.tree.TreeProcesses;
import com.jabiz.runtime.job.JobRunner;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Importing a sponsor package (F-C4, docs/quizbuks/plans/impl/F-C4.md): the record of each import, the steps run as the
 * pages' processes in the same transaction as their record (going on never makes anything twice), only the profile
 * part for an account that submitted a publication, one open import at a time, giving up removing the drafts made,
 * {@code intoQuizId} only for the caller's own quiz without publications, and the records' retention.
 */
class PackageImportIT extends TreeItSupport {

    private static final String HASH_A = "a".repeat(64);
    private static final String HASH_B = "b".repeat(64);

    @Autowired
    @Qualifier("qbPackageImportExpireJob")
    JobDefinition<PackageImportProcesses.ExpireInput> expireJob;

    /** A quiz file (Q16, version 1) of the questions given, without files. */
    private static Map<String, Object> quizFile(String title, String... stems) {
        List<Object> questions = new ArrayList<>();
        for (String stem : stems) {
            questions.add(body("stem", stem, "points", 1, "options", List.of(body("text", "Yes", "correct", true),
                body("text", "No"))));
        }
        return body("format", "quizbuks.quiz", "formatVersion", 1, "exportedAt", "2026-11-09T00:00:00Z",
            "quiz", body("kind", "QUIZ", "title", title, "timeLimitSec", 300), "materials", List.of(),
            "questions", questions, "files", body());
    }

    private Map<String, Object> start(String token, String hash, String mode, int steps) {
        return run(PackageImportProcesses.START, token, body("packageHash", hash, "formatVersion", 2, "mode", mode,
            "batchSize", 2, "stepsTotal", steps));
    }

    private Map<String, Object> step(String token, Object importId, String step, String action, Object input) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("importId", importId);
        body.put("step", step);
        body.put(action, input);
        return run(PackageImportProcesses.STEP, token, body);
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> result(Map<String, Object> stepOutput) {
        return (Map<String, Object>) stepOutput.get("result");
    }

    private static Map<String, Object> record(Object importId) {
        return query("SELECT * FROM qb_package_import WHERE import_id = ?", String.valueOf(importId)).getFirst();
    }

    private static long quizzesOf(String sponsor) {
        return ((Number) query("SELECT count(DISTINCT quiz_id) AS n FROM qb_quiz_version WHERE owner_id = ?", sponsor)
            .getFirst().get("n")).longValue();
    }

    private static List<String> stemsOf(Object quizId) {
        return latest("qb_question_version", "question_id", "quiz_id = '" + quizId + "'").stream()
            .filter(row -> !Boolean.TRUE.equals(row.get("is_deleted")))
            .sorted(java.util.Comparator.comparing(row -> ((Number) row.get("seq")).intValue()))
            .map(row -> String.valueOf(row.get("stem"))).toList();
    }

    /** The graph's step: two nodes named by their keys in the package. */
    private static Map<String, Object> treeStep() {
        return body("create", body("ownerKind", "SPONSOR", "name", name("Coffee")), "nodes", List.of(
            node(null, "src-basics", "Basics", all(passed())),
            node(null, "src-advanced", "Advanced", all(lit("src-basics", true), passed()))));
    }

    @Test
    @SuppressWarnings("unchecked")
    void aWholePackageImportsStepByStepAndGoingOnNeverDoesAStepTwice() {
        String sponsor = newSponsor(unique("s-fc4-whole"));
        String token = sponsorToken(sponsor);
        // A quiz draft of the account's own (F-C7's "about us") does not keep it from importing the whole package.
        newQuiz(token, "About us");
        Map<String, Object> started = start(token, HASH_A, "FULL", 6);
        Object importId = started.get("importId");
        assertThat(started).containsEntry("status", "RUNNING").containsEntry("resumed", false)
            .containsEntry("stepsDone", 0).containsEntry("batchSize", 2);

        // 1. The graph: created as a draft with new node ids, given by the package's keys.
        Map<String, Object> tree = step(token, importId, "tree:t1", "tree", treeStep());
        Map<String, String> nodeIds = (Map<String, String>) result(tree).get("nodeIds");
        assertThat(nodeIds).containsOnlyKeys("src-basics", "src-advanced");
        String treeId = (String) result(tree).get("treeId");
        assertThat(query("SELECT status, current_version_id FROM qb_tree WHERE tree_id = ?", treeId).getFirst())
            .containsEntry("status", "ACTIVE").containsEntry("current_version_id", null);

        // 2. The first version's content (a batch of two) with its topics; 3. a further batch; 4. the version.
        Map<String, Object> content = run(PackageImportProcesses.STEP, token, body("importId", importId,
            "step", "quiz:q1:v:v1:content", "quiz", body("document", quizFile("Coffee quiz", "One?", "Two?"),
                "files", body()), "quizTopics", body("topics", List.of(), "customTopics", List.of("coffee"))));
        String quizId = (String) result(content).get("quizId");
        Map<String, Object> batch = step(token, importId, "quiz:q1:v:v1:batch:2", "questions", body("quizId", quizId,
            "document", quizFile("Coffee quiz", "Three?")));
        assertThat(result(batch)).containsEntry("questions", 1);
        Map<String, Object> version = step(token, importId, "quiz:q1:v:v1:version", "version", body("quizId", quizId));
        String versionId = (String) result(version).get("versionId");
        assertThat(stemsOf(quizId)).containsExactly("One?", "Two?", "Three?");
        assertThat(String.valueOf(query("SELECT custom_topics FROM qb_quiz_version_version WHERE version_id = ?::uuid",
            versionId).getFirst().get("custom_topics"))).contains("coffee");

        // Going on after a break: a step done answers what it made and does nothing again.
        long quizzes = quizzesOf(sponsor);
        Map<String, Object> again = step(token, importId, "quiz:q1:v:v1:content", "quiz",
            body("document", quizFile("Coffee quiz", "One?", "Two?"), "files", body()));
        assertThat(again).containsEntry("repeated", true);
        assertThat(result(again)).containsEntry("quizId", quizId);
        assertThat(quizzesOf(sponsor)).isEqualTo(quizzes);
        Map<String, Object> resumed = start(token, HASH_A, "FULL", 6);
        assertThat(resumed).containsEntry("resumed", true).containsEntry("importId", importId)
            .containsEntry("stepsDone", 4);
        assertThat((Map<String, Object>) resumed.get("done")).containsKeys("tree:t1", "quiz:q1:v:v1:content",
            "quiz:q1:v:v1:batch:2", "quiz:q1:v:v1:version");

        // 5. The current content replaces the version's (intoQuizId); the version keeps its three questions.
        step(token, importId, "quiz:q1:c:content", "quiz", body("document", quizFile("Coffee quiz", "Current?"),
            "files", body(), "intoQuizId", quizId));
        assertThat(stemsOf(quizId)).containsExactly("Current?");
        assertThat(query("SELECT question_count FROM qb_quiz_version_version WHERE version_id = ?::uuid", versionId)
            .getFirst().get("question_count")).isEqualTo(new java.math.BigDecimal("3"));

        // 6. The publication: a draft on the version, bound to the imported node, with a topic of its own; the last
        // planned step finishes the import.
        Instant now = clock.instant();
        Map<String, Object> save = bound(versionId, "Coffee", treeId, nodeIds.get("src-basics"));
        save.put("startAt", now.plus(Duration.ofHours(1)).toString());
        Map<String, Object> publication = step(token, importId, "publication:1", "publication", body("save", save,
            "topics", body("customAdd", List.of("latte"))));
        assertThat(publication).containsEntry("status", "DONE");
        String publicationId = (String) result(publication).get("publicationId");
        Map<String, Object> row = row(publicationId);
        assertThat(row).containsEntry("status", "DRAFT").containsEntry("tree_id", treeId)
            .containsEntry("tree_node_id", nodeIds.get("src-basics"));
        assertThat(String.valueOf(row.get("topic_changes"))).contains("latte");
        assertThat(record(importId)).containsEntry("status", "DONE").containsEntry("mode", "FULL")
            .containsEntry("last_step", "publication:1");

        // A step after the last is refused; another Sponsor finds no such import.
        assertThat(codes(refused(PackageImportProcesses.STEP, token, body("importId", importId, "step", "late",
            "version", body("quizId", quizId)), 422))).containsExactly(PackageImportCodes.CLOSED);
        refused(PackageImportProcesses.ABANDON, sponsorToken(newSponsor(unique("s-fc4-other"))),
            body("importId", importId), 404);
    }

    @Test
    void anAccountThatSubmittedAPublicationImportsOnlyTheProfilePart() {
        String sponsor = newSponsor(unique("s-fc4-submitted"));
        String token = sponsorToken(sponsor);
        credit(sponsor, 20_000);
        submit(token, draft(token, version(token, "Submitted quiz"), "Submitted"));
        assertThat(codes(refused(PackageImportProcesses.START, token, body("packageHash", HASH_A, "formatVersion", 2,
            "mode", "FULL", "batchSize", 200, "stepsTotal", 3), 422))).containsExactly(PackageImportCodes.SUBMITTED);
        Map<String, Object> started = start(token, HASH_A, "PROFILE", 1);
        assertThat(started).containsEntry("mode", "PROFILE");
        // A profile-only import takes no other step.
        assertThat(codes(refused(PackageImportProcesses.STEP, token, body("importId", started.get("importId"), "step",
            "quiz:q1:c:content", "quiz", body("document", quizFile("No", "One?"), "files", body())), 422)))
            .containsExactly(PackageImportCodes.STEP_INVALID);
        Map<String, Object> profile = step(token, started.get("importId"), "profile", "profile", body("document",
            body("format", "quizbuks-profile", "schema", 1, "languages", List.of("en"),
                "basics", body("contactName", "Ann", "company", "Package Tea", "intro", body("en", "Tea.")),
                "products", List.of()), "files", body()));
        assertThat(profile).containsEntry("status", "DONE");
        // Q119k: the sponsor is approved, so the basics wait for the operator's review as on the page.
        assertThat(latest("qb_sponsor_version", "onboarding_id", "user_id = '" + sponsor + "'").getFirst())
            .containsEntry("change_company", "Package Tea").containsEntry("change_status", "PENDING")
            .containsEntry("review_status", "APPROVED");
    }

    @Test
    void oneImportIsOpenAtATimeAndTheSamePackageGoesOn() {
        String token = sponsorToken(newSponsor(unique("s-fc4-open")));
        Object importId = start(token, HASH_A, "FULL", 3).get("importId");
        assertThat(codes(refused(PackageImportProcesses.START, token, body("packageHash", HASH_B, "formatVersion", 2,
            "mode", "FULL", "batchSize", 2, "stepsTotal", 3), 422))).containsExactly(PackageImportCodes.OPEN);
        assertThat(start(token, HASH_A, "FULL", 3)).containsEntry("importId", importId).containsEntry("resumed", true);
        // A step naming two actions is refused, as one naming none.
        assertThat(codes(refused(PackageImportProcesses.STEP, token, body("importId", importId, "step", "x",
            "version", body("quizId", java.util.UUID.randomUUID()), "tree", treeStep()), 422)))
            .containsExactly(PackageImportCodes.STEP_INVALID);
        assertThat(codes(refused(PackageImportProcesses.STEP, token, body("importId", importId, "step", "x"), 422)))
            .containsExactly(PackageImportCodes.STEP_INVALID);
    }

    @Test
    @SuppressWarnings("unchecked")
    void theGraphGoesToReviewAndGivingUpRemovesWhatTheImportMade() {
        String sponsor = newSponsor(unique("s-fc4-abandon"));
        String token = sponsorToken(sponsor);
        Object importId = start(token, HASH_A, "FULL", 10).get("importId");
        Map<String, Object> tree = step(token, importId, "tree:t1", "tree", treeStep());
        String treeId = (String) result(tree).get("treeId");
        String quizId = (String) result(step(token, importId, "quiz:q1:v:v1:content", "quiz",
            body("document", quizFile("Tea quiz", "One?"), "files", body()))).get("quizId");
        String versionId = (String) result(step(token, importId, "quiz:q1:v:v1:version", "version",
            body("quizId", quizId))).get("versionId");
        Map<String, String> nodeIds = (Map<String, String>) result(tree).get("nodeIds");
        String publicationId = (String) result(step(token, importId, "publication:1", "publication", body("save",
            bound(versionId, "Tea", treeId, nodeIds.get("src-basics"))))).get("publicationId");

        // The imported graph is a draft reviewed as any: submitted, it waits for the operator's other member.
        Map<String, Object> treeRow = query("SELECT revision FROM qb_tree WHERE tree_id = ?", treeId).getFirst();
        Map<String, Object> submitted = run(TreeProcesses.SUBMIT, token, body("treeId", treeId, "baseRevision",
            treeRow.get("revision")));
        assertThat(submitted).containsEntry("status", "REVIEW");
        assertThat(submitted.get("approvalRequestId")).isNotNull();
        // A publication bound to it cannot be submitted before the graph is in effect (skipped by "submit all").
        assertThat(codes(refused("QB_PUBLICATION_SUBMIT", token, body("publicationId", publicationId), 422)))
            .contains("QB_PUBLICATION_NODE_UNKNOWN");

        Map<String, Object> abandoned = run(PackageImportProcesses.ABANDON, token, body("importId", importId));
        assertThat(abandoned).containsEntry("status", "ABANDONED");
        assertThat((List<Object>) abandoned.get("retiredTrees")).containsExactly(treeId);
        assertThat((List<Object>) abandoned.get("deletedPublications")).containsExactly(publicationId);
        assertThat((List<Object>) abandoned.get("removedQuizzes")).containsExactly(quizId);
        assertThat(query("SELECT status FROM qb_tree WHERE tree_id = ?", treeId).getFirst())
            .containsEntry("status", "RETIRED");
        assertThat(latest("qb_publication_version", "publication_id", "publication_id = '" + publicationId + "'")
            .getFirst().get("is_deleted")).isEqualTo(true);
        assertThat(latest("qb_quiz_version", "quiz_id", "quiz_id = '" + quizId + "'").getFirst())
            .containsEntry("removed", true);
        assertThat(record(importId)).containsEntry("status", "ABANDONED");
        assertThat(codes(refused(PackageImportProcesses.ABANDON, token, body("importId", importId), 422)))
            .containsExactly(PackageImportCodes.CLOSED);
        // A new import may start now.
        assertThat(start(token, HASH_B, "FULL", 1)).containsEntry("resumed", false);
    }

    @Test
    void intoQuizIdOnlyReplacesTheCallersOwnQuizWithoutPublications() {
        String sponsor = newSponsor(unique("s-fc4-into"));
        String token = sponsorToken(sponsor);
        String quizId = newQuiz(token, "Into");
        question(token, quizId, "Old?");
        Map<String, Object> out = run("QB_QUIZ_IMPORT", token, body("document", quizFile("Replaced", "New one?",
            "New two?"), "files", body(), "intoQuizId", quizId));
        assertThat(out).containsEntry("quizId", quizId);
        assertThat(stemsOf(quizId)).containsExactly("New one?", "New two?");
        assertThat(latest("qb_quiz_version", "quiz_id", "quiz_id = '" + quizId + "'").getFirst())
            .containsEntry("title", "Replaced").containsEntry("shuffle_questions", true);

        // F-C7b-2: the AI mark goes on a new draft only.
        assertThat(codes(refused("QB_QUIZ_IMPORT", token, body("document", quizFile("Marked", "One?"), "files", body(),
            "intoQuizId", quizId, "aiGenerated", true), 422))).contains("QB_QUIZ_IMPORT_AI_INTO_QUIZ");
        assertThat(stemsOf(quizId)).containsExactly("New one?", "New two?");

        // F-S7: a file whose questions keep their order replaces the content with that setting, and back.
        Map<String, Object> fixed = quizFile("Fixed", "First?", "Second?");
        fixed.put("formatVersion", 3);
        @SuppressWarnings("unchecked")
        Map<String, Object> heading = (Map<String, Object>) fixed.get("quiz");
        heading.put("shuffleQuestions", false);
        run("QB_QUIZ_IMPORT", token, body("document", fixed, "files", body(), "intoQuizId", quizId));
        assertThat(latest("qb_quiz_version", "quiz_id", "quiz_id = '" + quizId + "'").getFirst())
            .containsEntry("shuffle_questions", false);
        run("QB_QUIZ_IMPORT", token, body("document", quizFile("Shuffled", "One?"), "files", body(),
            "intoQuizId", quizId));
        assertThat(latest("qb_quiz_version", "quiz_id", "quiz_id = '" + quizId + "'").getFirst())
            .containsEntry("shuffle_questions", true);

        // Another's quiz: not found.
        String other = sponsorToken(newSponsor(unique("s-fc4-into-other")));
        refused("QB_QUIZ_IMPORT", other, body("document", quizFile("Mine", "One?"), "files", body(),
            "intoQuizId", quizId), 404);

        // A quiz with a publication (a draft too): refused.
        String versionId = (String) run("QB_QUIZ_PUBLISH_VERSION", token, body("quizId", quizId)).get("versionId");
        draft(token, versionId, "Into's draft");
        assertThat(codes(refused("QB_QUIZ_IMPORT", token, body("document", quizFile("Again", "One?"), "files", body(),
            "intoQuizId", quizId), 422))).containsExactly(ContentCodes.IMPORT_HAS_PUBLICATIONS);
    }

    @Test
    void aContentIsClearedInStepsOfAFewRowsAndWhatIsLeftIsReplacedWithThem() {
        // F-F11a: a quiz the import made, with all that the clearing deletes: texts in another language, a material in
        // that language (a variant of a base one), materials and a question picked from the asset library.
        String sponsor = newSponsor(unique("s-ff11-clear"));
        String token = sponsorToken(sponsor);
        Object importId = start(token, HASH_A, "FULL", 30).get("importId");
        String quizId = (String) result(step(token, importId, "quiz:q1:v:v1:content", "quiz", body("document",
            translatedFile(), "files", body()))).get("quizId");
        String article = (String) run(com.jabiz.quizbuks.asset.AssetProcesses.SAVE, token, body("kind", "ARTICLE",
            "name", "Brewing", "language", "en", "body", "Grind, pour, wait.")).get("assetId");
        String picked = String.valueOf(run("QB_MATERIAL_SAVE", token, body("quizId", quizId, "kind", "ARTICLE",
            "title", "Brewing", "body", "Grind, pour, wait.", "assetId", article)).get("itemId"));
        String picture = (String) upload(com.jabiz.quizbuks.content.QbContent.IMAGE_POLICY,
            com.jabiz.runtime.test.FileSamples.jpeg(400, 300), "picture.jpg", "image/jpeg", token)
            .expectStatus().isCreated().expectBody(MAP).returnResult().getResponseBody().get("fileId");
        String image = (String) run(com.jabiz.quizbuks.asset.AssetProcesses.SAVE, token, body("kind", "IMAGE",
            "name", "Shop photo", "language", "en", "image", picture)).get("assetId");
        String pictured = String.valueOf(run("QB_QUESTION_SAVE", token, body("quizId", quizId, "stem", "Pictured?",
            "image", picture, "imageAssetId", image, "options", List.of(body("text", "Yes", "correct", true),
                body("text", "No")))).get("itemId"));
        // Four questions of two options, three base materials and one in Chinese, and the Chinese texts.
        long texts = (Long) query("SELECT count(DISTINCT translation_id) AS n FROM qb_content_translation_version "
            + "WHERE quiz_id = ?::uuid", quizId).getFirst().get("n");
        assertThat(texts).isPositive();
        assertThat(materialCount(quizId)).isEqualTo("3");
        assertThat(questionCount(quizId)).isEqualTo("4");
        assertThat(useOf(com.jabiz.quizbuks.asset.QbAssets.MATERIAL, picked)).isNotEmpty();
        assertThat(useOf(com.jabiz.quizbuks.asset.QbAssets.QUESTION_IMAGE, pictured)).isNotEmpty();

        // 1. The texts and the material in Chinese (a variant goes before its base): the heading counts three still.
        assertThat(result(step(token, importId, "quiz:q1:c:clear:1", "clear", body("quizId", quizId,
            "rows", (int) texts + 1)))).containsEntry("quizId", quizId).containsEntry("cleared", (int) texts + 1)
            .containsEntry("remaining", 15);
        assertThat(query("SELECT 1 FROM qb_content_translation_version t WHERE quiz_id = ?::uuid AND NOT is_deleted "
            + "AND version_no = (SELECT max(version_no) FROM qb_content_translation_version WHERE translation_id = "
            + "t.translation_id)", quizId)).isEmpty();
        assertThat(materialCount(quizId)).isEqualTo("3");
        assertThat(useOf(com.jabiz.quizbuks.asset.QbAssets.MATERIAL, picked)).isNotEmpty();
        // 2. The three base materials, and the library's record of the one picked.
        assertThat(result(step(token, importId, "quiz:q1:c:clear:2", "clear", body("quizId", quizId, "rows", 3))))
            .containsEntry("cleared", 3).containsEntry("remaining", 12);
        assertThat(materialCount(quizId)).isEqualTo("0");
        assertThat(useOf(com.jabiz.quizbuks.asset.QbAssets.MATERIAL, picked)).isEmpty();
        assertThat(useOf(com.jabiz.quizbuks.asset.QbAssets.QUESTION_IMAGE, pictured)).isNotEmpty();
        assertThat(questionCount(quizId)).isEqualTo("4");

        // A stop between two clearing steps: going on answers the steps done, and one done again does nothing.
        Map<String, Object> resumed = start(token, HASH_A, "FULL", 30);
        assertThat(resumed).containsEntry("resumed", true).containsEntry("importId", importId)
            .containsEntry("stepsDone", 3);
        Map<String, Object> again = step(token, importId, "quiz:q1:c:clear:2", "clear", body("quizId", quizId,
            "rows", 3));
        assertThat(again).containsEntry("repeated", true).containsEntry("stepsDone", 3);
        assertThat(result(again)).containsEntry("cleared", 3).containsEntry("remaining", 12);
        assertThat(stemsOf(quizId)).hasSize(4);
        assertThat(questionCount(quizId)).isEqualTo("4");

        // 3. The options; 4. the questions, and the library's record of the one picked; 5. nothing left.
        assertThat(result(step(token, importId, "quiz:q1:c:clear:3", "clear", body("quizId", quizId, "rows", 8))))
            .containsEntry("cleared", 8).containsEntry("remaining", 4);
        assertThat(questionCount(quizId)).isEqualTo("4");
        assertThat(result(step(token, importId, "quiz:q1:c:clear:4", "clear", body("quizId", quizId,
            "rows", 2000)))).containsEntry("cleared", 4).containsEntry("remaining", 0);
        assertThat(stemsOf(quizId)).isEmpty();
        assertThat(questionCount(quizId)).isEqualTo("0");
        assertThat(useOf(com.jabiz.quizbuks.asset.QbAssets.QUESTION_IMAGE, pictured)).isEmpty();
        assertThat(result(step(token, importId, "quiz:q1:c:clear:5", "clear", body("quizId", quizId, "rows", 4))))
            .containsEntry("cleared", 0).containsEntry("remaining", 0);
        step(token, importId, "quiz:q1:c:content", "quiz", body("document", quizFile("Again", "A?", "B?"),
            "files", body(), "intoQuizId", quizId));
        assertThat(stemsOf(quizId)).containsExactly("A?", "B?");

        // A count that is short is not wrong: the replacement deletes what is left.
        step(token, importId, "quiz:q1:c2:clear:1", "clear", body("quizId", quizId, "rows", 2));
        step(token, importId, "quiz:q1:c2:content", "quiz", body("document", quizFile("Last", "Only?"),
            "files", body(), "intoQuizId", quizId));
        assertThat(stemsOf(quizId)).containsExactly("Only?");
        assertThat(questionCount(quizId)).isEqualTo("1");

        // Only a quiz the import made is cleared or replaced (review L3): another of the sponsor's own is not.
        String own = newQuiz(token, "Not the package's");
        question(token, own, "Mine?");
        assertThat(codes(refused(PackageImportProcesses.STEP, token, body("importId", importId, "step",
            "quiz:q2:c:clear:1", "clear", body("quizId", own, "rows", 4)), 422)))
            .containsExactly(PackageImportCodes.STEP_INVALID);
        assertThat(codes(refused(PackageImportProcesses.STEP, token, body("importId", importId, "step",
            "quiz:q2:c:content", "quiz", body("document", quizFile("Taken", "Over?"), "files", body(),
                "intoQuizId", own)), 422))).containsExactly(PackageImportCodes.STEP_INVALID);
        assertThat(stemsOf(own)).containsExactly("Mine?");

        // Not a process of its own.
        refused("QB_QUIZ_CLEAR_CONTENT", token, body("quizId", quizId, "rows", 4), 403);
        // Another's import: not found; another's quiz in one's own import: not the import's; a number of rows beyond
        // the limit: 400; a quiz with a publication: refused.
        String other = sponsorToken(newSponsor(unique("s-ff11-clear-other")));
        Object othersImport = start(other, HASH_A, "FULL", 20).get("importId");
        refused(PackageImportProcesses.STEP, token, body("importId", othersImport, "step", "quiz:q1:c3:clear:1",
            "clear", body("quizId", quizId, "rows", 4)), 404);
        assertThat(codes(refused(PackageImportProcesses.STEP, other, body("importId", othersImport, "step",
            "quiz:q1:c:clear:1", "clear", body("quizId", quizId, "rows", 4)), 422)))
            .containsExactly(PackageImportCodes.STEP_INVALID);
        refused(PackageImportProcesses.STEP, token, body("importId", importId, "step", "quiz:q1:c3:clear:1",
            "clear", body("quizId", quizId, "rows", 2001)), 400);
        String versionId = (String) run("QB_QUIZ_PUBLISH_VERSION", token, body("quizId", quizId)).get("versionId");
        draft(token, versionId, "Cleared's draft");
        assertThat(codes(refused(PackageImportProcesses.STEP, token, body("importId", importId, "step",
            "quiz:q1:c3:clear:1", "clear", body("quizId", quizId, "rows", 4)), 422)))
            .containsExactly(ContentCodes.IMPORT_HAS_PUBLICATIONS);
        assertThat(stemsOf(quizId)).containsExactly("Only?");
    }

    @Test
    void aClearingStepAfterItsContentIsRefusedAndAFirstStepMayHoldNoQuestion() {
        String token = sponsorToken(newSponsor(unique("s-ff11d")));
        Object importId = start(token, HASH_A, "FULL", 30).get("importId");
        // A first content step with the heading and materials alone (F-F11b: they nearly fill a request), then a batch.
        Map<String, Object> heading = quizFile("Materials first");
        heading.put("materials", List.of(body("no", 1, "kind", "ARTICLE", "title", "Read first", "body", "Paris.")));
        String quizId = (String) result(step(token, importId, "quiz:q1:v:v1:content", "quiz", body("document", heading,
            "files", body()))).get("quizId");
        assertThat(stemsOf(quizId)).isEmpty();
        assertThat(materialCount(quizId)).isEqualTo("1");
        step(token, importId, "quiz:q1:v:v1:batch:2", "questions", body("quizId", quizId, "document",
            quizFile("Materials first", "One?", "Two?"), "files", body()));
        assertThat(stemsOf(quizId)).containsExactly("One?", "Two?");
        assertThat(questionCount(quizId)).isEqualTo("2");

        // The next version: cleared, then brought.
        step(token, importId, "quiz:q1:v:v2:clear:1", "clear", body("quizId", quizId, "rows", 2000));
        step(token, importId, "quiz:q1:v:v2:content", "quiz", body("document", quizFile("Second", "A?", "B?", "C?"),
            "files", body(), "intoQuizId", quizId));
        assertThat(stemsOf(quizId)).containsExactly("A?", "B?", "C?");
        // A clearing step done again is answered as before (a page going on with the import repeats it, harmlessly).
        assertThat(step(token, importId, "quiz:q1:v:v2:clear:1", "clear", body("quizId", quizId, "rows", 2000)))
            .containsEntry("repeated", true);
        // A clearing step not done whose content is (a plan that gained clearing steps after the content was brought,
        // F-F11b review H1): refused, the content it would empty stays.
        assertThat(codes(refused(PackageImportProcesses.STEP, token, body("importId", importId, "step",
            "quiz:q1:v:v2:clear:2", "clear", body("quizId", quizId, "rows", 2000)), 422)))
            .containsExactly(PackageImportCodes.STEP_INVALID);
        assertThat(stemsOf(quizId)).containsExactly("A?", "B?", "C?");
        assertThat(questionCount(quizId)).isEqualTo("3");
        // A step of another key clearing the same quiz is not stopped by this (it is the next content's).
        assertThat(result(step(token, importId, "quiz:q1:c:clear:1", "clear", body("quizId", quizId, "rows", 2000))))
            .containsEntry("remaining", 0);
    }

    /** A quiz file (version 3) in English with two articles, three questions and Chinese for some texts and the first article. */
    private static Map<String, Object> translatedFile() {
        Map<String, Object> file = quizFile("Cleared", "One?", "Two?", "Three?");
        file.put("formatVersion", 3);
        @SuppressWarnings("unchecked")
        Map<String, Object> heading = (Map<String, Object>) file.get("quiz");
        heading.put("language", "en");
        file.put("materials", List.of(body("no", 1, "kind", "ARTICLE", "title", "Read first", "body", "Paris."),
            body("no", 2, "kind", "ARTICLE", "title", "Read more", "body", "Lyon.")));
        file.put("translations", body("zh", body("texts", body("title", "清空", "q1.stem", "一？", "q1.o1.text", "是",
            "q2.stem", "二？"), "images", body(), "materials", List.of(body("no", 1, "kind", "ARTICLE",
                "title", "先读", "body", "巴黎。", "images", List.of())))));
        return file;
    }

    private static String materialCount(Object quizId) {
        return latest("qb_quiz_version", "quiz_id", "quiz_id = '" + quizId + "'").getFirst().get("material_count")
            .toString();
    }

    private static List<Map<String, Object>> useOf(String targetKind, Object targetId) {
        return query("SELECT * FROM qb_asset_use WHERE target_kind = ? AND target_id = ?", targetKind,
            String.valueOf(targetId));
    }

    private static String questionCount(Object quizId) {
        return latest("qb_quiz_version", "quiz_id", "quiz_id = '" + quizId + "'").getFirst().get("question_count")
            .toString();
    }

    @Test
    void theBytesOfARequestAreKeptWithTheImportAndAnOlderRecordGoesOnByTheQuestionCount() {
        // F-F11a: the plan of a large bank (its batches' number) is kept with the import, so that going on cuts it as the
        // first run did even after the parameter was changed.
        String token = sponsorToken(newSponsor(unique("s-ff11-bytes")));
        Map<String, Object> started = run(PackageImportProcesses.START, token, body("packageHash", HASH_A,
            "formatVersion", 2, "mode", "FULL", "batchSize", 200, "batchBytes", 3_000_000, "stepsTotal", 5));
        assertThat(started).containsEntry("batchSize", 200).containsEntry("batchBytes", 3_000_000)
            .containsEntry("resumed", false);
        assertThat(record(started.get("importId"))).containsEntry("batch_bytes", new java.math.BigDecimal("3000000"));

        try {
            setParam(com.jabiz.quizbuks.setup.QbParams.CONTENT_IMPORT_BATCH_BYTES, "70000");
            setParam(com.jabiz.quizbuks.setup.QbParams.CONTENT_IMPORT_BATCH, "3");
            // Going on answers what the import started with, whatever the console now plans or the parameters now say.
            Map<String, Object> resumed = run(PackageImportProcesses.START, token, body("packageHash", HASH_A,
                "formatVersion", 2, "mode", "FULL", "batchSize", 3, "batchBytes", 70_000, "stepsTotal", 9));
            assertThat(resumed).containsEntry("resumed", true).containsEntry("batchSize", 200)
                .containsEntry("batchBytes", 3_000_000).containsEntry("stepsTotal", 9);
            assertThat(record(started.get("importId"))).containsEntry("batch_bytes", new java.math.BigDecimal("3000000"));
        } finally {
            setParam(com.jabiz.quizbuks.setup.QbParams.CONTENT_IMPORT_BATCH_BYTES, "3145728");
            setParam(com.jabiz.quizbuks.setup.QbParams.CONTENT_IMPORT_BATCH, "200");
        }

        // An import that started without them (older console, older record) goes on without error and without bytes.
        String oldToken = sponsorToken(newSponsor(unique("s-ff11-old")));
        Object oldId = start(oldToken, HASH_B, "FULL", 4).get("importId");
        assertThat(record(oldId)).containsEntry("batch_bytes", null);
        Map<String, Object> goneOn = run(PackageImportProcesses.START, oldToken, body("packageHash", HASH_B,
            "formatVersion", 2, "mode", "FULL", "batchSize", 2, "batchBytes", 3_000_000, "stepsTotal", 4));
        assertThat(goneOn).containsEntry("resumed", true).containsEntry("batchSize", 2)
            .containsEntry("batchBytes", null);

        // The field takes the technical limits only.
        assertThat(codes(refused(PackageImportProcesses.START, sponsorToken(newSponsor(unique("s-ff11-range"))),
            body("packageHash", HASH_A, "formatVersion", 2, "mode", "FULL", "batchSize", 2, "batchBytes", 3_500_001,
                "stepsTotal", 1), 400))).isNotEmpty();
    }

    @Test
    void recordsPastTheirRetentionAreDeleted() {
        String old = sponsorToken(newSponsor(unique("s-fc4-old")));
        String fresh = sponsorToken(newSponsor(unique("s-fc4-fresh")));
        Object oldId = start(old, HASH_A, "FULL", 1).get("importId");
        Object freshId = start(fresh, HASH_A, "FULL", 1).get("importId");
        execute("UPDATE qb_package_import SET updated_at = ?::timestamptz WHERE import_id = ?",
            clock.instant().minus(Duration.ofDays(91)).toString(), String.valueOf(oldId));
        assertThat(jobRunner.run(expireJob, clock.instant())).isEqualTo(JobRunner.Outcome.SUCCEEDED);
        assertThat(query("SELECT 1 FROM qb_package_import WHERE import_id = ?", String.valueOf(oldId))).isEmpty();
        assertThat(query("SELECT 1 FROM qb_package_import WHERE import_id = ?", String.valueOf(freshId))).hasSize(1);
    }
}
