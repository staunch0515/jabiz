package com.jabiz.runtime.mail;

import com.jabiz.entity.Violation;
import com.jabiz.event.DomainEvent;
import com.jabiz.event.EventSubscription;
import com.jabiz.i18n.PlatformErrorCodes;
import com.jabiz.mail.MailTemplate;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.query.QueryPredicate;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.PermissionDeniedException;
import com.jabiz.runtime.process.steps.HoldLock;
import com.jabiz.runtime.process.steps.QueryEntities;
import com.jabiz.runtime.security.Rbac;
import com.jabiz.runtime.security.SecurityEntities;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import com.jabiz.runtime.storage.Rows;
import com.jabiz.security.Sensitive;
import org.springframework.beans.factory.annotation.Value;

import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;

/**
 * Sending template mail and the recipients' choices (docs/design/18-numbering-approvals-tasks.md section 5.6;
 * decision D35). The consumer {@value #CONSUMER} runs {@value #SEND} once for every {@value SendMail#QUEUED} event,
 * always (with mail off it records the message as skipped): delivery, retries with backoff and processing once are the
 * outbox's (decision D14). {@value #PREFERENCE_SET} turns a notification template on or off for a user; it runs only
 * as that user, through the account settings (the templates of the session's sign-in entry, and those of other entries
 * the user turned off; decision D49) or the unsubscribe link (any notification).
 */
@Configuration
public class MailProcesses {

    public static final String SEND = "MAIL_SEND";
    public static final String CONSUMER = "jabiz.mail";
    public static final String PREFERENCE_SET = "SEC_MAIL_PREFERENCE_SET";
    /**
     * Opts a plain address out of a notification template (decision D55): run by the unsubscribe link of a mail sent
     * to an address without a user, as the system (the address is the only credential).
     */
    public static final String ADDRESS_OPT_OUT = "SEC_MAIL_ADDRESS_OPT_OUT";

    /**
     * Published when the mail server refused the recipient at send time (decision D87; 18 section 5.6, delivery step
     * 5), in {@value #SEND}'s transaction with the {@code REFUSED} attempt. Applications subscribe to it with an
     * {@link EventSubscription}; the payload is {@link Refused}.
     */
    public static final String REFUSED_EVENT = "jabiz.mail.refused";

    /**
     * Payload of {@value #REFUSED_EVENT}: never the address.
     *
     * @param template  the mail template
     * @param sourceKey the key the sending process gave ({@code SendMail.source}), or null
     * @param userId    the recipient user, or null for mail to a plain address
     * @param reason    {@code MAILBOX_UNKNOWN}, {@code DOMAIN_UNKNOWN}, {@code MAILBOX_UNAVAILABLE}, {@code POLICY} or
     *                  {@code OTHER} ({@link MailRefusals.Reason})
     * @param smtpCode  the server's reply code (5xx)
     * @param status    the enhanced status code ({@code 5.1.1}), or null
     */
    public record Refused(String messageId, String template, String sourceKey, String userId, String reason,
        int smtpCode, String status) {}

    public record SendInput(@NotBlank String messageId) {}

    /**
     * @param outcome {@code SENT}, {@code SKIPPED}, {@code REFUSED} (decision D87), or {@code DONE} for a message that
     *                was done before
     */
    public record SendOutput(String outcome) {}

    /**
     * @param linkHash the SHA-256 (hex) of the unsubscribe link's token when the link is used (decision D92), else null:
     *             turning off records the link; turning on is then the link's undo, refused (TOKEN_INVALID) unless
     *             that link turned this user's template off within the undo window
     */
    public record PreferenceInput(@NotNull String userId, @NotBlank String template, @NotNull Boolean subscribed,
        @Sensitive String linkHash) {

        /** A choice made in the account's settings. */
        public PreferenceInput(String userId, String template, Boolean subscribed) {
            this(userId, template, subscribed, null);
        }

        @Override
        public String toString() {
            return "PreferenceInput[userId=" + userId + ", template=" + template + ", subscribed=" + subscribed
                + (linkHash == null ? "" : ", linkHash=***") + "]";
        }
    }

    public record PreferenceOutput(String template, boolean subscribed) {}

    /**
     * @param address  the address, as the mail was sent to it (matched in lower case)
     * @param linkHash the SHA-256 (hex) of the link's token (decision D92), recorded with the opt-out; null for none
     * @param undo     whether this is the link's undo: the opt-out is removed, refused (TOKEN_INVALID) unless that link
     *                made it within the undo window
     */
    public record OptOutInput(@NotBlank String address, @NotBlank String template, @Sensitive String linkHash,
        boolean undo) {

        public OptOutInput(String address, String template) {
            this(address, template, null, false);
        }

        @Override
        public String toString() {
            return "OptOutInput[address=" + address + ", template=" + template + ", undo=" + undo
                + (linkHash == null ? "" : ", linkHash=***") + "]";
        }
    }

    /** @param optedOut whether the row exists now (false only when the template takes no opt-out) */
    public record OptOutOutput(String template, boolean optedOut) {}

    private static final String MESSAGE_ID = "messageId";
    private static final String OUTCOME = "outcome";
    private static final String INPUT = "input";
    private static final String PREFERENCES = "preferences";
    private static final String LINKS = "links";

    /** The longest undo window of an unsubscribe link (decision D92): its token never expires. */
    public static final Duration MAX_UNDO_WINDOW = Duration.ofDays(7);

    static final ProcessDefinition<SendInput, SendOutput, ProcessContext> SEND_PROCESS =
        ProcessDefinition.define(SEND, 1, SendInput.class, SendOutput.class, ProcessContext.class, pb -> pb
            .description("Sends one queued e-mail message.")
            .permissions(MailPermissions.SEND)
            .internal()
            .contextFactory((start, input) -> {
                ProcessContext ctx = new ProcessContext(start);
                ctx.put(MESSAGE_ID, input.messageId());
                return ctx;
            })
            .outputMapper(ctx -> new SendOutput(String.valueOf(ctx.get(OUTCOME))))
            .step("Send the message", DeliverMail.of(MESSAGE_ID, OUTCOME)));

    static ProcessDefinition<PreferenceInput, PreferenceOutput, ProcessContext> preferenceSet(MailTemplates templates) {
        return preferenceSet(templates, MAX_UNDO_WINDOW);
    }

    static ProcessDefinition<PreferenceInput, PreferenceOutput, ProcessContext> preferenceSet(MailTemplates templates,
        Duration undoWindow) {
        return ProcessDefinition.define(PREFERENCE_SET, 1, PreferenceInput.class, PreferenceOutput.class,
            ProcessContext.class, pb -> pb
                .description("Turns the notifications of a mail template on or off for the user.")
                .permissions(MailPermissions.PREFERENCE)
                .entryOnly()
                .contextFactory((start, input) -> {
                    ProcessContext ctx = new ProcessContext(start);
                    ctx.put(INPUT, input);
                    return ctx;
                })
                .outputMapper(ctx -> {
                    PreferenceInput input = ctx.get(INPUT, PreferenceInput.class);
                    return new PreferenceOutput(input.template(), input.subscribed());
                })
                // Two clicks of the same link at once (decision D92) would both record it: the second waits and finds it.
                .step("Lock the preference", HoldLock.<ProcessContext>exclusive(ctx -> "mail.preference:"
                    + ctx.get(INPUT, PreferenceInput.class).userId() + ":" + ctx.get(INPUT, PreferenceInput.class)
                    .template()))
                .step("Load the preference", QueryEntities.of(SecurityEntities.USER_MAIL_PREFERENCE_DATASET,
                    ctx -> {
                        PreferenceInput input = ctx.get(INPUT, PreferenceInput.class);
                        return Rbac.all(new QueryPredicate.And(List.of(
                            new QueryPredicate.Eq("userId", input.userId()),
                            new QueryPredicate.Eq("template", input.template()))), "template");
                    }, PREFERENCES))
                .step("Load the link", QueryEntities.of(MailEntities.UNSUBSCRIBE_LINK_DATASET,
                    ctx -> linkQuery(ctx.get(INPUT, PreferenceInput.class).linkHash()), LINKS))
                .compute("Record the choice", (metadata, ctx) -> {
                    PreferenceInput input = ctx.get(INPUT, PreferenceInput.class);
                    // The undo of a link (D92) is checked before anything is written; the owner check comes first.
                    if (!input.userId().equals(ctx.request().actorId())) {
                        throw new PermissionDeniedException(MailPermissions.PREFERENCE,
                            "Mail preferences are set by their own user only");
                    }
                    if (input.linkHash() != null && input.subscribed()
                        && !undoable(ctx, input.userId(), input.template(), undoWindow)) {
                        ctx.reject(linkInvalid());
                        return;
                    }
                    setPreference(ctx, templates);
                    if (input.linkHash() != null && !input.subscribed() && !ctx.hasViolations()) {
                        recordLink(ctx, input.linkHash(), input.userId(), input.template());
                    }
                }));
    }

    static ProcessDefinition<OptOutInput, OptOutOutput, ProcessContext> addressOptOut(MailTemplates templates) {
        return addressOptOut(templates, MAX_UNDO_WINDOW);
    }

    static ProcessDefinition<OptOutInput, OptOutOutput, ProcessContext> addressOptOut(MailTemplates templates,
        Duration undoWindow) {
        return ProcessDefinition.define(ADDRESS_OPT_OUT, 1, OptOutInput.class, OptOutOutput.class,
            ProcessContext.class, pb -> pb
                .description("Opts an address without a user out of a notification template, through its mailed link.")
                .permissions(MailPermissions.PREFERENCE)
                .internal()
                .contextFactory((start, input) -> {
                    ProcessContext ctx = new ProcessContext(start);
                    ctx.put(INPUT, new OptOutInput(input.address().trim().toLowerCase(java.util.Locale.ROOT),
                        input.template(), input.linkHash(), input.undo()));
                    return ctx;
                })
                .outputMapper(ctx -> new OptOutOutput(ctx.get(INPUT, OptOutInput.class).template(),
                    !ctx.hasViolations() && !ctx.get(INPUT, OptOutInput.class).undo()))
                // Two clicks of the same link at once (a double click, a mail client's prefetch) would both insert:
                // the lock makes the second see the first's row and change nothing, as the link promises.
                .step("Lock the address", HoldLock.<ProcessContext>exclusive(ctx -> "mail.opt-out:" + ctx.get(INPUT, OptOutInput.class)
                    .template() + ":" + ctx.get(INPUT, OptOutInput.class).address()))
                .step("Load the opt-out", QueryEntities.of(MailEntities.ADDRESS_OPT_OUT_DATASET, ctx -> {
                    OptOutInput input = ctx.get(INPUT, OptOutInput.class);
                    return Rbac.all(new QueryPredicate.And(List.of(
                        new QueryPredicate.Eq("address", input.address()),
                        new QueryPredicate.Eq("template", input.template()))), "template");
                }, PREFERENCES))
                .step("Load the link", QueryEntities.of(MailEntities.UNSUBSCRIBE_LINK_DATASET,
                    ctx -> linkQuery(ctx.get(INPUT, OptOutInput.class).linkHash()), LINKS))
                .compute("Record the opt-out", (metadata, ctx) -> {
                    OptOutInput input = ctx.get(INPUT, OptOutInput.class);
                    if (templates.find(input.template()).filter(MailTemplate::unsubscribable).isEmpty()) {
                        ctx.reject(notANotification(input.template()));
                        return;
                    }
                    @SuppressWarnings("unchecked")
                    List<EntityInstance> existing = (List<EntityInstance>) ctx.get(PREFERENCES);
                    if (input.undo()) {
                        if (input.linkHash() == null || !undoable(ctx, null, input.template(), undoWindow)) {
                            ctx.reject(linkInvalid());
                            return;
                        }
                        // Undoing twice changes nothing.
                        if (existing != null) {
                            existing.forEach(row -> ctx.changes().delete(MailEntities.ADDRESS_OPT_OUT, row.id(),
                                row.version()));
                        }
                        return;
                    }
                    if (input.linkHash() != null) {
                        recordLink(ctx, input.linkHash(), null, input.template());
                    }
                    if (existing != null && !existing.isEmpty()) {
                        // Repeating the link changes nothing.
                        return;
                    }
                    Map<String, Object> row = new LinkedHashMap<>();
                    row.put("address", input.address());
                    row.put("template", input.template());
                    row.put("optedOutTime", ctx.opTime());
                    ctx.changes().insert(MailEntities.ADDRESS_OPT_OUT, row);
                }));
    }

    /** The link's row, by the hash of its token; nothing to read without a link. */
    private static com.jabiz.query.EntityQuery linkQuery(String link) {
        return Rbac.all(new QueryPredicate.Eq("tokenHash", link == null ? "-" : link), "unsubscribedTime");
    }

    /**
     * Whether the link of the input turned this template off, for this user (null: a plain address), within the
     * window (decision D92). The row is found by the hash of the very token, so another user's token or another
     * template's never matches; the user and template are compared all the same.
     */
    @SuppressWarnings("unchecked")
    private static boolean undoable(ProcessContext ctx, String userId, String template, Duration window) {
        List<EntityInstance> links = (List<EntityInstance>) ctx.get(LINKS);
        if (links == null || links.isEmpty()) {
            return false;
        }
        EntityInstance link = links.getFirst();
        Object linkUser = link.get("userId");
        if (!Objects.equals(userId, linkUser == null ? null : linkUser.toString())
            || !template.equals(link.get("template"))) {
            return false;
        }
        Instant at = Rows.instant(link.get("unsubscribedTime"));
        return at != null && !ctx.opTime().isAfter(at.plus(window));
    }

    /** Records that the link turned its template off now: inserted the first time, its time renewed after. */
    @SuppressWarnings("unchecked")
    private static void recordLink(ProcessContext ctx, String hash, String userId, String template) {
        List<EntityInstance> links = (List<EntityInstance>) ctx.get(LINKS);
        if (links != null && !links.isEmpty()) {
            EntityInstance link = links.getFirst();
            ctx.changes().update(MailEntities.UNSUBSCRIBE_LINK, link.id(), link.version(),
                Map.of("unsubscribedTime", ctx.opTime()));
            return;
        }
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("tokenHash", hash);
        if (userId != null) {
            row.put("userId", userId);
        }
        row.put("template", template);
        row.put("unsubscribedTime", ctx.opTime());
        ctx.changes().insert(MailEntities.UNSUBSCRIBE_LINK, row);
    }

    /** The refusal of an undo whose link may not undo (decision D92): as a forged token. */
    static Violation linkInvalid() {
        return new Violation(null, PlatformErrorCodes.TOKEN_INVALID, "Invalid unsubscribe token");
    }

    @SuppressWarnings("unchecked")
    private static void setPreference(ProcessContext ctx, MailTemplates templates) {
        PreferenceInput input = ctx.get(INPUT, PreferenceInput.class);
        // Like a second factor, a user's mail is the user's own business: an administrator does not unsubscribe them.
        if (!input.userId().equals(ctx.request().actorId())) {
            throw new PermissionDeniedException(MailPermissions.PREFERENCE,
                "Mail preferences are set by their own user only");
        }
        Optional<MailTemplate> template = templates.find(input.template()).filter(MailTemplate::unsubscribable);
        List<EntityInstance> existing = (List<EntityInstance>) ctx.get(PREFERENCES);
        boolean optedOut = existing != null && !existing.isEmpty()
            && Boolean.FALSE.equals(existing.getFirst().get("subscribed"));
        // A signed-in session sets the notifications of its own entry, and those of other entries the user turned off
        // (listed so they can be turned on again); the unsubscribe link (no entry) any notification it names. Anything
        // else is refused here, in the process, exactly as a name that is no notification: decision D49 item 1.
        String entry = ctx.request().entry();
        // Mail to plain addresses only (17r) is no user's to set in a session: only its own link turns it off.
        if (template.isEmpty() || entry != null && (template.get().addressesOnly()
            || !template.get().appliesTo(entry) && !optedOut)) {
            ctx.reject(notANotification(input.template()));
            return;
        }
        if (existing == null || existing.isEmpty()) {
            // No choice yet: the template's default (decision D90) needs no row.
            if (input.subscribed() == template.get().subscribedByDefault()) {
                return;
            }
            Map<String, Object> preference = new LinkedHashMap<>();
            preference.put("userId", input.userId());
            preference.put("template", input.template());
            preference.put("subscribed", input.subscribed());
            ctx.changes().insert(SecurityEntities.USER_MAIL_PREFERENCE, preference);
            return;
        }
        EntityInstance current = existing.getFirst();
        if (!input.subscribed().equals(current.get("subscribed"))) {
            ctx.changes().update(SecurityEntities.USER_MAIL_PREFERENCE, current.id(), current.version(),
                Map.of("subscribed", input.subscribed()));
        }
    }

    /** The refusal of a template the user cannot choose: none of that name, or no notification. */
    static Violation notANotification(String template) {
        return new Violation("template", PlatformErrorCodes.INVALID_VALUE, template + " is not a notification template",
            Map.of("field", "template"));
    }

    @Bean
    ProcessDefinition<SendInput, SendOutput, ProcessContext> mailSendProcess() {
        return SEND_PROCESS;
    }

    @Bean
    ProcessDefinition<OptOutInput, OptOutOutput, ProcessContext> mailAddressOptOutProcess(MailTemplates templates,
        @Value("${" + UNDO_WINDOW_PROPERTY + ":P7D}") Duration undoWindow) {
        return addressOptOut(templates, undoWindow(undoWindow));
    }

    @Bean
    ProcessDefinition<PreferenceInput, PreferenceOutput, ProcessContext> mailPreferenceSetProcess(
        MailTemplates templates, @Value("${" + UNDO_WINDOW_PROPERTY + ":P7D}") Duration undoWindow) {
        return preferenceSet(templates, undoWindow(undoWindow));
    }

    /** How long an unsubscribe link undoes what it did (decision D92): positive, at most seven days. */
    public static final String UNDO_WINDOW_PROPERTY = "jabiz.mail.unsubscribe.undo-window";

    static Duration undoWindow(Duration configured) {
        if (configured == null || configured.isNegative() || configured.isZero()
            || configured.compareTo(MAX_UNDO_WINDOW) > 0) {
            throw new IllegalStateException(UNDO_WINDOW_PROPERTY + " must be positive and at most " + MAX_UNDO_WINDOW
                + ": " + configured);
        }
        return configured;
    }

    @Bean
    EventSubscription<SendInput> mailSubscription(
        ProcessDefinition<SendInput, SendOutput, ProcessContext> mailSendProcess) {
        return EventSubscription.of(CONSUMER, SendMail.QUEUED, mailSendProcess, MailProcesses::input);
    }

    private static SendInput input(DomainEvent event) {
        return new SendInput(String.valueOf(event.payload().get(MESSAGE_ID)));
    }
}
