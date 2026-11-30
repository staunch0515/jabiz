package com.jabiz.console;

import java.util.ArrayList;
import java.util.List;

/**
 * Controlled business parameters (decision D40) shown together: one person proposes a change, another publishes it
 * ({@code CONTROL_CHANGE_PROPOSE} / {@code CONTROL_CHANGE_PUBLISH}).
 *
 * @param params the parameter keys, each declared in a {@link com.jabiz.param.ControlledParams}
 */
public record ConsoleControlled(String id, String group, int order, List<String> params) implements ConsoleView {

    public ConsoleControlled {
        ConsoleView.requireName(id, "page");
        ConsoleView.requireName(group, "group of " + id);
        params = List.copyOf(params);
        if (params.isEmpty()) {
            throw new IllegalArgumentException(id + ": a controlled page names at least one parameter");
        }
        if (params.stream().distinct().count() != params.size()) {
            throw new IllegalArgumentException(id + ": a parameter is named twice");
        }
    }

    /** Builds a controlled page. */
    public static final class Builder {
        private final String id;
        private String group;
        private int order;
        private final List<String> params = new ArrayList<>();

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

        public Builder params(String... keys) {
            params.addAll(List.of(keys));
            return this;
        }

        ConsoleControlled build() {
            return new ConsoleControlled(id, group, order, params);
        }
    }
}
