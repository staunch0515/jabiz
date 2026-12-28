package com.jabiz.quizbuks.fee;

import com.jabiz.document.DocumentLayout;
import com.jabiz.entity.EntityDefinition;
import com.jabiz.entity.TemporalRole;
import com.jabiz.entity.Violation;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.identity.CallerChecks;
import com.jabiz.runtime.BusinessRuleViolationException;
import com.jabiz.runtime.EntityNotFoundException;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.document.DocumentProcesses;
import com.jabiz.runtime.process.steps.CallProcess;
import com.jabiz.runtime.process.steps.HoldLock;
import com.jabiz.runtime.process.steps.QueryEntities;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * S-3 (board S28 「账单」, one row per month with its PDF): a Sponsor's monthly statement of the platform's fees. A month
 * may hold many invoices (every prepaid fee is an invoice of its own), so the month's PDF is a platform document of its
 * own ({@value #LAYOUT_ID}), issued the first time it is asked for, once the month is over, and given as archived
 * every time after (never laid out again). {@code QbFeeStatement} says which document run is the month's.
 */
public final class FeeStatements {

    public static final String STATEMENT = "QbFeeStatement";
    public static final String SPONSOR_STATEMENTS = "urn:jabiz:dataset:sponsor:" + STATEMENT;
    public static final String LAYOUT_ID = "qb.fee_statement";
    public static final String DOCUMENT = "QB_FEE_STATEMENT_DOCUMENT";
    public static final String MONTHS_TEMPLATE = "qb.sponsor.fee-months";
    public static final String DOCUMENT_TEMPLATE = "qb.sponsor.fee-statement-doc";
    public static final String LINES_TEMPLATE = "qb.sponsor.fee-statement-lines";

    static final String INPUT = "input";
    static final String FOUND = "statement";
    static final String CHARGES = "charges";
    static final String ISSUED = "issued";

    public static final EntityDefinition STATEMENT_ENTITY = EntityDefinition.define(STATEMENT, eb -> {
        eb.physicalTable("qb_fee_statement");
        eb.primaryKey("statementId");
        eb.field("statementId", f -> f.physicalColumn("statement_id").immutable(true).required(true).generated(true)
            .asSemanticIdentity("urn:jabiz:entity:quizbuks:fee-statement"));
        eb.field("sponsorId", f -> f.physicalColumn("sponsor_id").immutable(true).required(true).processOnly()
            .asText(128));
        eb.field("period", f -> f.physicalColumn("period").immutable(true).required(true).processOnly().asText(7));
        eb.field("documentRunId", f -> f.physicalColumn("document_run_id").immutable(true).required(true)
            .processOnly().asText(36));
        eb.field("documentNo", f -> f.physicalColumn("document_no").immutable(true).processOnly().asText(100));
        eb.field("issuedAt", f -> f.physicalColumn("issued_at").immutable(true).required(true).processOnly()
            .asTemporal(TemporalRole.EVENT_TIME));
        eb.field("version", f -> f.physicalColumn("version").asVersion());
        eb.unique("uk_qb_fee_statement_month", "sponsorId", "period");
        eb.listView("default", lv -> lv
            .columns("sponsorId", "period", "documentNo", "issuedAt")
            .filters("sponsorId", "period", "issuedAt")
            .sorts("issuedAt", "period")
            .defaultSort("issuedAt", false));
    });

    /**
     * The statement: the issuer (the invoice's), the Sponsor, the month and its invoices, a line per kind of fee, the
     * totals, and what is paid and owed as of the issue's day. Its templates read the Sponsor's own datasets.
     */
    public static final DocumentLayout LAYOUT = DocumentLayout.define(LAYOUT_ID, d -> d
        .permissions(QbPermissions.TOPUP)
        .number(DOCUMENT_TEMPLATE, "statementNo")
        .party("issuer", FeeProcesses.ISSUER_TEMPLATE, "name", "address", "registrationNo")
        .party("sponsor", DOCUMENT_TEMPLATE, "company", "contactName")
        .facts(DOCUMENT_TEMPLATE, "period", "issuedOn", "invoices")
        .table(LINES_TEMPLATE, "kind", "count", "amount", "tax", "total")
        .totals(DOCUMENT_TEMPLATE, "amount", "tax", "total")
        // F-M16: the total above is what the month lists; then the granted credit taken off, the net and its tax.
        .facts(DOCUMENT_TEMPLATE, "giftDeducted", "netCharged", "netTax")
        .facts(DOCUMENT_TEMPLATE, "paid", "owed")
        .note("note"));

    public record DocumentInput(@NotBlank @Size(max = 7) String period, @Size(max = 10) String language) {}

    public record DocumentOutput(String period, String documentRunId, String documentNo) {}

    /**
     * The month's statement of one's own: refused (422 {@code QB_FEE_STATEMENT_MONTH}) for a month not over by the
     * server's clock (the fiscal zone's), 404 for a month without one's own fees; issued once under a lock per Sponsor
     * and month (a second request waits for the first and gets its run).
     */
    public static ProcessDefinition<DocumentInput, DocumentOutput, ProcessContext> document(ZoneId zone) {
        return ProcessDefinition.define(DOCUMENT, 1, DocumentInput.class, DocumentOutput.class, ProcessContext.class,
            pb -> pb
                .description("Issues the PDF of a month's statement of one's own platform fees, or gives the one "
                    + "already issued.")
                // The layout's permission, as the invoice's document (its issuer template is the receipts').
                .permissions(QbPermissions.TOPUP)
                .requiresVerifiedEmail()
                .steps(CallerChecks::refuseBanned)
                .contextFactory((start, input) -> {
                    ProcessContext ctx = new ProcessContext(start);
                    ctx.put(INPUT, input);
                    return ctx;
                })
                .outputMapper(FeeStatements::output)
                .compute("Check the month", (metadata, ctx) -> {
                    String period = input(ctx).period();
                    if (!FeeRules.period(period) || period.compareTo(FeeRules.period(ctx.opTime(), zone)) >= 0) {
                        throw refused(period);
                    }
                })
                .step("Take the month's lock", HoldLock.<ProcessContext>exclusive(
                    ctx -> "qb.fee-statement:" + ctx.request().actorId() + ":" + input(ctx).period()))
                .step("Load the statement and the month's fees", QueryEntities.<ProcessContext>all(
                    QueryEntities.query(SPONSOR_STATEMENTS, ctx -> byPeriod(input(ctx).period()), FOUND),
                    QueryEntities.query(QbFees.SPONSOR_CHARGES, ctx -> byPeriod(input(ctx).period()), CHARGES)))
                // Only one's own fees are read: another Sponsor's month and a month without fees are the same 404.
                .compute("Refuse a month without fees", (metadata, ctx) -> {
                    if (FeeGate.list(ctx, FOUND).isEmpty() && FeeGate.list(ctx, CHARGES).isEmpty()) {
                        throw new EntityNotFoundException("No platform fees in " + input(ctx).period());
                    }
                })
                .step("Issue the document", CallProcess.<ProcessContext>when(
                    ctx -> FeeGate.list(ctx, FOUND).isEmpty(), DocumentProcesses.ISSUE, 1,
                    ctx -> new DocumentProcesses.IssueInput(LAYOUT_ID, Map.of("period", input(ctx).period(),
                        "asOfDay", FeeRules.issuedOn(ctx.opTime(), zone)), null, null, input(ctx).language()),
                    ISSUED))
                .compute("Record the statement", (metadata, ctx) -> {
                    if (ctx.contains(ISSUED)) {
                        DocumentProcesses.IssueOutput issued = ctx.get(ISSUED, DocumentProcesses.IssueOutput.class);
                        Map<String, Object> values = new LinkedHashMap<>();
                        values.put("sponsorId", ctx.request().actorId());
                        values.put("period", input(ctx).period());
                        values.put("documentRunId", issued.runId());
                        values.put("documentNo", issued.documentNo());
                        values.put("issuedAt", ctx.opTime());
                        ctx.changes().insert(STATEMENT, values);
                    }
                }));
    }

    static DocumentInput input(ProcessContext ctx) {
        return ctx.get(INPUT, DocumentInput.class);
    }

    static EntityQuery byPeriod(String period) {
        return EntityQuery.builder().where(new QueryPredicate.In("period", List.of(period))).limit(1).build();
    }

    static BusinessRuleViolationException refused(String period) {
        return new BusinessRuleViolationException(new Violation("period", FeeCodes.FEE_STATEMENT_MONTH,
            "The month is not over or has no platform fees", Map.of("period", String.valueOf(period))));
    }

    static DocumentOutput output(ProcessContext ctx) {
        String period = input(ctx).period();
        if (ctx.contains(ISSUED)) {
            DocumentProcesses.IssueOutput issued = ctx.get(ISSUED, DocumentProcesses.IssueOutput.class);
            return new DocumentOutput(period, issued.runId(), issued.documentNo());
        }
        List<EntityInstance> found = FeeGate.list(ctx, FOUND);
        EntityInstance statement = found.isEmpty() ? null : found.getFirst();
        return new DocumentOutput(period, statement == null ? null : statement.get("documentRunId"),
            statement == null ? null : statement.get("documentNo"));
    }

    private FeeStatements() {}
}
