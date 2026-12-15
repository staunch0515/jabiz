package com.jabiz.quizbuks.achievement;

import com.jabiz.event.DomainEvent;
import com.jabiz.param.ParamValues;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.certification.NodeCertificates;
import com.jabiz.quizbuks.content.QbContent;
import com.jabiz.quizbuks.play.QbPlay;
import com.jabiz.quizbuks.publishing.QbPublications;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.quizbuks.tree.QbTrees;
import com.jabiz.quizbuks.tree.TreeLighting;
import com.jabiz.quizbuks.tree.TreeLights;
import com.jabiz.quizbuks.tree.TreeProcesses;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.process.steps.HoldLock;
import com.jabiz.runtime.process.steps.LoadParams;
import com.jabiz.runtime.process.steps.PublishEvent;
import com.jabiz.runtime.process.steps.QueryEntities;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/**
 * Q118d (docs/quizbuks/plans/impl/Q118d.md §3): achievements got from the answers, and the one record of every
 * achievement got. {@value #EVALUATE} runs for one subject under their lighting's lock (the same lock as
 * {@code QB_TREE_EVALUATE}: an award is written by one or the other, never both at once) and:
 * <ol>
 *   <li>writes the NODE award of each lit record, not revoked, whose achievement the subject does not hold (the lit
 *       records written before the awards existed, and any the lighting missed);</li>
 *   <li>for a Taker, counts their answers to each owner of an achievement with a rule (in force, {@code recordRule}),
 *       keeps the counts ({@code QbAchievementTally}, written only when they changed) and writes a RECORD award of each
 *       rule met whose achievement they do not hold;</li>
 *   <li>then asks for what an achievement got starts: the nodes whose condition names it ({@code qb.tree.lit}, no node
 *       lit) and the certificates ({@code qb.tree.certificate-due}).</li>
 * </ol>
 * It runs from the minute's job {@value #JOB} (the people whose answers settled since the last minutes, and the subjects
 * with a lit record and no award), the daily full pass {@value #DAILY_JOB} and the event {@value #RECHECK_EVENT} (an
 * award revoked: the rules may hold another way). Counted again every time, never added to: a run that repeats writes
 * nothing.
 */
public final class AchievementRecords {

    public static final String EVALUATE = "QB_ACHIEVEMENT_EVALUATE";
    /** An award revoked: the subject's rules are evaluated again. */
    public static final String RECHECK_EVENT = "qb.achievement.recheck";
    public static final String RECHECK_CONSUMER = "qb.achievement-recheck";
    public static final String JOB = "qb.achievement-records";
    public static final String JOB_CRON = "0 * * * * *";
    public static final String DAILY_JOB = "qb.achievement-records-daily";
    public static final String DAILY_CRON = "0 23 4 * * *";
    public static final String DUE_TEMPLATE = "qb.system.achievement-records-due";
    /** How far back the minute's job looks (missed minutes overlap; the daily pass catches the rest). */
    public static final java.time.Duration WINDOW = java.time.Duration.ofMinutes(5);
    /** The reason of an award revoked with its lit record. */
    public static final String LIT_REVOKED = "LIT_REVOKED";

    static final String INPUT = "records.input";
    static final String OUTPUT = "records.output";
    static final String AWARDS = "records.awards";
    static final String AWARD_REVOCATIONS = "records.awardRevocations";
    static final String LITS = "records.lits";
    static final String LIT_REVOCATIONS = "records.litRevocations";
    static final String ATTEMPTS = "records.attempts";
    static final String TALLIES = "records.tallies";
    static final String CARDS = "records.cards";
    static final String RULED = "records.ruled";
    static final String NAMED = "records.named";
    static final String EARNED = "records.earned";
    static final String RECORDED = "records.recorded";
    static final String PARAMS = "records.params";
    static final int MAX_ROWS = 5000;

    /** A subject to evaluate (a Taker, {@code USER}; a Sponsor's lit records only, {@code SPONSOR}). */
    public record EvaluateInput(String subjectKind, String subjectId) {}

    /** The achievements got by this run, and the awards written for them (Q118d-2: what a revocation names). */
    public record EvaluateOutput(List<String> nodeAwards, List<String> recordAwards, List<String> awardIds) {
        public EvaluateOutput {
            nodeAwards = List.copyOf(nodeAwards);
            recordAwards = List.copyOf(recordAwards);
            awardIds = List.copyOf(awardIds);
        }
    }

    private AchievementRecords() {}

    public static ProcessDefinition<EvaluateInput, EvaluateOutput, ProcessContext> evaluate() {
        return ProcessDefinition.define(EVALUATE, 1, EvaluateInput.class, EvaluateOutput.class, ProcessContext.class,
            pb -> pb
                .description("Gives a person the achievements their answers or lit nodes earn and they do not hold.")
                .permissions(QbPermissions.TREE_SYSTEM)
                .internal()
                .contextFactory((start, input) -> {
                    ProcessContext ctx = new ProcessContext(start);
                    ctx.put(INPUT, input);
                    return ctx;
                })
                .outputMapper(ctx -> ctx.contains(OUTPUT) ? ctx.get(OUTPUT, EvaluateOutput.class)
                    : new EvaluateOutput(List.of(), List.of(), List.of()))
                .step("Lock the subject's lighting", HoldLock.<ProcessContext>exclusive(ctx -> subject(ctx) == null
                    ? null : QbTrees.litLockName(input(ctx).subjectKind(), subject(ctx))))
                // The official Sponsor (whose rules may count every publisher's answers) and the scholar's gate node
                // (where a rule counting since becoming a scholar starts): the requester, 2026-12-13.
                .step("Load the official Sponsor and the scholar's gate", LoadParams.<ProcessContext>optional(
                    ProcessContext::opTime, PARAMS, QbParams.ACHIEVEMENT_OFFICIAL_OWNER, QbParams.TREE_GATE_SCHOLAR))
                .step("Load what the subject holds and answered", QueryEntities.<ProcessContext>all(
                    QueryEntities.query(QbAchievements.defaultDataset(QbAchievements.AWARD), AchievementRecords::mine,
                        AWARDS),
                    QueryEntities.query(QbAchievements.defaultDataset(QbAchievements.AWARD_REVOCATION),
                        AchievementRecords::mine, AWARD_REVOCATIONS),
                    QueryEntities.query(QbTrees.defaultDataset(QbTrees.LIT), AchievementRecords::mine, LITS),
                    QueryEntities.query(QbTrees.defaultDataset(QbTrees.REVOCATION), AchievementRecords::mine,
                        LIT_REVOCATIONS),
                    QueryEntities.query(QbPlay.defaultDataset(QbPlay.ATTEMPT), ctx -> EntityQuery.builder()
                        .where(new QueryPredicate.And(List.of(
                            new QueryPredicate.In("userId", taker(ctx) == null ? List.of() : List.of(taker(ctx))),
                            new QueryPredicate.IsNotNull("submittedAt"),
                            new QueryPredicate.IsNull("onBehalfOf"),
                            // Q126: a fail that may still be retaken (it has a round) counts in no record until a
                            // pass replaces it: only the attempt that passed counts.
                            new QueryPredicate.Or(List.of(new QueryPredicate.IsNull("round"),
                                new QueryPredicate.Eq("passed", true))))))
                        .limit(MAX_ROWS).build(), ATTEMPTS),
                    QueryEntities.query(QbAchievements.defaultDataset(QbAchievements.TALLY), ctx -> EntityQuery
                        .builder().where(new QueryPredicate.In("subjectId",
                            taker(ctx) == null ? List.of() : List.of(taker(ctx)))).limit(MAX_ROWS).build(), TALLIES)))
                .step("Load the owners' rules and the publications answered", QueryEntities.<ProcessContext>all(
                    QueryEntities.query(QbAchievements.DEFAULT_DATASET, ctx -> EntityQuery.builder()
                        .where(new QueryPredicate.And(List.of(
                            new QueryPredicate.In("ownerId", owners(ctx)),
                            new QueryPredicate.Eq("status", QbAchievements.ACTIVE),
                            new QueryPredicate.IsNotNull("recordRule"))))
                        .limit(MAX_ROWS).build(), RULED),
                    QueryEntities.query(QbAchievements.DEFAULT_DATASET, ctx -> EntityQuery.builder()
                        .where(new QueryPredicate.In("achievementId", new ArrayList<Object>(unawarded(ctx))))
                        .limit(MAX_ROWS).build(), NAMED),
                    QueryEntities.query(QbPublications.defaultDataset(QbPublications.CARD), ctx -> EntityQuery
                        .builder().where(new QueryPredicate.In("publicationId", list(ctx, ATTEMPTS).stream()
                            .map(row -> (Object) row.get("publicationId")).distinct().toList()))
                        .limit(MAX_ROWS).build(), CARDS)))
                .compute("Give the achievements earned", (metadata, ctx) -> award(ctx))
                .step("Evaluate the nodes depending on them", PublishEvent.<ProcessContext>when(
                    ctx -> !earned(ctx).isEmpty(), TreeLighting.LIT_EVENT, AchievementRecords::litPayload))
                .step("Ask for the certificates", PublishEvent.<ProcessContext>when(ctx -> ctx.contains(RECORDED),
                    NodeCertificates.DUE_EVENT,
                    ctx -> Map.of("subjectKind", input(ctx).subjectKind(), "subjectId", subject(ctx)))));
    }

    /** An award revoked (from {@value #RECHECK_EVENT}). */
    public static EvaluateInput recheckInput(DomainEvent event) {
        Object kind = event.payload().get("subjectKind");
        Object id = event.payload().get("subjectId");
        return new EvaluateInput(kind == null ? QbTrees.USER : String.valueOf(kind),
            id == null ? null : String.valueOf(id));
    }

    private static EvaluateInput input(ProcessContext ctx) {
        return ctx.get(INPUT, EvaluateInput.class);
    }

    /** The subject evaluated; none for another kind or no id. */
    private static String subject(ProcessContext ctx) {
        EvaluateInput input = input(ctx);
        return QbTrees.LIT_SUBJECTS.contains(input.subjectKind()) && input.subjectId() != null
            && !input.subjectId().isBlank() ? input.subjectId() : null;
    }

    /** The Taker whose answers count (a Sponsor's answers to challenges never do). */
    private static String taker(ProcessContext ctx) {
        return QbTrees.USER.equals(input(ctx).subjectKind()) ? subject(ctx) : null;
    }

    private static EntityQuery mine(ProcessContext ctx) {
        String subject = subject(ctx);
        return EntityQuery.builder().where(new QueryPredicate.And(List.of(
            new QueryPredicate.In("subjectId", subject == null ? List.of() : List.of(subject)),
            new QueryPredicate.Eq("subjectKind", subject == null ? QbTrees.USER : input(ctx).subjectKind()))))
            .limit(MAX_ROWS).build();
    }

    /**
     * The owners of the publications the Taker answered, and the official Sponsor once they answered anything (their
     * rules may count every publisher's answers).
     */
    private static List<Object> owners(ProcessContext ctx) {
        List<Object> owners = new ArrayList<>(list(ctx, ATTEMPTS).stream()
            .map(row -> (Object) text(row.get("publisherId"))).filter(Objects::nonNull).distinct().toList());
        String official = OfficialSponsor.id(param(ctx, QbParams.ACHIEVEMENT_OFFICIAL_OWNER));
        if (official != null && !owners.isEmpty()
            && owners.stream().noneMatch(owner -> OfficialSponsor.is(official, owner))) {
            owners.add(official);
        }
        return List.copyOf(owners);
    }

    private static String param(ProcessContext ctx, String key) {
        ParamValues params = ctx.contains(PARAMS) ? ctx.get(PARAMS, ParamValues.class) : null;
        Object value = params == null ? null : params.find(key, Object.class).orElse(null);
        return value == null || value.toString().isBlank() ? null : value.toString().strip();
    }

    /**
     * When the Taker became a scholar: the earliest lit record, not revoked, of the node {@code qb.tree.gate.scholar-node}
     * names (its map and node both); none while the gate is unset or they have not lit it.
     */
    static Instant scholarSince(ProcessContext ctx) {
        return scholarLit(ctx).map(ScholarLit::at).orElse(null);
    }

    /**
     * When the person became a scholar and by which attempt: the earliest standing lighting of the scholar's gate. The
     * attempt that lit it is left out of {@code sinceScholar} counts by its id (the requester, 2026-12-13: the pass that
     * made one a scholar does not count), not by time alone: the lighting may bear its submission's time.
     */
    static java.util.Optional<ScholarLit> scholarLit(ProcessContext ctx) {
        String gate = param(ctx, QbParams.TREE_GATE_SCHOLAR);
        int slash = gate == null ? -1 : gate.indexOf('/');
        if (slash <= 0) {
            return java.util.Optional.empty();
        }
        String tree = gate.substring(0, slash);
        String node = gate.substring(slash + 1);
        Set<String> revoked = new LinkedHashSet<>();
        list(ctx, LIT_REVOCATIONS).forEach(row -> revoked.add(text(row.get("litId"))));
        return list(ctx, LITS).stream()
            .filter(lit -> tree.equals(text(lit.get("treeId"))) && node.equals(text(lit.get("nodeId")))
                && !revoked.contains(String.valueOf(lit.id())) && instant(lit.get("litAt")) != null)
            .min(java.util.Comparator.comparing(lit -> instant(lit.get("litAt"))))
            .map(lit -> new ScholarLit(instant(lit.get("litAt")), attemptOf(lit)));
    }

    /** The scholar's gate lit at this time, by this attempt (null when not by one). */
    record ScholarLit(Instant at, String attemptId) {}

    private static String attemptOf(EntityInstance lit) {
        Object basis = lit.get("basis");
        if (basis == null) {
            return null;
        }
        try {
            Object attempt = TreeProcesses.parse(String.valueOf(basis)).get("attemptId");
            return attempt == null ? null : String.valueOf(attempt);
        } catch (RuntimeException e) {
            return null;
        }
    }

    private static Set<String> held(ProcessContext ctx) {
        return new LinkedHashSet<>(TreeLights.held(list(ctx, AWARDS).stream()
            .map(row -> new TreeLights.Award(String.valueOf(row.id()), text(row.get("achievementId")))).toList(),
            list(ctx, AWARD_REVOCATIONS).stream().map(row -> text(row.get("awardId"))).toList()));
    }

    /** Q118d-2: the achievements the subject is barred from (revoked by hand, AchievementBars). */
    private static Set<String> barred(ProcessContext ctx) {
        return AchievementBars.barredBy(list(ctx, AWARD_REVOCATIONS));
    }

    /**
     * The lit records not revoked whose achievement is neither held nor barred: the NODE awards to write, earliest
     * first.
     */
    private static List<EntityInstance> unawardedLits(ProcessContext ctx) {
        Set<String> revoked = new LinkedHashSet<>();
        list(ctx, LIT_REVOCATIONS).forEach(row -> revoked.add(text(row.get("litId"))));
        Set<String> held = held(ctx);
        Set<String> barred = barred(ctx);
        List<EntityInstance> lits = new ArrayList<>();
        for (EntityInstance lit : list(ctx, LITS)) {
            Object achievement = lit.get("achievementId");
            if (achievement != null && !revoked.contains(String.valueOf(lit.id()))
                && !held.contains(String.valueOf(achievement)) && !barred.contains(String.valueOf(achievement))) {
                lits.add(lit);
            }
        }
        lits.sort(java.util.Comparator.comparing(lit -> instant(lit.get("litAt")),
            java.util.Comparator.nullsLast(java.util.Comparator.naturalOrder())));
        return lits;
    }

    private static Set<String> unawarded(ProcessContext ctx) {
        Set<String> ids = new LinkedHashSet<>();
        unawardedLits(ctx).forEach(lit -> ids.add(text(lit.get("achievementId"))));
        return ids;
    }

    static void award(ProcessContext ctx) {
        if (subject(ctx) == null) {
            return;
        }
        Set<String> held = held(ctx);
        List<String> nodeAwards = new ArrayList<>();
        List<String> recordAwards = new ArrayList<>();
        List<String> awardIds = new ArrayList<>();
        Map<String, String> ownerOf = new LinkedHashMap<>();
        list(ctx, NAMED).forEach(row -> ownerOf.put(String.valueOf(row.id()), text(row.get("ownerId"))));
        for (EntityInstance lit : unawardedLits(ctx)) {
            String achievement = text(lit.get("achievementId"));
            if (!held.add(achievement)) {
                continue;
            }
            Map<String, Object> values = new LinkedHashMap<>();
            values.put("subjectKind", input(ctx).subjectKind());
            values.put("subjectId", subject(ctx));
            values.put("achievementId", achievement);
            values.put("ownerId", ownerOf.getOrDefault(achievement, ""));
            values.put("awardedAt", ctx.opTime());
            values.put("source", QbAchievements.NODE);
            values.put("litId", String.valueOf(lit.id()));
            awardIds.add(String.valueOf(ctx.changes().insert(QbAchievements.AWARD, values)));
            nodeAwards.add(achievement);
        }
        if (taker(ctx) != null) {
            recordAwards.addAll(records(ctx, held, awardIds));
        }
        List<String> earned = new ArrayList<>(nodeAwards);
        earned.addAll(recordAwards);
        ctx.put(EARNED, List.copyOf(earned));

        ctx.put(OUTPUT, new EvaluateOutput(nodeAwards, recordAwards, awardIds));
    }

    /** Counts the answers for each rule's scope, keeps the counts, and awards the rules met; the achievements got. */
    private static List<String> records(ProcessContext ctx, Set<String> held, List<String> awardIds) {
        Map<String, Boolean> survey = new LinkedHashMap<>();
        Map<String, String> treeOf = new LinkedHashMap<>();
        for (EntityInstance card : list(ctx, CARDS)) {
            String id = String.valueOf((Object) card.get("publicationId"));
            survey.put(id, QbContent.KIND_SURVEY.equals(card.get("kind")));
            treeOf.put(id, text(card.get("treeId")));
        }
        java.util.Optional<ScholarLit> scholar = scholarLit(ctx);
        String scholarAttempt = scholar.map(ScholarLit::attemptId).orElse(null);
        List<RecordRules.Attempt> attempts = new ArrayList<>();
        List<RecordRules.Attempt> sinceScholar = new ArrayList<>();
        for (EntityInstance row : list(ctx, ATTEMPTS)) {
            String publication = String.valueOf((Object) row.get("publicationId"));
            RecordRules.Attempt attempt = new RecordRules.Attempt(text(row.get("publisherId")), survey.getOrDefault(publication, true),
                treeOf.get(publication), text(row.get("onBehalfOf")), instant(row.get("submittedAt")),
                number(row.get("score")), number(row.get("fullScore")), Boolean.TRUE.equals(row.get("passed")),
                text(row.get("rewardStatus")), number(row.get("reward")));
            attempts.add(attempt);
            if (!String.valueOf(row.id()).equals(scholarAttempt)) {
                sinceScholar.add(attempt);
            }
        }
        Map<String, EntityInstance> tallies = new LinkedHashMap<>();
        for (EntityInstance row : list(ctx, TALLIES)) {
            tallies.put(row.get("ownerId") + "\n" + row.get("scopeKey"), row);
        }
        Map<String, RecordRules.Tally> counted = new LinkedHashMap<>();
        Instant scholarSince = scholar.map(ScholarLit::at).orElse(null);
        Set<String> barred = barred(ctx);
        List<String> got = new ArrayList<>();
        for (EntityInstance achievement : list(ctx, RULED)) {
            RecordRule rule;
            try {
                rule = RecordRule.parse(TreeProcesses.parse(String.valueOf((Object) achievement.get("recordRule"))));
            } catch (RuntimeException e) {
                continue; // a rule saved is valid (QB_ACHIEVEMENT_SAVE); one that is not is never met
            }
            String owner = text(achievement.get("ownerId"));
            String key = owner + "\n" + rule.scopeKey();
            RecordRules.Tally tally = counted.computeIfAbsent(key, k -> {
                RecordRules.Tally t = RecordRules.tally(rule.sinceScholar() ? sinceScholar : attempts, owner, rule,
                    scholarSince);
                keep(ctx, tallies.get(k), owner, rule.scopeKey(), t);
                return t;
            });
            String id = String.valueOf(achievement.id());
            if (held.contains(id) || barred.contains(id) || !RecordRules.met(rule, tally)) {
                continue;
            }
            held.add(id);
            Map<String, Object> basis = new LinkedHashMap<>();
            basis.put("rule", rule.toMap());
            basis.put("items", RecordRules.progress(rule, tally).stream().map(item -> {
                Map<String, Object> entry = new LinkedHashMap<>();
                entry.put("item", item.item());
                entry.put("done", item.done());
                entry.put("need", item.need());
                return entry;
            }).toList());
            Map<String, Object> values = new LinkedHashMap<>();
            values.put("subjectKind", QbTrees.USER);
            values.put("subjectId", taker(ctx));
            values.put("achievementId", id);
            values.put("ownerId", owner);
            values.put("awardedAt", ctx.opTime());
            values.put("source", QbAchievements.RECORD);
            values.put("ruleRevision", achievement.get("ruleRevision"));
            values.put("basis", TreeProcesses.json(basis));
            awardIds.add(String.valueOf(ctx.changes().insert(QbAchievements.AWARD, values)));
            got.add(id);
            if (!rule.conditionOnly()) {
                // An achievement only conditions read (the levels' steps) issues no certificate.
                ctx.put(RECORDED, true);
            }
        }
        return got;
    }

    /** Writes the counts of a scope when they changed (the pages' "6 / 20"). */
    private static void keep(ProcessContext ctx, EntityInstance row, String owner, String scopeKey,
        RecordRules.Tally tally) {
        if (row != null && same(row, tally)) {
            return;
        }
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("finished", tally.finished());
        values.put("passed", tally.passed());
        values.put("perfect", tally.perfect());
        values.put("percentSum", tally.percentSum());
        values.put("kudos", tally.kudos());
        values.put("countedAt", ctx.opTime());
        if (row == null) {
            values.put("subjectId", taker(ctx));
            values.put("ownerId", owner);
            values.put("scopeKey", scopeKey);
            ctx.changes().insert(QbAchievements.TALLY, values);
        } else {
            ctx.changes().update(QbAchievements.TALLY, row.id(), row.version(), values);
        }
    }

    private static boolean same(EntityInstance row, RecordRules.Tally tally) {
        return intOf(row.get("finished")) == tally.finished() && intOf(row.get("passed")) == tally.passed()
            && intOf(row.get("perfect")) == tally.perfect()
            && compare(row.get("percentSum"), tally.percentSum()) && compare(row.get("kudos"), tally.kudos());
    }

    private static boolean compare(Object stored, BigDecimal value) {
        BigDecimal number = number(stored);
        return number != null && number.compareTo(value) == 0;
    }

    private static int intOf(Object value) {
        BigDecimal number = number(value);
        return number == null ? -1 : number.intValue();
    }

    @SuppressWarnings("unchecked")
    private static List<String> earned(ProcessContext ctx) {
        return ctx.contains(EARNED) ? (List<String>) ctx.get(EARNED) : List.of();
    }

    /** The nodes whose condition names an achievement got here (no node lit; one level). */
    private static Map<String, Object> litPayload(ProcessContext ctx) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("subjectKind", input(ctx).subjectKind());
        payload.put("subjectId", subject(ctx));
        payload.put("nodeIds", List.of());
        payload.put("achievementIds", earned(ctx));
        payload.put("depth", 1);
        return payload;
    }

    @SuppressWarnings("unchecked")
    private static List<EntityInstance> list(ProcessContext ctx, String key) {
        return ctx.contains(key) ? (List<EntityInstance>) ctx.get(key) : List.of();
    }

    private static BigDecimal number(Object value) {
        return switch (value) {
            case null -> null;
            case BigDecimal b -> b;
            case Number n -> new BigDecimal(n.toString());
            default -> new BigDecimal(String.valueOf(value));
        };
    }

    private static Instant instant(Object value) {
        return switch (value) {
            case null -> null;
            case Instant i -> i;
            case OffsetDateTime o -> o.toInstant();
            default -> Instant.parse(String.valueOf(value));
        };
    }

    private static String text(Object value) {
        return value == null ? null : String.valueOf(value);
    }
}
