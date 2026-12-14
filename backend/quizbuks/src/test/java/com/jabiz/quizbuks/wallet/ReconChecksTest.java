package com.jabiz.quizbuks.wallet;

import com.jabiz.quizbuks.QbPermissions;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.math.BigDecimal;
import java.net.URISyntaxException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ReconChecksTest {

    @Test
    void reportsOnlyWhatDiffers() {
        List<ReconChecks.Item> items = ReconChecks.perParty(ReconChecks.SPONSOR_WALLET, List.of(
            Map.of("partyId", "a", "expected", new BigDecimal("100"), "actual", new BigDecimal("90")),
            // The template returns differences only; a row that does not differ is never an item.
            Map.of("partyId", "b", "expected", new BigDecimal("100"), "actual", new BigDecimal("100.0"))));
        assertThat(items).singleElement().satisfies(item -> {
            assertThat(item.partyId()).isEqualTo("a");
            assertThat(item.difference()).isEqualByComparingTo("-10");
        });
    }

    @Test
    void splitsThePendingRewardsIntoCountAndAmount() {
        List<ReconChecks.Item> items = ReconChecks.pending(List.of(Map.of("partyId", "a", "expectedCount", 2L,
            "actualCount", 1L, "expectedAmount", new BigDecimal("200"), "actualAmount", new BigDecimal("200"))));
        assertThat(items).extracting(ReconChecks.Item::check).containsExactly(ReconChecks.SPONSOR_PENDING_COUNT);
    }

    @Test
    void readsCodedRows() {
        List<ReconChecks.Item> items = ReconChecks.coded(List.of(
            Map.of("checkCode", "TOTAL_2110", "expected", 10, "actual", 0),
            Map.of("checkCode", "TOPUP_FEE", "topUpId", "t1", "sponsorId", "s1", "expected", 180, "actual", 0)));
        assertThat(items).extracting(ReconChecks.Item::check).containsExactly(ReconChecks.TOTAL_2110,
            ReconChecks.TOPUP_FEE);
        assertThat(items.get(1).reference()).isEqualTo("t1");
        assertThat(items.get(1).partyId()).isEqualTo("s1");
    }

    /**
     * A code the run does not know fails the run (and qb-reconcile-missing reports it) instead of the check being left
     * out unseen: a typo, a code cut short by its column (as DISTRIBUTION_PRICE_OUT_OF_RANGE was) or a retired one.
     */
    @Test
    void anUnknownCodeFailsTheRun() {
        for (String code : List.of("SOMETHING_ELSE", "DISTRIBUTION_PRICE_OUT_OF_RANG",
            ReconChecks.DISTRIBUTION_PRICE_OUT_OF_RANGE)) {
            assertThatThrownBy(() -> ReconChecks.coded(List.of(
                Map.of("checkCode", "TOTAL_2110", "expected", 10, "actual", 0),
                Map.of("checkCode", code, "expected", 1, "actual", 0))))
                .as(code).isInstanceOf(IllegalStateException.class).hasMessageContaining("'" + code + "'");
        }
        Map<String, Object> noCode = new java.util.HashMap<>(Map.of("expected", 1, "actual", 0));
        assertThatThrownBy(() -> ReconChecks.coded(List.of(noCode))).isInstanceOf(IllegalStateException.class);
    }

    /** A retired code is no longer a check (never written) but stays readable: the sealed summaries name it. */
    @Test
    void aRetiredCodeIsReadableButNotACheck() {
        // Q125c: nothing grants for a lighting any more, so its two checks are retired.
        assertThat(ReconChecks.RETIRED).contains(ReconChecks.DISTRIBUTION_PRICE_OUT_OF_RANGE,
                ReconChecks.LIGHT_GRANTS, ReconChecks.LIGHT_VOIDS)
            .doesNotContainAnyElementsOf(ReconChecks.ALL);
        assertThat(ReconChecks.ALL).doesNotContain(ReconChecks.LIGHT_GRANTS, ReconChecks.LIGHT_VOIDS);
        var entries = new TopUpConfig("default").qbReconCheckDictionary().entries();
        assertThat(entries).filteredOn(e -> ReconChecks.RETIRED.contains(e.code())).hasSize(ReconChecks.RETIRED.size())
            .allSatisfy(e -> {
                assertThat(e.enabled()).isFalse();
                assertThat(e.labels()).hasSize(3);
            });
        assertThat(entries).filteredOn(e -> ReconChecks.ALL.contains(e.code())).hasSize(ReconChecks.ALL.size())
            .allSatisfy(e -> assertThat(e.enabled()).isTrue());
    }

    static Map<String, Object> taker(String party, long balance, long cached, long out, long cachedOut) {
        Map<String, Object> row = new java.util.LinkedHashMap<>();
        row.put("partyId", party);
        row.put("expectedBalance", BigDecimal.valueOf(balance));
        row.put("actualBalance", BigDecimal.valueOf(cached));
        row.put("expectedOut", BigDecimal.valueOf(out));
        row.put("actualOut", BigDecimal.valueOf(cachedOut));
        return row;
    }

    @Test
    void aTakerBehindCountsOnlyWhenTwoRunsInARowFindThem() {
        List<Map<String, Object>> rows = List.of(taker("u1", 100, 90, 0, 0), taker("u2", 50, 50, 30, 0),
            taker("u3", 10, 10, 0, 0));
        // First run: notes only, everyone found resynced; the run is OK.
        ReconChecks.TakerItems first = ReconChecks.takers(rows, java.util.Set.of());
        assertThat(first.items()).extracting(ReconChecks.Item::check).containsOnly(ReconChecks.TAKER_WALLET_LAG);
        assertThat(first.items()).hasSize(2);
        assertThat(first.resync()).containsExactly("u1", "u2");
        ReconChecks.Result notes = ReconChecks.result(first.items(), 10);
        assertThat(notes.status()).isEqualTo(ReconChecks.OK);
        assertThat(notes.differences()).isZero();
        assertThat(notes.total()).isEqualTo(2);
        // Next run: u1 still behind is a difference; u2 was found too, its amount in transfer differs.
        ReconChecks.TakerItems second = ReconChecks.takers(rows, java.util.Set.of("u1", "u2"));
        assertThat(second.items()).extracting(ReconChecks.Item::check)
            .containsExactly(ReconChecks.TAKER_WALLET, ReconChecks.TAKER_IN_TRANSFER);
        ReconChecks.Result diff = ReconChecks.result(second.items(), 10);
        assertThat(diff.status()).isEqualTo(ReconChecks.DIFF);
        assertThat(diff.differences()).isEqualTo(2);
    }

    @Test
    void transfersAreCodedByTransferAndTaker() {
        Map<String, Object> row = new java.util.LinkedHashMap<>();
        row.put("transferId", "tr1");
        row.put("userId", "u1");
        row.put("checkCode", ReconChecks.TRANSFER_LEDGER);
        row.put("expected", BigDecimal.TEN);
        row.put("actual", BigDecimal.ZERO);
        assertThat(ReconChecks.coded(List.of(row))).singleElement().satisfies(item -> {
            assertThat(item.reference()).isEqualTo("tr1");
            assertThat(item.partyId()).isEqualTo("u1");
        });
    }

    @Test
    void aRunWithoutDifferencesIsOk() {
        ReconChecks.Result result = ReconChecks.result(List.of(), 10);
        assertThat(result.status()).isEqualTo(ReconChecks.OK);
        assertThat(result.total()).isZero();
        // Every check by name in the counts (none in the summary: it names only what was found, #702 option B).
        assertThat(result.counts()).hasSize(ReconChecks.ALL.size()).containsEntry("AI_CREDIT", 0)
            .containsEntry("ERASED_NO_CLOSURE", 0).containsEntry("LEDGER_ZERO", 0).containsEntry("TOPUP_FEE", 0);
        assertThat(result.summary()).isEqualTo("{" + ReconChecks.SUMMARY_FORMAT + "}");
    }

    @Test
    void countsEveryDifferenceButKeepsAtMostTheMaximum() {
        List<ReconChecks.Item> found = new ArrayList<>();
        for (int i = 0; i < 5; i++) {
            found.add(new ReconChecks.Item(ReconChecks.SPONSOR_WALLET, "p" + i, null, BigDecimal.ONE,
                BigDecimal.ZERO));
        }
        found.add(new ReconChecks.Item(ReconChecks.LEDGER_ZERO, null, null, BigDecimal.ZERO, BigDecimal.TEN));
        ReconChecks.Result result = ReconChecks.result(found, 3);
        assertThat(result.status()).isEqualTo(ReconChecks.DIFF);
        assertThat(result.items()).hasSize(3);
        assertThat(result.total()).isEqualTo(6);
        assertThat(result.counts()).containsEntry(ReconChecks.SPONSOR_WALLET, 5)
            .containsEntry(ReconChecks.LEDGER_ZERO, 1);
        assertThat(result.summary()).contains("\"SPONSOR_WALLET\":5", "\"LEDGER_ZERO\":1");
    }

    @Test
    void theTakersAreKeptFirstWhenItemsAreCapped() {
        List<ReconChecks.Item> found = new ArrayList<>();
        for (int i = 0; i < 3; i++) {
            found.add(new ReconChecks.Item(ReconChecks.SPONSOR_WALLET, "s" + i, null, BigDecimal.ONE, BigDecimal.TEN));
        }
        found.add(new ReconChecks.Item(ReconChecks.TAKER_WALLET_LAG, "t1", null, BigDecimal.ONE, BigDecimal.TEN));
        found.add(new ReconChecks.Item(ReconChecks.TAKER_WALLET, "t2", null, BigDecimal.ONE, BigDecimal.TEN));
        ReconChecks.Result result = ReconChecks.result(found, 3);
        // The next run reads whom this one found: the notes must survive the cap.
        assertThat(result.items()).extracting(ReconChecks.Item::check).containsExactly(
            ReconChecks.TAKER_WALLET_LAG, ReconChecks.TAKER_WALLET, ReconChecks.SPONSOR_WALLET);
        assertThat(result.total()).isEqualTo(5);
        assertThat(result.differences()).isEqualTo(4);
    }

    /**
     * A code longer than the column it is stored in is cut short by the templates' CAST, and {@link
     * ReconChecks#coded} drops a code it does not know: the check would never be reported. Every code fits the
     * column {@code qb_recon_item_version.check_code}, read from its migration.
     */
    @Test
    void everyCodeFitsTheColumnItIsStoredIn() throws IOException, URISyntaxException {
        Matcher column = Pattern.compile("check_code\\s+varchar\\((\\d+)\\)")
            .matcher(Files.readString(resource("db/migration/V7__quizbuks_topups.sql")));
        assertThat(column.find()).as("check_code's width in V7").isTrue();
        int width = Integer.parseInt(column.group(1));
        assertThat(ReconChecks.ALL).allSatisfy(code -> assertThat(code).as(code).hasSizeLessThanOrEqualTo(width));
    }

    /** Every code a reconciliation template writes is a known one, and fits the width it is cast to there. */
    @Test
    void everyCodeTheTemplatesWriteIsKnownAndFitsItsCast() throws IOException, URISyntaxException {
        Pattern cast = Pattern.compile("CAST\\('([A-Z0-9_]+)' AS varchar\\((\\d+)\\)\\)");
        List<String> found = new ArrayList<>();
        try (Stream<Path> templates = Files.list(resource("queries/qb/system"))) {
            for (Path template : templates.filter(p -> p.getFileName().toString().startsWith("recon-")).toList()) {
                Matcher m = cast.matcher(Files.readString(template));
                while (m.find()) {
                    String code = m.group(1);
                    found.add(code);
                    assertThat(code).as(template.getFileName() + ": " + code)
                        .hasSizeLessThanOrEqualTo(Integer.parseInt(m.group(2)));
                    assertThat(ReconChecks.ALL).as(template.getFileName().toString()).contains(code);
                }
            }
        }
        assertThat(found).as("codes found in the templates").isNotEmpty();
    }

    // ---- F-M14: levels, owners, order (docs/quizbuks/plans/impl/F-M14.md §1.2, §3.1) -----------------------------

    @Test
    void everyCheckHasOneLevelAndAnOwner() {
        assertThat(ReconChecks.ALL).doesNotHaveDuplicates();
        assertThat(ReconChecks.NOTES).allSatisfy(code -> assertThat(ReconChecks.ALL).contains(code));
        assertThat(ReconChecks.ATTENTION).allSatisfy(code -> assertThat(ReconChecks.ALL).contains(code))
            .doesNotContainAnyElementsOf(ReconChecks.NOTES);
        assertThat(ReconChecks.OWNERS.keySet()).allSatisfy(code -> assertThat(ReconChecks.ALL).contains(code));
        assertThat(ReconChecks.ALL).allSatisfy(code -> assertThat(ReconChecks.owner(code)).as(code).isNotBlank());
        // Each level's checks by name (each plan adds its own here, with its level and owner): for attention, the
        // price ranges, the audience fee without its period, a credit with a due fee, a missed automatic payment,
        // F-M10's AI help usage total (owned by the content administrators, leading to the AI page they can open) and
        // F-M15's erased Sponsors' wind-ups; notes, the taker wallet's lag, the distribution fee at its floor, F-M8's
        // unpurchased exposures, F-M12 c's suspended operator's credit to take back, F-M9's AI jobs beyond their
        // reservation and fees an erased Sponsor owes; the rest are differences. How many of each is the code's: the
        // operations table's heading is checked against it (ReconOperationsTableTest), never a number written here.
        assertThat(ReconChecks.ATTENTION).containsExactlyInAnyOrder(ReconChecks.DISTRIBUTION_PRICE_RANGE,
            ReconChecks.AUDIENCE_REFUND_NO_PERIOD, ReconChecks.CREDIT_UNUSED_WITH_DUE, ReconChecks.AUTO_PAY_MISSED,
            ReconChecks.HELP_USAGE_TOTAL, ReconChecks.EXPOSURE_PRICE_RANGE, ReconChecks.ERASED_CLOSE_OPEN,
            ReconChecks.ERASED_NO_CLOSURE);
        assertThat(ReconChecks.NOTES).containsExactlyInAnyOrder(ReconChecks.TAKER_WALLET_LAG,
            ReconChecks.DISTRIBUTION_AT_FLOOR, ReconChecks.EXPOSURE_UNPURCHASED, ReconChecks.OPERATOR_GIFT_CARRY_OPEN,
            ReconChecks.AI_RESERVATION_SHORT, ReconChecks.ERASED_FEE_OWED);
        // F-M15 b: two for attention (a wind-up waiting long, an erased Sponsor with none) and a note (fees an erased
        // Sponsor still owes, finance's to waive); ERASED_GIFT_LEFT is a difference.
        assertThat(ReconChecks.level(ReconChecks.ERASED_GIFT_LEFT)).isEqualTo(ReconChecks.Level.DIFFERENCE);
        assertThat(ReconChecks.owner(ReconChecks.ERASED_CLOSE_OPEN)).isEqualTo(QbPermissions.RECONCILE);
        assertThat(ReconChecks.owner(ReconChecks.ERASED_NO_CLOSURE)).isEqualTo(QbPermissions.RECONCILE);
        assertThat(ReconChecks.owner(ReconChecks.HELP_USAGE_TOTAL)).isEqualTo(QbPermissions.ADMIN_HELP_GAPS);
        assertThat(ReconChecks.link(ReconChecks.HELP_USAGE_TOTAL)).isEqualTo("/qb/ai");
        assertThat(ReconChecks.link(ReconChecks.DISTRIBUTION_PRICE_RANGE)).isEqualTo(ReconTasks.RECONCILIATION_PAGE);
        assertThat(ReconChecks.ALL.stream().filter(c -> ReconChecks.level(c) == ReconChecks.Level.DIFFERENCE))
            .hasSize(ReconChecks.ALL.size() - ReconChecks.ATTENTION.size() - ReconChecks.NOTES.size());
        assertThat(ReconChecks.NOTES).contains(ReconChecks.OPERATOR_GIFT_CARRY_OPEN);
        // F-M12 c: the settlement's checks are differences, owned by finance (qb.reconcile), none for attention.
        for (String check : List.of(ReconChecks.OPERATOR_SETTLEMENT_WAITING, ReconChecks.OPERATOR_SETTLEMENT_COVERAGE,
            ReconChecks.GIFT_RECOVERY, ReconChecks.OPERATOR_CHARGE_NO_OPERATOR)) {
            assertThat(ReconChecks.level(check)).as(check).isEqualTo(ReconChecks.Level.DIFFERENCE);
            assertThat(ReconChecks.owner(check)).as(check).isEqualTo(QbPermissions.RECONCILE);
        }
        assertThat(ReconChecks.level(ReconChecks.OPERATOR_GIFT_CARRY_OPEN)).isEqualTo(ReconChecks.Level.NOTE);
    }

    @Test
    void theLevelDictionaryNamesEveryChecksLevelInThreeLanguages() {
        var entries = new TopUpConfig("default").qbReconLevelDictionary().entries();
        assertThat(entries).extracting(e -> e.code()).containsExactlyInAnyOrderElementsOf(ReconChecks.ALL);
        assertThat(entries).allSatisfy(e -> {
            assertThat(e.labels()).hasSize(3);
            String labels = String.valueOf(e.labels());
            switch (ReconChecks.level(e.code())) {
                case DIFFERENCE -> assertThat(labels).contains("en=Difference");
                case ATTENTION -> assertThat(labels).contains("en=Needs attention");
                case NOTE -> assertThat(labels).contains("en=Note");
            }
        });
    }

    /** Attention and notes alone: the run is OK, nothing is a difference (the gauge and the export see none). */
    @Test
    void attentionAndNotesAloneLeaveTheRunOk() {
        ReconChecks.Result result = ReconChecks.result(List.of(
            new ReconChecks.Item(ReconChecks.DISTRIBUTION_PRICE_RANGE, "op", null, BigDecimal.ZERO, BigDecimal.ONE),
            new ReconChecks.Item(ReconChecks.CREDIT_UNUSED_WITH_DUE, "s", null, BigDecimal.ZERO, BigDecimal.TEN),
            new ReconChecks.Item(ReconChecks.DISTRIBUTION_AT_FLOOR, "s", null, BigDecimal.ZERO, BigDecimal.ONE)), 10);
        assertThat(result.status()).isEqualTo(ReconChecks.OK);
        assertThat(result.differences()).isZero();
        assertThat(result.attention()).isEqualTo(2);
        assertThat(result.total()).isEqualTo(3);
        assertThat(result.checksDiffering()).isZero();
        // One difference more: DIFF, one check differing.
        ReconChecks.Result diff = ReconChecks.result(List.of(
            new ReconChecks.Item(ReconChecks.DISTRIBUTION_PRICE_RANGE, "op", null, BigDecimal.ZERO, BigDecimal.ONE),
            new ReconChecks.Item(ReconChecks.LEDGER_ZERO, null, null, BigDecimal.ZERO, BigDecimal.ONE),
            new ReconChecks.Item(ReconChecks.LEDGER_ZERO, null, "t2", BigDecimal.ZERO, BigDecimal.ONE)), 10);
        assertThat(diff.status()).isEqualTo(ReconChecks.DIFF);
        assertThat(diff.differences()).isEqualTo(2);
        assertThat(diff.checksDiffering()).isEqualTo(1);
    }

    /** Review M5: past the cap, the takers' first, then the differences, those for attention, the notes. */
    @Test
    void aCappedRunKeepsTheDifferencesBeforeAttentionAndNotes() {
        List<ReconChecks.Item> found = new ArrayList<>();
        for (int i = 0; i < 1_005; i++) {
            found.add(new ReconChecks.Item(ReconChecks.DISTRIBUTION_AT_FLOOR, "n" + i, null, BigDecimal.ZERO,
                BigDecimal.ONE));
        }
        for (int i = 0; i < 3; i++) {
            found.add(new ReconChecks.Item(ReconChecks.DISTRIBUTION_PRICE_RANGE, "a" + i, null, BigDecimal.ZERO,
                BigDecimal.ONE));
        }
        for (int i = 0; i < 4; i++) {
            found.add(new ReconChecks.Item(ReconChecks.SPONSOR_WALLET, "d" + i, null, BigDecimal.ONE,
                BigDecimal.TEN));
        }
        found.add(new ReconChecks.Item(ReconChecks.TAKER_WALLET_LAG, "t", null, BigDecimal.ONE, BigDecimal.TEN));
        ReconChecks.Result result = ReconChecks.result(found, WalletLimits.MAX_RECON_ITEMS);
        assertThat(result.items()).hasSize(WalletLimits.MAX_RECON_ITEMS);
        assertThat(result.items().subList(0, 8)).extracting(ReconChecks.Item::check).containsExactly(
            ReconChecks.TAKER_WALLET_LAG, ReconChecks.SPONSOR_WALLET, ReconChecks.SPONSOR_WALLET,
            ReconChecks.SPONSOR_WALLET, ReconChecks.SPONSOR_WALLET, ReconChecks.DISTRIBUTION_PRICE_RANGE,
            ReconChecks.DISTRIBUTION_PRICE_RANGE, ReconChecks.DISTRIBUTION_PRICE_RANGE);
        assertThat(result.counts()).containsEntry(ReconChecks.DISTRIBUTION_AT_FLOOR, 1_005)
            .containsEntry(ReconChecks.SPONSOR_WALLET, 4);
        assertThat(result.total()).isEqualTo(1_013);
    }

    /**
     * The summary is the counts of the checks that found something, as JSON, in a column of 2,000 characters (V7, sealed:
     * its type cannot change, D58). With every check at five digits it fits with 150 characters to spare (F-M14 §2: the
     * next check added sees this first; #702 with #701: 69 checks at seven digits no longer had that room).
     */
    @Test
    void theSummaryFitsItsColumnWithRoomToSpare() {
        Map<String, Integer> counts = new java.util.TreeMap<>();
        ReconChecks.ALL.forEach(code -> counts.put(code, 99_999));
        String summary = ReconChecks.summary(counts);
        assertThat(summary).as("the summary with every check found at five digits").doesNotContain(
            ReconChecks.SUMMARY_TRUNCATED);
        assertThat(summary.length()).isLessThanOrEqualTo(ReconChecks.SUMMARY_MAX - 150);
    }

    /** Only the checks that found something are named; a reader counts a check not named as 0 (#702, option B). */
    @Test
    void theSummaryNamesOnlyTheChecksThatFoundSomething() {
        assertThat(ReconChecks.result(List.of(), 10).summary()).isEqualTo("{" + ReconChecks.SUMMARY_FORMAT + "}");
        ReconChecks.Result result = ReconChecks.result(List.of(
            new ReconChecks.Item(ReconChecks.SPONSOR_WALLET, "u1", null, BigDecimal.ONE, BigDecimal.TEN),
            new ReconChecks.Item(ReconChecks.SPONSOR_WALLET, "u2", null, BigDecimal.ONE, BigDecimal.TEN),
            new ReconChecks.Item(ReconChecks.CASH_ACCOUNT, "u1", null, BigDecimal.ONE, BigDecimal.TEN)), 10);
        assertThat(result.summary()).isEqualTo("{" + ReconChecks.SUMMARY_FORMAT + ",\"CASH_ACCOUNT\":1,"
            + "\"SPONSOR_WALLET\":2}");
        assertThat(result.truncated()).isFalse();
        // The counts in the result are still every check's (the run's item count and levels come from them).
        assertThat(result.counts()).containsEntry(ReconChecks.TOTAL_2110, 0).hasSize(ReconChecks.ALL.size());
    }

    /**
     * A summary that would not fit is cut, never failing the insert: the differences first, then those for attention,
     * then the notes, with the truncated mark (the run's item count holds every item; the summary is only for showing).
     */
    @Test
    void aSummaryTooLongIsCutKeepingTheDifferencesFirst() {
        Map<String, Integer> counts = new java.util.TreeMap<>();
        ReconChecks.ALL.forEach(code -> counts.put(code, Integer.MAX_VALUE));
        String summary = ReconChecks.summary(counts);
        assertThat(summary.length()).isLessThanOrEqualTo(ReconChecks.SUMMARY_MAX);
        assertThat(summary).startsWith("{" + ReconChecks.SUMMARY_FORMAT + "," + ReconChecks.SUMMARY_TRUNCATED + ",");
        java.util.Set<String> kept = ReconChecks.ALL.stream().filter(code -> summary.contains("\"" + code + "\":"))
            .collect(java.util.stream.Collectors.toSet());
        assertThat(kept).isNotEmpty().hasSizeLessThan(ReconChecks.ALL.size());
        // Every difference is kept before any attention or note is.
        boolean someLowerKept = kept.stream().anyMatch(code -> ReconChecks.level(code) != ReconChecks.Level.DIFFERENCE);
        if (someLowerKept) {
            assertThat(ReconChecks.ALL.stream().filter(code -> ReconChecks.level(code) == ReconChecks.Level.DIFFERENCE))
                .allSatisfy(code -> assertThat(kept).contains(code));
        }
        boolean someNoteKept = kept.stream().anyMatch(code -> ReconChecks.level(code) == ReconChecks.Level.NOTE);
        if (someNoteKept) {
            assertThat(ReconChecks.ALL.stream().filter(code -> ReconChecks.level(code) != ReconChecks.Level.NOTE))
                .allSatisfy(code -> assertThat(kept).contains(code));
        }
        // Still JSON the pages read, the kept codes in order.
        assertThat(summary).endsWith("}");
        ReconChecks.Result result = new ReconChecks.Result(ReconChecks.DIFF, List.of(), Map.copyOf(counts), summary);
        assertThat(result.truncated()).isTrue();
    }

    /** A cut summary keeps the differences when only the differences fit, and cuts within them by code. */
    @Test
    void aCutWithinTheDifferencesKeepsTheEarliestCodes() {
        Map<String, Integer> counts = new java.util.TreeMap<>();
        ReconChecks.ALL.forEach(code -> counts.put(code, 9_999_999));
        String summary = ReconChecks.summary(counts, 400);
        assertThat(summary.length()).isLessThanOrEqualTo(400);
        assertThat(ReconChecks.ALL.stream().filter(code -> summary.contains("\"" + code + "\":")))
            .isNotEmpty().allSatisfy(code -> assertThat(ReconChecks.level(code)).isEqualTo(ReconChecks.Level.DIFFERENCE));
    }

    /**
     * The source key of a task for attention ({@code recon-attn:<check>:<object>}) fits the task's column
     * ({@code sys_task_version.source_key}, 200, the platform's V14): {@code recon-attn:} (11), a check (at most 30), a
     * colon and an object (a reference of at most 100 or a party of at most 128, the items' columns). The jobs' item key
     * is its md5 (32), within the platform's 36.
     */
    @Test
    void anAttentionTasksSourceFitsItsColumn() {
        String longest = ReconChecks.ALL.stream().max(java.util.Comparator.comparingInt(String::length)).orElseThrow();
        assertThat(ReconTasks.sourceKey(longest, null, "x".repeat(128))).hasSizeLessThanOrEqualTo(200);
        assertThat(ReconTasks.sourceKey(ReconChecks.DISTRIBUTION_PRICE_RANGE, "op-1", null))
            .isEqualTo("recon-attn:DISTRIBUTION_PRICE_RANGE:op-1");
        assertThat(ReconTasks.sourceKey(ReconChecks.CREDIT_UNUSED_WITH_DUE, "s-1", "ref"))
            .isEqualTo("recon-attn:CREDIT_UNUSED_WITH_DUE:ref");
        assertThat(ReconTasks.sourceKey(ReconChecks.LEDGER_ZERO, null, null)).isEqualTo("recon-attn:LEDGER_ZERO:-");
    }

    /** Review L6: every check for attention has its task's title, naming it in words, in the three languages. */
    @Test
    void everyCheckForAttentionHasItsTasksTitle() throws IOException, URISyntaxException {
        for (String language : List.of("zh", "ja", "en")) {
            java.util.Properties messages = new java.util.Properties();
            try (var in = Files.newBufferedReader(resource("messages_" + language + ".properties"))) {
                messages.load(in);
            }
            assertThat(ReconChecks.ATTENTION).allSatisfy(check -> assertThat(messages.getProperty(
                ReconTasks.ATTENTION_TITLE + "." + check)).as(language + " " + check).isNotBlank()
                .doesNotContain(check));
        }
    }

    private static Path resource(String name) throws URISyntaxException {
        var url = ReconChecksTest.class.getClassLoader().getResource(name);
        assertThat(url).as(name).isNotNull();
        return Path.of(url.toURI());
    }

    /** F-M10: the help's usage check names the month and what was counted; it needs attention (not a difference). */
    @Test
    void theHelpUsageTotalCheckIsReadFromItsTemplateAsADifference() {
        assertThat(ReconChecks.ALL).contains(ReconChecks.HELP_USAGE_TOTAL);
        assertThat(ReconChecks.level(ReconChecks.HELP_USAGE_TOTAL)).isEqualTo(ReconChecks.Level.ATTENTION);
        List<ReconChecks.Item> items = ReconChecks.coded(List.of(Map.of("checkCode", "HELP_USAGE_TOTAL",
            "reference", "2026-10:costMicros", "expected", new BigDecimal("1500000"), "actual", new BigDecimal("1250000"))));
        assertThat(items).singleElement().satisfies(item -> {
            assertThat(item.check()).isEqualTo("HELP_USAGE_TOTAL");
            assertThat(item.reference()).isEqualTo("2026-10:costMicros");
            assertThat(item.difference()).isEqualByComparingTo("-250000");
        });
        // For attention, not a difference: the run stays OK (no alert, the journal export is not stopped); its owner is
        // asked once for the month and the measure.
        ReconChecks.Result result = ReconChecks.result(items, 10);
        assertThat(result.status()).isEqualTo(ReconChecks.OK);
        assertThat(result.differences()).isZero();
        assertThat(result.items()).hasSize(1);
    }
}
