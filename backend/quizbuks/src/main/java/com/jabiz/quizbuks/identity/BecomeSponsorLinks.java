package com.jabiz.quizbuks.identity;

import com.jabiz.entity.Violation;
import com.jabiz.mail.MailCategory;
import com.jabiz.mail.MailRecipient;
import com.jabiz.mail.MailTemplate;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.play.BecomeSponsorPass;
import com.jabiz.runtime.mail.SendMail;
import com.jabiz.runtime.process.steps.QueryEntities;

import com.jabiz.runtime.EntityInstance;
import java.time.Duration;
import java.util.List;
import java.util.Map;

/**
 * Q124 (decision 5, board ㉕+h): from the phone to the computer. Who passed the gate quiz of becoming a Sponsor in the
 * App asks for a mail with a one-time sign-in link into the Sponsor pages ({@code /sponsor/}, the entry
 * {@value #ENTRY}, whose email links last 30 minutes), to open on a computer and sign in with the same address. The
 * link's token is drawn when the mail is sent (platform decision D35); the pages and the mail name the site, so that
 * signing in by hand on the computer works as well. The platform's email link signs in only an account that holds the
 * entry's role, so the pass page first joins the Sponsor entry ({@code joinEntry("sponsor")}, the platform's signed-in
 * join, which {@code tree.SponsorApplyGuard} allows after the pass) and then asks for the mail.
 *
 * <p>{@value #SEND} (the App, {@code qb.play}, a verified address): refused (422 {@code QB_SPONSOR_APPLY_GATE}) while the
 * gate is set and the caller has not passed it; a few a person may ask for in ten minutes
 * ({@code jabiz.process.rate-limits}). It writes nothing but the event {@value #REQUESTED_EVENT}; the mail is sent by
 * its consumer {@value #MAIL} ({@code internal()}, as every QuizBuks mail), which skips a request older than the link
 * would last and an account without an address.
 */
public final class BecomeSponsorLinks {

    public static final String SEND = "QB_BECOME_SPONSOR_LINK_SEND";
    public static final String MAIL = "QB_MAIL_BECOME_SPONSOR";
    /** The caller asked for the link: {@code userId}, {@code requestedAt}. */
    public static final String REQUESTED_EVENT = "qb.become-sponsor.link-requested";
    public static final String CONSUMER = "qb.mail-become-sponsor";
    /** The sign-in entry of the Sponsor pages. */
    public static final String ENTRY = "sponsor";
    /** The page the link leads to within the Sponsor pages (the application: terms, company, review). */
    public static final String PAGE = "apply";
    /** As long as the entry's own email links ({@code email-link-ttl}). */
    public static final Duration LINK_VALIDITY = Duration.ofMinutes(30);

    public static final MailTemplate OPEN = MailTemplate.define("qb.become-sponsor.open", t -> t
        .category(MailCategory.TRANSACTIONAL)
        .signInLink(LINK_VALIDITY));

    public record SendInput() {}

    /** @param sent whether a mail is on its way (false: the account has no address) */
    public record SendOutput(boolean sent) {}

    /** @param requestedAt when it was asked for: a request older than the link lasts sends nothing */
    public record MailInput(@jakarta.validation.constraints.NotBlank String userId,
        @jakarta.validation.constraints.NotNull java.time.Instant requestedAt) {}

    static final String INPUT = AccountEditing.INPUT;
    static final String BAN = "becomeSponsorBan";

    private BecomeSponsorLinks() {}

    public static ProcessDefinition<SendInput, SendOutput, ProcessContext> send() {
        return ProcessDefinition.define(SEND, 1, SendInput.class, SendOutput.class, ProcessContext.class, pb -> {
            pb.description("Mails the caller a one-time sign-in link to the Sponsor pages, to open on a computer "
                    + "after passing the gate quiz of becoming a Sponsor.")
                .permissions(QbPermissions.PLAY)
                .requiresVerifiedEmail()
                .contextFactory((start, input) -> {
                    ProcessContext ctx = new ProcessContext(start);
                    ctx.put(INPUT, input);
                    return ctx;
                })
                .outputMapper(ctx -> new SendOutput(AccountEditing.hasAddress(ctx)));
            CallerChecks.refuseBanned(pb);
            BecomeSponsorPass.load(pb, BecomeSponsorLinks::caller, ctx -> true);
            AccountEditing.loadUser(pb, BecomeSponsorLinks::caller);
            // A Sponsor already (board ㉕+g) is mailed the link too: one onboarded before the gate never passed it.
            pb.step("Load the caller's Sponsor account", QueryEntities.<ProcessContext>of(
                QbAccounts.defaultDataset(QbAccounts.SPONSOR), ctx -> AccountEditing.ofUser(caller(ctx)),
                AccountEditing.SPONSORS));
            pb.compute("Passed the gate quiz", (metadata, ctx) -> {
                boolean sponsor = !AccountEditing.list(ctx, AccountEditing.SPONSORS).isEmpty();
                if (!sponsor && BecomeSponsorPass.gated(ctx) && BecomeSponsorPass.passed(ctx) == null) {
                    ctx.reject(new Violation(null, AccountCodes.SPONSOR_APPLY_GATE, "Pass the quiz of becoming a "
                        + "Sponsor first", Map.of()));
                }
            })
                .step("Ask for the mail", com.jabiz.runtime.process.steps.PublishEvent.<ProcessContext>when(
                    ctx -> !ctx.hasViolations() && AccountEditing.hasAddress(ctx), REQUESTED_EVENT,
                    ctx -> Map.of("userId", caller(ctx), "requestedAt", ctx.opTime().toString())));
        });
    }

    /**
     * The link's return path: a site path within the entry's pages, its {@code app-path} (configuration, as the
     * invitation mail's) plus {@value #PAGE}; the platform refuses one outside them.
     */
    public static String returnPath(String appPath) {
        String root = appPath == null || appPath.isBlank() ? "/" : appPath.endsWith("/") ? appPath : appPath + "/";
        return root + PAGE;
    }

    /** @param appPath the Sponsor entry's {@code app-path} ({@code jabiz.security.entries.sponsor.app-path}) */
    public static ProcessDefinition<MailInput, SendOutput, ProcessContext> mail(String appPath) {
        String to = returnPath(appPath);
        return ProcessDefinition.define(MAIL, 1, MailInput.class, SendOutput.class, ProcessContext.class, pb -> {
            pb.description("Sends the sign-in link to the Sponsor pages a Learner who passed the gate quiz asked for.")
                .permissions(QbPermissions.MESSAGING_SYSTEM)
                .internal()
                .contextFactory((start, input) -> {
                    ProcessContext ctx = new ProcessContext(start);
                    ctx.put(INPUT, input);
                    return ctx;
                })
                .outputMapper(ctx -> new SendOutput(sending(ctx)));
            AccountEditing.loadUser(pb, ctx -> ctx.get(INPUT, MailInput.class).userId());
            // The record read again, not the event (identity/CLAUDE.md): still passed, and not banned since.
            BecomeSponsorPass.load(pb, ctx -> ctx.get(INPUT, MailInput.class).userId(), ctx -> true);
            pb.step("Load the ban", com.jabiz.runtime.process.steps.QueryEntities.<ProcessContext>of(
                QbAccounts.defaultDataset(QbAccounts.BAN), ctx -> com.jabiz.query.EntityQuery.builder()
                    .where(new com.jabiz.query.QueryPredicate.In("userId",
                        AccountEditing.uuids(ctx.get(INPUT, MailInput.class).userId()))).limit(1).build(), BAN));
            pb.step("Mail the link", SendMail.<ProcessContext>when(BecomeSponsorLinks::sending, OPEN,
                ctx -> MailRecipient.user(ctx.get(INPUT, MailInput.class).userId()),
                Map.of(MailTemplate.ENTRY_PARAM, ctx -> ENTRY, MailTemplate.RETURN_PARAM, ctx -> to)));
        });
    }

    /** An account with an address, asked for within the link's validity (a later request sends its own). */
    private static boolean sending(ProcessContext ctx) {
        MailInput input = ctx.get(INPUT, MailInput.class);
        List<EntityInstance> bans = ctx.contains(BAN) ? ctx.get(BAN, List.class) : List.of();
        return AccountEditing.hasAddress(ctx) && !input.requestedAt().plus(LINK_VALIDITY).isBefore(ctx.opTime())
            && (!BecomeSponsorPass.gated(ctx) || BecomeSponsorPass.passed(ctx) != null)
            && !BanRules.banned(bans.isEmpty() ? null : bans.getFirst().attributes());
    }

    private static String caller(ProcessContext ctx) {
        return ctx.request().actorId();
    }
}
