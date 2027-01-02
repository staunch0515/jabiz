package com.jabiz.quizbuks.audience;

import com.jabiz.entity.Violation;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.criterion.CriterionRules;
import com.jabiz.quizbuks.identity.CallerChecks;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.EntityNotFoundException;
import com.jabiz.runtime.process.steps.HoldLock;
import com.jabiz.runtime.process.steps.QueryEntities;
import com.jabiz.runtime.security.RandomBytesStep;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * {@value #SAVE}: headquarters add an audience condition takers answer in their profile, or change one
 * ({@code audience/README.md}). It can be used the moment it is saved: the profile asks it, sponsors choose it, and it
 * costs nothing until an operator prices it. How it is answered and its bounds are set when it is made; its texts may
 * change and options may be added at any time, and one nobody chose may go. Under the rules' lock.
 */
public final class AudienceConditionProcesses {

    public static final String SAVE = "QB_AUDIENCE_CONDITION_SAVE";

    /** What a key made here starts with: no plugin's (a word) and no Sponsor's item's ({@code c-}). */
    static final String KEY_PREFIX = "q-";
    private static final int MAX_CODE = 20;

    private static final String INPUT = "input";
    private static final String OUTPUT = "output";
    private static final String RANDOM = "random";
    private static final String RULES = "rules";
    private static final String TOLD = "told";
    private static final String ASKED = "asked";

    /**
     * @param ruleKey    the condition to change; none for a new one
     * @param name       its name by language
     * @param question   what the profile asks, by language; none: its name
     * @param answerKind one of {@link QbAudiencePricing#ANSWER_KINDS}
     * @param options    its options in order: an existing one by its code, a new one without
     * @param unit       a number's unit by language
     * @param min        a number's least, or a code's least characters
     * @param max        a number's most, or a code's most characters
     * @param codeChars  a code's characters: {@link QbAudiencePricing#DIGITS} or {@link QbAudiencePricing#ALNUM}
     * @param enabled    whether sponsors may use it
     * @param billable   whether it is charged for
     */
    public record ConditionInput(@Size(max = 32) String ruleKey, @NotNull Map<String, String> name,
        Map<String, String> question, @NotNull @Size(max = 8) String answerKind,
        @Size(max = 50) List<CriterionRules.@Valid @NotNull OptionInput> options, Map<String, String> unit, Integer min,
        Integer max, @Size(max = 8) String codeChars, @NotNull Boolean enabled, @NotNull Boolean billable) {}

    public record ConditionOutput(String ruleKey) {}

    public static ProcessDefinition<ConditionInput, ConditionOutput, ProcessContext> save() {
        return ProcessDefinition.define(SAVE, 1, ConditionInput.class, ConditionOutput.class, ProcessContext.class,
            pb -> {
                pb.description("Adds an audience condition takers answer in their profile, or changes one.")
                    .permissions(QbPermissions.AUDIENCE_RULES_WRITE)
                    .requiresVerifiedEmail()
                    .contextFactory((start, input) -> {
                        ProcessContext ctx = new ProcessContext(start);
                        ctx.put(INPUT, input);
                        return ctx;
                    })
                    .outputMapper(ctx -> ctx.get(OUTPUT, ConditionOutput.class));
                CallerChecks.refuseBanned(pb);
                pb.step("Draw a new condition's key", RandomBytesStep.class, new RandomBytesStep.Metadata(RANDOM, 8))
                    .step("Take the rules' turn", HoldLock.<ProcessContext>exclusive(ctx -> QbAudiencePricing.RULES_LOCK))
                    .step("Load the conditions", QueryEntities.<ProcessContext>all(AudienceCatalog.load(RULES)))
                    .step("Look for the options taken out in profiles and publications", QueryEntities.<ProcessContext>all(
                        using(QbAudience.ATTRIBUTE_DATASET, TOLD), using(QbAudience.CRITERION_DATASET, ASKED)))
                    .compute("Save the condition", (metadata, ctx) -> save(ctx));
            });
    }

    /** One row that holds an option the input leaves out; nothing is read when it leaves none out. */
    private static QueryEntities.Metadata<ProcessContext> using(String dataset, String key) {
        return QueryEntities.query(dataset, ctx -> EntityQuery.builder().where(new QueryPredicate.And(List.of(
            new QueryPredicate.Eq("criterionKey", Objects.requireNonNullElse(input(ctx).ruleKey(), "")),
            new QueryPredicate.In("valueCode", removed(ctx))))).limit(1).build(), key);
    }

    private static List<Object> removed(ProcessContext ctx) {
        EntityInstance row = existing(ctx);
        List<String> kept = input(ctx).options() == null ? List.of()
            : input(ctx).options().stream().map(CriterionRules.OptionInput::code).filter(Objects::nonNull).toList();
        return row == null ? List.of() : CriterionRules.options(row.get("options")).stream()
            .map(CriterionRules.Option::code).filter(code -> !kept.contains(code)).map(Object.class::cast).toList();
    }

    static void save(ProcessContext ctx) {
        ConditionInput input = input(ctx);
        EntityInstance row = existing(ctx);
        List<EntityInstance> rows = AudiencePricingProcesses.list(ctx, RULES);
        if (input.ruleKey() != null && row == null) {
            throw new EntityNotFoundException(QbAudiencePricing.RULE + " " + input.ruleKey() + " not found");
        }
        if (row == null && rows.size() >= AudienceCatalog.MAX_RULES) {
            ctx.reject(new Violation(null, AudienceCodes.RULES_LIMIT, "There are " + AudienceCatalog.MAX_RULES
                + " conditions", Map.of("max", AudienceCatalog.MAX_RULES)));
            return;
        }
        List<Violation> problems = new ArrayList<>();
        Violation name = CriterionRules.name(input.name());
        if (name != null) {
            problems.add(name);
        }
        String options = null;
        String kind = input.answerKind();
        if (row != null ? !fixed(row, input) : QbAudiencePricing.YEAR.equals(kind)) {
            problems.add(new Violation("answerKind", AudienceCodes.DEFINITION_FIXED, "How a condition is answered is "
                + "set when it is made", Map.of()));
        } else if (QbAudiencePricing.CODE.equals(kind) || QbAudiencePricing.YEAR.equals(kind)) {
            problems.addAll(form(input));
        } else {
            CriterionRules.Saved saved = CriterionRules.save(kind, question(input), input.options(), input.min(),
                input.max(), null, input.unit(), row == null ? null : item(row), used(ctx));
            problems.addAll(saved.problems());
            options = saved.options().isEmpty() ? null : CriterionRules.optionsJson(saved.options());
        }
        problems.forEach(ctx::reject);
        if (ctx.hasViolations()) {
            return;
        }
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("name", CriterionRules.texts(input.name()));
        values.put("question", CriterionRules.texts(input.question()));
        values.put("answerKind", kind);
        values.put("options", options);
        values.put("unit", CriterionRules.texts(input.unit()));
        values.put("minValue", input.min() == null ? null : BigDecimal.valueOf(input.min()));
        values.put("maxValue", input.max() == null ? null : BigDecimal.valueOf(input.max()));
        values.put("codeChars", QbAudiencePricing.CODE.equals(kind) ? input.codeChars() : null);
        values.put("enabled", input.enabled());
        values.put("billable", input.billable());
        values.put("updatedAt", ctx.opTime());
        values.put("updatedBy", ctx.request().actorId());
        if (row != null) {
            ctx.changes().update(QbAudiencePricing.RULE, row.id(), row.version(), values);
            ctx.put(OUTPUT, new ConditionOutput(input.ruleKey()));
            return;
        }
        String key = KEY_PREFIX + HexFormat.of().formatHex(ctx.get(RANDOM, byte[].class));
        int last = AudienceCatalog.of(rows).entries().stream().mapToInt(AudienceCatalog.Entry::place).max().orElse(0);
        values.put("ruleKey", key);
        values.put("sortOrder", BigDecimal.valueOf(Math.min(last + 10, 9999)));
        ctx.changes().insert(QbAudiencePricing.RULE, values);
        ctx.put(OUTPUT, new ConditionOutput(key));
    }

    /** The checks of a code's form, and of a birth year, whose texts only change. */
    private static List<Violation> form(ConditionInput input) {
        List<Violation> problems = new ArrayList<>();
        if (input.options() != null && !input.options().isEmpty()) {
            problems.add(new Violation("options", AudienceCodes.DEFINITION_FIXED, "It has no options", Map.of()));
        }
        boolean code = QbAudiencePricing.CODE.equals(input.answerKind());
        if (code && (input.min() == null || input.max() == null || input.min() < 1 || input.max() > MAX_CODE
            || input.min() > input.max() || !List.of(QbAudiencePricing.DIGITS, QbAudiencePricing.ALNUM)
                .contains(String.valueOf(input.codeChars())))) {
            problems.add(new Violation("min", AudienceCodes.CODE_FORM, "A code has from 1 to " + MAX_CODE
                + " digits or letters", Map.of("max", MAX_CODE)));
        }
        return problems;
    }

    /** Whether the input leaves how the condition is answered as it was made. */
    private static boolean fixed(EntityInstance row, ConditionInput input) {
        return input.answerKind().equals(row.get("answerKind")) && Objects.equals(input.min(), integer(row, "minValue"))
            && Objects.equals(input.max(), integer(row, "maxValue"))
            && Objects.equals(input.codeChars(), row.get("codeChars"));
    }

    /** What the profile asks: the question, else the name (whose own problem is told once, on the name). */
    private static Map<String, String> question(ConditionInput input) {
        return CriterionRules.texts(input.question()) != null ? input.question()
            : CriterionRules.texts(input.name()) != null ? input.name() : Map.of("en", "-");
    }

    private static CriterionRules.Item item(EntityInstance row) {
        return new CriterionRules.Item(row.get("ruleKey"), row.get("answerKind"),
            CriterionRules.options(row.get("options")), integer(row, "minValue"), integer(row, "maxValue"), List.of(), null);
    }

    private static boolean used(ProcessContext ctx) {
        return !AudiencePricingProcesses.list(ctx, TOLD).isEmpty() || !AudiencePricingProcesses.list(ctx, ASKED).isEmpty();
    }

    /** The condition to change, kept as data: a plugin's row is none. */
    private static EntityInstance existing(ProcessContext ctx) {
        String key = input(ctx).ruleKey();
        return key == null ? null : AudiencePricingProcesses.list(ctx, RULES).stream()
            .filter(row -> key.equals(row.get("ruleKey")) && row.get("answerKind") != null).findFirst().orElse(null);
    }

    private static ConditionInput input(ProcessContext ctx) {
        return ctx.get(INPUT, ConditionInput.class);
    }

    private static Integer integer(EntityInstance row, String field) {
        Object value = row.get(field);
        return value instanceof Number n ? n.intValue() : null;
    }

    private AudienceConditionProcesses() {}
}
