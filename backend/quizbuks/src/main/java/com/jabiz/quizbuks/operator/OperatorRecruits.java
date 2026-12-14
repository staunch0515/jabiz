package com.jabiz.quizbuks.operator;

import com.jabiz.param.ParamValues;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.runtime.process.steps.LoadParams;
import com.jabiz.runtime.process.steps.RunTemplate;
import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;

/**
 * Q124 (board O1, plan §1.9): the people an operator's push codes brought, for its page "Recruit Sponsors": those who
 * passed the gate quiz with one of the operator's codes over the last {@link QbParams#OPERATOR_RECRUIT_DAYS} days.
 * Before applying, only the name in their profile and that they have not applied; once they applied to this operator,
 * their company and review as {@code qb.operator.sponsors} shows them. Never an address, a picture or a user id of
 * someone who did not apply.
 *
 * <p>A read-only process and not the template itself, so that the window is the server's: the template
 * ({@value #TEMPLATE}) takes the window's start as a parameter, and only the platform may run it.
 */
public final class OperatorRecruits {

    public static final String PROCESS = "QB_OPERATOR_RECRUITS";
    public static final String TEMPLATE = "qb.operator.recruits";

    /** The most people listed: the window is short, the list is a page, not an export. */
    public static final int MAX_ROWS = 500;

    private static final String PARAMS = "params";
    private static final String ROWS = "rows";
    private static final String SINCE = "since";

    private OperatorRecruits() {}

    public record RecruitsInput() {}

    /**
     * One person. {@code sponsorId} is given only once they applied to the caller's operator (the review is the
     * operator's): what the page's "Review" leads to.
     */
    public record Recruit(String name, Instant passedAt, Instant appliedAt, String reviewStatus, String company,
        String sponsorId) {}

    /** The window's days and start (the server's time), and the people in it, the latest pass first. */
    public record RecruitsOutput(int days, Instant since, List<Recruit> recruits, boolean more) {}

    public static ProcessDefinition<RecruitsInput, RecruitsOutput, ProcessContext> recruits() {
        return ProcessDefinition.define(PROCESS, 1, RecruitsInput.class, RecruitsOutput.class, ProcessContext.class,
            pb -> {
                pb.description("A member reads who passed the gate quiz with its operator's push codes lately (board O1).")
                    .permissions(QbPermissions.OPERATOR_USE)
                    .contextFactory((start, input) -> {
                        ProcessContext ctx = new ProcessContext(start);
                        ctx.put("input", input);
                        return ctx;
                    })
                    .outputMapper(OperatorRecruits::output);
                // The operator is the caller's own (their membership); the template reads through the operator's
                // entry scope as well.
                OperatorChecks.member(pb);
                pb.step("Load the window", LoadParams.<ProcessContext>of(ProcessContext::opTime, PARAMS,
                        QbParams.OPERATOR_RECRUIT_DAYS))
                    .compute("Begin the window", (metadata, ctx) -> ctx.put(SINCE, since(ctx)))
                    .step("Load the people", RunTemplate.<ProcessContext>of(TEMPLATE,
                        ctx -> Map.of("since", ctx.get(SINCE, Instant.class)), ROWS));
            });
    }

    private static int days(ProcessContext ctx) {
        BigDecimal days = ctx.get(PARAMS, ParamValues.class).get(QbParams.OPERATOR_RECRUIT_DAYS, BigDecimal.class);
        return Math.max(1, days.intValue());
    }

    private static Instant since(ProcessContext ctx) {
        return ctx.opTime().minus(Duration.ofDays(days(ctx)));
    }

    @SuppressWarnings("unchecked")
    private static RecruitsOutput output(ProcessContext ctx) {
        List<Map<String, Object>> rows = (List<Map<String, Object>>) ctx.get(ROWS, List.class);
        // The latest pass first (a template has no outer ORDER BY); a person passes once, so no tie matters.
        List<Recruit> recruits = rows.stream()
            .sorted(java.util.Comparator.comparing((Map<String, Object> row) -> instant(row.get("passedAt")),
                java.util.Comparator.nullsLast(java.util.Comparator.reverseOrder())))
            .limit(MAX_ROWS).map(row -> new Recruit(
            text(row.get("name")), instant(row.get("passedAt")), instant(row.get("appliedAt")),
            text(row.get("reviewStatus")), text(row.get("company")), text(row.get("sponsorId")))).toList();
        return new RecruitsOutput(days(ctx), ctx.get(SINCE, Instant.class), recruits, rows.size() > MAX_ROWS);
    }

    private static String text(Object value) {
        return value == null ? null : String.valueOf(value);
    }

    private static Instant instant(Object value) {
        if (value == null) return null;
        if (value instanceof Instant time) return time;
        if (value instanceof java.time.OffsetDateTime time) return time.toInstant();
        return Instant.parse(String.valueOf(value));
    }
}
