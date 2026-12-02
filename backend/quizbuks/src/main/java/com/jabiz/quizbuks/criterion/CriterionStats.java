package com.jabiz.quizbuks.criterion;

import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.process.steps.HoldLock;
import com.jabiz.runtime.process.steps.QueryEntities;
import com.jabiz.runtime.process.steps.RunTemplate;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/**
 * What a Sponsor is shown of the answers to their custom items (Q119d): {@value #REFRESH}, one Sponsor an item of the
 * daily job {@value #JOB}, counts the takers who answered each item, by option or by range of its breaks, and keeps a
 * count under {@link CriterionRules#MIN_SHOWN} as none. Counted once a day so that two reads a moment apart never
 * tell one person's answer; the Sponsor reads the figures only ({@code qb.sponsor.criteria}), never the answers. Takes
 * the owner's lock (the items' rows are read again under it); no business lock.
 */
public final class CriterionStats {

    public static final String REFRESH = "QB_CRITERION_STATS_REFRESH";
    public static final String JOB = "qb.criterion-stats";
    /** Every day at 18:41 UTC (03:41 in Tokyo). */
    public static final String CRON = "0 41 18 * * *";
    public static final String DUE_TEMPLATE = "qb.system.criterion-stats-due";
    public static final String COUNT_TEMPLATE = "qb.system.criterion-stats";

    public record RefreshInput(@NotNull @Size(max = QbSponsorCriteria.OWNER_LENGTH) String ownerId,
        @NotNull Instant scheduledTime) {}

    /** @param written how many figures were written (new or changed) */
    public record RefreshOutput(int written) {}

    static final String INPUT = "input";
    static final String OUTPUT = "output";
    static final String STORED = "stats.stored";
    static final String COUNTED = "stats.counted";

    private CriterionStats() {
    }

    public static ProcessDefinition<RefreshInput, RefreshOutput, ProcessContext> refresh() {
        return ProcessDefinition.define(REFRESH, 1, RefreshInput.class, RefreshOutput.class, ProcessContext.class,
            pb -> pb
                .description("Counts once a day how many takers answered each of a Sponsor's own questions, by option "
                    + "or range, keeping a small number as none.")
                .permissions(QbPermissions.AUDIENCE_SYSTEM)
                .internal()
                .contextFactory((start, input) -> {
                    ProcessContext ctx = new ProcessContext(start);
                    ctx.put(INPUT, input);
                    return ctx;
                })
                .outputMapper(ctx -> ctx.contains(OUTPUT) ? ctx.get(OUTPUT, RefreshOutput.class) : new RefreshOutput(0))
                .step("Lock the owner's items", HoldLock.<ProcessContext>exclusive(
                    ctx -> QbSponsorCriteria.lockName(input(ctx).ownerId())))
                .step("Load the figures", QueryEntities.<ProcessContext>of(QbSponsorCriteria.STAT_DATASET,
                    ctx -> EntityQuery.builder().where(new QueryPredicate.Eq("ownerId", input(ctx).ownerId()))
                        .limit(Integer.MAX_VALUE).build(), STORED))
                .step("Count", RunTemplate.<ProcessContext>of(COUNT_TEMPLATE,
                    ctx -> Map.of("ownerId", input(ctx).ownerId()), COUNTED))
                .compute("Write the figures", (metadata, ctx) -> write(ctx)));
    }

    static RefreshInput input(ProcessContext ctx) {
        return ctx.get(INPUT, RefreshInput.class);
    }

    static void write(ProcessContext ctx) {
        String owner = input(ctx).ownerId();
        Map<String, EntityInstance> stored = new HashMap<>();
        CriterionProcesses.list(ctx, STORED).forEach(row -> stored.put(row.get("itemId") + "|" + row.get("bucket"),
            row));
        Set<String> seen = new HashSet<>();
        int written = 0;
        for (Map<String, Object> row : counted(ctx)) {
            String item = String.valueOf(row.get("itemId"));
            String bucket = String.valueOf(row.get("bucket"));
            long takers = row.get("takers") instanceof Number n ? n.longValue() : 0L;
            Long shown = CriterionRules.shown(takers);
            String key = item + "|" + bucket;
            seen.add(key);
            EntityInstance had = stored.get(key);
            Map<String, Object> values = new LinkedHashMap<>();
            values.put("takers", shown == null ? null : BigDecimal.valueOf(shown));
            values.put("countedAt", ctx.opTime());
            if (had == null) {
                values.put("ownerId", owner);
                values.put("itemId", item);
                values.put("bucket", bucket);
                ctx.changes().insert(QbSponsorCriteria.STAT, values);
                written++;
            } else if (!Objects.equals(number(had.get("takers")), shown)) {
                ctx.changes().update(QbSponsorCriteria.STAT, had.id(), had.version(), values);
                written++;
            }
        }
        // A figure nobody is counted in any more (every answer cleared, an option nobody chose now) goes.
        stored.forEach((key, row) -> {
            if (!seen.contains(key)) {
                ctx.changes().delete(QbSponsorCriteria.STAT, row.id(), row.version());
            }
        });
        ctx.put(OUTPUT, new RefreshOutput(written));
    }

    private static Long number(Object value) {
        return value instanceof Number n ? n.longValue() : null;
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> counted(ProcessContext ctx) {
        Object rows = ctx.contains(COUNTED) ? ctx.get(COUNTED) : null;
        return rows == null ? List.of() : (List<Map<String, Object>>) rows;
    }
}
