package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.content.ContentCodes;
import com.jabiz.quizbuks.content.QuestionGroups;
import com.jabiz.quizbuks.publishing.PublishingCodes;
import com.jabiz.quizbuks.setup.QbParams;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * QB0 (docs/quizbuks/plans/impl/QB-QUESTION-BANK.md): a quiz's question groups - kept with each version, at most the
 * parameter's number, each question in one or none - the bank's filters and batch moves, the AI's questions to be
 * checked before a version (AiQuestionsIT), and a publication drawing each group's count from its own questions.
 */
class QuestionGroupsIT extends PlayItSupport {

    private String fivePoints(String token, String quizId, String stem) {
        return (String) run("QB_QUESTION_SAVE", token, body("quizId", quizId, "stem", stem, "points", 5, "options",
            List.of(body("text", "right", "correct", true), body("text", "wrong")))).get("itemId");
    }

    private String group(String token, String quizId, String name) {
        return (String) run("QB_QUESTION_GROUP_CREATE", token, body("quizId", quizId, "name", name)).get("itemId");
    }

    private List<Map<String, Object>> groups(String token, String quizId) {
        return items("qb.sponsor.quiz-question-groups", token, body("params", Map.of("quizId", quizId)));
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> bank(String token, String quizId, Map<String, Object> filters) {
        Map<String, Object> params = new HashMap<>(filters);
        params.put("quizId", quizId);
        return (List<Map<String, Object>>) template("qb.sponsor.quiz-questions", token,
            body("params", params, "limit", 100)).get("items");
    }

    private static int number(Object value) {
        return ((Number) value).intValue();
    }

    @Test
    void groupsAreCreatedRenamedReorderedAndDeletedTheirQuestionsBecomingUngrouped() {
        String token = sponsorToken(newSponsor("s-groups"));
        String quizId = newQuiz(token, "Tea");
        List<String> ids = new ArrayList<>();
        for (int i = 1; i <= 5; i++) {
            ids.add(fivePoints(token, quizId, "Tea " + i));
        }
        String making = group(token, quizId, "制茶工艺");
        String brewing = group(token, quizId, "冲泡与品鉴");
        // Rule 3: one name, not another group's.
        assertThat(codes(refused("QB_QUESTION_GROUP_CREATE", token, body("quizId", quizId, "name", "制茶工艺"), 422)))
            .containsExactly(ContentCodes.GROUP_NAME_TAKEN);
        assertThat(codes(refused("QB_QUESTION_GROUP_CREATE", token, body("quizId", quizId, "name", " "), 422)))
            .containsExactly(ContentCodes.GROUP_NAME_BLANK);

        // Rule 1: a batch move puts each question in one group.
        run("QB_QUESTION_GROUP_SET", token, body("quizId", quizId, "questionIds", ids.subList(0, 3), "groupId",
            making));
        run("QB_QUESTION_GROUP_SET", token, body("quizId", quizId, "questionIds", ids.subList(2, 4), "groupId",
            brewing));
        assertThat(groups(token, quizId)).extracting(row -> row.get("groupId"), row -> number(row.get("questionCount")))
            .containsExactly(org.assertj.core.groups.Tuple.tuple(making, 2), org.assertj.core.groups.Tuple.tuple(
                brewing, 2), org.assertj.core.groups.Tuple.tuple(QuestionGroups.UNGROUPED, 1));
        assertThat(bank(token, quizId, Map.of("groupId", making))).extracting(row -> row.get("questionId"))
            .containsExactly(ids.get(0), ids.get(1));
        assertThat(bank(token, quizId, Map.of("groupId", QuestionGroups.UNGROUPED)))
            .extracting(row -> row.get("questionId")).containsExactly(ids.get(4));
        assertThat(bank(token, quizId, Map.of("no", 3)).getFirst()).containsEntry("groupId", brewing)
            .containsEntry("groupName", "冲泡与品鉴").containsEntry("aiUnconfirmed", false);
        assertThat(codes(refused("QB_QUESTION_GROUP_SET", token, body("quizId", quizId, "questionIds", ids,
            "groupId", "no-such-group"), 422))).containsExactly(ContentCodes.GROUP_UNKNOWN);

        run("QB_QUESTION_GROUP_RENAME", token, body("quizId", quizId, "groupId", brewing, "name", "冲泡"));
        run("QB_QUESTION_GROUP_REORDER", token, body("quizId", quizId, "groupIds", List.of(brewing, making)));
        assertThat(groups(token, quizId)).extracting(row -> row.get("name")).containsExactly("冲泡", "制茶工艺", null);
        // Rule 5: deleting a group moves its questions to the ungrouped.
        run("QB_QUESTION_GROUP_DELETE", token, body("quizId", quizId, "groupId", brewing));
        assertThat(groups(token, quizId)).extracting(row -> row.get("groupId"), row -> number(row.get("questionCount")))
            .containsExactly(org.assertj.core.groups.Tuple.tuple(making, 2), org.assertj.core.groups.Tuple.tuple(
                QuestionGroups.UNGROUPED, 3));
        Map<String, Object> summary = items("qb.sponsor.quiz-question-summary", token,
            body("params", Map.of("quizId", quizId))).getFirst();
        assertThat(number(summary.get("groupCount"))).isEqualTo(1);
        assertThat(number(summary.get("ungroupedCount"))).isEqualTo(3);

        // Groups are the sponsor's own: another sees none.
        assertThat(groups(sponsorToken(newSponsor("s-groups-other")), quizId)).isEmpty();
    }

    @Test
    void aQuizHasAtMostTheParametersGroups() {
        String token = sponsorToken(newSponsor("s-groups-max"));
        String quizId = newQuiz(token, "Max");
        try {
            setParam(QbParams.CONTENT_MAX_GROUPS, "2");
            assertThat(items("qb.sponsor.quiz-limits", token, body()).getFirst()).containsEntry("groups", 2);
            group(token, quizId, "A");
            group(token, quizId, "B");
            assertThat(codes(refused("QB_QUESTION_GROUP_CREATE", token, body("quizId", quizId, "name", "C"), 422)))
                .containsExactly(ContentCodes.GROUP_TOO_MANY);
        } finally {
            setParam(QbParams.CONTENT_MAX_GROUPS, "50");
        }
    }

    @Test
    void theBankIsFilteredByKindPointsExplanationAndText() {
        String token = sponsorToken(newSponsor("s-groups-filter"));
        String quizId = newQuiz(token, "Filters");
        String plain = fivePoints(token, quizId, "White tea");
        String explained = (String) run("QB_QUESTION_SAVE", token, body("quizId", quizId, "stem", "Green", "points", 3,
            "explanation", "About white tea.", "options", List.of(body("text", "a", "correct", true),
                body("text", "b", "correct", true)))).get("itemId");
        String unmarked = (String) run("QB_QUESTION_SAVE", token, body("quizId", quizId, "stem", "Black", "options",
            List.of(body("text", "white", "correct", false), body("text", "b")))).get("itemId");
        // QB6: the text is found in the question, an option or the explanation.
        assertThat(bank(token, quizId, Map.of("q", "white"))).extracting(row -> row.get("questionId"))
            .containsExactly(plain, explained, unmarked);
        assertThat(bank(token, quizId, Map.of("points", 3))).extracting(row -> row.get("questionId"))
            .containsExactly(explained);
        assertThat(bank(token, quizId, Map.of("unexplained", true))).extracting(row -> row.get("questionId"))
            .containsExactly(plain, unmarked);
        assertThat(bank(token, quizId, Map.of("unmarked", true))).extracting(row -> row.get("questionId"))
            .containsExactly(unmarked);
        run("QB_QUIZ_LANGUAGES_SET", token, body("quizId", quizId, "languages", List.of("ja")));
        assertThat(bank(token, quizId, Map.of("untranslated", "ja"))).hasSize(3);
        // QB2: the translation is opened for one group, or the ungrouped.
        String groupId = (String) run("QB_QUESTION_GROUP_CREATE", token, body("quizId", quizId, "name", "Teas"))
            .get("itemId");
        run("QB_QUESTION_GROUP_SET", token, body("quizId", quizId, "groupId", groupId, "questionIds",
            List.of(explained)));
        assertThat(items("qb.sponsor.quiz-translations", token, body("params", Map.of("quizId", quizId,
            "language", "ja", "groupId", groupId)))).extracting(row -> row.get("questionId")).containsExactly(explained);
        assertThat(items("qb.sponsor.quiz-translations", token, body("params", Map.of("quizId", quizId,
            "language", "ja", "groupId", "UNGROUPED")))).extracting(row -> row.get("questionId"))
            .containsExactly(plain, unmarked);
    }

    /** QB0 (quiz file version 5): an imported file brings its groups, each question's and the AI's marks. */
    @Test
    @SuppressWarnings("unchecked")
    void anImportedFileKeepsItsGroupsAndTheAisMarks() {
        String token = sponsorToken(newSponsor("s-groups-file"));
        String teas = "0b4a6c1e-3f2d-4a5b-8c7d-9e0f1a2b3c4d";
        Map<String, Object> document = PackageFixtures.bank("Grouped bank", 3, 2, 7L);
        document.put("formatVersion", 5);
        document.put("groups", List.of(body("id", teas, "name", "Teas")));
        List<Map<String, Object>> questions = (List<Map<String, Object>>) document.get("questions");
        questions.get(0).put("group", teas);
        questions.get(2).put("aiUnconfirmed", true);
        String quizId = (String) run("QB_QUIZ_IMPORT", token, body("document", document)).get("quizId");
        assertThat(groups(token, quizId)).extracting(row -> row.get("groupId"), row -> row.get("name"))
            .startsWith(org.assertj.core.groups.Tuple.tuple(teas, "Teas"));
        assertThat(bank(token, quizId, Map.of("groupId", teas))).hasSize(1);
        assertThat(bank(token, quizId, Map.of("aiUnconfirmed", true))).hasSize(1);
    }

    /** Rule 2: groups are kept with the version; a version without groups is the text it was before QB. */
    @Test
    void aVersionKeepsTheGroupsAndAPublicationDrawsEachGroupsCountFromIt() {
        String sponsor = newSponsor("s-groups-draw");
        credit(sponsor, 10_000);
        String token = sponsorToken(sponsor);
        String quizId = newQuiz(token, "Draw");
        run("QB_QUIZ_SAVE", token, body("quizId", quizId, "title", "Draw", "timeLimitSec", 300));
        List<String> ids = new ArrayList<>();
        for (int i = 1; i <= 6; i++) {
            ids.add(fivePoints(token, quizId, "Q" + i));
        }
        String a = group(token, quizId, "A");
        String b = group(token, quizId, "B");
        run("QB_QUESTION_GROUP_SET", token, body("quizId", quizId, "questionIds", ids.subList(0, 3), "groupId", a));
        run("QB_QUESTION_GROUP_SET", token, body("quizId", quizId, "questionIds", ids.subList(3, 5), "groupId", b));
        String versionId = (String) run("QB_QUIZ_PUBLISH_VERSION", token, body("quizId", quizId)).get("versionId");
        assertThat(items("qb.sponsor.publication-version-groups", token, body("params", Map.of("versionId",
            versionId)))).extracting(row -> row.get("groupId"), row -> number(row.get("questionCount")))
            .containsExactly(org.assertj.core.groups.Tuple.tuple(a, 3), org.assertj.core.groups.Tuple.tuple(b, 2),
                org.assertj.core.groups.Tuple.tuple(QuestionGroups.UNGROUPED, 1));
        // The draft changes afterwards; the version does not.
        run("QB_QUESTION_GROUP_DELETE", token, body("quizId", quizId, "groupId", b));
        assertThat(items("qb.sponsor.publication-version-groups", token, body("params", Map.of("versionId",
            versionId)))).hasSize(3);

        Instant now = clock.instant();
        Map<String, Object> save = complete(versionId, "By group", now, now.plus(Duration.ofDays(7)));
        save.put("regions", List.of("GLOBAL"));
        save.put("maxWinners", 1000);
        save.put("passScore", 5);
        save.put("tiers", List.of(body("fromScore", 0, "toScore", 4, "reward", 0),
            body("fromScore", 5, "toScore", 15, "reward", 10)));
        // Rule 6: never by group and by difficulty at once.
        Map<String, Object> both = new HashMap<>(save);
        both.put("pickByGroup", Map.of(a, 1));
        both.put("pickByDifficulty", Map.of("EASY", 1));
        assertThat(String.valueOf(run("QB_PUBLICATION_SAVE", token, both).get("problems")))
            .contains(PublishingCodes.PICK_GROUP_AND_DIFFICULTY);
        // Rule 7: a group gives no more than it has.
        Map<String, Object> tooMany = new HashMap<>(save);
        tooMany.put("pickByGroup", Map.of(b, 3));
        assertThat(String.valueOf(run("QB_PUBLICATION_SAVE", token, tooMany).get("problems")))
            .contains(PublishingCodes.PICK_GROUP_SHORT);

        Map<String, Integer> quotas = new LinkedHashMap<>();
        quotas.put(a, 2);
        quotas.put(QuestionGroups.UNGROUPED, 1);
        save.put("pickByGroup", quotas);
        Map<String, Object> saved = run("QB_PUBLICATION_SAVE", token, save);
        // Rule 7: the total is the pick, every question the same points: 3 questions, 15 points.
        assertThat(saved).containsEntry("problems", List.of()).containsEntry("fullScore", 15);
        String publicationId = (String) saved.get("publicationId");
        assertThat(items("qb.sponsor.quiz-group-draws", token, body("params", Map.of("quizId", quizId))).stream()
            .filter(row -> publicationId.equals(row.get("publicationId"))).toList())
            .extracting(row -> row.get("groupId"), row -> number(row.get("count")))
            .containsExactlyInAnyOrder(org.assertj.core.groups.Tuple.tuple(a, 2),
                org.assertj.core.groups.Tuple.tuple(QuestionGroups.UNGROUPED, 1));
        Map<String, Object> submitted = run("QB_PUBLICATION_SUBMIT", token, body("publicationId", publicationId));
        assertThat(submitted.get("status")).as("submitted " + submitted).isIn("LIVE", "SCHEDULED");

        for (int i = 0; i < 4; i++) {
            String taker = taker(newTaker("t-groups-draw-" + i, "JP"));
            Map<String, Object> started = start(taker, publicationId);
            Object json = query("SELECT question_set FROM qb_attempt WHERE attempt_id = ?", started.get("attemptId"))
                .getFirst().get("question_set");
            List<Integer> set = com.jabiz.quizbuks.play.QuestionPick.fromJson(json);
            // Two of A's (1..3) and the one ungrouped (6); none of B's.
            assertThat(set).hasSize(3);
            assertThat(set.stream().filter(no -> no <= 3)).hasSize(2);
            assertThat(set).contains(6).doesNotContain(4, 5);
        }
    }
}
