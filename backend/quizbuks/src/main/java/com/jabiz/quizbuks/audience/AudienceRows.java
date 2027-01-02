package com.jabiz.quizbuks.audience;

import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinitionBuilder;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.runtime.process.steps.QueryEntities;
import com.jabiz.runtime.process.steps.RunTemplate;

import java.util.List;
import java.util.Map;
import java.util.function.Function;

/**
 * Whether the caller meets a publication's conditions, for a process (the start of an attempt, a view, an exposure, a
 * referral): the same definition the feed and the count are built from, asked of the database
 * ({@value #MATCH_TEMPLATE}), only when the publication has conditions.
 */
public final class AudienceRows {

    public static final String MATCH_TEMPLATE = "qb.system.audience-match";
    private static final String MATCHED = "audience.matched";

    /** The publication's conditions, through the default dataset; none for a null publication. */
    public static <C extends ProcessContext> QueryEntities.Metadata<C> conditions(Function<C, Object> publicationId,
        String targetKey) {
        return QueryEntities.query(QbAudience.CRITERION_DATASET, ctx -> {
            Object id = publicationId.apply(ctx);
            return EntityQuery.builder().where(new QueryPredicate.In("publicationId",
                id == null ? List.of() : List.of(id))).limit(QbAudience.MAX_ROWS).build();
        }, targetKey);
    }

    /**
     * Asks whether the caller meets the conditions read under {@code conditionsKey}; no statement is sent when there
     * are none.
     */
    public static <I, O> void match(ProcessDefinitionBuilder<I, O, ProcessContext> pb,
        Function<ProcessContext, Object> publicationId, String conditionsKey) {
        pb.step("Ask whether the caller meets the conditions", RunTemplate.<ProcessContext>when(
            ctx -> !rows(ctx, conditionsKey).isEmpty(), MATCH_TEMPLATE,
            ctx -> Map.of("publicationId", String.valueOf(publicationId.apply(ctx)), "at", ctx.opTime()), MATCHED));
    }

    /** What {@link #match} found: met when there are no conditions. */
    public static boolean matches(ProcessContext ctx, String conditionsKey) {
        if (rows(ctx, conditionsKey).isEmpty()) {
            return true;
        }
        List<?> found = rows(ctx, MATCHED);
        return !found.isEmpty() && found.getFirst() instanceof Map<?, ?> row && Boolean.TRUE.equals(row.get("matched"));
    }

    private static List<?> rows(ProcessContext ctx, String key) {
        return ctx.contains(key) && ctx.get(key) instanceof List<?> rows ? rows : List.of();
    }

    private AudienceRows() {}
}
