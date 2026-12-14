package com.jabiz.quizbuks.play;

import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.process.steps.QueryEntities;
import jakarta.validation.constraints.NotBlank;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Q124: the record of a person's first pass of the gate quiz ({@link QbPlay#SPONSOR_GATE_PASS}). The finishing of an
 * attempt of the publication the parameter names that passed announces {@value #PASSED_EVENT} in its own
 * transaction (no statement more for any other attempt); {@value #RECORD} ({@code internal()}) reads the attempt again
 * and writes the person's row once. The row outlives the publication: when the official quiz is published again and
 * the parameter names the new one, a pass of the earlier one still opens the Sponsor entry and keeps its push code's
 * operator ({@link BecomeSponsorPass}). Until the row is written, the attempt of the publication the parameter names
 * counts as well, so the pass page's next request never waits for the event.
 */
public final class BecomeSponsorPasses {

    public static final String RECORD = "QB_BECOME_SPONSOR_PASS_RECORD";
    /** An attempt of the gate quiz passed: {@code attemptId}, {@code userId}. */
    public static final String PASSED_EVENT = "qb.become-sponsor.passed";
    public static final String CONSUMER = "qb.become-sponsor-pass-record";

    static final String INPUT = "passInput";
    static final String ATTEMPT = "passAttempt";
    static final String EXISTING = "passExisting";

    /** @param attemptId the attempt that passed */
    public record RecordInput(@NotBlank String attemptId) {}

    /** @param recorded whether this run wrote the person's row */
    public record RecordOutput(boolean recorded) {}

    private BecomeSponsorPasses() {}

    public static ProcessDefinition<RecordInput, RecordOutput, ProcessContext> record() {
        return ProcessDefinition.define(RECORD, 1, RecordInput.class, RecordOutput.class, ProcessContext.class,
            pb -> pb
                .description("Records a person's first pass of the gate quiz of becoming a Sponsor (once).")
                .permissions(QbPermissions.PLAY_SYSTEM)
                .internal()
                .contextFactory((start, input) -> {
                    ProcessContext ctx = new ProcessContext(start);
                    ctx.put(INPUT, input);
                    return ctx;
                })
                .outputMapper(ctx -> new RecordOutput(Boolean.TRUE.equals(ctx.get("passRecorded"))))
                .step("Load the attempt", QueryEntities.<ProcessContext>of(QbPlay.defaultDataset(QbPlay.ATTEMPT),
                    ctx -> EntityQuery.builder().where(new QueryPredicate.In("attemptId",
                        List.of(ctx.get(INPUT, RecordInput.class).attemptId()))).limit(1).build(), ATTEMPT))
                .step("Load the person's pass", QueryEntities.<ProcessContext>of(
                    QbPlay.defaultDataset(QbPlay.SPONSOR_GATE_PASS), ctx -> {
                        EntityInstance attempt = PlaySteps.first(ctx, ATTEMPT);
                        return EntityQuery.builder().where(new QueryPredicate.In("userId", attempt == null
                            ? List.of() : List.of(String.valueOf((Object) attempt.get("userId"))))).limit(1).build();
                    }, EXISTING))
                .compute("Record the first pass", (metadata, ctx) -> write(ctx)));
    }

    /** Only a gate attempt that passed, for a person without a row: the first pass stays the one recorded. */
    static void write(ProcessContext ctx) {
        EntityInstance attempt = PlaySteps.first(ctx, ATTEMPT);
        if (attempt == null || attempt.get("round") == null || !Boolean.TRUE.equals(attempt.get("passed"))
            || attempt.get("submittedAt") == null || PlaySteps.first(ctx, EXISTING) != null) {
            return;
        }
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("userId", String.valueOf((Object) attempt.get("userId")));
        values.put("attemptId", String.valueOf(attempt.id()));
        values.put("publicationId", String.valueOf((Object) attempt.get("publicationId")));
        if (attempt.get("pushCode") != null) {
            values.put("pushCode", String.valueOf((Object) attempt.get("pushCode")));
        }
        if (attempt.get("trialKey") != null) {
            values.put("trialKey", String.valueOf((Object) attempt.get("trialKey")));
        }
        values.put("passedAt", attempt.get("submittedAt"));
        ctx.changes().insert(QbPlay.SPONSOR_GATE_PASS, values);
        ctx.put("passRecorded", true);
    }

    /**
     * Whether the finished attempt is a pass of the gate quiz, to be announced: it carries a round and is of the
     * publication the parameter names (Q126: the official Sponsor's quizzes that may be retaken carry rounds too).
     */
    static boolean announces(EntityInstance attempt, boolean passed, Object gatePublication) {
        return passed && attempt != null && attempt.get("round") != null && gatePublication != null
            && String.valueOf(gatePublication).strip().equalsIgnoreCase(String.valueOf((Object) attempt.get(
                "publicationId")));
    }
}
