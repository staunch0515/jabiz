package com.jabiz.query.custom;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * The result columns a template declares as personal information (header {@code personal:}, decision D85): clients
 * show their values and never keep them. Columns taken {@code from} a personal, sensitive or masked field are
 * personal as well, declared or not; {@link #NONE} ({@code personal: none}) says the template has no other.
 *
 * @param columns the declared columns, as written in {@code results}
 */
public record PersonalColumns(List<String> columns) {

    /** The template declares no personal column beyond those its {@code from} references imply. */
    public static final PersonalColumns NONE = new PersonalColumns(List.of());

    public PersonalColumns {
        columns = List.copyOf(columns);
        Set<String> seen = new LinkedHashSet<>();
        for (String column : columns) {
            if (column == null || column.isBlank()) {
                throw new IllegalArgumentException("personal: a column name must not be blank");
            }
            if (!seen.add(column.toLowerCase(java.util.Locale.ROOT))) {
                throw new IllegalArgumentException("personal: column " + column + " is named twice");
            }
        }
    }

    /** Whether the column is declared, compared case-insensitively like result columns. */
    public boolean declares(String column) {
        return columns.stream().anyMatch(name -> name.equalsIgnoreCase(column));
    }
}
