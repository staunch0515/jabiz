package com.jabiz.runtime.mail;

import com.jabiz.entity.Violation;
import com.jabiz.i18n.PlatformErrorCodes;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.StepSpec;
import com.jabiz.query.BoundValue;
import com.jabiz.runtime.process.StepHandler;
import com.jabiz.runtime.process.steps.CheckedStep;
import com.jabiz.runtime.security.secret.SingleUseSecrets;
import com.jabiz.runtime.storage.Rows;
import com.jabiz.runtime.storage.StorageAdapterRegistry;
import com.jabiz.runtime.storage.StorageEngine;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;

/**
 * Uses a one-time token of a mail in a process (docs/design/18-numbering-approvals-tasks.md section 5.6; decision
 * D35 item 3), such as the link that verifies an address or resets a password:
 * <pre>{@code
 * .step("Use the link", MailTokens.consume("verify", ctx -> input(ctx).token(), "used"))
 * }</pre>
 * The token is found by its SHA-256; it must be of the purpose, unexpired at the operation time, the latest token of
 * that purpose sent to its recipient (a later mail supersedes it), and unused. Its use is recorded in the process's
 * transaction, whose primary key allows it once.
 * <p>{@link #consumeAnyUnused} (decisions D53 and D54) also takes an earlier token of the purpose, as long as no token
 * of that purpose and recipient was used since it was issued: of the mails out at once, the first one used wins, and a
 * mail sent after a use is good again. For links whose power is proving the mailbox (verifying an address, signing in
 * by link), where a second mail (a resend, or the outbox sending again after a reply was lost) must not make the
 * first one fail; the process still checks the recipient's address is the one the link went to. On success the
 * context holds a {@link Consumed} under the target key;
 * otherwise the process is rejected with {@code TOKEN_INVALID} (422), whatever the reason, and the key stays empty.
 */
@Component
public class MailTokens<C extends ProcessContext> implements StepHandler<MailTokens.Metadata<C>, C>,
    CheckedStep<MailTokens.Metadata<C>> {

    /** Longest token looked up: tokens are 43 characters. */
    static final int MAX_TOKEN_LENGTH = 128;

    /** A used token: to whom its mail went. */
    public record Consumed(String messageId, String userId, String address) {}

    public record Metadata<C>(String purpose, Function<C, String> token, String targetKey, boolean earlierToo) {
        public Metadata {
            Objects.requireNonNull(purpose, "purpose must not be null");
            Objects.requireNonNull(token, "token must not be null");
            Objects.requireNonNull(targetKey, "targetKey must not be null");
        }
    }

    public static <C extends ProcessContext> StepSpec<Metadata<C>, C> consume(String purpose,
        Function<C, String> token, String targetKey) {
        return StepSpec.of(MailTokens.class, new Metadata<>(purpose, token, targetKey, false));
    }

    /**
     * As {@link #consume}, also taking an earlier token while none of the purpose and recipient was used since it was
     * issued (D53).
     */
    public static <C extends ProcessContext> StepSpec<Metadata<C>, C> consumeAnyUnused(String purpose,
        Function<C, String> token, String targetKey) {
        return StepSpec.of(MailTokens.class, new Metadata<>(purpose, token, targetKey, true));
    }

    private static final String FIND = """
        SELECT t.message_id, t.purpose, t.user_id, t.address, t.expires_time,
               NOT EXISTS (SELECT 1 FROM sys_mail_token n
                            WHERE n.purpose = t.purpose AND n.issue_seq > t.issue_seq
                              AND (n.user_id = t.user_id
                                   OR (t.user_id IS NULL AND n.user_id IS NULL AND n.address = t.address))) AS latest,
               EXISTS (SELECT 1 FROM sys_mail_token n JOIN sys_mail_token_use u ON u.token_hash = n.token_hash
                        WHERE n.purpose = t.purpose AND n.token_hash <> t.token_hash AND u.used_time >= t.issued_time
                          AND (n.user_id = t.user_id
                               OR (t.user_id IS NULL AND n.user_id IS NULL AND n.address = t.address))) AS sibling_used
        FROM sys_mail_token t WHERE t.token_hash = :hash""";

    private static final String REQUESTED = """
        SELECT m.created_time, m.requested_browser, m.requested_os
        FROM sys_mail_token t JOIN sys_mail_message m ON m.message_id = t.message_id
        WHERE t.token_hash = :hash AND t.purpose = :purpose""";

    private static final String ADDRESS = """
        SELECT t.address FROM sys_mail_token t WHERE t.token_hash = :hash AND t.purpose = :purpose""";

    /** Not a plain insert: a key violation would abort the process's transaction. */
    private static final String USE = """
        INSERT INTO sys_mail_token_use (token_hash, used_time, process_seq_id) VALUES (:hash, :time, :seq)
        ON CONFLICT (token_hash) DO NOTHING RETURNING token_hash""";

    private final MailTemplates templates;
    private final StorageAdapterRegistry storages;
    private final String poolRef;

    public MailTokens(MailTemplates templates, StorageAdapterRegistry storages,
        @Value("${jabiz.storage.default-pool-ref:default}") String poolRef) {
        this.templates = templates;
        this.storages = storages;
        this.poolRef = poolRef;
    }

    @Override
    public Mono<Void> execute(Metadata<C> metadata, C ctx) {
        return Mono.defer(() -> {
            String token = metadata.token().apply(ctx);
            if (token == null || token.isBlank() || token.length() > MAX_TOKEN_LENGTH) {
                return invalid(ctx, "missing or malformed");
            }
            String hash = SingleUseSecrets.sha256Hex(token);
            StorageEngine engine = storages.getEngine(poolRef);
            return engine.select(FIND, Map.of("hash", BoundValue.of(hash)))
                .next()
                .map(Optional::of)
                .defaultIfEmpty(Optional.empty())
                .flatMap(found -> {
                    if (found.isEmpty()) {
                        return invalid(ctx, "unknown");
                    }
                    Map<String, Object> row = found.get();
                    if (!metadata.purpose().equals(Rows.string(row.get("purpose")))) {
                        return invalid(ctx, "of another purpose");
                    }
                    if (!ctx.opTime().isBefore(Rows.instant(row.get("expires_time")))) {
                        return invalid(ctx, "expired");
                    }
                    if (metadata.earlierToo() ? Boolean.TRUE.equals(row.get("sibling_used"))
                        : !Boolean.TRUE.equals(row.get("latest"))) {
                        return invalid(ctx, metadata.earlierToo() ? "another of its mails was used" : "superseded");
                    }
                    Map<String, BoundValue> use = new LinkedHashMap<>();
                    use.put("hash", BoundValue.of(hash));
                    use.put("time", BoundValue.of(ctx.opTime()));
                    use.put("seq", BoundValue.of(ctx.processSeqId()));
                    return engine.select(USE, use)
                        .hasElements()
                        .flatMap(inserted -> {
                            if (!inserted) {
                                return invalid(ctx, "used");
                            }
                            UUID user = Rows.uuid(row.get("user_id"));
                            ctx.put(metadata.targetKey(), new Consumed(Rows.string(row.get("message_id")),
                                user == null ? null : user.toString(), Rows.string(row.get("address"))));
                            return Mono.<Void>empty();
                        });
                });
        });
    }

    /**
     * The address a token of the purpose was mailed to, whether or not it can still be used (decision D86: the page of
     * a link that cannot be used offers a new one to the same address); empty for a token nobody issued. Outside any
     * process, and reads only: nothing is used or recorded.
     */
    public Mono<String> addressOf(String purpose, String token) {
        return Mono.defer(() -> {
            if (token == null || token.isBlank() || token.length() > MAX_TOKEN_LENGTH) {
                return Mono.empty();
            }
            return storages.getEngine(poolRef)
                .select(ADDRESS, Map.of("hash", BoundValue.of(SingleUseSecrets.sha256Hex(token)),
                    "purpose", BoundValue.of(purpose)))
                .next()
                .mapNotNull(row -> Rows.string(row.get("address")));
        });
    }

    /**
     * When the mail of a token of the purpose was asked for, and from which browser and operating system (decision
     * D87: codes of {@code UserAgentLabels}, null when the mail was not sent for a request); empty for a token nobody
     * issued. Outside any process, and reads only.
     */
    public Mono<Requested> requestOf(String purpose, String token) {
        return Mono.defer(() -> {
            if (token == null || token.isBlank() || token.length() > MAX_TOKEN_LENGTH) {
                return Mono.empty();
            }
            return storages.getEngine(poolRef)
                .select(REQUESTED, Map.of("hash", BoundValue.of(SingleUseSecrets.sha256Hex(token)),
                    "purpose", BoundValue.of(purpose)))
                .next()
                .map(row -> new Requested(Rows.instant(row.get("created_time")),
                    Rows.string(row.get("requested_browser")), Rows.string(row.get("requested_os"))));
        });
    }

    private static final String LIVE_OF_USER = """
        SELECT t.token_hash FROM sys_mail_token t
        WHERE t.purpose = :purpose AND t.user_id = :user AND t.expires_time > :now
          AND NOT EXISTS (SELECT 1 FROM sys_mail_token_use u WHERE u.token_hash = t.token_hash)
        ORDER BY t.issue_seq DESC LIMIT 20""";

    /** Longest binding a {@link #heldBy} proof is over. */
    static final int MAX_BINDING_LENGTH = 512;

    /**
     * Whether {@code user} holds an unexpired, unused token of the purpose whose hash keys {@code proof}: an HMAC-SHA256
     * of {@code binding} with the token's SHA-256 (as stored: lowercase hex, its UTF-8 bytes) as the key, in base64url
     * without padding. Decision D89: a tab proves to its server that a link opened in another tab is for its own user
     * without the link's token ever leaving that tab; the binding (the asking tab's request and public key) keeps a
     * proof that was overheard from standing for another request. Outside any process, and reads only; the user's most
     * recent tokens are tried, in constant time each.
     */
    public Mono<Boolean> heldBy(String purpose, UUID user, java.time.Instant now, String proof, String binding) {
        return Mono.defer(() -> {
            if (user == null || proof == null || proof.isBlank() || proof.length() > MAX_TOKEN_LENGTH
                || binding == null || binding.isBlank() || binding.length() > MAX_BINDING_LENGTH) {
                return Mono.just(false);
            }
            byte[] claimed;
            try {
                claimed = java.util.Base64.getUrlDecoder().decode(proof);
            } catch (IllegalArgumentException e) {
                return Mono.just(false);
            }
            Map<String, BoundValue> params = new LinkedHashMap<>();
            params.put("purpose", BoundValue.of(purpose));
            params.put("user", BoundValue.of(user));
            params.put("now", BoundValue.of(now));
            return storages.getEngine(poolRef).select(LIVE_OF_USER, params)
                .map(row -> java.security.MessageDigest.isEqual(claimed,
                    hmac(Rows.string(row.get("token_hash")), binding)))
                .any(Boolean::booleanValue);
        });
    }

    private static byte[] hmac(String key, String data) {
        try {
            javax.crypto.Mac mac = javax.crypto.Mac.getInstance("HmacSHA256");
            mac.init(new javax.crypto.spec.SecretKeySpec(key.getBytes(java.nio.charset.StandardCharsets.UTF_8),
                "HmacSHA256"));
            return mac.doFinal(data.getBytes(java.nio.charset.StandardCharsets.UTF_8));
        } catch (java.security.GeneralSecurityException e) {
            throw new IllegalStateException("HmacSHA256 is not available", e);
        }
    }

    /** When a token's mail was asked for and from which browser and system (codes; null when not known). */
    public record Requested(java.time.Instant at, String browser, String os) {}

    private static Mono<Void> invalid(ProcessContext ctx, String why) {
        // Why it is invalid stays in the operation record: the caller learns no more than that it is.
        ctx.reject(new Violation(null, PlatformErrorCodes.TOKEN_INVALID, "Invalid token (" + why + ")"));
        return Mono.empty();
    }

    @Override
    public List<String> problems(Metadata<C> metadata) {
        List<String> problems = new ArrayList<>();
        boolean declared = templates.all().stream()
            .anyMatch(template -> template.tokens().containsKey(metadata.purpose()));
        if (!declared) {
            problems.add("uses tokens of purpose " + metadata.purpose() + ", which no mail template declares");
        }
        return problems;
    }
}
