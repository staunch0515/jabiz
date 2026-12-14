package com.jabiz.quizbuks.play;

import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinitionBuilder;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.operator.QbOperators;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.quizbuks.wallet.QbWallets;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.process.steps.QueryEntities;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.function.Function;
import java.util.function.Predicate;

/**
 * Q124: a person's first pass of the gate quiz ({@value QbParams#BECOME_SPONSOR_PUBLICATION}), as the processes after
 * it read it: the application ({@code QB_SPONSOR_APPLY}: the gate and the operator), the mail that opens the Sponsor
 * app on a computer and the fee credit at approval. The attempt that passed is the record (it is never replaced,
 * {@link SponsorGate}); its push code decides the operator, permanently (a code stopped afterwards still counts: the
 * person passed by it).
 *
 * <p>Statements: the parameter and the person's passed gate attempts in one; the code and then its operator only when
 * the attempt carries one.
 */
public final class BecomeSponsorPass {

    private static final String PARAM = "becomeSponsor.param";
    private static final String PASSES = "becomeSponsor.passes";
    private static final String RECORD = "becomeSponsor.record";
    private static final String CODE = "becomeSponsor.code";
    private static final String OPERATOR = "becomeSponsor.operator";

    private BecomeSponsorPass() {}

    /**
     * Loads the parameter, the person's passed attempt of the quiz it names, the attempt's push code and the code's
     * operator; reads nothing when {@code when} is false.
     */
    public static <I, O> void load(ProcessDefinitionBuilder<I, O, ProcessContext> pb,
                                   Function<ProcessContext, String> userId, Predicate<ProcessContext> when) {
        pb.step("Load the gate quiz and the pass", QueryEntities.<ProcessContext>all(
                QueryEntities.query(QbWallets.PARAMS_NOW, ctx -> EntityQuery.builder()
                    .where(new QueryPredicate.In("paramKey", when.test(ctx)
                        ? List.of(QbParams.BECOME_SPONSOR_PUBLICATION) : List.of())).limit(1).build(), PARAM),
                // Gate attempts carry a round (SponsorGate.values), and so do the official Sponsor's quizzes that may
                // be retaken (Q126, Retakes): the publication is compared afterwards, so that one statement reads both;
                // the latest passes first, so a person with many official passes still has the gate's among them
                // while its record (RECORD) is not written yet.
                QueryEntities.query(QbPlay.defaultDataset(QbPlay.ATTEMPT), ctx -> EntityQuery.builder()
                    .where(new QueryPredicate.And(List.of(
                        new QueryPredicate.In("userId", when.test(ctx) ? List.of(userId.apply(ctx)) : List.of()),
                        new QueryPredicate.Eq("passed", true),
                        new QueryPredicate.IsNotNull("round")))).orderBy("submittedAt", false).limit(20).build(),
                    PASSES),
                // The recorded first pass (BecomeSponsorPasses), of whichever publication the gate was then.
                QueryEntities.query(QbPlay.defaultDataset(QbPlay.SPONSOR_GATE_PASS), ctx -> EntityQuery.builder()
                    .where(new QueryPredicate.In("userId", when.test(ctx) ? List.of(userId.apply(ctx)) : List.of()))
                    .limit(1).build(), RECORD)))
            .step("Load the push code it came by", QueryEntities.<ProcessContext>of(
                QbOperators.defaultDataset(QbOperators.PUSH_CODE), ctx -> EntityQuery.builder()
                    .where(new QueryPredicate.In("code", codeOf(ctx))).limit(1).build(), CODE))
            .step("Load the code's operator", QueryEntities.<ProcessContext>of(
                QbOperators.defaultDataset(QbOperators.OPERATOR), ctx -> {
                    EntityInstance code = PlaySteps.first(ctx, CODE);
                    return EntityQuery.builder().where(new QueryPredicate.In("operatorId", code == null ? List.of()
                        : List.of(String.valueOf((Object) code.get("operatorId"))))).limit(1).build();
                }, OPERATOR));
    }

    /** Whether the gate is set (the parameter names a quiz); without it nobody needs a pass. */
    public static boolean gated(ProcessContext ctx) {
        return publication(ctx) != null;
    }

    /**
     * The person's first pass: the recorded one ({@link QbPlay#SPONSOR_GATE_PASS}, whatever publication the gate was
     * then), else, until it is recorded, their attempt that passed the quiz the parameter names now; null when none.
     * Both carry {@code pushCode} and {@code trialKey}; the time is {@link #passedAt}.
     */
    public static EntityInstance passed(ProcessContext ctx) {
        String publication = publication(ctx);
        if (publication == null) {
            return null;
        }
        EntityInstance recorded = PlaySteps.first(ctx, RECORD);
        if (recorded != null) {
            return recorded;
        }
        return PlaySteps.list(ctx, PASSES).stream()
            .filter(attempt -> publication.equalsIgnoreCase(String.valueOf((Object) attempt.get("publicationId"))))
            .findFirst().orElse(null);
    }

    /** When the first pass was submitted; null without one. */
    public static Instant passedAt(ProcessContext ctx) {
        EntityInstance pass = passed(ctx);
        Object at = pass == null ? null : pass.get(pass.get("passedAt") != null ? "passedAt" : "submittedAt");
        return switch (at) {
            case null -> null;
            case Instant instant -> instant;
            case java.time.OffsetDateTime time -> time.toInstant();
            default -> Instant.parse(String.valueOf(at));
        };
    }

    /** The push code the pass carries; null when it came from the App (no code). */
    public static String code(ProcessContext ctx) {
        EntityInstance attempt = passed(ctx);
        Object code = attempt == null ? null : attempt.get("pushCode");
        return code == null ? null : code.toString();
    }

    /** The trial key the pass carries (a prospect's), if any. */
    public static String trialKey(ProcessContext ctx) {
        EntityInstance attempt = passed(ctx);
        Object key = attempt == null ? null : attempt.get("trialKey");
        return key == null ? null : key.toString();
    }

    /** The code's operator while it runs and takes Sponsors; null otherwise (or without a code). */
    public static EntityInstance runningOperator(ProcessContext ctx) {
        EntityInstance operator = PlaySteps.first(ctx, OPERATOR);
        if (operator == null || !QbOperators.ACTIVE.equals(operator.get("status"))) {
            return null;
        }
        Object kinds = operator.get("publisherKinds");
        return kinds != null && Arrays.asList(kinds.toString().split(",")).contains(QbOperators.SPONSOR_KIND)
            ? operator : null;
    }

    /** Whether the pass came by a code whose operator no longer takes Sponsors (they go to the platform's). */
    public static boolean fellBack(ProcessContext ctx) {
        return code(ctx) != null && runningOperator(ctx) == null;
    }

    private static List<Object> codeOf(ProcessContext ctx) {
        String code = code(ctx);
        return code == null ? List.of() : List.of(code);
    }

    private static String publication(ProcessContext ctx) {
        EntityInstance row = PlaySteps.first(ctx, PARAM);
        Object value = row == null ? null : row.get("value");
        if (value == null || value.toString().isBlank()) {
            return null;
        }
        return value.toString().strip();
    }
}
