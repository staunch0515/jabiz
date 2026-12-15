package com.jabiz.quizbuks.achievement;

import java.util.Locale;

/**
 * Who the official Sponsor is ({@code qb.achievement.official-owner}), compared one way everywhere: the parameter's
 * value trimmed and lower-cased, blank as none, and a user id matched against it the same way. The templates read the
 * parameter as {@code lower(nullif(trim(value), ''))} (the audit of 2026-12-15, one-source-audit §1.4: the processes
 * and templates compared it in four ways, so a value typed in upper case made the official Sponsor official in some
 * places only). {@code OfficialSponsorSourcesTest} keeps the templates to it.
 */
public final class OfficialSponsor {

    private OfficialSponsor() {
    }

    /** The parameter's value as an id: trimmed, lower-cased; null for none or blank. */
    public static String id(Object value) {
        if (value == null) {
            return null;
        }
        String text = value.toString().strip();
        return text.isEmpty() ? null : text.toLowerCase(Locale.ROOT);
    }

    /** Whether {@code userId} is the official Sponsor named by {@code official}; never while it is unset. */
    public static boolean is(Object official, Object userId) {
        String owner = id(official);
        return owner != null && owner.equals(id(userId));
    }
}
