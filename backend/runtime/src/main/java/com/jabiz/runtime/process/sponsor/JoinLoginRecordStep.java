package com.jabiz.runtime.process.sponsor;

import com.jabiz.process.ComputeStep;
import com.jabiz.process.NoMetadata;
import com.jabiz.security.LoginAttemptPolicy;
import org.springframework.stereotype.Component;

/** {@link LoginRecordStep} for the sign-in that follows a taken join (decision D104). */
@Component
public class JoinLoginRecordStep implements ComputeStep<NoMetadata, JoinContext> {

    private final LoginAttemptPolicy policy;

    public JoinLoginRecordStep(LoginAttemptPolicy policy) {
        this.policy = policy;
    }

    @Override
    public void compute(NoMetadata metadata, JoinContext ctx) {
        LoginRecordStep.register(policy, ctx);
    }
}
