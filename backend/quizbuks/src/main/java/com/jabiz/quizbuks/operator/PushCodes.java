package com.jabiz.quizbuks.operator;

import com.jabiz.entity.Violation;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.process.steps.HoldLock;
import com.jabiz.runtime.process.steps.QueryEntities;
import com.jabiz.runtime.security.RandomBytesStep;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Q124 (docs/quizbuks/plans/Q124-become-sponsor-push.md, board O1): an operator's push code, the QR code and the link
 * {@code /r/<code>} that bring people to the official "become a sponsor" quiz. Whoever passes it the first time with
 * the code becomes that operator's sponsor; nobody ever picks an operator themselves.
 *
 * <p>The code is random ({@value #LENGTH} characters of Crockford's base32, 50 bits), one in use per operator. The
 * operator's member makes it the first time and may stop it and make a new one ("停用并重新生成"): the old row keeps
 * its {@code stoppedAt}, so a link printed before is told it no longer works (board ㉕+c), and those who passed with
 * it stay the operator's.
 */
public final class PushCodes {

    public static final String ISSUE = "QB_OPERATOR_PUSH_CODE_ISSUE";
    /** The length of a code; the column allows more. */
    public static final int LENGTH = 10;
    /** What a code looks like: Crockford's base32 without the letters it leaves out. */
    public static final Pattern FORMAT = Pattern.compile("[0-9A-HJKMNP-TV-Z]{" + LENGTH + "}");
    public static final String STOPPED = "QB_PUSH_CODE_STOPPED";
    /** The public dataset of the codes ({@code qb.public.push-code}, the counter's keys). */
    public static final String PUBLIC_DATASET = "urn:jabiz:dataset:public:" + QbOperators.PUSH_CODE;
    /** The public counter of the visitors who opened a code's page (board O1 "扫码打开"). */
    public static final String OPENS = "qb.push-code-open";

    static final String ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
    private static final String RANDOM = "pushCodeRandom";
    private static final String CURRENT = "pushCodeCurrent";
    private static final String OUTPUT = "pushCodeOutput";

    /** @param replace stop the code in use and make a new one; otherwise make one only when there is none */
    public record IssueInput(boolean replace) {}

    /** @param created whether a new code was made */
    public record IssueOutput(String code, Instant createdAt, boolean created) {}

    /** Whether a text is shaped like a code (anything else is refused before it is looked up). */
    public static boolean wellFormed(String code) {
        return code != null && FORMAT.matcher(code).matches();
    }

    /** Taken exclusively while an operator's code changes (after the caller's membership). */
    static String lockName(String operatorId) {
        return operatorId == null ? null : "qb.operator.push-code:" + operatorId;
    }

    /** The code of {@value #LENGTH} characters the random bytes give: 5 bits each. */
    static String encode(byte[] random) {
        StringBuilder code = new StringBuilder(LENGTH);
        long bits = 0;
        int count = 0;
        int i = 0;
        while (code.length() < LENGTH) {
            if (count < 5) {
                bits = (bits << 8) | (random[i++] & 0xff);
                count += 8;
            }
            code.append(ALPHABET.charAt((int) ((bits >> (count - 5)) & 31)));
            count -= 5;
        }
        return code.toString();
    }

    static ProcessDefinition<IssueInput, IssueOutput, ProcessContext> issue() {
        return ProcessDefinition.define(ISSUE, 1, IssueInput.class, IssueOutput.class, ProcessContext.class, pb -> {
            pb.description("Makes the operator's push code, or stops the one in use and makes a new one (board O1).")
                .permissions(QbPermissions.OPERATOR_USE)
                .requiresVerifiedEmail()
                .contextFactory((start, input) -> {
                    ProcessContext ctx = new ProcessContext(start);
                    ctx.put("input", input);
                    return ctx;
                })
                .outputMapper(ctx -> ctx.get(OUTPUT, IssueOutput.class))
                // Bans are checked on every write a person starts, before anything else (BanCoverageTest).
                .steps(com.jabiz.quizbuks.identity.CallerChecks::refuseBanned)
                .step("Draw the code", RandomBytesStep.class, new RandomBytesStep.Metadata(RANDOM, 7));
            // The operator is the caller's own (their membership), never an input.
            OperatorChecks.member(pb);
            pb.step("Lock the operator's code", HoldLock.<ProcessContext>exclusive(
                    ctx -> lockName(OperatorChecks.operatorId(ctx))))
                .step("Load the code in use", QueryEntities.<ProcessContext>of(
                    QbOperators.defaultDataset(QbOperators.PUSH_CODE), ctx -> inUse(OperatorChecks.operatorId(ctx)),
                    CURRENT))
                .compute("Make the code", (metadata, ctx) -> make(ctx));
        });
    }

    /** The code an operator has in use, one at most. */
    public static EntityQuery inUse(String operatorId) {
        return EntityQuery.builder().where(new QueryPredicate.And(List.of(
            new QueryPredicate.In("operatorId", operatorId == null ? List.of() : List.of(operatorId)),
            new QueryPredicate.IsNull("stoppedAt")))).limit(1).build();
    }

    private static void make(ProcessContext ctx) {
        IssueInput input = ctx.get("input", IssueInput.class);
        EntityInstance current = OperatorChecks.first(ctx, CURRENT);
        if (current != null && !input.replace()) {
            ctx.put(OUTPUT, new IssueOutput(current.get("code"), toInstant(current.get("createdAt")), false));
            return;
        }
        String actor = ctx.request().actorId();
        if (current != null) {
            ctx.changes().update(QbOperators.PUSH_CODE, current.id(), current.version(),
                Map.of("stoppedAt", ctx.opTime(), "stoppedBy", actor));
        }
        byte[] random = ctx.get(RANDOM, byte[].class);
        if (random == null || random.length < 7) {
            throw new IllegalStateException("No random bytes were drawn for the push code");
        }
        String code = encode(random);
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("code", code);
        values.put("operatorId", OperatorChecks.operatorId(ctx));
        values.put("createdAt", ctx.opTime());
        values.put("createdBy", actor);
        ctx.changes().insert(QbOperators.PUSH_CODE, values);
        ctx.put(OUTPUT, new IssueOutput(code, toInstant(ctx.opTime()), true));
    }

    private static Instant toInstant(Object value) {
        if (value instanceof Instant instant) {
            return instant;
        }
        if (value instanceof java.time.OffsetDateTime time) {
            return time.toInstant();
        }
        return value == null ? null : Instant.parse(String.valueOf(value));
    }

    private PushCodes() {}
}
