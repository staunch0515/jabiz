package com.jabiz.runtime.process.sponsor;

import com.jabiz.process.ComputeStep;
import com.jabiz.process.NoMetadata;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.security.Rbac;
import com.jabiz.runtime.security.SecurityEntities;
import com.jabiz.security.LoginAttemptPolicy;
import com.jabiz.security.LoginOutcome;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.Optional;
import java.util.Set;

/**
 * Checks that a join challenge's offer still holds (decision D104): its login record offered the join, no later sign-in
 * has replaced it (or taken it), and the user is still enabled and at a verified address. A locked account is refused.
 * The sign-in then goes on as the offering attempt: with its factor, and its second factor if it passed one.
 */
@Component
public class JoinCheckStep implements ComputeStep<NoMetadata, JoinContext> {

    /** Later outcomes that end an offer: a sign-in that got as far, or further. */
    private static final Set<String> REPLACING = Set.of(LoginOutcome.SUCCESS.name(), LoginOutcome.MFA_REQUIRED.name(),
        LoginOutcome.MFA_ENROLLMENT_REQUIRED.name(), LoginOutcome.JOIN_OFFERED.name());

    private final LoginAttemptPolicy policy;

    public JoinCheckStep(LoginAttemptPolicy policy) {
        this.policy = policy;
    }

    @Override
    public void compute(NoMetadata metadata, JoinContext ctx) {
        Optional<EntityInstance> user = ctx.user();
        Optional<EntityInstance> offer = ctx.offer();
        if (user.isEmpty() || offer.isEmpty()
            || !LoginOutcome.JOIN_OFFERED.name().equals(String.valueOf(offer.get().<Object>get("outcome")))
            || replaced(ctx)) {
            ctx.refuse(JoinContext.STALE);
            return;
        }
        if (policy.isLocked(ctx.latestState(), ctx.opTime())) {
            ctx.setOutcome(LoginOutcome.LOCKED);
            return;
        }
        if (!Rbac.enabled(user.get())) {
            ctx.setOutcome(LoginOutcome.DISABLED);
            return;
        }
        if (!ctx.emailVerified()) {
            // The address changed since the offer: as when signed in, a join needs a verified one (decision D66).
            ctx.refuse(JoinContext.STALE);
            return;
        }
        String factor = String.valueOf(offer.get().<Object>get("factor"));
        boolean secondFactor = SecurityEntities.FACTOR_TOTP.equals(factor)
            || SecurityEntities.FACTOR_RECOVERY_CODE.equals(factor) || SecurityEntities.FACTOR_PASSKEY.equals(factor);
        ctx.continueOffer(factor, secondFactor, instant(offer.get().get("attemptTime")));
        // Provisional: the join and the role check come next.
        ctx.setOutcome(LoginOutcome.SUCCESS);
    }

    private static boolean replaced(JoinContext ctx) {
        return ctx.list(JoinContext.KEY_OFFER_RECORDS).stream()
            .filter(record -> {
                Long attemptNo = JoinContext.asLong(record.get("attemptNo"));
                return attemptNo != null && attemptNo > ctx.offerAttemptNo();
            })
            .anyMatch(record -> REPLACING.contains(String.valueOf(record.<Object>get("outcome"))));
    }

    private static Instant instant(Object value) {
        if (value instanceof Instant instant) {
            return instant;
        }
        if (value instanceof OffsetDateTime time) {
            return time.toInstant();
        }
        return null;
    }
}
