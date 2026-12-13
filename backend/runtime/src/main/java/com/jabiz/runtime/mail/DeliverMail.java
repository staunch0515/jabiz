package com.jabiz.runtime.mail;

import com.jabiz.entity.EntityDefinition;
import com.jabiz.entity.FieldDefinition;
import com.jabiz.mail.MailSenderSettings;
import com.jabiz.mail.MailSenderSource;
import com.jabiz.mail.MailRenderer;
import com.jabiz.mail.MailTemplate;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.StepSpec;
import com.jabiz.query.BoundValue;
import com.jabiz.query.SqlIdentifiers;
import com.jabiz.runtime.entity.EntityDefinitionRegistry;
import com.jabiz.runtime.observability.PlatformObservations;
import com.jabiz.runtime.process.steps.EventPublisher;
import com.jabiz.runtime.process.StepHandler;
import com.jabiz.runtime.process.entity.EntityIdGenerator;
import com.jabiz.runtime.security.JwtService;
import com.jabiz.runtime.security.secret.SecretSealer;
import com.jabiz.runtime.security.secret.SingleUseSecrets;
import com.jabiz.runtime.storage.Rows;
import com.jabiz.runtime.storage.StorageAdapterRegistry;
import com.jabiz.runtime.storage.StorageEngine;
import com.jabiz.runtime.storage.UniqueKeyViolationException;
import com.jabiz.runtime.task.MailMessage;
import com.jabiz.runtime.task.MailSenders;
import com.jabiz.runtime.task.NotificationSender;
import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Arrays;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;

/**
 * Sends one recorded message: the only step of {@code MAIL_SEND} (docs/design/18-numbering-approvals-tasks.md
 * section 5.6; decision D35). A message with a {@code SENT} or {@code SKIPPED} attempt is done and left alone. With
 * mail off, or a notification the recipient turned off, the attempt is {@code SKIPPED}. Otherwise the template's
 * one-time tokens are drawn and their SHA-256 stored, the mail is rendered in the message's language with the texts in
 * effect ({@link MailTexts}: an administrator's override, else the default; decision D72) and handed to the
 * {@link NotificationSender}, on the mail layout in effect ({@link MailLayouts}), and the attempt is {@code SENT}, with
 * the versions of the text and layout it was rendered with. A test mail of the texts or layout was rendered when it
 * was queued and is sent as it is, without tokens; no other message is (its process is checked).
 *
 * <p>Around the send, every write has a transaction of its own ({@code inNewTransaction}): the tokens are committed
 * before the mail leaves, and {@code SENT} right after the server took it. Whatever fails later (the delivery's
 * commit) can therefore neither send the mail again (the retry finds it {@code SENT}) nor lose the tokens of a mail
 * that went out. A failure before or during the send is recorded as {@code FAILED}, again in a transaction of its own,
 * and fails the delivery, which the outbox retries with new tokens (the earlier ones are superseded).
 *
 * <p>A message with a sender key (decision D56) leaves through the server the application's {@link MailSenderSource}
 * resolves the key to, with the password opened here; whatever is wrong with it (no source, no such sender, settings
 * the platform refuses, the server's answer) is recorded as the attempt's failure, never sent through the platform's
 * server instead.
 *
 * <p>A recipient the server refuses when the mail is sent (a 5xx answer to {@code RCPT TO}, {@link MailRefusals};
 * decision D87) is final: the attempt is {@code REFUSED}, written in the process's transaction with the event
 * {@value MailProcesses#REFUSED_EVENT}, and the delivery succeeds, so nothing retries it. Should that transaction not
 * commit, the retry sends again and is refused again.
 */
@Component
class DeliverMail implements StepHandler<DeliverMail.Metadata, ProcessContext> {

    private static final Logger log = LoggerFactory.getLogger(DeliverMail.class);
    private static final int TOKEN_BYTES = 32;
    private static final int MAX_DETAIL = 2000;
    private static final TypeReference<Map<String, Object>> PARAMS = new TypeReference<>() {};

    /**
     * @param messageKey context key of the message id
     * @param outcomeKey context key receiving what happened ({@code SENT}, {@code SKIPPED}, or {@code DONE} for a
     *                   message that was done already)
     */
    record Metadata(String messageKey, String outcomeKey) {}

    static StepSpec<Metadata, ProcessContext> of(String messageKey, String outcomeKey) {
        return StepSpec.of(DeliverMail.class, new Metadata(messageKey, outcomeKey));
    }

    /** What a message is to the delivery. */
    private record Pending(String messageId, MailTemplate template, String templateName, UUID userId, String address,
        Locale locale, Map<String, Object> params, int attempt, boolean done, boolean unsubscribed, String senderKey,
        MailRenderer.Rendered rendered, String processName, String sourceKey) {}

    /** The versions of the text and layout a mail was rendered with; null for the defaults. */
    private static final class Versions {
        private final AtomicReference<Integer> text = new AtomicReference<>();
        private final AtomicReference<Integer> layout = new AtomicReference<>();
    }

    private final MailTemplates templates;
    private final MailTexts texts;
    private final MailLayouts layouts;
    private final NotificationSender sender;
    private final JwtService tokens;
    private final StorageAdapterRegistry storages;
    private final EntityIdGenerator ids;
    private final JsonMapper json;
    private final Clock clock;
    private final String poolRef;
    private final ObjectProvider<MailSenderSource> sources;
    private final EntityDefinitionRegistry entities;
    private final MailSenders senders;
    private final SecretSealer sealer;
    private final ObjectProvider<EventPublisher> publisher;
    private final ObjectProvider<MeterRegistry> meters;
    private final SecureRandom random = new SecureRandom();

    DeliverMail(MailTemplates templates, MailTexts texts, MailLayouts layouts, NotificationSender sender,
        JwtService tokens,
        StorageAdapterRegistry storages, EntityIdGenerator ids, JsonMapper json, Clock clock,
        @Value("${jabiz.storage.default-pool-ref:default}") String poolRef, ObjectProvider<MailSenderSource> sources,
        EntityDefinitionRegistry entities, MailSenders senders, SecretSealer sealer,
        ObjectProvider<EventPublisher> publisher, ObjectProvider<MeterRegistry> meters) {
        this.publisher = publisher;
        this.meters = meters;
        this.sources = sources;
        this.entities = entities;
        this.senders = senders;
        this.sealer = sealer;
        this.templates = templates;
        this.texts = texts;
        this.layouts = layouts;
        this.sender = sender;
        this.tokens = tokens;
        this.storages = storages;
        this.ids = ids;
        this.json = json;
        this.clock = clock;
        this.poolRef = poolRef;
    }

    @Override
    public Mono<Void> execute(Metadata metadata, ProcessContext ctx) {
        return Mono.defer(() -> {
            String messageId = String.valueOf(ctx.get(metadata.messageKey()));
            return load(messageId).flatMap(pending -> {
                if (pending.done()) {
                    ctx.put(metadata.outcomeKey(), "DONE");
                    return Mono.<Void>empty();
                }
                if (!templates.enabled()) {
                    return skip(ctx, metadata, pending, "MAIL_DISABLED");
                }
                if (pending.unsubscribed()) {
                    return skip(ctx, metadata, pending, "UNSUBSCRIBED");
                }
                // The versions of the text and layout the mail is rendered with, once known (decision D72 item 4).
                Versions versions = new Versions();
                return send(pending, versions)
                    .then(Mono.just(MailEntities.SENT))
                    .onErrorResume(error -> MailRefusals.of(error)
                        // The server refused the recipient (D87): final, recorded with the event in this transaction.
                        .map(refusal -> refused(ctx, pending, refusal, versions).thenReturn(MailEntities.REFUSED))
                        .orElseGet(() -> recordFailure(pending, error, versions).then(Mono.error(error))))
                    // The server has the mail: recorded at once and for good, whatever happens to the delivery.
                    .flatMap(outcome -> !MailEntities.SENT.equals(outcome) ? Mono.just(outcome)
                        : engine().inNewTransaction(attempt(pending, MailEntities.SENT, null, versions))
                            .thenReturn(outcome))
                    .doOnNext(outcome -> ctx.put(metadata.outcomeKey(), outcome))
                    .then();
            });
        });
    }

    private Mono<Pending> load(String messageId) {
        return engine().select("""
                SELECT m.template, m.user_id, m.address, m.locale, m.params, m.sender_key, m.source_key,
                       m.rendered_subject, m.rendered_text, m.rendered_html,
                       (SELECT p.process_name FROM op_process p WHERE p.process_seq_id = m.process_seq_id)
                           AS process_name,
                       (SELECT count(*) FROM sys_mail_attempt a WHERE a.message_id = m.message_id) AS attempts,
                       EXISTS (SELECT 1 FROM sys_mail_attempt a WHERE a.message_id = m.message_id
                               AND a.outcome IN ('SENT', 'SKIPPED', 'REFUSED')) AS done,
                       m.category = 'NOTIFICATION' AS notification,
                       (SELECT CASE WHEN p.is_deleted THEN NULL ELSE p.subscribed END
                          FROM sec_user_mail_preference_version p
                         WHERE p.user_id = m.user_id AND p.template = m.template
                         ORDER BY p.row_id DESC LIMIT 1) AS chosen,
                       m.user_id IS NULL AND EXISTS (SELECT 1 FROM sys_mail_address_optout o
                           WHERE lower(o.address) = lower(m.address) AND o.template = m.template) AS opted_out
                FROM sys_mail_message m WHERE m.message_id = :id""", Map.of("id", BoundValue.of(messageId)))
            .next()
            .switchIfEmpty(Mono.error(() -> new IllegalStateException("No mail message " + messageId)))
            .map(row -> {
                String name = Rows.string(row.get("template"));
                String renderedSubject = Rows.string(row.get("rendered_subject"));
                MailRenderer.Rendered rendered = renderedSubject == null ? null : new MailRenderer.Rendered(
                    renderedSubject, Objects.requireNonNullElse(Rows.string(row.get("rendered_text")), ""),
                    Objects.requireNonNullElse(Rows.string(row.get("rendered_html")), ""));
                MailTemplate template = templates.find(name).orElse(null);
                // A user's choice, else the template's default (decision D90); a plain address's opt-out (D55).
                Object chosen = row.get("chosen");
                boolean unsubscribed = Boolean.TRUE.equals(row.get("notification")) && (chosen != null
                    ? Boolean.FALSE.equals(chosen)
                    : row.get("user_id") != null && template != null && !template.subscribedByDefault()
                        || Boolean.TRUE.equals(row.get("opted_out")));
                return new Pending(messageId, template, name, Rows.uuid(row.get("user_id")),
                    Rows.string(row.get("address")), Locale.of(Rows.string(row.get("locale"))),
                    json.readValue(Rows.string(row.get("params")), PARAMS),
                    Math.toIntExact(Rows.longValue(row.get("attempts"))) + 1,
                    Boolean.TRUE.equals(row.get("done")), unsubscribed,
                    Rows.string(row.get("sender_key")), rendered, Rows.string(row.get("process_name")),
                    Rows.string(row.get("source_key")));
            });
    }

    private Mono<Void> skip(ProcessContext ctx, Metadata metadata, Pending pending, String reason) {
        return attempt(pending, MailEntities.SKIPPED, reason, new Versions())
            .doOnSuccess(skipped -> ctx.put(metadata.outcomeKey(), MailEntities.SKIPPED));
    }

    /**
     * Draws the tokens, commits their hashes, renders with the texts in effect and sends; a message rendered when it
     * was queued (a test mail of the texts, decision D72) is sent as it is, without tokens.
     *
     * @param versions receive the versions of the text and layout used (null: the defaults)
     */
    private Mono<Void> send(Pending pending, Versions versions) {
        if (pending.rendered() != null) {
            // Only the platform's test mail is rendered when queued (17zh-a review, F6b): any other message with
            // rendered parts is refused, so that no process can send HTML of its own through the platform.
            if (!QueueTestMail.PROCESSES.contains(pending.processName())) {
                return Mono.error(new IllegalStateException("Mail message " + pending.messageId() + " was rendered "
                    + "by " + pending.processName() + "; only a test mail of the mail texts is sent as rendered"));
            }
            MailRenderer.Rendered mail = pending.rendered();
            MailMessage message = new MailMessage(pending.address(), mail.subject(), mail.text(), mail.html(),
                List.of());
            return Mono.fromCallable(() -> {
                sender.send(message);
                return true;
            }).subscribeOn(Schedulers.boundedElastic()).then();
        }
        MailTemplate template = pending.template();
        if (template == null) {
            return Mono.error(new IllegalStateException("Mail template " + pending.templateName()
                + " is not declared (any more)"));
        }
        List<String> purposes = List.copyOf(template.tokens().keySet());
        Mono<byte[]> drawn = purposes.isEmpty() ? Mono.just(new byte[0])
            : SingleUseSecrets.randomBytes(random, TOKEN_BYTES * purposes.size());
        Mono<MailTexts.Text> effective = texts.effective(template, pending.locale())
            .doOnNext(text -> versions.text.set(text.versionNo()));
        Mono<MailLayouts.Chosen> layout = layouts.effective(pending.locale())
            .doOnNext(chosen -> versions.layout.set(chosen.versionNo()));
        return Mono.zip(effective, drawn, layout).flatMap(found -> {
            MailTexts.Text text = found.getT1();
            byte[] bytes = found.getT2();
            Instant issued = now();
            Map<String, String> values = new LinkedHashMap<>();
            pending.params().forEach((name, value) -> values.put(name, value == null ? "" : String.valueOf(value)));
            values.put(MailTemplate.BASE_URL, templates.baseUrl());
            if (template.params().contains(MailTemplate.ENTRY_PARAM)) {
                Object entry = pending.params().get(MailTemplate.ENTRY_PARAM);
                values.put(MailTemplate.ENTRY_URL, templates.entryUrl(entry == null ? null : String.valueOf(entry)));
            }
            if (template.unsubscribable()) {
                // To a user: their preference; to a plain address (decision D55): the address's opt-out.
                String token = pending.userId() != null
                    ? tokens.issueUnsubscribe(pending.userId().toString(), template.name())
                    : tokens.issueAddressUnsubscribe(pending.address(), template.name());
                values.put(MailTemplate.UNSUBSCRIBE_URL, templates.unsubscribeUrl(token, template));
            }
            Base64.Encoder base64 = Base64.getUrlEncoder().withoutPadding();
            Flux<Void> stored = Flux.empty();
            for (int i = 0; i < purposes.size(); i++) {
                String purpose = purposes.get(i);
                String token = base64.encodeToString(Arrays.copyOfRange(bytes, i * TOKEN_BYTES,
                    (i + 1) * TOKEN_BYTES));
                values.put(purpose, token);
                stored = stored.concatWith(storeToken(pending, purpose, token, issued,
                    templates.tokenValidity(template, purpose, pending.params().get(MailTemplate.ENTRY_PARAM))));
            }
            Arrays.fill(bytes, (byte) 0);
            MailRenderer.Rendered mail = layouts.wrap(texts.render(template, text.subject(), text.body(), values,
                pending.locale()),
                found.getT3().layout());
            MailMessage message = new MailMessage(pending.address(), mail.subject(), mail.text(), mail.html(),
                List.of());
            Mono<Boolean> delivery = pending.senderKey() == null ? Mono.fromCallable(() -> {
                sender.send(message);
                return true;
            }) : sendVia(pending, message);
            return engine().inNewTransaction(stored.then()).then(delivery.subscribeOn(Schedulers.boundedElastic()))
                .then();
        });
    }

    /**
     * Through the server the application's source resolves the key to (decision D56). The row is read as the latest
     * version by the key field (its value compared as text); a deleted row is no sender.
     */
    private Mono<Boolean> sendVia(Pending pending, MailMessage message) {
        String key = pending.senderKey();
        MailSenderSource source = sources.getIfAvailable();
        if (source == null) {
            return Mono.error(new IllegalStateException("The mail names the sender " + key
                + ", but no MailSenderSource is declared"));
        }
        EntityDefinition entity = entities.getOrThrow(source.entity());
        FieldDefinition keyField = entity.fields.get(source.keyField());
        if (keyField == null) {
            return Mono.error(new IllegalStateException("MailSenderSource names " + source.entity() + "."
                + source.keyField() + ", which the entity does not have"));
        }
        String sql = "SELECT * FROM " + SqlIdentifiers.require(entity.physicalTable) + " WHERE CAST("
            + SqlIdentifiers.require(keyField.physicalColumn()) + " AS text) = :key"
            + (entity.temporal ? " ORDER BY version_no DESC" : "") + " LIMIT 1";
        return engine().select(sql, Map.of("key", BoundValue.of(key))).next()
            .filter(row -> !Boolean.TRUE.equals(row.get("is_deleted")))
            .map(row -> {
                Map<String, Object> attributes = new LinkedHashMap<>();
                entity.fields.values().forEach(field -> attributes.put(field.name(),
                    row.get(field.physicalColumn())));
                return attributes;
            })
            .switchIfEmpty(Mono.error(() -> new IllegalStateException("The mail names the sender " + key
                + ", which does not exist")))
            .flatMap(attributes -> Mono.fromCallable(() -> {
                Optional<MailSenderSettings> settings = source.settings(attributes);
                if (settings.isEmpty()) {
                    throw new IllegalStateException("The sender " + key + " is not usable (" + source + ")");
                }
                List<String> problems = senders.problems(settings.get());
                if (!problems.isEmpty()) {
                    throw new IllegalStateException("The sender " + key + " has settings the platform refuses: "
                        + String.join("; ", problems));
                }
                String password = sealer.open(settings.get().sealedPassword(), key);
                senders.send(settings.get(), password, message);
                return true;
            // Off the event loop that delivered the row: opening the password and the SMTP session block.
            }).subscribeOn(Schedulers.boundedElastic()));
    }

    private Mono<Void> storeToken(Pending pending, String purpose, String token, Instant issued, Duration validity) {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("token_hash", SingleUseSecrets.sha256Hex(token));
        row.put("message_id", pending.messageId());
        row.put("attempt_no", pending.attempt());
        row.put("purpose", purpose);
        row.put("user_id", pending.userId());
        row.put("address", pending.address());
        row.put("issued_time", issued);
        row.put("expires_time", issued.plus(validity));
        return engine().insert("sys_mail_token", row);
    }

    /** The attempt, timed when it is written (after the send, for {@code SENT}), with the versions used. */
    private Mono<Void> attempt(Pending pending, String outcome, String detail, Versions versions) {
        return Mono.defer(() -> {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("message_id", pending.messageId());
            row.put("attempt_no", pending.attempt());
            row.put("attempt_id", ids.next(MailEntities.ATTEMPT_ENTITY));
            row.put("outcome", outcome);
            row.put("detail", detail);
            row.put("attempted_time", now());
            row.put("text_version_no", versions.text.get());
            row.put("layout_version_no", versions.layout.get());
            return engine().insert("sys_mail_attempt", row);
        });
    }

    /**
     * The recipient refused (decision D87): the attempt and the event in the delivery's transaction, counted by
     * template and reason only. The address stays in the message; neither the event nor the log names it.
     */
    private Mono<Void> refused(ProcessContext ctx, Pending pending, MailRefusals.Refusal refusal, Versions versions) {
        log.info("Mail message {} was refused by the server (attempt {}): {} {}", pending.messageId(),
            pending.attempt(), refusal.smtpCode(), refusal.reason());
        EventPublisher target = publisher.getIfUnique();
        if (target == null) {
            return Mono.error(new IllegalStateException("No EventPublisher is configured"));
        }
        MailProcesses.Refused payload = new MailProcesses.Refused(pending.messageId(), pending.templateName(),
            pending.sourceKey(), pending.userId() == null ? null : pending.userId().toString(),
            refusal.reason().name(), refusal.smtpCode(), refusal.status());
        return attempt(pending, MailEntities.REFUSED, refusal.detail(), versions)
            .then(target.publish(MailProcesses.REFUSED_EVENT, payload, ctx.processSeqId()))
            .doOnSuccess(done -> {
                MeterRegistry registry = meters.getIfAvailable();
                if (registry != null) {
                    Counter.builder(PlatformObservations.MAIL_REFUSED).tag("template", pending.templateName())
                        .tag("reason", refusal.reason().name()).register(registry).increment();
                }
            });
    }

    /** In a transaction of its own: the delivery's rolls back. */
    private Mono<Void> recordFailure(Pending pending, Throwable error, Versions versions) {
        log.warn("Mail message {} could not be sent (attempt {}): {}", pending.messageId(), pending.attempt(),
            error.toString());
        String text = error.getClass().getName() + (error.getMessage() == null ? "" : ": " + error.getMessage());
        StorageEngine engine = engine();
        return engine.inNewTransaction(attempt(pending, MailEntities.FAILED,
                text.length() > MAX_DETAIL ? text.substring(0, MAX_DETAIL) : text, versions))
            // A concurrent delivery recorded this attempt number already: one row is enough.
            .onErrorResume(UniqueKeyViolationException.class, duplicate -> Mono.empty());
    }

    private Instant now() {
        return clock.instant().truncatedTo(ChronoUnit.MICROS);
    }

    private StorageEngine engine() {
        return storages.getEngine(poolRef);
    }
}
