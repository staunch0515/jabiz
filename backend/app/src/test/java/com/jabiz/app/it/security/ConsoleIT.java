package com.jabiz.app.it.security;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpHeaders;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * {@code GET /api/meta/console} (docs/design/12-frontend.md section 15, decision D85): the described pages, tabs,
 * sections and actions the caller may use, and nothing else, named in the language of the request.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.MOCK)
class ConsoleIT extends SecurityItSupport {

    private Map<String, Object> console(String authorization, String language) {
        return client.get().uri("/api/meta/console").header(HttpHeaders.AUTHORIZATION, authorization)
            .header("Accept-Language", language).exchange().expectStatus().isOk().expectBody(MAP).returnResult()
            .getResponseBody();
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> pages(Map<String, Object> console) {
        return (List<Map<String, Object>>) console.get("pages");
    }

    private static Map<String, Object> page(Map<String, Object> console, String id) {
        return pages(console).stream().filter(page -> id.equals(page.get("id"))).findFirst().orElseThrow();
    }

    @SuppressWarnings("unchecked")
    private static List<Object> processes(Map<String, Object> page, String actions) {
        return ((List<Map<String, Object>>) page.get(actions)).stream().map(action -> action.get("process")).toList();
    }

    @Test
    void theDescriptionNeedsAnAuthenticatedCaller() {
        get("/api/meta/console", null).expectStatus().isUnauthorized();
    }

    @Test
    void aCallerWithoutPermissionsSeesNoPage() {
        Map<String, Object> console = console(bearer(), "en");
        assertThat(console).containsEntry("format", 1);
        assertThat(pages(console)).isEmpty();
        assertThat((List<?>) console.get("groups")).isEmpty();
    }

    @Test
    @SuppressWarnings("unchecked")
    void pagesAndActionsFollowThePermissions() {
        Map<String, Object> reader = console(bearer("commerce.order.read"), "en");
        assertThat(pages(reader)).extracting(page -> page.get("id"))
            .containsExactly("commerce.orders", "commerce.order");
        Map<String, Object> orders = page(reader, "commerce.orders");
        assertThat(orders).containsEntry("kind", "list").containsEntry("source", null)
            .containsEntry("opens", Map.of("page", "commerce.order", "column", "orderId"));
        assertThat((List<Map<String, Object>>) orders.get("tabs")).extracting(tab -> tab.get("id"))
            .containsExactly("placed", "shipped", "all");
        // Reading does not let anyone ship, cancel or place.
        assertThat(processes(orders, "rowActions")).isEmpty();
        assertThat(processes(orders, "pageActions")).isEmpty();
        assertThat(processes(page(reader, "commerce.order"), "actions")).isEmpty();

        Map<String, Object> shipper = console(bearer("commerce.order.read", "commerce.order.ship"), "en");
        Map<String, Object> ship = ((List<Map<String, Object>>) page(shipper, "commerce.orders").get("rowActions"))
            .getFirst();
        assertThat(ship).containsEntry("process", "ORDER_SHIP").containsEntry("version", 1)
            .containsEntry("inputs", Map.of("orderId", Map.of("column", "orderId", "fixed", true)))
            .containsEntry("when", Map.of("column", "status", "values", List.of("PLACED")));
        assertThat(processes(page(shipper, "commerce.order"), "actions")).containsExactly("ORDER_SHIP");

        // Controlled settings: for those who may propose or publish a change of a control.
        assertThat(pages(reader)).extracting(page -> page.get("kind")).doesNotContain("controlled");
        assertThat(page(console(admin(), "en"), "logistics.freight-settings"))
            .containsEntry("kind", "controlled").containsEntry("params", List.of("logistics.fuel-surcharge-rate"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void namesFollowTheLanguageOfTheRequest() {
        Map<String, Object> zh = console(admin(), "zh");
        assertThat((List<Map<String, Object>>) zh.get("groups")).extracting(group -> group.get("label"))
            .containsExactly("销售", "物流");
        Map<String, Object> orders = page(zh, "commerce.orders");
        assertThat(orders).containsEntry("label", "销售订单");
        assertThat((List<Map<String, Object>>) orders.get("tabs")).extracting(tab -> tab.get("label"))
            .containsExactly("待发货", "已发货", "全部");
        // An action without a name of its own is named as its process.
        assertThat((List<Map<String, Object>>) orders.get("pageActions")).extracting(action -> action.get("label"))
            .containsExactly("下单");
        Map<String, Object> order = page(zh, "commerce.order");
        assertThat(order).containsEntry("key", "orderId")
            .containsEntry("summary", Map.of("template", "commerce.console.order", "params", Map.of()));
        assertThat((List<Map<String, Object>>) order.get("sections")).extracting(s -> s.get("label"), s -> s.get("legacy"))
            .containsExactly(org.assertj.core.groups.Tuple.tuple("明细", null), org.assertj.core.groups.Tuple.tuple(
                "修改记录", "/audit?entityType=SalesOrder&entityId={orderId}"));

        assertThat(page(console(admin(), "ja"), "commerce.orders")).containsEntry("label", "販売注文");
    }

    /**
     * The OneDesk side keeps the catalogs (decision D85): each has a version mark, and asking again with it answers 304
     * while nothing changed. The mark depends on the caller's permissions and language.
     */
    @Test
    void theCatalogsHaveVersionMarks() {
        String admin = admin();
        for (String path : List.of("/api/meta/console", "/api/meta/queries", "/api/meta/processes")) {
            String etag = client.get().uri(path).header(HttpHeaders.AUTHORIZATION, admin).exchange()
                .expectStatus().isOk()
                .expectHeader().valueMatches(HttpHeaders.CACHE_CONTROL, ".*no-cache.*")
                .expectHeader().valueMatches(HttpHeaders.VARY, ".*Authorization.*")
                .returnResult(String.class).getResponseHeaders().getETag();
            assertThat(etag).as(path).matches("\"[0-9a-f]{32}\"");
            client.get().uri(path).header(HttpHeaders.AUTHORIZATION, admin).header(HttpHeaders.IF_NONE_MATCH, etag)
                .exchange().expectStatus().isNotModified().expectBody().isEmpty();
            // Another language, another answer.
            client.get().uri(path).header(HttpHeaders.AUTHORIZATION, admin).header("Accept-Language", "ja")
                .header(HttpHeaders.IF_NONE_MATCH, etag).exchange().expectStatus().isOk();
        }
    }

    @Test
    void everyPageNamesItsOldPage() {
        Map<String, Object> console = console(admin(), "en");
        assertThat(page(console, "commerce.orders")).containsEntry("legacy",
            "/data/urn:jabiz:dataset:default:SalesOrder").containsEntry("formerIds", List.of());
        assertThat(page(console, "commerce.order")).containsEntry("legacy",
            "/data/urn:jabiz:dataset:default:SalesOrder/{orderId}/history");
        assertThat(page(console, "logistics.freight-settings")).containsEntry("legacy",
            "/data/urn:jabiz:dataset:platform:SysParam");
    }
}
