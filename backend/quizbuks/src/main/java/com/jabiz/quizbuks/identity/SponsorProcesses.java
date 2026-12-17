package com.jabiz.quizbuks.identity;

import com.jabiz.entity.Violation;
import com.jabiz.event.DomainEvent;
import com.jabiz.mail.MailRecipient;
import com.jabiz.param.ParamValues;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.page.QbSponsorPages;
import com.jabiz.quizbuks.play.BecomeSponsorPass;
import com.jabiz.quizbuks.messaging.ConsentChecks;
import com.jabiz.quizbuks.messaging.QbLegal;
import com.jabiz.quizbuks.operator.OperatorCodes;
import com.jabiz.quizbuks.operator.OperatorProcesses;
import com.jabiz.quizbuks.operator.QbOperators;
import com.jabiz.quizbuks.prospect.QbProspects;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.quizbuks.setup.ReviewCodes;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.approval.ApprovalCase;
import com.jabiz.runtime.approval.ApprovalEntities;
import com.jabiz.runtime.approval.ApprovalOutcome;
import com.jabiz.runtime.approval.ApprovalProcesses;
import com.jabiz.runtime.approval.RequireApproval;
import com.jabiz.runtime.approval.WithdrawApproval;
import com.jabiz.runtime.mail.SendMail;
import com.jabiz.runtime.process.steps.HoldLock;
import com.jabiz.runtime.process.steps.LoadParams;
import com.jabiz.runtime.process.steps.QueryEntities;
import com.jabiz.runtime.process.steps.CallProcess;
import com.jabiz.runtime.process.steps.SaveChanges;
import com.jabiz.runtime.file.FileProcesses;
import com.jabiz.runtime.task.CloseTasks;
import com.jabiz.runtime.task.CreateTask;
import com.jabiz.runtime.task.TaskSpec;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.time.ZoneId;
import com.jabiz.quizbuks.content.ai.AiUserKeys;
import com.jabiz.quizbuks.content.ai.CompanyNameJobs;

import static com.jabiz.quizbuks.identity.AccountEditing.INPUT;
import static com.jabiz.quizbuks.identity.AccountEditing.OUTPUT;
import static com.jabiz.quizbuks.identity.AccountEditing.PROFILES;
import static com.jabiz.quizbuks.identity.AccountEditing.SPONSORS;
import static com.jabiz.quizbuks.identity.AccountEditing.first;

/**
 * A sponsor's onboarding and profile (M-01, M-03, P-09; docs/quizbuks/plans/Q2-accounts.md, D-Q2-3):
 * <ul>
 *   <li>{@code QB_SPONSOR_APPLY}: the name, company, introduction and avatar, with the terms accepted, go to review;
 *       approved at once when the review switch is on or the same content was approved before. Applying again while
 *       pending replaces the request (the platform supersedes the old one); after a rejection it closes the
 *       "submit again" task;</li>
 *   <li>{@code QB_SPONSOR_PROFILE_SAVE}: an approved sponsor changes their name at once; a change of the company,
 *       the introduction or the avatar waits for the operator's review beside the approved values (Q119k, board S33;
 *       replaces Q2-4), and saving the approved values again withdraws it;</li>
 *   <li>{@code QB_SPONSOR_APPROVAL_RESULT}: run for the approval events, as the system: approves or rejects the
 *       onboarding whose own request was decided, mails the sponsor and, after a rejection, gives them a task; or
 *       puts in or sends back an approved sponsor's change (Q119k), without mail or task.</li>
 * </ul>
 * The caller is the sponsor (the input names nobody); every write needs a verified address (D-Q2-1) and takes the
 * account's lock first (D-Q2-10).
 */
public final class SponsorProcesses {

    public static final String APPLY = "QB_SPONSOR_APPLY";
    public static final String PROFILE_SAVE = "QB_SPONSOR_PROFILE_SAVE";
    public static final String APPROVAL_RESULT = "QB_SPONSOR_APPROVAL_RESULT";
    /** Three languages, package 2: the AI's name of the company goes onto the onboarding (internal). */
    public static final String COMPANY_NAME_FILL = "QB_SPONSOR_COMPANY_NAME_FILL";
    static final String AI_JOB = "companyNameJob";

    static final String NEW_ID = "newOnboardingId";
    static final String PARAMS = "params";
    static final String CASE = "case";
    static final String APPROVAL = "approval";
    static final String VALUES = "values";
    static final String APPROVED_NOW = "approvedNow";
    static final String REJECTED_NOW = "rejectedNow";
    static final String FIRST = "first";
    static final String FOUND = "found";
    static final String REQUEST = "request";
    static final String DECISIONS = "decisions";
    static final String KEY = "onboardingId";
    static final String OLD_AVATAR = "oldAvatar";
    /** Q119k: a proposed avatar that was never approved and that this save or decision leaves unused. */
    static final String OLD_PROPOSED_AVATAR = "oldProposedAvatar";
    /** Q119k: the pending change goes: the approved values were saved again. */
    static final String WITHDRAW = "withdrawChange";
    static final String ASSIGNMENT = "assignment";
    static final String DEFAULT_OPERATOR = "defaultOperator";
    static final String TRIAL = "trial";
    /** Q119h: the operator whose own Sponsor the caller is (F-S1), if any: such a Sponsor needs no gate. */
    static final String DIRECT_OF = "directSponsorOf";
    /** Q119h: the caller's application draft, deleted once applied. */
    static final String DRAFT = "applicationDraft";
    /** Q124: the platform's operator a pass whose code's operator stopped was given to (they are told). */
    static final String FELL_BACK = "pushFellBack";

    /**
     * @param displayName  the sponsor's name (their profile's)
     * @param intro        Markdown, one language
     * @param avatar       a file of the policy {@code qb.sponsor-avatar} the caller uploaded; none to have none
     * @param acceptTerms  must be true: the terms are accepted with every application
     * @param baseRevision the onboarding's revision the caller edited; when given and no longer current, 422
     * @param termsVersionNo   the version of the sponsors' terms the page showed; while a version is in effect it must
     *                         be that one (Q7b, D-Q7-5)
     * @param privacyVersionNo the version of the privacy policy the page showed, likewise
     */
    /**
     * @param trialKey the prospecting trial that brought the sponsor (Q48e-1, the sign-up link's {@code ?src=}), if the
     *                 console kept one: a first application goes to the operator that prospected the business
     */
    public record ApplyInput(@NotNull String displayName, @NotNull String company, String intro, UUID avatar,
        Boolean acceptTerms, Long baseRevision, Integer termsVersionNo, Integer privacyVersionNo,
        @Size(max = 64) String trialKey, Map<String, Map<String, String>> introTranslations,
        List<String> introConfirmed, @Size(max = QbSponsorPages.WEBSITE_LENGTH) String website, String language,
        Map<String, CompanyNames.Given> companyNames, Boolean companyUntranslated) {

        /** An application of the name in one language (before the three languages, boards S5bi). */
        public ApplyInput(String displayName, String company, String intro, UUID avatar, Boolean acceptTerms,
            Long baseRevision, Integer termsVersionNo, Integer privacyVersionNo, String trialKey,
            Map<String, Map<String, String>> introTranslations, List<String> introConfirmed, String website,
            String language) {
            this(displayName, company, intro, avatar, acceptTerms, baseRevision, termsVersionNo, privacyVersionNo,
                trialKey, introTranslations, introConfirmed, website, language, null, null);
        }

        /** An application without a website or a main language (before Q119h). */
        public ApplyInput(String displayName, String company, String intro, UUID avatar, Boolean acceptTerms,
            Long baseRevision, Integer termsVersionNo, Integer privacyVersionNo, String trialKey,
            Map<String, Map<String, String>> introTranslations, List<String> introConfirmed) {
            this(displayName, company, intro, avatar, acceptTerms, baseRevision, termsVersionNo, privacyVersionNo,
                trialKey, introTranslations, introConfirmed, null, null);
        }

        /** An application with its introduction in one language (before Q73c). */
        public ApplyInput(String displayName, String company, String intro, UUID avatar, Boolean acceptTerms,
            Long baseRevision, Integer termsVersionNo, Integer privacyVersionNo, String trialKey) {
            this(displayName, company, intro, avatar, acceptTerms, baseRevision, termsVersionNo, privacyVersionNo,
                trialKey, null, null, null, null);
        }

        /** The versions the page showed, by kind of text. */
        Map<String, Integer> shown() {
            Map<String, Integer> shown = new HashMap<>();
            shown.put(QbLegal.TERMS_SPONSOR, termsVersionNo);
            shown.put(QbLegal.PRIVACY, privacyVersionNo);
            return shown;
        }
    }

    /**
     * @param companyNames        the company in the other languages as the page shows them (S33i), by language; none
     *                            keeps them as stored
     * @param companyUntranslated "名字不翻译"; none keeps it as stored
     */
    public record ProfileInput(@NotNull String displayName, @NotNull String company, String intro, UUID avatar,
        Long baseRevision, Map<String, Map<String, String>> introTranslations, List<String> introConfirmed,
        Map<String, CompanyNames.Given> companyNames, Boolean companyUntranslated) {

        public ProfileInput(String displayName, String company, String intro, UUID avatar, Long baseRevision,
            Map<String, Map<String, String>> introTranslations, List<String> introConfirmed) {
            this(displayName, company, intro, avatar, baseRevision, introTranslations, introConfirmed, null, null);
        }

        public ProfileInput(String displayName, String company, String intro, UUID avatar, Long baseRevision) {
            this(displayName, company, intro, avatar, baseRevision, null, null, null, null);
        }
    }

    /** The introduction's field among its translations (Q73c). */
    public static final String INTRO = "intro";

    /**
     * Q73c: the introduction's translations after a save (optional; one out of date refused with the save's other
     * problems), as stored; null for none.
     */
    static String introTranslations(ProcessContext ctx, EntityInstance sponsor, String intro,
        Map<String, Map<String, String>> given, List<String> confirmed) {
        return storedIntroTranslations(ctx, sponsor == null ? null : (Object) sponsor.get("introTranslations"),
            intro, given, confirmed);
    }

    /** As above, merged with the translations given as stored (Q119k: a pending change's, when there is one). */
    static String storedIntroTranslations(ProcessContext ctx, Object storedTranslations, String intro,
        Map<String, Map<String, String>> given, List<String> confirmed) {
        Map<String, String> sources = new LinkedHashMap<>();
        sources.put(INTRO, intro);
        Map<String, Map<String, com.jabiz.quizbuks.publishing.PublicationLanguages.Text>> stored =
            com.jabiz.quizbuks.publishing.PublicationLanguages.parse(storedTranslations);
        List<String> languages = new java.util.ArrayList<>(given == null ? stored.keySet() : given.keySet());
        var merged = com.jabiz.quizbuks.content.TextTranslations.merge(given, stored, sources, languages, confirmed);
        com.jabiz.quizbuks.content.TextTranslations.problems(languages, languages, given == null ? null
            : given, merged, sources, Map.of(INTRO, AccountLimits.INTRO_LENGTH), false).forEach(ctx::reject);
        return com.jabiz.quizbuks.publishing.PublicationLanguages.toJson(merged);
    }


    /**
     * @param approval the approval outcome when the process asked for one ({@code PENDING}, {@code APPROVED},
     *                 {@code NOT_REQUIRED})
     */
    public record SponsorOutput(String userId, UUID onboardingId, String reviewStatus, long revision,
        String approval, String approvalRequestId) {}

    /**
     * Input of {@code QB_SPONSOR_APPROVAL_RESULT}, from an approval event of any subject.
     *
     * @param requestId the request decided: only the onboarding's own request (its {@code approvalRequestId}) counts
     */
    public record ApprovalResultInput(@NotBlank String subject, @NotBlank String entityId, @NotBlank String status,
        String requestId, String preparerId, String contentHash, String reason) {}

    // ---- apply -----------------------------------------------------------------------------------------------------

    public static ProcessDefinition<ApplyInput, SponsorOutput, ProcessContext> apply(AiUserKeys userKeys,
        ZoneId zone) {
        return ProcessDefinition.define(APPLY, 1, ApplyInput.class, SponsorOutput.class, ProcessContext.class, pb -> {
            pb.description("Applies for sponsor onboarding: name, company, introduction and avatar, with the terms "
                    + "accepted; reviewed unless reviews are switched off.")
                .permissions(QbPermissions.SPONSOR_ME)
                .requiresVerifiedEmail()
                .contextFactory((start, input) -> {
                    ProcessContext ctx = AccountEditing.start(start, input, start.request().actorId());
                    // The key of the onboarding if this is the first application: its review needs it beforehand.
                    ctx.put(NEW_ID, start.ids().assign(QbAccounts.SPONSOR, new HashMap<>()));
                    return ctx;
                })
                .outputMapper(ctx -> ctx.get(OUTPUT, SponsorOutput.class));
            AccountEditing.lock(pb);
            // Q59c: the assignment after the account (nothing takes them the other way round).
            pb.step("Lock the sponsor's assignment", HoldLock.<ProcessContext>exclusive(
                ctx -> QbOperators.assignmentLockName(AccountEditing.userId(ctx))));
            CallerChecks.refuseBanned(pb);
            SponsorSearch.loadWithOnboarding(pb);
            AccountEditing.loadOfUser(pb, "Load the profile", QbAccounts.PROFILE, PROFILES);
            pb.step("Load the assignment and the operator of new sponsors", QueryEntities.<ProcessContext>all(
                QueryEntities.query(QbOperators.defaultDataset(QbOperators.ASSIGNMENT), ctx -> EntityQuery.builder()
                    .where(new QueryPredicate.In("userId", List.of(AccountEditing.userId(ctx)))).limit(1).build(),
                    ASSIGNMENT),
                QueryEntities.query(QbOperators.defaultDataset(QbOperators.OPERATOR), ctx -> EntityQuery.builder()
                    .where(new QueryPredicate.Eq("defaultForNew", true)).limit(1).build(), DEFAULT_OPERATOR),
                // Q119h: the operator whose own Sponsor the caller is (its lead needs no gate, as at joining), and
                // the draft the application replaces.
                QueryEntities.query(QbOperators.defaultDataset(QbOperators.OPERATOR), ctx -> EntityQuery.builder()
                    .where(new QueryPredicate.In("directSponsorId", List.of(AccountEditing.userId(ctx)))).limit(1)
                    .build(), DIRECT_OF),
                QueryEntities.query(SponsorDrafts.DEFAULT_DATASET,
                    ctx -> AccountEditing.ofUser(AccountEditing.userId(ctx)), DRAFT)));
            // Q124 (replaces Q119h's node): applying needs the gate quiz passed, the publication the controlled
            // parameter names; no parameter, no gate. The pass also carries the push code that decides the operator.
            BecomeSponsorPass.load(pb, AccountEditing::userId, ctx -> true);
            // Q48e-1: the trial that brought the sponsor, read again under its lock (after the assignment's, as the
            // claim takes them), for a first application only.
            pb.step("Find the trial that brought them", QueryEntities.<ProcessContext>of(
                    QbProspects.defaultDataset(QbProspects.PROSPECT), ctx -> trialQuery(ctx, null), TRIAL))
                .step("Lock the trial", HoldLock.<ProcessContext>exclusive(
                    ctx -> first(ctx, TRIAL) == null ? null : QbProspects.prospectLockName(first(ctx, TRIAL).id())))
                .step("Read the trial again", QueryEntities.<ProcessContext>of(
                    QbProspects.defaultDataset(QbProspects.PROSPECT), ctx -> trialQuery(ctx, first(ctx, TRIAL)), TRIAL));
            AccountEditing.loadFile(pb, ctx -> ctx.get(INPUT, ApplyInput.class).avatar());
            pb.step("Load the review switch", LoadParams.<ProcessContext>of(ProcessContext::opTime, PARAMS,
                QbParams.REVIEW_SPONSOR_AUTO));
            AccountEditing.loadUser(pb, AccountEditing::userId);
            ConsentChecks.load(pb, "Load the terms in effect", QbLegal.SPONSOR_KINDS, AccountEditing::userId);
            pb.compute("Check the application", (metadata, ctx) -> checkApplication(ctx));
            pb.step("Ask for a review", RequireApproval.<ProcessContext>when(ctx -> ctx.contains(CASE),
                SponsorApprovals.SUBJECT, ctx -> ctx.get(CASE, ApprovalCase.class), APPROVAL));
            pb.compute("Apply", (metadata, ctx) -> applied(ctx));
            CompanyNameJobs.start(pb, userKeys, zone);
            pb.step("Close the request to submit again", CloseTasks.<ProcessContext>done(
                ctx -> QbAccounts.taskSource(AccountEditing.userId(ctx))));
            releaseOldAvatar(pb);
            approvedMail(pb);
            // Q124 (decision 3): the operator of the push code they passed by stopped taking Sponsors before they
            // applied, so the platform's looks after them: they are told, as when an operator changes.
            pb.step("Tell them of the platform's operator", com.jabiz.runtime.process.steps.PublishEvent
                .<ProcessContext>when(ctx -> ctx.contains(FELL_BACK) && !ctx.hasViolations(),
                    OperatorProcesses.OPERATOR_CHANGED_EVENT, ctx -> Map.of("userId", AccountEditing.userId(ctx),
                        "operatorId", ctx.get(FELL_BACK, String.class))));
        });
    }

    private static boolean autoApprove(ProcessContext ctx) {
        return Boolean.TRUE.equals(ctx.get(PARAMS, ParamValues.class).get(QbParams.REVIEW_SPONSOR_AUTO,
            Boolean.class));
    }

    static void checkApplication(ProcessContext ctx) {
        ApplyInput input = ctx.get(INPUT, ApplyInput.class);
        EntityInstance sponsor = first(ctx, SPONSORS);
        if (sponsor != null && SponsorStatus.APPROVED.equals(sponsor.get("reviewStatus"))) {
            ctx.reject(new Violation(null, AccountCodes.SPONSOR_ALREADY_APPROVED, "The onboarding is approved "
                + "already; change the profile instead", Map.of()));
            return;
        }
        if (!Boolean.TRUE.equals(input.acceptTerms())) {
            ctx.reject(new Violation("acceptTerms", AccountCodes.SPONSOR_TERMS_REQUIRED, "Accept the terms to "
                + "apply", Map.of()));
        }
        // Applying accepts the sponsors' terms and the privacy policy in effect (Q7b): the versions the page showed must
        // be those, and are recorded; the application is the server's check of consent for onboarding (Q7-2).
        List<ConsentChecks.State> consents = Boolean.TRUE.equals(input.acceptTerms())
            ? ConsentChecks.accepted(ctx, input.shown()) : List.of();
        AccountEditing.current(ctx, sponsor, input.baseRevision(), AccountCodes.SPONSOR_CHANGED);
        AccountEditing.requireOwnFile(ctx, AccountEditing.userId(ctx), "avatar", input.avatar(),
            sponsor == null ? null : sponsor.get("avatar"));
        String introTranslations = introTranslations(ctx, sponsor, blankToNull(input.intro()),
            input.introTranslations(), input.introConfirmed());
        // Three languages, package 2 (board S5bi): the name is written in the main language; the AI fills the others.
        String companyLanguage = CompanyNames.language(blankToNull(input.language()),
            sponsor == null ? null : sponsor.get("language"));
        boolean untranslated = Boolean.TRUE.equals(input.companyUntranslated());
        CompanyNames.problems(companyLanguage, input.companyNames(), AccountLimits.COMPANY_LENGTH)
            .forEach(ctx::reject);
        Map<String, CompanyNames.Row> storedNames = sponsor == null || !companyLanguage.equals(CompanyNames.language(
            sponsor.get("companyLanguage"), sponsor.get("language"))) ? Map.of()
            : CompanyNames.parse(sponsor.get("companyTranslations"));
        CompanyNames.Merged names = CompanyNames.merge(input.company(), companyLanguage, untranslated,
            input.companyNames(), storedNames);
        CompanyNames.Stored storedAs = new CompanyNames.Stored(companyLanguage, CompanyNames.toJson(names.rows()),
            untranslated);
        if (first(ctx, DIRECT_OF) == null && BecomeSponsorPass.gated(ctx) && BecomeSponsorPass.passed(ctx) == null) {
            ctx.reject(new Violation(null, AccountCodes.SPONSOR_APPLY_GATE, "Pass the quiz of becoming a Sponsor "
                + "before applying", Map.of()));
        }
        if (ctx.hasViolations()) {
            return;
        }
        Object id = sponsor == null ? ctx.get(NEW_ID) : sponsor.id();
        // The time of the first acceptance stays (Q2 review 6) and the version accepted is part of the content (Q7b):
        // the same application under the same terms is the same content, so it finds the same request (pending)
        // rather than replacing it.
        Instant accepted = sponsor == null ? null : AccountEditing.instant(sponsor.get("termsAcceptedAt"));
        Instant terms = accepted != null ? accepted : ctx.opTime();
        ConsentChecks.record(ctx, AccountEditing.userId(ctx), consents, QbLegal.SOURCE_ONBOARDING);
        ConsentChecks.State sponsorTerms = ConsentChecks.states(ctx).get(QbLegal.TERMS_SPONSOR);
        Integer termsVersionNo = sponsorTerms == null ? null : sponsorTerms.currentVersionNo();
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("contactName", input.displayName());
        values.put("company", input.company());
        values.put("intro", blankToNull(input.intro()));
        values.put("introTranslations", introTranslations);
        values.put("avatar", input.avatar());
        values.put("website", blankToNull(input.website()));
        values.put("language", blankToNull(input.language()));
        values.put("companyLanguage", storedAs.language());
        values.put("companyTranslations", storedAs.translations());
        values.put("companyUntranslated", untranslated);
        values.put("termsAcceptedAt", terms);
        values.put("termsVersionNo", termsVersionNo == null ? null : BigDecimal.valueOf(termsVersionNo));
        values.put("submittedAt", ctx.opTime());
        values.put("rejectReason", null);
        values.put("rejectedAt", null);
        ctx.put(VALUES, values);
        oldAvatar(ctx, sponsor, input.avatar());
        ApprovalCase review = ApprovalCase.of(id, SponsorApprovals.facts(autoApprove(ctx)), SponsorApprovals.content(
            input.displayName(), input.company(), blankToNull(input.intro()), input.avatar(), terms, termsVersionNo,
            introTranslations, blankToNull(input.website()), blankToNull(input.language()), storedAs))
            .reference(reference(input.company()));
        ctx.put(CompanyNameJobs.WANTED, new CompanyNameJobs.Wanted(AccountEditing.userId(ctx), String.valueOf(id),
            input.company(), companyLanguage, names.toFill()));
        // Q59c-2, F-S1: the review is the operator's who looks after the sponsor (for a first application, the one
        // this process assigns them to). Every sponsor has one.
        String operator = operatorOf(ctx);
        if (operator == null) {
            ctx.reject(new Violation(null, OperatorCodes.DEFAULT_MISSING, "No operator takes new sponsors",
                Map.of()));
            return;
        }
        ctx.put(CASE, review.scope(QbOperators.SCOPE, operator));
    }

    @SuppressWarnings("unchecked")
    static void applied(ProcessContext ctx) {
        if (!ctx.contains(APPROVAL)) {
            return;
        }
        ApplyInput input = ctx.get(INPUT, ApplyInput.class);
        ApprovalOutcome approval = ctx.get(APPROVAL, ApprovalOutcome.class);
        Map<String, Object> values = new LinkedHashMap<>((Map<String, Object>) ctx.get(VALUES));
        switch (approval.status()) {
            case PENDING -> {
                values.put("reviewStatus", SponsorStatus.PENDING);
                values.put("approvalRequestId", approval.requestId());
            }
            case NOT_REQUIRED -> {
                // No rule asked for a review. Unless the switch says so, the rule is missing or off: refuse rather
                // than let a sponsor in unreviewed (platform gap 9 of the plan).
                if (!autoApprove(ctx)) {
                    ctx.reject(new Violation(null, ReviewCodes.REVIEW_NOT_CONFIGURED, "Sponsors need a review, but "
                        + "no review rule is in effect", Map.of("rule", SponsorApprovals.RULE)));
                    return;
                }
                approve(ctx, values, null);
            }
            case APPROVED -> approve(ctx, values, approval.requestId());
            default -> throw new IllegalStateException("Unknown approval outcome " + approval.status());
        }
        // The profile shows the name too; the last writer wins there (the onboarding keeps the approved one).
        String userId = AccountEditing.userId(ctx);
        AccountEditing.writeName(ctx, first(ctx, PROFILES), userId, input.displayName());
        write(ctx, first(ctx, SPONSORS), values, approval.status().name());
        assignOnFirstApplication(ctx, userId);
        SponsorDrafts.delete(ctx, DRAFT);
    }

    /**
     * The trial named by the input, for a first application of a sponsor of no operator: none otherwise. Read again by
     * its id once locked ({@code found}).
     */
    static EntityQuery trialQuery(ProcessContext ctx, EntityInstance found) {
        // Q124: the trial the pass carries (kept with the attempt on the server); the input's only from pages of
        // before (removed with the page's change, 124c).
        String key = BecomeSponsorPass.trialKey(ctx) != null ? BecomeSponsorPass.trialKey(ctx)
            : ctx.get(INPUT, ApplyInput.class).trialKey();
        List<Object> values = new java.util.ArrayList<>();
        boolean first = first(ctx, SPONSORS) == null && first(ctx, ASSIGNMENT) == null;
        if (found != null) {
            values.add(String.valueOf(found.id()));
        } else if (first && key != null && !key.isBlank()) {
            values.add(key.strip());
        }
        return EntityQuery.builder().where(new QueryPredicate.In(found == null ? "trialKey" : "prospectId", values))
            .limit(1).build();
    }

    /**
     * Q48e-1: the trial a first application goes by: one that went out, of an operator (not headquarters'), that no
     * other sponsor claimed. The key is random and mailed to the business only, so it is the evidence, as for
     * {@code QB_PROSPECT_CLAIM}.
     */
    static EntityInstance trial(ProcessContext ctx) {
        EntityInstance trial = first(ctx, TRIAL);
        if (trial == null || !QbProspects.SENT.equals(trial.get("status"))) {
            return null;
        }
        Object converted = trial.get("convertedUserId");
        return converted == null || AccountEditing.userId(ctx).equals(String.valueOf(converted)) ? trial : null;
    }

    /**
     * The operator the sponsor is (or this first application makes them) looked after by (F-S1): their assignment's;
     * for a first application, the operator that prospected the business (Q48e-1), else the one that takes new
     * sponsors. Null only when no operator takes new sponsors (the installation is not finished).
     */
    static String operatorOf(ProcessContext ctx) {
        EntityInstance assignment = first(ctx, ASSIGNMENT);
        if (assignment != null) {
            return String.valueOf((Object) assignment.get("operatorId"));
        }
        // Q124: whoever's push code the pass came by (never the person's choice); a code whose operator no longer
        // takes Sponsors sends them to the platform's (and they are told, assignOnFirstApplication).
        EntityInstance pushed = BecomeSponsorPass.runningOperator(ctx);
        if (pushed != null) {
            return String.valueOf(pushed.id());
        }
        EntityInstance trial = BecomeSponsorPass.fellBack(ctx) ? null : trial(ctx);
        if (trial != null) {
            return String.valueOf((Object) trial.get("owner"));
        }
        EntityInstance operator = first(ctx, DEFAULT_OPERATOR);
        return operator != null ? String.valueOf(operator.id()) : null;
    }

    /**
     * F-S1: a sponsor without an operator gets one with their application: the operator that prospected them, else
     * the one that takes new sponsors (not by language any more). A prospecting claim made afterwards replaces the
     * latter.
     */
    static void assignOnFirstApplication(ProcessContext ctx, String userId) {
        if (first(ctx, ASSIGNMENT) != null) {
            return;
        }
        EntityInstance trial = BecomeSponsorPass.fellBack(ctx) ? null : trial(ctx);
        EntityInstance pushed = BecomeSponsorPass.runningOperator(ctx);
        if (pushed != null) {
            assignByPushCode(ctx, userId, pushed, trial);
            return;
        }
        if (trial != null) {
            assignToProspecting(ctx, userId, trial);
            return;
        }
        EntityInstance operator = first(ctx, DEFAULT_OPERATOR);
        boolean fellBack = BecomeSponsorPass.fellBack(ctx);
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("userId", userId);
        values.put("operatorId", String.valueOf(operator.id()));
        values.put("assignedAt", ctx.opTime());
        values.put("assignedBy", fellBack ? QbOperators.BY_PUSH_FALLBACK : QbOperators.BY_DEFAULT);
        values.put("reason", fellBack ? "The operator of push code " + BecomeSponsorPass.code(ctx)
            + " no longer takes Sponsors" : "Applied on their own");
        values.put("fixed", false);
        ctx.changes().insert(QbOperators.ASSIGNMENT, values);
        if (fellBack) {
            ctx.put(FELL_BACK, String.valueOf(operator.id()));
        }
    }

    /**
     * Q124: the operator whose push code the pass came by takes the new Sponsor ({@code push:<code>}, which the
     * operator's page counts); a trial of the same operator is marked converted by them, as a prospecting assignment
     * would (a trial of another operator is left alone: the code wins).
     */
    static void assignByPushCode(ProcessContext ctx, String userId, EntityInstance operator, EntityInstance trial) {
        String operatorId = String.valueOf(operator.id());
        if (trial != null && operatorId.equals(String.valueOf((Object) trial.get("owner")))
            && trial.get("convertedUserId") == null) {
            ctx.changes().update(QbProspects.PROSPECT, trial.id(), trial.version(), Map.of("convertedUserId", userId,
                "convertedAt", ctx.opTime(), "revision",
                BigDecimal.valueOf(AccountEditing.number(trial.get("revision")) + 1)));
        }
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("userId", userId);
        values.put("operatorId", operatorId);
        values.put("assignedAt", ctx.opTime());
        values.put("assignedBy", QbOperators.BY_PUSH_PREFIX + BecomeSponsorPass.code(ctx));
        values.put("reason", "Passed the gate quiz by the operator's push code");
        values.put("fixed", false);
        ctx.changes().insert(QbOperators.ASSIGNMENT, values);
    }

    /**
     * Q48e-1: a first application that came by an operator's trial goes to that operator, as {@code QB_PROSPECT_CLAIM}
     * would assign it afterwards (the same values), and the trial is marked converted by this sponsor.
     */
    static void assignToProspecting(ProcessContext ctx, String userId, EntityInstance trial) {
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("userId", userId);
        values.put("operatorId", String.valueOf((Object) trial.get("owner")));
        values.put("assignedAt", ctx.opTime());
        values.put("assignedBy", "prospect:" + trial.id());
        values.put("reason", "AI prospecting: " + trial.get("domain"));
        values.put("fixed", false);
        ctx.changes().insert(QbOperators.ASSIGNMENT, values);
        if (trial.get("convertedUserId") == null) {
            ctx.changes().update(QbProspects.PROSPECT, trial.id(), trial.version(), Map.of("convertedUserId", userId,
                "convertedAt", ctx.opTime(), "revision",
                BigDecimal.valueOf(AccountEditing.number(trial.get("revision")) + 1)));
        }
    }

    /** Notes the avatar the onboarding had, when this write replaces or removes it. */
    private static void oldAvatar(ProcessContext ctx, EntityInstance sponsor, UUID given) {
        Object stored = sponsor == null ? null : sponsor.get("avatar");
        if (stored != null && !AccountEditing.same(stored, given)) {
            ctx.put(OLD_AVATAR, AccountEditing.uuid(stored));
        }
    }

    /**
     * Releases a replaced avatar (review S3; root CLAUDE.md, files): the reference is cleared and saved first, then the
     * platform deletes the file, which it refuses while anything still refers to it.
     */
    private static <I, O> void releaseOldAvatar(com.jabiz.process.ProcessDefinitionBuilder<I, O, ProcessContext> pb) {
        pb.step("Save", SaveChanges.now())
            .step("Release the old avatar", CallProcess.<ProcessContext>when(
                ctx -> !ctx.hasViolations() && ctx.contains(OLD_AVATAR), FileProcesses.DELETE, 1,
                ctx -> new FileProcesses.DeleteInput(ctx.get(OLD_AVATAR, UUID.class)), null))
            .step("Release the unused proposed avatar", CallProcess.<ProcessContext>when(
                ctx -> !ctx.hasViolations() && ctx.contains(OLD_PROPOSED_AVATAR), FileProcesses.DELETE, 1,
                ctx -> new FileProcesses.DeleteInput(ctx.get(OLD_PROPOSED_AVATAR, UUID.class)), null));
    }

    private static void approve(ProcessContext ctx, Map<String, Object> values, String requestId) {
        values.put("reviewStatus", SponsorStatus.APPROVED);
        values.put("approvalRequestId", requestId);
        values.put("approvedAt", ctx.opTime());
        values.put("rejectReason", null);
        values.put("rejectedAt", null);
        ctx.put(APPROVED_NOW, true);
    }

    /** A value as the onboarding holds it after the write: written now, else as it was. */
    private static Object current(Map<String, Object> next, EntityInstance sponsor, String field) {
        return next.containsKey(field) || sponsor == null ? next.get(field) : sponsor.get(field);
    }

    /** Writes the onboarding's next version (a new one with the key allocated beforehand); puts the output. */
    private static void write(ProcessContext ctx, EntityInstance sponsor, Map<String, Object> values, String approval) {
        write(ctx, sponsor, values, approval, true);
    }

    /**
     * Writes the onboarding. {@code advance} is false only for the AI's names of the company waiting for the review:
     * they are not the Sponsor's edit, so a page read before them (its {@code baseRevision}) still saves, its rows
     * merged with them as any save's are ({@link CompanyNames#merge}); the operator's review is asked again all the
     * same.
     */
    private static void write(ProcessContext ctx, EntityInstance sponsor, Map<String, Object> values, String approval,
        boolean advance) {
        String userId = AccountEditing.userId(ctx);
        long revision = sponsor == null ? 1 : AccountEditing.number(sponsor.get("revision")) + (advance ? 1 : 0);
        Map<String, Object> next = new LinkedHashMap<>(values);
        next.put("revision", BigDecimal.valueOf(revision));
        next.put("editedAt", ctx.opTime());
        UUID id;
        if (sponsor == null && SponsorStatus.APPROVED.equals(next.get("reviewStatus"))) {
            // A first application approved at once: its lifecycle starts pending (see QbAccounts.SPONSOR_ENTITY).
            Map<String, Object> pending = new LinkedHashMap<>(next);
            pending.put(KEY, ctx.get(NEW_ID));
            pending.put("userId", userId);
            pending.put("reviewStatus", SponsorStatus.PENDING);
            pending.put("approvalRequestId", null);
            pending.put("approvedAt", null);
            id = AccountEditing.uuid(ctx.changes().insert(QbAccounts.SPONSOR, pending));
            revision++;
            Map<String, Object> approved = new LinkedHashMap<>();
            approved.put("reviewStatus", SponsorStatus.APPROVED);
            approved.put("approvalRequestId", next.get("approvalRequestId"));
            approved.put("approvedAt", next.get("approvedAt"));
            approved.put("revision", BigDecimal.valueOf(revision));
            ctx.changes().update(QbAccounts.SPONSOR, id, 1, approved);
        } else if (sponsor == null) {
            next.put(KEY, ctx.get(NEW_ID));
            next.put("userId", userId);
            id = AccountEditing.uuid(ctx.changes().insert(QbAccounts.SPONSOR, next));
        } else {
            // The platform refuses a move of state the onboarding's lifecycle does not declare.
            id = AccountEditing.uuid(sponsor.id());
            ctx.changes().update(QbAccounts.SPONSOR, sponsor.id(), sponsor.version(), next);
        }
        String status = next.containsKey("reviewStatus") ? (String) next.get("reviewStatus")
            : sponsor.get("reviewStatus");
        // The administrators' search follows the onboarding in this transaction (SponsorSearch).
        SponsorSearch.put(ctx, sponsor == null, userId, id, (String) current(next, sponsor, "company"),
            (String) current(next, sponsor, "contactName"), status);
        // Q119k: a change asked for is reviewed by its own request, which the caller decides or waits on.
        String requestId = next.get("changeRequestId") != null ? (String) next.get("changeRequestId")
            : next.containsKey("approvalRequestId") ? (String) next.get("approvalRequestId")
            : sponsor == null ? null : sponsor.get("approvalRequestId");
        ctx.put(OUTPUT, new SponsorOutput(userId, id, status, revision, approval, requestId));
    }

    private static <I, O> void approvedMail(com.jabiz.process.ProcessDefinitionBuilder<I, O, ProcessContext> pb) {
        pb.step("Tell the sponsor they are approved", SendMail.<ProcessContext>when(ctx -> !ctx.hasViolations()
                && Boolean.TRUE.equals(ctx.get(APPROVED_NOW)) && AccountEditing.hasAddress(ctx),
            AccountMails.SPONSOR_APPROVED, ctx -> MailRecipient.user(AccountEditing.userId(ctx)),
            Map.of("company", SponsorProcesses::company)))
            // Q124 (decision 4): the platform fee Kudos the pass of the gate quiz earned, in a transaction of its own
            // (a failure there never rolls the approval back; the operator's lead can still confirm it by hand).
            .step("Grant what the pass earned", com.jabiz.runtime.process.steps.PublishEvent.<ProcessContext>when(
                ctx -> !ctx.hasViolations() && Boolean.TRUE.equals(ctx.get(APPROVED_NOW)),
                com.jabiz.quizbuks.fee.GatePassGrants.DUE_EVENT,
                ctx -> Map.of("sponsorId", AccountEditing.userId(ctx))));
    }

    /** The company of the onboarding the process wrote or found. */
    @SuppressWarnings("unchecked")
    private static String company(ProcessContext ctx) {
        if (ctx.contains(VALUES)) {
            return (String) ((Map<String, Object>) ctx.get(VALUES)).get("company");
        }
        EntityInstance found = first(ctx, FOUND);
        return found == null ? "" : found.get("company");
    }

    // ---- profile ---------------------------------------------------------------------------------------------------

    public static ProcessDefinition<ProfileInput, SponsorOutput, ProcessContext> profileSave(AiUserKeys userKeys,
        ZoneId zone) {
        return ProcessDefinition.define(PROFILE_SAVE, 1, ProfileInput.class, SponsorOutput.class, ProcessContext.class,
            pb -> {
                pb.description("Changes an approved sponsor's name at once, and asks the operator to review a change "
                        + "of the company, introduction and avatar; saving the approved values withdraws it.")
                    .permissions(QbPermissions.SPONSOR_ME)
                    .requiresVerifiedEmail()
                    .contextFactory((start, input) -> AccountEditing.start(start, input, start.request().actorId()))
                    .outputMapper(ctx -> ctx.get(OUTPUT, SponsorOutput.class));
                AccountEditing.lock(pb);
                CallerChecks.refuseBanned(pb);
                SponsorSearch.loadWithOnboarding(pb);
                AccountEditing.loadOfUser(pb, "Load the profile", QbAccounts.PROFILE, PROFILES);
                pb.step("Load the assignment", QueryEntities.<ProcessContext>of(
                    QbOperators.defaultDataset(QbOperators.ASSIGNMENT), ctx -> EntityQuery.builder()
                        .where(new QueryPredicate.In("userId", List.of(AccountEditing.userId(ctx)))).limit(1).build(),
                    ASSIGNMENT));
                AccountEditing.loadFile(pb, ctx -> ctx.get(INPUT, ProfileInput.class).avatar());
                pb.step("Load the review switch", LoadParams.<ProcessContext>of(ProcessContext::opTime, PARAMS,
                    QbParams.REVIEW_SPONSOR_AUTO));
                pb.compute("Save the sponsor profile", (metadata, ctx) -> saveProfile(ctx));
                pb.step("Ask for a review of the change", RequireApproval.<ProcessContext>when(
                    ctx -> ctx.contains(CASE), SponsorApprovals.SUBJECT, ctx -> ctx.get(CASE, ApprovalCase.class),
                    APPROVAL));
                pb.compute("Put the change in or keep it waiting", (metadata, ctx) -> changeAsked(ctx));
                pb.step("Withdraw the change", WithdrawApproval.<ProcessContext>when(
                    ctx -> !ctx.hasViolations() && ctx.contains(WITHDRAW), SponsorApprovals.SUBJECT,
                    ctx -> first(ctx, SPONSORS).id()));
                CompanyNameJobs.start(pb, userKeys, zone);
                releaseOldAvatar(pb);
            });
    }

    static void saveProfile(ProcessContext ctx) {
        ProfileInput input = ctx.get(INPUT, ProfileInput.class);
        EntityInstance sponsor = first(ctx, SPONSORS);
        if (sponsor == null || !SponsorStatus.APPROVED.equals(sponsor.get("reviewStatus"))) {
            ctx.reject(new Violation(null, AccountCodes.SPONSOR_NOT_APPROVED, "The onboarding is not approved: "
                + "apply instead", Map.of("status", sponsor == null ? "NONE"
                : String.valueOf((Object) sponsor.get("reviewStatus")))));
            return;
        }
        if (!AccountEditing.current(ctx, sponsor, input.baseRevision(), AccountCodes.SPONSOR_CHANGED)) {
            return;
        }
        String userId = AccountEditing.userId(ctx);
        boolean changing = sponsor.get("changeStatus") != null;
        AccountEditing.requireOwnFile(ctx, userId, "avatar", input.avatar(),
            changing && AccountEditing.same(sponsor.get("changeAvatar"), input.avatar()) ? sponsor.get("changeAvatar")
                : sponsor.get("avatar"));
        // The translations the page edited are those of the change it showed, if one waits or was sent back.
        Object storedTranslations =
            changing ? sponsor.get("changeIntroTranslations") : sponsor.get("introTranslations");
        // The change is written to the change fields: their limits are told under the fields the page edits.
        tooLong(ctx, "company", input.company(), AccountLimits.COMPANY_LENGTH);
        tooLong(ctx, "intro", input.intro(), AccountLimits.INTRO_LENGTH);
        String introTranslations = storedIntroTranslations(ctx, storedTranslations, blankToNull(input.intro()),
            input.introTranslations(), input.introConfirmed());
        // Three languages, package 2 (board S33i): the names of the change shown, else the approved ones.
        CompanyNames.Stored before = profileNames(sponsor);
        String companyLanguage = before.language();
        boolean untranslated = input.companyUntranslated() != null ? input.companyUntranslated()
            : Boolean.TRUE.equals(before.untranslated());
        CompanyNames.problems(companyLanguage, input.companyNames(), AccountLimits.COMPANY_LENGTH)
            .forEach(ctx::reject);
        if (ctx.hasViolations()) {
            return;
        }
        CompanyNames.Merged names = CompanyNames.merge(input.company(), companyLanguage, untranslated,
            input.companyNames(), CompanyNames.parse(before.translations()));
        CompanyNames.Stored proposedNames = new CompanyNames.Stored(companyLanguage,
            CompanyNames.toJson(names.rows()), untranslated);
        ctx.put(CompanyNameJobs.WANTED, new CompanyNameJobs.Wanted(userId, String.valueOf(sponsor.id()),
            input.company(), companyLanguage, names.toFill()));
        // The name is the sponsor's own, shown beside the company: it changes at once (board S38).
        AccountEditing.writeName(ctx, first(ctx, PROFILES), userId, input.displayName());
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("contactName", input.displayName());
        Map<String, Object> proposal = new LinkedHashMap<>();
        proposal.put("company", input.company());
        proposal.put("intro", blankToNull(input.intro()));
        proposal.put("introTranslations", introTranslations);
        proposal.put("avatar", input.avatar());
        UUID proposedAvatar = changing ? AccountEditing.uuidOrNull(sponsor.get("changeAvatar")) : null;
        if (proposedAvatar != null && !AccountEditing.same(sponsor.get("avatar"), proposedAvatar)
            && !AccountEditing.same(proposedAvatar, input.avatar())) {
            ctx.put(OLD_PROPOSED_AVATAR, proposedAvatar);
        }
        if (AccountEditing.differences(sponsor, proposal).isEmpty()
            && sameNames(approvedNames(sponsor), proposedNames)) {
            // The approved values again: nothing waits any more, and a pending request is withdrawn (board S33 draws
            // no withdrawal of its own; decided by the main session for Q119k).
            if (changing) {
                values.putAll(noChange());
                if (SponsorStatus.PENDING.equals(sponsor.get("changeStatus"))) {
                    ctx.put(WITHDRAW, true);
                }
            }
            writeProfile(ctx, sponsor, values, null);
            return;
        }
        values.put("changeCompany", input.company());
        values.put("changeIntro", blankToNull(input.intro()));
        values.put("changeIntroTranslations", introTranslations);
        values.put("changeAvatar", input.avatar());
        values.put("changeCompanyLanguage", proposedNames.language());
        values.put("changeCompanyTranslations", proposedNames.translations());
        values.put("changeCompanyUntranslated", untranslated);
        if (SponsorStatus.PENDING.equals(sponsor.get("changeStatus"))
            && AccountEditing.differences(sponsor, prefixed(proposal)).isEmpty()
            && sameNames(changeNames(sponsor), proposedNames)) {
            // The same change again while it waits: the request stays as it is.
            writeProfile(ctx, sponsor, values, null);
            return;
        }
        ctx.put(VALUES, values);
        String operator = operatorOf(ctx);
        if (operator == null) {
            ctx.reject(new Violation(null, OperatorCodes.DEFAULT_MISSING, "No operator takes new sponsors",
                Map.of()));
            return;
        }
        ctx.put(CASE, ApprovalCase.of(sponsor.id(), SponsorApprovals.facts(autoApprove(ctx)),
                SponsorApprovals.changeContent(input.company(), blankToNull(input.intro()), input.avatar(),
                    introTranslations, proposedNames))
            .reference(reference(input.company())).scope(QbOperators.SCOPE, operator));
    }

    /**
     * Q119k: after the review was asked for: a change waits (a request superseding any pending one, as the platform
     * does for the same case), or is put in at once when the switch lets sponsors in without review or the same
     * change was approved before.
     */
    @SuppressWarnings("unchecked")
    static void changeAsked(ProcessContext ctx) {
        if (!ctx.contains(APPROVAL) || ctx.hasViolations()) {
            return;
        }
        EntityInstance sponsor = first(ctx, SPONSORS);
        ApprovalOutcome approval = ctx.get(APPROVAL, ApprovalOutcome.class);
        Map<String, Object> values = new LinkedHashMap<>((Map<String, Object>) ctx.get(VALUES));
        switch (approval.status()) {
            case PENDING -> {
                values.put("changeStatus", SponsorStatus.PENDING);
                values.put("changeRequestId", approval.requestId());
                values.put("changeSubmittedAt", ctx.opTime());
                values.put("changeRejectReason", null);
                values.put("changeRejectedAt", null);
            }
            case NOT_REQUIRED -> {
                if (!autoApprove(ctx)) {
                    ctx.reject(new Violation(null, ReviewCodes.REVIEW_NOT_CONFIGURED, "Sponsors' changes need a "
                        + "review, but no review rule is in effect", Map.of("rule", SponsorApprovals.RULE)));
                    return;
                }
                putIn(ctx, sponsor, values);
            }
            case APPROVED -> putIn(ctx, sponsor, values);
            default -> throw new IllegalStateException("Unknown approval outcome " + approval.status());
        }
        writeProfile(ctx, sponsor, values, approval.status().name());
    }

    /**
     * The change's values become the approved ones, and nothing waits any more; the approved avatar it replaces is
     * released. {@code values} holds the change (as {@code change*}).
     */
    private static void putIn(ProcessContext ctx, EntityInstance sponsor, Map<String, Object> values) {
        values.put("company", values.get("changeCompany"));
        values.put("intro", values.get("changeIntro"));
        values.put("introTranslations", values.get("changeIntroTranslations"));
        values.put("avatar", values.get("changeAvatar"));
        values.put("companyLanguage", values.get("changeCompanyLanguage"));
        values.put("companyTranslations", values.get("changeCompanyTranslations"));
        values.put("companyUntranslated", values.get("changeCompanyUntranslated"));
        values.putAll(noChange());
        oldAvatar(ctx, sponsor, AccountEditing.uuidOrNull(values.get("avatar")));
    }

    /** The platform's own TOO_LONG, told under the given field (the change field would name a field the page lacks). */
    private static void tooLong(ProcessContext ctx, String field, String value, int max) {
        if (value != null && value.codePointCount(0, value.length()) > max) {
            ctx.reject(new Violation(field, com.jabiz.i18n.PlatformErrorCodes.TOO_LONG,
                "Field '" + field + "' is longer than " + max + " characters", Map.of("max", max)));
        }
    }

    /** The change fields of an onboarding on which no change waits. */
    private static Map<String, Object> noChange() {
        Map<String, Object> values = new LinkedHashMap<>();
        for (String field : List.of("changeCompany", "changeIntro", "changeIntroTranslations", "changeAvatar",
            "changeCompanyLanguage", "changeCompanyTranslations", "changeCompanyUntranslated", "changeStatus", "changeRequestId", "changeSubmittedAt", "changeRejectReason", "changeRejectedAt")) {
            values.put(field, null);
        }
        return values;
    }

    /** The proposal under the names of the change fields. */
    private static Map<String, Object> prefixed(Map<String, Object> proposal) {
        Map<String, Object> prefixed = new LinkedHashMap<>();
        proposal.forEach((field, value) -> prefixed.put("change" + Character.toUpperCase(field.charAt(0))
            + field.substring(1), value));
        return prefixed;
    }

    /** Writes what differs from the onboarding, if anything; puts the output either way. */
    private static void writeProfile(ProcessContext ctx, EntityInstance sponsor, Map<String, Object> values,
        String approval) {
        Map<String, Object> changed = AccountEditing.differences(sponsor, values);
        if (changed.isEmpty()) {
            ctx.put(OUTPUT, new SponsorOutput(AccountEditing.userId(ctx), AccountEditing.uuid(sponsor.id()),
                sponsor.get("reviewStatus"), AccountEditing.number(sponsor.get("revision")), approval,
                sponsor.get("approvalRequestId")));
            return;
        }
        write(ctx, sponsor, changed, approval);
    }

    // ---- the AI's names of the company ------------------------------------------------------------------------------

    /** Input of {@value #COMPANY_NAME_FILL}: the AI job of {@code CompanyNameJobs} that became ready. */
    public record CompanyNameFillInput(@NotBlank String aiJobId) {}

    /**
     * Three languages, package 2 (boards S33i, S5bi): run as the system for {@code CompanyNameJobs.READY_EVENT}, puts
     * the AI's name of the company in one language where it still belongs ({@link CompanyNames#fill}: the name it
     * translated is still the one written, the language has no row yet, the name is translated). The reviewer
     * approves it with the rest: an onboarding or a change in review goes to review again with it (the request
     * superseding the one pending); an approved onboarding with no change gets a change of its names alone, for
     * review (put in at once when reviews are switched off); an onboarding or change sent back only gets the row,
     * submitted with the next submission. Under the account's lock, as every write of the onboarding.
     */
    public static ProcessDefinition<CompanyNameFillInput, SponsorOutput, ProcessContext> companyNameFill() {
        return ProcessDefinition.define(COMPANY_NAME_FILL, 1, CompanyNameFillInput.class, SponsorOutput.class,
            ProcessContext.class, pb -> {
                pb.description("Puts the AI's name of a sponsor's company in another language on the onboarding, "
                        + "for review with the rest.")
                    .permissions(QbPermissions.SPONSOR_SYSTEM)
                    .internal()
                    .contextFactory((start, input) -> AccountEditing.start(start, input, null))
                    .outputMapper(ctx -> ctx.contains(OUTPUT) ? ctx.get(OUTPUT, SponsorOutput.class)
                        : new SponsorOutput(null, null, null, 0, null, null));
                pb.step("Load the job", QueryEntities.<ProcessContext>of(
                    com.jabiz.quizbuks.content.ai.QbAi.defaultDataset(com.jabiz.quizbuks.content.ai.QbAi.JOB),
                    // The job's key is compared as text, as AiFeeSettlements loads its jobs.
                    ctx -> EntityQuery.builder().where(new QueryPredicate.In("aiJobId",
                        List.of(ctx.get(INPUT, CompanyNameFillInput.class).aiJobId()))).limit(1).build(),
                    AI_JOB));
                pb.step("Lock the account", HoldLock.<ProcessContext>exclusive(ctx -> {
                    EntityInstance job = first(ctx, AI_JOB);
                    return QbAccounts.lockName(job == null ? "-" : String.valueOf((Object) job.get("sponsorId")));
                }));
                pb.compute("Whose job it is", (metadata, ctx) -> {
                    EntityInstance job = first(ctx, AI_JOB);
                    ctx.put(AccountEditing.USER_ID, job == null ? "" : job.get("sponsorId"));
                });
                SponsorSearch.loadWithOnboarding(pb);
                pb.step("Load the assignment", QueryEntities.<ProcessContext>of(
                    QbOperators.defaultDataset(QbOperators.ASSIGNMENT), ctx -> EntityQuery.builder()
                        .where(new QueryPredicate.In("userId", List.of(AccountEditing.userId(ctx)))).limit(1).build(),
                    ASSIGNMENT));
                pb.step("Load the review switch", LoadParams.<ProcessContext>of(ProcessContext::opTime, PARAMS,
                    QbParams.REVIEW_SPONSOR_AUTO));
                AccountEditing.loadUser(pb, AccountEditing::userId);
                pb.compute("Put the name in", (metadata, ctx) -> fillName(ctx));
                pb.step("Ask for a review with the name", RequireApproval.<ProcessContext>when(
                    ctx -> ctx.contains(CASE), SponsorApprovals.SUBJECT, ctx -> ctx.get(CASE, ApprovalCase.class),
                    APPROVAL));
                pb.compute("Write the name", (metadata, ctx) -> nameFilled(ctx));
                // Reviews switched on automatically while the onboarding waited: approved as at applying.
                approvedMail(pb);
            });
    }

    static void fillName(ProcessContext ctx) {
        EntityInstance job = first(ctx, AI_JOB);
        EntityInstance sponsor = first(ctx, SPONSORS);
        if (job == null || sponsor == null
            || !com.jabiz.quizbuks.content.ai.QbAi.KIND_COMPANY_NAME.equals(job.get("kind"))
            || !com.jabiz.quizbuks.content.ai.QbAi.READY.equals(job.get("status"))) {
            return;
        }
        Map<String, Object> params = CompanyNameJobs.params(job);
        String language = String.valueOf(params.get("language"));
        String hash = String.valueOf(params.get("sourceHash"));
        String text = CompanyNameJobs.candidate(job);
        Map<String, Object> values = new LinkedHashMap<>();
        boolean approved = SponsorStatus.APPROVED.equals(sponsor.get("reviewStatus"));
        String operator = operatorOf(ctx);
        if (!approved) {
            CompanyNames.Stored names = approvedNames(sponsor);
            Map<String, CompanyNames.Row> rows = CompanyNames.fill(CompanyNames.parse(names.translations()),
                sponsor.get("company"), names.language(), Boolean.TRUE.equals(names.untranslated()), language, text,
                hash, AccountLimits.COMPANY_LENGTH);
            if (rows == null) {
                return;
            }
            String json = CompanyNames.toJson(rows);
            values.put("company", sponsor.get("company"));
            values.put("companyTranslations", json);
            if (SponsorStatus.PENDING.equals(sponsor.get("reviewStatus")) && operator != null) {
                ctx.put(CASE, ApprovalCase.of(sponsor.id(), SponsorApprovals.facts(autoApprove(ctx)),
                        SponsorApprovals.content(sponsor.get("contactName"), sponsor.get("company"),
                            sponsor.get("intro"), AccountEditing.uuid(sponsor.get("avatar")),
                            AccountEditing.instant(sponsor.get("termsAcceptedAt")),
                            termsVersionNo(sponsor.get("termsVersionNo")), sponsor.get("introTranslations"),
                            sponsor.get("website"), sponsor.get("language"), new CompanyNames.Stored(
                                sponsor.get("companyLanguage"), json, sponsor.get("companyUntranslated"))))
                    .reference(reference(sponsor.get("company"))).scope(QbOperators.SCOPE, operator));
            }
        } else if (sponsor.get("changeStatus") != null) {
            CompanyNames.Stored names = changeNames(sponsor);
            Map<String, CompanyNames.Row> rows = CompanyNames.fill(CompanyNames.parse(names.translations()),
                sponsor.get("changeCompany"), names.language(), Boolean.TRUE.equals(names.untranslated()), language,
                text, hash, AccountLimits.COMPANY_LENGTH);
            if (rows == null) {
                return;
            }
            String json = CompanyNames.toJson(rows);
            values.put("changeCompanyTranslations", json);
            if (SponsorStatus.PENDING.equals(sponsor.get("changeStatus")) && operator != null) {
                ctx.put(CASE, ApprovalCase.of(sponsor.id(), SponsorApprovals.facts(autoApprove(ctx)),
                        SponsorApprovals.changeContent(sponsor.get("changeCompany"), sponsor.get("changeIntro"),
                            AccountEditing.uuidOrNull(sponsor.get("changeAvatar")),
                            sponsor.get("changeIntroTranslations"), new CompanyNames.Stored(
                                sponsor.get("changeCompanyLanguage"), json, sponsor.get("changeCompanyUntranslated"))))
                    .reference(reference(sponsor.get("changeCompany"))).scope(QbOperators.SCOPE, operator));
            }
        } else {
            CompanyNames.Stored names = approvedNames(sponsor);
            Map<String, CompanyNames.Row> rows = CompanyNames.fill(CompanyNames.parse(names.translations()),
                sponsor.get("company"), names.language(), Boolean.TRUE.equals(names.untranslated()), language, text,
                hash, AccountLimits.COMPANY_LENGTH);
            if (rows == null || operator == null) {
                return;
            }
            // A change of the names alone: Takers keep the approved names until it is reviewed.
            CompanyNames.Stored proposed = new CompanyNames.Stored(names.language(), CompanyNames.toJson(rows),
                Boolean.TRUE.equals(names.untranslated()));
            values.put("changeCompany", sponsor.get("company"));
            values.put("changeIntro", sponsor.get("intro"));
            values.put("changeIntroTranslations", sponsor.get("introTranslations"));
            values.put("changeAvatar", sponsor.get("avatar"));
            values.put("changeCompanyLanguage", proposed.language());
            values.put("changeCompanyTranslations", proposed.translations());
            values.put("changeCompanyUntranslated", proposed.untranslated());
            ctx.put(CASE, ApprovalCase.of(sponsor.id(), SponsorApprovals.facts(autoApprove(ctx)),
                    SponsorApprovals.changeContent(sponsor.get("company"), sponsor.get("intro"),
                        AccountEditing.uuidOrNull(sponsor.get("avatar")), sponsor.get("introTranslations"), proposed))
                .reference(reference(sponsor.get("company"))).scope(QbOperators.SCOPE, operator));
        }
        ctx.put(VALUES, values);
    }

    @SuppressWarnings("unchecked")
    static void nameFilled(ProcessContext ctx) {
        if (ctx.hasViolations()) {
            return;
        }
        if (!ctx.contains(VALUES)) {
            discardName(ctx);
            return;
        }
        EntityInstance sponsor = first(ctx, SPONSORS);
        Map<String, Object> values = new LinkedHashMap<>((Map<String, Object>) ctx.get(VALUES));
        ApprovalOutcome approval = ctx.contains(APPROVAL) ? ctx.get(APPROVAL, ApprovalOutcome.class) : null;
        boolean approved = SponsorStatus.APPROVED.equals(sponsor.get("reviewStatus"));
        boolean putIn = false;
        if (approval != null) {
            ApprovalOutcome.Status status = approval.status();
            boolean in = status == ApprovalOutcome.Status.APPROVED
                || status == ApprovalOutcome.Status.NOT_REQUIRED && autoApprove(ctx);
            putIn = in;
            if (!approved) {
                if (status == ApprovalOutcome.Status.PENDING) {
                    values.put("approvalRequestId", approval.requestId());
                } else if (in) {
                    approve(ctx, values, status == ApprovalOutcome.Status.APPROVED ? approval.requestId() : null);
                }
            } else if (status == ApprovalOutcome.Status.PENDING) {
                values.put("changeStatus", SponsorStatus.PENDING);
                values.put("changeRequestId", approval.requestId());
                values.put("changeSubmittedAt", ctx.opTime());
                values.put("changeRejectReason", null);
                values.put("changeRejectedAt", null);
            } else if (in) {
                for (String field : List.of("changeCompany", "changeIntro", "changeIntroTranslations", "changeAvatar",
                    "changeCompanyLanguage", "changeCompanyTranslations", "changeCompanyUntranslated")) {
                    values.putIfAbsent(field, sponsor.get(field));
                }
                putIn(ctx, sponsor, values);
            } else {
                return;
            }
        }
        // Rows for the review are not a new revision: the Sponsor may be editing the page read before them (the e2e
        // of board S33 met this). Approved and put in at once (reviews switched off) is one, as any decision is.
        write(ctx, sponsor, values, approval == null ? null : approval.status().name(), putIn);
        EntityInstance job = first(ctx, AI_JOB);
        Map<String, Object> accepted = new LinkedHashMap<>();
        accepted.put("status", com.jabiz.quizbuks.content.ai.QbAi.ACCEPTED);
        accepted.put("acceptedCount", BigDecimal.ONE);
        // Closed as every accepted job: its candidates go (the table holds them only while it is ready).
        accepted.put("candidates", null);
        accepted.put("closedAt", ctx.opTime());
        ctx.changes().update(com.jabiz.quizbuks.content.ai.QbAi.JOB, job.id(), job.version(), accepted);
    }

    /**
     * A ready name the onboarding no longer takes (the name changed, the language has a row, or it is not translated):
     * discarded, its candidate gone, as an AI job the Sponsor did not keep.
     */
    private static void discardName(ProcessContext ctx) {
        EntityInstance job = first(ctx, AI_JOB);
        if (job == null || !com.jabiz.quizbuks.content.ai.QbAi.KIND_COMPANY_NAME.equals(job.get("kind"))
            || !com.jabiz.quizbuks.content.ai.QbAi.READY.equals(job.get("status"))) {
            return;
        }
        Map<String, Object> discarded = new LinkedHashMap<>();
        discarded.put("status", com.jabiz.quizbuks.content.ai.QbAi.DISCARDED);
        discarded.put("candidates", null);
        discarded.put("closedAt", ctx.opTime());
        ctx.changes().update(com.jabiz.quizbuks.content.ai.QbAi.JOB, job.id(), job.version(), discarded);
    }

    // ---- approval result -------------------------------------------------------------------------------------------

    /**
     * Continues after a review is decided (subscribed to both approval events, run as the system; the permission is
     * granted to no role). Only the onboarding's own request counts: the event must name the request the onboarding,
     * still pending, waits for, and the stored request must be bound to the onboarding's present content. An approval
     * goes through only when {@link RequireApproval} finds that request approved; a rejection only when the stored
     * request is rejected, and the reason is the reviewer's decision's, not the event's. Anything else (another
     * subject, a stale event, a forged call) changes nothing.
     */
    public static ProcessDefinition<ApprovalResultInput, SponsorOutput, ProcessContext> approvalResult() {
        return ProcessDefinition.define(APPROVAL_RESULT, 1, ApprovalResultInput.class, SponsorOutput.class,
            ProcessContext.class, pb -> {
                pb.description("Approves or rejects a sponsor's onboarding, or an approved sponsor's change, after "
                        + "its review is decided.")
                    .permissions(QbPermissions.SPONSOR_SYSTEM)
                    .internal()
                    .contextFactory((start, input) -> {
                        ProcessContext ctx = AccountEditing.start(start, input, null);
                        ctx.put(KEY, SponsorApprovals.SUBJECT.equals(input.subject())
                            ? AccountEditing.uuidOrNull(input.entityId()) : null);
                        return ctx;
                    })
                    .outputMapper(ctx -> ctx.contains(OUTPUT) ? ctx.get(OUTPUT, SponsorOutput.class)
                        : new SponsorOutput(null, ctx.get(KEY, UUID.class), null, 0, null, null));
                // The account's lock comes before reading the account, and only the onboarding names the user: read
                // it, lock, read it again. Events of other subjects find nothing and lock nothing.
                pb.step("Find the onboarding", QueryEntities.<ProcessContext>of(
                    QbAccounts.defaultDataset(QbAccounts.SPONSOR), ctx -> byKey(ctx.get(KEY)), FIRST));
                pb.step("Lock the account", HoldLock.<ProcessContext>exclusive(ctx -> {
                    EntityInstance found = first(ctx, FIRST);
                    return found == null ? null : QbAccounts.lockName(found.get("userId"));
                }));
                pb.step("Load the onboarding", QueryEntities.<ProcessContext>of(
                    QbAccounts.defaultDataset(QbAccounts.SPONSOR), ctx -> byKey(ctx.get(KEY)), FOUND));
                SponsorSearch.load(pb, ctx -> {
                    EntityInstance found = first(ctx, FOUND);
                    return found == null ? null : (String) found.get("userId");
                });
                pb.step("Load the request", QueryEntities.<ProcessContext>of(ApprovalEntities.REQUEST_DATASET,
                    ctx -> EntityQuery.builder().where(new QueryPredicate.In("requestId",
                        ownRequest(ctx) || ownChange(ctx) ? AccountEditing.uuids(input(ctx).requestId())
                            : new ArrayList<>())).limit(1).build(), REQUEST));
                pb.step("Load the decisions", QueryEntities.<ProcessContext>of(ApprovalEntities.DECISION_DATASET,
                    ctx -> EntityQuery.builder().where(new QueryPredicate.In("requestId",
                        storedRequest(ctx) ? AccountEditing.uuids(input(ctx).requestId()) : new ArrayList<>()))
                        .limit(Integer.MAX_VALUE).build(), DECISIONS));
                pb.step("Check the approval", RequireApproval.<ProcessContext>when(
                    ctx -> boundRequest(ctx) && ApprovalEntities.APPROVED.equals(input(ctx).status()),
                    SponsorApprovals.SUBJECT, ctx -> storedCase(ctx).preparedBy(input(ctx).preparerId()), APPROVAL));
                AccountEditing.loadUser(pb, SponsorProcesses::owner);
                pb.compute("Approve or reject", (metadata, ctx) -> approvalResult(ctx));
                // Q119k: the avatar an approved change replaced.
                releaseOldAvatar(pb);
                pb.step("Ask the sponsor to submit again", CreateTask.<ProcessContext>when(
                    ctx -> Boolean.TRUE.equals(ctx.get(REJECTED_NOW)), ctx -> TaskSpec.forUser(QbAccounts.RESUBMIT_TASK,
                        QbAccounts.RESUBMIT_TASK_TITLE, Map.of("company", company(ctx)), owner(ctx))
                        .about(QbAccounts.SPONSOR, first(ctx, FOUND).id())
                        .source(QbAccounts.taskSource(owner(ctx)))));
                approvedMail(pb);
                pb.step("Tell the sponsor they are sent back", SendMail.<ProcessContext>when(
                    ctx -> Boolean.TRUE.equals(ctx.get(REJECTED_NOW)) && AccountEditing.hasAddress(ctx),
                    AccountMails.SPONSOR_REJECTED, ctx -> MailRecipient.user(owner(ctx)),
                    Map.of("company", SponsorProcesses::company, "reason", SponsorProcesses::reason)));
            });
    }

    private static EntityQuery byKey(Object key) {
        return EntityQuery.builder().where(new QueryPredicate.In(KEY, AccountEditing.uuids(key))).limit(1).build();
    }

    private static ApprovalResultInput input(ProcessContext ctx) {
        return ctx.get(INPUT, ApprovalResultInput.class);
    }

    /** The user of the onboarding found; null when none was. */
    private static String owner(ProcessContext ctx) {
        EntityInstance found = first(ctx, FOUND);
        return found == null ? null : found.get("userId");
    }

    /** Whether the event is about the request the onboarding, still pending, waits for. */
    private static boolean ownRequest(ProcessContext ctx) {
        EntityInstance found = first(ctx, FOUND);
        return found != null && SponsorStatus.PENDING.equals(found.get("reviewStatus"))
            && input(ctx).requestId() != null && input(ctx).requestId().equals(found.get("approvalRequestId"));
    }

    /**
     * Q119k: whether the event is about the request an approved sponsor's change, still pending, waits for. Never
     * together with {@link #ownRequest}: that needs the onboarding pending, this approved.
     */
    private static boolean ownChange(ProcessContext ctx) {
        EntityInstance found = first(ctx, FOUND);
        return found != null && SponsorStatus.APPROVED.equals(found.get("reviewStatus"))
            && SponsorStatus.PENDING.equals(found.get("changeStatus"))
            && input(ctx).requestId() != null && input(ctx).requestId().equals(found.get("changeRequestId"));
    }

    /**
     * Whether the stored request (not the event) is the onboarding's own, or its change's: of this subject and
     * onboarding.
     */
    private static boolean storedRequest(ProcessContext ctx) {
        EntityInstance request = first(ctx, REQUEST);
        if (!(ownRequest(ctx) || ownChange(ctx)) || request == null) {
            return false;
        }
        return SponsorApprovals.SUBJECT.equals(request.get("subject"))
            && String.valueOf(first(ctx, FOUND).id()).equals(request.get("entityId"));
    }

    /**
     * Whether the stored request is the onboarding's own and bound to its present content, which only applying again
     * changes while it is pending (the content is the onboarding's alone, review 1). An approval needs it.
     */
    private static boolean boundRequest(ProcessContext ctx) {
        return storedRequest(ctx) && SponsorApprovals.hash(storedCase(ctx).content())
            .equals(String.valueOf((Object) first(ctx, REQUEST).get("contentHash")).strip());
    }

    /** The case of the onboarding as stored: its present content, or its change's (Q119k). */
    private static ApprovalCase storedCase(ProcessContext ctx) {
        EntityInstance sponsor = first(ctx, FOUND);
        if (ownChange(ctx)) {
            return ApprovalCase.of(sponsor.id(), SponsorApprovals.facts(false), SponsorApprovals.changeContent(
                sponsor.get("changeCompany"), sponsor.get("changeIntro"),
                AccountEditing.uuidOrNull(sponsor.get("changeAvatar")), sponsor.get("changeIntroTranslations"),
                storedChangeNames(sponsor)))
                .reference(reference(sponsor.get("changeCompany")));
        }
        return ApprovalCase.of(sponsor.id(), SponsorApprovals.facts(false), SponsorApprovals.content(
            sponsor.get("contactName"), sponsor.get("company"), sponsor.get("intro"),
            AccountEditing.uuid(sponsor.get("avatar")), AccountEditing.instant(sponsor.get("termsAcceptedAt")),
            termsVersionNo(sponsor.get("termsVersionNo")), sponsor.get("introTranslations"), sponsor.get("website"),
            sponsor.get("language"), storedNames(sponsor)))
            .reference(reference(sponsor.get("company")));
    }

    /** The stored version of the terms, as the content holds it (a number, or none). */
    static Integer termsVersionNo(Object stored) {
        return stored == null ? null : (int) AccountEditing.number(stored);
    }

    /** The reviewer's reason for the rejection, from their decision. */
    private static String reason(ProcessContext ctx) {
        return AccountEditing.list(ctx, DECISIONS).stream()
            .filter(decision -> ApprovalProcesses.REJECT.equals(decision.get("decision")))
            .map(decision -> (String) decision.get("reason")).filter(reason -> reason != null && !reason.isBlank())
            .findFirst().orElse("");
    }

    static void approvalResult(ProcessContext ctx) {
        EntityInstance sponsor = first(ctx, FOUND);
        if (!storedRequest(ctx)) {
            unchanged(ctx, sponsor);
            return;
        }
        ApprovalResultInput input = input(ctx);
        Map<String, Object> values = new LinkedHashMap<>();
        if (ownChange(ctx)) {
            changeResult(ctx, sponsor, input, values);
            return;
        }
        if (ApprovalEntities.APPROVED.equals(input.status()) && boundRequest(ctx)) {
            ApprovalOutcome approval = ctx.get(APPROVAL, ApprovalOutcome.class);
            if (approval == null || approval.status() != ApprovalOutcome.Status.APPROVED
                || !input.requestId().equals(approval.requestId())) {
                unchanged(ctx, sponsor);
                return;
            }
            approve(ctx, values, approval.requestId());
        } else if (ApprovalEntities.REJECTED.equals(input.status())
            && ApprovalEntities.REJECTED.equals(first(ctx, REQUEST).get("status"))) {
            values.put("reviewStatus", SponsorStatus.REJECTED);
            String reason = reason(ctx);
            values.put("rejectReason", reason.isEmpty() ? null : reason);
            values.put("rejectedAt", ctx.opTime());
            ctx.put(REJECTED_NOW, true);
        } else {
            unchanged(ctx, sponsor);
            return;
        }
        // From here on the process is about the onboarding's user: the output, the task and the mail are theirs.
        ctx.put(AccountEditing.USER_ID, owner(ctx));
        write(ctx, sponsor, values, null);
    }

    /**
     * Q119k: an approved change is put in; a rejected one stays with the reviewer's reason, for the sponsor to change
     * and submit again. Neither mails the sponsor nor gives them a task (board S33 draws none: the page shows it).
     */
    private static void changeResult(ProcessContext ctx, EntityInstance sponsor, ApprovalResultInput input,
        Map<String, Object> values) {
        if (ApprovalEntities.APPROVED.equals(input.status()) && boundRequest(ctx)) {
            ApprovalOutcome approval = ctx.get(APPROVAL, ApprovalOutcome.class);
            if (approval == null || approval.status() != ApprovalOutcome.Status.APPROVED
                || !input.requestId().equals(approval.requestId())) {
                unchanged(ctx, sponsor);
                return;
            }
            values.put("changeCompany", sponsor.get("changeCompany"));
            values.put("changeIntro", sponsor.get("changeIntro"));
            values.put("changeIntroTranslations", sponsor.get("changeIntroTranslations"));
            values.put("changeAvatar", sponsor.get("changeAvatar"));
            values.put("changeCompanyLanguage", sponsor.get("changeCompanyLanguage"));
            values.put("changeCompanyTranslations", sponsor.get("changeCompanyTranslations"));
            values.put("changeCompanyUntranslated", sponsor.get("changeCompanyUntranslated"));
            putIn(ctx, sponsor, values);
        } else if (ApprovalEntities.REJECTED.equals(input.status())
            && ApprovalEntities.REJECTED.equals(first(ctx, REQUEST).get("status"))) {
            values.put("changeStatus", SponsorStatus.REJECTED);
            String reason = reason(ctx);
            values.put("changeRejectReason", reason.isEmpty() ? null : reason);
            values.put("changeRejectedAt", ctx.opTime());
        } else {
            unchanged(ctx, sponsor);
            return;
        }
        ctx.put(AccountEditing.USER_ID, owner(ctx));
        write(ctx, sponsor, values, null);
    }

    private static void unchanged(ProcessContext ctx, EntityInstance sponsor) {
        if (sponsor != null) {
            ctx.put(OUTPUT, new SponsorOutput(sponsor.get("userId"), AccountEditing.uuid(sponsor.id()),
                sponsor.get("reviewStatus"), AccountEditing.number(sponsor.get("revision")), null,
                sponsor.get("approvalRequestId")));
        }
    }

    /** The input of {@code QB_SPONSOR_APPROVAL_RESULT} from an approval event. */
    static CompanyNameFillInput companyNameInput(DomainEvent event) {
        return new CompanyNameFillInput(text(event.payload(), "aiJobId"));
    }

    static ApprovalResultInput resultInput(DomainEvent event) {
        Map<String, Object> payload = event.payload();
        return new ApprovalResultInput(text(payload, "subject"), text(payload, "entityId"), text(payload, "status"),
            text(payload, "requestId"), text(payload, "preparerId"), text(payload, "contentHash"),
            text(payload, "reason"));
    }

    private static String text(Map<String, Object> payload, String key) {
        Object value = payload.get(key);
        return value == null ? null : String.valueOf(value);
    }

    private static String blankToNull(String text) {
        return text == null || text.isBlank() ? null : text;
    }

    /** The approved names exactly as stored, for the review's content (none stored: none). */
    static CompanyNames.Stored storedNames(EntityInstance sponsor) {
        return new CompanyNames.Stored(sponsor.get("companyLanguage"), sponsor.get("companyTranslations"),
            sponsor.get("companyUntranslated"));
    }

    /** The names of the change exactly as stored. */
    static CompanyNames.Stored storedChangeNames(EntityInstance sponsor) {
        return new CompanyNames.Stored(sponsor.get("changeCompanyLanguage"),
            sponsor.get("changeCompanyTranslations"), sponsor.get("changeCompanyUntranslated"));
    }

    /** The approved names as they read: an onboarding of before has its name in its main language, and no others. */
    static CompanyNames.Stored approvedNames(EntityInstance sponsor) {
        return new CompanyNames.Stored(CompanyNames.language(sponsor.get("companyLanguage"), sponsor.get("language")),
            sponsor.get("companyTranslations"), Boolean.TRUE.equals(sponsor.get("companyUntranslated")));
    }

    /**
     * The names a profile save of an approved Sponsor edits: those of the change while one waits or was sent back,
     * else the approved ones.
     */
    static CompanyNames.Stored profileNames(EntityInstance sponsor) {
        return sponsor.get("changeStatus") != null ? changeNames(sponsor) : approvedNames(sponsor);
    }

    /**
     * The language a profile save ({@link #PROFILE_SAVE}) takes the company in: {@code companyNames} may only give the
     * other two. An import of a profile package writes its names against it.
     */
    public static String profileCompanyLanguage(EntityInstance sponsor) {
        return profileNames(sponsor).language();
    }

    /** The change's names as they read (the change's language, else the approved one's). */
    static CompanyNames.Stored changeNames(EntityInstance sponsor) {
        return new CompanyNames.Stored(CompanyNames.language(sponsor.get("changeCompanyLanguage") != null
                ? sponsor.get("changeCompanyLanguage") : sponsor.get("companyLanguage"), sponsor.get("language")),
            sponsor.get("changeCompanyTranslations"), Boolean.TRUE.equals(sponsor.get("changeCompanyUntranslated")));
    }

    /** Whether two sets of names read the same. */
    static boolean sameNames(CompanyNames.Stored a, CompanyNames.Stored b) {
        return java.util.Objects.equals(a.language(), b.language())
            && CompanyNames.parse(a.translations()).equals(CompanyNames.parse(b.translations()))
            && Boolean.TRUE.equals(a.untranslated()) == Boolean.TRUE.equals(b.untranslated());
    }

    /** How reviewers know the case in their task: the company (at most 100 characters, as the platform's). */
    private static String reference(String company) {
        return company == null || company.isBlank() ? null : company;
    }

    private SponsorProcesses() {}
}
