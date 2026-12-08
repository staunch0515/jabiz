package com.jabiz.quizbuks.messaging;

import com.jabiz.i18n.MessageCatalog;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.function.Function;

/**
 * Writes a message's texts in every language of the application when it is made (Q7-15): the messages
 * {@code qb.msg.<kind>.title} and {@code .body} with their {@code {name}} placeholders filled. So the inbox shows each
 * reader their own language, finds a message by its text in SQL, and a later change of the wording leaves the messages
 * already made as they were.
 */
public final class MessageTexts {

    private final MessageCatalog messages;

    public MessageTexts(MessageCatalog messages) {
        this.messages = messages;
    }

    /** A parameter's value in a language: most are the same in all (amounts, names), some are texts of their own. */
    public interface Value extends Function<Locale, String> {

        static Value of(Object value) {
            String text = value == null ? "" : String.valueOf(value);
            return locale -> text;
        }
    }

    /**
     * A publication's name in each language (Q73b): its card's translation into that language, else into its main
     * language, else the base name.
     */
    public static Value publicationName(com.jabiz.runtime.EntityInstance card) {
        return locale -> {
            String name = com.jabiz.quizbuks.publishing.PublicationLanguages.textIn(card, locale.getLanguage(),
                com.jabiz.quizbuks.publishing.PublicationLanguages.NAME);
            return name == null ? "" : name;
        };
    }

    /**
     * An amount of Kudos in each language: grouped, with the points' name in that language ({@code qb.kudos.unit}:
     * Kudos, 学分, クドス; Q61).
     */
    public Value kudos(Object amount) {
        String number = MailValues.amount(amount);
        return locale -> number + " " + find(KUDOS_UNIT, locale);
    }

    /**
     * An amount of cash in yen, as the boards write it ("¥500"): 1 Kudos is ¥1 (the requirement's decision of 12-08),
     * so the number is the amount's; the unit is the same in every language.
     */
    public static Value yen(Object amount) {
        String number = MailValues.amount(amount);
        return locale -> "¥" + number;
    }

    /**
     * A day as the boards write it, in each language: "1月7日" (Chinese and Japanese), "Jan 7" (English); with its year
     * ("2027年1月7日", "Jan 7, 2027") only when it is not the year of {@code now}. The day only, in UTC: the message is
     * written once, in every language, without the reader's zone. Empty when there is no day.
     */
    public static Value day(Object instant, Instant now) {
        if (instant == null) {
            return locale -> "";
        }
        LocalDate date = switch (instant) {
            case Instant at -> at.atOffset(ZoneOffset.UTC).toLocalDate();
            case java.time.OffsetDateTime at -> at.withOffsetSameInstant(ZoneOffset.UTC).toLocalDate();
            case LocalDate at -> at;
            default -> java.time.OffsetDateTime.parse(String.valueOf(instant)).withOffsetSameInstant(ZoneOffset.UTC)
                .toLocalDate();
        };
        boolean thisYear = date.getYear() == now.atOffset(ZoneOffset.UTC).getYear();
        return locale -> switch (locale.getLanguage()) {
            case "zh", "ja" -> (thisYear ? "" : date.getYear() + "年") + date.getMonthValue() + "月"
                + date.getDayOfMonth() + "日";
            default -> date.format(DateTimeFormatter.ofPattern(thisYear ? "MMM d" : "MMM d, uuuu", Locale.ENGLISH));
        };
    }

    /**
     * A prize as the inbox names it: the first sentence of what the Sponsor wrote of it ("古树普洱试饮装 1 份"), the way the
     * App's {@code prizeName} reads a description; null when they wrote nothing.
     */
    public static String prizeName(Object description) {
        String text = description == null ? "" : String.valueOf(description).strip();
        if (text.isEmpty()) {
            return null;
        }
        String line = text.lines().findFirst().orElse("").strip();
        java.util.regex.Matcher stop = java.util.regex.Pattern.compile("[。！？]|[.!?](?=\\s|$)").matcher(line);
        String first = (stop.find() ? line.substring(0, stop.start()) : line).strip();
        return first.isEmpty() ? null : first;
    }

    /** The message naming the points in each language. */
    public static final String KUDOS_UNIT = "qb.kudos.unit";

    /** A parameter that is itself a message, in each language. */
    public Value message(String code) {
        return locale -> find(code, locale);
    }

    /**
     * The message {@code code} in every supported language, by language code ({@code en}, {@code zh}, {@code ja}),
     * its placeholders filled with {@code params}.
     */
    public Map<String, String> render(String code, Map<String, Value> params) {
        Map<String, String> texts = new LinkedHashMap<>();
        for (Locale locale : messages.supportedLocales()) {
            String text = find(code, locale);
            for (Map.Entry<String, Value> param : params.entrySet()) {
                text = text.replace("{" + param.getKey() + "}", param.getValue().apply(locale));
            }
            texts.put(locale.getLanguage(), text);
        }
        return texts;
    }

    private String find(String code, Locale locale) {
        return messages.find(code, locale).or(() -> messages.find(code, messages.defaultLocale()))
            .orElseThrow(() -> new IllegalStateException("No message " + code));
    }

    /** The codes of a kind of message's title and text. */
    public static String titleCode(String kind) {
        return "qb.msg." + kind + ".title";
    }

    public static String bodyCode(String kind) {
        return "qb.msg." + kind + ".body";
    }
}
