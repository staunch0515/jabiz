package com.jabiz.console;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.function.Consumer;

/**
 * A list page: the rows of one source, or tabs of several; actions on each row and on the page; the detail page a
 * row opens.
 *
 * @param source      the rows, or null when the page has tabs
 * @param tabs        sources side by side ({@code console.<page>.<tab>}); empty when the page has one source
 * @param opens       the detail page a row opens, or null
 * @param rowActions  actions on one row, their inputs taken from its columns
 * @param pageActions actions on the page (creating something)
 */
public record ConsoleList(String id, String group, int order, String legacy, List<String> formerIds,
    ConsoleSource source, List<Tab> tabs, Opens opens, List<ConsoleAction> rowActions,
    List<ConsoleAction> pageActions) implements ConsoleView {

    /** One tab: its name ({@code console.<page>.<tab>}) and its rows. */
    public record Tab(String id, ConsoleSource source) {
        public Tab {
            ConsoleView.requireName(id, "tab");
            Objects.requireNonNull(source, "source must not be null");
        }
    }

    /** The detail page a row opens, its key taken from the column. */
    public record Opens(String page, String column) {
        public Opens {
            ConsoleView.requireName(page, "page");
            Objects.requireNonNull(column, "column must not be null");
        }
    }

    public ConsoleList {
        ConsoleView.requireName(id, "page");
        ConsoleView.requireName(group, "group of " + id);
        ConsoleView.requirePath(legacy, id);
        formerIds = ConsoleView.requireFormer(id, formerIds);
        tabs = List.copyOf(tabs);
        rowActions = List.copyOf(rowActions);
        pageActions = List.copyOf(pageActions);
        if ((source == null) == tabs.isEmpty()) {
            throw new IllegalArgumentException(id + ": a list has either a source or tabs");
        }
        Set<String> seen = new LinkedHashSet<>();
        for (Tab tab : tabs) {
            if (!seen.add(tab.id())) {
                throw new IllegalArgumentException(id + ": tab " + tab.id() + " is declared twice");
            }
        }
    }

    /** Every source of the page: its own, or its tabs'. */
    public List<ConsoleSource> sources() {
        return source != null ? List.of(source) : tabs.stream().map(Tab::source).toList();
    }

    /** Builds a list page. */
    public static final class Builder {
        private final String id;
        private String group;
        private int order;
        private String legacy;
        private final List<String> formerIds = new ArrayList<>();
        private ConsoleSource source;
        private final List<Tab> tabs = new ArrayList<>();
        private Opens opens;
        private final List<ConsoleAction> rowActions = new ArrayList<>();
        private final List<ConsoleAction> pageActions = new ArrayList<>();

        Builder(String id) {
            this.id = id;
        }

        public Builder group(String group) {
            this.group = group;
            return this;
        }

        public Builder order(int order) {
            this.order = order;
            return this;
        }

        /** The page on the old administration that shows the same list. */
        public Builder legacy(String path) {
            this.legacy = path;
            return this;
        }

        public Builder formerIds(String... names) {
            formerIds.addAll(List.of(names));
            return this;
        }

        public Builder source(String template) {
            return source(ConsoleSource.template(template));
        }

        public Builder source(ConsoleSource source) {
            this.source = source;
            return this;
        }

        public Builder tab(String tab, ConsoleSource source) {
            tabs.add(new Tab(tab, source));
            return this;
        }

        /** A row opens the detail page, with the column's value as its key. */
        public Builder opens(String page, String column) {
            this.opens = new Opens(page, column);
            return this;
        }

        public Builder rowAction(String process, Consumer<ConsoleAction.Builder> spec) {
            rowActions.add(ConsoleAction.of(process, spec));
            return this;
        }

        public Builder pageAction(String process) {
            return pageAction(process, action -> {});
        }

        public Builder pageAction(String process, Consumer<ConsoleAction.Builder> spec) {
            pageActions.add(ConsoleAction.of(process, spec));
            return this;
        }

        ConsoleList build() {
            return new ConsoleList(id, group, order, legacy, formerIds, source, tabs, opens, rowActions, pageActions);
        }
    }
}
