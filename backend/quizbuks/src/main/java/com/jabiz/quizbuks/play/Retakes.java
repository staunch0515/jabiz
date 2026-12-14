package com.jabiz.quizbuks.play;

import com.jabiz.process.ProcessContext;
import com.jabiz.quizbuks.content.QbContent;
import com.jabiz.quizbuks.publishing.PublisherKind;
import com.jabiz.quizbuks.publishing.RewardMethod;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.runtime.EntityInstance;
import java.math.BigDecimal;

/**
 * Q126 (the requester's decisions of 2026-12-13, operations.md §7.67): which publications a Taker may try again after a
 * fail. A publication with a reward of any kind stays one attempt per Taker; the official Sponsor's knowledge quizzes
 * that give nothing ({@value QbParams#ACHIEVEMENT_OFFICIAL_OWNER} publishes them, no reward, no entry fee) and the gate
 * quiz of becoming a Sponsor (Q124, {@link SponsorGate}) may be tried until passed.
 *
 * <p>Decided once, when an attempt starts, and kept on it: such an attempt carries a {@code round} (every other has
 * none). Its finish without a pass is <em>provisional</em> ({@link #provisionalFail}): the Taker is told how many
 * questions were right and nothing else (neither the correct answers nor the explanations, not even in the stored
 * result, which the Taker's own dataset returns), it counts in no record, achievement or pass count, and the next round
 * replaces it (the row is deleted under the start lock, so the publication stays one attempt per Taker: the unique
 * constraint). The attempt that passes is final.
 */
public final class Retakes {

    /** What decides it, all frozen on the card when the publication went on. */
    public record Card(String publisherKind, String publisherId, BigDecimal maxReward, String rewardMethod,
        BigDecimal entryFee, String kind, boolean forSponsors, boolean referral) {

        /** Without a referral policy. */
        public Card(String publisherKind, String publisherId, BigDecimal maxReward, String rewardMethod,
            BigDecimal entryFee, String kind, boolean forSponsors) {
            this(publisherKind, publisherId, maxReward, rewardMethod, entryFee, kind, forSponsors, false);
        }

        static Card of(EntityInstance card) {
            Object maxReward = card.get("maxReward");
            Object entryFee = card.get("entryFee");
            Object method = card.get("rewardMethod");
            Object publisherId = card.get("publisherId");
            Object kind = card.get("kind");
            return new Card(String.valueOf((Object) card.get("publisherKind")),
                publisherId == null ? null : publisherId.toString(),
                maxReward == null ? null : PlaySteps.money(maxReward), method == null ? null : method.toString(),
                entryFee == null ? BigDecimal.ZERO : PlaySteps.money(entryFee), kind == null ? null : kind.toString(),
                Boolean.TRUE.equals(card.get("forSponsors")), card.get("referral") != null
                    && !String.valueOf((Object) card.get("referral")).isBlank());
        }
    }

    private Retakes() {}

    /**
     * Whether a fail of the publication may be tried again: the gate quiz, or a quiz the official Sponsor publishes
     * with no reward of any kind (the highest reward 0 on the platform's method: the others give a prize or cash
     * whatever the tiers say), no referral policy (it rewards the friend who referred a pass), no entry fee, for
     * Takers.
     *
     * @param officialOwner the official Sponsor's user id; null while the parameter is unset (no such quiz then)
     * @param gate          whether the publication is the gate quiz of becoming a Sponsor
     */
    public static boolean retakeable(Card card, String officialOwner, boolean gate) {
        if (gate) {
            return true;
        }
        return card != null && officialOwner != null && !officialOwner.isBlank()
            && PublisherKind.SPONSOR.equals(card.publisherKind())
            && officialOwner.strip().equalsIgnoreCase(card.publisherId())
            && card.maxReward() != null && card.maxReward().signum() == 0
            && (card.rewardMethod() == null || RewardMethod.PLATFORM.equals(card.rewardMethod()))
            && (card.entryFee() == null || card.entryFee().signum() == 0)
            && !card.referral() && QbContent.KIND_QUIZ.equals(card.kind()) && !card.forSponsors();
    }

    /** Whether a start of {@code card} begins attempts that may be retaken, by the parameters the start read. */
    static boolean retakeable(ProcessContext ctx, EntityInstance card, Object publicationId) {
        return card != null && retakeable(Card.of(card),
            ScholarGate.paramValue(ctx, QbParams.ACHIEVEMENT_OFFICIAL_OWNER), SponsorGate.is(ctx, publicationId));
    }

    /**
     * Whether the next round may start now: the card takes new attempts (live and within its time, as the start checks
     * it). A fail of a publication that has ended or paused keeps its count only; 再挑战 is not offered.
     */
    static boolean open(EntityInstance card, java.time.Instant now) {
        return card != null && com.jabiz.quizbuks.publishing.PublicationRules.acceptsNewAttempts(
            card.get("status") == null ? null : String.valueOf((Object) card.get("status")),
            PlaySteps.instant(card.get("startAt")), PlaySteps.instant(card.get("endAt")), now);
    }

    /** Whether a finished attempt is a fail the next round may replace: it carries a round and did not pass. */
    public static boolean provisionalFail(boolean finished, boolean passed, Object round) {
        return finished && !passed && round != null;
    }

    /** {@link #provisionalFail} of a stored attempt. */
    public static boolean provisionalFail(EntityInstance attempt) {
        return attempt != null && provisionalFail(AttemptStatus.finished(attempt.get("status")),
            Boolean.TRUE.equals(attempt.get("passed")) || "true".equals(String.valueOf((Object) attempt.get("passed"))),
            attempt.get("round"));
    }

    /**
     * How many of the questions were right: those that earned points, which for a multiple choice means all of it
     * right (as the publication's statistics count them, qb.system.analytics-attempts).
     */
    static int rightCount(Scoring.Result result) {
        int count = 0;
        for (Scoring.QuestionResult question : result.questions()) {
            if (question.earned() > 0) {
                count++;
            }
        }
        return count;
    }
}
