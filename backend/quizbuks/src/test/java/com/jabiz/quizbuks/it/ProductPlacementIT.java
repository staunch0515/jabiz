package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.page.QbSponsorPages;
import com.jabiz.quizbuks.page.SponsorPageCodes;
import com.jabiz.quizbuks.page.SponsorPageProcesses;
import com.jabiz.quizbuks.page.SponsorProductProcesses;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Where a product shows, ticked on the product (Q119i, board S29b): the public page and any of the sponsor's quizzes,
 * saved with the product at once by {@value SponsorProductProcesses#PLACEMENT_SET}, or nothing at all.
 */
class ProductPlacementIT extends PlayItSupport {

    private static final String PAGE_PRODUCTS = "qb.public.sponsor-page-products";
    private static final String PUBLICATION_PRODUCTS = "qb.public.publication-products";

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> publicItems(String template, String param, String value) {
        Map<String, Object> page = client.get().uri(b -> b.path("/api/public/queries/" + template)
                .queryParam("p." + param, "{value}").build(value))
            .exchange().expectStatus().isOk().expectBody(MAP).returnResult().getResponseBody();
        return (List<Map<String, Object>>) page.get("items");
    }

    private static Map<String, Object> product(String name) {
        return body("name", name, "description", "Good " + name, "price", "100", "currency", "JPY",
            "shopUrl", "https://shop.example/" + name.toLowerCase().replaceAll("[^a-z0-9]+", "-"), "listed", true);
    }

    private Map<String, Object> place(String token, Map<String, Object> product, boolean onPage, List<String> quizzes) {
        return run(SponsorProductProcesses.PLACEMENT_SET, token, body("product", product, "onPage", onPage,
            "quizIds", quizzes));
    }

    private String quiz(String token, String title) {
        return (String) run("QB_QUIZ_SAVE", token, body("title", title)).get("quizId");
    }

    /** The whole-quiz products of a quiz, in order, and its questions' as "no:product". */
    private static List<String> links(String quizId) {
        return query("SELECT question_no, product_id FROM qb_quiz_product WHERE quiz_id = ? "
            + "ORDER BY question_no, seq", quizId).stream()
            .map(row -> row.get("question_no") + ":" + row.get("product_id")).toList();
    }

    private static Map<String, Object> stored(String productId) {
        return query("SELECT status, on_page FROM qb_sponsor_product WHERE product_id = ?", productId).getFirst();
    }

    private static long productCount(String sponsor) {
        return (Long) query("SELECT count(*) AS n FROM qb_sponsor_product WHERE user_id = ?", sponsor).getFirst()
            .get("n");
    }

    private String publishedPage(String sponsor) {
        String token = sponsorToken(sponsor);
        String handle = "q119i-" + UUID.randomUUID().toString().substring(0, 8);
        run(SponsorPageProcesses.SAVE, token, body("handle", handle, "language", "en", "headline", "Our shop"));
        String requestId = (String) run(SponsorPageProcesses.SUBMIT, token, body()).get("approvalRequestId");
        run("APPROVAL_DECIDE", sponsorReviewer(), body("requestId", requestId, "decision", "APPROVE"));
        deliverEvents();
        assertThat(query("SELECT status FROM qb_sponsor_page WHERE user_id = ?", sponsor).getFirst())
            .containsEntry("status", QbSponsorPages.PUBLISHED);
        return handle;
    }

    @Test
    void aNewProductIsSavedWithItsTicksAndUntickingKeepsTheQuestionsProducts() {
        String token = sponsorToken(newSponsor(unique("s-q119i-ann")));
        String bread = quiz(token, "Bread");
        String cake = quiz(token, "Cake");
        String other = (String) run(SponsorProductProcesses.SAVE, token, product("Rye")).get("productId");
        run(SponsorProductProcesses.QUIZ_PRODUCTS_SET, token, body("quizId", bread, "quizProducts", List.of(other),
            "questionProducts", List.of(body("questionNo", 2, "productId", other))));

        // New: saved, listed, on the page, added last to the ticked quiz only.
        Map<String, Object> out = place(token, product("Bun"), true, List.of(bread));
        String bun = (String) out.get("productId");
        assertThat(out).containsEntry("status", "LISTED").containsEntry("quizzes", 1);
        assertThat(stored(bun)).containsEntry("status", "LISTED").containsEntry("on_page", true);
        assertThat(links(bread)).containsExactly("0:" + other, "0:" + bun, "2:" + other);
        assertThat(links(cake)).isEmpty();

        // Moved from one quiz to the other and off the page: the question's product stays where it was.
        Map<String, Object> change = product("Bun");
        change.put("productId", bun);
        change.put("baseRevision", out.get("revision"));
        out = place(token, change, false, List.of(cake));
        assertThat(out).containsEntry("status", "LISTED").containsEntry("quizzes", 2);
        assertThat(stored(bun)).containsEntry("on_page", false);
        assertThat(links(bread)).containsExactly("0:" + other, "2:" + other);
        assertThat(links(cake)).containsExactly("0:" + bun);

        // Nothing ticked: the product shows nowhere (not listed); the quizzes it left are changed, no others.
        change.put("baseRevision", out.get("revision"));
        out = place(token, change, false, List.of());
        assertThat(out).containsEntry("status", "UNLISTED").containsEntry("quizzes", 1);
        assertThat(links(cake)).isEmpty();
        assertThat(links(bread)).containsExactly("0:" + other, "2:" + other);

        // The same ticks again change no quiz.
        change.put("baseRevision", out.get("revision"));
        assertThat(place(token, change, false, List.of())).containsEntry("quizzes", 0);
    }

    @Test
    void aFourthProductForAQuizIsRefusedAndNothingIsSaved() {
        String sponsor = newSponsor(unique("s-q119i-full"));
        String token = sponsorToken(sponsor);
        String quizId = quiz(token, "Full");
        List<String> three = new java.util.ArrayList<>();
        for (String name : List.of("A", "B", "C")) {
            three.add((String) place(token, product(name), false, List.of(quizId)).get("productId"));
        }
        assertThat(links(quizId)).containsExactly(three.stream().map(id -> "0:" + id).toArray(String[]::new));

        // The fourth: the quiz's rule refuses it, and the new product is not saved either.
        assertThat(codes(refused(SponsorProductProcesses.PLACEMENT_SET, token, body("product", product("D"),
            "onPage", true, "quizIds", List.of(quizId)), 422))).containsExactly(SponsorPageCodes.QUIZ_PRODUCTS);
        assertThat(productCount(sponsor)).isEqualTo(3);
        assertThat(links(quizId)).hasSize(3);
    }

    @Test
    void anothersQuizIsNotFound() {
        String sponsor = newSponsor(unique("s-q119i-own"));
        String token = sponsorToken(sponsor);
        String foreign = quiz(sponsorToken(newSponsor(unique("s-q119i-bob"))), "Not yours");
        refused(SponsorProductProcesses.PLACEMENT_SET, token, body("product", product("X"), "onPage", true,
            "quizIds", List.of(foreign)), 404);
        assertThat(links(foreign)).isEmpty();
        // Not saved: the whole change is one transaction.
        assertThat(productCount(sponsor)).isZero();
    }

    @Test
    void offThePageAProductStillShowsWithItsQuizzes() {
        String sponsor = newSponsor(unique("s-q119i-page"));
        String token = sponsorToken(sponsor);
        credit(sponsor, 10_000);
        String publication = livePublication(sponsor, "Bread quiz");
        String quizId = String.valueOf(query("SELECT quiz_id FROM qb_publication_version WHERE publication_id = "
            + "?::uuid ORDER BY version_no DESC LIMIT 1", publication).getFirst().get("quiz_id"));
        String handle = publishedPage(sponsor);

        String both = (String) place(token, product("Both"), true, List.of(quizId)).get("productId");
        String quizOnly = (String) place(token, product("Quiz only"), false, List.of(quizId)).get("productId");
        String pageOnly = (String) place(token, product("Page only"), true, List.of()).get("productId");
        place(token, product("Nowhere"), false, List.of());

        assertThat(publicItems(PAGE_PRODUCTS, "handle", handle)).extracting(row -> row.get("productId"))
            .containsExactlyInAnyOrder(both, pageOnly);
        assertThat(publicItems(PUBLICATION_PRODUCTS, "publicationId", publication))
            .extracting(row -> row.get("productId")).containsExactlyInAnyOrder(both, quizOnly);

        // The plain save keeps where it was put: a change without onPage leaves it off the page.
        Map<String, Object> change = product("Quiz only, renamed");
        change.put("productId", quizOnly);
        change.put("baseRevision", query("SELECT revision FROM qb_sponsor_product WHERE product_id = ?", quizOnly)
            .getFirst().get("revision"));
        run(SponsorProductProcesses.SAVE, token, change);
        assertThat(stored(quizOnly)).containsEntry("on_page", false);
        assertThat(publicItems(PAGE_PRODUCTS, "handle", handle)).extracting(row -> row.get("productId"))
            .containsExactlyInAnyOrder(both, pageOnly);
    }
}
