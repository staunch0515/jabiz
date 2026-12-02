package com.jabiz.quizbuks.achievement;

import java.util.LinkedHashMap;
import java.util.Map;

/** The achievements' rules in plain Java (Q118a2). */
public final class AchievementRules {

    private AchievementRules() {
    }

    /** Texts by language as stored: those not blank, stripped; none when none is left. */
    public static Map<String, String> texts(Map<String, String> given) {
        if (given == null) {
            return null;
        }
        Map<String, String> kept = new LinkedHashMap<>();
        given.forEach((language, text) -> {
            if (text != null && !text.isBlank()) {
                kept.put(language, text.strip());
            }
        });
        return kept.isEmpty() ? null : Map.copyOf(kept);
    }
}
