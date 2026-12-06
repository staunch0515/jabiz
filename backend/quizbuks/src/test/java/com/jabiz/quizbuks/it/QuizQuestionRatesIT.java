package com.jabiz.quizbuks.it;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Q119o (S9, "学者答对的只有 18%"): the share of Takers who answered each question of a quiz right, in its latest
 * version, from the analytics job's shown figures and only over the minimum group.
 */
class QuizQuestionRatesIT extends AnalyticsItSupport {

    private static final String RATES = "qb.sponsor.quiz-question-rates";

    private String quizOf(String publicationId) {
        return String.valueOf(query("SELECT quiz_id FROM qb_publication_version WHERE publication_id = ?::uuid "
            + "ORDER BY version_no DESC LIMIT 1", publicationId).getFirst().get("quiz_id"));
    }

    @Test
    void eachQuestionsShareIsGivenOnlyOverTheMinimumGroup() {
        minGroup("3");
        String run = UUID.randomUUID().toString().substring(0, 8);
        String sponsor = newSponsor("s-rates-" + run);
        credit(sponsor, 10_000);
        Instant h = nextHour();
        at(h.plus(Duration.ofMinutes(1)));
        String publication = analysedPublication(sponsor, "Rates " + run);
        String quizId = quizOf(publication);

        complete("t-rates-1-" + run, publication, true, true);
        complete("t-rates-2-" + run, publication, false, true);
        runAnalytics(h.plus(Duration.ofMinutes(15)));
        // Two completions: below the group of three, nothing.
        assertThat(rows(RATES, sponsorToken(sponsor), Map.of("quizId", quizId))).isEmpty();

        complete("t-rates-3-" + run, publication, false, false);
        runAnalytics(h.plus(Duration.ofMinutes(30)));
        List<Map<String, Object>> rates = rows(RATES, sponsorToken(sponsor), Map.of("quizId", quizId));
        assertThat(rates).extracting(row -> ((Number) row.get("questionNo")).intValue()).containsExactly(1, 2);
        assertThat(new BigDecimal(String.valueOf(rates.getFirst().get("correctRate")))).isEqualByComparingTo("0.3333");
        assertThat(new BigDecimal(String.valueOf(rates.get(1).get("correctRate")))).isEqualByComparingTo("0.6667");
        assertThat(((Number) rates.getFirst().get("completions")).intValue()).isEqualTo(3);

        // Another sponsor's quiz: nothing.
        String other = newSponsor("s-rates-other-" + run);
        assertThat(rows(RATES, sponsorToken(other), Map.of("quizId", quizId))).isEmpty();
    }
}
