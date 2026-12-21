package com.jabiz.runtime.security;

import com.jabiz.entity.Violation;
import com.jabiz.i18n.PlatformErrorCodes;
import com.jabiz.i18n.PlatformLanguages;
import com.jabiz.mail.MailCategory;
import com.jabiz.mail.MailRecipient;
import com.jabiz.mail.MailTemplate;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.process.ProcessDefinitionBuilder;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.mail.MailMessageParams;
import com.jabiz.runtime.mail.MailTokens;
import com.jabiz.runtime.mail.SendMail;
import com.jabiz.runtime.process.steps.QueryEntities;
import com.jabiz.security.EmailVerification;
import com.jabiz.security.Sensitive;
import com.jabiz.security.SignUpAttempt;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.regex.Pattern;

/**
 * Signing in with a mailed one-time link (docs/design/10-security.md section 15.11; decision D54), at an entry that
 * turns it on ({@code jabiz.security.entries.<name>.email-link}; never the administration, nor an entry taking every
 * role). Both processes run only through {@code EmailLinkController} ({@code entryOnly()}, {@code SIGN_UP} granted to
 * no role):
 * <ul>
 *   <li>{@value #SEND}: answered alike for every address. An enabled user at a trusted address (verified, or
 *       pre-claimable) who holds a role the entry accepts gets a sign-in link; an address nobody uses gets one that
 *       opens an account, where the entry lets people register; anyone else gets nothing.</li>
 *   <li>{@value #OPEN}: uses the link (the first of the recipient's links used wins, as for verification, D53), then
 *       checks the user it stands for as any mailed link is checked (enabled, still at that address, still holding a
 *       role the entry accepts) and proves the address. A pre-claimable account is taken over (its password, second factor, provider links and sessions go:
 *       whoever registered it may not own the mailbox). An address link opens the account then: verified, no password,
 *       the entry's registration roles; when the address meanwhile belongs to a user at a trusted address, the link
 *       stands for that user. The sign-in itself, with its record, guards and second factor, is
 *       {@code SPONSOR_EMAIL_LINK_SIGN_IN} run right afterwards.</li>
 * </ul>
 * A link carries the path to return to ({@code to}): a path from the site's root within the entry's front end
 * ({@code app-path}), checked before it is mailed and again by the page. Roles granting the administration do not
 * count at an entry with sign-in links, as in a long session ({@link Rbac#withoutAdministration}).
 */
@Configuration
public class EmailLinkProcesses {

    public static final String SEND = "SPONSOR_EMAIL_LINK_SEND";
    public static final String OPEN = "SPONSOR_EMAIL_LINK_OPEN";

    public static final String TEMPLATE = "jabiz.auth.email-link";
    /** The token's purpose and placeholder, in the platform's namespace. */
    public static final String SIGN_IN = MailTemplate.SIGN_IN_TOKEN;
    /** The parameter with the path to return to in the entry's front end. */
    public static final String TO = MailTemplate.RETURN_PARAM;
    /** Longest path to return to. */
    public static final int MAX_TO = 200;
    /** The field of the name an account opened by link at an entry with one "continue" needs (decision D84). */
    public static final String DISPLAY_NAME = "displayName";
    /** The field of the password an account opened by link gets where the entry asks for it (decision D101). */
    public static final String PASSWORD = "password";
    /**
     * A path of this site: starts with one {@code /}, then the characters of a path and its query only (no scheme,
     * host, {@code //} or {@code \}).
     */
    static final Pattern RETURN_PATH = Pattern.compile("/(?![/\\\\])[A-Za-z0-9._~!$&'()*+,;=:@%/?-]*");

    /**
     * Whether {@code to} may be mailed as the path to return to: empty (the front end's root), or a path from the
     * site's root within {@code appPath} whose segments, decoded, are never {@code .} or {@code ..}.
     */
    public static boolean returnPath(String to, String appPath) {
        if (to == null || to.isEmpty()) {
            return true;
        }
        if (to.length() > MAX_TO || !RETURN_PATH.matcher(to).matches()) {
            return false;
        }
        String path = to.split("[?#]", 2)[0];
        String root = appPath.endsWith("/") ? appPath : appPath + "/";
        if (!path.equals(appPath) && !path.startsWith(root)) {
            return false;
        }
        for (String segment : path.split("/")) {
            String decoded;
            try {
                decoded = URLDecoder.decode(segment.replace("+", "%2B"), StandardCharsets.UTF_8);
            } catch (IllegalArgumentException malformed) {
                return false;
            }
            if (decoded.equals(".") || decoded.equals("..") || decoded.contains("/") || decoded.contains("\\")) {
                return false;
            }
        }
        return true;
    }

    /**
     * @param to     the path to return to, checked ({@link #returnPath}); empty for the root
     * @param locale the language of the mail to an address nobody uses ({@code zh}, {@code ja}, {@code en}); optional
     */
    public record SendInput(String entry, String email, String to, String locale) {}

    /**
     * @param displayName the name of the account a link to an address nobody has opens, at an entry with one
     *                    "continue" (decision D84; required there, ignored otherwise)
     * @param locale      that account's language ({@code zh}, {@code ja}, {@code en}); optional
     * @param check       only telling what the link would do: run as a dry run, never requiring the name
     * @param password    that account's password, where the entry asks for one on signing up by link (decision
     *                    D101; required there, ignored otherwise)
     */
    public record OpenInput(@Sensitive String token, String displayName, String locale, boolean check,
        @Sensitive String password) {

        public OpenInput(String token, String displayName, String locale, boolean check) {
            this(token, displayName, locale, check, null);
        }

        public OpenInput(String token) {
            this(token, null, null, false);
        }

        @Override
        public String toString() {
            return "OpenInput[***]";
        }
    }

    /**
     * @param userId  the user the link stands for
     * @param entry   the entry the link was mailed for
     * @param created whether the link opened the account
     * @param joined  whether the link added the entry's registration roles to an account of another entry (D84 item 3)
     * @param email   the link's address, for its holder only (decision D86)
     */
    public record OpenOutput(String userId, String entry, boolean created, boolean joined,
        @Sensitive(returned = true) String email) {

        @Override
        public String toString() {
            return "OpenOutput[userId=" + userId + ", entry=" + entry + ", created=" + created + ", joined=" + joined
                + ", email=***]";
        }
    }

    /**
     * The link: one token, valid {@code jabiz.security.email-link.ttl} (15 minutes) or, when sent, the entry's own
     * {@code email-link-ttl} (decision D96, {@code MailTemplates.tokenValidity}); the entry and the path.
     */
    static MailTemplate template(Duration validity) {
        return MailTemplate.define(TEMPLATE, t -> t.category(MailCategory.TRANSACTIONAL)
            .param(AuthMailTemplates.ENTRY).param(TO).token(SIGN_IN, validity));
    }

    private static final String TO_USER = "to_user";
    private static final String TO_ADDRESS = "to_address";
    private static final String OPENED = "opened";
    private static final String ASSIGNMENTS = "assignments";
    private static final String HELD_ROLES = "held_roles";
    private static final String GRANTS = "grants";
    private static final String CHECK = "check";

    // ---- the request ------------------------------------------------------------------------------------------------

    static ProcessDefinition<SendInput, SignUpProcesses.Done, AccountContext> send(MailTemplate template,
        SignInEntries entries) {
        return ProcessDefinition.define(SEND, 1, SendInput.class, SignUpProcesses.Done.class, AccountContext.class,
            pb -> pb
                .description("Mails a one-time sign-in link to the address, if it may have one.")
                .permissions(SecurityPermissions.SIGN_UP)
                .entryOnly()
                .contextFactory((start, input) -> {
                    AccountContext ctx = new AccountContext(start, input.entry(), input.email(), null,
                        input.locale(), null, null, null);
                    ctx.put(TO, input.to() == null ? "" : input.to());
                    return ctx;
                })
                .outputMapper(ctx -> SignUpProcesses.Done.DONE)
                .step("Find the address", LoadUserByEmail.<AccountContext>into(AccountContext::email,
                    SignUpProcesses.USERS))
                .steps(b -> roleSteps(b, entries))
                .compute("Decide", (metadata, ctx) -> {
                    SignInEntries.Entry entry = entries.find(ctx.entryName()).filter(SignInEntries.Entry::emailLink)
                        .orElse(null);
                    if (entry == null || !returnPath((String) ctx.get(TO), entry.appPath())) {
                        return;
                    }
                    List<EntityInstance> found = ctx.list(SignUpProcesses.USERS);
                    EntityInstance user = ctx.user();
                    if (!found.isEmpty()) {
                        // An address an administrator set and nobody verified gets nothing: its link proves nothing.
                        // Nor does a user the entry would refuse: the link would take over a pre-claimable account
                        // for nothing.
                        if (user != null && Rbac.enabled(user) && SignUpProcesses.trusted(user)
                            && (signsIn(ctx, entry) || joinable(entry))) {
                            ctx.put(TO_USER, user.id());
                        }
                    } else if (entry.selfRegistration()) {
                        ctx.put(TO_ADDRESS, true);
                    }
                })
                .step("Send the link", SendMail.<AccountContext>when(ctx -> ctx.get(TO_USER) != null, template,
                    ctx -> MailRecipient.user(ctx.get(TO_USER)), params()))
                .step("Send the link to the address", SendMail.<AccountContext>when(
                    ctx -> ctx.get(TO_ADDRESS) != null, template,
                    ctx -> MailRecipient.address(ctx.email(), SignUpProcesses.mailLocale(ctx)), params())));
    }

    private static Map<String, Function<AccountContext, ?>> params() {
        return Map.of(AuthMailTemplates.ENTRY, AccountContext::entryName, TO, ctx -> ctx.get(TO));
    }

    /** The roles of the user found and the permissions of those the entry accepts, for {@link #signsIn}. */
    private static void roleSteps(ProcessDefinitionBuilder<?, ?, AccountContext> pb,
        SignInEntries entries) {
        pb.step("Load the role assignments", QueryEntities.<AccountContext>of(SecurityEntities.USER_ROLE_DATASET,
                ctx -> Rbac.assignmentsOf(ctx.user() == null ? null : ctx.user().id()), ASSIGNMENTS))
            .step("Load the roles", QueryEntities.<AccountContext>of(SecurityEntities.ROLE_DATASET,
                ctx -> Rbac.rolesOf(ctx.list(ASSIGNMENTS)), HELD_ROLES))
            .step("Load the permissions", QueryEntities.<AccountContext>of(SecurityEntities.ROLE_PERMISSION_DATASET,
                ctx -> Rbac.permissionsOf(Rbac.acceptedBy(ctx.list(HELD_ROLES),
                    entries.find(ctx.entryName()).orElse(null))), GRANTS));
    }

    /**
     * Whether the user found holds a role in effect that the entry accepts, roles granting the administration aside:
     * the sign-in that follows the link would refuse anyone else ({@code NO_ROLE}).
     */
    private static boolean signsIn(AccountContext ctx, SignInEntries.Entry entry) {
        List<EntityInstance> grants = ctx.list(GRANTS);
        return !Rbac.access(ctx.list(ASSIGNMENTS), Rbac.withoutAdministration(Rbac.acceptedBy(ctx.list(HELD_ROLES),
            entry), grants, entry), grants).roles().isEmpty();
    }

    // ---- the link ---------------------------------------------------------------------------------------------------

    /**
     * The language of an account a link opens (decision D99 item 4): the one the link was asked for in, which its mail
     * went in, whatever browser opens it; the one the opening page names only for a mail recorded without one.
     */
    static String requestedLocale(AccountContext ctx) {
        String mailed = ctx.mailParams().get(MailMessageParams.LOCALE);
        if (PlatformLanguages.isSupported(mailed)) {
            return mailed;
        }
        return PlatformLanguages.isSupported(ctx.locale()) ? ctx.locale() : null;
    }

    static ProcessDefinition<OpenInput, OpenOutput, AccountContext> open(SignInEntries entries) {
        return ProcessDefinition.define(OPEN, 1, OpenInput.class, OpenOutput.class, AccountContext.class, pb -> pb
            .description("Uses a mailed sign-in link: proves the address, and opens the account where it may.")
            .permissions(SecurityPermissions.SIGN_UP)
            .entryOnly()
            .contextFactory((start, input) -> {
                AccountContext ctx = new AccountContext(start, null, null, input.displayName(), input.locale(), null,
                    input.token(), null);
                if (input.check()) {
                    ctx.put(CHECK, true);
                }
                ctx.put(SignUpProcesses.PASSWORD, input.password());
                return ctx;
            })
            .outputMapper(ctx -> ctx.get(OPENED, OpenOutput.class))
            .step("Use the link", MailTokens.<AccountContext>consumeAnyUnused(SIGN_IN, AccountContext::token,
                SignUpProcesses.CONSUMED))
            .step("Read the mail", MailMessageParams.<AccountContext>of(
                ctx -> ctx.consumed() == null ? null : ctx.consumed().messageId(), SignUpProcesses.MAIL_PARAMS))
            // The user the link went to, or (a link to an address) whoever has the address now.
            .step("Load the user", QueryEntities.<AccountContext>of(SecurityEntities.USER_DATASET, ctx -> {
                MailTokens.Consumed consumed = ctx.consumed();
                if (consumed == null) {
                    return SignUpProcesses.byId(null);
                }
                return consumed.userId() != null ? SignUpProcesses.byId(consumed.userId())
                    : LoadUserByEmail.query(consumed.address());
            }, SignUpProcesses.USERS))
            .step("Find the user name", QueryEntities.<AccountContext>of(SecurityEntities.USER_DATASET,
                ctx -> EntityQuery.builder().where(new QueryPredicate.Eq("userName", SignUpProcesses.baseName(
                    ctx.consumed() == null ? "" : ctx.consumed().address()))).limit(1).build(), SignUpProcesses.NAMES))
            .steps(b -> roleSteps(b, entries))
            .step("Find the registration roles", QueryEntities.<AccountContext>of(SecurityEntities.ROLE_DATASET,
                ctx -> SignUpProcesses.rolesNamed(entries.resolve(ctx.entryName()).registrationRoles()),
                SignUpProcesses.ROLES))
            .step("Load the second factor", QueryEntities.<AccountContext>of(SecurityEntities.USER_MFA_DATASET,
                ctx -> ofUser(ctx), SignUpProcesses.MFA))
            .step("Load the provider links", QueryEntities.<AccountContext>of(SecurityEntities.USER_IDENTITY_DATASET,
                ctx -> ofUser(ctx), SignUpProcesses.IDENTITIES))
            .step("Draw a name suffix", SignUpProcesses.on(RandomBytesStep.class), new RandomBytesStep.Metadata(
                SignUpProcesses.RANDOM, SignUpProcesses.SUFFIX_LENGTH))
            // Only where the link opens an account or joins the entry (D66, D84): the mailbox is proven, so the refusal
            // is answered at the link.
            .step("Sign-up guards", SignUpGuardStep.spec(new SignUpGuardStep.Metadata<AccountContext>(
                SignUpAttempt.Path.EMAIL_LINK, AccountContext::entryName,
                ctx -> joins(ctx, entries) ? ctx.user().id() : null,
                ctx -> ctx.consumed().address(), ctx -> true, ctx -> opens(ctx, entries) || joins(ctx, entries))))
            // Only for a link that opens an account at an entry asking for its password (D101), once it has its name:
            // no hashing work for made-up tokens, sign-in links or a refusal. Removes the password from the context.
            .step("Hash the password", SignUpProcesses.on(HashPasswordStep.class), new HashPasswordStep.Metadata(
                SignUpProcesses.PASSWORD, SignUpProcesses.HASH, PASSWORD, false, ctx -> asksPassword(
                    (AccountContext) ctx, entries)))
            .compute("Sign in or open the account", (metadata, ctx) -> opened(ctx, entries))
            .step("End the sessions", SignUpProcesses.on(RevokeSessionsStep.class), new RevokeSessionsStep.Metadata(
                SignUpProcesses.END_SESSIONS, RefreshTokenStore.REASON_CLAIM,
                ctx -> ctx.get(SignUpProcesses.END_SESSIONS) != null && !ctx.hasViolations())));
    }

    private static EntityQuery ofUser(AccountContext ctx) {
        EntityInstance user = ctx.user();
        return Rbac.all(new QueryPredicate.In("userId", user == null ? List.of() : List.of(user.id())), "userId");
    }

    /**
     * Whether the used link opens an account that gets its password now (decision D101): not a dry run, nor a link
     * already refused or still missing the name.
     */
    static boolean asksPassword(AccountContext ctx, SignInEntries entries) {
        return ctx.get(CHECK) == null && !ctx.hasViolations() && ctx.displayName() != null
            && !ctx.displayName().isBlank() && entries.signUpPassword(ctx.entryName()) && opens(ctx, entries);
    }

    /** Whether the used link opens an account: to an address nobody has, at an entry that takes registrations. */
    static boolean opens(AccountContext ctx, SignInEntries entries) {
        MailTokens.Consumed consumed = ctx.consumed();
        return consumed != null && consumed.userId() == null && ctx.list(SignUpProcesses.USERS).isEmpty()
            && entries.find(ctx.entryName()).filter(entry -> entry.emailLink() && entry.selfRegistration())
                .isPresent();
    }

    /**
     * Whether a user the entry would not take yet joins it by link: only where one "continue" both signs in and signs
     * up (decision D84 item 3), which then stands in for the mail an address in use gets on registering.
     */
    private static boolean joinable(SignInEntries.Entry entry) {
        return entry.unifiedSignIn() && entry.selfRegistration();
    }

    /** Whether the used link stands for a user who joins the entry ({@link #joinable}) before signing in. */
    static boolean joins(AccountContext ctx, SignInEntries entries) {
        SignInEntries.Entry entry = entries.find(ctx.entryName()).filter(SignInEntries.Entry::emailLink).orElse(null);
        return ctx.consumed() != null && ctx.user() != null && entry != null && joinable(entry)
            && !signsIn(ctx, entry);
    }

    static void opened(AccountContext ctx, SignInEntries entries) {
        MailTokens.Consumed consumed = ctx.consumed();
        if (consumed == null) {
            // The token step rejected the link already.
            return;
        }
        SignInEntries.Entry entry = entries.find(ctx.entryName()).filter(SignInEntries.Entry::emailLink).orElse(null);
        if (entry == null) {
            invalid(ctx, "the entry no longer signs in by link");
            return;
        }
        EntityInstance user = ctx.user();
        boolean toUser = consumed.userId() != null;
        if (user != null) {
            boolean same = !toUser || consumed.userId().equals(String.valueOf(user.id()));
            if (!same || !Rbac.enabled(user) || !EmailVerification.verified(user.get("email"), consumed.address())
                || !SignUpProcesses.trusted(user)) {
                invalid(ctx, "user or address changed");
                return;
            }
            Map<String, EntityInstance> joining = null;
            if (!signsIn(ctx, entry)) {
                if (!joinable(entry)) {
                    // Checked before anything changes: no takeover for a sign-in that would be refused.
                    invalid(ctx, "the user cannot sign in here");
                    return;
                }
                // The entry's registration roles, as the mail join gives them (D84 item 3): ordinary assignments, so
                // that the four eyes on protected grants apply (D48).
                joining = SignUpProcesses.registrationRoles(ctx, entry);
                if (joining == null) {
                    return;
                }
            }
            Map<String, Object> changed = SignUpProcesses.proof(ctx, user);
            if (SignUpProcesses.preClaimable(user)) {
                // Whoever registered the address may not own the mailbox: the account is the mailbox owner's now.
                ctx.put(SignUpProcesses.LINKED, user);
                SignUpProcesses.claim(ctx);
                changed.put("passwordHash", null);
                changed.put("passwordChangedAt", null);
            }
            if (!SecurityEntities.emailVerified(user) || changed.containsKey("passwordHash")) {
                ctx.changes().update(SecurityEntities.USER, user.id(), user.version(), changed);
            }
            if (joining != null) {
                SignUpProcesses.addRoles(ctx, user, joining);
            }
            ctx.put(OPENED, new OpenOutput(String.valueOf(user.id()), entry.name(), false, joining != null,
                consumed.address()));
            return;
        }
        if (toUser || !entry.selfRegistration() || !ctx.list(SignUpProcesses.USERS).isEmpty()) {
            invalid(ctx, toUser ? "the user is gone" : "the entry takes no registrations, or the address is taken");
            return;
        }
        Map<String, EntityInstance> roles = SignUpProcesses.registrationRoles(ctx, entry);
        if (roles == null) {
            return;
        }
        String displayName = ctx.displayName() == null || ctx.displayName().isBlank() ? null
            : ctx.displayName().strip();
        if (entry.unifiedSignIn() && displayName == null && ctx.get(CHECK) == null) {
            // The account exists only once its owner has finished signing up (D84 item 4); the link stays unused.
            ctx.reject(new Violation(DISPLAY_NAME, PlatformErrorCodes.REQUIRED,
                "Finishing the sign-up needs a display name"));
            return;
        }
        String hash = ctx.get(SignUpProcesses.HASH, String.class);
        if (entries.signUpPassword(entry.name()) && hash == null && ctx.get(CHECK) == null) {
            // Hashed before this step whenever the entry asks for it; never an account without it there (default deny).
            ctx.reject(new Violation(PASSWORD, PlatformErrorCodes.REQUIRED, "Finishing the sign-up needs a password"));
            return;
        }
        String base = SignUpProcesses.baseName(consumed.address());
        Map<String, Object> created = new LinkedHashMap<>();
        created.put("userName", ctx.list(SignUpProcesses.NAMES).isEmpty() ? base
            : SignUpProcesses.suffixed(base, ctx.get(SignUpProcesses.RANDOM, byte[].class)));
        created.put("email", consumed.address());
        // The mailbox is proven: verified at once. Not registeredEmail: never pre-claimable; a password only where the
        // entry asks for one (D101).
        created.put("verifiedEmail", consumed.address());
        created.put("emailVerifiedAt", ctx.opTime());
        created.put("enabled", true);
        if (entry.unifiedSignIn()) {
            created.put("displayName", displayName);
        }
        created.put("locale", requestedLocale(ctx));
        if (hash != null) {
            created.put("passwordHash", hash);
            created.put("passwordChangedAt", ctx.opTime());
        }
        Object userId = ctx.changes().insert(SecurityEntities.USER, created);
        for (EntityInstance role : roles.values()) {
            ctx.changes().insert(SecurityEntities.USER_ROLE, Map.of("userId", userId, "roleId", role.id()));
        }
        ctx.put(OPENED, new OpenOutput(String.valueOf(userId), entry.name(), true, false, consumed.address()));
    }

    private static void invalid(AccountContext ctx, String why) {
        if (!ctx.hasViolations()) {
            ctx.reject(new Violation(null, PlatformErrorCodes.TOKEN_INVALID, "Invalid token (" + why + ")"));
        }
    }

    // ---- beans ------------------------------------------------------------------------------------------------------

    @Bean
    MailTemplate authEmailLinkMail(@Value("${jabiz.security.email-link.ttl:PT15M}") Duration validity) {
        return template(validity);
    }

    @Bean
    ProcessDefinition<SendInput, SignUpProcesses.Done, AccountContext> sponsorEmailLinkSendProcess(
        @Qualifier("authEmailLinkMail") MailTemplate template,
        SignInEntries entries) {
        return send(template, entries);
    }

    @Bean
    ProcessDefinition<OpenInput, OpenOutput, AccountContext> sponsorEmailLinkOpenProcess(SignInEntries entries) {
        return open(entries);
    }
}
