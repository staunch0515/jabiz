package com.jabiz.quizbuks.identity;

import com.jabiz.entity.EntityDefinition;
import com.jabiz.entity.Rules;
import com.jabiz.entity.Violation;
import com.jabiz.file.FileKind;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.content.QbContent;
import com.jabiz.quizbuks.page.QbSponsorPages;
import com.jabiz.quizbuks.page.SponsorPageCodes;
import com.jabiz.runtime.EntityInstance;
import jakarta.validation.constraints.Size;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/**
 * The Sponsor application's draft (Q119h, board S5 "先保存"): what the person typed into step ③ before submitting, kept
 * so they can come back to it. One row per person in an ordinary table, written only by {@value #SAVE} and deleted by
 * {@code QB_SPONSOR_APPLY} (the submitted application is the onboarding row; the draft has done its work) and with the
 * account ({@link SponsorErasure}). Nothing reads it but the person (their own dataset) and administrators who read
 * users; it is never reviewed and binds nothing.
 */
public final class SponsorDrafts {

    public static final String DRAFT = "QbSponsorApplicationDraft";
    public static final String SAVE = "QB_SPONSOR_APPLICATION_DRAFT_SAVE";
    public static final String DEFAULT_DATASET = "urn:jabiz:dataset:default:" + DRAFT;
    public static final String MY_DATASET = "urn:jabiz:dataset:me:" + DRAFT;

    private static final String CURRENT = "draft";

    public static final EntityDefinition ENTITY = EntityDefinition.define(DRAFT, eb -> {
        eb.physicalTable("qb_sponsor_application_draft");
        eb.primaryKey("userId");
        eb.field("userId", f -> f.physicalColumn("user_id").immutable(true).required(true)
            .asText(AccountLimits.USER_ID_LENGTH));
        // The application's fields as typed: none required (a draft may be half done); the lengths and formats of the
        // onboarding's own, so that a saved draft never fails to submit for its size alone.
        eb.field("contactName", f -> f.physicalColumn("contact_name").asText(AccountLimits.DISPLAY_NAME_LENGTH));
        eb.field("company", f -> f.physicalColumn("company").asText(AccountLimits.COMPANY_LENGTH));
        eb.field("website", f -> f.physicalColumn("website").asText(QbSponsorPages.WEBSITE_LENGTH)
            .apply(Rules.pattern(SponsorPageCodes.WEBSITE_FORMAT, QbSponsorPages.WEBSITE_PATTERN)));
        eb.field("language", f -> f.physicalColumn("language")
            .asCode(QbContent.LANGUAGE_DICTIONARY, QbContent.LANGUAGES.toArray(String[]::new)));
        eb.field("intro", f -> f.physicalColumn("intro").asText(AccountLimits.INTRO_LENGTH, true));
        // Three languages, package 2 (board S5bi, V177): the box "名字不翻译".
        eb.field("companyUntranslated", f -> f.physicalColumn("company_untranslated").asBool());
        // The avatar's file: a reference of the avatar's policy, so the platform's sweep keeps it while drafted.
        eb.field("avatar", f -> f.physicalColumn("avatar").kind(FileKind.of(QbAccounts.AVATAR_POLICY)));
        eb.field("savedAt", f -> f.physicalColumn("saved_at").required(true).processOnly()
            .asTemporal(com.jabiz.entity.TemporalRole.EVENT_TIME));
        eb.field("version", f -> f.physicalColumn("version").asVersion());
        eb.listView("default", lv -> lv.columns("userId", "company", "savedAt").filters("userId")
            .sorts("savedAt").defaultSort("savedAt", false));
    });

    /**
     * The draft as typed; every field is written as given (null clears it).
     *
     * @param language the main language of the Sponsor's content (ja, zh, en)
     */
    public record SaveInput(@Size(max = AccountLimits.DISPLAY_NAME_LENGTH) String displayName,
        @Size(max = AccountLimits.COMPANY_LENGTH) String company,
        @Size(max = QbSponsorPages.WEBSITE_LENGTH) String website, String language,
        @Size(max = AccountLimits.INTRO_LENGTH) String intro, UUID avatar, Boolean companyUntranslated) {

        /** A draft without the box "名字不翻译" (before the three languages of the name). */
        public SaveInput(String displayName, String company, String website, String language, String intro,
            UUID avatar) {
            this(displayName, company, website, language, intro, avatar, null);
        }
    }

    /** When the draft was saved. */
    public record SaveOutput(String savedAt) {}

    public static ProcessDefinition<SaveInput, SaveOutput, ProcessContext> save() {
        return ProcessDefinition.define(SAVE, 1, SaveInput.class, SaveOutput.class, ProcessContext.class, pb -> {
            pb.description("Saves the Sponsor application as typed, to submit later (Q119h, board S5).")
                .permissions(QbPermissions.SPONSOR_ME)
                .requiresVerifiedEmail()
                .contextFactory((start, input) -> AccountEditing.start(start, input, start.request().actorId()))
                .outputMapper(ctx -> ctx.get(AccountEditing.OUTPUT, SaveOutput.class));
            CallerChecks.refuseBanned(pb);
            AccountEditing.lock(pb);
            AccountEditing.loadOfUser(pb, "Load the onboarding", QbAccounts.SPONSOR, AccountEditing.SPONSORS);
            pb.step("Load the draft", com.jabiz.runtime.process.steps.QueryEntities.<ProcessContext>of(DEFAULT_DATASET,
                ctx -> AccountEditing.ofUser(AccountEditing.userId(ctx)), CURRENT));
            AccountEditing.loadFile(pb, ctx -> ctx.get(AccountEditing.INPUT, SaveInput.class).avatar());
            pb.compute("Save the draft", (metadata, ctx) -> write(ctx));
        });
    }

    private static void write(ProcessContext ctx) {
        SaveInput input = ctx.get(AccountEditing.INPUT, SaveInput.class);
        EntityInstance sponsor = first(ctx, AccountEditing.SPONSORS);
        if (sponsor != null && SponsorStatus.APPROVED.equals(sponsor.get("reviewStatus"))) {
            ctx.reject(new Violation(null, AccountCodes.SPONSOR_ALREADY_APPROVED, "The onboarding is approved "
                + "already; change the profile instead", Map.of()));
            return;
        }
        EntityInstance draft = first(ctx, CURRENT);
        String userId = AccountEditing.userId(ctx);
        AccountEditing.requireOwnFile(ctx, userId, "avatar", input.avatar(), draft == null ? null
            : draft.get("avatar"));
        if (ctx.hasViolations()) {
            return;
        }
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("contactName", blankToNull(input.displayName()));
        values.put("company", blankToNull(input.company()));
        values.put("website", blankToNull(input.website()));
        values.put("language", blankToNull(input.language()));
        values.put("intro", blankToNull(input.intro()));
        values.put("avatar", input.avatar());
        values.put("companyUntranslated", Boolean.TRUE.equals(input.companyUntranslated()) ? Boolean.TRUE : null);
        values.put("savedAt", ctx.opTime());
        if (draft == null) {
            values.put("userId", userId);
            ctx.changes().insert(DRAFT, values);
        } else {
            ctx.changes().update(DRAFT, draft.id(), draft.version(), values);
        }
        ctx.put(AccountEditing.OUTPUT, new SaveOutput(ctx.opTime().truncatedTo(ChronoUnit.SECONDS).toString()));
    }

    /** Deletes the person's draft, if any, as part of submitting the application (read into {@code key}). */
    static void delete(ProcessContext ctx, String key) {
        EntityInstance draft = first(ctx, key);
        if (draft != null) {
            ctx.changes().delete(DRAFT, draft.id(), draft.version());
        }
    }

    private static String blankToNull(String text) {
        return text == null || text.isBlank() ? null : text.strip();
    }

    @SuppressWarnings("unchecked")
    private static EntityInstance first(ProcessContext ctx, String key) {
        Object value = ctx.contains(key) ? ctx.get(key) : null;
        List<EntityInstance> rows = value instanceof List<?> list ? (List<EntityInstance>) list : List.of();
        return rows.stream().filter(Objects::nonNull).findFirst().orElse(null);
    }

    private SponsorDrafts() {}
}
