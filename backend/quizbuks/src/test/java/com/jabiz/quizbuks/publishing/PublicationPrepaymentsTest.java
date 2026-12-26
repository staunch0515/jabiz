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
}
