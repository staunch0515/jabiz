package com.jabiz.runtime.process.sponsor;

import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessStart;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.security.Rbac;
import com.jabiz.runtime.security.SecurityEntities;
import com.jabiz.runtime.security.SignInEntries;
import com.jabiz.security.LoginAttemptPolicy;
import com.jabiz.security.LoginOutcome;
import com.jabiz.security.SignInAttempt;

import java.util.List;
import java.util.Optional;

/**
 * Context of the sign-in process. It offers typed access to the values that steps hand over to each other, instead
 * of relying on string keys at every use site.
 */
public class LoginContext extends ProcessContext {

    public static final String KEY_USERS = "users";
    public static final String KEY_LATEST_RECORD = "latest_login_record";
    public static final String KEY_ASSIGNMENTS = "role_assignments";
    public static final String KEY_ROLES = "roles";
    public static final String KEY_ROLE_PERMISSIONS = "role_permissions";
    public static final String KEY_MFA = "mfa";
    /** The user's passkeys, where the entry takes them (decision D71). */
    public static final String KEY_PASSKEYS = "passkeys";
    /** The entry's registration roles, for a user who may be offered to join the entry (decision D104). */
    public static final String KEY_JOIN_ROLES = "join_roles";
    /** That user's second factor and passkeys, read for the offer apart from the sign-in's own. */
    public static final String KEY_JOIN_MFA = "join_mfa";
    public static final String KEY_JOIN_PASSKEYS = "join_passkeys";

    private final String userName;
    private final SignInSource source;
    /** Cleared by the authentication step once checked, so that nothing later can see it. */
    private volatile String password;
    private volatile LoginOutcome outcome;
    private volatile Rbac.Access access;
    private volatile Object loginRecordId;
    private volatile long attemptNo;
    private volatile String factor = SecurityEntities.FACTOR_PASSWORD;
    private volatile Long acceptedMfaStep;
    private volatile SignInEntries.Entry entry;
    private volatile com.jabiz.context.EntryScope scope;
    private volatile boolean joinRefused;

    public LoginContext(ProcessStart start, SponsorSignInInput input) {
        this(start, input.userName(), input.password(), input.source());
    }

    protected LoginContext(ProcessStart start, String userName, String password) {
        this(start, userName, password, SignInSource.NONE);
    }

    protected LoginContext(ProcessStart start, String userName, String password, SignInSource source) {
        super(start);
        this.userName = userName;
        this.password = password;
        this.source = source == null ? SignInSource.NONE : source;
    }

    /**
     * The loaded user's name; the name signed in with while no user is loaded (it may be an e-mail address, decision
     * D36 item 4).
     */
    public String userName() {
        return user().<String>map(u -> u.get("userName")).orElse(userName);
    }

    /** The name (or address) signed in with, as given. */
    public String identifier() {
        return userName;
    }

    /** The submitted password, once: later calls return null. */
    public String takePassword() {
        String taken = password;
        password = null;
        return taken;
    }

    /** The user of that name, if there is one. */
    @SuppressWarnings("unchecked")
    public Optional<EntityInstance> user() {
        List<EntityInstance> users = (List<EntityInstance>) get(KEY_USERS);
        return users == null || users.isEmpty() ? Optional.empty() : Optional.of(users.getFirst());
    }

    public Object userId() {
        return user().map(EntityInstance::id).orElse(null);
    }

    /** Whether the user's current e-mail address is verified (decision D36 implementation note 4). */
    public boolean emailVerified() {
        return user().map(SecurityEntities::emailVerified).orElse(false);
    }

    /** Where the attempt came from: the entry asked for, the client's address and user agent. */
    public SignInSource source() {
        return source;
    }

    /** The entry the attempt is for, once resolved; null before. */
    public SignInEntries.Entry entry() {
        return entry;
    }

    public void setEntry(SignInEntries.Entry entry) {
        this.entry = entry;
    }

    /** The loaded roles the entry accepts: only these count towards permissions, second factor and data period. */
    public List<EntityInstance> acceptedRoles() {
        return Rbac.acceptedBy(list(KEY_ROLES), entry);
    }

    /** Counters of the user's latest login record. */
    @SuppressWarnings("unchecked")
    public LoginAttemptPolicy.State latestState() {
        List<EntityInstance> records = (List<EntityInstance>) get(KEY_LATEST_RECORD);
        return Rbac.state(records == null || records.isEmpty() ? null : records.getFirst());
    }

    /** The last TOTP step accepted before this attempt; -1 for none. */
    @SuppressWarnings("unchecked")
    public long latestMfaStep() {
        List<EntityInstance> records = (List<EntityInstance>) get(KEY_LATEST_RECORD);
        return Rbac.mfaStep(records == null || records.isEmpty() ? null : records.getFirst());
    }

    @SuppressWarnings("unchecked")
    public List<EntityInstance> list(String key) {
        List<EntityInstance> values = (List<EntityInstance>) get(key);
        return values == null ? List.of() : values;
    }

    /** Null while undecided, and for names of no user. */
    public LoginOutcome outcome() {
        return outcome;
    }

    public void setOutcome(LoginOutcome outcome) {
        this.outcome = outcome;
    }

    public Rbac.Access access() {
        return access;
    }

    public void setAccess(Rbac.Access access) {
        this.access = access;
    }

    public void setLoginRecordId(Object loginRecordId) {
        this.loginRecordId = loginRecordId;
    }

    /** Attempt number of the login record this attempt registered. */
    public long attemptNo() {
        return attemptNo;
    }

    public void setAttemptNo(long attemptNo) {
        this.attemptNo = attemptNo;
    }

    /** What the attempt was checked with (docs/design/10-security.md section 9). */
    public String factor() {
        return factor;
    }

    public void setFactor(String factor) {
        this.factor = factor;
    }

    /** The factor as sign-in guards see it. */
    public SignInAttempt.Factor guardFactor() {
        return switch (factor) {
            case SecurityEntities.FACTOR_TOTP -> SignInAttempt.Factor.TOTP;
            case SecurityEntities.FACTOR_RECOVERY_CODE -> SignInAttempt.Factor.RECOVERY_CODE;
            case SecurityEntities.FACTOR_OIDC -> SignInAttempt.Factor.OIDC;
            case SecurityEntities.FACTOR_EMAIL_LINK -> SignInAttempt.Factor.EMAIL_LINK;
            case SecurityEntities.FACTOR_EXTERNAL_TOKEN -> SignInAttempt.Factor.EXTERNAL_TOKEN;
            case SecurityEntities.FACTOR_PASSKEY -> SignInAttempt.Factor.PASSKEY;
            default -> SignInAttempt.Factor.PASSWORD;
        };
    }

    /** The TOTP step this attempt accepted, or null: the record then carries the previous one. */
    public Long acceptedMfaStep() {
        return acceptedMfaStep;
    }

    public void setAcceptedMfaStep(long step) {
        this.acceptedMfaStep = step;
    }

    /** The user's confirmed second factor, if any. */
    public Optional<EntityInstance> confirmedMfa() {
        return list(KEY_MFA).stream().filter(mfa -> Boolean.TRUE.equals(mfa.get("confirmed"))).findFirst();
    }

    /** Whether the user's second factor was taken back by an approved re-enrolment of everyone (decision D78). */
    public boolean reenrollmentRequired() {
        return list(KEY_MFA).stream().anyMatch(mfa -> !Boolean.TRUE.equals(mfa.get("confirmed"))
            && Boolean.TRUE.equals(mfa.get("reenrollRequired")));
    }

    /** The entry's name as the session will carry it. */
    private String entryName() {
        return entry != null ? entry.name() : source.entryOrDefault();
    }

    public SponsorSignInOutput output() {
        String recordId = loginRecordId == null ? null : String.valueOf(loginRecordId);
        if (outcome == LoginOutcome.MFA_REQUIRED || outcome == LoginOutcome.MFA_ENROLLMENT_REQUIRED
            || outcome == LoginOutcome.JOIN_OFFERED) {
            // The next step needs to know whose attempt it continues; roles come only with the second factor (or the
            // join, decision D104).
            return new SponsorSignInOutput(outcome, String.valueOf(user().orElseThrow().id()), null, null, null,
                recordId, attemptNo, null, identityId(), null, null, entryName(), false);
        }
        if (outcome != LoginOutcome.SUCCESS) {
            return new SponsorSignInOutput(outcome == null ? LoginOutcome.BAD_CREDENTIALS : outcome, null, null,
                null, null, recordId, null, refusal(), null, null, null, entryName(), false);
        }
        EntityInstance user = user().orElseThrow();
        return new SponsorSignInOutput(outcome, String.valueOf(user.id()), user.get("tenantId"),
            access.roles().stream().sorted().toList(), access.permissions().stream().sorted().toList(),
            recordId, attemptNo, null, identityId(),
            access.dataPeriod() == null ? null : access.dataPeriod().from(),
            access.dataPeriod() == null ? null : access.dataPeriod().to(), entryName(), emailVerified(),
            scope == null ? null : scope.name(), scope == null ? null : scope.value());
    }

    /** The session's entry scope (decision D64), as the entry's resolver worked it out; null for none. */
    public com.jabiz.context.EntryScope scope() {
        return scope;
    }

    public void setScope(com.jabiz.context.EntryScope scope) {
        this.scope = scope;
    }

    /** The provider account the attempt came through; null for passwords. */
    protected String identityId() {
        return null;
    }

    /** Whether the attempt itself passed a second factor (an identity provider's); false for passwords. */
    public boolean secondFactorPassed() {
        return false;
    }

    /**
     * Whether this attempt may end in an offered join of the entry (decision D104): a password sign-in and its second
     * step; never a step-up or a sign-in through a provider, a mailed link or another platform's token.
     */
    public boolean joinOfferable() {
        return true;
    }

    /** Whether the attempt has proven a second factor: passed one itself, or a code or passkey of the user. */
    public boolean secondFactorProven() {
        return secondFactorPassed() || SecurityEntities.FACTOR_TOTP.equals(factor)
            || SecurityEntities.FACTOR_RECOVERY_CODE.equals(factor) || SecurityEntities.FACTOR_PASSKEY.equals(factor);
    }

    /**
     * Whether the attempt is one a join of the entry may follow (decision D104): the credentials are right, the user
     * holds none of the entry's roles, the entry takes registrations and the user's address is verified (as for
     * joining when signed in, decision D66).
     */
    public boolean joinCandidate() {
        return outcome == LoginOutcome.NO_ROLE && joinOfferable() && entry != null && entry.selfRegistration()
            && !entry.registrationRoles().isEmpty() && emailVerified();
    }

    /** Of the entry's enabled registration roles ({@link #KEY_JOIN_ROLES}), those the user does not hold. */
    public List<EntityInstance> missingJoinRoles() {
        if (entry == null) {
            return List.of();
        }
        java.util.Set<String> held = new java.util.HashSet<>();
        list(KEY_ASSIGNMENTS).forEach(assignment -> held.add(String.valueOf(assignment.<Object>get("roleId"))));
        return list(KEY_JOIN_ROLES).stream().filter(Rbac::enabled)
            .filter(role -> entry.registrationRoles().contains(String.valueOf(role.<Object>get("roleCode"))))
            .filter(role -> !held.contains(String.valueOf(role.id()))).toList();
    }

    /** A sign-up guard refused the join (decision D104): the attempt is refused as without it. */
    public void refuseJoin() {
        this.joinRefused = true;
    }

    public boolean joinRefused() {
        return joinRefused;
    }

    /** Why an attempt left no login record, when the caller answers differently for it; null by default. */
    protected String refusal() {
        return null;
    }
}
