package com.jabiz.quizbuks.publishing;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Q123e: the prize's name, what the Taker pages show of a prize collected at the Sponsor's place or a digital one
 * (board ⑦: "奖品名 · 值 N 学分"). The Sponsor writes it; a save that leaves it blank takes the first sentence of the
 * prize's description (up to the first line break or full stop, question or exclamation mark; a Latin one only before
 * a space or the end, so "1.5 kg" stays whole: the rule the pages used before the field, decision of 2026-12-03), so that a draft saved without it, as every one was before, still has a
 * name. Pure Java.
 */
public final class PrizeNames {

    /** The longest name, in code points. */
    public static final int LENGTH = 40;

    private static final Pattern END = Pattern.compile("[。．！？\\n]|[.!?](?=\\s|$)");

    private PrizeNames() {}

    /** Whether the reward method has a prize with a name: collected at the Sponsor's place, or digital. */
    public static boolean named(String rewardMethod) {
        return RewardMethod.OFFLINE_REDEEM.equals(rewardMethod) || RewardMethod.DIGITAL_PRIZE.equals(rewardMethod);
    }

    /** The name a save stores: the one written, else the description's first sentence; none for a blank one. */
    public static String of(String written, String description) {
        String name = blank(written);
        return name != null ? name : fromDescription(description);
    }

    /** The first sentence of a description, cut to {@link #LENGTH} with an ellipsis; none for a blank one. */
    public static String fromDescription(String description) {
        String text = blank(description);
        if (text == null) {
            return null;
        }
        var end = END.matcher(text);
        String first = blank(end.find() ? text.substring(0, end.start()) : text);
        if (first == null) {
            return null;
        }
        return first.codePointCount(0, first.length()) <= LENGTH ? first
            : first.substring(0, first.offsetByCodePoints(0, LENGTH - 1)).strip() + "…";
    }

    /**
     * The given translations with a name added in each language that translates the description but not the name,
     * taken from that translation as {@link #fromDescription} takes the base's: used only when the base name was not
     * written either, so that a name taken from the description is translated with it.
     */
    public static Map<String, Map<String, String>> withNames(Map<String, Map<String, String>> given,
        String descriptionField) {
        if (given == null) {
            return null;
        }
        Map<String, Map<String, String>> out = new LinkedHashMap<>();
        given.forEach((language, texts) -> {
            Map<String, String> copy = texts == null ? new LinkedHashMap<>() : new LinkedHashMap<>(texts);
            if (blank(copy.get(PublicationLanguages.PRIZE_NAME)) == null) {
                String name = fromDescription(copy.get(descriptionField));
                if (name != null) {
                    copy.put(PublicationLanguages.PRIZE_NAME, name);
                }
            }
            out.put(language, copy);
        });
        return out;
    }

    private static String blank(String text) {
        return text == null || text.isBlank() ? null : text.strip();
    }
}
