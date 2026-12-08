package com.jabiz.quizbuks.messaging;

import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.time.LocalDate;
import java.util.Locale;

import static org.assertj.core.api.Assertions.assertThat;

/** Walk 12-08 (boards ⑪ ⑪c ⑳b): the inbox writes days, cash and prizes as the boards do. */
class MessageTextsTest {

    private static final Instant NOW = Instant.parse("2026-12-02T05:00:00Z");

    @Test
    void aDayIsTheBoardsMonthAndDayWithItsYearOnlyInAnotherYear() {
        MessageTexts.Value due = MessageTexts.day("2026-12-31T14:59:59Z", NOW);
        assertThat(due.apply(Locale.CHINESE)).isEqualTo("12月31日");
        assertThat(due.apply(Locale.JAPANESE)).isEqualTo("12月31日");
        assertThat(due.apply(Locale.ENGLISH)).isEqualTo("Dec 31");
        MessageTexts.Value next = MessageTexts.day(Instant.parse("2027-01-07T00:00:00Z"), NOW);
        assertThat(next.apply(Locale.CHINESE)).isEqualTo("2027年1月7日");
        assertThat(next.apply(Locale.ENGLISH)).isEqualTo("Jan 7, 2027");
        assertThat(MessageTexts.day(LocalDate.of(2026, 12, 16), NOW).apply(Locale.CHINESE)).isEqualTo("12月16日");
        assertThat(MessageTexts.day(null, NOW).apply(Locale.CHINESE)).isEmpty();
    }

    @Test
    void cashIsWrittenInYenOncePerAmount() {
        assertThat(MessageTexts.yen(500).apply(Locale.CHINESE)).isEqualTo("¥500");
        assertThat(MessageTexts.yen(new java.math.BigDecimal("12000")).apply(Locale.ENGLISH)).isEqualTo("¥12,000");
    }

    @Test
    void aPrizeIsNamedByTheFirstSentenceTheSponsorWrote() {
        assertThat(MessageTexts.prizeName("古树普洱试饮装 1 份")).isEqualTo("古树普洱试饮装 1 份");
        assertThat(MessageTexts.prizeName("古树普洱试饮装 1 份。凭码到店兑换。")).isEqualTo("古树普洱试饮装 1 份");
        assertThat(MessageTexts.prizeName("A tea sampler. Show the code.\nMore")).isEqualTo("A tea sampler");
        assertThat(MessageTexts.prizeName("Version 1.5 sampler")).isEqualTo("Version 1.5 sampler");
        assertThat(MessageTexts.prizeName("  ")).isNull();
        assertThat(MessageTexts.prizeName(null)).isNull();
    }
}
