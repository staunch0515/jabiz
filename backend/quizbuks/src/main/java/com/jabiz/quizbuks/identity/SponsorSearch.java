package com.jabiz.quizbuks.identity;

import com.jabiz.entity.EntityDefinition;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinitionBuilder;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.process.steps.QueryEntities;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Function;

/**
 * The administrators' search for a Sponsor by what is typed ({@code q} of {@code qb.admin.sponsors}, the sponsor
 * picker): one row per onboarding in an ordinary table, holding only what the search matches, kept in step with the
 * onboarding in the same transaction as every write of its company, contact name or review status.
 *
 * <p>Why a table of its own: the onboarding is temporal, so {@code {{QbSponsor}}} is the {@code DISTINCT ON} of every
 * version, and a condition on its mutable company cannot use an index; with millions of Sponsors every keystroke would
 * read them all. The platform keeps no snapshot of current versions (docs/design/04 §5.3, decision D29 第 5 条): an
 * application that searches many instances by mutable fields keeps its own table. Its trigram indexes (V181) answer
 * "contains"; the template then reads the current onboardings of the rows found by their key, which Postgres pushes
 * into the {@code DISTINCT ON}.
 *
 * <p>Written only here, through the platform's {@code ctx.changes()} (an ordinary table: {@code DatasetEntityManager},
 * audited), by the onboarding's writers ({@code SponsorProcesses}, {@link DirectSponsors}); deleted with the account
 * ({@link SponsorErasure}). A process that writes an existing onboarding loads its row beforehand under the account's
 * lock ({@link #loadWithOnboarding}, {@link #load}).
 */
public final class SponsorSearch {

    public static final String SEARCH = "QbSponsorSearch";
    public static final String DEFAULT_DATASET = "urn:jabiz:dataset:default:" + SEARCH;

    /** The context key of the row loaded for the account (a list of one at most). */
    static final String ROWS = "sponsorSearch";

    public static final EntityDefinition ENTITY = EntityDefinition.define(SEARCH, eb -> {
        eb.physicalTable("qb_sponsor_search");
        eb.primaryKey("userId");
        eb.field("userId", f -> f.physicalColumn("user_id").immutable(true).required(true)
            .asText(AccountLimits.USER_ID_LENGTH));
        // The onboarding's key: the template reads the current onboardings by it, the one column Postgres can push into
        // the DISTINCT ON of the versions. Not a reference: the row follows the onboarding, never holds it.
        eb.field("onboardingId", f -> f.physicalColumn("onboarding_id").immutable(true).required(true)
            .asSemanticIdentity("urn:jabiz:entity:quizbuks:sponsor"));
        eb.field("company", f -> f.physicalColumn("company").required(true).asText(AccountLimits.COMPANY_LENGTH));
        eb.field("contactName", f -> f.physicalColumn("contact_name").required(true)
            .asText(AccountLimits.DISPLAY_NAME_LENGTH));
        eb.field("reviewStatus", f -> f.physicalColumn("review_status").required(true)
            .asCode(QbAccounts.REVIEW_STATUS_DICTIONARY, SponsorStatus.ALL.toArray(String[]::new)));
        eb.field("version", f -> f.physicalColumn("version").asVersion());
        eb.listView("default", lv -> lv.columns("userId", "company", "contactName", "reviewStatus")
            .filters("userId", "reviewStatus").sorts("company").defaultSort("company", true));
    });

    private SponsorSearch() {}

    /** The query of the account's row, for a {@link QueryEntities#all} step beside the onboarding's. */
    static QueryEntities.Metadata<ProcessContext> query(Function<ProcessContext, String> userId) {
        return QueryEntities.query(DEFAULT_DATASET, ctx -> AccountEditing.ofUser(userId.apply(ctx)), ROWS);
    }

    /** Loads the onboarding (into {@code AccountEditing.SPONSORS}) and this row of the account, in one step. */
    static <I, O> void loadWithOnboarding(ProcessDefinitionBuilder<I, O, ProcessContext> pb) {
        pb.step("Load the onboarding", QueryEntities.<ProcessContext>all(
            QueryEntities.query(QbAccounts.defaultDataset(QbAccounts.SPONSOR),
                ctx -> AccountEditing.ofUser(AccountEditing.userId(ctx)), AccountEditing.SPONSORS),
            query(AccountEditing::userId)));
    }

    /** Loads this row of the user {@code userId} gives (none for none). */
    static <I, O> void load(ProcessDefinitionBuilder<I, O, ProcessContext> pb, Function<ProcessContext, String> userId) {
        pb.step("Load the sponsor's search row", QueryEntities.<ProcessContext>of(DEFAULT_DATASET,
            ctx -> AccountEditing.ofUser(userId.apply(ctx)), ROWS));
    }

    /**
     * Puts the onboarding's searched values into its row: inserts it, updates it when a value changed, or leaves it.
     * The row must have been loaded unless the onboarding is new (no row can exist without one).
     *
     * @param newOnboarding whether the onboarding is inserted in this transaction
     */
    static void put(ProcessContext ctx, boolean newOnboarding, String userId, UUID onboardingId, String company,
        String contactName, String reviewStatus) {
        if (!ctx.contains(ROWS) && !newOnboarding) {
            throw new IllegalStateException("The sponsor's search row was not loaded before writing the onboarding");
        }
        EntityInstance row = ctx.contains(ROWS) ? AccountEditing.first(ctx, ROWS) : null;
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("company", company);
        values.put("contactName", contactName);
        values.put("reviewStatus", reviewStatus);
        if (row == null) {
            values.put("userId", userId);
            values.put("onboardingId", onboardingId);
            ctx.changes().insert(SEARCH, values);
            return;
        }
        boolean same = values.entrySet().stream().allMatch(e -> Objects.equals(e.getValue(), row.get(e.getKey())));
        if (!same) {
            ctx.changes().update(SEARCH, row.id(), row.version(), values);
        }
    }
}
