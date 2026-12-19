package com.jabiz.app.it.file;

import com.jabiz.app.PublicShippingQuote;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.reactive.server.WebTestClient;
import org.springframework.web.server.WebFilter;

import java.net.InetSocketAddress;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Processes anonymous visitors run (decision D100; docs/design/15-public-access.md section 11), through the sample
 * DEMO_PUBLIC_SHIPPING_QUOTE: {@code POST /api/public/processes/{process}} runs it as the one visitor actor, never
 * cached, without cookies; only a {@code publicVisitor()} process, only by POST, without an idempotency key, within the
 * body size and the per-address limit. The process API and a signed-in caller's token change nothing.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.MOCK, properties = {
    "jabiz.public.enabled=true",
    "jabiz.public.visitor-processes.enabled=true",
    "jabiz.public.visitor-processes.max-body-size=512",
    "jabiz.process.rate-limits.DEMO_PUBLIC_SHIPPING_QUOTE.per-address=4",
    "jabiz.process.rate-limits.DEMO_PUBLIC_SHIPPING_QUOTE.per-instance=1000"})
class PublicVisitorProcessIT extends FileItSupport {

    private static final String CONNECTION = "X-It-Connection";
    private static final String PATH = "/api/public/processes/" + PublicShippingQuote.NAME;

    /** Hands out a different last octet to each test: no two tests share a per-address bucket. */
    private static final java.util.concurrent.atomic.AtomicInteger ADDRESSES = new java.util.concurrent.atomic.AtomicInteger();

    /** Each test from its own client address, so that the per-address limit counts it alone. */
    private String address;

    @BeforeEach
    @Override
    void client() {
        WebFilter connection = (exchange, chain) -> {
            String from = exchange.getRequest().getHeaders().getFirst(CONNECTION);
            return chain.filter(from == null ? exchange : exchange.mutate().request(request -> request
                .remoteAddress(new InetSocketAddress(from, 40000))).build());
        };
        client = WebTestClient.bindToApplicationContext(context).webFilter(connection).build();
        address = "198.51.100." + ADDRESSES.incrementAndGet();
    }

    private WebTestClient.RequestBodySpec post(String path) {
        return client.post().uri(path).header(CONNECTION, address).contentType(MediaType.APPLICATION_JSON);
    }

    private WebTestClient.ResponseSpec quote(Object body) {
        return post(PATH).bodyValue(body).exchange();
    }

    @Test
    void aVisitorGetsTheOutputRecordedAsTheVisitorAndNeverCached() {
        String requestId = "it-visitor-" + UUID.randomUUID();
        Map<String, Object> output = post(PATH).header("X-Request-Id", requestId)
            .bodyValue(Map.of("weightKg", 2.5, "zone", "domestic")).exchange()
            .expectStatus().isOk()
            .expectHeader().valueEquals(HttpHeaders.CACHE_CONTROL, "no-store")
            .expectHeader().doesNotExist(HttpHeaders.SET_COOKIE)
            .expectHeader().doesNotExist(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN)
            .expectBody(MAP).returnResult().getResponseBody();
        assertThat(output).containsEntry("zone", "domestic");
        assertThat(new java.math.BigDecimal(String.valueOf(output.get("price")))).isEqualByComparingTo("1400");
        List<Map<String, Object>> operations = query("SELECT actor_id, tenant_id, idempotency_key FROM op_process"
            + " WHERE process_name = ? ORDER BY process_seq_id DESC LIMIT 1", PublicShippingQuote.NAME);
        assertThat(operations).singleElement().satisfies(operation -> {
            assertThat(operation.get("actor_id")).isEqualTo("public-visitor");
            assertThat(operation.get("tenant_id")).isNull();
            assertThat(operation.get("idempotency_key")).isNull();
        });
    }

    @Test
    void aSignedInCallersTokenChangesNothing() {
        post(PATH).header(HttpHeaders.AUTHORIZATION, bearer("it-admin", "*"))
            .bodyValue(Map.of("weightKg", 1, "zone", "asia")).exchange().expectStatus().isOk();
        assertThat(query("SELECT actor_id FROM op_process WHERE process_name = ? ORDER BY process_seq_id DESC"
            + " LIMIT 1", PublicShippingQuote.NAME).getFirst()).containsEntry("actor_id", "public-visitor");
    }

    @Test
    void theInputIsCheckedAsAnyProcessInput() {
        quote(Map.of("weightKg", 40, "zone", "moon")).expectStatus().isBadRequest()
            .expectBody().jsonPath("$.violations.length()").isEqualTo(2);
        post(PATH).bodyValue("[1, 2]").exchange().expectStatus().isBadRequest();
        post(PATH).bodyValue("{not json").exchange().expectStatus().isBadRequest();
    }

    @Test
    void anIdempotencyKeyIsRefused() {
        post(PATH).header("Idempotency-Key", "k-" + UUID.randomUUID())
            .bodyValue(Map.of("weightKg", 1, "zone", "asia")).exchange()
            .expectStatus().isBadRequest()
            .expectBody().jsonPath("$.violations[0].ruleCode").isEqualTo("IDEMPOTENCY_KEY_NOT_ACCEPTED");
    }

    @Test
    void aBodyAboveTheLimitIsRefusedBeforeItIsRead() {
        quote(Map.of("weightKg", 1, "zone", "asia", "padding", "x".repeat(600)))
            .expectStatus().isEqualTo(413)
            .expectBody().jsonPath("$.violations[0].ruleCode").isEqualTo("PUBLIC_BODY_TOO_LARGE");
    }

    @Test
    void onlyPostAndOnlyVisitorProcesses() {
        client.method(HttpMethod.GET).uri(PATH).header(CONNECTION, address).exchange()
            .expectStatus().isEqualTo(405).expectHeader().valueEquals(HttpHeaders.ALLOW, "POST");
        // An ordinary process, an internal one and one that does not exist look alike: 404.
        post("/api/public/processes/TODO_COMPLETE").bodyValue(Map.of("id", "x", "version", 1)).exchange()
            .expectStatus().isNotFound();
        post("/api/public/processes/FREIGHT_POST_REVENUE").bodyValue(Map.of()).exchange()
            .expectStatus().isNotFound();
        post("/api/public/processes/NO_SUCH_PROCESS").bodyValue(Map.of()).exchange()
            .expectStatus().isNotFound();
    }

    @Test
    void theProcessApiDoesNotRunIt() {
        client.post().uri("/api/processes/" + PublicShippingQuote.NAME + "/1")
            .header(HttpHeaders.AUTHORIZATION, bearer("it-admin", "*")).contentType(MediaType.APPLICATION_JSON)
            .bodyValue(Map.of("weightKg", 1, "zone", "asia")).exchange()
            .expectStatus().isForbidden()
            .expectBody().jsonPath("$.violations[0].ruleCode").isEqualTo("PROCESS_INTERNAL");
    }

    @Test
    void eachAddressIsLimited() {
        for (int i = 0; i < 4; i++) {
            quote(Map.of("weightKg", 1, "zone", "world")).expectStatus().isOk();
        }
        quote(Map.of("weightKg", 1, "zone", "world")).expectStatus().isEqualTo(429)
            .expectHeader().exists(HttpHeaders.RETRY_AFTER);
        address = "203.0.113.7";
        quote(Map.of("weightKg", 1, "zone", "world")).expectStatus().isOk();
    }
}
