package com.jabiz.quizbuks.consult;

import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.process.steps.HoldLock;
import com.jabiz.runtime.process.steps.QueryEntities;
import com.jabiz.runtime.process.steps.RunTemplate;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;

/**
 * What the consultations need beside the asking: the daily deletion of the ones past their keeping
 * ({@code qb.ai.consult.retention-days} since they started, a year as the requester set it, 2026-12-18), and the
 * administrators' opening of one (board B12: each opening is a run of {@value #OPEN}, so it is recorded; the
 * conversations are not readable otherwise).
 */
public final class ConsultUpkeep {

    public static final String RETENTION = "QB_AI_CONSULT_RETENTION";
    public static final String RETENTION_JOB = "qb.ai-consult-retention";
    /** 19:33 UTC (04:33 in Tokyo), after the help's jobs. */
    public static final String RETENTION_CRON = "0 33 19 * * *";
    public static final String RETENTION_DUE = "qb.system.ai-consult-retention-due";
    public static final String OPEN = "QB_AI_CONSULT_OPEN";

    /** The messages one retention run deletes of a consultation (more than a consultation may have). */
    public static final int DELETE_BATCH = 200;

    static final String INPUT = "input";
    static final String CONSULT = "consult";
    static final String MESSAGES = "messages";
    static final String DUE = "due";

    public record ItemInput(@NotBlank @Size(max = QbConsult.ID_LENGTH) String consultId) {}

    public record ItemOutput(boolean done) {}

    public record OpenInput(@NotNull java.util.UUID consultId) {}

    /** One message as the administrators' page shows it: the AI's is its stored JSON document. */
    public record OpenMessage(long seq, String role, String body, String jobStatus, Instant createdAt) {}

    public record OpenOutput(String consultId, String channel, String sponsorId, String language, long answers,
        String status, String industry, String pain, String summary, boolean becameSponsor, Instant createdAt,
        List<OpenMessage> messages) {}

    private ConsultUpkeep() {}

    public static ProcessDefinition<ItemInput, ItemOutput, ProcessContext> retention() {
        return ProcessDefinition.define(RETENTION, 1, ItemInput.class, ItemOutput.class, ProcessContext.class, pb -> pb
            .description("Deletes an AI consultation past its keeping, with its messages.")
            .permissions(QbPermissions.AI_SYSTEM)
            .internal()
            .contextFactory((start, input) -> {
                ProcessContext ctx = new ProcessContext(start);
                ctx.put(INPUT, input);
                return ctx;
            })
            .outputMapper(ctx -> new ItemOutput(due(ctx) != null))
            .step("Lock the consultation", HoldLock.<ProcessContext>exclusive(ctx -> QbConsult.lock(consultId(ctx))))
            .step("Read whether it is due", RunTemplate.<ProcessContext>of(RETENTION_DUE,
                ctx -> Map.of("consultId", consultId(ctx), "at", ctx.opTime()), DUE))
            .step("Load it", QueryEntities.<ProcessContext>all(
                QueryEntities.query(QbConsult.defaultDataset(QbConsult.CONSULT), ctx -> EntityQuery.builder()
                    .where(new QueryPredicate.Eq("consultId", due(ctx) == null ? "" : consultId(ctx))).limit(1)
                    .build(), CONSULT),
                QueryEntities.query(QbConsult.defaultDataset(QbConsult.MESSAGE), ctx -> EntityQuery.builder()
                    .where(new QueryPredicate.Eq("consultId", due(ctx) == null ? "" : consultId(ctx)))
                    .limit(DELETE_BATCH).build(), MESSAGES)))
            .compute("Delete it", (metadata, ctx) -> {
                List<EntityInstance> messages = rows(ctx, MESSAGES);
                for (EntityInstance message : messages) {
                    ctx.changes().delete(QbConsult.MESSAGE, message.id(), message.version());
                }
                List<EntityInstance> consult = rows(ctx, CONSULT);
                if (!consult.isEmpty() && messages.size() < DELETE_BATCH) {
                    ctx.changes().delete(QbConsult.CONSULT, consult.getFirst().id(), consult.getFirst().version());
                }
            }));
    }

    public static ProcessDefinition<OpenInput, OpenOutput, ProcessContext> open() {
        return ProcessDefinition.define(OPEN, 1, OpenInput.class, OpenOutput.class, ProcessContext.class, pb -> pb
            .description("Opens an AI consultation's conversation for an administrator; each opening is recorded.")
            .permissions(QbPermissions.AI_CONSULT_READ)
            .contextFactory((start, input) -> {
                ProcessContext ctx = new ProcessContext(start);
                ctx.put(INPUT, input);
                return ctx;
            })
            .outputMapper(ConsultUpkeep::opened)
            .step("Load it", QueryEntities.<ProcessContext>all(
                QueryEntities.query(QbConsult.defaultDataset(QbConsult.CONSULT), ctx -> EntityQuery.builder()
                    .where(new QueryPredicate.Eq("consultId", openId(ctx))).limit(1).build(), CONSULT),
                QueryEntities.query(QbConsult.defaultDataset(QbConsult.MESSAGE), ctx -> EntityQuery.builder()
                    .where(new QueryPredicate.Eq("consultId", openId(ctx))).limit(DELETE_BATCH).build(), MESSAGES)))
            .compute("Check it", (metadata, ctx) -> {
                if (rows(ctx, CONSULT).isEmpty()) {
                    throw new com.jabiz.runtime.EntityNotFoundException("Consultation not found");
                }
            }));
    }

    private static OpenOutput opened(ProcessContext ctx) {
        EntityInstance consult = rows(ctx, CONSULT).getFirst();
        List<EntityInstance> found = new ArrayList<>(rows(ctx, MESSAGES));
        found.sort(Comparator.comparingLong(message -> number(message.get("seq"))));
        List<OpenMessage> messages = found.stream().map(message -> new OpenMessage(number(message.get("seq")),
            (String) message.get("role"), (String) message.get("body"), (String) message.get("jobStatus"),
            instant(message.get("createdAt")))).toList();
        return new OpenOutput(String.valueOf(consult.id()), consult.get("channel"), consult.get("sponsorId"),
            consult.get("language"), number(consult.get("answers")), consult.get("status"), consult.get("industry"),
            consult.get("pain"), consult.get("summary"), Boolean.TRUE.equals(consult.get("becameSponsor")),
            instant(consult.get("createdAt")), messages);
    }

    private static String consultId(ProcessContext ctx) {
        return ctx.get(INPUT, ItemInput.class).consultId();
    }

    private static String openId(ProcessContext ctx) {
        return ctx.get(INPUT, OpenInput.class).consultId().toString();
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> due(ProcessContext ctx) {
        Object rows = ctx.contains(DUE) ? ctx.get(DUE) : null;
        List<Map<String, Object>> list = rows == null ? List.of() : (List<Map<String, Object>>) rows;
        return list.isEmpty() ? null : list.getFirst();
    }

    @SuppressWarnings("unchecked")
    private static List<EntityInstance> rows(ProcessContext ctx, String key) {
        return ctx.contains(key) ? (List<EntityInstance>) ctx.get(key) : List.of();
    }

    private static long number(Object value) {
        return value == null ? 0 : ((Number) value).longValue();
    }

    private static Instant instant(Object value) {
        return value instanceof Instant at ? at : value instanceof java.time.OffsetDateTime at ? at.toInstant()
            : value == null ? null : Instant.parse(value.toString());
    }
}
