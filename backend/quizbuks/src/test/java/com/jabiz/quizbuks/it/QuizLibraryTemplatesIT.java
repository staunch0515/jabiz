package com.jabiz.quizbuks.it;

import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Q119o (S8, S9, S14): what the quiz library, the editor and the preview read about a quiz - what its draft changed
 * since its version ({@code qb.sponsor.quiz-changes}), the chips' counts ({@code qb.sponsor.quiz-counts}), and its
 * publications and the search by a question's stem ({@code qb.sponsor.quizzes}).
 */
class QuizLibraryTemplatesIT extends PublicationItSupport {

    private static final JsonMapper JSON = JsonMapper.builder().build();

    private String own() {
        return sponsor("sponsor-lib-" + UUID.randomUUID());
    }

    private String saveQuestion(String token, String quizId, String questionId, String stem) {
        Map<String, Object> input = body("quizId", quizId, "stem", stem, "points", 5, "options",
            List.of(body("text", "yes", "correct", true), body("text", "no")));
        if (questionId != null) {
            input.put("questionId", questionId);
        }
        return (String) run("QB_QUESTION_SAVE", token, input).get("itemId");
    }

    private List<Map<String, Object>> changes(String token, List<String> quizIds) {
        return items("qb.sponsor.quiz-changes", token, body("params", Map.of("quizIds", quizIds)));
    }

    private Map<String, Object> changesOf(String token, String quizId) {
        List<Map<String, Object>> rows = changes(token, List.of(quizId));
        assertThat(rows).hasSize(1);
        return rows.getFirst();
    }

    @Test
    void theChangesAreTheDraftsQuestionsWithNoTwinInTheVersion() {
        String token = own();
        String quizId = newQuiz(token, "Changes");
        String first = saveQuestion(token, quizId, null, "One");
        String second = saveQuestion(token, quizId, null, "Two");
        saveQuestion(token, quizId, null, "Three");
        // Without a version: no row.
        assertThat(changes(token, List.of(quizId))).isEmpty();
        run("QB_QUIZ_PUBLISH_VERSION", token, body("quizId", quizId));

        Map<String, Object> none = changesOf(token, quizId);
        assertThat(none).containsEntry("versionLabel", "v1.0").containsEntry("titleChanged", false)
            .containsEntry("headingChanged", false).containsEntry("materialsChanged", false)
            .containsEntry("changedNos", null);
        assertThat(((Number) none.get("removedCount")).intValue()).isZero();

        // The second edited: question 2.
        saveQuestion(token, quizId, second, "Two, edited");
        assertThat(changesOf(token, quizId)).containsEntry("changedNos", "2");
        // A move changes no question: the edited one is still the only one, at its new place.
        run("QB_QUESTION_MOVE", token, body("quizId", quizId, "questionId", second, "beforeQuestionId", first));
        assertThat(changesOf(token, quizId)).containsEntry("changedNos", "1");
        // A question added and one removed.
        saveQuestion(token, quizId, null, "Four");
        run("QB_QUESTION_DELETE", token, body("quizId", quizId, "questionId", first));
        Map<String, Object> more = changesOf(token, quizId);
        assertThat(more).containsEntry("changedNos", "1,3");
        assertThat(((Number) more.get("removedCount")).intValue()).isEqualTo(2);

        // The title, then the introduction.
        run("QB_QUIZ_SAVE", token, body("quizId", quizId, "title", "Changes, renamed", "shuffleQuestions", false));
        assertThat(changesOf(token, quizId)).containsEntry("titleChanged", true).containsEntry("headingChanged", false);
        run("QB_QUIZ_SAVE", token, body("quizId", quizId, "title", "Changes", "intro", "Hello",
            "shuffleQuestions", false));
        assertThat(changesOf(token, quizId)).containsEntry("titleChanged", false).containsEntry("headingChanged", true);

        // Another sponsor reads nothing of it.
        assertThat(changes(own(), List.of(quizId))).isEmpty();
    }

    @Test
    void theChipsCountTheListsFilters() {
        String token = own();
        String versioned = newQuiz(token, "Versioned");
        saveQuestion(token, versioned, null, "One");
        run("QB_QUIZ_PUBLISH_VERSION", token, body("quizId", versioned));
        saveQuestion(token, versioned, null, "Two");
        // A draft never versioned, edited: not "changed since its version".
        String draft = newQuiz(token, "Draft");
        saveQuestion(token, draft, null, "One");

        Map<String, Object> counts = items("qb.sponsor.quiz-counts", token, body()).getFirst();
        assertThat(((Number) counts.get("allCount")).intValue()).isEqualTo(2);
        assertThat(((Number) counts.get("changedCount")).intValue()).isEqualTo(1);
        assertThat(((Number) counts.get("unpublishedCount")).intValue()).isEqualTo(2);
    }

    @Test
    void eachPublicationIsListedInTheOrderMadeAndTheSearchReadsTheStems() {
        String token = sponsorA();
        String title = "Used " + UUID.randomUUID();
        String versionId = version(token, title);
        String quizId = String.valueOf(query("SELECT quiz_id FROM qb_quiz_version_version WHERE version_id = ?::uuid",
            versionId).getFirst().get("quiz_id"));
        draft(token, versionId, "Third issue");
        draft(token, versionId, "Fourth issue");

        Map<String, Object> row = items("qb.sponsor.quizzes", token, body("params", Map.of("q", title))).stream()
            .filter(r -> quizId.equals(r.get("quizId"))).findFirst().orElseThrow();
        JsonNode publications = JSON.readTree(String.valueOf(row.get("publications")));
        assertThat(publications).hasSize(2);
        assertThat(publications.get(0).get("no").asInt()).isEqualTo(1);
        assertThat(publications.get(1).get("no").asInt()).isEqualTo(2);
        assertThat(publications.get(0).get("status").asString()).isEqualTo("DRAFT");
        assertThat(publications.get(0).get("startAt").isNull()).isFalse();
        // Drafts are not submitted: the counts stay those of the submitted ones.
        assertThat(((Number) row.get("publicationCount")).intValue()).isZero();

        // A word of a question's stem finds the quiz.
        assertThat(items("qb.sponsor.quizzes", token, body("params", Map.of("q", "capital of japan"))))
            .extracting(r -> r.get("quizId")).contains(quizId);
        assertThat(items("qb.sponsor.quizzes", token, body("params", Map.of("q", "nowhere at all"))))
            .extracting(r -> r.get("quizId")).doesNotContain(quizId);
    }
}
