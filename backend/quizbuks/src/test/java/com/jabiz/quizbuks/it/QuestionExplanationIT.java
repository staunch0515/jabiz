package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.content.QuizSnapshot;
import com.jabiz.quizbuks.content.QuizSnapshots;
import com.jabiz.quizbuks.play.AttemptResults;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Q119b (docs/quizbuks/plans/impl/Q119b.md §2): a question's explanation is saved with the question (none leaves it,
 * empty clears it), frozen with the version, never in what a Taker reads while answering, and given with each question
 * of a finished attempt's result.
 */
class QuestionExplanationIT extends PlayItSupport {

    private final JsonMapper json = JsonMapper.builder().build();

    @Test
    @SuppressWarnings("unchecked")
    void theExplanationIsSavedVersionedAndShownOnlyOnceFinished() {
        String sponsor = newSponsor("s-explain");
        credit(sponsor, 1_000);
        String token = sponsorToken(sponsor);
        String quizId = newQuiz(token, "Explained");
        run("QB_QUIZ_SAVE", token, body("quizId", quizId, "title", "Explained", "timeLimitSec", 300,
            "shuffleQuestions", false));
        String first = String.valueOf(run("QB_QUESTION_SAVE", token, body("quizId", quizId, "stem",
            "Capital of France?", "points", 2, "explanation", "Paris has been the **capital** since Hugues Capet.",
            "options", List.of(body("text", "Paris", "correct", true), body("text", "Lyon")))).get("itemId"));
        run("QB_QUESTION_SAVE", token, body("quizId", quizId, "stem", "Capital of Japan?", "points", 3,
            "options", List.of(body("text", "Tokyo", "correct", true), body("text", "Osaka"))));
        assertThat(explanationOf(first)).isEqualTo("Paris has been the **capital** since Hugues Capet.");

        // Saved again without it: left as it was. Too long: refused at its field.
        run("QB_QUESTION_SAVE", token, body("quizId", quizId, "questionId", first, "stem", "Capital of France?",
            "points", 2));
        assertThat(explanationOf(first)).isEqualTo("Paris has been the **capital** since Hugues Capet.");
        assertThat(json.writeValueAsString(refused("QB_QUESTION_SAVE", token, body("quizId", quizId, "questionId",
            first, "stem", "Capital of France?", "points", 2, "explanation", "x".repeat(2_001)), 400)))
            .contains("explanation");

        String versionId = (String) run("QB_QUIZ_PUBLISH_VERSION", token, body("quizId", quizId)).get("versionId");
        QuizSnapshot snapshot = QuizSnapshots.fromJson((String) query(
            "SELECT content FROM qb_quiz_version_version WHERE version_id = ?::uuid", versionId).getFirst()
            .get("content"));
        assertThat(snapshot.questions()).extracting(QuizSnapshot.Question::explanation)
            .containsExactly("Paris has been the **capital** since Hugues Capet.", null);

        Instant now = clock.instant();
        Map<String, Object> save = complete(versionId, "Explained", now, now.plus(Duration.ofDays(7)));
        save.put("maxWinners", 1000);
        String publicationId = (String) run("QB_PUBLICATION_SAVE", token, save).get("publicationId");
        run("QB_PUBLICATION_SUBMIT", token, body("publicationId", publicationId));

        String taker = taker(u1());
        Map<String, Object> started = start(taker, publicationId);
        String attemptId = (String) started.get("attemptId");
        // While answering: not in the questions, not in the result read early.
        assertThat(json.writeValueAsString(started)).doesNotContain("explanation").doesNotContain("Capet");
        Map<String, Object> early = run(AttemptResults.RESULT, taker, body("attemptId", attemptId));
        assertThat(json.writeValueAsString(early)).doesNotContain("Capet");

        Map<String, Object> submitted = submit(taker, attemptId, answers(false, true));
        assertThat(json.writeValueAsString(submitted)).doesNotContain("Capet");
        Map<String, Object> result = run(AttemptResults.RESULT, taker, body("attemptId", attemptId));
        List<Map<String, Object>> rows = (List<Map<String, Object>>) result.get("result");
        assertThat(rows).extracting(row -> row.get("explanation"))
            .containsExactly("Paris has been the **capital** since Hugues Capet.", null);

        // Cleared with an empty one; the version keeps what it froze.
        run("QB_QUESTION_SAVE", token, body("quizId", quizId, "questionId", first, "stem", "Capital of France?",
            "points", 2, "explanation", ""));
        assertThat(explanationOf(first)).isNull();
        assertThat(rows(run(AttemptResults.RESULT, taker, body("attemptId", attemptId)))).first()
            .satisfies(row -> assertThat(row.get("explanation")).isEqualTo("Paris has been the **capital** since Hugues Capet."));
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> rows(Map<String, Object> result) {
        return (List<Map<String, Object>>) result.get("result");
    }

    private String explanationOf(String questionId) {
        return (String) query("SELECT explanation FROM qb_question_version WHERE question_id = ?::uuid "
            + "ORDER BY version_no DESC LIMIT 1", questionId).getFirst().get("explanation");
    }
}
