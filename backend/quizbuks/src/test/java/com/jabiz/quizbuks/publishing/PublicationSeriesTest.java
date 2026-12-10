package com.jabiz.quizbuks.publishing;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** P25: a publication's series and issue number (boards S10–S12, S18, S19, S33, ② ⑱). */
class PublicationSeriesTest {

    private static PublicationSeries.Issue issue(String id, String status, String series, Integer no) {
        return new PublicationSeries.Issue(id, status, series, no);
    }

    @Test
    void theNameIsTrimmedAndBlankIsNone() {
        assertThat(PublicationSeries.name("  一叶一山 ")).isEqualTo("一叶一山");
        assertThat(PublicationSeries.name("   ")).isNull();
        assertThat(PublicationSeries.name(null)).isNull();
    }

    @Test
    void aSeriesAndItsIssueGoTogether() {
        assertThat(PublicationSeries.problems(null, null)).isEmpty();
        assertThat(PublicationSeries.problems("一叶一山", 3)).isEmpty();
        assertThat(PublicationSeries.problems("一叶一山", null)).singleElement()
            .satisfies(v -> {
                assertThat(v.ruleCode()).isEqualTo(PublishingCodes.SERIES_PAIR);
                assertThat(v.field()).isEqualTo("issueNo");
            });
        assertThat(PublicationSeries.problems(" ", 3)).singleElement()
            .satisfies(v -> assertThat(v.field()).isEqualTo("series"));
    }

    @Test
    void anIssueIsTakenOnlyByAnotherSubmittedPublicationOfTheSameSeries() {
        List<PublicationSeries.Issue> others = List.of(
            issue("a", "LIVE", "一叶一山", 3),
            issue("b", "DRAFT", "一叶一山", 4),
            issue("c", "ENDED", "别的", 5));
        assertThat(PublicationSeries.taken("x", "一叶一山 ", 3, others)).isTrue();
        // Its own row, a draft, or another series do not count.
        assertThat(PublicationSeries.taken("a", "一叶一山", 3, others)).isFalse();
        assertThat(PublicationSeries.taken("x", "一叶一山", 4, others)).isFalse();
        assertThat(PublicationSeries.taken("x", "一叶一山", 5, others)).isFalse();
        assertThat(PublicationSeries.taken("x", null, null, others)).isFalse();
        assertThat(PublicationSeries.takenProblem("一叶一山", 3).ruleCode()).isEqualTo(PublishingCodes.ISSUE_TAKEN);
    }

    @Test
    void theNextIssueIsOneAfterTheHighest() {
        List<PublicationSeries.Issue> pubs = List.of(
            issue("a", "LIVE", "一叶一山", 3),
            issue("b", "DRAFT", "一叶一山", 4),
            issue("c", "LIVE", "别的", 9));
        assertThat(PublicationSeries.next("一叶一山", pubs)).isEqualTo(5);
        assertThat(PublicationSeries.next("新的", pubs)).isEqualTo(1);
        assertThat(PublicationSeries.next(null, pubs)).isNull();
        assertThat(PublicationSeries.next("满", List.of(issue("a", "LIVE", "满", PublishingLimits.MAX_ISSUE))))
            .isNull();
    }

    @Test
    void aStoredNumberIsAnIssue() {
        assertThat(PublicationSeries.issue(new BigDecimal("3"))).isEqualTo(3);
        assertThat(PublicationSeries.issue(7L)).isEqualTo(7);
        assertThat(PublicationSeries.issue(null)).isNull();
    }
}
