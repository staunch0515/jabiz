package com.jabiz.runtime.mail;

import com.jabiz.context.RequestContext;
import com.jabiz.entity.Violation;
import com.jabiz.i18n.MessageCatalog;
import com.jabiz.i18n.PlatformErrorCodes;
import com.jabiz.mail.MailTemplate;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.query.BoundValue;
import com.jabiz.runtime.BusinessRuleViolationException;
import com.jabiz.runtime.PermissionDeniedException;
import com.jabiz.runtime.context.RequestContexts;
import com.jabiz.runtime.process.ProcessExecutor;
import com.jabiz.runtime.process.ProcessInputs;
import com.jabiz.runtime.security.ActingUser;
import com.jabiz.runtime.security.JwtService;
import com.jabiz.runtime.security.SignUpRateLimits;
import com.jabiz.runtime.web.ClientAddresses;
import org.springframework.http.server.reactive.ServerHttpRequest;
import com.jabiz.runtime.storage.Rows;
import com.jabiz.runtime.storage.StorageAdapterRegistry;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import reactor.core.publisher.Mono;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/**
 * The recipient's side of template mail (docs/design/18-numbering-approvals-tasks.md section 5.6; decision D35 item
 * 5): the signed unsubscribe link of a notification ({@value #UNSUBSCRIBE}, anonymous: the token is the credential;
 * repeating it changes nothing), and for signed-in users the notification templates they receive and turning them on
 * or off. Both run {@code SEC_MAIL_PREFERENCE_SET} as the user concerned.
 * <p>
 * The signed-in user's list holds the notifications of the sign-in entry of their session
 * ({@link MailTemplate#appliesTo}), by their display names in the request's language (phase 16s; decision D49), and
 * after them those of other entries the user turned off ({@code otherEntry}), so that an opt-out made with a link
 * never becomes invisible. Only these can be set there: the process refuses any other template of another entry like
 * one that is no notification, so the answers tell nothing about other entries' mail. The unsubscribe link works
 * whatever the entry: it was mailed to the user.
 */
@RestController
public class MailUnsubscribeController {

    public static final String UNSUBSCRIBE = "/api/auth/mail/unsubscribe";
    /** The undo of an unsubscribe link, with the same token (decision D92). */
    public static final String RESUBSCRIBE = "/api/auth/mail/resubscribe";
    static final String PREFERENCES = "/api/auth/mail/preferences";

    /** @param token the token of the link ({@code ?token=} of the unsubscribe page) */
    public record UnsubscribeRequest(String token) {
        @Override
        public String toString() {
            return "UnsubscribeRequest[***]";
        }
    }

    /**
     * What the link did, for its page (decision D92): never more than this.
     *
     * @param displayName the template's name for people in the request's language ({@code mail.<template>.name})
     * @param address     the address concerned, masked ({@code y***@example.com}): the plain address of the link, or
     *                    the user's address; null when the user has none any more
     */
    public record LinkAnswer(String displayName, String address) {}

    /**
     * One notification template and whether the user receives it.
     *
     * @param displayName the template's name for people ({@code mail.<template>.name}) in the request's language,
     *                    else the application's default language, else the template's name (phase 16s)
     * @param otherEntry  a template of another sign-in entry, listed because the user turned it off (then always
     *                    {@code subscribed=false} when listed), so they can turn it on again
     */
    public record TemplatePreference(String template, boolean subscribed, String displayName, boolean otherEntry) {

        /** Without a display name (as before phase 16s): the template's name. */
        public TemplatePreference(String template, boolean subscribed) {
            this(template, subscribed, template, false);
        }

        /** A template of the session's own entry. */
        public TemplatePreference(String template, boolean subscribed, String displayName) {
            this(template, subscribed, displayName, false);
        }
    }

    /** The user's notification templates; every one is received unless turned off. */
    public record MailPreferences(List<TemplatePreference> templates) {
        public MailPreferences {
            templates = List.copyOf(templates);
        }
    }

    public record PreferenceRequest(String template, Boolean subscribed) {}

    private final ProcessExecutor processes;
    private final ProcessInputs inputs;
    private final ProcessDefinition<MailProcesses.PreferenceInput, MailProcesses.PreferenceOutput, ProcessContext>
        preferenceSet;
    private final ProcessDefinition<MailProcesses.OptOutInput, MailProcesses.OptOutOutput, ProcessContext>
        addressOptOut;
    private final JwtService tokens;
    private final MailTemplates templates;
    private final StorageAdapterRegistry storages;
    private final MessageCatalog messages;
    private final SignUpRateLimits limits;
    private final ClientAddresses clients;
    private final String poolRef;

    MailUnsubscribeController(ProcessExecutor processes, ProcessInputs inputs,
        ProcessDefinition<MailProcesses.PreferenceInput, MailProcesses.PreferenceOutput, ProcessContext> preferenceSet,
        ProcessDefinition<MailProcesses.OptOutInput, MailProcesses.OptOutOutput, ProcessContext> addressOptOut,
        JwtService tokens, MailTemplates templates, StorageAdapterRegistry storages, MessageCatalog messages,
        SignUpRateLimits limits, ClientAddresses clients,
        @Value("${jabiz.storage.default-pool-ref:default}") String poolRef) {
        this.messages = messages;
        this.limits = limits;
        this.clients = clients;
        this.processes = processes;
        this.inputs = inputs;
        this.preferenceSet = preferenceSet;
        this.addressOptOut = addressOptOut;
        this.tokens = tokens;
        this.templates = templates;
        this.storages = storages;
        this.poolRef = poolRef;
    }

    /**
     * Turns the template of the link off for its user (or its plain address), and records the link so that it can undo
     * that for a while (decision D92). A forged, altered or foreign token: 422 TOKEN_INVALID. Repeating it changes
     * nothing but the start of the undo window. Counted per client address with {@value #RESUBSCRIBE}.
     */
    @PostMapping(UNSUBSCRIBE)
    Mono<LinkAnswer> unsubscribe(@RequestBody(required = false) UnsubscribeRequest request, ServerHttpRequest http) {
        return link(request, http, false);
    }

    /**
     * The undo of {@value #UNSUBSCRIBE} with the same token (decision D92): turns that one template on again for that
     * user (or removes that address's opt-out), only if this very link turned it off no longer than
     * {@code jabiz.mail.unsubscribe.undo-window} ago (at most seven days). Repeating it changes nothing. Any other
     * token, a link that never unsubscribed, or one past the window: 422 TOKEN_INVALID. Signs nobody in.
     */
    @PostMapping(RESUBSCRIBE)
    Mono<LinkAnswer> resubscribe(@RequestBody(required = false) UnsubscribeRequest request, ServerHttpRequest http) {
        return link(request, http, true);
    }

    private Mono<LinkAnswer> link(UnsubscribeRequest request, ServerHttpRequest http, boolean undo) {
        return Mono.defer(() -> {
            limits.mailUnsubscribe(clients.clientOf(http));
            if (request == null || request.token() == null || request.token().isBlank()) {
                return Mono.error(tokenInvalid());
            }
            JwtService.Unsubscribe link;
            try {
                link = tokens.verifyUnsubscribe(request.token());
                if (link.userId() != null) {
                    UUID.fromString(link.userId());
                }
            } catch (JwtService.InvalidTokenException | IllegalArgumentException e) {
                return Mono.error(tokenInvalid());
            }
            if (templates.find(link.template()).filter(MailTemplate::unsubscribable).isEmpty()) {
                return Mono.error(tokenInvalid());
            }
            String hash = hash(request.token());
            if (link.userId() == null) {
                // A mail to a plain address (decision D55): the address opts out, as the system, since there is no
                // user to act as; the signed token is the credential, as for a user's link.
                return RequestContexts.current().flatMap(started -> processes.execute(addressOptOut,
                        new MailProcesses.OptOutInput(link.address(), link.template(), hash, undo))
                    .contextWrite(view -> RequestContexts.put(view, RequestContext.system(started.locale(),
                        started.requestId())))
                    .then(Mono.just(new LinkAnswer(displayName(link.template(), started.locale()),
                        maskAddress(link.address())))));
            }
            // An erased account's links do nothing (decision D92 item 5): no preference, no link row comes back.
            return account(link.userId()).flatMap(account -> account.erased() ? Mono.<LinkAnswer>error(tokenInvalid())
                : ActingUser.as(link.userId(), processes.executeAtEntry(preferenceSet,
                        new MailProcesses.PreferenceInput(link.userId(), link.template(), undo, hash)))
                    .then(RequestContexts.current())
                    .map(started -> new LinkAnswer(displayName(link.template(), started.locale()),
                        maskAddress(account.email()))))
                .switchIfEmpty(Mono.error(tokenInvalid()));
        });
    }

    /** The user's latest address (or none) and whether the account was erased. */
    private record Account(String email, boolean erased) {}

    /** The account of a link's user; empty when there is none. */
    private Mono<Account> account(String userId) {
        return storages.getEngine(poolRef).select("""
                SELECT email, erased_at FROM sec_user_version WHERE user_id = :user ORDER BY version_no DESC LIMIT 1""",
                Map.of("user", BoundValue.of(UUID.fromString(userId))))
            .next()
            .map(row -> new Account(row.get("email") == null ? null : Rows.string(row.get("email")),
                row.get("erased_at") != null));
    }

    /**
     * The address as a link's page shows it (decision D92): the first character of the local part and the domain,
     * {@code y***@example.com}; never the whole address, since whoever holds the link may not be its owner.
     */
    static String maskAddress(String address) {
        if (address == null || address.isBlank()) {
            return null;
        }
        int at = address.lastIndexOf('@');
        if (at <= 0) {
            return "***";
        }
        return address.substring(0, address.offsetByCodePoints(0, 1)) + "***" + address.substring(at);
    }

    /** The SHA-256 of the token, hex: the link's key in sys_mail_unsubscribe_link. */
    static String hash(String token) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                .digest(token.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    @GetMapping(PREFERENCES)
    Mono<MailPreferences> preferences() {
        return RequestContexts.current().flatMap(context -> {
            UUID user = requireUser(context);
            // The session's entry: a customer is not shown the mail of the back office, nor its names; of other
            // entries only what the user turned off themselves. Mail to plain addresses only is nobody's (17r).
            List<String> notifications = templates.all().stream().filter(MailTemplate::listedAmongPreferences)
                .filter(template -> template.appliesTo(context.entry()))
                .map(MailTemplate::name).distinct().sorted().toList();
            List<String> others = templates.all().stream().filter(MailTemplate::listedAmongPreferences)
                .filter(template -> !template.appliesTo(context.entry()))
                .map(MailTemplate::name).distinct().sorted().toList();
            return storages.getEngine(poolRef).select("""
                    SELECT DISTINCT ON (template) template, subscribed, is_deleted
                    FROM sec_user_mail_preference_version WHERE user_id = :user
                    ORDER BY template, row_id DESC""", Map.of("user", BoundValue.of(user)))
                .collectList()
                .map(rows -> {
                    // A deleted choice is no choice: the template's default (decision D90).
                    Map<String, Boolean> chosen = new HashMap<>();
                    rows.stream().filter(row -> !Boolean.TRUE.equals(row.get("is_deleted")))
                        .forEach(row -> chosen.put(Rows.string(row.get("template")),
                            Boolean.TRUE.equals(row.get("subscribed"))));
                    List<TemplatePreference> listed = new ArrayList<>(notifications.stream()
                        .map(name -> new TemplatePreference(name, chosen.getOrDefault(name,
                                templates.find(name).map(MailTemplate::subscribedByDefault).orElse(true)),
                            displayName(name, context.locale()))).toList());
                    others.stream().filter(name -> Boolean.FALSE.equals(chosen.get(name)))
                        .forEach(name -> listed.add(new TemplatePreference(name, false,
                            displayName(name, context.locale()), true)));
                    return new MailPreferences(listed);
                });
        });
    }

    @PostMapping(PREFERENCES)
    Mono<MailProcesses.PreferenceOutput> setPreference(@RequestBody(required = false) PreferenceRequest request) {
        return RequestContexts.current().flatMap(context -> {
            MailProcesses.PreferenceInput input = new MailProcesses.PreferenceInput(requireUser(context).toString(),
                request == null ? null : request.template(), request == null ? null : request.subscribed());
            inputs.validate(input);
            // Which templates the session may set is the process's to decide (its entry is the session's), so that
            // every refusal takes the same path.
            return processes.executeAtEntry(preferenceSet, input);
        });
    }

    /** The template's display name in the language, else in the default language, else its name. */
    private String displayName(String template, Locale locale) {
        String key = "mail." + template + ".name";
        return messages.find(key, locale == null ? messages.defaultLocale() : locale)
            .or(() -> messages.find(key, messages.defaultLocale()))
            .filter(name -> !name.isBlank()).orElse(template);
    }

    private static BusinessRuleViolationException tokenInvalid() {
        return new BusinessRuleViolationException(new Violation(null, PlatformErrorCodes.TOKEN_INVALID,
            "Invalid unsubscribe token"));
    }

    /** Only users of the platform receive template mail; development header actors are not users. */
    private static UUID requireUser(RequestContext context) {
        return ActingUser.userId(context).orElseThrow(() -> new PermissionDeniedException(MailPermissions.PREFERENCE,
            "Only users of the platform have mail preferences"));
    }

}
