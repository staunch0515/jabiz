package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.achievement.AchievementCodes;
import com.jabiz.quizbuks.achievement.AchievementProcesses;
import com.jabiz.quizbuks.achievement.AchievementRecords;
import com.jabiz.quizbuks.achievement.AchievementRevocations;
import com.jabiz.quizbuks.tree.TreeLights;
import com.jabiz.runtime.test.TestTokens;
import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/** Q118d-2 (B, C): revoking an achievement someone got takes another member's approval and bars it for good. */
class AchievementRevocationIT extends NodeCertificateItSupport {

    private String ruled(String token, String name) {
        Map<String, Object> input = new LinkedHashMap<>();
        input.put("name", Map.of("en", name));
        input.put("recordRule", Map.of("finished", 1));
        return (String) run(AchievementProcesses.SAVE, token, input).get("achievementId");
    }

    private AchievementRecords.EvaluateOutput evaluate(String taker) {
        return (AchievementRecords.EvaluateOutput) systemRun(AchievementRecords.EVALUATE,
            body("subjectKind", "USER", "subjectId", taker));
    }

    private static String awardId(String taker, String achievementId) {
        List<Map<String, Object>> rows = query("SELECT award_id FROM qb_achievement_award_version "
            + "WHERE subject_kind = 'USER' AND subject_id = ? AND achievement_id = ? ORDER BY awarded_at", taker,
            achievementId);
        return String.valueOf(rows.getLast().get("award_id"));
    }

    private String reader() {
        return TestTokens.bearer(tokens, verifiedUser(unique("q118d2-reader")), QbPermissions.TREES_READ);
    }

    private List<Object> messageKinds(String userId) {
        return query("SELECT kind FROM qb_message WHERE recipient_id = ? ORDER BY created_at", userId).stream()
            .map(row -> row.get("kind")).toList();
    }

    /** A Sponsor with a rule "one answer finished", and a Taker who got it, with its certificate. */
    private record Got(String owner, String achievementId, String taker, String awardId) {}

    private Got got(String label) {
        String owner = newSponsor(unique("s-q118d2-" + label));
        credit(owner, 10_000);
        String achievementId = ruled(sponsorToken(owner), "Once " + label);
        String taker = newTaker(unique("t-q118d2-" + label), "JP");
        play(taker, livePublication(owner, unique("Q118d-2 " + label)), true, false);
        assertThat(evaluate(taker).recordAwards()).containsExactly(achievementId);
        deliverEvents();
        return new Got(owner, achievementId, taker, awardId(taker, achievementId));
    }

    @Test
    void anApprovedRevocationTakesTheAchievementAndBarsItForGood() {
        Got got = got("revoke");

        // Another operator's member does not find it; a request needs a reason.
        NewOperator other = officialOperator("Q118d-2 other");
        refused(AchievementRevocations.REVOKE, memberSession(other.leadId(), other.operatorId()),
            body("awardId", got.awardId(), "reason", "Wrong"), 404);
        String first = platformOperatorMember();
        refused(AchievementRevocations.REVOKE, first, body("awardId", got.awardId(), "reason", " "), 400);

        Map<String, Object> asked = run(AchievementRevocations.REVOKE, first, body("awardId", got.awardId(),
            "reason", "Answers shared in a group chat"));
        assertThat(asked).containsEntry("status", "REVIEW");
        assertThat(query("SELECT scope_value FROM sys_approval_request_version WHERE request_id = ?::uuid",
            asked.get("approvalRequestId")).getFirst()).containsEntry("scope_value", platformOperator());
        // Nothing is revoked before the approval; one request at a time; the operators' list shows it waiting.
        assertThat(revokedAwards("USER", got.taker())).isEmpty();
        assertThat(codes(refused(AchievementRevocations.REVOKE, first, body("awardId", got.awardId(),
            "reason", "Again"), 422))).containsExactly(AchievementCodes.REVOKE_PENDING);
        assertThat(items("qb.operator.achievement-awards", first, Map.of("params",
            Map.of("subjectId", got.taker()), "limit", 10))).singleElement().satisfies(row -> assertThat(row)
                .containsEntry("requestStatus", "REVIEW").containsEntry("achievementId", got.achievementId()));
        assertThat(items("qb.operator.achievement-awards", memberSession(other.leadId(), other.operatorId()),
            Map.of("params", Map.of("subjectId", got.taker()), "limit", 10))).isEmpty();
        // The one who asked cannot approve it.
        call("APPROVAL_DECIDE", first, body("requestId", asked.get("approvalRequestId"), "decision", "APPROVE"))
            .expectStatus().is4xxClientError();

        decide(platformOperatorMember(), asked.get("approvalRequestId"), "APPROVE", null);
        assertThat(query("SELECT status FROM qb_achievement_revoke_request WHERE request_id = ?",
            asked.get("requestId")).getFirst()).containsEntry("status", "REVOKED");
        Map<String, Object> revocation = only(query("SELECT * FROM qb_achievement_award_revocation_version "
            + "WHERE award_id = ?", got.awardId()));
        assertThat(revocation).containsEntry("kind", "MANUAL").containsEntry("achievement_id", got.achievementId())
            .containsEntry("reason", "Answers shared in a group chat");
        assertThat(TreeLights.held(awards("USER", got.taker()), revokedAwards("USER", got.taker())))
            .doesNotContain(got.achievementId());
        deliverEvents();
        assertThat(messageKinds(got.taker())).contains("ACHIEVEMENT_REVOKED");
        assertThat(items("qb.admin.achievement-awards", reader(), Map.of("params",
            Map.of("subjectId", got.taker()), "limit", 10))).singleElement().satisfies(row -> assertThat(row)
                .containsEntry("revokeKind", "MANUAL"));
        // Its certificate says it was revoked.
        Object key = only(query("SELECT verify_key FROM qb_certificate WHERE award_id = ?", got.awardId()))
            .get("verify_key");
        assertThat(publicItems("qb.public.certificate", "p.key=" + key)).singleElement()
            .satisfies(row -> assertThat(row.get("revokedAt")).isNotNull());
        assertThat(codes(refused(AchievementRevocations.REVOKE, first, body("awardId", got.awardId(),
            "reason", "Again"), 422))).containsExactly(AchievementCodes.ALREADY_REVOKED);

        // Barred: the rule still holds, but the person never gets it again (C: for good).
        play(got.taker(), livePublication(got.owner(), unique("Q118d-2 after")), true, false);
        assertThat(evaluate(got.taker()).recordAwards()).isEmpty();
        assertThat(query("SELECT 1 FROM qb_achievement_award_version WHERE subject_id = ? AND achievement_id = ?",
            got.taker(), got.achievementId())).hasSize(1);
        assertThat(items("qb.app.achievements", taker(got.taker()), Map.of("params", Map.of("held", false),
            "limit", 100))).noneSatisfy(row -> assertThat(row).containsEntry("achievementId", got.achievementId()));
    }

    @Test
    void aRejectedRequestKeepsTheAchievement() {
        Got got = got("keep");
        Map<String, Object> asked = run(AchievementRevocations.REVOKE, platformOperatorMember(),
            body("awardId", got.awardId(), "reason", "Looks odd"));
        decide(platformOperatorMember(), asked.get("approvalRequestId"), "REJECT", "It is fine");
        assertThat(query("SELECT status, reject_reason FROM qb_achievement_revoke_request WHERE request_id = ?",
            asked.get("requestId")).getFirst()).containsEntry("status", "REJECTED")
            .containsEntry("reject_reason", "It is fine");
        assertThat(revokedAwards("USER", got.taker())).isEmpty();
        assertThat(TreeLights.held(awards("USER", got.taker()), revokedAwards("USER", got.taker())))
            .contains(got.achievementId());
        // A new request may be made after one is decided.
        assertThat(run(AchievementRevocations.REVOKE, platformOperatorMember(), body("awardId", got.awardId(),
            "reason", "Looked again"))).containsEntry("status", "REVIEW");
    }
}
