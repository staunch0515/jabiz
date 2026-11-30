package com.jabiz.console;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.function.Consumer;

/**
 * A detail page: one object, named by the parameter {@code key} that its summary and its sections are run with.
 *
 * @param key            the parameter name of the object's id in every template of the page
 * @param summary        the template giving the object's one row
 * @param sections       rows about the object, or a part left on the old administration page
 * @param actions        actions on the object, their inputs taken from the summary's columns
 * @param approvalColumn the summary's column giving the object's pending approval request, or null
 */
public record ConsoleDetail(String id, String group, int order, String legacy, List<String> formerIds, String key,
    String summary, List<Section> sections, List<ConsoleAction> actions, String approvalColumn) implements ConsoleView {

    /**
     * One section ({@code console.<page>.<section>}): a template run with the key, or a part left on the old
     * administration page, whose path has {@code {key}} for the object's id.
     */
    public record Section(String id, String template, String legacyPath) {
        public Section {
            ConsoleView.requireName(id, "section");
            if ((template == null) == (legacyPath == null)) {
                throw new IllegalArgumentException("section " + id + " has either a template or a legacy path");
            }
            ConsoleView.requirePath(legacyPath, "section " + id);
        }
    }

    public ConsoleDetail {
        ConsoleView.requireName(id, "page");
        ConsoleView.requireName(group, "group of " + id);
        ConsoleView.requirePath(legacy, id);
        formerIds = ConsoleView.requireFormer(id, formerIds);
        Objects.requireNonNull(key, id + ": key must not be null");
        Objects.requireNonNull(summary, id + ": summary must not be null");
        sections = List.copyOf(sections);
        actions = List.copyOf(actions);
        Set<String> seen = new LinkedHashSet<>();
        for (Section section : sections) {
            if (!seen.add(section.id())) {
                throw new IllegalArgumentException(id + ": section " + section.id() + " is declared twice");
            }
        }
    }

    /** Every template of the page: its summary and its sections'. */
    public List<String> templates() {
        List<String> templates = new ArrayList<>();
        templates.add(summary);
        sections.stream().map(Section::template).filter(Objects::nonNull).forEach(templates::add);
        return templates;
    }

    /** Builds a detail page. */
    public static final class Builder {
        private final String id;
        private String group;
        private int order;
        private String legacy;
        private final List<String> formerIds = new ArrayList<>();
        private String key;
        private String summary;
        private final List<Section> sections = new ArrayList<>();
        private final List<ConsoleAction> actions = new ArrayList<>();
        private String approvalColumn;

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

        /** The page on the old administration that shows the same object; {@code {key}} stands for its id. */
        public Builder legacy(String path) {
            this.legacy = path;
            return this;
        }

        public Builder formerIds(String... names) {
            formerIds.addAll(List.of(names));
            return this;
        }

        /** The parameter that names the object in every template of the page. */
        public Builder key(String parameter) {
            this.key = parameter;
            return this;
        }

        public Builder summary(String template) {
            this.summary = template;
            return this;
        }

        public Builder section(String section, String template) {
            sections.add(new Section(section, template, null));
            return this;
        }

        /** A part still on the old administration page; {@code path} has {@code {key}} for the object's id. */
        public Builder legacySection(String section, String path) {
            sections.add(new Section(section, null, path));
            return this;
        }

        public Builder action(String process, Consumer<ConsoleAction.Builder> spec) {
            actions.add(ConsoleAction.of(process, spec));
            return this;
        }

        /** The summary's column holding the object's pending approval request (empty when there is none). */
        public Builder approval(String column) {
            this.approvalColumn = column;
            return this;
        }

        ConsoleDetail build() {
            return new ConsoleDetail(id, group, order, legacy, formerIds, key, summary, sections, actions,
                approvalColumn);
        }
    }
}
