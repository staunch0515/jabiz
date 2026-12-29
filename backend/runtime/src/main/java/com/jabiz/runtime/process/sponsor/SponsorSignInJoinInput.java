package com.jabiz.runtime.process.sponsor;

/**
 * Taking an offered join of a sign-in entry (decision D104): the user and the attempt number of the login record that
 * offered it, both from a verified join challenge.
 *
 * @param source the entry of the challenge (never one the request names) and where the request comes from
 */
public record SponsorSignInJoinInput(String userId, long offerAttemptNo, SignInSource source) {

    public SponsorSignInJoinInput {
        source = source == null ? SignInSource.NONE : source;
    }
}
