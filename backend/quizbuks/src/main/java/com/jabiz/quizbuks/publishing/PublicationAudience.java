package com.jabiz.quizbuks.publishing;

import com.jabiz.entity.Violation;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.audience.AudienceCatalog;
import com.jabiz.quizbuks.audience.AudienceCodes;
import com.jabiz.quizbuks.audience.AudienceCount;
import com.jabiz.quizbuks.audience.AudienceCriteria;
import com.jabiz.quizbuks.audience.AudienceCriterion;
import com.jabiz.quizbuks.audience.AudiencePlugins;
import com.jabiz.quizbuks.audience.QbAudience;
import com.jabiz.quizbuks.criterion.CriterionCodes;
import com.jabiz.quizbuks.criterion.CriterionProcesses;
import com.jabiz.quizbuks.criterion.CriterionRules;
import com.jabiz.quizbuks.criterion.QbSponsorCriteria;
import com.jabiz.quizbuks.identity.CallerChecks;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.process.steps.LoadEntity;
import com.jabiz.runtime.process.steps.QueryEntities;
import com.jabiz.runtime.process.steps.RunTemplate;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;

import static com.jabiz.quizbuks.publishing.PublicationEditing.INPUT;
import static com.jabiz.quizbuks.publishing.PublicationEditing.OUTPUT;
import static com.jabiz.quizbuks.publishing.PublicationEditing.PUBLICATION;
import static com.jabiz.quizbuks.publishing.PublicationEditing.PUB_ID;

/**
 * A publication's matching conditions (docs/quizbuks/plans/Q47-audience.md): {@code QB_PUBLICATION_AUDIENCE_SAVE}
 * replaces a draft's conditions (the wizard's step "Audience"), and {@code QB_AUDIENCE_COUNT} tells the sponsor how
 * many takers its conditions and regions reach, rounded ({@link AudienceCount}). The conditions are frozen with the
 * publication once it is submitted (only a draft is edited, D-Q4-2) and copied with it.
 */
public final class PublicationAudience {

    public static final String SAVE = "QB_PUBLICATION_AUDIENCE_SAVE";
    public static final String COUNT = "QB_AUDIENCE_COUNT";
    /** The exact count, run by {@link #COUNT} only (its permission is no role's, D-Q47-5). */
    public static final String COUNT_TEMPLATE = "qb.system.audience-count";

    private static final JsonMapper JSON = JsonMapper.builder().build();

    static final String CRITERIA = "criteria";
    static final String COUNTED = "counted";
    static final String RULES = "audienceRules";
    /** Q119d: the publisher's custom items, which their conditions may name by key. */
    static final String ITEMS = "audienceItems";
    /** What a list a condition chooses from holds, by its template, read only when a condition needs it. */
    private static final String LISTED = "audienceListed.";

    /**
     * @param criteria     the whole of the draft's conditions: those not given are removed, none means everybody
     * @param baseRevision the revision the page edited; when given and no longer current, 422
     */
    public record AudienceInput(@NotNull UUID publicationId, Long baseRevision,
        @NotNull @Size(max = 20) List<AudienceCriteria.@Valid @NotNull ConditionInput> criteria) {}

    /**
     * @param order Q119d: the conditions' keys in the order the page shows them, for the count after each ("N
     *              left"); none: the total only
     */
    public record CountInput(@NotNull UUID publicationId, @Size(max = 20) List<@Size(max = 40) String> order) {}

    public static ProcessDefinition<AudienceInput, PublicationOutput, ProcessContext> save() {
        return ProcessDefinition.define(SAVE, 1, AudienceInput.class, PublicationOutput.class, ProcessContext.class,
            pb -> {
                pb.description("Sets a draft publication's matching conditions on the takers' profiles.")
                    .permissions(QbPermissions.PUBLICATION_WRITE)
                    .requiresVerifiedEmail()
                    .steps(CallerChecks::refuseBanned)
                    .contextFactory((start, input) -> PublicationEditing.start(start, input, input.publicationId()))
                    .outputMapper(ctx -> ctx.get(OUTPUT, PublicationOutput.class));
                PublicationEditing.lockAndLoad(pb);
                loadCriteria(pb);
                // Q47c: the rules headquarters closed cannot be chosen. Q119d: nor custom items but the publisher's
                // own, active ones.
                pb.step("Load the rules", QueryEntities.<ProcessContext>all(
                        AudienceCatalog.load(RULES),
                        QueryEntities.query(QbSponsorCriteria.ITEM_DATASET, ctx -> EntityQuery.builder()
                            .where(new QueryPredicate.In("ownerId", publisherOf(ctx))).limit(Integer.MAX_VALUE)
                            .build(), ITEMS)))
                    // The lists the conditions chosen name values of (the publisher's quizzes, the platform's topics),
                    // through what the caller, a Sponsor, may read: each only when a condition needs it.
                    .steps(b -> AudiencePlugins.VALUE_TEMPLATES.forEach(template -> b.step("Load the values of "
                        + template, RunTemplate.<ProcessContext>when(ctx -> needs(ctx, template), template,
                            ctx -> new HashMap<>(), LISTED + template))))
                    .compute("Save the conditions", (metadata, ctx) -> save(ctx));
            });
    }

    public static ProcessDefinition<CountInput, AudienceCount, ProcessContext> count() {
        return ProcessDefinition.define(COUNT, 1, CountInput.class, AudienceCount.class, ProcessContext.class,
            pb -> pb.description("Counts the takers a publication's regions and conditions reach, rounded.")
                .permissions(QbPermissions.PUBLICATION_WRITE)
                .requiresVerifiedEmail()
                .steps(CallerChecks::refuseBanned)
                .contextFactory((start, input) -> PublicationEditing.start(start, input, input.publicationId()))
                .outputMapper(ctx -> ctx.get(OUTPUT, AudienceCount.class))
                // The caller's own publication only: 404 for anybody else's.
                .step("Load the publication", LoadEntity.by(QbPublications.sponsorDataset(QbPublications.PUBLICATION),
                    PUB_ID, PUBLICATION))
                // The template's permission is no role's: a process runs it, so the exact number never leaves here.
                .step("Count the takers", RunTemplate.<ProcessContext>of(COUNT_TEMPLATE, ctx -> {
                    EntityInstance publication = ctx.get(PUBLICATION, EntityInstance.class);
                    Map<String, Object> params = new HashMap<>();
                    params.put("publicationId", String.valueOf(ctx.get(PUB_ID)));
                    params.put("regions", publication == null ? null : publication.get("regions"));
                    params.put("publisherId", publication == null ? null : publication.get("publisherId"));
                    // F-S2b1: the node it is bound to, whose conditions before answering count too.
                    params.put("treeId", publication == null ? null : publication.get("treeId"));
                    params.put("treeNodeId", publication == null ? null : publication.get("treeNodeId"));
                    params.put("at", ctx.opTime());
                    params.put("order", orderOf(ctx));
                    return params;
                }, COUNTED))
                .compute("Round the count", (metadata, ctx) -> rounded(ctx)));
    }

    /** The conditions the publication has now, to replace them. */
    static <I, O> void loadCriteria(com.jabiz.process.ProcessDefinitionBuilder<I, O, ProcessContext> pb) {
        pb.step("Load the conditions", QueryEntities.<ProcessContext>of(QbAudience.CRITERION_DATASET,
            ctx -> EntityQuery.builder().where(new QueryPredicate.In("publicationId",
                PublicationEditing.ids(ctx.get(PUB_ID)))).limit(QbAudience.MAX_ROWS).build(), CRITERIA));
    }

    static void save(ProcessContext ctx) {
        AudienceInput input = ctx.get(INPUT, AudienceInput.class);
        EntityInstance publication = ctx.get(PUBLICATION, EntityInstance.class);
        if (!PublicationEditing.draft(ctx, publication)
            || !PublicationEditing.current(ctx, publication, input.baseRevision())) {
            return;
        }
        if (Audience.INVITED.equals(publication.get("audience")) && !input.criteria().isEmpty()) {
            ctx.reject(new Violation("criteria", AudienceCodes.INVITED, "An invited publication takes its list, not "
                + "conditions", Map.of()));
            return;
        }
        Map<String, AudienceCriterion> custom = new HashMap<>();
        Set<String> disabled = new HashSet<>();
        for (EntityInstance row : PublicationEditing.list(ctx, ITEMS)) {
            CriterionRules.Item item = CriterionProcesses.item(row);
            if (item.active()) {
                custom.put(item.key(), CriterionRules.criterion(item));
            } else {
                disabled.add(item.key());
            }
        }
        for (int i = 0; i < input.criteria().size(); i++) {
            if (disabled.contains(input.criteria().get(i).key())) {
                ctx.reject(new Violation("criteria[" + i + "].key", CriterionCodes.DISABLED,
                    "The item is disabled", Map.of()));
            }
        }
        AudienceCatalog catalog = AudienceCatalog.of(rows(ctx));
        Function<String, Optional<AudienceCriterion>> find = key -> catalog.find(key)
            .or(() -> Optional.ofNullable(custom.get(key)));
        AudienceCriteria.conditionProblems(input.criteria(), find, listed(ctx)).forEach(ctx::reject);
        if (ctx.hasViolations()) {
            return;
        }
        java.util.Set<String> closed = new java.util.HashSet<>(com.jabiz.quizbuks.audience.AudienceBilling.closed(
            input.criteria().stream().map(c -> c.key()).toList(),
            catalog.rules()));
        for (int i = 0; i < input.criteria().size(); i++) {
            if (closed.contains(input.criteria().get(i).key())) {
                ctx.reject(new Violation("criteria[" + i + "].key", AudienceCodes.RULE_CLOSED,
                    "The rule " + input.criteria().get(i).key() + " is closed", Map.of()));
            }
        }
        if (ctx.hasViolations()) {
            return;
        }
        replace(ctx, publication, rowsOf(input.criteria(), find));
        PublicationEditing.write(ctx, publication, Map.of());
    }

    /** Whether a condition chosen takes values of a list this template reads. */
    private static boolean needs(ProcessContext ctx, String template) {
        AudienceCatalog catalog = AudienceCatalog.of(rows(ctx));
        return ctx.get(INPUT, AudienceInput.class).criteria().stream().anyMatch(condition -> condition != null
            && catalog.find(condition.key()).stream().flatMap(criterion -> criterion.lists().stream())
                .anyMatch(list -> list.template().equals(template)));
    }

    /** The ids each list read holds. */
    private static Map<AudienceCriterion.Values, Set<String>> listed(ProcessContext ctx) {
        Map<AudienceCriterion.Values, Set<String>> listed = new HashMap<>();
        for (String template : AudiencePlugins.VALUE_TEMPLATES) {
            if (ctx.contains(LISTED + template) && ctx.get(LISTED + template) instanceof List<?> rows) {
                for (Object row : rows) {
                    Map<?, ?> value = (Map<?, ?>) row;
                    listed.computeIfAbsent(new AudienceCriterion.Values(template, String.valueOf(value.get("kind"))),
                        list -> new HashSet<>()).add(String.valueOf(value.get("valueId")));
                }
            }
        }
        return listed;
    }

    /** The publication's publisher (none before it is read: no item then). */
    private static List<Object> publisherOf(ProcessContext ctx) {
        EntityInstance publication = ctx.contains(PUBLICATION) ? ctx.get(PUBLICATION, EntityInstance.class) : null;
        if (publication == null) {
            return List.of();
        }
        String publisher = publication.get(PublisherKind.ID_FIELD);
        return List.of(publisher);
    }

    @SuppressWarnings("unchecked")
    private static List<EntityInstance> rows(ProcessContext ctx) {
        Object value = ctx.contains(RULES) ? ctx.get(RULES) : null;
        return value == null ? List.of() : (List<EntityInstance>) value;
    }

    /** The rows the conditions make, by the table's key (an option, or the criterion's one range or parameters). */
    static Map<String, Map<String, Object>> rowsOf(List<AudienceCriteria.ConditionInput> criteria,
        Function<String, Optional<AudienceCriterion>> find) {
        Map<String, Map<String, Object>> rows = new LinkedHashMap<>();
        for (AudienceCriteria.ConditionInput condition : criteria) {
            AudienceCriterion criterion = find.apply(condition.key()).orElseThrow();
            switch (criterion.kind()) {
                case SET -> new HashSet<>(condition.options())
                    .forEach(option -> put(rows, row(condition.key(), option, null, null, null, null)));
                case RANGE -> put(rows, row(condition.key(), null, condition.min(), condition.max(),
                    criterion.measure().name(), null));
                case PARAMS -> put(rows, row(condition.key(), null, null, null, null, paramsJson(criterion,
                    condition.params())));
            }
        }
        return rows;
    }

    private static void put(Map<String, Map<String, Object>> rows, Map<String, Object> row) {
        rows.put(keyOf(row::get), row);
    }

    /** The parameters as JSON, always in the definition's order: the same ones are the same text. */
    private static String paramsJson(AudienceCriterion criterion, Map<String, Object> given) {
        Map<String, Object> ordered = new LinkedHashMap<>();
        criterion.params().forEach(param -> ordered.put(param.name(), given.get(param.name())));
        return JSON.writeValueAsString(ordered);
    }

    /** Replaces the publication's condition rows by {@code wanted}, leaving those that stay. */
    static void replace(ProcessContext ctx, EntityInstance publication, Map<String, Map<String, Object>> wanted) {
        Set<String> kept = new HashSet<>();
        for (EntityInstance row : PublicationEditing.list(ctx, CRITERIA)) {
            String key = keyOf(row::get);
            if (wanted.containsKey(key)) {
                kept.add(key);
            } else {
                ctx.changes().delete(QbAudience.CRITERION, row.id(), row.version());
            }
        }
        wanted.forEach((key, values) -> {
            if (!kept.contains(key)) {
                Map<String, Object> next = new LinkedHashMap<>(values);
                next.put("publicationId", publication.id());
                next.put("publisherKind", publication.get("publisherKind"));
                next.put("publisherId", publication.get("publisherId"));
                ctx.changes().insert(QbAudience.CRITERION, next);
            }
        });
    }

    private static Map<String, Object> row(String key, String option, Integer min, Integer max, String measure,
        String params) {
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("criterionKey", key);
        values.put("valueCode", option);
        values.put("minValue", min == null ? null : BigDecimal.valueOf(min));
        values.put("maxValue", max == null ? null : BigDecimal.valueOf(max));
        values.put("measure", measure);
        values.put("params", params);
        return values;
    }

    /** What makes two rows of a publication the same condition. */
    private static String keyOf(Function<String, Object> row) {
        Object code = row.apply("valueCode");
        Object params = row.apply("params");
        return row.apply("criterionKey") + "|" + (code != null ? code : params != null ? params
            : integer(row.apply("minValue")) + "-" + integer(row.apply("maxValue")));
    }

    /** The values of a stored condition row, for a copy of the publication (Q47: conditions travel with it). */
    static Map<String, Object> copyOf(EntityInstance row) {
        return row(row.get("criterionKey"), row.get("valueCode"), integer(row.get("minValue")),
            integer(row.get("maxValue")), row.get("measure"), row.get("params"));
    }

    private static Integer integer(Object value) {
        return value instanceof BigDecimal d ? d.intValueExact() : value instanceof Number n ? n.intValue() : null;
    }

    /** The order the page gave, without blanks and repeats. */
    private static List<String> keysOf(ProcessContext ctx) {
        Object input = ctx.get(INPUT);
        List<String> order = input instanceof CountInput count && count.order() != null ? count.order() : List.of();
        return order.stream().filter(k -> k != null && !k.isBlank() && !k.contains(",")).distinct().toList();
    }

    private static String orderOf(ProcessContext ctx) {
        List<String> keys = keysOf(ctx);
        return keys.isEmpty() ? null : String.join(",", keys);
    }

    static void rounded(ProcessContext ctx) {
        EntityInstance publication = ctx.get(PUBLICATION, EntityInstance.class);
        if (Audience.INVITED.equals(publication.get("audience"))) {
            ctx.reject(new Violation("publicationId", AudienceCodes.INVITED, "An invited publication reaches its "
                + "list, not an audience", Map.of()));
            return;
        }
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> rows = (List<Map<String, Object>>) ctx.get(COUNTED);
        Object takers = rows == null || rows.isEmpty() ? null : rows.getFirst().get("takers");
        long exact = takers instanceof Number n ? n.longValue() : 0L;
        Object steps = rows == null || rows.isEmpty() ? null : rows.getFirst().get("steps");
        List<Long> counts = steps == null || String.valueOf(steps).isBlank() ? List.of()
            : java.util.Arrays.stream(String.valueOf(steps).split(",")).map(Long::valueOf).toList();
        Object reached = rows == null || rows.isEmpty() ? null : rows.getFirst().get("reached");
        ctx.put(OUTPUT, AudienceCount.of(exact, keysOf(ctx), counts,
            reached instanceof Number n ? n.longValue() : 0L));
    }

    private PublicationAudience() {}
}
