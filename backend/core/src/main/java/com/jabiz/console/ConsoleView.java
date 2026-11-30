package com.jabiz.console;

import java.util.function.Consumer;
import java.util.regex.Pattern;

/**
 * One page of the administration, described for clients that generate it (docs/design/12-frontend.md section 15,
 * decision D85): which SQL templates it shows and which processes it offers. The columns, filters and forms come from
 * the template and process catalogs; a description only refers to them. Declared by the application as beans.
 *
 * <p>Malformed references (a template, process or column that does not exist) are not refused here: the startup
 * check {@code CONSOLE} reports all of them at once.
 */
public sealed interface ConsoleView permits ConsoleList, ConsoleDetail, ConsoleControlled {

    /** Page and group names: lower case words joined by {@code .}, {@code -} or {@code _}. */
    Pattern NAME = Pattern.compile("[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*");

    /** The page's name: its address and the key of its messages ({@code console.<id>}). */
    String id();

    /** The group the page is shown in ({@code console.group.<group>}). */
    String group();

    /** Its place in the group, lower first; a suggestion to clients. */
    int order();

    /** A list: a table of a template's rows, or tabs of several, with actions on each row. */
    static ConsoleList list(String id, Consumer<ConsoleList.Builder> spec) {
        ConsoleList.Builder builder = new ConsoleList.Builder(id);
        spec.accept(builder);
        return builder.build();
    }

    /** One object: a summary row, sections of rows about it, actions on it and its pending approval. */
    static ConsoleDetail detail(String id, Consumer<ConsoleDetail.Builder> spec) {
        ConsoleDetail.Builder builder = new ConsoleDetail.Builder(id);
        spec.accept(builder);
        return builder.build();
    }

    /** Controlled business parameters, changed with four eyes (decision D40). */
    static ConsoleControlled controlled(String id, Consumer<ConsoleControlled.Builder> spec) {
        ConsoleControlled.Builder builder = new ConsoleControlled.Builder(id);
        spec.accept(builder);
        return builder.build();
    }

    static String requireName(String name, String what) {
        if (name == null || !NAME.matcher(name).matches() || name.length() > 100) {
            throw new IllegalArgumentException(what + " '" + name + "' is not a name (lower case words joined by"
                + " '.', '-' or '_', at most 100 characters)");
        }
        return name;
    }
}
