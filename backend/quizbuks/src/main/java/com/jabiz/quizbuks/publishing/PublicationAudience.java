package com.jabiz.quizbuks.publishing;

import com.jabiz.entity.Violation;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.audience.AudienceCodes;
import com.jabiz.quizbuks.audience.AudienceCount;
import com.jabiz.quizbuks.audience.AudienceCriteria;
import com.jabiz.quizbuks.audience.AudienceCriterion;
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

import java.math.BigDecimal;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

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

    static final String CRITERIA = "criteria";
    static final String COUNTED = "counted";
    static final String RULES = "audienceRules";
    /** Q119d: the publisher's custom items, which their conditions may name by key. */
    static final String ITEMS = "audienceItems";
    /** Q119r: the achievements the conditions name, and the official Sponsor's parameter. */
    static final String ACHIEVEMENTS = "audienceAchievements";
    static final String OFFICIAL = "audienceOfficialOwner";
    /** P30: what the publisher's 「在我这里」 conditions may name ({@link #HERE_VALUES_TEMPLATE}), read only when used. */
    static final String HERE_VALUES = "audienceHereValues";
    /** P30: the publisher's quizzes, tier levels and achievements a condition may name; the editors read it too. */
    public static final String HERE_VALUES_TEMPLATE = "qb.sponsor.audience-here-values";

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
                        com.jabiz.quizbuks.audience.AudiencePricingProcesses.loadRules(RULES),
                        QueryEntities.query(QbSponsorCriteria.ITEM_DATASET, ctx -> EntityQuery.builder()
                            .where(new QueryPredicate.In("ownerId", publisherOf(ctx))).limit(Integer.MAX_VALUE)
                            .build(), ITEMS),
                        // Q119r: the platform's achievements the conditions name, and who the official Sponsor is.
                        QueryEntities.query(com.jabiz.quizbuks.achievement.QbAchievements.DEFAULT_DATASET,
                            ctx -> EntityQuery.builder().where(new QueryPredicate.In("achievementId",
                                achievementIds(ctx))).limit(AudienceCriteria.MAX_CONDITIONS).build(), ACHIEVEMENTS),
                        QueryEntities.query(com.jabiz.quizbuks.wallet.QbWallets.PARAMS_NOW, ctx -> EntityQuery.builder()
                            .where(new QueryPredicate.In("paramKey", achievementIds(ctx).isEmpty() ? List.of()
                                : List.of(com.jabiz.quizbuks.setup.QbParams.ACHIEVEMENT_OFFICIAL_OWNER)))
                            .limit(1).build(), OFFICIAL)))
                    // P30: the publisher's own quizzes, tier levels and achievements (the caller's, through the
                    // sponsor: views), only when a 「在我这里」 condition names one.
                    .step("Load what the conditions here may name", RunTemplate.<ProcessContext>when(
                        ctx -> ctx.get(INPUT, AudienceInput.class).criteria().stream().anyMatch(c -> c != null
                            && AudienceCriteria.HERE_KEYS.contains(c.key()) && c.options() != null),
                        HERE_VALUES_TEMPLATE, ctx -> new HashMap<>(), HERE_VALUES))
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
        Map<String, Set<String>> allowed = new HashMap<>(hereValues(ctx));
        allowed.put(AudienceCriteria.PLATFORM_ACHIEVEMENT, platformAchievements(ctx));
        AudienceCriteria.conditionProblems(input.criteria(), custom, allowed).forEach(ctx::reject);
        if (ctx.hasViolations()) {
            return;
        }
        java.util.Set<String> closed = new java.util.HashSet<>(com.jabiz.quizbuks.audience.AudienceBilling.closed(
            input.criteria().stream().map(c -> c.key()).toList(),
            com.jabiz.quizbuks.audience.AudiencePricingProcesses.rules(rows(ctx))));
        for (int i = 0; i < input.criteria().size(); i++) {
            if (closed.contains(input.criteria().get(i).key())) {
                ctx.reject(new Violation("criteria[" + i + "].key", AudienceCodes.RULE_CLOSED,
                    "The rule " + input.criteria().get(i).key() + " is closed", Map.of()));
            }
        }
        if (ctx.hasViolations()) {
            return;
        }
        replace(ctx, publication, rowsOf(input.criteria(), custom));
        PublicationEditing.write(ctx, publication, Map.of());
    }

    /** Q119r: the achievement ids the conditions name (those of the form only; the checks report the others). */
    static List<Object> achievementIds(ProcessContext ctx) {
        AudienceInput input = ctx.get(INPUT, AudienceInput.class);
        List<Object> ids = new java.util.ArrayList<>();
        AudienceCriterion criterion = AudienceCriteria.find(AudienceCriteria.PLATFORM_ACHIEVEMENT).orElseThrow();
        for (AudienceCriteria.ConditionInput condition : input.criteria()) {
            if (condition != null && AudienceCriteria.PLATFORM_ACHIEVEMENT.equals(condition.key())
                && condition.options() != null) {
                condition.options().stream().filter(criterion::allows).distinct()
                    .forEach(ids::add);
            }
        }
        return ids;
    }

    /** Q119r: of those, the official Sponsor's in use: the only ones a condition may name. */
    static Set<String> platformAchievements(ProcessContext ctx) {
        String official = null;
        for (EntityInstance row : PublicationEditing.list(ctx, OFFICIAL)) {
            Object value = row.get("value");
            official = com.jabiz.quizbuks.achievement.OfficialSponsor.id(value);
        }
        Set<String> found = new HashSet<>();
        for (EntityInstance row : PublicationEditing.list(ctx, ACHIEVEMENTS)) {
            if (com.jabiz.quizbuks.achievement.OfficialSponsor.is(official, row.get("ownerId"))
                && "ACTIVE".equals(row.get("status"))) {
                found.add(String.valueOf(row.id()));
            }
        }
        return found;
    }

    /**
     * P30: the options each 「在我这里」 criterion may name: the publisher's quizzes (both quiz criteria), the levels of
     * their tier graphs and their achievements in use; none of any when the template did not run.
     */
    static Map<String, Set<String>> hereValues(ProcessContext ctx) {
        Set<String> quizzes = new HashSet<>();
        Set<String> tiers = new HashSet<>();
        Set<String> achievements = new HashSet<>();
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> rows = ctx.contains(HERE_VALUES) && ctx.get(HERE_VALUES) instanceof List<?> list
            ? (List<Map<String, Object>>) list : List.of();
        for (Map<String, Object> row : rows) {
            String id = String.valueOf(row.get("valueId"));
            switch (String.valueOf(row.get("kind"))) {
                case "QUIZ" -> quizzes.add(id);
                case "TIER" -> tiers.add(id);
                case "ACHIEVEMENT" -> achievements.add(id);
                default -> { }
            }
        }
        return Map.of(AudienceCriteria.HERE_ANSWERED, quizzes, AudienceCriteria.HERE_PASSED, quizzes,
            AudienceCriteria.HERE_TIER, tiers, AudienceCriteria.HERE_ACHIEVEMENT, achievements);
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

    /** The rows the conditions make, by the table's key (an option, or the criterion's one range). */
    static Map<String, Map<String, Object>> rowsOf(List<AudienceCriteria.ConditionInput> criteria,
        Map<String, AudienceCriterion> custom) {
        Map<String, Map<String, Object>> rows = new LinkedHashMap<>();
        for (AudienceCriteria.ConditionInput condition : criteria) {
            AudienceCriterion criterion = AudienceCriteria.find(condition.key())
                .orElseGet(() -> custom.get(condition.key()));
            if (criterion.kind() == AudienceCriterion.Kind.SET) {
                for (String option : new HashSet<>(condition.options())) {
                    rows.put(condition.key() + "|" + option, row(condition.key(), option, null, null, null));
                }
            } else {
                rows.put(condition.key() + "|" + condition.min() + "-" + condition.max(), row(condition.key(), null,
                    condition.min(), condition.max(), criterion.measure().name()));
            }
        }
        return rows;
    }

    /** Replaces the publication's condition rows by {@code wanted}, leaving those that stay. */
    static void replace(ProcessContext ctx, EntityInstance publication, Map<String, Map<String, Object>> wanted) {
        Set<String> kept = new HashSet<>();
        for (EntityInstance row : PublicationEditing.list(ctx, CRITERIA)) {
            String key = keyOf(row);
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

    private static Map<String, Object> row(String key, String option, Integer min, Integer max, String measure) {
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("criterionKey", key);
        values.put("valueCode", option);
        values.put("minValue", min == null ? null : BigDecimal.valueOf(min));
        values.put("maxValue", max == null ? null : BigDecimal.valueOf(max));
        values.put("measure", measure);
        return values;
    }

    static String keyOf(EntityInstance row) {
        Object code = row.get("valueCode");
        return row.get("criterionKey") + "|" + (code != null ? code
            : integer(row.get("minValue")) + "-" + integer(row.get("maxValue")));
    }

    /** The values of a stored condition row, for a copy of the publication (Q47: conditions travel with it). */
    static Map<String, Object> copyOf(EntityInstance row) {
        return row(row.get("criterionKey"), row.get("valueCode"), integer(row.get("minValue")),
            integer(row.get("maxValue")), row.get("measure"));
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
