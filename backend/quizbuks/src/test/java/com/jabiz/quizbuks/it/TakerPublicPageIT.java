package com.jabiz.quizbuks.it;

import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The head and the skills of a taker's public page (D-Q77-5b, board ⑮b; templates {@code qb.public.taker-profile} and
 * {@code qb.public.taker-skills}): nothing while the page is off or the name unknown; on, the name in the profile, when
 * it was made and how many times they passed (failed attempts not counted, nothing else of them), and the graphs they
 * lit a node of with how many of how many; a revoked lighting leaves them. No user id leaves either template.
 */
class TakerPublicPageIT extends NodeCertificateItSupport {

    private List<Map<String, Object>> head(String handle) {
        return publicItems("qb.public.taker-profile", "p.handle=" + handle);
    }

    private List<Map<String, Object>> skills(String handle) {
        return publicItems("qb.public.taker-skills", "p.handle=" + handle);
    }

    @Test
    void thePageShowsTheNameTheMonthThePassesAndTheGraphsLitOnlyWhenItIsOn() {
        Gate lit = gate();
        Gate failed = gate();
        String dan = newTaker("d-q77-5b-dan", "JP");
        light(lit, dan);
        assertThat(play(dan, failed.publicationId(), false, false)).containsEntry("passed", false);
        deliverEvents();
        String handle = "dan-" + UUID.randomUUID().toString().substring(0, 8);

        // Off (and an unknown name): nothing, as for a page that does not exist.
        run("QB_SETTINGS_SAVE", taker(dan), body("publicHandle", handle, "publicPage", false));
        assertThat(head(handle)).isEmpty();
        assertThat(skills(handle)).isEmpty();
        assertThat(head("nobody-" + UUID.randomUUID().toString().substring(0, 8))).isEmpty();

        run("QB_SETTINGS_SAVE", taker(dan), body("publicHandle", handle, "publicPage", true));
        assertThat(head(handle)).singleElement().satisfies(row -> {
            assertThat(row).containsEntry("handle", handle).containsEntry("displayName", "Learner JP")
                .containsKey("joinedAt").doesNotContainKey("userId");
            assertThat(row.get("joinedAt")).isNotNull();
            // The pass counts; the failed attempt does not, and nothing says it was there.
            assertThat(((Number) row.get("passed")).intValue()).isEqualTo(1);
            assertThat(row.keySet()).containsExactlyInAnyOrder("handle", "displayName", "joinedAt", "passed");
        });
        // The graph lit, its one node of one; the platform's has no sponsor. The failed one's graph is not listed.
        assertThat(skills(handle)).singleElement().satisfies(row -> {
            assertThat(row).containsEntry("treeId", lit.treeId()).containsEntry("ownerKind", "PLATFORM")
                .containsEntry("sponsorCompany", null).doesNotContainKey("userId");
            assertThat(((Number) row.get("nodes")).intValue()).isEqualTo(1);
            assertThat(((Number) row.get("litNodes")).intValue()).isEqualTo(1);
            // In the reader's language, else as its author wrote it (package 3): a text, not every language.
            assertThat(row.get("name")).isEqualTo("Coffee");
        });

        // A revoked lighting leaves the skills; the pass stays a pass.
        revoke(lits(dan, "USER").getFirst().get("lit_id"));
        assertThat(skills(handle)).isEmpty();
        assertThat(((Number) head(handle).getFirst().get("passed")).intValue()).isEqualTo(1);

        // Off again: gone.
        run("QB_SETTINGS_SAVE", taker(dan), body("publicPage", false));
        assertThat(head(handle)).isEmpty();
    }
}
