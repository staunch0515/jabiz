package com.jabiz.quizbuks.audience;

import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.process.ProcessContext;
import com.jabiz.quizbuks.audience.AudienceCriterion.Measure;
import com.jabiz.quizbuks.audience.AudienceCriterion.Source;
import com.jabiz.quizbuks.criterion.CriterionRules;
import com.jabiz.quizbuks.criterion.QbSponsorCriteria;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.process.steps.QueryEntities;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Predicate;

/**
 * Every audience condition there is now: the plugins ({@link AudiencePlugins}) and those kept as data, rows of
 * {@code QbAudienceRule} headquarters add and change ({@link AudienceConditionProcesses}). A plugin's row holds only
 * whether it is offered, charged for and where it stands; without one it is open, charged for and in its own place.
 * The templates hold the same union ({@code -- @audience:catalog}).
 */
public final class AudienceCatalog {

    /** The most rows of rules there are (the add refuses more), so what a read of all of them is limited to. */
    public static final int MAX_RULES = 200;

    /** One condition as managed. */
    public record Entry(String key, Optional<AudienceCriterion> criterion, boolean enabled, boolean billable, int place) {}

    private final Map<String, Entry> entries;

    private AudienceCatalog(Map<String, Entry> entries) {
        this.entries = entries;
    }

    /** The query of every rule's row. */
    public static QueryEntities.Metadata<ProcessContext> load(String key) {
        return load(ctx -> true, key);
    }

    /** The same when {@code asked}; nothing otherwise. */
    public static <C extends ProcessContext> QueryEntities.Metadata<C> load(Predicate<C> asked, String key) {
        return QueryEntities.query(QbAudiencePricing.defaultDataset(QbAudiencePricing.RULE), ctx -> asked.test(ctx)
            ? EntityQuery.builder().limit(MAX_RULES).build()
            : EntityQuery.builder().where(new QueryPredicate.In("ruleKey", List.of())).limit(1).build(), key);
    }

    /** The catalogue the rules' rows make, in its order. */
    public static AudienceCatalog of(List<EntityInstance> rows) {
        Map<String, EntityInstance> byKey = new HashMap<>();
        rows.forEach(row -> byKey.put(String.valueOf((Object) row.get("ruleKey")), row));
        List<Entry> found = new ArrayList<>();
        for (AudiencePlugins.Plugin plugin : AudiencePlugins.ALL) {
            EntityInstance row = byKey.remove(plugin.key());
            found.add(row == null ? new Entry(plugin.key(), plugin.criterion(), true, true, plugin.order())
                : entry(row, plugin.criterion()));
        }
        // A row of neither is a plugin's that was taken away: no condition any more.
        byKey.values().stream().filter(row -> row.get("answerKind") != null)
            .forEach(row -> found.add(entry(row, Optional.of(criterion(row)))));
        found.sort(Comparator.comparingInt(Entry::place).thenComparing(Entry::key));
        Map<String, Entry> entries = new LinkedHashMap<>();
        found.forEach(entry -> entries.put(entry.key(), entry));
        return new AudienceCatalog(entries);
    }

    private static Entry entry(EntityInstance row, Optional<AudienceCriterion> criterion) {
        return new Entry(String.valueOf((Object) row.get("ruleKey")), criterion, Boolean.TRUE.equals(row.get("enabled")),
            Boolean.TRUE.equals(row.get("billable")), number(row.get("sortOrder")));
    }

    /** What a condition kept as data may say, by how takers answer it. */
    static AudienceCriterion criterion(EntityInstance row) {
        String key = row.get("ruleKey");
        String kind = row.get("answerKind");
        return switch (kind) {
            case QbAudiencePricing.SINGLE, QbAudiencePricing.MULTI -> AudienceCriterion.options(key, Source.ANSWER,
                QbAudiencePricing.MULTI.equals(kind), CriterionRules.options(row.get("options")).stream()
                    .map(CriterionRules.Option::code).toList());
            case QbAudiencePricing.CODE -> AudienceCriterion.open(key, Source.ANSWER, false,
                (QbAudiencePricing.DIGITS.equals(row.get("codeChars")) ? "[0-9]" : "[A-Z0-9]")
                    + "{" + number(row.get("minValue")) + "," + number(row.get("maxValue")) + "}");
            default -> AudienceCriterion.range(key, Source.ANSWER, number(row.get("minValue")),
                number(row.get("maxValue")), QbAudiencePricing.YEAR.equals(kind) ? Measure.YEARS_SINCE : Measure.VALUE);
        };
    }

    /** Every condition in the catalogue's order. */
    public List<Entry> entries() {
        return List.copyOf(entries.values());
    }

    /** Whether a key is managed and priced here. */
    public boolean isRule(String key) {
        return key != null && entries.containsKey(key);
    }

    /** What a condition of this key may say; a Sponsor's own items are not here. */
    public Optional<AudienceCriterion> find(String key) {
        return Optional.ofNullable(key == null ? null : entries.get(key)).flatMap(Entry::criterion);
    }

    /** The keys takers answer in their profile. */
    public List<String> answered() {
        return entries.values().stream().filter(entry -> entry.criterion()
            .filter(criterion -> criterion.source() == Source.ANSWER).isPresent()).map(Entry::key).toList();
    }

    /** Whether each is offered and charged for, by key. */
    public Map<String, AudienceBilling.Rule> rules() {
        Map<String, AudienceBilling.Rule> rules = new HashMap<>();
        entries.values().forEach(entry -> rules.put(entry.key(),
            new AudienceBilling.Rule(entry.enabled(), entry.billable())));
        return rules;
    }

    /** The rule a condition's key is managed and priced by: a Sponsor's own items are all the one. */
    public static String ruleOf(String criterionKey) {
        return QbSponsorCriteria.custom(criterionKey) ? QbSponsorCriteria.RULE_KEY : criterionKey;
    }

    private static int number(Object value) {
        return value instanceof Number n ? n.intValue() : 0;
    }
}
