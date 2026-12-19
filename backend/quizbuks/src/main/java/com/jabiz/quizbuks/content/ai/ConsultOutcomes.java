package com.jabiz.quizbuks.content.ai;

import com.jabiz.external.ExternalJobCancellation;
import com.jabiz.external.ExternalJobCompletion;
import com.jabiz.external.ExternalJobFailure;
import com.jabiz.process.ProcessContext;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.consult.ConsultMessages;
import com.jabiz.quizbuks.consult.QbConsult;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.process.steps.QueryEntities;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;

/**
 * The AI consultation's part of the AI job's outcomes (board SAI), under the same locks as every outcome: an answered
 * job is charged as every request (its fee settled from what the provider answered) and its turn written after the
 * person's answer, which counts; a failed or cancelled one leaves the answer not answered, not counted (the page offers
 * "再试一次"), and charged what its attempts used, as every failure.
 */
final class ConsultOutcomes {

    static final String ANSWER = "consultAnswer";
    static final String CONSULT = "consultRow";

    private ConsultOutcomes() {}

    /**
     * The reads of an outcome: the person's answer this job answers, and its consultation (found by the job's
     * reference), in the outcome's one statement; nothing for another job.
     */
    static List<QueryEntities.Metadata<ProcessContext>> queries(Function<ProcessContext, String> jobId) {
        return List.of(
            QueryEntities.query(QbConsult.defaultDataset(QbConsult.MESSAGE), ctx -> EntityQuery.builder()
                .where(new QueryPredicate.Eq("jobId", jobId.apply(ctx))).limit(1).build(), ANSWER),
            QueryEntities.query(QbConsult.defaultDataset(QbConsult.CONSULT), ctx -> EntityQuery.builder()
                .where(new QueryPredicate.Eq("consultId", QbConsult.ofReference(reference(ctx)))).limit(1).build(),
                CONSULT));
    }

    private static String reference(ProcessContext ctx) {
        Object input = ctx.get(AiProcesses.INPUT);
        if (input instanceof ExternalJobCompletion completion) {
            return completion.reference();
        }
        if (input instanceof ExternalJobFailure failure) {
            return failure.reference();
        }
        if (input instanceof ExternalJobCancellation cancellation) {
            return cancellation.reference();
        }
        return null;
    }

    static void complete(ProcessContext ctx, ExternalJobCompletion completion, EntityInstance job,
        ClaudeApi.Usage usage, String month) {
        ConsultJob.Result result = completion.result(ConsultJob.Result.class);
        BigDecimal cost = AiCost.of(job.get("model"), result.servedModel(), usage, AiProcesses.settings(ctx).price());
        Map<String, Object> values = AiProcesses.finished(usage, cost, completion.attempts(),
            completion.finishedTime());
        AiFees.settle(ctx, job, values, AiProcesses.usage(completion.usage()), result.servedModel(), cost,
            BigDecimal.ZERO, completion.finishedTime());
        if (QbAi.QUEUED.equals(job.get("status"))) {
            values.put("servedModel", result.servedModel());
            values.put("status", QbAi.ANSWERED);
            values.put("closedAt", completion.finishedTime());
        }
        ctx.changes().update(QbAi.JOB, job.id(), job.version(), values);
        AiProcesses.addUsage(ctx, completion.requestedBy(), month, usage, cost, false);
        answered(ctx, result.reply(), completion.finishedTime());
        ctx.put(AiProcesses.OUTPUT, new AiProcesses.JobOutput(String.valueOf(job.id()),
            (String) values.getOrDefault("status", job.get("status"))));
    }

    /** The AI's turn after the answer it answers, and the consultation's count and what the AI made of it. */
    static void answered(ProcessContext ctx, ConsultReply reply, Instant at) {
        EntityInstance answer = AiProcesses.first(ctx, ANSWER);
        EntityInstance consult = AiProcesses.first(ctx, CONSULT);
        if (answer == null || consult == null || !QbConsult.QUEUED.equals(answer.get("jobStatus")) || reply == null) {
            return;
        }
        ctx.changes().update(QbConsult.MESSAGE, answer.id(), answer.version(),
            Map.of("jobStatus", QbConsult.ANSWERED));
        Map<String, Object> message = new LinkedHashMap<>();
        message.put("consultId", String.valueOf(consult.id()));
        message.put("sponsorId", consult.get("sponsorId"));
        message.put("seq", BigDecimal.valueOf(((Number) answer.get("seq")).longValue() + 1));
        message.put("role", QbConsult.AI);
        message.put("body", ConsultMessages.toJson(reply));
        message.put("createdAt", at);
        ctx.changes().insert(QbConsult.MESSAGE, message);
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("answers", BigDecimal.valueOf(((Number) consult.get("answers")).longValue() + 1));
        values.put("lastActivityAt", at);
        if (ConsultReply.PLAN.equals(reply.kind())) {
            values.put("status", QbConsult.PLANNED);
        }
        if (reply.industry() != null) {
            values.put("industry", reply.industry());
        }
        if (reply.pain() != null) {
            values.put("pain", reply.pain());
        }
        if (reply.summary() != null) {
            values.put("summary", reply.summary());
        }
        ctx.changes().update(QbConsult.CONSULT, consult.id(), consult.version(), values);
    }

    /** A job of a consultation that ended without an answer: the person's answer is not counted. */
    static void notAnswered(ProcessContext ctx, EntityInstance job, Instant at) {
        if (!QbAi.KIND_CONSULT.equals(job.get("kind"))) {
            return;
        }
        EntityInstance answer = AiProcesses.first(ctx, ANSWER);
        if (answer == null || !QbConsult.QUEUED.equals(answer.get("jobStatus"))) {
            return;
        }
        ctx.changes().update(QbConsult.MESSAGE, answer.id(), answer.version(), Map.of("jobStatus", QbConsult.FAILED));
    }
}
