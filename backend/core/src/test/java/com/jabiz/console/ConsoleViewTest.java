package com.jabiz.console;

import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** {@link ConsoleView}: the declarations of described pages (docs/design/12-frontend.md section 15). */
class ConsoleViewTest {

    @Test
    void aListHasTabsActionsAndTheDetailItOpens() {
        ConsoleList list = ConsoleView.list("shop.orders", page -> page
            .group("shop").order(10)
            .tab("open", ConsoleSource.template("shop.orders").param("status", "OPEN"))
            .tab("all", ConsoleSource.template("shop.orders"))
            .opens("shop.order", "orderId")
            .rowAction("ORDER_SHIP", action -> action.input("orderId", "orderId").prefill("note", "memo")
                .when("status", "OPEN"))
            .pageAction("ORDER_PLACE"));

        assertThat(list.sources()).extracting(ConsoleSource::params)
            .containsExactly(Map.of("status", "OPEN"), Map.of());
        assertThat(list.opens()).isEqualTo(new ConsoleList.Opens("shop.order", "orderId"));
        ConsoleAction ship = list.rowActions().getFirst();
        assertThat(ship.inputs()).containsExactly(
            Map.entry("orderId", new ConsoleAction.Input("orderId", true)),
            Map.entry("note", new ConsoleAction.Input("memo", false)));
        assertThat(ship.whenColumn()).isEqualTo("status");
        assertThat(ship.whenValues()).containsExactly("OPEN");
        assertThat(list.pageActions()).singleElement().satisfies(place -> assertThat(place.inputs()).isEmpty());
    }

    @Test
    void aDetailNamesItsTemplatesAndItsLegacySections() {
        ConsoleDetail detail = ConsoleView.detail("shop.order", page -> page
            .group("shop").key("orderId").summary("shop.order")
            .section("lines", "shop.order_lines")
            .legacy("/orders/{orderId}").formerIds("shop.sales-order")
            .legacySection("audit", "/audit?entityId={orderId}")
            .approval("approvalRequestId"));

        assertThat(detail.templates()).containsExactly("shop.order", "shop.order_lines");
        assertThat(detail.sections()).extracting(ConsoleDetail.Section::legacyPath)
            .containsExactly(null, "/audit?entityId={orderId}");
        assertThat(detail.approvalColumn()).isEqualTo("approvalRequestId");
        assertThat(detail.legacy()).isEqualTo("/orders/{orderId}");
        assertThat(detail.formerIds()).containsExactly("shop.sales-order");
    }

    @Test
    void malformedDeclarationsAreRefused() {
        assertThatThrownBy(() -> ConsoleView.list("Shop Orders", page -> page.group("shop").source("t")))
            .hasMessageContaining("page 'Shop Orders' is not a name");
        assertThatThrownBy(() -> ConsoleView.list("shop.orders", page -> page.source("t")))
            .hasMessageContaining("group of shop.orders 'null' is not a name");
        assertThatThrownBy(() -> ConsoleView.list("shop.orders", page -> page.group("shop")))
            .hasMessageContaining("either a source or tabs");
        assertThatThrownBy(() -> ConsoleView.list("shop.orders", page -> page.group("shop").source("t")
            .tab("a", ConsoleSource.template("t"))))
            .hasMessageContaining("either a source or tabs");
        assertThatThrownBy(() -> ConsoleView.list("shop.orders", page -> page.group("shop")
            .tab("a", ConsoleSource.template("t")).tab("a", ConsoleSource.template("u"))))
            .hasMessageContaining("tab a is declared twice");
        assertThatThrownBy(() -> ConsoleView.list("shop.orders", page -> page.group("shop").source("t")
            .rowAction("P", action -> action.input("id", "a").prefill("id", "b"))))
            .hasMessageContaining("input id is given twice");
        assertThatThrownBy(() -> ConsoleView.list("shop.orders", page -> page.group("shop").source("t")
            .rowAction("P", action -> action.when("status"))))
            .hasMessageContaining("names no value");
        assertThatThrownBy(() -> ConsoleView.detail("shop.order", page -> page.group("shop").key("id")))
            .hasMessageContaining("summary must not be null");
        assertThatThrownBy(() -> ConsoleView.detail("shop.order", page -> page.group("shop").key("id")
            .summary("s").legacySection("audit", "audit")))
            .hasMessageContaining("starts with a single /");
        assertThatThrownBy(() -> ConsoleView.list("shop.orders", page -> page.group("shop").source("t")
            .legacy("//evil.example")))
            .hasMessageContaining("starts with a single /");
        assertThatThrownBy(() -> ConsoleView.list("shop.orders", page -> page.group("shop").source("t")
            .formerIds("shop.orders")))
            .hasMessageContaining("a former name is its own name");
        assertThatThrownBy(() -> ConsoleView.list("shop.orders", page -> page.group("shop").source("t")
            .formerIds("shop.old", "shop.old")))
            .hasMessageContaining("given twice");
        assertThatThrownBy(() -> ConsoleView.detail("shop.order", page -> page.group("shop").key("id")
            .summary("s").section("a", "t").section("a", "u")))
            .hasMessageContaining("section a is declared twice");
        assertThatThrownBy(() -> ConsoleView.controlled("shop.settings", page -> page.group("shop")))
            .hasMessageContaining("at least one parameter");
        assertThatThrownBy(() -> ConsoleView.controlled("shop.settings", page -> page.group("shop")
            .params("a.b", "a.b")))
            .hasMessageContaining("named twice");
        assertThatThrownBy(() -> new ConsoleSource(" ", Map.of())).hasMessageContaining("blank");
    }

    @Test
    void aControlledPageListsItsKeys() {
        assertThat(ConsoleView.controlled("shop.settings", page -> page.group("shop").order(3)
            .params("shop.fee", "shop.limit")).params()).isEqualTo(List.of("shop.fee", "shop.limit"));
    }
}
