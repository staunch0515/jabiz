package com.jabiz.console;

import java.util.Map;
import java.util.Objects;

/**
 * The rows of a list or a tab: a SQL template run with fixed parameters (the user's filters come on top).
 *
 * @param template the template's id
 * @param params   parameters every run passes, by name
 */
public record ConsoleSource(String template, Map<String, Object> params) {

    public ConsoleSource {
        Objects.requireNonNull(template, "template must not be null");
        if (template.isBlank()) {
            throw new IllegalArgumentException("template must not be blank");
        }
        params = Map.copyOf(params);
    }

    public static ConsoleSource template(String template) {
        return new ConsoleSource(template, Map.of());
    }

    /** The same source passing {@code name = value} on every run. */
    public ConsoleSource param(String name, Object value) {
        Map<String, Object> merged = new java.util.LinkedHashMap<>(params);
        merged.put(Objects.requireNonNull(name, "name must not be null"),
            Objects.requireNonNull(value, "value must not be null"));
        return new ConsoleSource(template, merged);
    }
}
