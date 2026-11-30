package com.jabiz.runtime.console;

import com.jabiz.console.ConsoleAction;
import com.jabiz.console.ConsoleControlled;
import com.jabiz.console.ConsoleDetail;
import com.jabiz.console.ConsoleList;
import com.jabiz.console.ConsoleSource;
import com.jabiz.console.ConsoleView;
import com.jabiz.context.RequestContext;
import com.jabiz.i18n.MessageCatalog;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.query.custom.AdvancedQueryDefinition;
import com.jabiz.runtime.approval.ControlChanges;
import com.jabiz.runtime.context.RequestContexts;
import com.jabiz.runtime.process.ProcessRegistry;
import com.jabiz.runtime.query.SqlTemplateRegistry;
import com.jabiz.runtime.security.Permissions;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import com.jabiz.runtime.web.CatalogVersions;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ServerWebExchange;
import reactor.core.publisher.Mono;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * The page descriptions clients generate the administration from (docs/design/12-frontend.md section 15, decision
 * D85): only the pages, tabs, sections and actions the caller may use (default deny), named in the request's
 * language. Like the other catalogs it drives pages only; every template and process checks its permissions again.
 */
@RestController
class ConsoleController {

    /** The version of the description format; raised only by an incompatible change. */
    static final int FORMAT = 1;

    record Catalog(int format, List<GroupEntry> groups, List<PageEntry> pages) {}

    record GroupEntry(String id, String label, List<String> pages) {}

    /**
     * One page; which fields are set depends on {@code kind} ({@code list}, {@code detail}, {@code controlled}).
     *
     * @param source      a list's rows, or null when it has tabs
     * @param opens       the detail page a list's row opens, or null
     * @param key         a detail page's key parameter
     * @param approval    the summary column holding a detail's pending approval request, or null
     * @param params      a controlled page's parameter keys
     * @param legacy      the page on the old administration that shows the same ({@code {key}} for a detail's
     *                    id), for clients that cannot draw this one; or null
     * @param formerIds   names the page had before
     */
    record PageEntry(String id, String kind, String label, String group, int order, String legacy,
        List<String> formerIds, SourceEntry source,
        List<TabEntry> tabs, OpensEntry opens, List<ActionEntry> rowActions, List<ActionEntry> pageActions,
        String key, SourceEntry summary, List<SectionEntry> sections, List<ActionEntry> actions,
        ApprovalEntry approval, List<String> params) {}

    record SourceEntry(String template, Map<String, Object> params) {}

    record TabEntry(String id, String label, SourceEntry source) {}

    record OpensEntry(String page, String column) {}

    /** A section shows a template's rows, or names the old administration page's path ({@code legacy}). */
    record SectionEntry(String id, String label, String template, String legacy) {}

    /**
     * @param inputs inputs taken from columns; {@code fixed} ones are shown, not changed
     * @param when   when to offer the action (a display hint), or null
     */
    record ActionEntry(String process, int version, String label, Map<String, InputEntry> inputs, WhenEntry when,
        boolean requiresMfa) {}

    record InputEntry(String column, boolean fixed) {}

    record WhenEntry(String column, List<String> values) {}

    record ApprovalEntry(String column) {}

    private final ConsoleViews views;
    private final SqlTemplateRegistry templates;
    private final ProcessRegistry processes;
    private final MessageCatalog messages;
    private final com.jabiz.runtime.security.MfaPolicy mfa;
    private final CatalogVersions versions;
    private final boolean development;

    ConsoleController(ConsoleViews views, SqlTemplateRegistry templates, ProcessRegistry processes,
        MessageCatalog messages, com.jabiz.runtime.security.MfaPolicy mfa, CatalogVersions versions,
        Environment environment) {
        this.versions = versions;
        this.views = views;
        this.templates = templates;
        this.processes = processes;
        this.messages = messages;
        this.mfa = mfa;
        this.development = environment.acceptsProfiles(Profiles.of("dev"));
    }

    /** The pages, with a version mark ({@link CatalogVersions}). */
    @GetMapping("/api/meta/console")
    Mono<ResponseEntity<Catalog>> console(ServerWebExchange exchange) {
        return RequestContexts.current().map(context -> versions.answer(catalog(context), exchange));
    }

    private Catalog catalog(RequestContext context) {
        List<PageEntry> pages = new ArrayList<>();
        for (ConsoleView view : views.unique()) {
            page(view, context).ifPresent(pages::add);
        }
        // A list opens only a detail page the caller sees.
        List<String> visible = pages.stream().map(PageEntry::id).toList();
        pages.replaceAll(page -> page.opens() == null || visible.contains(page.opens().page()) ? page
            : withoutOpens(page));
        pages.sort(Comparator.comparing(PageEntry::group).thenComparingInt(PageEntry::order)
            .thenComparing(PageEntry::id));
        Map<String, List<String>> byGroup = new LinkedHashMap<>();
        pages.forEach(page -> byGroup.computeIfAbsent(page.group(), group -> new ArrayList<>()).add(page.id()));
        List<GroupEntry> groups = byGroup.entrySet().stream()
            .map(entry -> new GroupEntry(entry.getKey(), text(ConsoleMessages.group(entry.getKey()), entry.getKey(),
                context), List.copyOf(entry.getValue())))
            .toList();
        return new Catalog(FORMAT, groups, List.copyOf(pages));
    }

    private Optional<PageEntry> page(ConsoleView view, RequestContext context) {
        String label = text(ConsoleMessages.page(view.id()), view.id(), context);
        return switch (view) {
            case ConsoleList list -> list(list, label, context);
            case ConsoleDetail detail -> detail(detail, label, context);
            case ConsoleControlled controlled -> controlled(controlled, label, context);
        };
    }

    private Optional<PageEntry> list(ConsoleList list, String label, RequestContext context) {
        SourceEntry source = null;
        List<TabEntry> tabs = new ArrayList<>();
        if (list.source() != null) {
            if (!readable(list.source().template(), context)) {
                return Optional.empty();
            }
            source = source(list.source());
        } else {
            for (ConsoleList.Tab tab : list.tabs()) {
                if (readable(tab.source().template(), context)) {
                    tabs.add(new TabEntry(tab.id(), text(ConsoleMessages.part(list.id(), tab.id()), tab.id(), context),
                        source(tab.source())));
                }
            }
            if (tabs.isEmpty()) {
                return Optional.empty();
            }
        }
        OpensEntry opens = list.opens() == null ? null : new OpensEntry(list.opens().page(), list.opens().column());
        return Optional.of(new PageEntry(list.id(), "list", label, list.group(), list.order(), list.legacy(),
            list.formerIds(), source,
            List.copyOf(tabs), opens, actions(list.id(), list.rowActions(), context),
            actions(list.id(), list.pageActions(), context), null, null, List.of(), List.of(), null, List.of()));
    }

    private Optional<PageEntry> detail(ConsoleDetail detail, String label, RequestContext context) {
        if (!readable(detail.summary(), context)) {
            return Optional.empty();
        }
        List<SectionEntry> sections = new ArrayList<>();
        for (ConsoleDetail.Section section : detail.sections()) {
            String name = text(ConsoleMessages.part(detail.id(), section.id()), section.id(), context);
            if (section.template() == null) {
                sections.add(new SectionEntry(section.id(), name, null, section.legacyPath()));
            } else if (readable(section.template(), context)) {
                sections.add(new SectionEntry(section.id(), name, section.template(), null));
            }
        }
        ApprovalEntry approval = detail.approvalColumn() == null ? null : new ApprovalEntry(detail.approvalColumn());
        return Optional.of(new PageEntry(detail.id(), "detail", label, detail.group(), detail.order(),
            detail.legacy(), detail.formerIds(), null,
            List.of(), null, List.of(), List.of(), detail.key(), new SourceEntry(detail.summary(), Map.of()),
            List.copyOf(sections), actions(detail.id(), detail.actions(), context), approval, List.of()));
    }

    /** Shown to those who may propose or publish a change of a control (decision D40). */
    private Optional<PageEntry> controlled(ConsoleControlled page, String label, RequestContext context) {
        boolean may = runnable(ControlChanges.PROPOSE, context).isPresent()
                      || runnable(ControlChanges.PUBLISH, context).isPresent();
        return may ? Optional.of(new PageEntry(page.id(), "controlled", label, page.group(), page.order(),
            page.legacy(), page.formerIds(), null,
            List.of(), null, List.of(), List.of(), null, null, List.of(), List.of(), null, page.params()))
            : Optional.empty();
    }

    private List<ActionEntry> actions(String page, List<ConsoleAction> declared, RequestContext context) {
        List<ActionEntry> actions = new ArrayList<>();
        for (ConsoleAction action : declared) {
            runnable(action.process(), context).ifPresent(process -> {
                Map<String, InputEntry> inputs = new LinkedHashMap<>();
                action.inputs().forEach((input, value) -> inputs.put(input, new InputEntry(value.column(),
                    value.fixed())));
                WhenEntry when = action.whenColumn() == null ? null
                    : new WhenEntry(action.whenColumn(), action.whenValues());
                String fallback = text("process." + process.name(), process.name(), context);
                actions.add(new ActionEntry(process.name(), process.version(),
                    text(ConsoleMessages.action(page, process.name()), fallback, context), inputs, when,
                    mfa.applies(process.mfa())));
            });
        }
        return List.copyOf(actions);
    }

    /** The latest version, when it is listed and the caller holds its permissions (as the process catalog). */
    private Optional<ProcessDefinition<?, ?, ?>> runnable(String name, RequestContext context) {
        return processes.findLatest(name).filter(ProcessDefinition::listed)
            .filter(process -> Permissions.allowsAll(context, process.permissionsFor(context::hasPermission),
                development));
    }

    /** The caller may run the template through the API (as the template catalog); public ones are not shown. */
    private boolean readable(String template, RequestContext context) {
        Optional<AdvancedQueryDefinition> query = templates.find(template);
        return query.isPresent() && !query.get().publicAccess()
               && Permissions.allowsAll(context, query.get().permissions(), development);
    }

    private static SourceEntry source(ConsoleSource source) {
        return new SourceEntry(source.template(), source.params());
    }

    private String text(String key, String fallback, RequestContext context) {
        return messages.find(key, context.locale()).orElse(fallback);
    }

    private static PageEntry withoutOpens(PageEntry page) {
        return new PageEntry(page.id(), page.kind(), page.label(), page.group(), page.order(), page.legacy(),
            page.formerIds(), page.source(),
            page.tabs(), null, page.rowActions(), page.pageActions(), page.key(), page.summary(), page.sections(),
            page.actions(), page.approval(), page.params());
    }
}
