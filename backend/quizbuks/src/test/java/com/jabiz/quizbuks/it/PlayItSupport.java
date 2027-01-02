package com.jabiz.quizbuks.it;

import com.jabiz.job.JobDefinition;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.play.AttemptFinishing;
import com.jabiz.quizbuks.play.PublicationStats;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.quizbuks.setup.QbRoles;
import com.jabiz.runtime.job.JobRunner;
import com.jabiz.runtime.test.TestTokens;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Answering integration tests (docs/quizbuks/plans/Q5-answering.md, 测试): real platform users throughout, since the
 * ledger's party is a platform user: sponsors A and B (onboarded), takers U1 (Japan) and U2 (the United States) with a
 * verified address and U3 without. Publications go on at once (the review switch is on), and the development credit
 * stands in for top-ups. Each class installs QuizBuks once, as the publishing tests do; users are made once per
 * schema and found again by name.
 */
abstract class PlayItSupport extends AccountItSupport {

    /** The tables of answering and wallets: ordinary, written only by the processes. */
    static final List<String> PLAY_TABLES = List.of("qb_attempt", "qb_publication_view", "qb_publication_card",
        "qb_publication_stats", "qb_wallet");

    /** The ledger's tables, only ever inserted into. */
    static final List<String> LEDGER_TABLES = List.of("ledger_transaction_version", "ledger_entry_version");

    @Autowired
    JobRunner jobRunner;

    @Autowired
    @Qualifier("qbPublicationStatsJob")
    JobDefinition<PublicationStats.RefreshInput> statsJob;

    @Autowired
    @Qualifier("qbAttemptExpireJob")
    JobDefinition<AttemptFinishing.ExpireInput> expireJob;

    @BeforeEach
    void players() {
        if (query("SELECT 1 FROM sec_user_version WHERE user_name = 'u1-taker'").isEmpty()) {
            autoApprove(true);
            onboard(user("a-sponsor"));
            onboard(user("b-sponsor"));
            profile(user("u1-taker"), "JP");
            profile(user("u2-taker"), "US");
            user("u3-taker");
        }
    }

    /** A platform user by name, made the first time. */
    String user(String name) {
        List<Map<String, Object>> rows = query("SELECT DISTINCT user_id FROM sec_user_version WHERE user_name = ?",
            name);
        return rows.isEmpty() ? createUser(name) : String.valueOf(rows.getFirst().get("user_id"));
    }

    /** A sponsor of the test's own (so that its wallet starts empty), onboarded the first time. */
    String newSponsor(String name) {
        String userId = user(name);
        if (latest("qb_sponsor_version", "onboarding_id", "user_id = '" + userId + "'").isEmpty()) {
            onboard(userId);
        }
        return userId;
    }

    /** As {@link #newSponsor}, the sponsor writing in {@code language} (their main language, the three languages). */
    String newSponsorIn(String name, String language) {
        String userId = user(name);
        if (latest("qb_sponsor_version", "onboarding_id", "user_id = '" + userId + "'").isEmpty()) {
            onboardIn(userId, language);
        }
        return userId;
    }

    /** A taker of the test's own, with a profile in {@code country} (none when null: they see GLOBAL only). */
    String newTaker(String name, String country) {
        String userId = user(name);
        if (country != null && profileOf(userId) == null) {
            profile(userId, country);
        }
        return userId;
    }

    String sponsorA() {
        return user("a-sponsor");
    }

    String sponsorB() {
        return user("b-sponsor");
    }

    String u1() {
        return user("u1-taker");
    }

    String u2() {
        return user("u2-taker");
    }

    String u3() {
        return user("u3-taker");
    }

    /**
     * Starts and submits once, one call after the other, before a test calls the same processes at once: the first
     * use of an input or output type builds its JSON (de)serializer under a lock, a wait BlockHound reports when calls
     * race for it in a fresh application (a test artefact: without BlockHound the others just wait).
     */
    void warmUp() {
        String sponsor = newSponsor("s-warm-up");
        credit(sponsor, 1_000);
        String publicationId = livePublication(sponsor, "Warm-up", Map.of("regions", List.of("GLOBAL")));
        play(newTaker("t-warm-up-" + java.util.UUID.randomUUID(), null), publicationId, true, true);
        call("QB_PUBLICATION_PAUSE", sponsorToken(sponsor), body("publicationId", publicationId)).expectStatus()
            .isOk();
    }

    /** A taker's token, with the permissions of {@code QB_TAKER} and a verified address. */
    /**
     * F-S2c (D8): a certificate issued before issuing paused, as {@code QB_CERTIFICATE_ISSUE} wrote one: the row (only
     * ever inserted) and its document, issued by the holder at the platform (the layout {@code qb.certificate}, the
     * holder's own row as its data). Returns the verify key, which is also the document's number.
     */
    String issuedBefore(String userId, String certification, String holderName, String language) {
        return issuedBefore(userId, certification, holderName, language, Map.of("certificationName",
            "Sponsor Certification"));
    }

    /** As above, with the document's names ({@code certificationName}, a sponsor's {@code issuerName}). */
    String issuedBefore(String userId, String certification, String holderName, String language,
        Map<String, Object> names) {
        String certificateId = java.util.UUID.randomUUID().toString();
        String key = java.util.HexFormat.of().formatHex(java.nio.ByteBuffer.allocate(16)
            .putLong(java.util.UUID.randomUUID().getMostSignificantBits())
            .putLong(java.util.UUID.randomUUID().getLeastSignificantBits()).array());
        java.time.Instant now = clock.instant();
        execute("INSERT INTO qb_certificate (certificate_id, user_id, certification, certification_version, held_from, "
            + "valid_until, holder_name, verify_key, language, issued_at, version) VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, "
            + "?, 1)", certificateId, userId, certification, java.sql.Timestamp.from(now),
            java.sql.Timestamp.from(now.plus(java.time.Duration.ofDays(365))), holderName, key, language,
            java.sql.Timestamp.from(now));
        Map<String, Object> params = new java.util.LinkedHashMap<>(names);
        params.put("certificateId", certificateId);
        params.put("verifyAddress", "/taker/verify/" + key);
        // The holder issued it (the layout shows a reader only the documents they issued); a taker's permissions
        // and the platform's one to issue a document, as QB_CERTIFICATE_ISSUE's subprocess ran.
        List<String> permissions = new ArrayList<>(QbRoles.of(QbRoles.TAKER).permissions());
        permissions.add("document.issue");
        run("DOCUMENT_ISSUE", TestTokens.bearer(tokens, userId, permissions.stream().distinct()
            .toArray(String[]::new)), body("layoutId", "qb.certificate", "params", params, "language", language));
        return key;
    }

    /**
     * F-S2c2b (D1): a revocation of {@code certification} recorded now, as headquarters or an operator wrote one
     * before the certifications were removed; it ends the certificates whose holding began before it.
     */
    void revokedBefore(String userId, String certification) {
        execute("INSERT INTO qb_certification_record (record_id, user_id, certification, certification_version, kind, "
            + "reason, actor, owner, at, version) VALUES (?, ?, ?, 1, 'REVOKED', 'Mistake', 'hq', 'direct', ?, 1)",
            java.util.UUID.randomUUID().toString(), userId, certification, java.sql.Timestamp.from(clock.instant()));
    }

    String taker(String userId) {
        return tokenOf(userId, QbRoles.TAKER);
    }

    /** A sponsor's token as {@code QB_SPONSOR} has it, so that a sponsor may also answer others' quizzes (G1). */
    String sponsorToken(String userId) {
        List<String> permissions = new ArrayList<>(QbRoles.of(QbRoles.SPONSOR).permissions());
        permissions.addAll(QbRoles.of(QbRoles.TAKER).permissions());
        return TestTokens.bearer(tokens, userId, permissions.stream().distinct().toArray(String[]::new));
    }

    void profile(String userId, String country) {
        run("QB_PROFILE_SAVE", TestTokens.bearer(tokens, userId, QbPermissions.ME), body("displayName",
            "Learner " + country, "countryCode", country, "preferredCurrency", "JPY"));
    }

    /** The system's token for its own processes (as the platform's jobs and events run them). */
    String system() {
        return TestTokens.bearer(tokens, "system-test", QbPermissions.PLAY_SYSTEM, QbPermissions.PUBLICATION_SYSTEM,
            QbPermissions.WALLET_DEV_CREDIT);
    }

    /**
     * Credits a sponsor's wallet (the development credit: a top-up without payment); the settlement of what is
     * pending follows by event, delivered here as the platform would.
     */
    Map<String, Object> credit(String sponsorId, long amount) {
        Map<String, Object> output = run("QB_WALLET_DEV_CREDIT", system(), body("sponsorId", sponsorId, "amount",
            amount));
        deliverEvents();
        return output;
    }

    /**
     * Runs the daily reconciliation at {@code at}, after delivering what events are pending; its status. The operators'
     * months are settled by a job these tests switch off, so the wait of F-M12 c's waiting check is put at its longest first
     * (the check is tried in OperatorSettlementReconIT).
     */
    String reconcileRun(Instant at) {
        deliverEvents();
        settlementsAreNotWaitedFor();
        com.jabiz.quizbuks.wallet.Reconciliation.ReconcileOutput output = (com.jabiz.quizbuks.wallet.Reconciliation
            .ReconcileOutput) systemRun("QB_RECONCILE_RUN", body("scheduledTime", at.toString()));
        return output.status();
    }

    /** Runs an {@code internal()} process as the system (D41), as its job or event would; returns its output. */
    @SuppressWarnings("unchecked")
    Object systemRun(String process, Map<String, ?> body) {
        var definition = (com.jabiz.process.ProcessDefinition<Object, Object, com.jabiz.process.ProcessContext>)
            processes.findLatest(process).orElseThrow();
        Object input = inputs.convert(definition.inputType(), (Map<String, Object>) body);
        return asRequest(com.jabiz.context.RequestContext.system(java.util.Locale.ENGLISH, "qb-it"),
            executor.execute(definition, input)).block();
    }

    /** Three tiers over a full score of 5: nothing below 3, 10 Kudos for 3–4, 100 for 5. */
    static List<Object> playTiers() {
        return tiers();
    }

    /**
     * A publication of the sponsor's, live now for a week; {@code overrides} replace fields of the save (regions,
     * budgetCap, maxWinners, tiers, startAt, endAt, timeLimitSec).
     */
    String livePublication(String sponsorId, String name, Map<String, Object> overrides) {
        String token = sponsorToken(sponsorId);
        String versionId = version(token, name + " quiz");
        Instant now = clock.instant();
        Map<String, Object> save = complete(versionId, name, now, now.plus(Duration.ofDays(7)));
        save.put("maxWinners", 1000);
        save.putAll(overrides);
        String publicationId = (String) run("QB_PUBLICATION_SAVE", token, save).get("publicationId");
        Map<String, Object> submitted = run("QB_PUBLICATION_SUBMIT", token, body("publicationId", publicationId));
        assertThat(submitted.get("status")).as("submitted " + submitted).isIn("LIVE", "SCHEDULED");
        return publicationId;
    }

    String livePublication(String sponsorId, String name) {
        return livePublication(sponsorId, name, Map.of());
    }

    Map<String, Object> start(String token, String publicationId) {
        return run("QB_ATTEMPT_START", token, body("publicationId", publicationId));
    }

    /**
     * Answers given by their correctness: {@code right} questions (from the first) answered right, the rest wrong.
     * The quiz of {@link #version}: question 1 has options Paris (1, correct) and Lyon (2); question 2 Tokyo (1,
     * correct) and Osaka (2). Two right: 5 points; the first only: 2; the second only: 3.
     */
    static List<Object> answers(boolean first, boolean second) {
        return List.of(body("questionNo", 1, "selected", List.of(first ? 1 : 2)),
            body("questionNo", 2, "selected", List.of(second ? 1 : 2)));
    }

    /**
     * A submission's input as the App sends it: the attempt and its publication (the queue's key, required; platform
     * decision D45), then {@code more} pairs; {@code answers} among them are written by the version's numbers and
     * sent by this attempt's positions ({@link #shown}).
     */
    static Map<String, Object> submission(String attemptId, Object... more) {
        Map<String, Object> input = body("attemptId", attemptId, "publicationId", String.valueOf(query(
            "SELECT publication_id FROM qb_attempt WHERE attempt_id = ?", attemptId).getFirst().get("publication_id")));
        input.putAll(body(more));
        if (input.get("answers") instanceof List<?> answers) {
            input.put("answers", shown(attemptId, answers));
        }
        return input;
    }

    /**
     * Answers written by the version's option numbers (as the tests name options: Paris is 1) turned into the
     * positions the attempt shows them at, which is what the App sends (Q10b, M1: options are named by position).
     * A question or number the attempt does not have is kept as given, so invalid answers stay invalid.
     */
    /** Where the attempt shows the option numbered {@code versionNo} of question {@code questionNo}: 1..k. */
    static int position(String attemptId, int questionNo, int versionNo) {
        List<List<Integer>> order = com.jabiz.quizbuks.play.Answers.fromJson((String) query(
            "SELECT option_order FROM qb_attempt WHERE attempt_id = ?", attemptId).getFirst().get("option_order"));
        return order.get(questionNo - 1).indexOf(versionNo) + 1;
    }

    @SuppressWarnings("unchecked")
    static List<Object> shown(String attemptId, List<?> answers) {
        List<List<Integer>> order = com.jabiz.quizbuks.play.Answers.fromJson((String) query(
            "SELECT option_order FROM qb_attempt WHERE attempt_id = ?", attemptId).getFirst().get("option_order"));
        List<Object> mapped = new java.util.ArrayList<>();
        for (Object item : answers) {
            Map<String, Object> answer = new LinkedHashMap<>((Map<String, Object>) item);
            Object questionNo = answer.get("questionNo");
            if (questionNo instanceof Integer q && q >= 1 && q <= order.size()
                && answer.get("selected") instanceof List<?> selected) {
                List<Integer> positions = order.get(q - 1);
                List<Object> shownAt = new java.util.ArrayList<>();
                for (Object number : selected) {
                    int index = positions.indexOf(number);
                    shownAt.add(index >= 0 ? (Object) (index + 1) : number);
                }
                answer.put("selected", shownAt);
            }
            mapped.add(answer);
        }
        return mapped;
    }

    Map<String, Object> submit(String token, String attemptId, List<Object> answers) {
        Map<String, Object> input = submission(attemptId);
        if (answers != null) {
            input.put("answers", shown(attemptId, answers));
        }
        return run("QB_ATTEMPT_SUBMIT", token, input);
    }

    /** Starts and submits in one go; returns the submission's output. */
    Map<String, Object> play(String userId, String publicationId, boolean first, boolean second) {
        String token = taker(userId);
        String attemptId = (String) start(token, publicationId).get("attemptId");
        return submit(token, attemptId, answers(first, second));
    }

    /**
     * How many completions moved the publication: a completion reads the card only, and calls the move (which reads
     * the publication) only when it ends or underfunds it (Q10a).
     */
    long moves(String publicationId) {
        return ((Number) query("SELECT count(*) AS n FROM op_process WHERE process_name = ? "
            + "AND input_summary ->> 'publicationId' = ?", "QB_PUBLICATION_COMPLETION_MOVE", publicationId).getFirst()
            .get("n")).longValue();
    }

    Map<String, Object> attempt(String attemptId) {
        return query("SELECT * FROM qb_attempt WHERE attempt_id = ?", attemptId).getFirst();
    }

    /**
     * Both sides of a publication's counters (Q10a4) read in one statement, as one row: the starts' side
     * ({@code starts}, {@code reserved_total}, {@code start_version}), the completions' side ({@code completions},
     * {@code passes}, {@code winners}, {@code released}, {@code spent}, {@code version}) and what derives from both:
     * {@code reserved} = reserved_total - released and {@code in_progress} = starts - completions.
     */
    Map<String, Object> counter(String publicationId) {
        return query("SELECT n.publication_id, s.starts, n.completions, n.passes, n.winners, "
            + "s.reserved_total - n.released AS reserved, n.spent, s.reserved_total, n.released, "
            + "s.starts - n.completions AS in_progress, n.version, s.version AS start_version "
            + "FROM qb_publication_counter n JOIN qb_publication_start_counter s ON s.publication_id = n.publication_id "
            + "WHERE n.publication_id = ?::uuid", publicationId).getFirst();
    }

    Map<String, Object> card(String publicationId) {
        return query("SELECT * FROM qb_publication_card WHERE publication_id = ?::uuid", publicationId).getFirst();
    }

    /** The sponsor's wallet row, or null. */
    Map<String, Object> wallet(String sponsorId) {
        List<Map<String, Object>> rows = query("SELECT * FROM qb_wallet WHERE owner_id = ? AND kind = 'SPONSOR'",
            sponsorId);
        return rows.isEmpty() ? null : rows.getFirst();
    }

    BigDecimal balance(String sponsorId) {
        Map<String, Object> wallet = wallet(sponsorId);
        return wallet == null ? BigDecimal.ZERO : (BigDecimal) wallet.get("balance");
    }

    /** An account's balance in the ledger for a party (credit less debit; null party: every line). */
    static BigDecimal ledger(String account, String party) {
        return (BigDecimal) query("SELECT coalesce(sum(CASE WHEN e.direction = 'CREDIT' THEN e.amount "
            + "ELSE -e.amount END), 0) AS b FROM ledger_entry_version e JOIN ledger_account_version a "
            + "ON a.account_id = e.account_id WHERE a.account_code = ? AND (CAST(? AS text) IS NULL OR "
            + "e.dimension_1 = ?)", account, party, party).getFirst().get("b");
    }

    /** Every posted line's debit less credit, which balances to 0. */
    static BigDecimal ledgerTotal() {
        return (BigDecimal) query("SELECT coalesce(sum(CASE WHEN direction = 'DEBIT' THEN amount ELSE -amount END), "
            + "0) AS b FROM ledger_entry_version").getFirst().get("b");
    }

    /** The lines of the transaction posted for an attempt. */
    static List<Map<String, Object>> postingOf(String attemptId) {
        return query("SELECT t.transaction_id, t.booking_time, t.description, t.reference, t.source_entity, "
            + "t.source_id, a.account_code, e.direction, e.amount, e.dimension_1, e.dimension_2 "
            + "FROM ledger_transaction_version t JOIN ledger_entry_version e ON e.transaction_id = t.transaction_id "
            + "JOIN ledger_account_version a ON a.account_id = e.account_id "
            + "WHERE t.source_entity = 'QbAttempt' AND t.source_id = ? ORDER BY e.line_no", attemptId);
    }

    /** F-M13b: the automatic payment of unpaid invoices switched on (published, four eyes). */
    void autoPayOn() {
        Map<String, Object> change = run("CONTROL_CHANGE_PROPOSE", proposer(), body("targetEntity", "SysParam",
            "values", Map.of("paramKey", QbParams.FEE_AUTO_PAY_ENABLED, "value", "true"), "reason", "F-M13b test"));
        run("CONTROL_CHANGE_PUBLISH", financeAdmin(), body("changeId", change.get("changeId")));
    }

    private static int unpaidInvoiceSeq;

    /** F-M13b: an unpaid postpaid invoice of {@code total} (a eleventh of it tax) issued 40 days ago; its id. */
    String unpaidInvoice(String sponsor, long total) {
        String id = java.util.UUID.randomUUID().toString();
        java.time.Instant issued = clock.instant().minus(java.time.Duration.ofDays(40));
        int n = ++unpaidInvoiceSeq;
        execute("INSERT INTO qb_fee_invoice (invoice_id, invoice_no, sponsor_id, billing_mode, period, amount, tax, "
            + "total, paid_amount, status, issued_at, issued_on, due_on) VALUES (?, ?, ?, 'POSTPAID', ?, ?, ?, ?, 0, "
            + "'OPEN', ?, ?::date, ?::date)", id, "UP-" + n + "-" + id.substring(0, 4), sponsor,
            (1900 + n / 12) + "-" + String.format("%02d", n % 12 + 1), total - total / 11, total / 11, total,
            java.sql.Timestamp.from(issued), issued.toString().substring(0, 10),
            issued.plus(java.time.Duration.ofDays(30)).toString().substring(0, 10));
        return id;
    }

    /** F-M13b: the status of an invoice row. */
    static String invoiceStatus(String invoiceId) {
        return String.valueOf(query("SELECT status FROM qb_fee_invoice WHERE invoice_id = ?", invoiceId).getFirst()
            .get("status"));
    }

    /** Sets the controlled commission rate (four eyes). */
    void feeRate(String rate) {
        Map<String, Object> change = run("CONTROL_CHANGE_PROPOSE", proposer(), body("targetEntity", "SysParam",
            "values", Map.of("paramKey", QbParams.CREATOR_FEE_RATE, "value", rate), "reason", "Commission"));
        run("CONTROL_CHANGE_PUBLISH", financeAdmin(), body("changeId", change.get("changeId")));
    }

    /** Runs the statistics job at {@code at}. */
    JobRunner.Outcome runStats(Instant at) {
        execute("UPDATE jabiz_shedlock SET lock_until = locked_at");
        return jobRunner.run(statsJob, at);
    }

    /** Runs the expiry job at {@code at} as the scheduler would; its outcome and item counts. */
    JobRunner.JobRun runExpire(Instant at) {
        execute("UPDATE jabiz_shedlock SET lock_until = locked_at");
        return jobRunner.execute(expireJob, at);
    }

    /** A feed query as a taker of the country: its items. */
    List<Map<String, Object>> feed(String token, String country, Map<String, Object> more) {
        return feedIn(token, country, more, null);
    }

    /** As {@link #feed}, for a taker whose interface is in {@code language} (null: the server's default). */
    List<Map<String, Object>> feedIn(String token, String country, Map<String, Object> more, String language) {
        Map<String, Object> params = new LinkedHashMap<>();
        params.put("at", clock.instant().toString());
        if (country != null) {
            params.put("country", country);
        }
        params.putAll(more);
        return itemsIn("qb.app.feed", token, Map.of("params", params, "limit", 200), language);
    }

    /**
     * Every sponsor wallet's balance equals the ledger's 2110 for them; every account adds up to 0; the ledger and the
     * temporal tables of content and publishing were only ever inserted into (D-Q5-4).
     */
    static void assertBooksBalance() {
        assertThat(ledgerTotal()).isEqualByComparingTo(BigDecimal.ZERO);
        for (Map<String, Object> wallet : query("SELECT w.owner_id, w.balance, w.held, (SELECT coalesce(sum("
            + "t.dispute_held), 0) FROM qb_topup t WHERE t.sponsor_id = w.owner_id) AS holds FROM qb_wallet w "
            + "WHERE w.kind = 'SPONSOR'")) {
            // The balance (not less what is held: a hold is no ledger movement) is the ledger's.
            assertThat(ledger("2110", (String) wallet.get("owner_id"))).as("wallet of " + wallet.get("owner_id"))
                .isEqualByComparingTo((BigDecimal) wallet.get("balance"));
            assertThat((BigDecimal) wallet.get("held")).as("held of " + wallet.get("owner_id"))
                .isEqualByComparingTo((BigDecimal) wallet.get("holds"));
        }
        for (String table : LEDGER_TABLES) {
            assertThat(query("SELECT coalesce(n_tup_upd, 0) + coalesce(n_tup_del, 0) AS changed "
                + "FROM pg_stat_user_tables WHERE schemaname = current_schema() AND relname = ?", table))
                .as(table).singleElement()
                .satisfies(row -> assertThat(((Number) row.get("changed")).longValue()).as(table).isZero());
        }
    }

    /**
     * Texts by language in the order written. The first language of a new draft's titles becomes its base language,
     * and {@code Map.of} iterates in an order that differs from one JVM run to the next.
     */
    static Map<String, String> texts(String... languageThenText) {
        Map<String, String> texts = new LinkedHashMap<>();
        for (int i = 0; i < languageThenText.length; i += 2) {
            texts.put(languageThenText[i], languageThenText[i + 1]);
        }
        return texts;
    }

    /**
     * How many of the complete, verified and enabled takers meet a publication's conditions, asked one by one as a start
     * asks it ({@code qb.system.audience-match}): what the count says of everybody at once.
     */
    long matchedOneByOne(String publicationId, String sponsor) {
        return latest("qb_profile_version", "profile_id", "country_code IS NOT NULL").stream()
            .map(profile -> (String) profile.get("user_id"))
            .filter(userId -> !userId.equals(sponsor) && canAnswer(userId) && meets(userId, publicationId)).count();
    }

    /** Whether the taker meets the publication's conditions now. */
    boolean meets(String userId, String publicationId) {
        return Boolean.TRUE.equals(items("qb.system.audience-match", com.jabiz.runtime.test.TestTokens.bearer(tokens,
            userId, com.jabiz.quizbuks.QbPermissions.AUDIENCE_SYSTEM), Map.of("params", Map.of("publicationId",
                publicationId, "at", clock.instant().toString()))).getFirst().get("matched"));
    }

    /** An enabled account with a verified address, as the count template asks. */
    static boolean canAnswer(String userId) {
        List<Map<String, Object>> users = latest("sec_user_version", "user_id", "user_id = '" + userId + "'");
        if (users.isEmpty()) {
            return false;
        }
        Map<String, Object> user = users.getFirst();
        return Boolean.TRUE.equals(user.get("enabled")) && user.get("verified_email") != null
            && String.valueOf(user.get("verified_email")).equalsIgnoreCase(String.valueOf(user.get("email")));
    }
}
