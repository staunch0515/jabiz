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

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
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

    public record PreferenceInput(@NotNull String userId, @NotBlank String template, @NotNull Boolean subscribed) {}

    public record PreferenceOutput(String template, boolean subscribed) {}

    /** @param address the address, as the mail was sent to it (matched in lower case) */
    public record OptOutInput(@NotBlank String address, @NotBlank String template) {}

    /** @param optedOut whether the row exists now (false only when the template takes no opt-out) */
    public record OptOutOutput(String template, boolean optedOut) {}

    private static final String MESSAGE_ID = "messageId";
    private static final String OUTCOME = "outcome";
    private static final String INPUT = "input";
    private static final String PREFERENCES = "preferences";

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
                .step("Load the preference", QueryEntities.of(SecurityEntities.USER_MAIL_PREFERENCE_DATASET,
                    ctx -> {
                        PreferenceInput input = ctx.get(INPUT, PreferenceInput.class);
                        return Rbac.all(new QueryPredicate.And(List.of(
                            new QueryPredicate.Eq("userId", input.userId()),
                            new QueryPredicate.Eq("template", input.template()))), "template");
                    }, PREFERENCES))
                .compute("Record the choice", (metadata, ctx) -> setPreference(ctx, templates)));
    }

    static ProcessDefinition<OptOutInput, OptOutOutput, ProcessContext> addressOptOut(MailTemplates templates) {
        return ProcessDefinition.define(ADDRESS_OPT_OUT, 1, OptOutInput.class, OptOutOutput.class,
            ProcessContext.class, pb -> pb
                .description("Opts an address without a user out of a notification template, through its mailed link.")
                .permissions(MailPermissions.PREFERENCE)
                .internal()
                .contextFactory((start, input) -> {
                    ProcessContext ctx = new ProcessContext(start);
                    ctx.put(INPUT, new OptOutInput(input.address().trim().toLowerCase(java.util.Locale.ROOT),
                        input.template()));
                    return ctx;
                })
                .outputMapper(ctx -> new OptOutOutput(ctx.get(INPUT, OptOutInput.class).template(),
                    !ctx.hasViolations()))
                // Two clicks of the same link at once (a double click, a mail client's prefetch) would both insert:
                // the lock makes the second see the first's row and change nothing, as the link promises (204).
                .step("Lock the address", HoldLock.<ProcessContext>exclusive(ctx -> "mail.opt-out:" + ctx.get(INPUT, OptOutInput.class)
                    .template() + ":" + ctx.get(INPUT, OptOutInput.class).address()))
                .step("Load the opt-out", QueryEntities.of(MailEntities.ADDRESS_OPT_OUT_DATASET, ctx -> {
                    OptOutInput input = ctx.get(INPUT, OptOutInput.class);
                    return Rbac.all(new QueryPredicate.And(List.of(
                        new QueryPredicate.Eq("address", input.address()),
                        new QueryPredicate.Eq("template", input.template()))), "template");
                }, PREFERENCES))
                .compute("Record the opt-out", (metadata, ctx) -> {
                    OptOutInput input = ctx.get(INPUT, OptOutInput.class);
                    if (templates.find(input.template()).filter(MailTemplate::unsubscribable).isEmpty()) {
                        ctx.reject(notANotification(input.template()));
                        return;
                    }
                    @SuppressWarnings("unchecked")
                    List<EntityInstance> existing = (List<EntityInstance>) ctx.get(PREFERENCES);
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
    ProcessDefinition<OptOutInput, OptOutOutput, ProcessContext> mailAddressOptOutProcess(MailTemplates templates) {
        return addressOptOut(templates);
    }

    @Bean
    ProcessDefinition<PreferenceInput, PreferenceOutput, ProcessContext> mailPreferenceSetProcess(
        MailTemplates templates) {
        return preferenceSet(templates);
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
