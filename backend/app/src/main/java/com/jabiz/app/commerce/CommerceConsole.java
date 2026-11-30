package com.jabiz.app.commerce;

import com.jabiz.app.FreightBilling;
import com.jabiz.console.ConsoleSource;
import com.jabiz.console.ConsoleView;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * The demo's pages described for clients that generate the administration (docs/design/12-frontend.md section 15,
 * decision D85): sales orders by status, one order, and the freight surcharge. The web administration does not use
 * them; its own pages stay.
 */
@Configuration
class CommerceConsole {

    static final String ORDERS = "commerce.orders";
    static final String ORDER = "commerce.order";
    static final String ORDERS_TEMPLATE = "commerce.console.orders";

    @Bean
    ConsoleView consoleOrders() {
        return ConsoleView.list(ORDERS, page -> page
            .group("commerce").order(10)
            .legacy("/data/" + CommerceEntities.ORDER_DATASET)
            .tab("placed", ConsoleSource.template(ORDERS_TEMPLATE).param("status", CommerceEntities.PLACED))
            .tab("shipped", ConsoleSource.template(ORDERS_TEMPLATE).param("status", CommerceEntities.SHIPPED))
            .tab("all", ConsoleSource.template(ORDERS_TEMPLATE))
            .opens(ORDER, "orderId")
            .rowAction(CommerceProcesses.ORDER_SHIP, action -> action.input("orderId", "orderId")
                .when("status", CommerceEntities.PLACED))
            .rowAction(CommerceProcesses.ORDER_CANCEL, action -> action.input("orderId", "orderId")
                .when("status", CommerceEntities.PLACED))
            .pageAction(CommerceProcesses.ORDER_PLACE));
    }

    @Bean
    ConsoleView consoleOrder() {
        return ConsoleView.detail(ORDER, page -> page
            .group("commerce").order(20)
            .legacy("/data/" + CommerceEntities.ORDER_DATASET + "/{orderId}/history")
            .key("orderId")
            .summary("commerce.console.order")
            .section("lines", "commerce.console.order_lines")
            .legacySection("audit", "/audit?entityType=" + CommerceEntities.ORDER + "&entityId={orderId}")
            .action(CommerceProcesses.ORDER_SHIP, action -> action.input("orderId", "orderId")
                .when("status", CommerceEntities.PLACED)));
    }

    @Bean
    ConsoleView consoleFreightSettings() {
        return ConsoleView.controlled("logistics.freight-settings", page -> page
            .group("logistics").order(10)
            .legacy("/data/" + com.jabiz.runtime.param.ParamEntities.DATASET)
            .params(FreightBilling.SURCHARGE_RATE));
    }
}
