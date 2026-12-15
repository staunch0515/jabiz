package com.jabiz.quizbuks.audience;

import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinitionBuilder;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.tree.QbTrees;
import com.jabiz.quizbuks.tree.TreeGates;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.process.steps.QueryEntities;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.YearMonth;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;

/**
 * The stored rows of matching read by a process, for {@link AudienceMatch}: the start's check (Q47) reads a
 * publication's conditions and the caller's own attributes in the statement it reads the card with.
 */
public final class AudienceRows {

    /** The publication's conditions, through the default dataset; none for a null publication. */
    public static <C extends ProcessContext> QueryEntities.Metadata<C> conditions(Function<C, Object> publicationId,
        String targetKey) {
        return QueryEntities.query(QbAudience.CRITERION_DATASET, ctx -> {
            Object id = publicationId.apply(ctx);
            return EntityQuery.builder().where(new QueryPredicate.In("publicationId",
                id == null ? List.of() : List.of(id))).limit(QbAudience.MAX_ROWS).build();
        }, targetKey);
    }

    /**
     * The caller's own attributes (the {@code me:} dataset holds nothing else), the answers to custom items (Q119d)
     * too: at most {@code CriterionRules.MAX_CALLER_ROWS}, which the answers' cap keeps them under.
     */
    public static <C extends ProcessContext> QueryEntities.Metadata<C> callers(String targetKey) {
        return QueryEntities.query(QbAudience.MY_ATTRIBUTE_DATASET,
            ctx -> EntityQuery.builder().limit(com.jabiz.quizbuks.criterion.CriterionRules.MAX_CALLER_ROWS).build(),
            targetKey);
    }

    /** Whether the attributes meet the conditions at {@code at} (years in UTC, as the templates). */
    public static boolean matches(List<EntityInstance> conditions, List<EntityInstance> attributes, Instant at) {
        return matches(conditions, attributes, List.of(), at);
    }

    /**
     * The same with the caller's derived rows (Q119r, {@link #derived}): a process that read them with
     * {@link #loadDerived} passes {@code derived(ctx)}.
     */
    public static boolean matches(List<EntityInstance> conditions, List<EntityInstance> attributes,
        List<AudienceMatch.ProfileRow> derived, Instant at) {
        List<AudienceMatch.ProfileRow> rows = new ArrayList<>(attributes.stream()
            .filter(row -> !AudienceDerived.derived(row.get("criterionKey")))
            .map(row -> new AudienceMatch.ProfileRow(row.get("criterionKey"), row.get("valueCode"),
                integer(row.get("valueNumber")))).toList());
        rows.addAll(derived);
        return AudienceMatch.matches(
            conditions.stream().map(row -> new AudienceMatch.ConditionRow(row.get("criterionKey"),
                row.get("valueCode"), integer(row.get("minValue")), integer(row.get("maxValue")))).toList(),
            rows, YearMonth.from(at.atZone(ZoneOffset.UTC)));
    }

    private static final String SOURCES = "audience.derivedSources";
    private static final String ACCOUNT = "audience.derivedAccount";
    private static final String PROFILE = "audience.derivedProfile";
    private static final String PARAMS = "audience.derivedParams";
    private static final String PASSED = "audience.derivedPassed";
    private static final String LITS = "audience.derivedLits";
    private static final String LIT_REVOCATIONS = "audience.derivedLitRevocations";
    private static final String AWARDS = "audience.derivedAwards";
    private static final String AWARD_REVOCATIONS = "audience.derivedAwardRevocations";
    private static final String HERE_ATTEMPTS = "audience.hereAttempts";
    private static final String HERE_PUBLICATIONS = "audience.herePublications";
    private static final String HERE_TREES = "audience.hereTrees";
    private static final String HERE_LITS = "audience.hereLits";
    private static final String HERE_LIT_REVOCATIONS = "audience.hereLitRevocations";
    private static final String HERE_AWARDS = "audience.hereAwards";
    private static final String HERE_AWARD_REVOCATIONS = "audience.hereAwardRevocations";
    /** P30: the most publications of the named quizzes read (a quiz is published a few times, not thousands). */
    static final int MAX_HERE_PUBLICATIONS = 2000;
    /** P30: the most graphs of a publisher read (the parameter {@code qb.tree.sponsor.max-trees} is 10 by default). */
    static final int MAX_HERE_TREES = 100;
    /** The most passed attempts read; enough for {@link AudienceCriteria#MAX_PASSES} publications in practice. */
    static final int MAX_PASSED_ROWS = 5000;

    /**
     * Q119r: reads what the caller's derived rows come from ({@link AudienceDerived}), only when the conditions read
     * under {@code conditionsKey} name a derived criterion: then one statement (account, profile, the two parameters,
     * the passed attempts) and, when the scholar gate's node or the official Sponsor is set and asked, one more (the
     * gate's lightings, the official awards, and their revocations). Otherwise nothing is sent: the statement budget
     * of a publication without such conditions is unchanged.
     */
    public static <I, O> void loadDerived(ProcessDefinitionBuilder<I, O, ProcessContext> pb, String conditionsKey) {
        Function<ProcessContext, Boolean> asked = ctx -> AudienceDerived.needed(keys(ctx, conditionsKey));
        pb.step("Load what the conditions' derived criteria read", QueryEntities.<ProcessContext>all(
            QueryEntities.query(QbAudience.MY_ACCOUNT_DATASET, ctx -> EntityQuery.builder().where(new QueryPredicate.In(
                "userId", ids(asked.apply(ctx), uuidOrNull(ctx.request().actorId())))).limit(1).build(), ACCOUNT),
            QueryEntities.query(com.jabiz.quizbuks.identity.QbAccounts.MY_PROFILE_DATASET, ctx -> EntityQuery.builder()
                .where(new QueryPredicate.In("userId", ids(asked.apply(ctx), ctx.request().actorId()))).limit(1)
                .build(), PROFILE),
            QueryEntities.query(com.jabiz.quizbuks.wallet.QbWallets.PARAMS_NOW, ctx -> EntityQuery.builder().where(new QueryPredicate.In(
                "paramKey", asked.apply(ctx) ? List.of(com.jabiz.quizbuks.setup.QbParams.TREE_GATE_SCHOLAR,
                    com.jabiz.quizbuks.setup.QbParams.ACHIEVEMENT_OFFICIAL_OWNER) : List.of())).limit(2).build(),
                PARAMS),
            QueryEntities.query(com.jabiz.quizbuks.play.QbPlay.TAKER_ATTEMPTS, ctx -> EntityQuery.builder()
                .where(new QueryPredicate.And(List.of(
                    new QueryPredicate.In("userId", ids(asked.apply(ctx)
                        && keys(ctx, conditionsKey).contains(AudienceCriteria.PASSES), ctx.request().actorId())),
                    new QueryPredicate.Eq("passed", true))))
                .limit(MAX_PASSED_ROWS).build(), PASSED),
            // P30 (「在我这里」): the caller's submitted attempts at the publisher's publications, the publications of the
            // quizzes named, the publisher's graphs, the caller's lightings of the nodes named and their awards of the
            // achievements named, with the revocations: in the same statement, only when asked.
            QueryEntities.query(com.jabiz.quizbuks.play.QbPlay.TAKER_ATTEMPTS, ctx -> EntityQuery.builder()
                .where(new QueryPredicate.And(List.of(
                    new QueryPredicate.In("userId", ids(askedAny(ctx, conditionsKey, AudienceCriteria.HERE_ANSWERED,
                        AudienceCriteria.HERE_PASSED, AudienceCriteria.HERE_ANSWERS), ctx.request().actorId())),
                    new QueryPredicate.Eq("publisherId", publisherText(ctx, conditionsKey)),
                    new QueryPredicate.Eq("status", com.jabiz.quizbuks.play.AttemptStatus.SUBMITTED),
                    // Q126: a fail that may still be retaken counts nowhere until a pass replaces it.
                    new QueryPredicate.Or(List.of(new QueryPredicate.IsNull("round"),
                        new QueryPredicate.Eq("passed", true))))))
                .limit(MAX_PASSED_ROWS).build(), HERE_ATTEMPTS),
            QueryEntities.query(com.jabiz.quizbuks.publishing.QbPublications.defaultDataset(
                com.jabiz.quizbuks.publishing.QbPublications.PUBLICATION), ctx -> EntityQuery.builder()
                .where(new QueryPredicate.And(List.of(
                    new QueryPredicate.In("quizId", uuids(options(ctx, conditionsKey, AudienceCriteria.HERE_ANSWERED,
                        AudienceCriteria.HERE_PASSED))),
                    new QueryPredicate.Eq("publisherId", publisherText(ctx, conditionsKey)))))
                .limit(MAX_HERE_PUBLICATIONS).build(), HERE_PUBLICATIONS),
            QueryEntities.query(QbTrees.defaultDataset(QbTrees.TREE), ctx -> EntityQuery.builder()
                .where(new QueryPredicate.And(List.of(
                    new QueryPredicate.In("ownerId", askedAny(ctx, conditionsKey, AudienceCriteria.HERE_TIER)
                        && publisher(ctx, conditionsKey) != null ? List.of(publisher(ctx, conditionsKey)) : List.of()),
                    new QueryPredicate.Eq("ownerKind", QbTrees.SPONSOR))))
                .limit(MAX_HERE_TREES).build(), HERE_TREES),
            QueryEntities.query(QbTrees.MY_LITS, ctx -> EntityQuery.builder()
                .where(new QueryPredicate.And(List.of(
                    new QueryPredicate.In("nodeId", new ArrayList<>(options(ctx, conditionsKey,
                        AudienceCriteria.HERE_TIER))),
                    new QueryPredicate.Eq("subjectKind", QbTrees.USER))))
                .limit(QbAudience.MAX_ROWS).build(), HERE_LITS),
            QueryEntities.query(QbTrees.MY_REVOCATIONS, ctx -> EntityQuery.builder()
                .where(new QueryPredicate.In("subjectKind", askedAny(ctx, conditionsKey, AudienceCriteria.HERE_TIER)
                    ? List.of(QbTrees.USER) : List.of())).limit(QbAudience.MAX_ROWS).build(), HERE_LIT_REVOCATIONS),
            QueryEntities.query(com.jabiz.quizbuks.achievement.QbAchievements.MY_AWARDS, ctx -> EntityQuery.builder()
                .where(new QueryPredicate.And(List.of(
                    new QueryPredicate.In("achievementId", new ArrayList<>(options(ctx, conditionsKey,
                        AudienceCriteria.HERE_ACHIEVEMENT))),
                    new QueryPredicate.Eq("subjectKind", QbTrees.USER),
                    new QueryPredicate.Eq("ownerId", publisherText(ctx, conditionsKey)))))
                .limit(QbAudience.MAX_ROWS).build(), HERE_AWARDS),
            QueryEntities.query(com.jabiz.quizbuks.achievement.QbAchievements.MY_AWARD_REVOCATIONS,
                ctx -> EntityQuery.builder().where(new QueryPredicate.In("subjectKind",
                    askedAny(ctx, conditionsKey, AudienceCriteria.HERE_ACHIEVEMENT) ? List.of(QbTrees.USER)
                        : List.of())).limit(QbAudience.MAX_ROWS).build(), HERE_AWARD_REVOCATIONS)));
        pb.step("Load the scholar gate's lightings and the platform's awards", QueryEntities.<ProcessContext>all(
            QueryEntities.query(com.jabiz.quizbuks.tree.QbTrees.MY_LITS, ctx -> {
                TreeGates.GateNode gate = gate(ctx, conditionsKey);
                return EntityQuery.builder().where(new QueryPredicate.And(List.of(
                    new QueryPredicate.In("subjectKind", gate == null ? List.of() : List.of(QbTrees.USER)),
                    new QueryPredicate.Eq("treeId", gate == null ? "" : gate.treeId()),
                    new QueryPredicate.Eq("nodeId", gate == null ? "" : gate.nodeId()))))
                    .limit(QbAudience.MAX_ROWS).build();
            }, LITS),
            QueryEntities.query(com.jabiz.quizbuks.tree.QbTrees.MY_REVOCATIONS, ctx -> EntityQuery.builder()
                .where(new QueryPredicate.In("subjectKind", gate(ctx, conditionsKey) == null ? List.of()
                    : List.of(QbTrees.USER))).limit(QbAudience.MAX_ROWS).build(), LIT_REVOCATIONS),
            QueryEntities.query(com.jabiz.quizbuks.achievement.QbAchievements.MY_AWARDS, ctx -> {
                String official = official(ctx, conditionsKey);
                return EntityQuery.builder().where(new QueryPredicate.And(List.of(
                    new QueryPredicate.In("subjectKind", official == null ? List.of() : List.of(QbTrees.USER)),
                    new QueryPredicate.Eq("ownerId", official == null ? "" : official))))
                    .limit(QbAudience.MAX_ROWS).build();
            }, AWARDS),
            QueryEntities.query(com.jabiz.quizbuks.achievement.QbAchievements.MY_AWARD_REVOCATIONS,
                ctx -> EntityQuery.builder().where(new QueryPredicate.In("subjectKind",
                    official(ctx, conditionsKey) == null ? List.of() : List.of(QbTrees.USER)))
                    .limit(QbAudience.MAX_ROWS).build(), AWARD_REVOCATIONS)));
        pb.compute("Work out the derived rows", (metadata, ctx) -> {
            if (AudienceDerived.needed(keys(ctx, conditionsKey))) {
                ctx.put(SOURCES, AudienceDerived.rows(sources(ctx)));
            }
        });
    }

    /** The derived rows {@link #loadDerived} worked out; none when the conditions name no derived criterion. */
    @SuppressWarnings("unchecked")
    public static List<AudienceMatch.ProfileRow> derived(ProcessContext ctx) {
        Object rows = ctx.contains(SOURCES) ? ctx.get(SOURCES) : null;
        return rows instanceof List<?> list ? (List<AudienceMatch.ProfileRow>) list : List.of();
    }

    static AudienceDerived.Sources sources(ProcessContext ctx) {
        EntityInstance account = first(ctx, ACCOUNT);
        EntityInstance profile = first(ctx, PROFILE);
        Set<String> revokedLits = new HashSet<>();
        list(ctx, LIT_REVOCATIONS).forEach(r -> revokedLits.add(String.valueOf((Object) r.get("litId"))));
        Instant since = null;
        for (EntityInstance lit : list(ctx, LITS)) {
            Instant at = instant(lit.get("litAt"));
            if (!revokedLits.contains(String.valueOf(lit.id())) && at != null && (since == null || at.isBefore(since))) {
                since = at;
            }
        }
        // Only the caller's own attempts, not a Sponsor's on their behalf (F-S4a).
        List<String> passed = list(ctx, PASSED).stream().filter(a -> a.get("onBehalfOf") == null)
            .map(a -> String.valueOf((Object) a.get("publicationId"))).toList();
        Set<String> revokedAwards = new HashSet<>();
        list(ctx, AWARD_REVOCATIONS).forEach(r -> revokedAwards.add(String.valueOf((Object) r.get("awardId"))));
        List<String> achievements = list(ctx, AWARDS).stream()
            .filter(a -> !revokedAwards.contains(String.valueOf(a.id())))
            .map(a -> String.valueOf((Object) a.get("achievementId"))).toList();
        return new AudienceDerived.Sources(account == null ? null : (String) account.get("locale"), since,
            profile == null ? null : instant(profile.get("createdAt")), passed, achievements, here(ctx));
    }

    /** P30: the caller's 「在我这里」 with the conditions' publisher; none without such a condition. */
    static AudienceDerived.Here here(ProcessContext ctx) {
        if (!ctx.contains(HERE_ATTEMPTS) && !ctx.contains(HERE_LITS) && !ctx.contains(HERE_AWARDS)) {
            return null;
        }
        java.util.Map<String, String> quizOf = new java.util.HashMap<>();
        for (EntityInstance publication : list(ctx, HERE_PUBLICATIONS)) {
            Object quiz = publication.get("quizId");
            if (quiz != null) {
                quizOf.put(String.valueOf(publication.id()), String.valueOf(quiz));
            }
        }
        Set<String> answered = new java.util.TreeSet<>();
        Set<String> passedQuizzes = new java.util.TreeSet<>();
        int submitted = 0;
        for (EntityInstance attempt : list(ctx, HERE_ATTEMPTS)) {
            // The caller's own (not a Sponsor's on their behalf, F-S4a), submitted.
            if (attempt.get("onBehalfOf") != null
                || !com.jabiz.quizbuks.play.AttemptStatus.SUBMITTED.equals(attempt.get("status"))
                || com.jabiz.quizbuks.play.Retakes.provisionalFail(attempt)) {
                continue;
            }
            submitted++;
            String quiz = quizOf.get(String.valueOf((Object) attempt.get("publicationId")));
            if (quiz != null) {
                answered.add(quiz);
                if (Boolean.TRUE.equals(attempt.get("passed"))) {
                    passedQuizzes.add(quiz);
                }
            }
        }
        Set<String> trees = new HashSet<>();
        list(ctx, HERE_TREES).forEach(tree -> trees.add(String.valueOf(tree.id())));
        Set<String> revokedLits = new HashSet<>();
        list(ctx, HERE_LIT_REVOCATIONS).forEach(r -> revokedLits.add(String.valueOf((Object) r.get("litId"))));
        List<String> lit = list(ctx, HERE_LITS).stream()
            .filter(l -> trees.contains(String.valueOf((Object) l.get("treeId")))
                && !revokedLits.contains(String.valueOf(l.id())))
            .map(l -> String.valueOf((Object) l.get("nodeId"))).toList();
        Set<String> revokedAwards = new HashSet<>();
        list(ctx, HERE_AWARD_REVOCATIONS).forEach(r -> revokedAwards.add(String.valueOf((Object) r.get("awardId"))));
        List<String> held = list(ctx, HERE_AWARDS).stream()
            .filter(a -> !revokedAwards.contains(String.valueOf(a.id())))
            .map(a -> String.valueOf((Object) a.get("achievementId"))).toList();
        return new AudienceDerived.Here(answered, passedQuizzes, submitted, lit, held);
    }

    /** P30: the publisher of the conditions read (each row carries it; one publication's are one publisher's). */
    private static String publisher(ProcessContext ctx, String conditionsKey) {
        for (EntityInstance row : list(ctx, conditionsKey)) {
            Object id = row.get("publisherId");
            if (id != null) {
                return String.valueOf(id);
            }
        }
        return null;
    }

    /** The publisher, or a value no row has (an {@code Eq} filter must name something). */
    private static String publisherText(ProcessContext ctx, String conditionsKey) {
        String publisher = publisher(ctx, conditionsKey);
        return publisher == null ? "" : publisher;
    }

    private static boolean askedAny(ProcessContext ctx, String conditionsKey, String... criteria) {
        Set<String> keys = keys(ctx, conditionsKey);
        for (String criterion : criteria) {
            if (keys.contains(criterion)) {
                return true;
            }
        }
        return false;
    }

    /** The options the conditions name under these criteria. */
    private static Set<String> options(ProcessContext ctx, String conditionsKey, String... criteria) {
        Set<String> wanted = Set.of(criteria);
        Set<String> options = new java.util.TreeSet<>();
        for (EntityInstance row : list(ctx, conditionsKey)) {
            Object code = row.get("valueCode");
            if (code != null && wanted.contains(row.get("criterionKey"))) {
                options.add(String.valueOf(code));
            }
        }
        return options;
    }

    private static List<Object> uuids(Set<String> ids) {
        List<Object> found = new ArrayList<>();
        ids.forEach(id -> {
            UUID uuid = uuidOrNull(id);
            if (uuid != null) {
                found.add(uuid);
            }
        });
        return found;
    }

    private static TreeGates.GateNode gate(ProcessContext ctx, String conditionsKey) {
        if (!keys(ctx, conditionsKey).contains(AudienceCriteria.TENURE)) {
            return null;
        }
        // As written, untrimmed: the gate's own reading (TreeGates.parse, play.ScholarGate).
        for (EntityInstance row : list(ctx, PARAMS)) {
            if (com.jabiz.quizbuks.setup.QbParams.TREE_GATE_SCHOLAR.equals(row.get("paramKey"))) {
                return TreeGates.parse(row.get("value")).orElse(null);
            }
        }
        return null;
    }

    private static String official(ProcessContext ctx, String conditionsKey) {
        return keys(ctx, conditionsKey).contains(AudienceCriteria.PLATFORM_ACHIEVEMENT)
            ? com.jabiz.quizbuks.achievement.OfficialSponsor.id(
                param(ctx, com.jabiz.quizbuks.setup.QbParams.ACHIEVEMENT_OFFICIAL_OWNER)) : null;
    }

    /** A parameter's value as text, trimmed; null when absent or empty (as the templates' nullif(trim(…))). */
    private static String param(ProcessContext ctx, String key) {
        for (EntityInstance row : list(ctx, PARAMS)) {
            if (key.equals(row.get("paramKey")) && row.get("value") != null) {
                String text = String.valueOf((Object) row.get("value")).trim();
                return text.isEmpty() ? null : text;
            }
        }
        return null;
    }

    private static Set<String> keys(ProcessContext ctx, String conditionsKey) {
        Set<String> keys = new HashSet<>();
        list(ctx, conditionsKey).forEach(row -> keys.add(row.get("criterionKey")));
        return keys;
    }

    private static List<Object> ids(boolean asked, Object id) {
        return asked && id != null ? List.of(id) : List.of();
    }

    private static UUID uuidOrNull(String id) {
        try {
            return id == null ? null : UUID.fromString(id);
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    @SuppressWarnings("unchecked")
    private static List<EntityInstance> list(ProcessContext ctx, String key) {
        Object found = ctx.contains(key) ? ctx.get(key) : null;
        return found instanceof List<?> rows ? (List<EntityInstance>) rows : List.of();
    }

    private static EntityInstance first(ProcessContext ctx, String key) {
        List<EntityInstance> rows = list(ctx, key);
        return rows.isEmpty() ? null : rows.get(0);
    }

    private static Instant instant(Object value) {
        if (value instanceof Instant i) {
            return i;
        }
        if (value instanceof java.time.OffsetDateTime o) {
            return o.toInstant();
        }
        return value == null ? null : Instant.parse(String.valueOf(value));
    }

    private static Integer integer(Object value) {
        return value instanceof BigDecimal d ? d.intValueExact() : value instanceof Number n ? n.intValue() : null;
    }

    private AudienceRows() {}
}
