package com.jabiz.quizbuks.videoview;

import com.jabiz.entity.FieldDefinition;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Q127 (wrap-up): a "watched" record holds ids, times and codes only, so it stays as it is when an account is erased
 * (the exposure fee settled rests on the count; {@code identity.TakerErasure} and {@code SponsorErasure} declare
 * nothing for it) and nothing of it is masked or sealed. A field added here that a person wrote, or that says more of
 * them than an id, must be declared for erasure first: this list then changes with it.
 */
class VideoViewRecordTest {

    @Test
    void theRecordHoldsIdsTimesAndCodesOnly() {
        assertThat(QbVideoViews.ENTITY.fields.keySet()).containsExactlyInAnyOrder(
            "viewId", "publicationId", "userId", "publisherId", "viewedAt", "surface", "countedSec", "timer",
            "createdAt", "version");
        // Written by its process alone, never changed: what was counted cannot be edited through the data view.
        for (FieldDefinition field : QbVideoViews.ENTITY.fields.values()) {
            if (!field.name().equals("version") && !field.name().equals("viewId")) {
                assertThat(field.immutable()).as(field.name()).isTrue();
                assertThat(QbVideoViews.ENTITY.processOnlyFields()).contains(field.name());
            }
        }
        assertThat(QbVideoViews.ENTITY.sensitiveFields()).isEmpty();
    }
}
