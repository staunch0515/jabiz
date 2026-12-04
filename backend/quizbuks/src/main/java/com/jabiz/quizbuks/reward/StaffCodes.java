package com.jabiz.quizbuks.reward;

import com.jabiz.entity.EntityDefinition;
import com.jabiz.entity.TemporalRole;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.identity.CallerChecks;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.process.steps.HoldLock;
import com.jabiz.runtime.process.steps.QueryEntities;
import com.jabiz.runtime.security.RandomBytesStep;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Q121e (board ㉝ SetStaff, the requester 2026-12-03): the short code a taker gives a Sponsor to be named to their
 * staff, {@code ST-8K2F-4Q}, in place of their user id. One per person, made the first time they ask for it
 * ({@value #GET}) and never changed; the Sponsor's {@code QB_SPONSOR_STAFF_FIND} takes it as well as the id. It is not a
 * secret (the person shows it to the Sponsor); it only names them, and naming still needs the Sponsor's two steps.
 */
public final class StaffCodes {

    public static final String ENTITY = "QbStaffCode";
    public static final String GET = "QB_STAFF_CODE_GET";

    /** The letters of a code: no 0/O, 1/I/L, so that one read out or typed by hand is not mistaken. */
    static final String ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
    /** The code's own characters (31^6 ≈ 8.9 × 10^8). */
    static final int LENGTH = 6;
    /** Candidates drawn at once: the first that nobody has is taken, so a collision costs no second round. */
    static final int CANDIDATES = 4;

    static final String RANDOM = "staffCodeRandom";
    static final String OWN = "ownStaffCode";
    static final String TAKEN = "takenStaffCodes";
    static final String OUTPUT = "staffCodeOutput";

    /** Nothing to give: the code is the caller's. */
    public record CodeInput() {}

    /** @param code as shown, {@code ST-XXXX-XX} */
    public record CodeOutput(String code) {}

    private StaffCodes() {}

    public static final EntityDefinition ENTITY_DEFINITION = EntityDefinition.define(ENTITY, eb -> {
        eb.physicalTable("qb_staff_code");
        eb.primaryKey("staffCodeId");
        eb.field("staffCodeId", f -> f.physicalColumn("staff_code_id").immutable(true).required(true).generated(true)
            .asSemanticIdentity("urn:jabiz:entity:quizbuks:staff-code"));
        eb.field("userId", f -> f.physicalColumn("user_id").immutable(true).required(true).asText(128));
        eb.field("code", f -> f.physicalColumn("code").immutable(true).required(true).asText(LENGTH));
        eb.field("createdAt", f -> f.physicalColumn("created_at").immutable(true).required(true)
            .asTemporal(TemporalRole.EVENT_TIME));
        eb.field("version", f -> f.physicalColumn("version").asVersion());
        eb.unique("uk_qb_staff_code_user", "userId");
        eb.unique("uk_qb_staff_code_code", "code");
        eb.listView("default", lv -> lv
            .columns("userId", "code", "createdAt")
            .filters("userId", "code")
            .sorts("createdAt")
            .defaultSort("createdAt", false));
    });

    static String lockName(String userId) {
        return "qb.staff-code:" + userId;
    }

    /** {@code 8K2F4Q} as shown: {@code ST-8K2F-4Q}. */
    public static String shown(String code) {
        return "ST-" + code.substring(0, 4) + "-" + code.substring(4);
    }

    /**
     * The code's own characters in what a Sponsor typed ({@code st-8k2f-4q}, {@code ST 8K2F4Q}, {@code 8K2F4Q}), or
     * null when it is not a code (a user id, say).
     */
    public static String parse(String typed) {
        if (typed == null) {
            return null;
        }
        String plain = typed.toUpperCase(java.util.Locale.ROOT).replaceAll("[\\s-]", "");
        if (plain.length() == LENGTH + 2 && plain.startsWith("ST")) {
            plain = plain.substring(2);
        }
        if (plain.length() != LENGTH) {
            return null;
        }
        for (int i = 0; i < plain.length(); i++) {
            if (ALPHABET.indexOf(plain.charAt(i)) < 0) {
                return null;
            }
        }
        return plain;
    }

    /** {@link #CANDIDATES} codes from the random bytes, {@link #LENGTH} bytes each (the bias of {@code % 31} is nil here). */
    static List<String> candidates(byte[] bytes) {
        List<String> codes = new ArrayList<>();
        for (int c = 0; c < CANDIDATES; c++) {
            StringBuilder code = new StringBuilder();
            for (int i = 0; i < LENGTH; i++) {
                code.append(ALPHABET.charAt(Byte.toUnsignedInt(bytes[c * LENGTH + i]) % ALPHABET.length()));
            }
            codes.add(code.toString());
        }
        return codes;
    }

    public static ProcessDefinition<CodeInput, CodeOutput, ProcessContext> get() {
        return ProcessDefinition.define(GET, 1, CodeInput.class, CodeOutput.class, ProcessContext.class, pb -> pb
            .description("The caller's staff code, which a Sponsor names them to their staff by; made the first time.")
            .permissions(QbPermissions.ME)
            .requiresVerifiedEmail()
            .steps(CallerChecks::refuseBanned)
            .contextFactory((s, input) -> new ProcessContext(s))
            .outputMapper(ctx -> ctx.get(OUTPUT, CodeOutput.class))
            .step("Draw the candidates", RandomBytesStep.class,
                new RandomBytesStep.Metadata(RANDOM, CANDIDATES * LENGTH))
            .step("Lock the caller's code", HoldLock.<ProcessContext>exclusive(
                ctx -> lockName(ctx.request().actorId())))
            .step("Load the codes", QueryEntities.<ProcessContext>all(
                QueryEntities.query(QbRewards.defaultDataset(ENTITY), ctx -> EntityQuery.builder()
                    .where(new QueryPredicate.In("userId", List.of(ctx.request().actorId()))).limit(1).build(), OWN),
                QueryEntities.query(QbRewards.defaultDataset(ENTITY), ctx -> EntityQuery.builder()
                    .where(new QueryPredicate.In("code", List.<Object>copyOf(
                        candidates(ctx.get(RANDOM, byte[].class))))).limit(CANDIDATES).build(), TAKEN)))
            .compute("Give the code", (metadata, ctx) -> {
                EntityInstance own = RedemptionProcesses.first(ctx, OWN);
                if (own != null) {
                    ctx.put(OUTPUT, new CodeOutput(shown(own.get("code"))));
                    return;
                }
                Set<String> taken = RedemptionProcesses.list(ctx, TAKEN).stream()
                    .map(row -> (String) row.get("code")).collect(Collectors.toSet());
                String code = candidates(ctx.get(RANDOM, byte[].class)).stream()
                    .filter(c -> !taken.contains(c)).findFirst()
                    // Four taken at once is beyond belief at this size; the unique constraint is the last word.
                    .orElseThrow(() -> new IllegalStateException("No free staff code among the candidates"));
                Map<String, Object> values = new LinkedHashMap<>();
                values.put("userId", ctx.request().actorId());
                values.put("code", code);
                values.put("createdAt", ctx.opTime());
                ctx.changes().insert(ENTITY, values);
                ctx.put(OUTPUT, new CodeOutput(shown(code)));
            }));
    }

    /** The user a typed staff code names, among the rows loaded by code; null when none. */
    static String userOf(List<EntityInstance> rows) {
        return rows.isEmpty() ? null : rows.get(0).get("userId");
    }
}
