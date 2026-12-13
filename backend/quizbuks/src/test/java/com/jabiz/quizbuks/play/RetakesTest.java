package com.jabiz.quizbuks.play;

import static org.assertj.core.api.Assertions.assertThat;

import com.jabiz.quizbuks.content.QbContent;
import com.jabiz.quizbuks.publishing.PublisherKind;
import com.jabiz.quizbuks.publishing.RewardMethod;
import java.math.BigDecimal;
import org.junit.jupiter.api.Test;

/** Q126: which publications a Taker may try again after a fail. */
class RetakesTest {

    private static final String OFFICIAL = "0190a0b0-0000-7000-8000-000000000001";

    private static Retakes.Card official() {
        return new Retakes.Card(PublisherKind.SPONSOR, OFFICIAL, BigDecimal.ZERO, RewardMethod.PLATFORM,
            BigDecimal.ZERO, QbContent.KIND_QUIZ, false);
    }

    @Test
    void theOfficialSponsorsQuizWithoutAnyRewardMayBeTriedAgain() {
        assertThat(Retakes.retakeable(official(), OFFICIAL, false)).isTrue();
    }

    @Test
    void anyRewardKeepsItToOneAttempt() {
        Retakes.Card card = official();
        assertThat(Retakes.retakeable(new Retakes.Card(card.publisherKind(), card.publisherId(), BigDecimal.TEN,
            card.rewardMethod(), card.entryFee(), card.kind(), false), OFFICIAL, false)).isFalse();
        for (String method : new String[] {RewardMethod.SPONSOR_CASH, RewardMethod.OFFLINE_REDEEM,
            RewardMethod.DIGITAL_PRIZE, RewardMethod.CHANNEL}) {
            assertThat(Retakes.retakeable(new Retakes.Card(card.publisherKind(), card.publisherId(), BigDecimal.ZERO,
                method, card.entryFee(), card.kind(), false), OFFICIAL, false)).as(method).isFalse();
        }
    }

    @Test
    void anEntryFeeASurveyOrAChallengeKeepsItToOneAttempt() {
        Retakes.Card card = official();
        assertThat(Retakes.retakeable(new Retakes.Card(card.publisherKind(), card.publisherId(), card.maxReward(),
            card.rewardMethod(), BigDecimal.ONE, card.kind(), false), OFFICIAL, false)).isFalse();
        assertThat(Retakes.retakeable(new Retakes.Card(card.publisherKind(), card.publisherId(), card.maxReward(),
            card.rewardMethod(), card.entryFee(), QbContent.KIND_SURVEY, false), OFFICIAL, false)).isFalse();
        assertThat(Retakes.retakeable(new Retakes.Card(card.publisherKind(), card.publisherId(), card.maxReward(),
            card.rewardMethod(), card.entryFee(), card.kind(), true), OFFICIAL, false)).isFalse();
        // A referral policy rewards the friend who referred the pass: a reward too.
        assertThat(Retakes.retakeable(new Retakes.Card(card.publisherKind(), card.publisherId(), card.maxReward(),
            card.rewardMethod(), card.entryFee(), card.kind(), false, true), OFFICIAL, false)).isFalse();
    }

    @Test
    void anotherSponsorsOrWithoutTheParameterOneAttempt() {
        assertThat(Retakes.retakeable(official(), "0190a0b0-0000-7000-8000-000000000002", false)).isFalse();
        assertThat(Retakes.retakeable(official(), null, false)).isFalse();
        Retakes.Card card = official();
        assertThat(Retakes.retakeable(new Retakes.Card(PublisherKind.SHOPIFY_SHOP, OFFICIAL, card.maxReward(),
            card.rewardMethod(), card.entryFee(), card.kind(), false), OFFICIAL, false)).isFalse();
    }

    @Test
    void theGateQuizAlwaysMayBeTriedAgain() {
        Retakes.Card card = official();
        assertThat(Retakes.retakeable(new Retakes.Card(card.publisherKind(), card.publisherId(), card.maxReward(),
            card.rewardMethod(), card.entryFee(), card.kind(), false), null, true)).isTrue();
    }

    @Test
    void aFailIsProvisionalOnlyWhileItMayBeReplaced() {
        assertThat(Retakes.provisionalFail(true, false, 1)).isTrue();
        assertThat(Retakes.provisionalFail(true, true, 1)).isFalse();
        assertThat(Retakes.provisionalFail(false, false, 1)).isFalse();
        assertThat(Retakes.provisionalFail(true, false, null)).isFalse();
    }
}
