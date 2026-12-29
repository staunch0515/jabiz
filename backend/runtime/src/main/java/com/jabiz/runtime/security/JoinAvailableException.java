package com.jabiz.runtime.security;

import com.jabiz.i18n.PlatformErrorCodes;
import com.jabiz.runtime.AuthenticationFailedException;

import java.time.Instant;

/**
 * A sign-in whose credentials are proven, by a user who lacks the entry's roles and may join it (decision D104):
 * answered 401 {@code JOIN_AVAILABLE}, so that a client that does not know the answer shows it as any refused sign-in,
 * with the {@code challenge} (and {@code challengeExpiresAt}) of {@code POST /api/auth/challenge/join}.
 */
public final class JoinAvailableException extends AuthenticationFailedException {

    private final transient JwtService.Issued challenge;

    JoinAvailableException(JwtService.Issued challenge) {
        super(PlatformErrorCodes.JOIN_AVAILABLE, "The user may join the entry");
        this.challenge = challenge;
    }

    public String challenge() {
        return challenge.token();
    }

    public Instant challengeExpiresAt() {
        return challenge.expiresAt();
    }
}
