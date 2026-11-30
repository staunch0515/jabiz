package com.jabiz.runtime.console;

import com.jabiz.console.ConsoleView;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/** The application's {@link ConsoleView} beans (docs/design/12-frontend.md section 15), in bean order. */
@Component
public class ConsoleViews {

    private final List<ConsoleView> views;
    private final Map<String, ConsoleView> byId = new LinkedHashMap<>();

    public ConsoleViews(ObjectProvider<ConsoleView> beans) {
        this.views = beans.orderedStream().toList();
        // A duplicate name is reported by the startup check; the first declaration is the one served.
        views.forEach(view -> byId.putIfAbsent(view.id(), view));
    }

    public List<ConsoleView> all() {
        return views;
    }

    /** One view per name: the first declaration of each (the startup check reports a second). */
    public List<ConsoleView> unique() {
        return List.copyOf(byId.values());
    }

    public Optional<ConsoleView> find(String id) {
        return Optional.ofNullable(byId.get(id));
    }
}
