package com.jabiz.quizbuks.achievement;

import com.jabiz.entity.Violation;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.identity.CallerChecks;
import com.jabiz.quizbuks.tree.QbTrees;
import com.jabiz.runtime.BusinessRuleViolationException;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.EntityNotFoundException;
import com.jabiz.runtime.process.steps.CallProcess;
import com.jabiz.runtime.process.steps.HoldLock;
import com.jabiz.runtime.process.steps.PublishEvent;
import com.jabiz.runtime.process.steps.QueryEntities;
import com.jabiz.runtime.process.steps.RunTemplate;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * Judging now (Q118d-2, docs/quizbuks/plans/impl/Q118d-2.md §2.1, decision A). The daily job
 * {@code qb.achievement-records-daily} judges everyone by the rules in force within a day; an owner who changed a rule
 * and wants it now asks {@value #REAWARD}, which records a reaward of the achievement ({@code QbAchievementReaward},
 * one running an achievement). The minute's job {@value #JOB} then lists, for every running reaward, the people who
 * answered the owner's publications and are not judged yet ({@value #DUE_TEMPLATE}), and one item a reaward with no one
 * left; {@value #ITEM} runs {@code QB_ACHIEVEMENT_EVALUATE} for a person (a sub-process, under their lighting lock: it
 * reads the rule in force) and writes the progress row, or, for the last item, marks the reaward {@code DONE} and tells
 * the owner ({@value #DONE_EVENT}). The progress rows make a rerun judge no one twice and a stopped job pick up where it
 * left. What was got stays got whatever the rule now says (Q118 §2.6).
 */
public final class AchievementReawards {

    public static final String REAWARD = "QB_ACHIEVEMENT_REAWARD";
    public static final String ITEM = "QB_ACHIEVEMENT_REAWARD_ITEM";
    public static final String JOB = "qb.achievement-reaward";
    public static final String JOB_CRON = "0 * * * * *";
    public static final String DUE_TEMPLATE = "qb.system.achievement-reaward-due";
    public static final String COUNTS_TEMPLATE = "qb.system.achievement-reaward-counts";
    /** A reaward done: the owner's message. */
    public static final String DONE_EVENT = "qb.achievement.reaward-done";

    static final String INPUT = "reaward.input";
    static final String OUTPUT = "reaward.output";
    static final String ACHIEVEMENT = "reaward.achievement";
    static final String RUNNING = "reaward.running";
    static final String REAWARD_ROW = "reaward.row";
    static final String JUDGED = "reaward.judged";
    static final String EVALUATED = "reaward.evaluated";
    static final String COUNTS = "reaward.counts";
    static final String FINISHED = "reaward.finished";

    private AchievementReawards() {}

    /** @param achievementId one of the caller's achievements, in use, with a rule on the answers */
    public record ReawardInput(@NotBlank @Size(max = QbAchievements.ID_LENGTH) String achievementId) {}

    public record ReawardOutput(String reawardId, String achievementId, String status) {}

    /**
     * One item of {@value #JOB}: a person to judge, or none ({@code subjectId} blank) when the reaward has no one left.
     */
    public record ItemInput(@NotBlank String reawardId, String subjectId) {}

    /** Whether the person got the achievement by this judging; for the last item, the reaward done. */
    public record ItemOutput(boolean awarded, boolean finished) {}

    // ---- asking -----------------------------------------------------------------------------------------------------

    public static ProcessDefinition<ReawardInput, ReawardOutput, ProcessContext> reaward() {
        return ProcessDefinition.define(REAWARD, 1, ReawardInput.class, ReawardOutput.class, ProcessContext.class,
            pb -> {
                pb.description("Judges now, by the achievement's current rule, everyone who answered your "
                        + "publications; within minutes rather than by the next day.")
                    .permissions(QbPermissions.TREE_EDIT)
                    .requiresVerifiedEmail()
                    .actsOn(QbAchievements.ACHIEVEMENT, "achievementId",
                        a -> a.whenField("status", QbAchievements.ACTIVE))
                    .contextFactory((start, input) -> {
                        ProcessContext ctx = new ProcessContext(start);
                        ctx.put(INPUT, input);
                        return ctx;
                    })
                    .outputMapper(ctx -> ctx.get(OUTPUT, ReawardOutput.class));
                CallerChecks.refuseBanned(pb);
                pb.step("Lock the owner's achievements", HoldLock.<ProcessContext>exclusive(
                        ctx -> QbAchievements.lockName(ctx.request().actorId())))
                    .step("Load the achievement and its running reaward", QueryEntities.<ProcessContext>all(
                        QueryEntities.query(QbAchievements.DEFAULT_DATASET, ctx -> EntityQuery.builder()
                            .where(new QueryPredicate.In("achievementId", List.of((Object) ctx.get(INPUT,
                                ReawardInput.class).achievementId().strip()))).limit(1).build(),
                            ACHIEVEMENT),
                        QueryEntities.query(QbAchievements.defaultDataset(QbAchievements.REAWARD),
                            ctx -> EntityQuery.builder().where(new QueryPredicate.And(List.of(
                                new QueryPredicate.In("achievementId", List.of((Object) ctx.get(INPUT,
                                    ReawardInput.class).achievementId().strip())),
                                new QueryPredicate.Eq("status", QbAchievements.RUNNING)))).limit(1).build(),
                            RUNNING)))
                    .compute("Record the reaward", (metadata, ctx) -> asked(ctx));
            });
    }

    static void asked(ProcessContext ctx) {
        EntityInstance achievement = first(ctx, ACHIEVEMENT);
        String id = ctx.get(INPUT, ReawardInput.class).achievementId().strip();
        if (achievement == null || !Objects.equals(String.valueOf((Object) achievement.get("ownerId")),
            String.valueOf((Object) ctx.request().actorId()))) {
            // Another owner's achievement is as one that does not exist.
            throw new EntityNotFoundException(QbAchievements.ACHIEVEMENT + " " + id + " not found");
        }
        if (!QbAchievements.ACTIVE.equals(achievement.get("status")) || achievement.get("recordRule") == null) {
            throw new BusinessRuleViolationException(List.of(new Violation("achievementId",
                AchievementCodes.REAWARD_NO_RULE, "Only an achievement in use with a rule on the answers is judged "
                + "again", Map.of())));
        }
        if (first(ctx, RUNNING) != null) {
            throw new BusinessRuleViolationException(List.of(new Violation("achievementId",
                AchievementCodes.REAWARD_RUNNING, "The achievement is being judged again already", Map.of())));
        }
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("achievementId", String.valueOf(achievement.id()));
        values.put("ownerId", achievement.get("ownerId"));
        values.put("ruleRevision", achievement.get("ruleRevision"));
        values.put("status", QbAchievements.RUNNING);
        values.put("requestedBy", ctx.request().actorId());
        values.put("requestedAt", ctx.opTime());
        Object reawardId = ctx.changes().insert(QbAchievements.REAWARD, values);
        ctx.put(OUTPUT, new ReawardOutput(String.valueOf(reawardId), String.valueOf(achievement.id()),
            QbAchievements.RUNNING));
    }

    // ---- the job's items ---------------------------------------------------------------------------------------------

    public static ProcessDefinition<ItemInput, ItemOutput, ProcessContext> item() {
        return ProcessDefinition.define(ITEM, 1, ItemInput.class, ItemOutput.class, ProcessContext.class, pb -> pb
            .description("Judges one person for a reaward, or marks the reaward done when no one is left.")
            .permissions(QbPermissions.TREE_SYSTEM)
            .internal()
            .contextFactory((start, input) -> {
                ProcessContext ctx = new ProcessContext(start);
                ctx.put(INPUT, input);
                return ctx;
            })
            .outputMapper(ctx -> ctx.contains(OUTPUT) ? ctx.get(OUTPUT, ItemOutput.class)
                : new ItemOutput(false, false))
            .step("Load the reaward and the person's progress", QueryEntities.<ProcessContext>all(
                QueryEntities.query(QbAchievements.defaultDataset(QbAchievements.REAWARD), ctx -> EntityQuery
                    .builder().where(new QueryPredicate.And(List.of(
                        new QueryPredicate.In("reawardId", List.of((Object) item(ctx).reawardId())),
                        new QueryPredicate.Eq("status", QbAchievements.RUNNING)))).limit(1).build(), REAWARD_ROW),
                QueryEntities.query(QbAchievements.defaultDataset(QbAchievements.REAWARD_ITEM), ctx -> EntityQuery
                    .builder().where(new QueryPredicate.And(List.of(
                        new QueryPredicate.In("reawardId", List.of((Object) item(ctx).reawardId())),
                        new QueryPredicate.In("subjectId", person(ctx) == null ? List.of()
                            : List.of((Object) person(ctx)))))).limit(1).build(), JUDGED)))
            // The person's lighting lock and every read are the evaluation's own (the same transaction).
            .step("Judge the person", CallProcess.<ProcessContext>when(AchievementReawards::toJudge,
                AchievementRecords.EVALUATE, 1, ctx -> new AchievementRecords.EvaluateInput(QbTrees.USER,
                    person(ctx)), EVALUATED))
            .step("Count the progress", RunTemplate.<ProcessContext>when(AchievementReawards::toFinish,
                COUNTS_TEMPLATE, ctx -> Map.of("reawardId", item(ctx).reawardId()), COUNTS))
            .compute("Record the progress", (metadata, ctx) -> recorded(ctx))
            .step("Tell the owner", PublishEvent.<ProcessContext>when(ctx -> ctx.contains(FINISHED), DONE_EVENT,
                ctx -> ctx.get(FINISHED, Map.class))));
    }

    private static ItemInput item(ProcessContext ctx) {
        return ctx.get(INPUT, ItemInput.class);
    }

    private static String person(ProcessContext ctx) {
        String subject = item(ctx).subjectId();
        return subject == null || subject.isBlank() ? null : subject.strip();
    }

    /** A person of a running reaward, not judged by it yet. */
    private static boolean toJudge(ProcessContext ctx) {
        return person(ctx) != null && first(ctx, REAWARD_ROW) != null && first(ctx, JUDGED) == null;
    }

    /** The reaward's last item. */
    private static boolean toFinish(ProcessContext ctx) {
        return person(ctx) == null && first(ctx, REAWARD_ROW) != null;
    }

    static void recorded(ProcessContext ctx) {
        EntityInstance reaward = first(ctx, REAWARD_ROW);
        if (toJudge(ctx)) {
            AchievementRecords.EvaluateOutput evaluated = ctx.get(EVALUATED, AchievementRecords.EvaluateOutput.class);
            String achievementId = String.valueOf((Object) reaward.get("achievementId"));
            boolean awarded = evaluated != null && (evaluated.recordAwards().contains(achievementId)
                || evaluated.nodeAwards().contains(achievementId));
            Map<String, Object> values = new LinkedHashMap<>();
            values.put("reawardId", String.valueOf(reaward.id()));
            values.put("subjectId", person(ctx));
            values.put("awarded", awarded);
            values.put("judgedAt", ctx.opTime());
            ctx.changes().insert(QbAchievements.REAWARD_ITEM, values);
            ctx.put(OUTPUT, new ItemOutput(awarded, false));
        } else if (toFinish(ctx)) {
            Map<String, Object> counts = rows(ctx).isEmpty() ? Map.of() : rows(ctx).getFirst();
            Object judged = counts.getOrDefault("judged", 0);
            Object awarded = counts.getOrDefault("awarded", 0);
            ctx.changes().update(QbAchievements.REAWARD, reaward.id(), reaward.version(), Map.of(
                "status", QbAchievements.DONE, "finishedAt", ctx.opTime(), "judged", judged, "awarded", awarded));
            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("reawardId", String.valueOf(reaward.id()));
            payload.put("achievementId", reaward.get("achievementId"));
            payload.put("userId", reaward.get("ownerId"));
            payload.put("judged", judged);
            payload.put("awarded", awarded);
            ctx.put(FINISHED, payload);
            ctx.put(OUTPUT, new ItemOutput(false, true));
        }
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> rows(ProcessContext ctx) {
        Object rows = ctx.contains(COUNTS) ? ctx.get(COUNTS) : null;
        return rows == null ? List.of() : (List<Map<String, Object>>) rows;
    }

    @SuppressWarnings("unchecked")
    private static EntityInstance first(ProcessContext ctx, String key) {
        List<EntityInstance> found = ctx.contains(key) ? (List<EntityInstance>) ctx.get(key) : null;
        return found == null || found.isEmpty() ? null : found.get(0);
    }
}
