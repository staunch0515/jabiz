package com.jabiz.quizbuks.publishing;

import com.jabiz.entity.Violation;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * P25 (sponsor boards S7, S10–S12, S18, S19, S33; taker boards ② ⑱): a publication may be an issue of a series,
 * "一叶一山 · 第 3 期". There is no series record: a series is the publications of one publisher with the same series
 * name, each with its issue number. Both are set on the draft (both or neither) and frozen at submission, like the
 * name; a submitted publication's issue is its own within its series ({@link #taken}). The name is the publisher's
 * own word, not translated (unlike the publication's name). Pure Java.
 */
public final class PublicationSeries {

    /** One publication of the publisher as this check sees it. */
    public record Issue(Object publicationId, String status, String series, Integer issueNo) {}

    private PublicationSeries() {}

    /** The series name as stored: trimmed, blank none. */
    public static String name(String given) {
        if (given == null) {
            return null;
        }
        String trimmed = given.strip();
        return trimmed.isEmpty() ? null : trimmed;
    }

    /** What the draft's series and issue number meet: both or neither. */
    public static List<Violation> problems(String series, Integer issueNo) {
        List<Violation> out = new ArrayList<>();
        if ((name(series) == null) != (issueNo == null)) {
            out.add(new Violation(name(series) == null ? "series" : "issueNo", PublishingCodes.SERIES_PAIR,
                "A series and its issue number go together", Map.of()));
        }
        return out;
    }

    /**
     * Whether another submitted publication of the publisher (any status but a draft) is already that issue of that
     * series: then the submission is refused ({@link PublishingCodes#ISSUE_TAKEN}). Drafts may share one meanwhile.
     */
    public static boolean taken(Object publicationId, String series, Integer issueNo, Collection<Issue> others) {
        String own = name(series);
        if (own == null || issueNo == null) {
            return false;
        }
        return others.stream()
            .filter(other -> !String.valueOf(other.publicationId()).equals(String.valueOf(publicationId)))
            .filter(other -> !PublicationStatus.DRAFT.equals(other.status()))
            .anyMatch(other -> own.equals(name(other.series())) && Objects.equals(issueNo, other.issueNo()));
    }

    /** The violation of {@link #taken}. */
    public static Violation takenProblem(String series, Integer issueNo) {
        return new Violation("issueNo", PublishingCodes.ISSUE_TAKEN, "The series already has this issue",
            Map.of("series", series, "issueNo", issueNo));
    }

    /**
     * The next issue of the series among the publisher's publications (any status): one after the highest; none when
     * that would pass {@link PublishingLimits#MAX_ISSUE} or there is no series.
     */
    public static Integer next(String series, Collection<Issue> publications) {
        String own = name(series);
        if (own == null) {
            return null;
        }
        int highest = publications.stream()
            .filter(p -> own.equals(name(p.series())) && p.issueNo() != null)
            .mapToInt(Issue::issueNo).max().orElse(0);
        return highest >= PublishingLimits.MAX_ISSUE ? null : highest + 1;
    }

    /** An issue number from a stored numeric value. */
    public static Integer issue(Object stored) {
        return stored instanceof BigDecimal d ? Integer.valueOf(d.intValue())
            : stored instanceof Number n ? Integer.valueOf(n.intValue()) : null;
    }
}
