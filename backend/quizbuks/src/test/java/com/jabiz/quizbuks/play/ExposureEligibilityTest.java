package com.jabiz.quizbuks.play;

import com.jabiz.runtime.EntityInstance;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Whether the caller's attempt means they answered the publication before its video could have been watched (the
 * requester, 2026-12-28: an exposure of someone who answered already is not counted).
 */
class ExposureEligibilityTest {

    static final Instant NOW = Instant.parse("2026-12-28T10:00:00Z");
    static final int INTERVAL = 60;

    static EntityInstance attempt(String status, Instant submittedAt, Instant deadline, Integer round,
        Boolean passed) {
        Map<String, Object> values = new HashMap<>();
        values.put("status", status);
        values.put("submittedAt", submittedAt);
        values.put("deadline", deadline);
        values.put("round", round == null ? null : BigDecimal.valueOf(round));
        values.put("passed", passed);
        return new EntityInstance("a", QbPlay.ATTEMPT, 1, null, values);
    }

    @Test
    void noAttemptOrOneInProgressIsNoAnswer() {
        assertThat(ExposureEligibility.answered(null, NOW, INTERVAL)).isFalse();
        assertThat(ExposureEligibility.answered(attempt(AttemptStatus.IN_PROGRESS, null, NOW.minusSeconds(600), null,
            null), NOW, INTERVAL)).isFalse();
    }

    @Test
    void anAnswerGivenLongAgoIsOneAndOneWithinTheReportsIntervalIsNot() {
        assertThat(ExposureEligibility.answered(attempt(AttemptStatus.SUBMITTED, NOW.minusSeconds(61),
            NOW.plusSeconds(600), null, true), NOW, INTERVAL)).isTrue();
        assertThat(ExposureEligibility.answered(attempt(AttemptStatus.SUBMITTED, NOW.minusSeconds(60),
            NOW.plusSeconds(600), null, false), NOW, INTERVAL)).isTrue();
        // The watching that led to it arrives with the next batch.
        assertThat(ExposureEligibility.answered(attempt(AttemptStatus.SUBMITTED, NOW.minusSeconds(59),
            NOW.plusSeconds(600), null, true), NOW, INTERVAL)).isFalse();
    }

    @Test
    void anAttemptThatRanOutCountsFromItsDeadline() {
        assertThat(ExposureEligibility.answered(attempt(AttemptStatus.EXPIRED, null, NOW.minusSeconds(600), null,
            null), NOW, INTERVAL)).isTrue();
        assertThat(ExposureEligibility.answered(attempt(AttemptStatus.EXPIRED, null, NOW.minusSeconds(10), null,
            null), NOW, INTERVAL)).isFalse();
    }

    @Test
    void aRoundNotPassedOfAQuizThatCanBeTakenAgainIsNoAnswer() {
        assertThat(ExposureEligibility.answered(attempt(AttemptStatus.SUBMITTED, NOW.minusSeconds(600),
            NOW.plusSeconds(600), 1, false), NOW, INTERVAL)).isFalse();
        assertThat(ExposureEligibility.answered(attempt(AttemptStatus.SUBMITTED, NOW.minusSeconds(600),
            NOW.plusSeconds(600), 2, true), NOW, INTERVAL)).isTrue();
    }
}
