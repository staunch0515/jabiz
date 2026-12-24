package com.jabiz.runtime.process.sponsor;

import com.jabiz.process.ProcessStart;
import com.jabiz.runtime.EntityInstance;

import java.time.Instant;
import java.util.Optional;

/**
 * Context of {@link SponsorSignInJoinProcess}: the sign-in context of a user named by a join challenge, which goes on
 * as the attempt that offered the join (its factor, and when its second factor was passed).
 */
public class JoinContext extends LoginContext {

    /** The user's login records from the offer on. */
    public static final String KEY_OFFER_RECORDS = "offer_login_records";

    /** No record: the offer is gone (taken, replaced by a later sign-in) or the user can no longer take it. */
    public static final String STALE = MfaContext.STALE;

    private final String userIdArgument;
    private final long offerAttemptNo;
    private volatile boolean secondFactorPassed;
    private volatile Instant mfaAt;
    private volatile String refusal;
    private volatile java.util.List<EntityInstance> joined = java.util.List.of();

    public JoinContext(ProcessStart start, SponsorSignInJoinInput input) {
        super(start, null, null, input.source());
        this.userIdArgument = input.userId();
        this.offerAttemptNo = input.offerAttemptNo();
    }

    public String userIdArgument() {
        return userIdArgument;
    }

    public long offerAttemptNo() {
        return offerAttemptNo;
    }

    /** The login record that offered the join, if loaded. */
    public Optional<EntityInstance> offer() {
        return list(KEY_OFFER_RECORDS).stream()
            .filter(record -> Long.valueOf(offerAttemptNo).equals(asLong(record.get("attemptNo")))).findFirst();
    }

    /** Continues the attempt that offered the join: its factor, and its time if that factor was a second one. */
    void continueOffer(String factor, boolean secondFactor, Instant at) {
        setFactor(factor);
        this.secondFactorPassed = secondFactor;
        this.mfaAt = secondFactor ? at : null;
    }

    /** The offer's second factor counts for this sign-in: it was proven within the challenge's lifetime. */
    @Override
    public boolean secondFactorPassed() {
        return secondFactorPassed;
    }

    /** A join is taken here, never offered again. */
    @Override
    public boolean joinOfferable() {
        return false;
    }

    /** The roles this join gives (written when the process commits). */
    public java.util.List<EntityInstance> joined() {
        return joined;
    }

    void setJoined(java.util.List<EntityInstance> roles) {
        this.joined = java.util.List.copyOf(roles);
    }

    public Instant mfaAt() {
        return mfaAt;
    }

    public void refuse(String refusal) {
        this.refusal = refusal;
    }

    @Override
    protected String refusal() {
        return refusal;
    }

    public SponsorSignInJoinOutput joinOutput() {
        return new SponsorSignInJoinOutput(output(), outcome() == com.jabiz.security.LoginOutcome.SUCCESS ? mfaAt : null);
    }

    static Long asLong(Object value) {
        return value instanceof Number number ? number.longValue() : null;
    }
}
