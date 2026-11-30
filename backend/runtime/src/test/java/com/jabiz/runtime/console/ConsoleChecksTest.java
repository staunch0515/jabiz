package com.jabiz.runtime.console;

import com.jabiz.console.ConsoleSource;
import com.jabiz.console.ConsoleView;
import com.jabiz.entity.SemanticKind;
import com.jabiz.i18n.MessageCatalog;
import com.jabiz.param.ControlledParams;
import com.jabiz.process.NoMetadata;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.query.custom.AdvancedQueryDefinition;
import com.jabiz.query.custom.PersonalColumns;
import com.jabiz.runtime.check.CheckProblem;
import com.jabiz.runtime.param.ControlledParamRegistry;
import com.jabiz.runtime.process.ProcessRegistry;
import com.jabiz.runtime.query.SqlTemplateRegistry;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.support.StaticListableBeanFactory;
import org.springframework.core.ResolvableType;

import java.util.List;
import java.util.Locale;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** {@link ConsoleChecks}: every reference of a page description is checked at once (12 section 15.3). */
class ConsoleChecksTest {

    record ShipInput(String orderId, String note) {}

    record Out(long seq) {}

    private static final MessageCatalog MESSAGES = new MessageCatalog(List.of("consolecheck/messages"),
        List.of(Locale.CHINESE, Locale.ENGLISH), Locale.ENGLISH, ConsoleChecksTest.class.getClassLoader());

    private static ProcessDefinition<ShipInput, Out, ProcessContext> process(String name) {
        return ProcessDefinition.define(name, 1, ShipInput.class, Out.class, ProcessContext.class, pb -> pb
            .permissions("shop.ship")
            .contextFactory((start, in) -> new ProcessContext(start))
            .outputMapper(ctx -> new Out(ctx.processSeqId()))
            .compute("Nothing", (metadata, ctx) -> {}));
    }

    private static AdvancedQueryDefinition template(String id, PersonalColumns personal, boolean withKey) {
        return AdvancedQueryDefinition.define(id, qb -> {
            qb.fromEntities("Order").sqlTemplate("SELECT 1")
                .returns("orderId", new SemanticKind.Text(36, false))
                .returns("status", new SemanticKind.Text(10, false))
                .parameter("status", new SemanticKind.Text(10, false), false)
                .personal(personal);
            if (withKey) {
                qb.parameter("orderId", new SemanticKind.Text(36, false), true);
            }
        });
    }

    private static List<CheckProblem> check(ConsoleView... views) {
        StaticListableBeanFactory beans = new StaticListableBeanFactory();
        for (int i = 0; i < views.length; i++) {
            beans.addBean("view" + i, views[i]);
        }
        beans.addBean("ship", process("SHIP"));
        beans.addBean("internal", process("HAND_OFF").asInternal());
        beans.addBean("controlled", ControlledParams.of("shop.fee"));
        SqlTemplateRegistry templates = mock(SqlTemplateRegistry.class);
        when(templates.find(anyString())).thenReturn(Optional.empty());
        when(templates.find("shop.orders")).thenReturn(Optional.of(template("shop.orders", PersonalColumns.NONE,
            false)));
        when(templates.find("shop.order")).thenReturn(Optional.of(template("shop.order", PersonalColumns.NONE,
            true)));
        when(templates.find("shop.unsaid")).thenReturn(Optional.of(template("shop.unsaid", null, true)));
        ProcessRegistry processes = new ProcessRegistry(
            beans.getBeanProvider(ResolvableType.forClass(ProcessDefinition.class)));
        return new ConsoleChecks(new ConsoleViews(beans.getBeanProvider(ConsoleView.class)), templates, processes,
            new ControlledParamRegistry(beans.getBeanProvider(ControlledParams.class)), MESSAGES).check();
    }

    @Test
    void aWellFormedDescriptionPasses() {
        assertThat(check(
            ConsoleView.list("shop.orders", page -> page.group("shop").legacy("/orders").formerIds("shop.old-orders")
                .source(ConsoleSource.template("shop.orders").param("status", "OPEN"))
                .opens("shop.order", "orderId")
                .rowAction("SHIP", action -> action.input("orderId", "orderId").when("status", "OPEN"))
                .pageAction("SHIP")),
            ConsoleView.detail("shop.order", page -> page.group("shop").legacy("/orders/{orderId}")
                .key("orderId").summary("shop.order")
                .section("lines", "shop.order")
                .action("SHIP", action -> action.input("orderId", "orderId").prefill("note", "status"))
                .approval("status")))).isEmpty();
    }

    @Test
    void everyBrokenReferenceIsReported() {
        List<CheckProblem> problems = check(
            ConsoleView.list("shop.orders", page -> page.group("shop").legacy("/orders/{orderId}")
                .formerIds("shop.order")
                .tab("a", ConsoleSource.template("shop.orders").param("region", "EU"))
                .tab("b", ConsoleSource.template("shop.missing"))
                .opens("shop.orders", "nope")
                .rowAction("SHIP", action -> action.input("orderNo", "orderNo").when("state", "OPEN"))
                .rowAction("HAND_OFF", action -> {})
                .rowAction("GONE", action -> {})
                .pageAction("SHIP", action -> action.input("orderId", "orderId"))),
            ConsoleView.detail("shop.order", page -> page.group("shop").legacy("/orders/{id}").key("orderId")
                .summary("shop.orders")
                .section("notes", "shop.unsaid").approval("pending")),
            ConsoleView.controlled("shop.settings", page -> page.group("shop").formerIds("shop.fees")
                .params("shop.fee", "shop.limit")),
            ConsoleView.controlled("shop.settings", page -> page.group("shop").params("shop.fee")),
            ConsoleView.controlled("shop.limits", page -> page.group("shop").legacy("/settings")
                .formerIds("shop.fees").params("shop.fee")));

        assertThat(problems).allSatisfy(problem -> assertThat(problem.category()).isEqualTo("CONSOLE"));
        assertThat(problems).filteredOn(problem -> problem.severity() == CheckProblem.Severity.WARNING)
            .extracting(CheckProblem::location, CheckProblem::message).containsExactly(
                org.assertj.core.groups.Tuple.tuple("shop.settings", "names no page on the old administration"
                    + " (legacy): a client that cannot draw it has nothing to open"));
        assertThat(problems).extracting(CheckProblem::location, CheckProblem::message).contains(
            org.assertj.core.groups.Tuple.tuple("shop.orders", "template shop.orders has no parameter region"),
            org.assertj.core.groups.Tuple.tuple("shop.orders", "shows template shop.missing, which does not exist"),
            org.assertj.core.groups.Tuple.tuple("shop.orders", "opens shop.orders, which is no detail page"),
            org.assertj.core.groups.Tuple.tuple("shop.orders", "opens its detail with column nope, which template"
                + " shop.orders does not return"),
            org.assertj.core.groups.Tuple.tuple("shop.orders", "gives SHIP the input orderNo, which it does not"
                + " take"),
            org.assertj.core.groups.Tuple.tuple("shop.orders", "fills SHIP.orderNo from column orderNo, which"
                + " template shop.orders does not return"),
            org.assertj.core.groups.Tuple.tuple("shop.orders", "offers SHIP by column state, which template"
                + " shop.orders does not return"),
            org.assertj.core.groups.Tuple.tuple("shop.orders", "offers process HAND_OFF, which is INTERNAL and"
                + " never offered as an action (decision D41)"),
            org.assertj.core.groups.Tuple.tuple("shop.orders", "offers process GONE, which does not exist"),
            org.assertj.core.groups.Tuple.tuple("shop.orders", "page action SHIP takes nothing from a row: it has"
                + " no row"),
            org.assertj.core.groups.Tuple.tuple("shop.orders", "has no text for console.shop.orders.a [zh]"),
            org.assertj.core.groups.Tuple.tuple("shop.order", "template shop.orders has no parameter orderId, the"
                + " page's key"),
            org.assertj.core.groups.Tuple.tuple("shop.order", "shows template shop.unsaid, which does not say which"
                + " columns are personal: write personal: (a list of columns, or none) in its header (decision"
                + " D85)"),
            org.assertj.core.groups.Tuple.tuple("shop.order", "takes its pending approval from column pending,"
                + " which template shop.orders does not return"),
            org.assertj.core.groups.Tuple.tuple("shop.order", "has no text for console.shop.order.notes [en]"),
            org.assertj.core.groups.Tuple.tuple("shop.settings", "parameter shop.limit is not declared in a"
                + " ControlledParams"),
            org.assertj.core.groups.Tuple.tuple("shop.settings", "is declared twice"),
            org.assertj.core.groups.Tuple.tuple("shop.orders", "was named shop.order, which is the name of another"
                + " page"),
            org.assertj.core.groups.Tuple.tuple("shop.orders", "its legacy page has {orderId} in /orders/{orderId},"
                + " but the page has no key"),
            org.assertj.core.groups.Tuple.tuple("shop.order", "its legacy page has {id} in /orders/{id}, but the key"
                + " is {orderId}"),
            org.assertj.core.groups.Tuple.tuple("shop.limits", "was named shop.fees, as shop.settings says it was"));
    }
}
