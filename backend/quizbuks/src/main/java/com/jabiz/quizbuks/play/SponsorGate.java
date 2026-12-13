package com.jabiz.quizbuks.play;

import com.jabiz.entity.Violation;
import com.jabiz.process.ProcessContext;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.operator.PushCodes;
import com.jabiz.quizbuks.operator.QbOperators;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.process.steps.QueryEntities;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.function.Function;

/**
 * Q124 (docs/quizbuks/plans/Q124-become-sponsor-push.md): the start of the gate quiz, the official publication
 * {@value QbParams#BECOME_SPONSOR_PUBLICATION} names, whose first pass opens the Sponsor entry.
 * <ul>
 *   <li>its attempt carries the push code the taker came with ({@code /r/<code>}) and a prospect's trial key: the
 *       attempt that passes decides the new Sponsor's operator, on the server (never the person's choice); a code
 *       stopped (or never made) is refused ({@value PushCodes#STOPPED}, board ㉕+c);</li>
 *   <li>it is open to who is not a scholar yet (decision 6: the requester, 2026-12-13);</li>
 *   <li>a finished attempt that did not pass is replaced by the next round's (board ㉕+f: as many tries as wanted,
 *       questions and options shuffled anew): the old row is deleted and a new one inserted, so the publication stays
 *       one attempt per taker (the unique constraint) and the attempt that passed is never replaced.</li>
 * </ul>
 * The parameter's row comes with the start's first statement ({@link ScholarGate#param}), and so does the push code's
 * row when a code is given: an ordinary start reads nothing more.
 */
public final class SponsorGate {

    static final String CODE = "play.pushCode";
    /** The failed attempt a new round replaces. */
    static final String RETRY = "play.gateRetry";

    private SponsorGate() {}

    /** The push code's row, in the start's first statement; nothing is read without a well-formed code. */
    static QueryEntities.Metadata<ProcessContext> code(Function<ProcessContext, String> code) {
        return QueryEntities.query(QbOperators.defaultDataset(QbOperators.PUSH_CODE), ctx -> {
            String given = code.apply(ctx);
            return EntityQuery.builder().where(new QueryPredicate.In("code",
                PushCodes.wellFormed(given) ? List.of(given) : List.of())).limit(1).build();
        }, CODE);
    }

    /** Whether the publication is the gate quiz (the parameter names it). */
    static boolean is(ProcessContext ctx, Object publicationId) {
        String value = ScholarGate.paramValue(ctx, QbParams.BECOME_SPONSOR_PUBLICATION);
        return value != null && publicationId != null && value.equalsIgnoreCase(String.valueOf(publicationId));
    }

    /** A code given to the gate quiz must be one in use (㉕+c); elsewhere a code is ignored. */
    static void refuseStoppedCode(ProcessContext ctx, Object publicationId, String code) {
        if (code == null || !is(ctx, publicationId)) {
            return;
        }
        EntityInstance row = PlaySteps.first(ctx, CODE);
        if (!PushCodes.wellFormed(code) || row == null || row.get("stoppedAt") != null) {
            ctx.reject(new Violation("pushCode", PushCodes.STOPPED, "The push code no longer works: ask the "
                + "operator for a new one", Map.of()));
        }
    }

    /** Whether a finished attempt may be replaced by the next round: the gate quiz's, not passed. */
    static boolean retries(ProcessContext ctx, EntityInstance attempt) {
        return attempt != null && AttemptStatus.finished(attempt.get("status"))
            && !Boolean.TRUE.equals(attempt.get("passed")) && is(ctx, attempt.get("publicationId"));
    }

    /** The round of the attempt that replaces {@code replaced} (null: the first). */
    static int nextRound(EntityInstance replaced) {
        if (replaced == null) {
            return 1;
        }
        Object round = replaced.get("round");
        return (round == null ? 1 : PlaySteps.integer(round)) + 1;
    }

    /**
     * What keys the shuffles of a round: the publication for the first (as every other publication's), the
     * publication and the round afterwards, so that each try is ordered anew.
     */
    static Object seed(Object publicationId, int round) {
        return round <= 1 ? publicationId : publicationId + "#" + round;
    }

    /** What a new round records: the value given, else the one of the attempt it replaces (null: none). */
    static String carried(String given, EntityInstance replaced, String field) {
        if (given != null && !given.isBlank()) {
            return given;
        }
        Object before = replaced == null ? null : replaced.get(field);
        return before == null ? null : before.toString();
    }

    /** The values a gate attempt adds to its insert: its round, code and trial key. */
    static void values(Map<String, Object> values, int round, String code, String trialKey) {
        values.put("round", BigDecimal.valueOf(round));
        if (PushCodes.wellFormed(code)) {
            values.put("pushCode", code);
        }
        if (trialKey != null && !trialKey.isBlank()) {
            values.put("trialKey", trialKey);
        }
    }
}
