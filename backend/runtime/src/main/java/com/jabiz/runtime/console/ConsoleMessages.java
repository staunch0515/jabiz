package com.jabiz.runtime.console;

import com.jabiz.console.ConsoleAction;
import com.jabiz.console.ConsoleControlled;
import com.jabiz.console.ConsoleDetail;
import com.jabiz.console.ConsoleList;
import com.jabiz.console.ConsoleView;

import java.util.ArrayList;
import java.util.List;

/** The message keys of a page's names (docs/design/12-frontend.md section 15.1). */
final class ConsoleMessages {

    private ConsoleMessages() {}

    static String page(String page) {
        return "console." + page;
    }

    static String part(String page, String part) {
        return "console." + page + "." + part;
    }

    static String group(String group) {
        return "console.group." + group;
    }

    /** An action's own name; without it the process's name is shown. */
    static String action(String page, String process) {
        return "console." + page + ".action." + process;
    }

    /** The keys a page must have in every language: its name, its group's, its tabs' and sections'. */
    static List<String> required(ConsoleView view) {
        List<String> keys = new ArrayList<>();
        keys.add(page(view.id()));
        keys.add(group(view.group()));
        switch (view) {
            case ConsoleList list -> list.tabs().forEach(tab -> keys.add(part(view.id(), tab.id())));
            case ConsoleDetail detail -> detail.sections().forEach(section -> keys.add(part(view.id(), section.id())));
            case ConsoleControlled controlled -> { }
        }
        return keys;
    }

    static List<ConsoleAction> actions(ConsoleView view) {
        return switch (view) {
            case ConsoleList list -> {
                List<ConsoleAction> all = new ArrayList<>(list.rowActions());
                all.addAll(list.pageActions());
                yield all;
            }
            case ConsoleDetail detail -> detail.actions();
            case ConsoleControlled controlled -> List.of();
        };
    }
}
