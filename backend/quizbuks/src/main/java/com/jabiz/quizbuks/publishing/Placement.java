package com.jabiz.quizbuks.publishing;

import java.util.List;

/**
 * Where a publication appears (S11q 「在哪里出现」, the requester 2026-12-21; docs/quizbuks/plans/impl/PUB-LINK-ONLY.md):
 * in the Takers' home feed, search, the maps and every other list ({@link #FEED}, what every publication was before),
 * or nowhere: only those who have its QR code or link open it ({@link #LINK_ONLY}, a queue at a shop). Its audience
 * conditions apply either way, and the start page and the start are the same; only the lists leave it out. A
 * link-only publication buys no exposures (F-M8): it is shown to nobody else.
 */
public final class Placement {

    public static final String FEED = "FEED";
    public static final String LINK_ONLY = "LINK_ONLY";
    public static final List<String> ALL = List.of(FEED, LINK_ONLY);
    public static final String DICTIONARY = "urn:jabiz:dict:quizbuks:publication-placement";

    /** Whether the placement is {@link #LINK_ONLY}; null (a row from before) is {@link #FEED}. */
    public static boolean linkOnly(Object placement) {
        return LINK_ONLY.equals(placement);
    }

    /** The placement as written; null or blank is {@link #FEED}. */
    public static String of(Object placement) {
        return placement == null || placement.toString().isBlank() ? FEED : placement.toString();
    }

    private Placement() {}
}
