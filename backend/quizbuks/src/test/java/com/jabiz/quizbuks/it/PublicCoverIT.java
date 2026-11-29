package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.content.QbContent;
import com.jabiz.runtime.test.FileSamples;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Q115 (docs/quizbuks/plans/Q114-taker-ui-review.md, section Q115): the cover of a live public publication is a public
 * file, as the requester agreed on 2026-11-29. The card's covers are file fields on the public card's whitelist, so the
 * platform serves the file anonymously exactly while a live, public, sponsor's card names it (decision D17); an invited,
 * paused or scheduled publication's cover, and a file no card names, are not served. The mini site's list and the share
 * page's template return the cover.
 */
class PublicCoverIT extends PlayItSupport {

    @BeforeEach
    void reviewedByDefault() {
        autoApprove(true);
    }

    private String picture(String token, String name) {
        return (String) upload(QbContent.IMAGE_POLICY, FileSamples.jpeg(400, 300), name, "image/jpeg", token)
            .expectStatus().isCreated().expectBody(MAP).returnResult().getResponseBody().get("fileId");
    }

    /** The status of an anonymous read of the file (no token), the original or a variant. */
    private int anonymous(String fileId, String variant) {
        String uri = "/api/public/files/" + fileId + (variant == null ? "" : "/" + variant);
        return client.get().uri(uri).exchange().expectBody(byte[].class).returnResult().getStatus().value();
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> shared(String publicationId) {
        return (List<Map<String, Object>>) client.get()
            .uri("/api/public/queries/qb.public.publication?p.publicationId=" + publicationId).exchange()
            .expectStatus().isOk().expectBody(MAP).returnResult().getResponseBody().get("items");
    }

    @Test
    void aLivePublicQuizsCoverIsReadByAnybody() {
        String sponsor = newSponsor(unique("s-q115-live"));
        credit(sponsor, 10_000);
        String token = sponsorToken(sponsor);
        String cover = picture(token, "cover.jpg");
        String publicationId = livePublication(sponsor, "Q115 live", Map.of("cover", cover));
        assertThat(card(publicationId)).containsEntry("cover", UUID.fromString(cover));

        // The original and the variant the mini site shows (a picture narrower than 320 is its own original).
        assertThat(anonymous(cover, null)).isEqualTo(200);
        assertThat(anonymous(cover, "w320")).isEqualTo(200);
        assertThat(shared(publicationId)).singleElement().satisfies(row -> assertThat(row).containsEntry("cover", cover));

        // Without a cover (neither its own nor its version's): none, and the page shows no picture.
        String plain = livePublication(sponsor, "Q115 no cover");
        assertThat(shared(plain)).singleElement().satisfies(row -> assertThat(row).containsEntry("cover", null));
    }

    @Test
    void noOtherCoverIsPublic() {
        String sponsor = newSponsor(unique("s-q115-closed"));
        credit(sponsor, 10_000);
        String token = sponsorToken(sponsor);

        // Q25: an invited publication has no public page; its cover stays the invitees'.
        String invitedCover = picture(token, "invited.jpg");
        String invited = livePublication(sponsor, "Q115 invited", Map.of("audience", "INVITED", "regions", List.of(),
            "cover", invitedCover));
        assertThat(card(invited)).containsEntry("cover", UUID.fromString(invitedCover));
        assertThat(anonymous(invitedCover, null)).isEqualTo(404);
        assertThat(anonymous(invitedCover, "w320")).isEqualTo(404);

        // Paused: outside the public card's scope (a fresh file: decisions are remembered for a while).
        String pausedCover = picture(token, "paused.jpg");
        String paused = livePublication(sponsor, "Q115 paused", Map.of("cover", pausedCover));
        run("QB_PUBLICATION_PAUSE", token, body("publicationId", paused));
        assertThat(anonymous(pausedCover, null)).isEqualTo(404);

        // Not started yet.
        String laterCover = picture(token, "later.jpg");
        String later = livePublication(sponsor, "Q115 later", Map.of("cover", laterCover,
            "startAt", clock.instant().plus(Duration.ofDays(1)).toString()));
        assertThat(shared(later)).isEmpty();
        assertThat(anonymous(laterCover, null)).isEqualTo(404);

        // A picture of the sponsor's that no card names.
        assertThat(anonymous(picture(token, "unused.jpg"), null)).isEqualTo(404);
    }
}
