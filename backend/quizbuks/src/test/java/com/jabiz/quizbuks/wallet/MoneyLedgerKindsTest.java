package com.jabiz.quizbuks.wallet;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Q119f: the Sponsor's ledger ({@code qb.sponsor.money-ledger}) and its totals ({@code qb.sponsor.money-ledger-summary})
 * classify the postings with one block, word for word; and every source the administrators' monthly report knows
 * ({@code qb.admin.monthly}) is either named in that block or listed here with why it never moves a Sponsor's
 * account (2110, 2160, 2190, 2180). A new kind of posting fails this test until it is placed.
 */
class MoneyLedgerKindsTest {

    private static final Map<String, String> NOT_A_SPONSORS_ACCOUNT = Map.of(
        "QbTransfer", "a taker's transfer: 2120 and Stripe",
        "QbStripePayout", "Stripe's payouts to the platform's bank",
        "QbOperatorSettlement", "an operator's month: 5130 / 2140",
        "QbOperatorWithdrawal", "an operator's withdrawal: 2140 / 1120");

    private static String read(String path) throws IOException {
        try (InputStream in = MoneyLedgerKindsTest.class.getResourceAsStream("/queries/qb/" + path)) {
            assertThat(in).as(path).isNotNull();
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        }
    }

    private static String block(String sql) {
        int begin = sql.indexOf("-- money-ledger:begin");
        int end = sql.indexOf("-- money-ledger:end");
        assertThat(begin).isNotNegative();
        assertThat(end).isGreaterThan(begin);
        return sql.substring(begin, end);
    }

    private static Set<String> sources(String sql) {
        Set<String> names = new TreeSet<>();
        Matcher in = Pattern.compile("src (?:=|IN \\()([^)\\n]*?)(?:\\)| AND| THEN|$)", Pattern.MULTILINE)
            .matcher(sql);
        while (in.find()) {
            Matcher name = Pattern.compile("'(Qb[A-Za-z]+)'").matcher(in.group(1));
            while (name.find()) {
                names.add(name.group(1));
            }
        }
        return names;
    }

    @Test
    void theListAndItsTotalsClassifyWithTheSameBlock() throws IOException {
        assertThat(block(read("sponsor/money-ledger-summary.sql"))).isEqualTo(block(read("sponsor/money-ledger.sql")));
    }

    @Test
    void everySourceOfTheMonthlyReportIsPlaced() throws IOException {
        Set<String> placed = sources(block(read("sponsor/money-ledger.sql")));
        Set<String> monthly = sources(read("admin/monthly.sql"));
        assertThat(monthly).as("the monthly report's sources").isNotEmpty();
        for (String source : monthly) {
            assertThat(placed.contains(source) || NOT_A_SPONSORS_ACCOUNT.containsKey(source))
                .as(source + " is neither a kind of the Sponsor's ledger nor listed as outside it").isTrue();
        }
        assertThat(placed).as("listed as outside yet classified").doesNotContainAnyElementsOf(
            NOT_A_SPONSORS_ACCOUNT.keySet());
    }
}
