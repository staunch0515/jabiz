package com.jabiz.quizbuks.publishing;

import com.jabiz.runtime.EntityInstance;
import org.junit.jupiter.api.Test;

import java.util.HashMap;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Which submissions set fees aside (F-M5, F-M6; H1 of the F-M6 review): a Sponsor's publication only. A shop's
 * storefront publication (S1) and a challenge set nothing aside and freeze no distribution price, so the settlement
 * jobs, which take only publications with a frozen price (and only a Sponsor's), never charge them.
 */
class PublicationPrepaymentsTest {

    static EntityInstance publication(String publisherKind, Boolean forSponsors) {
        Map<String, Object> values = new HashMap<>();
        values.put("publisherKind", publisherKind);
        values.put("forSponsors", forSponsors);
        return new EntityInstance("p", "QbPublication", 1, null, values);
    }

    @Test
    void onlyASponsorsPublicationThatIsNoChallengeSetsAnythingAside() {
        assertThat(PublicationPrepayments.concerned(publication(PublisherKind.SPONSOR, false))).isTrue();
        assertThat(PublicationPrepayments.concerned(publication(PublisherKind.SPONSOR, null))).isTrue();
        assertThat(PublicationPrepayments.concerned(publication(PublisherKind.SHOPIFY_SHOP, false))).isFalse();
        assertThat(PublicationPrepayments.concerned(publication(PublisherKind.SPONSOR, true))).isFalse();
        assertThat(PublicationPrepayments.concerned(null)).isFalse();
    }

    /** Q127: the Sponsors whose video publications pay no exposure fee: ids with commas between them. */
    @org.junit.jupiter.api.Test
    void theFreeListNamesItsSponsorsOnly() {
        String a = "0195a0c0-0000-7000-8000-000000000001";
        String b = "0195a0c0-0000-7000-8000-000000000002";
        org.assertj.core.api.Assertions.assertThat(PublicationPrepayments.freePublisher(a + ", " + b, b)).isTrue();
        org.assertj.core.api.Assertions.assertThat(PublicationPrepayments.freePublisher(a, a.toUpperCase())).isTrue();
        org.assertj.core.api.Assertions.assertThat(PublicationPrepayments.freePublisher(a, b)).isFalse();
        org.assertj.core.api.Assertions.assertThat(PublicationPrepayments.freePublisher("", a)).isFalse();
        org.assertj.core.api.Assertions.assertThat(PublicationPrepayments.freePublisher(null, a)).isFalse();
        org.assertj.core.api.Assertions.assertThat(PublicationPrepayments.freePublisher(a, null)).isFalse();
    }

    static EntityInstance run(String form, String startAt, String approvedAt) {
        Map<String, Object> values = new HashMap<>();
        values.put("form", form);
        values.put("startAt", startAt == null ? null : java.time.Instant.parse(startAt));
        values.put("approvedAt", approvedAt == null ? null : java.time.Instant.parse(approvedAt));
        return new EntityInstance("p", "QbPublication", 1, null, values);
    }

    /**
     * The requester, 2026-12-28: the audience fee counts from when the publication really went on: an approval after
     * the planned start (the review's days are not charged); approved before, it is as quoted.
     */
    @Test
    void aQuizWentOnAtItsApprovalWhenThatCameAfterItsPlannedStart() {
        String start = "2027-01-10T00:00:00Z";
        assertThat(PublicationPrepayments.wentOnAt(run(PublicationForm.QUIZ, start, "2027-01-12T01:00:00Z"),
            Map.of())).isEqualTo(java.time.Instant.parse("2027-01-12T01:00:00Z"));
        // Approved before (it started at its time, put on by the minute's job) or at the very start: as quoted.
        assertThat(PublicationPrepayments.wentOnAt(run(PublicationForm.QUIZ, start, "2027-01-09T00:00:00Z"),
            Map.of())).isNull();
        assertThat(PublicationPrepayments.wentOnAt(run(PublicationForm.QUIZ, start, start), Map.of())).isNull();
        assertThat(PublicationPrepayments.wentOnAt(run(PublicationForm.QUIZ, start, null), Map.of())).isNull();
        // The approval that puts it on writes its time with the state: read from what is being written.
        assertThat(PublicationPrepayments.wentOnAt(run(PublicationForm.QUIZ, start, null),
            Map.of("approvedAt", java.time.Instant.parse("2027-01-11T00:00:01Z"))))
            .isEqualTo(java.time.Instant.parse("2027-01-11T00:00:01Z"));
    }

    /** Q127: a video publication starts as it goes on: its start, as written with the state when it is. */
    @Test
    void aVideoWentOnAtItsStart() {
        assertThat(PublicationPrepayments.wentOnAt(run(PublicationForm.VIDEO, "2027-01-10T00:00:00Z",
            "2027-01-10T00:00:00Z"), Map.of())).isEqualTo(java.time.Instant.parse("2027-01-10T00:00:00Z"));
        assertThat(PublicationPrepayments.wentOnAt(run(PublicationForm.VIDEO, null, null),
            Map.of("startAt", java.time.Instant.parse("2027-01-12T00:00:00Z"))))
            .isEqualTo(java.time.Instant.parse("2027-01-12T00:00:00Z"));
    }
}
