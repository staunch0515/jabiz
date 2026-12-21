package com.jabiz.runtime.security;

import com.jabiz.context.RequestContext;
import com.fasterxml.jackson.annotation.JsonValue;
import com.jabiz.runtime.check.CheckProblem;
import com.jabiz.runtime.check.PlatformCheck;
import com.jabiz.runtime.storage.StorageAdapterRegistry;
import com.jabiz.runtime.web.JabizWebProperties;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.bind.Bindable;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.boot.context.properties.bind.ConstructorBinding;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.function.Supplier;
import java.util.regex.Pattern;

/**
 * The sign-in entries (docs/design/10-security.md section 15; decision D36 item 1): which roles each front end accepts,
 * whether it lets people register and what they are granted, whether it requires a verified e-mail address, and where
 * its pages live. Configured under {@code jabiz.security.entries.<name>}.
 *
 * <p>The entry {@value RequestContext#DEFAULT_ENTRY} always exists: unconfigured it accepts every role, as before
 * entries existed; configured, as configured. A request without an entry is for it, so the administration needs no
 * change. Each entry may set how long its sessions live, whether they end when idle and where the front end keeps
 * them ({@code .session.*}, decision D43 item 2; the global settings otherwise). The startup check reports every
 * problem of every entry at once; only entries without errors are offered.
 */
@Component
public class SignInEntries implements PlatformCheck {

    static final String PROPERTY = "jabiz.security.entries";

    /** Role code that stands for every role. */
    public static final String ALL_ROLES = "*";

    private static final Pattern NAME = Pattern.compile("[a-z][a-z0-9-]{0,39}");
    private static final Pattern APP_PATH = Pattern.compile("/([A-Za-z0-9._~-]+/?)*");
    private static final Pattern ROLE_CODE = Pattern.compile("[A-Za-z0-9_.:-]{1,100}");

    /** Where a front end keeps the refresh token of an entry's session (decision D43 item 2). */
    public enum Persistence {
        /** In the tab ({@code sessionStorage}): closing it ends the session. The default. */
        TAB,
        /** On the device ({@code localStorage}): the session outlives closing the app. Never the administration's. */
        DEVICE;

        /** As configured and as {@code GET /api/auth/entries/{name}} tells it: {@code tab} or {@code device}. */
        @JsonValue
        public String value() {
            return name().toLowerCase(Locale.ROOT);
        }

        /** The persistence named {@code value} (any case, surrounding blanks ignored); empty for an unknown one. */
        static Optional<Persistence> of(String value) {
            String wanted = value == null ? "" : value.strip().toLowerCase(Locale.ROOT);
            for (Persistence persistence : values()) {
                if (persistence.value().equals(wanted)) {
                    return Optional.of(persistence);
                }
            }
            return Optional.empty();
        }
    }

    /**
     * The sessions of an entry (decision D43 item 2), with the global settings filled in.
     *
     * @param refreshTokenTtl how long a refresh token lives; every refresh starts it afresh (sliding)
     * @param idleTimeout     how long after its access token expires a session can still be refreshed;
     *                        {@link Duration#ZERO} for no idle end (only the lifetime ends it)
     * @param persistence     where the front end keeps the refresh token
     */
    public record Session(Duration refreshTokenTtl, Duration idleTimeout, Persistence persistence) {

        /** The platform's defaults ({@code jabiz.security.refresh-token-ttl}, {@code .session.idle-timeout}). */
        public static final Session DEFAULT = new Session(Duration.ofHours(8), Duration.ofMinutes(15),
            Persistence.TAB);

        public Session {
            Objects.requireNonNull(refreshTokenTtl, "refreshTokenTtl must not be null");
            Objects.requireNonNull(idleTimeout, "idleTimeout must not be null");
            Objects.requireNonNull(persistence, "persistence must not be null");
        }

        /** Whether an idle session ends at all. */
        public boolean idleEnds() {
            return idleTimeout.isPositive();
        }

        /**
         * Whether sessions here are long: kept on the device, or never ended for idleness (decision D43 item 2). Such
         * an entry never accepts every role, and roles granting the platform's administration do not count in its
         * sessions ({@link Rbac#withoutAdministration}).
         */
        public boolean longLived() {
            return persistence == Persistence.DEVICE || !idleEnds();
        }
    }

    /**
     * One entry.
     *
     * @param acceptedRoles        role codes whose holders may sign in here; {@link #ALL_ROLES} for every role
     * @param selfRegistration     whether people may register themselves here (phase 16b-2)
     * @param registrationRoles    the roles a registration grants
     * @param requireVerifiedEmail whether only users with a verified e-mail address may sign in here
     * @param appPath              the root of the entry's frontend, which mailed links lead below (decision D43 item 4)
     * @param session              its sessions: lifetime, idle end and persistence (phase 16m)
     * @param externalToken        the external token provider people sign in with here (decision D59); null: none
     * @param accountDeletion      whether users of this entry may ask for the deletion of their account here, signed
     *                             in or from a mailed link (section 17.5; decision D62)
     * @param reservedRoles        roles of entries with an entry scope (decision D64), which {@value #ALL_ROLES} does not
     *                             include here: their holders work in their scope only
     * @param passkeys             whether users sign in here with their passkeys (decision D71)
     * @param unifiedSignIn        whether signing in and signing up are one "continue" here (section 15.19; decision
     *                             D84): needs {@code emailLink}; no password registration, an address nobody has
     *                             finishes signing up at its link, and a user of another entry joins by link
     */
    public record Entry(String name, Set<String> acceptedRoles, boolean selfRegistration, Set<String> registrationRoles,
        boolean requireVerifiedEmail, String appPath, Session session, boolean emailLink, String externalToken,
        boolean accountDeletion, Set<String> reservedRoles, boolean passkeys, boolean unifiedSignIn) {

        public Entry {
            acceptedRoles = Set.copyOf(acceptedRoles);
            registrationRoles = Set.copyOf(registrationRoles);
            Objects.requireNonNull(session, "session must not be null");
            externalToken = externalToken == null || externalToken.isBlank() ? null : externalToken.trim();
            reservedRoles = reservedRoles == null ? Set.of() : Set.copyOf(reservedRoles);
        }

        /** An entry where signing in and signing up are apart (decision D84). */
        public Entry(String name, Set<String> acceptedRoles, boolean selfRegistration, Set<String> registrationRoles,
            boolean requireVerifiedEmail, String appPath, Session session, boolean emailLink, String externalToken,
            boolean accountDeletion, Set<String> reservedRoles, boolean passkeys) {
            this(name, acceptedRoles, selfRegistration, registrationRoles, requireVerifiedEmail, appPath, session,
                emailLink, externalToken, accountDeletion, reservedRoles, passkeys, false);
        }

        /** An entry without passkeys (decision D71). */
        public Entry(String name, Set<String> acceptedRoles, boolean selfRegistration, Set<String> registrationRoles,
            boolean requireVerifiedEmail, String appPath, Session session, boolean emailLink, String externalToken,
            boolean accountDeletion, Set<String> reservedRoles) {
            this(name, acceptedRoles, selfRegistration, registrationRoles, requireVerifiedEmail, appPath, session,
                emailLink, externalToken, accountDeletion, reservedRoles, false);
        }

        /** An entry whose {@value #ALL_ROLES} includes every role. */
        public Entry(String name, Set<String> acceptedRoles, boolean selfRegistration, Set<String> registrationRoles,
            boolean requireVerifiedEmail, String appPath, Session session, boolean emailLink, String externalToken,
            boolean accountDeletion) {
            this(name, acceptedRoles, selfRegistration, registrationRoles, requireVerifiedEmail, appPath, session,
                emailLink, externalToken, accountDeletion, Set.of());
        }

        /** This entry, its {@value #ALL_ROLES} without {@code roles}. */
        Entry reserving(Set<String> roles) {
            return new Entry(name, acceptedRoles, selfRegistration, registrationRoles, requireVerifiedEmail, appPath,
                session, emailLink, externalToken, accountDeletion, roles, passkeys, unifiedSignIn);
        }

        /** An entry where nobody asks for the deletion of their account. */
        public Entry(String name, Set<String> acceptedRoles, boolean selfRegistration, Set<String> registrationRoles,
            boolean requireVerifiedEmail, String appPath, Session session, boolean emailLink, String externalToken) {
            this(name, acceptedRoles, selfRegistration, registrationRoles, requireVerifiedEmail, appPath, session,
                emailLink, externalToken, false);
        }

        /** An entry without sign-in by an external token (decision D59). */
        public Entry(String name, Set<String> acceptedRoles, boolean selfRegistration, Set<String> registrationRoles,
            boolean requireVerifiedEmail, String appPath, Session session, boolean emailLink) {
            this(name, acceptedRoles, selfRegistration, registrationRoles, requireVerifiedEmail, appPath, session,
                emailLink, null);
        }

        /** An entry without sign-in by e-mail link (decision D54). */
        public Entry(String name, Set<String> acceptedRoles, boolean selfRegistration, Set<String> registrationRoles,
            boolean requireVerifiedEmail, String appPath, Session session) {
            this(name, acceptedRoles, selfRegistration, registrationRoles, requireVerifiedEmail, appPath, session,
                false);
        }

        /** An entry with the platform's default sessions. */
        public Entry(String name, Set<String> acceptedRoles, boolean selfRegistration, Set<String> registrationRoles,
            boolean requireVerifiedEmail, String appPath) {
            this(name, acceptedRoles, selfRegistration, registrationRoles, requireVerifiedEmail, appPath,
                Session.DEFAULT);
        }

        /** Whether holders of the role may sign in through this entry. */
        public boolean accepts(String roleCode) {
            return acceptedRoles.contains(roleCode)
                || acceptedRoles.contains(ALL_ROLES) && !reservedRoles.contains(roleCode);
        }
    }

    /** The global waiting period before a requested deletion is carried out, unconfigured (decision D62 item 2). */
    public static final Duration DEFAULT_ACCOUNT_DELETION_COOLING_OFF = Duration.ofDays(14);

    /** Longest waiting period before a requested deletion is carried out, globally or for an entry (decision D88). */
    public static final Duration MAX_ACCOUNT_DELETION_COOLING_OFF = Duration.ofDays(365);

    static final String COOLING_OFF_PROPERTY = "jabiz.security.account-deletion.cooling-off";

    /** How long a mailed sign-in link holds, unconfigured (decision D54). */
    public static final Duration DEFAULT_EMAIL_LINK_TTL = Duration.ofMinutes(15);

    /** Longest an entry's own mailed sign-in link may hold (decision D96): a link is a password for its lifetime. */
    public static final Duration MAX_ENTRY_EMAIL_LINK_TTL = Duration.ofDays(1);

    static final String EMAIL_LINK_TTL_PROPERTY = "jabiz.security.email-link.ttl";

    /** Longest refresh token lifetime an entry may set (decision D43 item 2). */
    public static final Duration MAX_REFRESH_TOKEN_TTL = Duration.ofDays(90);

    /** An entry as configured; every item optional. */
    public record Config(List<String> acceptedRoles, Boolean selfRegistration, List<String> registrationRoles,
        Boolean requireVerifiedEmail, String appPath, SessionConfig session, Boolean emailLink, String externalToken,
        Boolean accountDeletion, Boolean passkeys, Boolean unifiedSignIn, Duration accountDeletionCoolingOff,
        Duration emailLinkTtl, Boolean signUpPassword) {

        /** Binding takes this one (a second constructor would leave the binder without a choice). */
        @ConstructorBinding
        public Config {
        }

        public Config(List<String> acceptedRoles, Boolean selfRegistration, List<String> registrationRoles,
            Boolean requireVerifiedEmail, String appPath, SessionConfig session, Boolean emailLink,
            String externalToken, Boolean accountDeletion, Boolean passkeys, Boolean unifiedSignIn,
            Duration accountDeletionCoolingOff, Duration emailLinkTtl) {
            this(acceptedRoles, selfRegistration, registrationRoles, requireVerifiedEmail, appPath, session, emailLink,
                externalToken, accountDeletion, passkeys, unifiedSignIn, accountDeletionCoolingOff, emailLinkTtl, null);
        }

        public Config(List<String> acceptedRoles, Boolean selfRegistration, List<String> registrationRoles,
            Boolean requireVerifiedEmail, String appPath, SessionConfig session, Boolean emailLink,
            String externalToken, Boolean accountDeletion, Boolean passkeys, Boolean unifiedSignIn,
            Duration accountDeletionCoolingOff) {
            this(acceptedRoles, selfRegistration, registrationRoles, requireVerifiedEmail, appPath, session, emailLink,
                externalToken, accountDeletion, passkeys, unifiedSignIn, accountDeletionCoolingOff, null);
        }

        public Config(List<String> acceptedRoles, Boolean selfRegistration, List<String> registrationRoles,
            Boolean requireVerifiedEmail, String appPath, SessionConfig session, Boolean emailLink,
            String externalToken, Boolean accountDeletion, Boolean passkeys, Boolean unifiedSignIn) {
            this(acceptedRoles, selfRegistration, registrationRoles, requireVerifiedEmail, appPath, session, emailLink,
                externalToken, accountDeletion, passkeys, unifiedSignIn, null, null);
        }

        public Config(List<String> acceptedRoles, Boolean selfRegistration, List<String> registrationRoles,
            Boolean requireVerifiedEmail, String appPath, SessionConfig session, Boolean emailLink,
            String externalToken, Boolean accountDeletion, Boolean passkeys) {
            this(acceptedRoles, selfRegistration, registrationRoles, requireVerifiedEmail, appPath, session, emailLink,
                externalToken, accountDeletion, passkeys, null);
        }

        public Config(List<String> acceptedRoles, Boolean selfRegistration, List<String> registrationRoles,
            Boolean requireVerifiedEmail, String appPath, SessionConfig session, Boolean emailLink,
            String externalToken, Boolean accountDeletion) {
            this(acceptedRoles, selfRegistration, registrationRoles, requireVerifiedEmail, appPath, session, emailLink,
                externalToken, accountDeletion, null);
        }

        public Config(List<String> acceptedRoles, Boolean selfRegistration, List<String> registrationRoles,
            Boolean requireVerifiedEmail, String appPath, SessionConfig session, Boolean emailLink,
            String externalToken) {
            this(acceptedRoles, selfRegistration, registrationRoles, requireVerifiedEmail, appPath, session, emailLink,
                externalToken, null);
        }

        public Config(List<String> acceptedRoles, Boolean selfRegistration, List<String> registrationRoles,
            Boolean requireVerifiedEmail, String appPath, SessionConfig session, Boolean emailLink) {
            this(acceptedRoles, selfRegistration, registrationRoles, requireVerifiedEmail, appPath, session, emailLink,
                null);
        }
    }

    /**
     * The sessions of an entry as configured ({@code jabiz.security.entries.<name>.session.*}); each item optional,
     * the global setting otherwise.
     *
     * @param idleTimeout {@code 0} for no idle end
     * @param persistence {@code tab} (the default) or {@code device}
     */
    public record SessionConfig(Duration refreshTokenTtl, Duration idleTimeout, String persistence) {}

    private final Map<String, Config> configured;
    private final boolean mailEnabled;
    private final Supplier<Collection<String>> roleCodes;
    private final Session defaults;
    private final Duration coolingOff;
    private final Duration emailLinkTtl;
    private final Map<String, Entry> usable = new LinkedHashMap<>();
    /** The SPAs served, to check the entries' app-paths against; null: not checked. */
    private volatile JabizWebProperties web;

    @Autowired
    public SignInEntries(Environment environment, StorageAdapterRegistry storages) {
        this(Binder.get(environment).bind(PROPERTY, Bindable.mapOf(String.class, Config.class)).orElse(Map.of()),
            environment.getProperty("jabiz.mail.enabled", Boolean.class, false),
            () -> currentRoleCodes(storages, environment.getProperty("jabiz.storage.default-pool-ref", "default")),
            new Session(Binder.get(environment).bind("jabiz.security.refresh-token-ttl", Duration.class)
                .orElse(Session.DEFAULT.refreshTokenTtl()), Binder.get(environment)
                .bind("jabiz.security.session.idle-timeout", Duration.class).orElse(Session.DEFAULT.idleTimeout()),
                Persistence.TAB), Binder.get(environment).bind(COOLING_OFF_PROPERTY, Duration.class)
                .orElse(DEFAULT_ACCOUNT_DELETION_COOLING_OFF), Binder.get(environment)
                .bind(EMAIL_LINK_TTL_PROPERTY, Duration.class).orElse(DEFAULT_EMAIL_LINK_TTL));
    }

    /**
     * With the platform's default sessions.
     *
     * @param roleCodes the role codes that exist, read by the check only (null: not checked)
     */
    SignInEntries(Map<String, Config> configured, boolean mailEnabled, Supplier<Collection<String>> roleCodes) {
        this(configured, mailEnabled, roleCodes, Session.DEFAULT);
    }

    /**
     * @param roleCodes the role codes that exist, read by the check only (null: not checked)
     * @param defaults  the global session settings, for entries (and items) that set none
     */
    SignInEntries(Map<String, Config> configured, boolean mailEnabled, Supplier<Collection<String>> roleCodes,
        Session defaults) {
        this(configured, mailEnabled, roleCodes, defaults, DEFAULT_ACCOUNT_DELETION_COOLING_OFF);
    }

    /**
     * @param coolingOff the global waiting period before a requested deletion is carried out
     *                   ({@value #COOLING_OFF_PROPERTY}), for entries that set none
     */
    SignInEntries(Map<String, Config> configured, boolean mailEnabled, Supplier<Collection<String>> roleCodes,
        Session defaults, Duration coolingOff) {
        this(configured, mailEnabled, roleCodes, defaults, coolingOff, DEFAULT_EMAIL_LINK_TTL);
    }

    /**
     * @param emailLinkTtl the global lifetime of a mailed sign-in link ({@value #EMAIL_LINK_TTL_PROPERTY}), for entries
     *                     that set none
     */
    SignInEntries(Map<String, Config> configured, boolean mailEnabled, Supplier<Collection<String>> roleCodes,
        Session defaults, Duration coolingOff, Duration emailLinkTtl) {
        this.coolingOff = Objects.requireNonNull(coolingOff, "coolingOff must not be null");
        this.emailLinkTtl = Objects.requireNonNull(emailLinkTtl, "emailLinkTtl must not be null");
        this.configured = new TreeMap<>(configured);
        this.mailEnabled = mailEnabled;
        this.roleCodes = roleCodes;
        this.defaults = Objects.requireNonNull(defaults, "defaults must not be null");
        if (!this.configured.containsKey(RequestContext.DEFAULT_ENTRY)) {
            // Unconfigured, the administration accepts every role, as before entries existed.
            usable.put(RequestContext.DEFAULT_ENTRY, new Entry(RequestContext.DEFAULT_ENTRY, Set.of(ALL_ROLES), false,
                Set.of(), false, "/", defaults));
        }
        this.configured.forEach((name, config) -> {
            if (errors(name, config).isEmpty()) {
                usable.put(name, entry(name, config));
            }
        });
    }

    /**
     * Reserves the roles of the entries with an entry scope to them (decision D64): {@value #ALL_ROLES} of every other
     * entry stops including them, so that their holders cannot sign in where no scope limits them. Called once the
     * scoped entries are known; returns why an entry cannot be scoped or reserves badly (for the startup check).
     */
    public List<String> reserveScoped(Set<String> scopedEntries) {
        List<String> problems = new ArrayList<>();
        Set<String> reserved = new java.util.TreeSet<>();
        for (String name : scopedEntries) {
            Entry entry = usable.get(name);
            if (entry == null) {
                continue;
            }
            if (entry.acceptedRoles().contains(ALL_ROLES)) {
                problems.add("entry " + name + " has an entry scope and accepts every role (" + ALL_ROLES
                    + "); list its roles");
                continue;
            }
            reserved.addAll(entry.acceptedRoles());
        }
        for (Map.Entry<String, Entry> other : new ArrayList<>(usable.entrySet())) {
            if (scopedEntries.contains(other.getKey())) {
                continue;
            }
            for (String role : reserved) {
                if (other.getValue().acceptedRoles().contains(role)) {
                    problems.add("role " + role + " is accepted by entry " + other.getKey()
                        + ", which has no entry scope, and by an entry that has one: its holders would work outside "
                        + "their scope there");
                }
            }
            usable.put(other.getKey(), other.getValue().reserving(reserved));
        }
        return problems;
    }

    /** The usable entry of that name; the default entry for none (null or blank, as everywhere entries are named). */
    public Optional<Entry> find(String name) {
        return Optional.ofNullable(usable.get(key(name)));
    }

    /** The entry of that name, or one accepting nobody: an entry that went away refuses (default deny). */
    public Entry resolve(String name) {
        String key = key(name);
        return find(key).orElseGet(() -> new Entry(key, Set.of(), false, Set.of(), true, "/", defaults));
    }

    /**
     * The sessions of the entry of that name (none: the administration's); the global settings for an entry that went
     * away, whose sessions cannot be renewed anyway.
     */
    public Session session(String name) {
        return resolve(name).session();
    }

    /** The global session settings, which entries that set none use. */
    public Session defaults() {
        return defaults;
    }

    /**
     * The waiting period before a deletion asked for at the entry of that name is carried out (decision D88): the
     * entry's own {@code account-deletion-cooling-off}, else the global {@value #COOLING_OFF_PROPERTY}. An entry that
     * does not let users ask (or does not exist) has the global value.
     */
    public Duration accountDeletionCoolingOff(String name) {
        Entry entry = usable.get(key(name));
        Config config = configured.get(key(name));
        if (entry == null || !entry.accountDeletion() || config == null
            || config.accountDeletionCoolingOff() == null) {
            return coolingOff;
        }
        return config.accountDeletionCoolingOff();
    }

    /**
     * The waiting period of a deletion an administrator schedules for a user holding these roles (decision D88): the
     * longest of the global value and those of the entries letting users ask that accept one of the roles, so that the
     * user never gets less time to change their mind than asking at an entry they use.
     */
    public Duration accountDeletionCoolingOffFor(Collection<String> roleCodes) {
        Duration longest = coolingOff;
        for (Entry entry : usable.values()) {
            if (entry.accountDeletion() && roleCodes.stream().anyMatch(entry::accepts)) {
                Duration own = accountDeletionCoolingOff(entry.name());
                if (own.compareTo(longest) > 0) {
                    longest = own;
                }
            }
        }
        return longest;
    }

    /**
     * How long a sign-in link mailed for the entry of that name holds (decision D96): the entry's own
     * {@code email-link-ttl}, else the global {@value #EMAIL_LINK_TTL_PROPERTY}. An entry that does not sign in by link
     * (or does not exist) has the global value.
     */
    public Duration emailLinkTtl(String name) {
        Entry entry = usable.get(key(name));
        Config config = configured.get(key(name));
        if (entry == null || !entry.emailLink() || config == null || config.emailLinkTtl() == null) {
            return emailLinkTtl;
        }
        return config.emailLinkTtl();
    }

    /**
     * Whether an account a link opens at the entry of that name gets its password at once (decision D101): its
     * {@code sign-up-password}, on an entry with one "continue" (the only one whose link has a last step to ask in).
     */
    public boolean signUpPassword(String name) {
        Entry entry = usable.get(key(name));
        Config config = configured.get(key(name));
        return entry != null && entry.unifiedSignIn() && config != null
            && Boolean.TRUE.equals(config.signUpPassword());
    }

    /** The global lifetime of a mailed sign-in link ({@value #EMAIL_LINK_TTL_PROPERTY}). */
    public Duration emailLinkTtl() {
        return emailLinkTtl;
    }

    /** The global waiting period ({@value #COOLING_OFF_PROPERTY}). */
    public Duration accountDeletionCoolingOff() {
        return coolingOff;
    }

    /** A requested entry's name: none (null or blank) is the administration's. */
    private static String key(String name) {
        return name == null || name.isBlank() ? RequestContext.DEFAULT_ENTRY : name;
    }

    public List<Entry> all() {
        return List.copyOf(usable.values());
    }

    @Override
    public List<CheckProblem> check() {
        List<CheckProblem> problems = new ArrayList<>();
        Set<String> referenced = new TreeSet<>();
        configured.forEach((name, config) -> {
            String location = PROPERTY + "." + name;
            errors(name, config).forEach(error -> problems.add(CheckProblem.error(SessionChecks.CATEGORY, location,
                error)));
            Entry entry = entry(name, config);
            if (entry.selfRegistration() && !mailEnabled) {
                problems.add(CheckProblem.warning(SessionChecks.CATEGORY, location, "self-registration is on, but "
                    + "jabiz.mail.enabled is not: registered users cannot verify their address"));
            }
            if (config != null && config.accountDeletionCoolingOff() != null && !entry.accountDeletion()) {
                // Only a warning (decision D88): an application sets its entry's period once and turns the deletion
                // on per deployment, so the period waits, unused, where the deletion is off.
                problems.add(CheckProblem.warning(SessionChecks.CATEGORY, location, "account-deletion-cooling-off is "
                    + "set, but account-deletion is not on: the period applies once it is"));
            }
            if (config != null && config.emailLinkTtl() != null && !entry.emailLink()) {
                problems.add(CheckProblem.warning(SessionChecks.CATEGORY, location, "email-link-ttl is set, but "
                    + "email-link is not on: the lifetime applies once it is"));
            }
            if (entry.unifiedSignIn() && !entry.selfRegistration()) {
                problems.add(CheckProblem.warning(SessionChecks.CATEGORY, location, "unified-sign-in is on, but "
                    + "self-registration is not: an address nobody has gets nothing"));
            }
            entry.acceptedRoles().stream().filter(role -> !ALL_ROLES.equals(role)).forEach(referenced::add);
            referenced.addAll(entry.registrationRoles());
        });
        problems.addAll(administrationProblems());
        problems.addAll(appPathProblems());
        coolingOffError(coolingOff).ifPresent(error -> problems.add(CheckProblem.error(SessionChecks.CATEGORY,
            COOLING_OFF_PROPERTY, error)));
        if (!referenced.isEmpty() && roleCodes != null) {
            try {
                Set<String> existing = new java.util.HashSet<>(roleCodes.get());
                referenced.stream().filter(role -> !existing.contains(role)).forEach(role -> problems.add(
                    CheckProblem.warning(SessionChecks.CATEGORY, PROPERTY, "role " + role + " does not exist (yet)")));
            } catch (RuntimeException e) {
                problems.add(CheckProblem.warning(SessionChecks.CATEGORY, PROPERTY,
                    "the role codes could not be checked: " + e.getMessage()));
            }
        }
        return problems;
    }

    /** The SPAs this application serves, whose prefixes the entries' app-paths should lie under (decision D43). */
    @Autowired(required = false)
    void spas(JabizWebProperties web) {
        this.web = web;
    }

    /**
     * An entry's {@code app-path} is the root of its frontend (decision D43 item 4): mailed links lead below it. It
     * should lie under an SPA served here, and under the SPA declaring the entry when one does
     * ({@code jabiz.web.spa[i].entry}); otherwise the links lead nowhere, or into another frontend (warnings).
     */
    private List<CheckProblem> appPathProblems() {
        JabizWebProperties served = web;
        List<CheckProblem> problems = new ArrayList<>();
        if (served == null) {
            return problems;
        }
        for (Entry entry : usable.values()) {
            String location = PROPERTY + "." + entry.name() + ".app-path";
            List<JabizWebProperties.Spa> own = served.spa().stream()
                .filter(spa -> entry.name().equals(spa.entry()) && spa.path() != null).toList();
            Optional<JabizWebProperties.Spa> owner = served.spaFor(entry.appPath());
            if (!own.isEmpty() && (owner.isEmpty() || !own.contains(owner.get()))) {
                problems.add(CheckProblem.warning(SessionChecks.CATEGORY, location, "'" + entry.appPath()
                    + "' is not under the SPA of entry " + entry.name() + " (" + String.join(", ", own.stream()
                    .map(JabizWebProperties.Spa::base).toList()) + "): its mailed links would open another frontend"));
            } else if (own.isEmpty() && owner.isEmpty()) {
                problems.add(CheckProblem.warning(SessionChecks.CATEGORY, location, "'" + entry.appPath()
                    + "' is under none of the SPAs served (jabiz.web.spa): its mailed links would lead nowhere"));
            }
        }
        return problems;
    }

    /**
     * Registered users must not reach the administration (docs/design/10-security.md section 15.7): while any entry
     * lets people register, the administration's entry may neither accept every role (as unconfigured, it does) nor
     * any role a registration grants; and it never lets people register itself.
     */
    private List<CheckProblem> administrationProblems() {
        List<CheckProblem> problems = new ArrayList<>();
        Config adminConfig = configured.get(RequestContext.DEFAULT_ENTRY);
        Entry admin = adminConfig == null ? usable.get(RequestContext.DEFAULT_ENTRY)
            : entry(RequestContext.DEFAULT_ENTRY, adminConfig);
        String location = PROPERTY + "." + RequestContext.DEFAULT_ENTRY + ".accepted-roles";
        if (admin.selfRegistration()) {
            // Whoever registers there (or names no entry) would get into the administration itself.
            problems.add(CheckProblem.error(SessionChecks.CATEGORY, PROPERTY + "." + RequestContext.DEFAULT_ENTRY
                + ".self-registration", "the administration entry cannot allow self-registration"));
        }
        configured.forEach((name, config) -> {
            Entry entry = entry(name, config);
            if (!entry.selfRegistration() || RequestContext.DEFAULT_ENTRY.equals(name)) {
                return;
            }
            if (admin.acceptedRoles().contains(ALL_ROLES)) {
                problems.add(CheckProblem.error(SessionChecks.CATEGORY, location, "the administration accepts every "
                    + "role while entry " + name + " lets people register: registered users could sign in to it; "
                    + "list the administration's roles"));
                return;
            }
            entry.registrationRoles().stream().filter(admin::accepts).sorted().forEach(role -> problems.add(
                CheckProblem.error(SessionChecks.CATEGORY, location, "the administration accepts " + role
                    + ", which entry " + name + " grants to whoever registers")));
        });
        return problems;
    }

    private List<String> errors(String name, Config config) {
        List<String> errors = new ArrayList<>();
        if (name == null || !NAME.matcher(name).matches()) {
            errors.add("the name must be a lower-case letter followed by up to 39 lower-case letters, digits or "
                + "hyphens");
        }
        Entry entry = entry(name, config);
        if (entry.acceptedRoles().isEmpty()) {
            errors.add("accepted-roles is empty: nobody could sign in");
        }
        for (String role : union(entry.acceptedRoles(), entry.registrationRoles())) {
            if (!ALL_ROLES.equals(role) && !ROLE_CODE.matcher(role).matches()) {
                errors.add("'" + role + "' is not a role code");
            }
        }
        if (entry.registrationRoles().contains(ALL_ROLES)) {
            errors.add("registration-roles cannot be " + ALL_ROLES);
        }
        entry.registrationRoles().stream().filter(role -> !ALL_ROLES.equals(role) && !entry.accepts(role)).sorted()
            .forEach(role -> errors.add("registration role " + role + " is not among accepted-roles: registered "
                + "users could not sign in here"));
        if (entry.selfRegistration() && entry.registrationRoles().isEmpty()) {
            errors.add("self-registration is on, but registration-roles is empty");
        }
        // Signing in by a mailed link proves only the mailbox (decision D54): never for the administration, nor for an
        // entry taking every role.
        if (entry.emailLink() && (RequestContext.DEFAULT_ENTRY.equals(name)
            || entry.acceptedRoles().contains(ALL_ROLES))) {
            errors.add("email-link cannot be on for the administration entry or an entry accepting every role");
        }
        // One "continue" sends a link (decision D84): nothing without signing in by link.
        if (entry.unifiedSignIn() && !entry.emailLink()) {
            errors.add("unified-sign-in needs email-link: its \"continue\" mails a link");
        }
        // The password is asked in the last step of signing up by link (decision D101), which only one "continue" has.
        if (config != null && Boolean.TRUE.equals(config.signUpPassword()) && !entry.unifiedSignIn()) {
            errors.add("sign-up-password needs unified-sign-in: only its links finish signing up in a step of their "
                + "own");
        }
        // The administration's users leave through an administrator (SEC_USER_DELETION_SCHEDULE), never on their own
        // (decision D62 item 1): not at the administration, nor at an entry taking every role.
        if (entry.accountDeletion() && (RequestContext.DEFAULT_ENTRY.equals(name)
            || entry.acceptedRoles().contains(ALL_ROLES))) {
            errors.add("account-deletion cannot be on for the administration entry or an entry accepting every role");
        }
        // Another platform's word for a person (decision D59): never for the administration nor every role; and its
        // users have no address, so they could never pass a verified-address requirement.
        if (entry.externalToken() != null) {
            if (RequestContext.DEFAULT_ENTRY.equals(name) || entry.acceptedRoles().contains(ALL_ROLES)) {
                errors.add("external-token cannot be set for the administration entry or an entry accepting every "
                    + "role");
            }
            if (entry.requireVerifiedEmail()) {
                errors.add("external-token users have no e-mail address: require-verified-email cannot be on");
            }
        }
        if (entry.appPath() == null || !APP_PATH.matcher(entry.appPath()).matches()
            || List.of(entry.appPath().split("/")).stream().anyMatch(s -> s.equals(".") || s.equals(".."))) {
            errors.add("app-path must be an absolute path such as /portal/ (letters, digits, . _ ~ -), not '"
                + entry.appPath() + "'");
        }
        errors.addAll(sessionErrors(name, config == null ? null : config.session(), entry.session()));
        Duration ownCoolingOff = config == null ? null : config.accountDeletionCoolingOff();
        if (ownCoolingOff != null) {
            coolingOffError(ownCoolingOff).ifPresent(error -> errors.add("account-deletion-cooling-off " + error));
        }
        Duration ownLinkTtl = config == null ? null : config.emailLinkTtl();
        if (ownLinkTtl != null && (!ownLinkTtl.isPositive() || ownLinkTtl.compareTo(MAX_ENTRY_EMAIL_LINK_TTL) > 0)) {
            errors.add("email-link-ttl must be positive and at most " + MAX_ENTRY_EMAIL_LINK_TTL.toHours()
                + " hours, not " + ownLinkTtl);
        }
        if (entry.session().longLived() && entry.acceptedRoles().contains(ALL_ROLES)) {
            // Long sessions are for the application's own front ends (decision D43 item 2), never every role.
            errors.add("accepted-roles cannot be " + ALL_ROLES + " for an entry with long sessions (persistence device "
                + "or idle-timeout 0): list its roles");
        }
        return errors;
    }

    /** Why a waiting period is not one: not positive, or longer than {@link #MAX_ACCOUNT_DELETION_COOLING_OFF}. */
    private static Optional<String> coolingOffError(Duration period) {
        if (!period.isPositive() || period.compareTo(MAX_ACCOUNT_DELETION_COOLING_OFF) > 0) {
            return Optional.of("must be positive and at most " + MAX_ACCOUNT_DELETION_COOLING_OFF.toDays()
                + " days, not " + period);
        }
        return Optional.empty();
    }

    /**
     * The session settings (decision D43 item 2): a lifetime that is positive and at most
     * {@link #MAX_REFRESH_TOKEN_TTL}, an idle timeout that is not negative, a known persistence, and never
     * {@code device} for the administration (a long session in a shared browser is a long session of an administrator).
     */
    private static List<String> sessionErrors(String name, SessionConfig configured, Session session) {
        List<String> errors = new ArrayList<>();
        // The bound is the entry's own: the global setting (which the administration has always used) stays as it is.
        boolean ownTtl = configured != null && configured.refreshTokenTtl() != null;
        if (!session.refreshTokenTtl().isPositive()
            || (ownTtl && session.refreshTokenTtl().compareTo(MAX_REFRESH_TOKEN_TTL) > 0)) {
            errors.add("session.refresh-token-ttl must be positive and at most " + MAX_REFRESH_TOKEN_TTL.toDays()
                + " days, not " + session.refreshTokenTtl());
        }
        if (session.idleTimeout().isNegative()) {
            errors.add("session.idle-timeout must not be negative (0: no idle end), not " + session.idleTimeout());
        }
        if (configured != null && configured.persistence() != null
            && Persistence.of(configured.persistence()).isEmpty()) {
            errors.add("session.persistence must be tab or device, not '" + configured.persistence() + "'");
        }
        if (RequestContext.DEFAULT_ENTRY.equals(name) && session.persistence() == Persistence.DEVICE) {
            errors.add("session.persistence cannot be device for the administration entry: its sessions stay in the "
                + "tab");
        }
        if (RequestContext.DEFAULT_ENTRY.equals(name) && !session.idleEnds() && !session.idleTimeout().isNegative()) {
            // The administration's idle lock (decision D28 item 5) stays.
            errors.add("session.idle-timeout cannot be 0 for the administration entry: its sessions end when idle");
        }
        return errors;
    }

    private Entry entry(String name, Config config) {
        Config c = config == null ? new Config(null, null, null, null, null, null, null, null, null, null, null, null, null) : config;
        SessionConfig s = c.session() == null ? new SessionConfig(null, null, null) : c.session();
        Session session = new Session(s.refreshTokenTtl() == null ? defaults.refreshTokenTtl() : s.refreshTokenTtl(),
            s.idleTimeout() == null ? defaults.idleTimeout() : s.idleTimeout(),
            Persistence.of(s.persistence()).orElse(Persistence.TAB));
        return new Entry(name, trimmed(c.acceptedRoles()), Boolean.TRUE.equals(c.selfRegistration()),
            trimmed(c.registrationRoles()), Boolean.TRUE.equals(c.requireVerifiedEmail()),
            c.appPath() == null ? "/" : c.appPath().trim(), session, Boolean.TRUE.equals(c.emailLink()),
            c.externalToken(), Boolean.TRUE.equals(c.accountDeletion()), Set.of(), Boolean.TRUE.equals(c.passkeys()),
            Boolean.TRUE.equals(c.unifiedSignIn()));
    }

    private static Set<String> trimmed(List<String> values) {
        Set<String> result = new LinkedHashSet<>();
        if (values != null) {
            values.stream().filter(v -> v != null && !v.isBlank()).map(String::trim).forEach(result::add);
        }
        return result;
    }

    private static Set<String> union(Set<String> a, Set<String> b) {
        Set<String> all = new TreeSet<>(a);
        all.addAll(b);
        return all;
    }

    /** The role codes of the roles in their current version (startup only: blocks). */
    private static Collection<String> currentRoleCodes(StorageAdapterRegistry storages, String poolRef) {
        return storages.getEngine(poolRef).select("""
                SELECT role_code FROM (SELECT DISTINCT ON (role_id) role_code, is_deleted FROM sec_role_version
                    ORDER BY role_id, effect_start_time DESC, version_no DESC) latest WHERE NOT is_deleted""",
                Map.of())
            .map(row -> String.valueOf(row.get("role_code")))
            .collectList()
            .block(Duration.ofSeconds(30));
    }
}
