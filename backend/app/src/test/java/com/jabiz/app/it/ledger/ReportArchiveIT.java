package com.jabiz.app.it.ledger;

import com.jabiz.entity.Violation;
import com.jabiz.i18n.PlatformErrorCodes;
import com.jabiz.ledger.Direction;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.runtime.BusinessRuleViolationException;
import com.jabiz.runtime.EntityNotFoundException;
import com.jabiz.runtime.ledger.LedgerProcesses;
import com.jabiz.runtime.process.steps.CallProcess;
import com.jabiz.runtime.report.ReportProcesses;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpHeaders;
import org.springframework.test.web.reactive.server.EntityExchangeResult;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Issued reports (docs/design/19-reports.md section 5, ROADMAP 14d-3): a report issued from the ledger is reproduced
 * as the same file after later postings, verifies against the data, can be superseded once; a report over data
 * changed in place is found to differ; reading needs the archive permission and the template's; the archive is
 * append-only.
 */
@SpringBootTest
class ReportArchiveIT extends LedgerItSupport {

    private static final String TRIAL_BALANCE = "jabiz.ledger.account_balances";
    private static final ParameterizedTypeReference<List<Map<String, Object>>> LIST =
        new ParameterizedTypeReference<>() {};

    private ReportProcesses.IssueOutput issue(String template, Map<String, Object> params, String supersedes) {
        return run(ReportProcesses.ISSUE, new ReportProcesses.IssueInput(template, params, null, null, supersedes));
    }

    private ReportProcesses.IssueOutput trialBalance(String supersedes) {
        return issue(TRIAL_BALANCE, Map.of("asOf", clock.instant().plus(Duration.ofDays(1)).toString()), supersedes);
    }

    private String reader() {
        return bearer("report.archive.read", "ledger.read");
    }

    private EntityExchangeResult<byte[]> reproduce(String runId, String format) {
        return client().get().uri("/api/reports/runs/{id}/export?format={format}", runId, format)
            .header(HttpHeaders.AUTHORIZATION, reader())
            .exchange().expectStatus().isOk().expectBody(byte[].class).returnResult();
    }

    private Map<String, Object> verify(String runId) {
        return client().post().uri("/api/reports/runs/{id}/verify", runId)
            .header(HttpHeaders.AUTHORIZATION, reader())
            .exchange().expectStatus().isOk().expectBody(MAP).returnResult().getResponseBody();
    }

    @Test
    void anIssuedReportIsReproducedExactlyAfterLaterPostingsAndVerifies() throws Exception {
        String prefix = prefix();
        openAccounts(prefix, "1000", "4000");
        post(prefix, "1000", Direction.DEBIT, "500", "4000", Direction.CREDIT, "500");
        clock.advance(Duration.ofMinutes(1));
        ReportProcesses.IssueOutput issued = trialBalance(null);
        assertThat(issued.recomputable()).isTrue();
        assertThat(issued.contentHash()).hasSize(64);

        EntityExchangeResult<byte[]> pdf = reproduce(issued.runId(), "pdf");
        byte[] csv = reproduce(issued.runId(), "csv").getResponseBody();

        // Later: more postings, an account renamed... the archive still shows what was issued.
        clock.advance(Duration.ofDays(3));
        post(prefix, "1000", Direction.DEBIT, "7777", "4000", Direction.CREDIT, "7777");
        EntityExchangeResult<byte[]> again = reproduce(issued.runId(), "pdf");

        assertThat(again.getResponseBody()).isEqualTo(pdf.getResponseBody());
        assertThat(again.getResponseHeaders().getFirst("X-Jabiz-Content-Hash")).isEqualTo(issued.contentHash());
        assertThat(reproduce(issued.runId(), "csv").getResponseBody()).isEqualTo(csv);
        String text = new String(csv, StandardCharsets.UTF_8);
        assertThat(text).contains(prefix + "1000").doesNotContain("7777");
        try (PDDocument document = Loader.loadPDF(pdf.getResponseBody())) {
            assertThat(new PDFTextStripper().getText(document)).contains("Trial balance", "Page 1 of");
        }

        Map<String, Object> verification = verify(issued.runId());
        assertThat(verification).containsEntry("verdict", "identical").containsEntry("recomputable", true)
            .containsEntry("currentHash", issued.contentHash());

        Map<String, Object> detail = client().get().uri("/api/reports/runs/{id}", issued.runId())
            .header(HttpHeaders.AUTHORIZATION, reader())
            .exchange().expectStatus().isOk().expectBody(MAP).returnResult().getResponseBody();
        @SuppressWarnings("unchecked")
        Map<String, Object> params = (Map<String, Object>) detail.get("params");
        assertThat(params).containsOnlyKeys("asOf");
        assertThat(query("SELECT count(*) AS n FROM sys_outbox_event WHERE event_type = 'jabiz.report.issued'"
            + " AND payload->>'runId' = ?", issued.runId()).getFirst().get("n")).isEqualTo(1L);
    }

    /**
     * Nothing asked for: the run is pinned to the issue time, also through a template's {@code timeSlice}, and also
     * where the dataset shows the current state only - a change scheduled then and in effect now does not count.
     */
    @Test
    void aRunIsPinnedToItsIssueTime() {
        String sku = "A-" + UUID.randomUUID().toString().substring(0, 8);
        run("IT_PRICE", new com.jabiz.app.it.fixture.ItProcessFixtures.PriceInput(sku, 100,
            clock.instant().plus(Duration.ofHours(1)), 200));
        clock.advance(Duration.ofMinutes(1));
        ReportProcesses.IssueOutput sliced = issue("it.prices_at", Map.of(), null);
        ReportProcesses.IssueOutput current = issue("it.current_prices", Map.of(), null);
        assertThat(current.recomputable()).isTrue();

        clock.advance(Duration.ofHours(2));
        for (ReportProcesses.IssueOutput issued : List.of(sliced, current)) {
            Map<String, Object> verification = client().post().uri("/api/reports/runs/{id}/verify", issued.runId())
                .header(HttpHeaders.AUTHORIZATION, bearer("report.archive.read", "it.query"))
                .exchange().expectStatus().isOk().expectBody(MAP).returnResult().getResponseBody();
            assertThat(verification).containsEntry("verdict", "identical");
            String csv = new String(client().get().uri("/api/reports/runs/{id}/export?format=csv", issued.runId())
                .header(HttpHeaders.AUTHORIZATION, bearer("report.archive.read", "it.query"))
                .exchange().expectStatus().isOk().expectBody(byte[].class).returnResult().getResponseBody(),
                StandardCharsets.UTF_8);
            assertThat(csv).contains(sku + ",100").doesNotContain(sku + ",200");
        }
    }

    // ---------------------------------------------------------------- operations in flight (decision D104)

    /**
     * An operation's records carry the time it started, so one that starts before the issue and commits after it
     * would join the report when it is verified later. It counts in neither, and in the next report.
     */
    @Test
    void aPostingUncommittedAtTheIssueTimeIsInTheNextReportNotInThisOne() throws Exception {
        String prefix = prefix();
        openAccounts(prefix, "1000", "4000");
        post(prefix, "1000", Direction.DEBIT, "500", "4000", Direction.CREDIT, "500");
        clock.advance(Duration.ofMinutes(1));

        ReportProcesses.IssueOutput issued = whilePosting(prefix, "77", () -> {
            clock.advance(Duration.ofSeconds(3));
            return trialBalance(null);
        });

        assertThat(csv(issued)).contains(prefix + "1000").doesNotContain("577");
        assertThat(verify(issued.runId())).containsEntry("verdict", "identical").containsEntry("settled", true);
        clock.advance(Duration.ofSeconds(1));
        assertThat(csv(trialBalance(null))).contains("577");
    }

    @Test
    void reportsIssuedWhilePostingAllVerify() {
        String prefix = prefix();
        openAccounts(prefix, "1000", "4000");
        java.util.concurrent.atomic.AtomicBoolean stop = new java.util.concurrent.atomic.AtomicBoolean();
        List<java.util.concurrent.CompletableFuture<Void>> clients = java.util.stream.IntStream.range(0, 6)
            .mapToObj(i -> java.util.concurrent.CompletableFuture.runAsync(() -> {
                while (!stop.get()) {
                    post(prefix, "1000", Direction.DEBIT, "1", "4000", Direction.CREDIT, "1");
                }
            })).toList();
        List<String> runs = new java.util.ArrayList<>();
        try {
            for (int i = 0; i < 20; i++) {
                clock.advance(Duration.ofMillis(5));
                runs.add(trialBalance(null).runId());
            }
        } finally {
            stop.set(true);
            clients.forEach(java.util.concurrent.CompletableFuture::join);
        }

        assertThat(runs).allSatisfy(run -> assertThat(verify(run)).containsEntry("verdict", "identical"));
    }

    /**
     * After a restore into a new cluster transaction ids start over, and the ids stored before look like
     * transactions still to come: their operations are committed all the same.
     */
    @Test
    void operationsRestoredFromAnotherClusterCount() {
        String prefix = prefix();
        openAccounts(prefix, "1000", "4000");
        execute("ALTER TABLE op_process ALTER COLUMN tx_id SET DEFAULT CAST('9000000000000' AS xid8)");
        try {
            post(prefix, "1000", Direction.DEBIT, "123", "4000", Direction.CREDIT, "123");
        } finally {
            execute("ALTER TABLE op_process ALTER COLUMN tx_id SET DEFAULT pg_current_xact_id()");
        }
        clock.advance(Duration.ofMinutes(1));

        ReportProcesses.IssueOutput issued = trialBalance(null);

        assertThat(csv(issued)).contains(prefix + "1000").contains("123");
        assertThat(verify(issued.runId())).containsEntry("verdict", "identical");
    }

    /**
     * A process that posts, issues and posts again, in one transaction: what it posted before the issue is in the
     * report, what it posts after is not, whatever the snapshot says of the transaction it was taken in.
     */
    @Test
    void aReportIssuedBetweenTwoPostingsOfItsOwnTransactionHoldsTheFirst() {
        String prefix = prefix();
        openAccounts(prefix, "1000", "4000");
        clock.advance(Duration.ofMinutes(1));
        ReportProcesses.IssueInput report = new ReportProcesses.IssueInput(TRIAL_BALANCE,
            Map.of("asOf", clock.instant().plus(Duration.ofDays(1)).toString()), null, null, null);
        ProcessDefinition<String, ReportProcesses.IssueOutput, ProcessContext> process = ProcessDefinition.define(
            "IT_POST_ISSUE_POST", 1, String.class, ReportProcesses.IssueOutput.class, ProcessContext.class, pb -> pb
                .permissions("it.report")
                .contextFactory((start, input) -> new ProcessContext(start))
                .outputMapper(ctx -> ctx.get("issued", ReportProcesses.IssueOutput.class))
                .step("Post", CallProcess.of(LedgerProcesses.POST, 1, ctx -> posting(prefix, "210"), "first"))
                .step("Issue", CallProcess.of(ReportProcesses.ISSUE, 1, ctx -> report, "issued"))
                .step("Post again", CallProcess.of(LedgerProcesses.POST, 1, ctx -> posting(prefix, "430"), "second")));

        ReportProcesses.IssueOutput issued = asRequest(ACCOUNTANT, executor.execute(process, prefix)).block();

        assertThat(csv(issued)).contains(prefix + "1000,").contains("210").doesNotContain("640");
        assertThat(verify(issued.runId())).containsEntry("verdict", "identical");
        assertThat(balances(prefix, clock.instant().plus(Duration.ofDays(1))).get("1000"))
            .isEqualByComparingTo("640");
    }

    private static LedgerProcesses.PostInput posting(String prefix, String amount) {
        java.math.BigDecimal value = new java.math.BigDecimal(amount);
        return new LedgerProcesses.PostInput(null, "it posting", "it-ref", List.of(
            new LedgerProcesses.Line(prefix + "1000", Direction.DEBIT, value),
            new LedgerProcesses.Line(prefix + "4000", Direction.CREDIT, value)));
    }

    /** Runs issued before the commit point was archived are verified by their recorded time alone, and say so. */
    @Test
    void aRunWithoutACommitPointIsVerifiedByTimeAndSaysSo() {
        ReportProcesses.IssueOutput issued = trialBalance(null);
        String older = UUID.randomUUID().toString();
        execute("INSERT INTO sys_report_run SELECT (jsonb_populate_record(NULL::sys_report_run, to_jsonb(r)"
            + " || jsonb_build_object('run_id', ?, 'known_snapshot', NULL, 'known_floor', NULL))).*"
            + " FROM sys_report_run r WHERE run_id = CAST(? AS uuid)", older, issued.runId());

        assertThat(verify(older)).containsEntry("verdict", "identical").containsEntry("settled", false);
    }

    private String csv(ReportProcesses.IssueOutput issued) {
        return new String(reproduce(issued.runId(), "csv").getResponseBody(), StandardCharsets.UTF_8);
    }

    /** Runs {@code work} while a posting has recorded its time and waits, uncommitted, for the account lock. */
    private <T> T whilePosting(String prefix, String amount, java.util.function.Supplier<T> work) throws Exception {
        String key = "hashtextextended('jabiz.ledger.accounts', 0)";
        try (java.sql.Connection other = DB.connect(schema()); java.sql.Statement sql = other.createStatement()) {
            sql.execute("SELECT pg_advisory_lock(" + key + ")");
            java.util.concurrent.CompletableFuture<?> posting = java.util.concurrent.CompletableFuture.supplyAsync(
                () -> post(prefix, "1000", Direction.DEBIT, amount, "4000", Direction.CREDIT, amount));
            T result;
            try {
                org.awaitility.Awaitility.await().atMost(Duration.ofSeconds(10)).until(() -> !query(
                    "SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND NOT granted AND database ="
                    + " (SELECT oid FROM pg_database WHERE datname = current_database())").isEmpty());
                result = work.get();
            } finally {
                sql.execute("SELECT pg_advisory_unlock(" + key + ")");
            }
            posting.get(10, java.util.concurrent.TimeUnit.SECONDS);
            return result;
        }
    }

    @Test
    void aTemplateOfAnotherVersionIsReportedNotRecomputed() {
        ReportProcesses.IssueOutput issued = trialBalance(null);
        // An archived run whose template has changed since: its row, as a run of that earlier version would have it.
        String older = UUID.randomUUID().toString();
        String columns = "template_id, template_source, permissions, scope, title, company, period, language, params,"
            + " parameters, as_of, read_at, known_at, landscape, columns, rows, row_count, content_hash, recomputable,"
            + " issued_by, issued_time, process_seq_id, version";
        execute("INSERT INTO sys_report_run (run_id, template_version, " + columns + ") SELECT CAST(? AS uuid),"
            + " repeat('0', 64), " + columns + " FROM sys_report_run WHERE run_id = CAST(? AS uuid)", older, issued.runId());

        assertThat(verify(older)).containsEntry("verdict", "template_changed")
            .containsEntry("currentVersion", issued.templateVersion());
    }

    @Test
    void aReportOverDataChangedInPlaceDiffers() {
        String name = "soft-" + UUID.randomUUID().toString().substring(0, 8);
        execute("INSERT INTO it_soft (f_id, f_name, is_deleted) VALUES (?, ?, false)", name, name);
        ReportProcesses.IssueOutput issued = issue("it.soft_names", Map.of(), null);
        assertThat(issued.recomputable()).isFalse();

        execute("UPDATE it_soft SET f_name = ? WHERE f_id = ?", name + "-changed", name);

        Map<String, Object> verification = client().post().uri("/api/reports/runs/{id}/verify", issued.runId())
            .header(HttpHeaders.AUTHORIZATION, bearer("report.archive.read", "it.query"))
            .exchange().expectStatus().isOk().expectBody(MAP).returnResult().getResponseBody();
        assertThat(verification).containsEntry("verdict", "differs").containsEntry("recomputable", false);
    }

    @Test
    void aRunIsSupersededOnceByARunOfTheSameTemplate() {
        ReportProcesses.IssueOutput first = trialBalance(null);
        ReportProcesses.IssueOutput second = trialBalance(first.runId());

        List<Map<String, Object>> runs = client().get().uri("/api/reports/runs?template={t}", TRIAL_BALANCE)
            .header(HttpHeaders.AUTHORIZATION, reader())
            .exchange().expectStatus().isOk().expectBody(LIST).returnResult().getResponseBody();
        Map<String, Object> firstSummary = runs.stream().filter(r -> first.runId().equals(r.get("runId")))
            .findFirst().orElseThrow();
        assertThat(firstSummary).containsEntry("supersededBy", second.runId());

        assertThatThrownBy(() -> trialBalance(first.runId()))
            .isInstanceOfSatisfying(BusinessRuleViolationException.class, e -> assertThat(e.violations())
                .extracting(Violation::ruleCode).containsExactly(PlatformErrorCodes.REPORT_ALREADY_SUPERSEDED));
        ReportProcesses.IssueOutput other = issue("jabiz.ledger.currency_balances",
            Map.of("asOf", clock.instant().toString()), null);
        assertThatThrownBy(() -> trialBalance(other.runId()))
            .isInstanceOfSatisfying(BusinessRuleViolationException.class, e -> assertThat(e.violations())
                .extracting(Violation::ruleCode).containsExactly(PlatformErrorCodes.REPORT_SUPERSEDE_MISMATCH));
        assertThatThrownBy(() -> trialBalance(UUID.randomUUID().toString()))
            .isInstanceOf(EntityNotFoundException.class);
    }

    @Test
    void readingNeedsTheArchivePermissionAndTheTemplates() {
        ReportProcesses.IssueOutput issued = trialBalance(null);

        client().get().uri("/api/reports/runs").header(HttpHeaders.AUTHORIZATION, bearer("ledger.read"))
            .exchange().expectStatus().isForbidden();
        client().get().uri("/api/reports/runs/{id}", issued.runId())
            .header(HttpHeaders.AUTHORIZATION, bearer("report.archive.read"))
            .exchange().expectStatus().isNotFound();
        List<Map<String, Object>> visible = client().get().uri("/api/reports/runs")
            .header(HttpHeaders.AUTHORIZATION, bearer("report.archive.read"))
            .exchange().expectStatus().isOk().expectBody(LIST).returnResult().getResponseBody();
        assertThat(visible).extracting(r -> r.get("runId")).doesNotContain(issued.runId());
        client().get().uri("/api/reports/runs/{id}/export?format=docx", issued.runId())
            .header(HttpHeaders.AUTHORIZATION, reader())
            .exchange().expectStatus().isBadRequest();
        client().get().uri("/api/reports/runs/{id}", "not-a-uuid")
            .header(HttpHeaders.AUTHORIZATION, reader())
            .exchange().expectStatus().isNotFound();
    }

    /** An archived run holds the rows its issuer's scope showed: only readers with the same scope read it. */
    @Test
    void aRunIsReadOnlyInTheIssuersScope() {
        String title = "todo-" + UUID.randomUUID().toString().substring(0, 8);
        execute("INSERT INTO todo (id, title, done, owner_id) VALUES (?, ?, false, ?)", title, title, "it-accountant");
        ReportProcesses.IssueOutput issued = issue("it.member_todos", Map.of(), null);

        String sameScope = bearer("report.archive.read", "it.query");
        String otherScope = com.jabiz.runtime.test.TestTokens.bearer(tokens, "someone-else", "report.archive.read",
            "it.query");
        String csv = new String(client().get().uri("/api/reports/runs/{id}/export?format=csv", issued.runId())
            .header(HttpHeaders.AUTHORIZATION, sameScope)
            .exchange().expectStatus().isOk().expectBody(byte[].class).returnResult().getResponseBody(),
            StandardCharsets.UTF_8);
        assertThat(csv).contains(title);
        client().get().uri("/api/reports/runs/{id}/export?format=csv", issued.runId())
            .header(HttpHeaders.AUTHORIZATION, otherScope)
            .exchange().expectStatus().isNotFound();
        List<Map<String, Object>> visible = client().get().uri("/api/reports/runs?template=it.member_todos")
            .header(HttpHeaders.AUTHORIZATION, otherScope)
            .exchange().expectStatus().isOk().expectBody(LIST).returnResult().getResponseBody();
        assertThat(visible).extracting(r -> r.get("runId")).doesNotContain(issued.runId());
    }

    @Test
    void issuingNeedsTheTemplatesPermissionsAndTheArchiveIsAppendOnly() {
        Map<String, Object> refused = client().post().uri("/api/processes/{name}/1", ReportProcesses.ISSUE)
            .header(HttpHeaders.AUTHORIZATION, bearer("report.issue"))
            .header("Idempotency-Key", UUID.randomUUID().toString())
            .bodyValue(Map.of("templateId", TRIAL_BALANCE, "params", Map.of("asOf", Instant.now(clock).toString())))
            .exchange().expectStatus().isForbidden().expectBody(MAP).returnResult().getResponseBody();
        assertThat(refused.toString()).contains("PERMISSION_DENIED");

        ReportProcesses.IssueOutput issued = trialBalance(null);
        assertThatThrownBy(() -> execute("UPDATE sys_report_run SET title = 'x' WHERE run_id = CAST(? AS uuid)",
            issued.runId())).hasMessageContaining("sys_report_run");
        assertThatThrownBy(() -> execute("DELETE FROM sys_report_run WHERE run_id = CAST(? AS uuid)",
            issued.runId())).hasMessageContaining("sys_report_run");
    }
}
