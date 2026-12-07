package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.content.ai.AiCodes;
import com.jabiz.quizbuks.content.ai.AiProcesses;
import com.jabiz.quizbuks.play.SponsorPlay;
import com.jabiz.quizbuks.publishing.PublishingCodes;
import com.jabiz.quizbuks.publishing.RewardMethodProcesses;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.runtime.test.TestTokens;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;

import java.time.Duration;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Q119v (the requester's ruling R1, boards S36–S37): the gates {@code qb.tree.gate.platform-kudos-node},
 * {@code cash-node} and {@code ai-node}. Unset, nothing is held back: the reward methods the default and the Sponsor's
 * own setting give, and AI questions and translations, as before. Set to a node of a platform template Sponsors
 * light, the feature needs that node lit: the save refuses PLATFORM / SPONSOR_CASH and {@code qb.sponsor.reward-methods}
 * leaves them out, the AI requests (and their quotes) are refused with {@value AiCodes#GATE_CLOSED}; lit, all of them
 * let the Sponsor through, and the reward methods list them as unlocked. A class of its own: the gates are system-wide
 * parameters, and {@link RewardMethodGateIT} relies on SPONSOR_CASH not being held back.
 */
class SponsorFeatureGateIT extends TreeItSupport {

    private static List<Object> problemCodes(Map<String, Object> saved) {
        return ((List<?>) saved.get("problems")).stream().map(p -> (Object) ((Map<?, ?>) p).get("code")).toList();
    }

    private Map<String, Object> methods(String sponsor) {
        return items("qb.sponsor.reward-methods", sponsorToken(sponsor), Map.of()).getFirst();
    }

    private List<String> methodList(String sponsor) {
        return List.of(String.valueOf(methods(sponsor).get("methods")).split(","));
    }

    /** Whether a draft with the method is refused for the method alone. */
    private boolean refused(String sponsor, String method) {
        String token = sponsorToken(sponsor);
        Map<String, Object> save = complete(version(token, "Gate quiz"), unique("Gate "), clock.instant(),
            clock.instant().plus(Duration.ofDays(7)));
        save.put("rewardMethod", method);
        var result = client.post().uri("/api/processes/QB_PUBLICATION_SAVE/latest")
            .contentType(MediaType.APPLICATION_JSON).header(HttpHeaders.AUTHORIZATION, token).bodyValue(save)
            .exchange().expectBody(MAP).returnResult();
        Map<String, Object> body = result.getResponseBody();
        if (result.getStatus().value() == 422) {
            return codes(body).contains(PublishingCodes.REWARD_METHOD_NOT_ALLOWED);
        }
        assertThat(result.getStatus().value()).as(String.valueOf(body)).isEqualTo(200);
        @SuppressWarnings("unchecked")
        Map<String, Object> output = (Map<String, Object>) body.get("output");
        return problemCodes(output).contains(PublishingCodes.REWARD_METHOD_NOT_ALLOWED);
    }

    /**
     * The problems of a quote of AI questions (the request's checks, nothing written); none when it answers. AI is not
     * switched on here, so others come with it: only {@value AiCodes#GATE_CLOSED} matters.
     */
    private List<Object> aiProblems(String sponsor) {
        String token = sponsorToken(sponsor);
        String quizId = newQuiz(token, unique("AI gate "));
        run("QB_QUIZ_SAVE", token, body("quizId", quizId, "title", "AI gate", "intro", "About the gate",
            "shuffleQuestions", false));
        var result = client.post().uri("/api/processes/" + AiProcesses.QUOTE + "/latest")
            .contentType(MediaType.APPLICATION_JSON).header(HttpHeaders.AUTHORIZATION, token)
            .bodyValue(body("quizId", quizId, "materialIds", List.of(), "count", 1, "difficulty", "MEDIUM",
                "language", "en"))
            .exchange().expectBody(MAP).returnResult();
        return result.getStatus().value() == 200 ? List.of() : codes(result.getResponseBody());
    }

    private void pass(String sponsor, String publicationId) {
        String token = sponsorToken(sponsor);
        String attemptId = (String) run(SponsorPlay.START, token, body("publicationId", publicationId))
            .get("attemptId");
        Map<String, Object> input = submission(attemptId);
        input.put("answers", shown(attemptId, answers(true, true)));
        assertThat(run(SponsorPlay.SUBMIT, token, input)).containsEntry("passed", true);
        deliverEvents();
    }

    private void name(String key, String value) {
        Map<String, Object> change = run("CONTROL_CHANGE_PROPOSE", proposer(), body("targetEntity", "SysParam",
            "values", Map.of("paramKey", key, "value", value, "valueKind", QbParams.TREE_GATE_KIND),
            "reason", "Q119v gate"));
        run("CONTROL_CHANGE_PUBLISH", financeAdmin(), body("changeId", change.get("changeId")));
    }

    private List<Object> health() {
        return items("qb.admin.tree-health", TestTokens.bearer(tokens, "q119v-health", QbPermissions.TREES_READ),
            Map.of("params", Map.of("at", clock.instant().toString()))).stream().map(row -> row.get("checkCode"))
            .toList();
    }

    @Test
    void unsetTheGatesHoldNothingBackSetTheyNeedTheNodeLitAndLitTheyOpen() {
        Copy copy = copy();
        String challenge = liveBound(copy.operator().leadId(), unique("Q119v gate"), copy.treeId(), copy.start(),
            Map.of("tiers", List.of(body("fromScore", 0, "toScore", 5, "reward", 0))));
        String sponsor = sponsorOf(copy.operator(), "s-q119v-gate");
        String other = sponsorOf(copy.operator(), "s-q119v-other");
        // Both Sponsors are given Kudos and cash by their own setting (whatever the default is here).
        for (String who : List.of(sponsor, other)) {
            run(RewardMethodProcesses.SET, TestTokens.bearer(tokens, "q119v-methods", QbPermissions.ADMIN_REWARD_METHODS),
                body("userId", who, "methods", List.of("PLATFORM", "SPONSOR_CASH")));
        }

        // Unset (absent): open to all, as before.
        assertThat(refused(sponsor, "PLATFORM")).isFalse();
        assertThat(refused(sponsor, "SPONSOR_CASH")).isFalse();
        assertThat(methodList(sponsor)).contains("PLATFORM", "SPONSOR_CASH");
        assertThat(methods(sponsor)).containsEntry("unlocked", "");
        assertThat(aiProblems(sponsor)).doesNotContain(AiCodes.GATE_CLOSED);

        // Set to the template's node, not lit yet: held back from everyone.
        String node = copy.templateId() + "/" + copy.start();
        name(QbParams.TREE_GATE_PLATFORM_KUDOS, node);
        name(QbParams.TREE_GATE_CASH, node);
        name(QbParams.TREE_GATE_AI, node);
        assertThat(refused(sponsor, "PLATFORM")).isTrue();
        assertThat(refused(sponsor, "SPONSOR_CASH")).isTrue();
        assertThat(methodList(sponsor)).doesNotContain("PLATFORM", "SPONSOR_CASH");
        assertThat(aiProblems(sponsor)).contains(AiCodes.GATE_CLOSED);
        assertThat(health()).doesNotContain("GATE_INVALID");

        // Lit in the operator's copy: open to the one who lit it, unlocked; still held back from the other.
        pass(sponsor, challenge);
        assertThat(refused(sponsor, "PLATFORM")).isFalse();
        assertThat(refused(sponsor, "SPONSOR_CASH")).isFalse();
        assertThat(methodList(sponsor)).contains("PLATFORM", "SPONSOR_CASH");
        assertThat(String.valueOf(methods(sponsor).get("unlocked"))).contains("PLATFORM", "SPONSOR_CASH");
        assertThat(aiProblems(sponsor)).doesNotContain(AiCodes.GATE_CLOSED);
        assertThat(refused(other, "SPONSOR_CASH")).isTrue();
        assertThat(aiProblems(other)).contains(AiCodes.GATE_CLOSED);

        // Named wrongly (the copy's node, not the platform's template): held back from everyone, reported.
        name(QbParams.TREE_GATE_CASH, copy.treeId() + "/" + copy.start());
        assertThat(refused(sponsor, "SPONSOR_CASH")).isTrue();
        assertThat(refused(sponsor, "PLATFORM")).isFalse();
        assertThat(health()).contains("GATE_INVALID");
    }
}
