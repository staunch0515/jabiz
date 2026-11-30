package com.jabiz.runtime.console;

import com.jabiz.console.ConsoleAction;
import com.jabiz.console.ConsoleControlled;
import com.jabiz.console.ConsoleDetail;
import com.jabiz.console.ConsoleList;
import com.jabiz.console.ConsoleSource;
import com.jabiz.console.ConsoleView;
import com.jabiz.i18n.MessageCatalog;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.query.custom.AdvancedQueryDefinition;
import com.jabiz.query.custom.QueryParameter;
import com.jabiz.runtime.check.CheckProblem;
import com.jabiz.runtime.check.PlatformCheck;
import com.jabiz.runtime.param.ControlledParamRegistry;
import com.jabiz.runtime.process.ProcessRegistry;
import com.jabiz.runtime.query.SqlTemplateRegistry;
import org.springframework.stereotype.Component;

import java.lang.reflect.RecordComponent;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

/**
 * Startup checks of the page descriptions (docs/design/12-frontend.md section 15.3, decision D85), category
 * {@code CONSOLE}: every template, process, input, column, parameter and page a description names exists and fits;
 * every template it shows says which of its columns are personal ({@code personal:}, default deny); every name has
 * its messages in every language.
 */
@Component
public class ConsoleChecks implements PlatformCheck {

    public static final String CATEGORY = "CONSOLE";

    private final ConsoleViews views;
    private final SqlTemplateRegistry templates;
    private final ProcessRegistry processes;
    private final ControlledParamRegistry controlled;
    private final MessageCatalog messages;

    public ConsoleChecks(ConsoleViews views, SqlTemplateRegistry templates, ProcessRegistry processes,
        ControlledParamRegistry controlled, MessageCatalog messages) {
        this.views = views;
        this.templates = templates;
        this.processes = processes;
        this.controlled = controlled;
        this.messages = messages;
    }

    @Override
    public List<CheckProblem> check() {
        List<CheckProblem> problems = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        Set<String> current = new HashSet<>();
        views.all().forEach(view -> current.add(view.id()));
        java.util.Map<String, String> former = new java.util.HashMap<>();
        for (ConsoleView view : views.all()) {
            Problems at = new Problems(problems, view.id());
            if (!seen.add(view.id())) {
                at.error("is declared twice");
                continue;
            }
            for (String name : view.formerIds()) {
                String other = former.putIfAbsent(name, view.id());
                if (current.contains(name)) {
                    at.error("was named " + name + ", which is the name of another page");
                } else if (other != null) {
                    at.error("was named " + name + ", as " + other + " says it was");
                }
            }
            String pageKey = view instanceof ConsoleDetail detail ? detail.key() : null;
            if (view.legacy() == null) {
                // Clients open the old page when they cannot draw this one (decision D85).
                problems.add(CheckProblem.warning(CATEGORY, view.id(), "names no page on the old administration"
                    + " (legacy): a client that cannot draw it has nothing to open"));
            } else {
                placeholders(view.legacy(), pageKey, "its legacy page", at);
            }
            if (view instanceof ConsoleDetail detail) {
                detail.sections().stream().filter(section -> section.legacyPath() != null).forEach(section ->
                    placeholders(section.legacyPath(), pageKey, "section " + section.id(), at));
            }
            switch (view) {
                case ConsoleList list -> checkList(list, at);
                case ConsoleDetail detail -> checkDetail(detail, at);
                case ConsoleControlled page -> page.params().stream().filter(key -> !controlled.controls(key))
                    .forEach(key -> at.error("parameter " + key + " is not declared in a ControlledParams"));
            }
            for (String missing : messages.missing(ConsoleMessages.required(view))) {
                at.error("has no text for " + missing);
            }
        }
        return problems;
    }

    private void checkList(ConsoleList list, Problems at) {
        List<AdvancedQueryDefinition> sources = new ArrayList<>();
        java.util.Map<String, Optional<AdvancedQueryDefinition>> found = new java.util.HashMap<>();
        for (ConsoleSource source : list.sources()) {
            // Tabs often share one template: its own problems are reported once.
            boolean first = !found.containsKey(source.template());
            Optional<AdvancedQueryDefinition> declared = found.computeIfAbsent(source.template(),
                id -> template(id, at));
            declared.ifPresent(query -> {
                if (first) {
                    sources.add(query);
                }
                source.params().keySet().stream().filter(name -> !hasParameter(query, name))
                    .forEach(name -> at.error("template " + query.queryId() + " has no parameter " + name));
            });
        }
        if (list.opens() != null) {
            Optional<ConsoleView> target = views.find(list.opens().page());
            if (target.isEmpty() || !(target.get() instanceof ConsoleDetail)) {
                at.error("opens " + list.opens().page() + ", which is no detail page");
            }
            columns(sources, list.opens().column(), "opens its detail with", at);
        }
        for (ConsoleAction action : list.rowActions()) {
            action(action, sources, at);
        }
        for (ConsoleAction action : list.pageActions()) {
            if (!action.inputs().isEmpty() || action.whenColumn() != null) {
                at.error("page action " + action.process() + " takes nothing from a row: it has no row");
            }
            action(action, List.of(), at);
        }
    }

    private void checkDetail(ConsoleDetail detail, Problems at) {
        Optional<AdvancedQueryDefinition> summary = template(detail.summary(), at);
        for (String id : detail.templates()) {
            (id.equals(detail.summary()) ? summary : template(id, at)).filter(query -> !hasParameter(query,
                    detail.key()))
                .ifPresent(query -> at.error("template " + query.queryId() + " has no parameter " + detail.key()
                    + ", the page's key"));
        }
        List<AdvancedQueryDefinition> row = summary.stream().toList();
        for (ConsoleAction action : detail.actions()) {
            action(action, row, at);
        }
        if (detail.approvalColumn() != null) {
            columns(row, detail.approvalColumn(), "takes its pending approval from", at);
        }
    }

    /** The process is listed and takes the inputs; the columns are in every row's template. */
    private void action(ConsoleAction action, List<AdvancedQueryDefinition> rows, Problems at) {
        Optional<ProcessDefinition<?, ?, ?>> found = processes.findLatest(action.process());
        if (found.isEmpty()) {
            at.error("offers process " + action.process() + ", which does not exist");
            return;
        }
        ProcessDefinition<?, ?, ?> process = found.get();
        if (!process.listed()) {
            at.error("offers process " + action.process() + ", which is " + process.access()
                + " and never offered as an action (decision D41)");
        }
        Set<String> components = process.inputType().isRecord()
            ? Arrays.stream(process.inputType().getRecordComponents()).map(RecordComponent::getName)
                .collect(java.util.stream.Collectors.toSet())
            : Set.of();
        action.inputs().forEach((input, value) -> {
            if (!components.contains(input)) {
                at.error("gives " + action.process() + " the input " + input + ", which it does not take");
            }
            columns(rows, value.column(), "fills " + action.process() + "." + input + " from", at);
        });
        if (action.whenColumn() != null) {
            columns(rows, action.whenColumn(), "offers " + action.process() + " by", at);
        }
    }

    private void columns(List<AdvancedQueryDefinition> rows, String column, String what, Problems at) {
        for (AdvancedQueryDefinition query : rows) {
            if (query.result(column).isEmpty()) {
                at.error(what + " column " + column + ", which template " + query.queryId() + " does not return");
            }
        }
    }

    /** The template exists, is not public and says which of its columns are personal (decision D85). */
    private Optional<AdvancedQueryDefinition> template(String id, Problems at) {
        Optional<AdvancedQueryDefinition> found = templates.find(id);
        if (found.isEmpty()) {
            at.error("shows template " + id + ", which does not exist");
            return Optional.empty();
        }
        AdvancedQueryDefinition query = found.get();
        if (query.publicAccess()) {
            at.error("shows template " + id + ", which is public: the administration shows its own templates");
        }
        if (query.personal() == null) {
            at.error("shows template " + id + ", which does not say which columns are personal: write personal:"
                + " (a list of columns, or none) in its header (decision D85)");
        }
        return found;
    }

    /** A legacy path has no placeholder but the detail's key. */
    private static void placeholders(String path, String key, String what, Problems at) {
        java.util.regex.Matcher found = java.util.regex.Pattern.compile("\\{([^}]*)}").matcher(path);
        while (found.find()) {
            if (!found.group(1).equals(key)) {
                at.error(what + " has {" + found.group(1) + "} in " + path + (key == null ? ", but the page has no key"
                    : ", but the key is {" + key + "}"));
            }
        }
    }

    private static boolean hasParameter(AdvancedQueryDefinition query, String name) {
        return query.parameters().stream().map(QueryParameter::name).anyMatch(name::equals);
    }

    private record Problems(List<CheckProblem> problems, String page) {
        void error(String message) {
            problems.add(CheckProblem.error(CATEGORY, page, message));
        }
    }
}
