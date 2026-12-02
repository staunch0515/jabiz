package com.jabiz.quizbuks.achievement;

import com.jabiz.entity.Violation;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.process.ProcessDefinitionBuilder;
import com.jabiz.process.ProcessStart;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.identity.AccountEditing;
import com.jabiz.quizbuks.identity.CallerChecks;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.EntityNotFoundException;
import com.jabiz.param.ParamValues;
import com.jabiz.runtime.process.steps.HoldLock;
import com.jabiz.runtime.process.steps.LoadParams;
import com.jabiz.runtime.process.steps.QueryEntities;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * A Sponsor keeps their catalog of achievements (Q118a2) with these processes ({@code qb.tree.edit}, as their graphs),
 * always their own (the owner is the caller; another's is 404):
 * <ul>
 *   <li>{@value #SAVE}: a new achievement, or another name or description of one in use (the nodes granting it take
 *       the new name as their certificate's when their graph's next version is saved; what was lit keeps its own);</li>
 *   <li>{@value #RETIRE}: no longer offered to the nodes of a new version; what it was granted keeps it.</li>
 * </ul>
 * The owner's lock ({@code qb.achievements:<owner>}) orders them; the catalog's size is the ordinary parameter
 * {@code qb.achievement.sponsor.max}.
 */
public final class AchievementProcesses {

    public static final String SAVE = "QB_ACHIEVEMENT_SAVE";
    public static final String RETIRE = "QB_ACHIEVEMENT_RETIRE";

    /**
     * @param achievementId none for a new one
     * @param baseRevision  the revision the caller saw (an existing one's; none: the last writer wins)
     * @param name          by language, at least one not blank
     */
    public record SaveInput(@Size(max = QbAchievements.ID_LENGTH) String achievementId, Long baseRevision,
        @NotNull Map<String, String> name, Map<String, String> description) {}

    public record RetireInput(@NotNull @Size(max = QbAchievements.ID_LENGTH) String achievementId,
        Long baseRevision) {}

    public record AchievementOutput(String achievementId, String status, long revision) {}

    static final String INPUT = "input";
    static final String OUTPUT = "output";
    static final String OWNED = "achievement.owned";
    static final String PARAMS = "achievement.params";

    private AchievementProcesses() {
    }

    public static ProcessDefinition<SaveInput, AchievementOutput, ProcessContext> save() {
        return ProcessDefinition.define(SAVE, 1, SaveInput.class, AchievementOutput.class, ProcessContext.class, pb -> {
            loading(pb.description("Adds an achievement to the Sponsor's catalog, or renames one of theirs."));
            pb.step("Load the limit", LoadParams.<ProcessContext>of(ProcessContext::opTime, PARAMS,
                    QbParams.ACHIEVEMENT_SPONSOR_MAX))
                .compute("Save the achievement", (metadata, ctx) -> saved(ctx));
        });
    }

    public static ProcessDefinition<RetireInput, AchievementOutput, ProcessContext> retire() {
        return ProcessDefinition.define(RETIRE, 1, RetireInput.class, AchievementOutput.class, ProcessContext.class,
            pb -> {
                loading(pb.description("Retires an achievement of the Sponsor's catalog: new versions of their graphs "
                    + "no longer grant it; what was granted keeps it.")
                    .actsOn(QbAchievements.ACHIEVEMENT, "achievementId",
                        a -> a.whenField("status", QbAchievements.ACTIVE)));
                pb.compute("Retire the achievement", (metadata, ctx) -> retired(ctx));
            });
    }

    /** The steps before a change: the permission, the owner's lock and their whole catalog (it is small). */
    private static <I> void loading(ProcessDefinitionBuilder<I, AchievementOutput, ProcessContext> pb) {
        pb.permissions(QbPermissions.TREE_EDIT)
            .requiresVerifiedEmail()
            .contextFactory(AchievementProcesses::start)
            .outputMapper(ctx -> ctx.get(OUTPUT, AchievementOutput.class));
        CallerChecks.refuseBanned(pb);
        pb.step("Lock the owner's achievements", HoldLock.<ProcessContext>exclusive(
                ctx -> QbAchievements.lockName(ctx.request().actorId())))
            .step("Load the owner's achievements", QueryEntities.<ProcessContext>of(QbAchievements.DEFAULT_DATASET,
                ctx -> EntityQuery.builder().where(new QueryPredicate.Eq("ownerId", ctx.request().actorId()))
                    .limit(Integer.MAX_VALUE).build(), OWNED));
    }

    private static ProcessContext start(ProcessStart start, Object input) {
        ProcessContext ctx = new ProcessContext(start);
        ctx.put(INPUT, input);
        return ctx;
    }

    static void saved(ProcessContext ctx) {
        SaveInput input = ctx.get(INPUT, SaveInput.class);
        Map<String, String> name = AchievementRules.texts(input.name());
        if (name == null) {
            ctx.reject(new Violation("name", AchievementCodes.NAME_REQUIRED, "An achievement has a name", Map.of()));
            return;
        }
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("name", name);
        values.put("description", AchievementRules.texts(input.description()));
        values.put("changedAt", ctx.opTime());
        if (input.achievementId() == null || input.achievementId().isBlank()) {
            long count = owned(ctx).size();
            int max = QbParams.count(ctx.get(PARAMS, ParamValues.class), QbParams.ACHIEVEMENT_SPONSOR_MAX);
            if (count >= max) {
                ctx.reject(new Violation(null, AchievementCodes.LIMIT, "The catalog has " + max + " achievements",
                    Map.of("max", max)));
                return;
            }
            values.put("ownerId", ctx.request().actorId());
            values.put("status", QbAchievements.ACTIVE);
            values.put("createdAt", ctx.opTime());
            values.put("revision", BigDecimal.ONE);
            Object id = ctx.changes().insert(QbAchievements.ACHIEVEMENT, values);
            ctx.put(OUTPUT, new AchievementOutput(String.valueOf(id), QbAchievements.ACTIVE, 1));
            return;
        }
        EntityInstance row = own(ctx, input.achievementId());
        if (!AccountEditing.current(ctx, row, input.baseRevision(), AchievementCodes.CHANGED)) {
            return;
        }
        if (!QbAchievements.ACTIVE.equals(row.get("status"))) {
            ctx.reject(new Violation("achievementId", AchievementCodes.RETIRED, "The achievement is retired",
                Map.of()));
            return;
        }
        long revision = AccountEditing.number(row.get("revision")) + 1;
        values.put("revision", BigDecimal.valueOf(revision));
        ctx.changes().update(QbAchievements.ACHIEVEMENT, row.id(), row.version(), values);
        ctx.put(OUTPUT, new AchievementOutput(String.valueOf(row.id()), QbAchievements.ACTIVE, revision));
    }

    static void retired(ProcessContext ctx) {
        RetireInput input = ctx.get(INPUT, RetireInput.class);
        EntityInstance row = own(ctx, input.achievementId());
        if (!AccountEditing.current(ctx, row, input.baseRevision(), AchievementCodes.CHANGED)) {
            return;
        }
        long revision = AccountEditing.number(row.get("revision"));
        if (QbAchievements.ACTIVE.equals(row.get("status"))) {
            revision++;
            Map<String, Object> values = new LinkedHashMap<>();
            values.put("status", QbAchievements.RETIRED);
            values.put("changedAt", ctx.opTime());
            values.put("revision", BigDecimal.valueOf(revision));
            ctx.changes().update(QbAchievements.ACHIEVEMENT, row.id(), row.version(), values);
        }
        ctx.put(OUTPUT, new AchievementOutput(String.valueOf(row.id()), QbAchievements.RETIRED, revision));
    }

    /** One of the caller's achievements; another's or none is 404 (the same, so as not to tell one exists). */
    private static EntityInstance own(ProcessContext ctx, String achievementId) {
        return owned(ctx).stream().filter(row -> String.valueOf(row.id()).equals(achievementId)).findFirst()
            .orElseThrow(() -> new EntityNotFoundException(QbAchievements.ACHIEVEMENT + " " + achievementId
                + " not found"));
    }

    @SuppressWarnings("unchecked")
    private static List<EntityInstance> owned(ProcessContext ctx) {
        return ctx.contains(OWNED) ? (List<EntityInstance>) ctx.get(OWNED) : List.of();
    }
}
