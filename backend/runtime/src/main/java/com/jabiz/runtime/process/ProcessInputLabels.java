package com.jabiz.runtime.process;

import com.jabiz.i18n.MessageCatalog;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;

/**
 * Display names and help of a process and its input (docs/design/12-frontend.md section 2, decision D85), from the
 * message resources:
 * <ul>
 *   <li>{@code process.<process>.description}: what the process does (falls back to the definition's text);</li>
 *   <li>{@code process.<process>.input.<path>}: the name of one input, {@code path} being the component names from
 *       the input record down, joined by dots (the items of a list of records add no segment), falling back to the
 *       shared {@code process.input.<component>} that names a component of that name in any process;</li>
 *   <li>{@code process.<process>.hint.<path>}: optional help for one input.</li>
 * </ul>
 * {@link #localize} writes them into a copy of the input's JSON Schema as {@code title} and {@code description}; the
 * schema stays what {@link ProcessInputSchemas} built, so its validation keywords are unchanged.
 */
public final class ProcessInputLabels {

    private ProcessInputLabels() {}

    public static String descriptionKey(String process) {
        return "process." + process + ".description";
    }

    public static String labelKey(String process, String path) {
        return "process." + process + ".input." + path;
    }

    public static String sharedLabelKey(String component) {
        return "process.input." + component;
    }

    public static String hintKey(String process, String path) {
        return "process." + process + ".hint." + path;
    }

    /** The process's description in the language, or its definition's text. */
    public static String description(String process, String fallback, MessageCatalog messages, Locale locale) {
        return messages.find(descriptionKey(process), locale).orElse(fallback);
    }

    /** The name of one input in the language, if a message gives one. */
    public static Optional<String> label(String process, String path, MessageCatalog messages, Locale locale) {
        return messages.find(labelKey(process, path), locale)
            .or(() -> messages.find(sharedLabelKey(last(path)), locale));
    }

    /** The path of every input property of the schema, parents before their children. */
    public static List<String> paths(Map<String, Object> schema) {
        List<String> paths = new ArrayList<>();
        collect(schema, "", paths);
        return List.copyOf(paths);
    }

    /**
     * A copy of the schema whose properties carry their names ({@code title}) and help ({@code description}) in the
     * language. A property without a message has no {@code title}: the class name a nested record carries otherwise
     * names a type, not the input.
     */
    public static Map<String, Object> localize(Map<String, Object> schema, String process, MessageCatalog messages,
        Locale locale) {
        return copy(schema, "", process, messages, locale);
    }

    @SuppressWarnings("unchecked")
    private static void collect(Map<String, Object> schema, String prefix, List<String> paths) {
        Map<String, Object> object = schema.get("items") instanceof Map<?, ?> items
            ? (Map<String, Object>) items : schema;
        if (!(object.get("properties") instanceof Map<?, ?> properties)) {
            return;
        }
        properties.forEach((name, property) -> {
            String path = prefix + name;
            paths.add(path);
            collect((Map<String, Object>) property, path + ".", paths);
        });
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> copy(Map<String, Object> schema, String prefix, String process,
        MessageCatalog messages, Locale locale) {
        Map<String, Object> copy = new LinkedHashMap<>(schema);
        if (schema.get("items") instanceof Map<?, ?> items) {
            copy.put("items", copy((Map<String, Object>) items, prefix, process, messages, locale));
        }
        if (schema.get("properties") instanceof Map<?, ?> properties) {
            Map<String, Object> localized = new LinkedHashMap<>();
            properties.forEach((name, value) -> {
                String path = prefix + name;
                Map<String, Object> property = copy((Map<String, Object>) value, path + ".", process, messages,
                    locale);
                property.remove("title");
                if (property.get("items") instanceof Map<?, ?> item) {
                    ((Map<String, Object>) item).remove("title");
                }
                label(process, path, messages, locale).ifPresent(label -> property.put("title", label));
                messages.find(hintKey(process, path), locale).ifPresent(hint -> property.put("description", hint));
                localized.put((String) name, property);
            });
            copy.put("properties", localized);
        }
        return copy;
    }

    private static String last(String path) {
        return path.substring(path.lastIndexOf('.') + 1);
    }
}
