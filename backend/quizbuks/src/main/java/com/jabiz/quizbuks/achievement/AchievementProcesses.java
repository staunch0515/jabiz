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
import com.jabiz.quizbuks.identity.QbAccounts;
import com.jabiz.quizbuks.tree.QbTrees;
import com.jabiz.quizbuks.tree.SkillTexts;
import com.jabiz.quizbuks.tree.TreeProcesses;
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
     * @param recordRule    Q118d: the rule on the answers ({@link RecordRule}); none: unchanged (a new one has none),
     *                      empty: removed. A rule changed counts again from its new revision
     * @param name          S13bt: the original is the one in the Sponsor's language; other languages given are
     *                      translations of it (SkillTexts)
     * @param translations  S13bt: translations given alone (no node), each made from the present original
     */
    public record SaveInput(@Size(max = QbAchievements.ID_LENGTH) String achievementId, Long baseRevision,
        @NotNull Map<String, String> name, Map<String, String> description, Map<String, Object> recordRule,
        @Size(max = 20) List<SkillTexts.@jakarta.validation.Valid Translation> translations) {

        public SaveInput(String achievementId, Long baseRevision, Map<String, String> name,
            Map<String, String> description) {
            this(achievementId, baseRevision, name, description, null, null);
        }

        public SaveInput(String achievementId, Long baseRevision, Map<String, String> name,
            Map<String, String> description, Map<String, Object> recordRule) {
            this(achievementId, baseRevision, name, description, recordRule, null);
        }
    }

    public record RetireInput(@NotNull @Size(max = QbAchievements.ID_LENGTH) String achievementId,
        Long baseRevision) {}

    public record AchievementOutput(String achievementId, String status, long revision) {}

    static final String INPUT = "input";
    static final String OUTPUT = "output";
    static final String OWNED = "achievement.owned";
    static final String PARAMS = "achievement.params";
    static final String OFFICIAL_PARAMS = "achievement.official";
    /** Q118d: the owner's maps (a rule limited to a map names one of them). */
    static final String TREES = "achievement.trees";
    /** S13bt: the caller's Sponsor row (their language is the originals'). */
    static final String SPONSOR = "achievement.sponsor";

    private AchievementProcesses() {
    }

    public static ProcessDefinition<SaveInput, AchievementOutput, ProcessContext> save() {
        return ProcessDefinition.define(SAVE, 1, SaveInput.class, AchievementOutput.class, ProcessContext.class, pb -> {
            loading(pb.description("Adds an achievement to the Sponsor's catalog, or renames one of theirs."));
            pb.step("Load the limit", LoadParams.<ProcessContext>of(ProcessContext::opTime, PARAMS,
                    QbParams.ACHIEVEMENT_SPONSOR_MAX))
                .step("Load the official Sponsor", LoadParams.<ProcessContext>optional(ProcessContext::opTime,
                    OFFICIAL_PARAMS, QbParams.ACHIEVEMENT_OFFICIAL_OWNER))
                .step("Load the owner's maps", QueryEntities.<ProcessContext>of(
                    QbTrees.defaultDataset(QbTrees.TREE), ctx -> EntityQuery.builder().where(new QueryPredicate.And(
                        List.of(new QueryPredicate.Eq("ownerKind", QbTrees.SPONSOR),
                            new QueryPredicate.Eq("ownerId", ruleTree(ctx) == null ? "" : ctx.request().actorId()),
                            new QueryPredicate.Eq("treeId", ruleTree(ctx) == null ? "" : ruleTree(ctx)))))
                        .limit(1).build(), TREES))
                .step("Load the Sponsor's language", QueryEntities.<ProcessContext>of(
                    QbAccounts.defaultDataset(QbAccounts.SPONSOR), ctx -> EntityQuery.builder()
                        .where(new QueryPredicate.Eq("userId", ctx.request().actorId())).limit(1).build(), SPONSOR))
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
        if (AchievementRules.texts(input.name()) == null) {
            ctx.reject(new Violation("name", AchievementCodes.NAME_REQUIRED, "An achievement has a name", Map.of()));
            return;
        }
        // S13bt: the originals in the Sponsor's language, the translations with their originals' hashes, and what
        // Takers read.
        List<EntityInstance> sponsor = ctx.contains(SPONSOR) ? listOf(ctx, SPONSOR) : List.of();
        String base = SkillTexts.base(sponsor.isEmpty() ? null : sponsor.get(0).get("language"));
        EntityInstance existing = input.achievementId() == null || input.achievementId().isBlank() ? null
            : own(ctx, input.achievementId());
        Map<String, Map<String, String>> given = new LinkedHashMap<>();
        given.put(SkillTexts.NAME, AchievementRules.texts(input.name()));
        given.put(SkillTexts.DESCRIPTION, AchievementRules.texts(input.description()));
        Map<String, Map<String, String>> before = new LinkedHashMap<>();
        if (existing != null) {
            before.put(SkillTexts.NAME, AchievementRules.texts(TreeProcesses.i18n(existing.get("name"))));
            before.put(SkillTexts.DESCRIPTION, existing.get("description") == null ? null
                : AchievementRules.texts(TreeProcesses.i18n(existing.get("description"))));
        }
        SkillTexts.Row texts = SkillTexts.row(base, given, before,
            existing == null ? null : existing.get("translations"),
            input.translations() == null ? List.of() : input.translations().stream()
                .filter(t -> t.node() == null || t.node().isBlank()).toList(), "translations");
        if (!texts.problems().isEmpty()) {
            texts.problems().forEach(ctx::reject);
            return;
        }
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("name", texts.shown().get(SkillTexts.NAME));
        values.put("description", texts.shown().get(SkillTexts.DESCRIPTION));
        values.put("translations", texts.translations());
        values.put("changedAt", ctx.opTime());
        String rule = rule(ctx, input);
        if (rule == INVALID) {
            return;
        }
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
            values.put("recordRule", rule == null || rule.isEmpty() ? null : rule);
            values.put("ruleRevision", BigDecimal.valueOf(rule == null || rule.isEmpty() ? 0 : 1));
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
        if (rule != null) {
            String stored = rule.isEmpty() ? null : rule;
            if (!java.util.Objects.equals(stored, row.get("recordRule"))) {
                values.put("recordRule", stored);
                values.put("ruleRevision", BigDecimal.valueOf(AccountEditing.number(row.get("ruleRevision")) + 1));
            }
        }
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

    /** A rule refused (the violation is reported). */
    private static final String INVALID = new String("invalid");

    /**
     * Q118d: the rule to store as JSON: none for unchanged, empty for removed, {@link #INVALID} when refused (a rule that
     * cannot be met, or limited to a map not the owner's).
     */
    private static String rule(ProcessContext ctx, SaveInput input) {
        if (input.recordRule() == null) {
            return null;
        }
        if (input.recordRule().isEmpty()) {
            return "";
        }
        RecordRule rule;
        try {
            rule = RecordRule.parse(input.recordRule());
        } catch (IllegalArgumentException e) {
            ctx.reject(new Violation("recordRule", AchievementCodes.RULE_INVALID, "The rule cannot be met: "
                + e.getMessage(), Map.of("problems", String.valueOf(e.getMessage()))));
            return INVALID;
        }
        if (rule.treeId() != null && trees(ctx).isEmpty()) {
            ctx.reject(new Violation("recordRule.treeId", AchievementCodes.RULE_TREE, "The map is not the owner's",
                Map.of()));
            return INVALID;
        }
        if (rule.official() && !OfficialSponsor.is(officialOwner(ctx), ctx.request().actorId())) {
            ctx.reject(new Violation("recordRule", AchievementCodes.RULE_OFFICIAL, "Only the official Sponsor's "
                + "achievements may have " + RecordRule.OFFICIAL_ITEMS, Map.of()));
            return INVALID;
        }
        String json = TreeProcesses.json(rule.toMap());
        if (json.length() > QbAchievements.RULE_LENGTH) {
            ctx.reject(new Violation("recordRule", AchievementCodes.RULE_INVALID, "The rule is too long",
                Map.of("problems", "too long")));
            return INVALID;
        }
        return json;
    }

    /** The official Sponsor's user id ({@code qb.achievement.official-owner}); none while it is unset. */
    private static String officialOwner(ProcessContext ctx) {
        ParamValues params = ctx.contains(OFFICIAL_PARAMS) ? ctx.get(OFFICIAL_PARAMS, ParamValues.class) : null;
        Object value = params == null ? null : params.find(QbParams.ACHIEVEMENT_OFFICIAL_OWNER, Object.class)
            .orElse(null);
        return OfficialSponsor.id(value);
    }

    /** The map a rule given is limited to. */
    private static String ruleTree(ProcessContext ctx) {
        SaveInput input = ctx.get(INPUT, SaveInput.class);
        Object tree = input.recordRule() == null ? null : input.recordRule().get(RecordRule.TREE_ID);
        return tree instanceof String text && !text.isBlank() ? text : null;
    }

    @SuppressWarnings("unchecked")
    private static List<EntityInstance> trees(ProcessContext ctx) {
        return ctx.contains(TREES) ? (List<EntityInstance>) ctx.get(TREES) : List.of();
    }

    /** One of the caller's achievements; another's or none is 404 (the same, so as not to tell one exists). */
    private static EntityInstance own(ProcessContext ctx, String achievementId) {
        return owned(ctx).stream().filter(row -> String.valueOf(row.id()).equals(achievementId)).findFirst()
            .orElseThrow(() -> new EntityNotFoundException(QbAchievements.ACHIEVEMENT + " " + achievementId
                + " not found"));
    }

    @SuppressWarnings("unchecked")
    private static List<EntityInstance> listOf(ProcessContext ctx, String key) {
        return (List<EntityInstance>) ctx.get(key);
    }

    @SuppressWarnings("unchecked")
    private static List<EntityInstance> owned(ProcessContext ctx) {
        return ctx.contains(OWNED) ? (List<EntityInstance>) ctx.get(OWNED) : List.of();
    }
}
