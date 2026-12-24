package com.jabiz.quizbuks.tree;

import com.jabiz.quizbuks.identity.QbAccounts;
import com.jabiz.quizbuks.identity.SponsorStatus;
import com.jabiz.quizbuks.operator.QbOperators;
import com.jabiz.quizbuks.play.QbPlay;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.security.GuardParam;
import com.jabiz.security.SignInLoad;
import com.jabiz.security.SignUpAttempt;
import com.jabiz.security.SignUpDecision;
import com.jabiz.security.SignUpGuard;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.UUID;
import java.util.function.Function;

/**
 * Becoming a Sponsor (F-S2c2b, D7; every path since the requester's decision of 2026-12-13, audit A-04; Q124 replaces
 * the node of a platform map with the gate quiz): an account gets the Sponsor entry's registration role only once it
 * has passed the quiz the controlled parameter {@value QbParams#BECOME_SPONSOR_PUBLICATION} names (the official
 * Sponsor's "怎样成为发起方", the first launch names it). Its attempt that passed is the record ({@code play.SponsorGate}:
 * a passed attempt is never replaced).
 * <ul>
 *   <li>Named: a join (the App's "成为发起方", the Sponsor pages' mailed join, the sign-in link the pass mails, the
 *       join a sign-in at the Sponsor pages offers, platform D104) needs
 *       the quiz passed; a new account (a registration at the Sponsor pages, a mailed sign-in link, an identity
 *       provider, another platform's token) has passed nothing and is refused alike for every address
 *       ({@value #REASON_NEW}: pass it in the App first).</li>
 *   <li>Not named (a system the first launch did not set up: development and tests): the App's join is closed, as
 *       before, and so is the join from the Sponsor sign-in; the other paths are not gated, as before.</li>
 * </ul>
 * An operator's own Sponsor (F-S1: its first lead's account) joins without it: that is how
 * the lead gets the Sponsor role. So does an account whose onboarding is approved (the first launch's other sponsors
 * of an operator, Q119m, written approved without the role): it was reviewed already, and the App's "my sponsor" page
 * offers it the join.
 *
 * <p>Read by the platform before the check (platform decision D80, design 10 §15.18): the user's attempt of the
 * publication the parameter names (one at most: one attempt per person and publication).
 */
@Component
class SponsorApplyGuard implements SignUpGuard {

    static final String SPONSOR_ENTRY = "sponsor";
    static final String DIRECT_OF = "directSponsorOf";
    static final String ONBOARDING = "sponsorOnboarding";
    static final String PASS = "gatePass";
    /** The recorded first pass (one row at most), of whichever publication the gate named then. */
    static final String RECORD = "gatePassRecord";
    /** The refusal's code: its texts are {@code SIGN_UP_REFUSED.reason.<code>} in the three languages. */
    static final String REASON = "qb.certification-required";
    /** The refusal of a new account while the gate is named: it passes the quiz in the App first. */
    static final String REASON_NEW = "qb.sponsor-gate-required";

    private static final String GATE = QbParams.BECOME_SPONSOR_PUBLICATION;
    /** The publication's id from the parameter; a malformed one matches no attempt. */
    private static final Function<Object, Object> PUBLICATION = value -> {
        try {
            return UUID.fromString(value.toString().strip());
        } catch (IllegalArgumentException e) {
            return new UUID(0, 0);
        }
    };

    @Override
    public List<GuardParam> params() {
        return List.of(GuardParam.optional(GATE));
    }

    @Override
    public List<SignInLoad> loads() {
        return List.of(SignInLoad.of(DIRECT_OF, QbOperators.defaultDataset(QbOperators.OPERATOR), "directSponsorId"),
            SignInLoad.of(ONBOARDING, QbAccounts.defaultDataset(QbAccounts.SPONSOR), "userId"),
            SignInLoad.of(RECORD, QbPlay.defaultDataset(QbPlay.SPONSOR_GATE_PASS), "userId"),
            SignInLoad.of(PASS, QbPlay.defaultDataset(QbPlay.ATTEMPT), "userId")
                .whereParam("publicationId", GATE, PUBLICATION));
    }

    @Override
    public SignUpDecision check(SignUpAttempt attempt) {
        if (!SPONSOR_ENTRY.equals(attempt.entry())) {
            return SignUpDecision.ALLOW;
        }
        if (attempt.existingUser() && (!attempt.rows(DIRECT_OF).isEmpty() || attempt.rows(ONBOARDING).stream()
            .anyMatch(row -> SponsorStatus.APPROVED.equals(row.get("reviewStatus"))))) {
            return SignUpDecision.ALLOW;
        }
        Object value = attempt.params().find(GATE, Object.class).orElse(null);
        boolean named = value != null && !value.toString().isBlank();
        if (!named) {
            // Not set up: the App's join stays closed (it would only send people to a quiz nobody can answer), and
            // the Sponsor sign-in offers no join (platform D104): a Taker signing in there is refused as before.
            return attempt.path() == SignUpAttempt.Path.SIGNED_IN_JOIN
                || attempt.path() == SignUpAttempt.Path.SIGN_IN_JOIN ? SignUpDecision.refuse(REASON)
                : SignUpDecision.ALLOW;
        }
        if (!attempt.existingUser()) {
            return SignUpDecision.refuse(REASON_NEW);
        }
        return !attempt.rows(RECORD).isEmpty()
            || attempt.rows(PASS).stream().anyMatch(row -> Boolean.TRUE.equals(row.get("passed")))
            ? SignUpDecision.ALLOW : SignUpDecision.refuse(REASON);
    }
}
