package com.jabiz.runtime.process.sponsor;

import java.time.Instant;

/**
 * The sign-in that follows a taken join (decision D104), and when its second factor was passed: at the attempt that
 * offered the join, or null when the offer followed the password alone.
 */
public record SponsorSignInJoinOutput(SponsorSignInOutput signIn, Instant mfaAt) {}
