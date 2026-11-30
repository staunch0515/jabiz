package com.jabiz.console;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * A process offered on a page, run at its latest version. Inputs taken from the row (or the detail's summary) are
 * fixed ({@link #input}: ids, versions) or offered as editable first values ({@link #prefill}); the others the user
 * enters in the form the process catalog describes. {@code when} only tells clients when to offer it.
 *
 * @param process    the process's name
 * @param inputs     inputs taken from columns, by input name
 * @param whenColumn the column whose value decides whether the action is offered, or null
 * @param whenValues the values for which it is
 */
public record ConsoleAction(String process, Map<String, Input> inputs, String whenColumn, List<String> whenValues) {

    /** An input taken from a column; {@code fixed}: shown, not changed. */
    public record Input(String column, boolean fixed) {
        public Input {
            Objects.requireNonNull(column, "column must not be null");
        }
    }

    public ConsoleAction {
        Objects.requireNonNull(process, "process must not be null");
        inputs = java.util.Collections.unmodifiableMap(new LinkedHashMap<>(inputs));
        whenValues = whenValues == null ? List.of() : List.copyOf(whenValues);
        if (whenColumn == null && !whenValues.isEmpty()) {
            throw new IllegalArgumentException(process + ": when values without a column");
        }
        if (whenColumn != null && whenValues.isEmpty()) {
            throw new IllegalArgumentException(process + ": when " + whenColumn + " names no value");
        }
    }

    /** Builds one action. */
    public static final class Builder {
        private final String process;
        private final Map<String, Input> inputs = new LinkedHashMap<>();
        private String whenColumn;
        private List<String> whenValues = List.of();

        Builder(String process) {
            this.process = process;
        }

        /** The input takes the column's value and cannot be changed (an id, a version). */
        public Builder input(String input, String column) {
            return put(input, new Input(column, true));
        }

        /** The input starts with the column's value and can be changed (a price, a setting). */
        public Builder prefill(String input, String column) {
            return put(input, new Input(column, false));
        }

        /** Offered only while the column holds one of the values (a display hint). */
        public Builder when(String column, String... values) {
            this.whenColumn = column;
            this.whenValues = List.of(values);
            return this;
        }

        private Builder put(String input, Input value) {
            if (inputs.putIfAbsent(Objects.requireNonNull(input, "input must not be null"), value) != null) {
                throw new IllegalArgumentException(process + ": input " + input + " is given twice");
            }
            return this;
        }

        ConsoleAction build() {
            return new ConsoleAction(process, inputs, whenColumn, whenValues);
        }
    }

    static ConsoleAction of(String process, java.util.function.Consumer<Builder> spec) {
        Builder builder = new Builder(process);
        spec.accept(builder);
        return builder.build();
    }
}
