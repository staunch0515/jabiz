package com.jabiz.quizbuks.invitation;

import com.jabiz.mail.MailCategory;
import com.jabiz.mail.MailTemplate;
import com.jabiz.push.PushTemplate;

import java.time.Duration;

/**
 * The invitation mail (Q25; platform decision D55): one per address, to an address that need not be a user's, with a
 * one-time sign-in link to the publication's page in the app ({@code signInLink}: the platform issues the token when
 * the mail is sent and signs the invitee in at the entry {@code app}, verifying the address) and the platform's
 * address-level unsubscribe link. Its texts are the messages {@code mail.qb.invitation.*}.
 */
public final class InvitationMails {

    /** How long the mailed link signs in: the mail may wait in an inbox for a while. */
    public static final Duration LINK_VALIDITY = Duration.ofDays(30);

    public static final MailTemplate INVITATION = MailTemplate.define("qb.invitation", t -> t
        .category(MailCategory.NOTIFICATION).entries("app")
        .param("company", "publicationName", "quizTitle", "maxReward", "endAt", "lang")
        .signInLink(LINK_VALIDITY)
            .sample("company", "Sample Co.")
            .sample("publicationName", "Spring quiz")
            .sample("quizTitle", "Spring quiz")
            .sample("maxReward", "100")
            .sample("endAt", "2026-01-31")
            .sample("lang", "en"));

    /**
     * T2 (board ㉚ 邀请): the push beside the mail, to the account whose verified address is the invited one (the
     * mail goes to that address already, so the Sponsor learns nothing more). Without parameters, leading to the
     * publication; off until the Taker turns it on, as board ㉚ draws it (D90). To the app only.
     */
    public static final PushTemplate INVITATION_PUSH = PushTemplate.define("qb.invitation", t -> t.entries("app").offByDefault());

    private InvitationMails() {}
}
