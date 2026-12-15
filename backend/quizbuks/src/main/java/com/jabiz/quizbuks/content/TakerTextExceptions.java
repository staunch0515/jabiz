package com.jabiz.quizbuks.content;

import java.util.Map;

/**
 * The findings of {@link TakerTextCheck} that are not problems, by {@link TakerTextRules.Finding#key()}
 * ({@code template | column | code | field}).
 */
public final class TakerTextExceptions {

    private TakerTextExceptions() {}

    private static final String LEGAL = "Legal texts: the apps pick with pickText(…, LEGAL_ORIGINAL) (English, noted, "
        + "with the Japanese original to switch to; board ㊺), a confirmed exception to the one rule";

    /**
     * Allowed for good, each with its reason. The legal texts go to the apps whole: there they are shown in the
     * reader's language, else in English (noted), with a switch to the Japanese original that governs
     * ({@code LEGAL_ORIGINAL}, board ㊺), a confirmed exception. The other exception, the result's review of the
     * questions in the attempt's language ({@code QbAttempt.language}, {@code PlaySteps.inLanguage}), is not in a
     * template.
     */
    public static final Map<String, String> ALLOWED = Map.ofEntries(
        Map.entry("qb.public.legal-history | changeSummary | WHOLE | QbLegalVersion.changeSummary", LEGAL),
        Map.entry("qb.public.legal-history | title | WHOLE | QbLegalVersion.title", LEGAL),
        Map.entry("qb.public.legal-version | body | WHOLE | QbLegalVersion.body", LEGAL),
        Map.entry("qb.public.legal-version | changeSummary | WHOLE | QbLegalVersion.changeSummary", LEGAL),
        Map.entry("qb.public.legal-version | title | WHOLE | QbLegalVersion.title", LEGAL));

    /**
     * Not yet changed: empty since package 3 of the three languages (session {@code lang-pkg3-templates}) moved every
     * template on it to {@code qb_text} and {@code :__language}. It stays only shrinking: {@code TakerTextCheckIT} caps
     * its size at 0 ({@code PENDING_MAX}); a new finding is fixed, or, if it is truly an exception, goes to
     * {@link #ALLOWED} with its reason after the requester confirms it.
     */
    public static final Map<String, String> PENDING_PACKAGE_3 = Map.of();

    public static boolean excepted(String key) {
        return ALLOWED.containsKey(key) || PENDING_PACKAGE_3.containsKey(key);
    }
}
