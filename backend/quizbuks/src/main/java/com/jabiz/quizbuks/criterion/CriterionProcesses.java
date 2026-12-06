package com.jabiz.quizbuks.criterion;

import com.jabiz.entity.Violation;
import com.jabiz.param.ParamValues;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.process.ProcessDefinitionBuilder;
import com.jabiz.process.ProcessStart;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.audience.QbAudience;
import com.jabiz.quizbuks.identity.AccountEditing;
import com.jabiz.quizbuks.identity.CallerChecks;
import com.jabiz.quizbuks.identity.QbAccounts;
import com.jabiz.quizbuks.page.QbSponsorPages;
import com.jabiz.quizbuks.publishing.PublisherKind;
import com.jabiz.quizbuks.publishing.QbPublications;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.EntityNotFoundException;
import com.jabiz.runtime.process.steps.HoldLock;
import com.jabiz.runtime.process.steps.LoadParams;
import com.jabiz.runtime.process.steps.QueryEntities;
import com.jabiz.runtime.security.RandomBytesStep;
import com.jabiz.security.Sensitive;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/**
 * The custom items (Q119d, docs/quizbuks/plans/impl/Q119d.md §3.1).
 *
 * <p>A Sponsor keeps their items ({@code qb.publication.write}, as their publications), always their own (the owner is
 * the caller; another's is 404), under the owner's lock {@code qb.criteria:<owner>}:
 * <ul>
 *   <li>{@value #SAVE}: a new item (its key drawn by the server), or another wording of one: once somebody answered,
 *       options are only added and the bounds never change ({@link CriterionRules#save});</li>
 *   <li>{@value #DISABLE} / {@value #ENABLE}: no longer offered to new publications nor asked of takers; the
 *       publications that use it keep their conditions, and the takers' answers stay.</li>
 * </ul>
 *
 * <p>A taker answers one Sponsor's items at a time ({@code qb.me}), under their account's lock as their profile, the
 * Sponsor named by their page's handle or one of their publications (a taker never sees a Sponsor's id):
 * <ul>
 *   <li>{@value #ANSWERS_SAVE}: the whole of their answers to that Sponsor's active items (an item not given is
 *       cleared); the answers to a disabled item stay;</li>
 *   <li>{@value #ANSWERS_CLEAR}: every answer to that Sponsor's items.</li>
 * </ul>
 * The answers are {@code QbProfileAttribute} rows under the items' keys, read by matching as any criterion; nobody but
 * the taker reads them, the Sponsor only a daily, rounded count ({@link CriterionStats}).
 */
public final class CriterionProcesses {

    public static final String SAVE = "QB_SPONSOR_CRITERION_SAVE";
    public static final String DISABLE = "QB_SPONSOR_CRITERION_DISABLE";
    public static final String ENABLE = "QB_SPONSOR_CRITERION_ENABLE";
    public static final String ANSWERS_SAVE = "QB_CRITERION_ANSWERS_SAVE";
    public static final String ANSWERS_CLEAR = "QB_CRITERION_ANSWERS_CLEAR";

    /**
     * @param itemId       none for a new one
     * @param baseRevision the revision the caller saw (an existing one's; none: the last writer wins)
     * @param answerKind   SINGLE, MULTI or NUMBER (an existing item's only as {@link CriterionRules#kindChange} allows)
     * @param name         the short name the Sponsor knows it by, by language, at least one not blank (Q119q)
     * @param question     by language, at least one not blank
     * @param unit         a number's unit, by language
     * @param options      the whole list of options: an existing one by its code, a new one without
     * @param min          a number's lowest answer (set when made)
     * @param max          a number's highest answer (set when made)
     * @param breaks       the numbers the figures are counted from, ascending
     */
    public record SaveInput(@Size(max = QbSponsorCriteria.ID_LENGTH) String itemId, Long baseRevision,
        @NotNull @Size(max = 8) String answerKind, Map<String, String> name, @NotNull Map<String, String> question,
        Map<String, String> unit,
        @Size(max = CriterionRules.MAX_OPTIONS + 5) List<CriterionRules.@Valid OptionInput> options, Integer min,
        Integer max, @Size(max = CriterionRules.MAX_BREAKS + 1) List<Integer> breaks) {}

    public record StatusInput(@NotNull @Size(max = QbSponsorCriteria.ID_LENGTH) String itemId, Long baseRevision) {}

    public record ItemOutput(String itemId, String criterionKey, String status, long revision) {}

    /**
     * @param handle        the Sponsor's page (as in /s/&lt;handle&gt;), or
     * @param publicationId one of the Sponsor's publications
     * @param customAnswers every active item answered; the others of the Sponsor are cleared. Sensitive: kept out of
     *                      the process's summary and records, as the rows are out of the audit trail (a distinctive
     *                      name: the platform masks a sensitive component's name everywhere in JSON).
     */
    public record AnswersInput(@Size(max = 40) String handle, UUID publicationId,
        @Sensitive @NotNull @Size(max = 20) List<CriterionRules.@Valid @NotNull AnswerInput> customAnswers) {

        @Override
        public String toString() {
            return "AnswersInput[handle=" + handle + ", publicationId=" + publicationId + ", customAnswers=***]";
        }
    }

    public record ClearInput(@Size(max = 40) String handle, UUID publicationId) {}

    /** @param answered how many of the Sponsor's items the taker has answered now */
    public record AnswersOutput(int answered) {}

    static final String INPUT = "input";
    static final String OUTPUT = "output";
    static final String OWNED = "criterion.owned";
    static final String ANSWERED = "criterion.answered";
    static final String PARAMS = "criterion.params";
    static final String RANDOM = "criterion.random";
    static final String PAGE = "criterion.page";
    static final String CARD = "criterion.card";
    static final String ITEMS = "criterion.items";
    static final String MINE = "criterion.mine";

    private CriterionProcesses() {
    }

    // ---- the Sponsor's items -------------------------------------------------------------------------------------

    public static ProcessDefinition<SaveInput, ItemOutput, ProcessContext> save() {
        return ProcessDefinition.define(SAVE, 1, SaveInput.class, ItemOutput.class, ProcessContext.class, pb -> {
            owning(pb.description("Adds a question of the Sponsor's own that takers answer for matching, or changes "
                + "the wording of one."));
            pb.step("Draw a new item's key", RandomBytesStep.class, new RandomBytesStep.Metadata(RANDOM, 16))
                // Whether anybody answered the item (any row under its key): its options are then only added.
                .step("Load an answer to the item", QueryEntities.<ProcessContext>of(QbAudience.ATTRIBUTE_DATASET,
                    ctx -> EntityQuery.builder().where(new QueryPredicate.In("criterionKey", keyOfInput(ctx)))
                        .limit(1).build(), ANSWERED))
                .step("Load the limit", LoadParams.<ProcessContext>of(ProcessContext::opTime, PARAMS,
                    QbParams.CRITERION_CUSTOM_MAX))
                .compute("Save the item", (metadata, ctx) -> saved(ctx));
        });
    }

    public static ProcessDefinition<StatusInput, ItemOutput, ProcessContext> disable() {
        return ProcessDefinition.define(DISABLE, 1, StatusInput.class, ItemOutput.class, ProcessContext.class, pb -> {
            owning(pb.description("Stops offering one of the Sponsor's questions to new publications and takers; the "
                + "publications using it and the answers given stay.")
                .actsOn(QbSponsorCriteria.ITEM, "itemId", a -> a.whenField("status", QbSponsorCriteria.ACTIVE)));
            pb.compute("Disable the item", (metadata, ctx) -> status(ctx, QbSponsorCriteria.DISABLED));
        });
    }

    public static ProcessDefinition<StatusInput, ItemOutput, ProcessContext> enable() {
        return ProcessDefinition.define(ENABLE, 1, StatusInput.class, ItemOutput.class, ProcessContext.class, pb -> {
            owning(pb.description("Offers one of the Sponsor's disabled questions again.")
                .actsOn(QbSponsorCriteria.ITEM, "itemId", a -> a.whenField("status", QbSponsorCriteria.DISABLED)));
            pb.compute("Enable the item", (metadata, ctx) -> status(ctx, QbSponsorCriteria.ACTIVE));
        });
    }

    /** The steps before a change of the Sponsor's items: the ban, the owner's lock and all their items (few). */
    private static <I> void owning(ProcessDefinitionBuilder<I, ItemOutput, ProcessContext> pb) {
        pb.permissions(QbPermissions.PUBLICATION_WRITE)
            .requiresVerifiedEmail()
            .contextFactory(CriterionProcesses::start)
            .outputMapper(ctx -> ctx.get(OUTPUT, ItemOutput.class));
        CallerChecks.refuseBanned(pb);
        pb.step("Lock the owner's items", HoldLock.<ProcessContext>exclusive(
                ctx -> QbSponsorCriteria.lockName(ctx.request().actorId())))
            .step("Load the owner's items", QueryEntities.<ProcessContext>of(QbSponsorCriteria.ITEM_DATASET,
                ctx -> EntityQuery.builder().where(new QueryPredicate.Eq("ownerId", ctx.request().actorId()))
                    .limit(Integer.MAX_VALUE).build(), OWNED));
    }

    private static ProcessContext start(ProcessStart start, Object input) {
        ProcessContext ctx = new ProcessContext(start);
        ctx.put(INPUT, input);
        return ctx;
    }

    /** The key of the item the save changes (none for a new one: nobody answered it). */
    private static List<Object> keyOfInput(ProcessContext ctx) {
        SaveInput input = ctx.get(INPUT, SaveInput.class);
        if (input.itemId() == null || input.itemId().isBlank()) {
            return List.of();
        }
        return owned(ctx).stream().filter(row -> String.valueOf(row.id()).equals(input.itemId()))
            .map(row -> (Object) row.get("criterionKey")).toList();
    }

    static void saved(ProcessContext ctx) {
        SaveInput input = ctx.get(INPUT, SaveInput.class);
        boolean fresh = input.itemId() == null || input.itemId().isBlank();
        EntityInstance row = fresh ? null : own(ctx, input.itemId());
        if (row != null) {
            if (!AccountEditing.current(ctx, row, input.baseRevision(), CriterionCodes.CHANGED)) {
                return;
            }
            if (!QbSponsorCriteria.ACTIVE.equals(row.get("status"))) {
                ctx.reject(new Violation("itemId", CriterionCodes.DISABLED, "The item is disabled", Map.of()));
                return;
            }
        }
        boolean answered = !list(ctx, ANSWERED).isEmpty();
        CriterionRules.Saved saved = CriterionRules.save(input.answerKind(), input.question(), input.options(),
            input.min(), input.max(), input.breaks(), input.unit(), row == null ? null : item(row), answered);
        Violation nameProblem = CriterionRules.name(input.name());
        if (nameProblem != null) {
            ctx.reject(nameProblem);
        }
        saved.problems().forEach(ctx::reject);
        if (ctx.hasViolations()) {
            return;
        }
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("name", CriterionRules.texts(input.name()));
        values.put("question", CriterionRules.texts(input.question()));
        values.put("unit", QbSponsorCriteria.NUMBER.equals(input.answerKind()) ? CriterionRules.texts(input.unit())
            : null);
        values.put("options", CriterionRules.optionsJson(saved.options()));
        values.put("breaks", CriterionRules.breaksJson(saved.breaks()));
        values.put("changedAt", ctx.opTime());
        if (row == null) {
            int max = QbParams.count(ctx.get(PARAMS, ParamValues.class), QbParams.CRITERION_CUSTOM_MAX);
            if (owned(ctx).size() >= max) {
                ctx.reject(new Violation(null, CriterionCodes.LIMIT, "The Sponsor has " + max + " items",
                    Map.of("max", max)));
                return;
            }
            String key = QbSponsorCriteria.KEY_PREFIX + HexFormat.of().formatHex(ctx.get(RANDOM, byte[].class));
            int order = owned(ctx).stream().mapToInt(r -> (int) AccountEditing.number(r.get("sortOrder"))).max()
                .orElse(0) + 10;
            values.put("ownerId", ctx.request().actorId());
            values.put("criterionKey", key);
            values.put("answerKind", input.answerKind());
            values.put("minValue", input.min() == null ? null : BigDecimal.valueOf(input.min()));
            values.put("maxValue", input.max() == null ? null : BigDecimal.valueOf(input.max()));
            values.put("status", QbSponsorCriteria.ACTIVE);
            values.put("sortOrder", BigDecimal.valueOf(order));
            values.put("createdAt", ctx.opTime());
            values.put("revision", BigDecimal.ONE);
            Object id = ctx.changes().insert(QbSponsorCriteria.ITEM, values);
            ctx.put(OUTPUT, new ItemOutput(String.valueOf(id), key, QbSponsorCriteria.ACTIVE, 1));
            return;
        }
        long revision = AccountEditing.number(row.get("revision")) + 1;
        values.put("answerKind", input.answerKind());
        values.put("revision", BigDecimal.valueOf(revision));
        ctx.changes().update(QbSponsorCriteria.ITEM, row.id(), row.version(), values);
        ctx.put(OUTPUT, new ItemOutput(String.valueOf(row.id()), row.get("criterionKey"), QbSponsorCriteria.ACTIVE,
            revision));
    }

    static void status(ProcessContext ctx, String status) {
        StatusInput input = ctx.get(INPUT, StatusInput.class);
        EntityInstance row = own(ctx, input.itemId());
        if (!AccountEditing.current(ctx, row, input.baseRevision(), CriterionCodes.CHANGED)) {
            return;
        }
        long revision = AccountEditing.number(row.get("revision"));
        if (!status.equals(row.get("status"))) {
            revision++;
            Map<String, Object> values = new LinkedHashMap<>();
            values.put("status", status);
            values.put("changedAt", ctx.opTime());
            values.put("revision", BigDecimal.valueOf(revision));
            ctx.changes().update(QbSponsorCriteria.ITEM, row.id(), row.version(), values);
        }
        ctx.put(OUTPUT, new ItemOutput(String.valueOf(row.id()), row.get("criterionKey"), status, revision));
    }

    /** One of the caller's items; another's or none is 404 (the same, so as not to tell one exists). */
    private static EntityInstance own(ProcessContext ctx, String itemId) {
        return owned(ctx).stream().filter(row -> String.valueOf(row.id()).equals(itemId)).findFirst()
            .orElseThrow(() -> new EntityNotFoundException(QbSponsorCriteria.ITEM + " " + itemId + " not found"));
    }

    private static List<EntityInstance> owned(ProcessContext ctx) {
        return list(ctx, OWNED);
    }

    // ---- a taker's answers ---------------------------------------------------------------------------------------

    public static ProcessDefinition<AnswersInput, AnswersOutput, ProcessContext> answersSave() {
        return ProcessDefinition.define(ANSWERS_SAVE, 1, AnswersInput.class, AnswersOutput.class, ProcessContext.class,
            pb -> {
                answering(pb.description("Saves the caller's answers to one Sponsor's own questions, which decide "
                    + "only which of their publications the caller sees and answers."),
                    ctx -> ctx.get(INPUT, AnswersInput.class).handle(),
                    ctx -> ctx.get(INPUT, AnswersInput.class).publicationId());
                pb.compute("Save the answers", (metadata, ctx) -> answersSaved(ctx));
            });
    }

    public static ProcessDefinition<ClearInput, AnswersOutput, ProcessContext> answersClear() {
        return ProcessDefinition.define(ANSWERS_CLEAR, 1, ClearInput.class, AnswersOutput.class, ProcessContext.class,
            pb -> {
                answering(pb.description("Clears every answer of the caller's to one Sponsor's own questions."),
                    ctx -> ctx.get(INPUT, ClearInput.class).handle(),
                    ctx -> ctx.get(INPUT, ClearInput.class).publicationId());
                pb.compute("Clear the answers", (metadata, ctx) -> cleared(ctx));
            });
    }

    /**
     * The steps before a change of a taker's answers: the ban, the account's lock (as the profile's answers), the
     * Sponsor named, their items and the caller's own rows.
     */
    private static <I> void answering(ProcessDefinitionBuilder<I, AnswersOutput, ProcessContext> pb,
        java.util.function.Function<ProcessContext, String> handle,
        java.util.function.Function<ProcessContext, UUID> publication) {
        pb.permissions(QbPermissions.ME)
            .requiresVerifiedEmail()
            .contextFactory(CriterionProcesses::start)
            .outputMapper(ctx -> ctx.get(OUTPUT, AnswersOutput.class));
        CallerChecks.refuseBanned(pb);
        pb.step("Lock the account", HoldLock.<ProcessContext>exclusive(
                ctx -> QbAccounts.lockName(ctx.request().actorId())))
            .step("Load the Sponsor", QueryEntities.<ProcessContext>all(
                QueryEntities.query(QbSponsorPages.PUBLIC_DATASET, ctx -> EntityQuery.builder()
                    .where(new QueryPredicate.In("handle", handle.apply(ctx) == null ? List.of()
                        : List.of(handle.apply(ctx).toLowerCase(java.util.Locale.ROOT)))).limit(1).build(), PAGE),
                QueryEntities.query(QbPublications.defaultDataset(QbPublications.CARD), ctx -> EntityQuery.builder()
                    .where(new QueryPredicate.In("publicationId", publication.apply(ctx) == null ? List.of()
                        : List.of(publication.apply(ctx)))).limit(1).build(), CARD)))
            .step("Load the items and the caller's answers", QueryEntities.<ProcessContext>all(
                QueryEntities.query(QbSponsorCriteria.ITEM_DATASET, ctx -> EntityQuery.builder()
                    .where(new QueryPredicate.In("ownerId", owner(ctx) == null ? List.of() : List.of(owner(ctx))))
                    .limit(Integer.MAX_VALUE).build(), ITEMS),
                QueryEntities.query(QbAudience.MY_ATTRIBUTE_DATASET, ctx -> EntityQuery.builder()
                    .limit(CriterionRules.MAX_CALLER_ROWS + 1).build(), MINE)));
    }

    /** The Sponsor the page or the publication names (a Sponsor's publication only); none when neither does. */
    static String owner(ProcessContext ctx) {
        EntityInstance page = first(ctx, PAGE);
        if (page != null) {
            return page.get("userId");
        }
        EntityInstance card = first(ctx, CARD);
        return card != null && PublisherKind.SPONSOR.equals(card.get(PublisherKind.KIND_FIELD))
            ? card.get(PublisherKind.ID_FIELD) : null;
    }

    static void answersSaved(ProcessContext ctx) {
        AnswersInput input = ctx.get(INPUT, AnswersInput.class);
        Map<String, CriterionRules.Item> items = items(ctx);
        if (items == null) {
            return;
        }
        CriterionRules.answerProblems(input.customAnswers(), items).forEach(ctx::reject);
        if (ctx.hasViolations()) {
            return;
        }
        String userId = ctx.request().actorId();
        // The rows the answers make, keyed as the table's unique key; only the active items' rows are replaced.
        Map<String, Map<String, Object>> wanted = new LinkedHashMap<>();
        Set<String> answeredKeys = new HashSet<>();
        for (CriterionRules.AnswerInput answer : input.customAnswers()) {
            List<String> options = answer.options() == null ? List.of() : answer.options();
            if (!options.isEmpty()) {
                answeredKeys.add(answer.key());
                for (String option : new HashSet<>(options)) {
                    wanted.put(answer.key() + "|" + option, row(userId, answer.key(), option, null));
                }
            } else if (answer.number() != null) {
                answeredKeys.add(answer.key());
                wanted.put(answer.key() + "|#" + answer.number(), row(userId, answer.key(), null, answer.number()));
            }
        }
        Set<String> active = new HashSet<>();
        items.values().stream().filter(CriterionRules.Item::active).forEach(item -> active.add(item.key()));
        List<EntityInstance> mine = list(ctx, MINE);
        long otherCustomRows = mine.stream().filter(r -> QbSponsorCriteria.custom(r.get("criterionKey"))
            && !active.contains((String) r.get("criterionKey"))).count();
        if (otherCustomRows + wanted.size() > CriterionRules.MAX_ANSWER_ROWS) {
            ctx.reject(new Violation("customAnswers", CriterionCodes.ANSWERS_TOO_MANY, "More than "
                + CriterionRules.MAX_ANSWER_ROWS + " answers in all", Map.of("max", CriterionRules.MAX_ANSWER_ROWS)));
            return;
        }
        Set<String> kept = new HashSet<>();
        for (EntityInstance row : mine) {
            String key = row.get("criterionKey");
            if (!active.contains(key)) {
                continue;
            }
            String rowKey = keyOf(row);
            if (wanted.containsKey(rowKey)) {
                kept.add(rowKey);
            } else {
                ctx.changes().delete(QbAudience.ATTRIBUTE, row.id(), row.version());
            }
        }
        wanted.forEach((key, values) -> {
            if (!kept.contains(key)) {
                ctx.changes().insert(QbAudience.ATTRIBUTE, values);
            }
        });
        long disabledAnswered = mine.stream().map(r -> (String) r.get("criterionKey"))
            .filter(k -> items.containsKey(k) && !active.contains(k)).distinct().count();
        ctx.put(OUTPUT, new AnswersOutput((int) (answeredKeys.size() + disabledAnswered)));
    }

    static void cleared(ProcessContext ctx) {
        Map<String, CriterionRules.Item> items = items(ctx);
        if (items == null) {
            return;
        }
        for (EntityInstance row : list(ctx, MINE)) {
            if (items.containsKey((String) row.get("criterionKey"))) {
                ctx.changes().delete(QbAudience.ATTRIBUTE, row.id(), row.version());
            }
        }
        ctx.put(OUTPUT, new AnswersOutput(0));
    }

    /** The named Sponsor's items by key; none (and a refusal) when nobody is named. */
    private static Map<String, CriterionRules.Item> items(ProcessContext ctx) {
        if (owner(ctx) == null) {
            ctx.reject(new Violation("handle", CriterionCodes.SPONSOR, "No Sponsor of this page or publication",
                Map.of()));
            return null;
        }
        Map<String, CriterionRules.Item> items = new HashMap<>();
        list(ctx, ITEMS).forEach(row -> items.put(row.get("criterionKey"), item(row)));
        return items;
    }

    // ---- shared ------------------------------------------------------------------------------------------------------

    /** An item row as the rules need it. */
    public static CriterionRules.Item item(EntityInstance row) {
        return new CriterionRules.Item(row.get("criterionKey"), row.get("answerKind"),
            CriterionRules.options(row.get("options")), integer(row.get("minValue")), integer(row.get("maxValue")),
            CriterionRules.breaks(row.get("breaks")), row.get("status"));
    }

    private static Map<String, Object> row(String userId, String key, String option, Integer number) {
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("userId", userId);
        values.put("criterionKey", key);
        values.put("valueCode", option);
        values.put("valueNumber", number == null ? null : BigDecimal.valueOf(number));
        return values;
    }

    private static String keyOf(EntityInstance row) {
        Object code = row.get("valueCode");
        Object number = row.get("valueNumber");
        return row.get("criterionKey") + "|" + (code != null ? code
            : "#" + (number instanceof BigDecimal d ? d.intValueExact() : Objects.toString(number)));
    }

    private static Integer integer(Object value) {
        return value instanceof BigDecimal d ? d.intValueExact() : value instanceof Number n ? n.intValue() : null;
    }

    private static EntityInstance first(ProcessContext ctx, String key) {
        List<EntityInstance> rows = list(ctx, key);
        return rows.isEmpty() ? null : rows.getFirst();
    }

    @SuppressWarnings("unchecked")
    static List<EntityInstance> list(ProcessContext ctx, String key) {
        Object found = ctx.contains(key) ? ctx.get(key) : null;
        return found instanceof List<?> rows ? new ArrayList<>((List<EntityInstance>) rows) : List.of();
    }
}
