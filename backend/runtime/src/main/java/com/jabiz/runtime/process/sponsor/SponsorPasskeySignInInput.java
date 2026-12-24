package com.jabiz.runtime.process.sponsor;

import com.jabiz.security.Sensitive;

/**
 * A passkey's answer to a challenge the platform handed out and has taken back (decision D71;
 * docs/design/10-security.md section 15.16).
 *
 * @param credentialId the passkey's credential id the answer names (Base64url)
 * @param assertion    the answer, WebAuthn's JSON: single use, kept out of the operation record
 * @param challenge    the challenge it must answer (Base64url)
 * @param expectedUser the user it must be the passkey of (second step, step-up); null at sign-in
 * @param source       the challenge's entry and where the request comes from
 * @param joinOffer    whether a user without the entry's roles may be offered to join it (decision D104): a sign-in
 *                     with the passkey and the second step of a password sign-in; never a step-up or the second step
 *                     of a provider's sign-in
 */
public record SponsorPasskeySignInInput(String credentialId, @Sensitive String assertion, String challenge,
    String expectedUser, SignInSource source, boolean joinOffer) {

    public SponsorPasskeySignInInput {
        source = source == null ? SignInSource.NONE : source;
    }

    public SponsorPasskeySignInInput(String credentialId, String assertion, String challenge, String expectedUser,
        SignInSource source) {
        this(credentialId, assertion, challenge, expectedUser, source, false);
    }

    @Override
    public String toString() {
        return "SponsorPasskeySignInInput[credentialId=" + credentialId + ", expectedUser=" + expectedUser + ", ***]";
    }
}
