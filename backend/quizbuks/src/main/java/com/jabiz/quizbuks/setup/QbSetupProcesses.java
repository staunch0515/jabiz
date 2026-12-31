package com.jabiz.quizbuks.setup;

import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.country.CountryCatalog;
import com.jabiz.quizbuks.country.CountryData;
import com.jabiz.quizbuks.country.QbCountries;
import com.jabiz.quizbuks.help.HelpManualDrafts;
import com.jabiz.quizbuks.help.QbHelp;
import com.jabiz.quizbuks.help.QbHelpMaterials;
import com.jabiz.quizbuks.messaging.LegalDrafts;
import com.jabiz.quizbuks.messaging.QbLegal;
import com.jabiz.quizbuks.messaging.SiteOwner;
import com.jabiz.quizbuks.wallet.QbLedger;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.approval.ApprovalEntities;
import com.jabiz.runtime.approval.ControlChanges;
import com.jabiz.runtime.ledger.LedgerEntities;
import com.jabiz.runtime.ledger.LedgerProcesses;
import com.jabiz.runtime.param.ParamEntities;
import com.jabiz.runtime.param.ParamProcesses;
import com.jabiz.runtime.process.steps.CallProcess;
import com.jabiz.runtime.process.steps.QueryEntities;
import com.jabiz.runtime.process.steps.RunTemplate;
import com.jabiz.runtime.security.SecurityEntities;
import com.jabiz.security.MfaRequirement;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;

/**
 * {@code QB_SETUP} prepares a QuizBuks installation (docs/quizbuks/plans/Q1-skeleton.md): the roles of
 * {@link QbRoles} with their permissions, the ledger accounts of {@link QbLedger}, the countries of
 * {@link CountryCatalog}, the business parameters of {@link QbParams} and the approval rules of
 * {@link QbApprovalRules} (Q4), the separation of duties of {@link QbSodRules} (Q10b) and the drafts of the legal
 * texts, marked test placeholders ({@link LegalDrafts}, Q7b).
 *
 * <p>It adds only what has never existed. Every item it makes or finds is written to {@link QbSetupRecords}, and an
 * item with a record is never added again: a role an administrator deleted or a permission revoked stays gone, and
 * a parameter keeps the value an administrator set. An item without a record is added unless it exists now or is
 * scheduled to begin (roles and grants are read as they will be, too); then it is only recorded. So it can run again
 * at any time, to add what a later phase declares. A controlled parameter ({@link QbParams#CONTROLLED}, platform
 * decision D40) cannot be created directly: setup proposes it as a controlled change, which another administrator
 * publishes (or withdraws; setup does not propose it again). Approval rules change only through controlled changes
 * too, so setup proposes them the same way; an administrator may later change, disable or delete one, and setup does
 * not propose it again. Granting permissions is platform administration, so it asks for a
 * second factor like the platform's own security processes. Every read takes the whole result (decision D32).
 */
public final class QbSetupProcesses {

    public static final String SETUP = "QB_SETUP";

    /** Far enough ahead to see every scheduled role and grant (they are scheduled in business time, not centuries). */
    static final Instant AHEAD = Instant.parse("3000-01-01T00:00:00Z");

    public record SetupInput() {}

    /**
     * @param rolesCreated     roles that did not exist
     * @param permissionsAdded permissions granted to existing or new roles
     * @param permissionsRemoved grants of the retired codes ({@link QbPermissions#RETIRED}) removed, from any role
     * @param accountsOpened   codes of the ledger accounts opened
     * @param countriesAdded   countries that did not exist
     * @param paramsCreated    keys of the business parameters declared
     * @param paramsProposed   keys of the controlled parameters proposed, for another administrator to publish
     * @param rulesProposed    codes of the approval rules, then of the separation-of-duties rules ({@link QbSodRules}, Q10b)
     *                         proposed, for another administrator to publish
     * @param proposals        the controlled changes proposed ({@code CONTROL_CHANGE_PUBLISH} takes their ids), in
     *                         the order of {@code paramsProposed}, then of {@code rulesProposed}
     * @param legalDraftsCreated the kinds of legal text whose draft was created (Q7b: marked test placeholders,
     *                         {@link LegalDrafts}); nothing is published
     * @param legalDraftIds    the keys of those drafts, in the same order ({@code QB_LEGAL_PUBLISH} takes them)
     * @param helpManualsCreated the entries whose AI help usage manual was created (F-C10b: a draft of the
     *                         repository's text, {@link HelpManualDrafts}); nothing is published
     */
    public record SetupOutput(List<String> rolesCreated, int permissionsAdded, int permissionsRemoved,
        List<String> accountsOpened,
        int countriesAdded, List<String> paramsCreated, List<String> paramsProposed, List<String> rulesProposed,
        List<String> proposals, List<String> legalDraftsCreated, List<String> legalDraftIds,
        List<String> helpManualsCreated) {}

    static final String RECORDS = "records";
    static final String ROLES = "roles";
    static final String GRANTS = "grants";
    static final String ROLES_AHEAD = "rolesAhead";
    static final String GRANTS_AHEAD = "grantsAhead";
    static final String RETIRED_GRANTS = "retiredGrants";
    static final String ACCOUNTS = "accounts";
    static final String PARAMS = "params";
    static final String COUNTRIES = "countries";
    static final String RULES = "rules";
    static final String SOD_RULES = "sodRules";
    static final String LEGAL_DOCS = "legalDocs";
    static final String HELP_MANUALS = "helpManuals";
    static final String OPEN = "open";
    static final String CREATE = "create";
    static final String PROPOSE = "propose";
    static final String PROPOSED = "proposed";
    static final String OUTPUT = "output";

    /** The whole result of a query: the platform refuses more than its maximum rather than cutting it short. */
    private static EntityQuery all(QueryPredicate predicate) {
        return EntityQuery.builder().where(predicate).limit(Integer.MAX_VALUE).build();
    }

    private static EntityQuery all() {
        return EntityQuery.builder().limit(Integer.MAX_VALUE).build();
    }

    private static List<Object> codes(List<?> items, Function<Object, String> code) {
        return new ArrayList<>(items.stream().map(code).toList());
    }

    /**
     * @param firstLaunch whether the parameters are proposed with the first launch's values ({@link FirstLaunchSwitches},
     *                    F-F10a; {@code jabiz.web.environment} production or staging) instead of the declared ones
     */
    public static ProcessDefinition<SetupInput, SetupOutput, ProcessContext> process(CountryCatalog catalog,
        boolean firstLaunch) {
        return ProcessDefinition.define(SETUP, 1, SetupInput.class, SetupOutput.class, ProcessContext.class, pb -> pb
            .description("Creates the QuizBuks roles, ledger accounts, countries, business parameters and approval "
                + "rules that have "
                + "never existed; never adds back what was removed.")
            .permissions(QbPermissions.SETUP)
            .requiresMfa(MfaRequirement.ADMINISTRATION)
            .contextFactory((start, input) -> new ProcessContext(start))
            .outputMapper(QbSetupProcesses::output)
            .step("Load what setup has seen", QueryEntities.of(QbSetupRecords.DATASET, ctx -> all(), RECORDS))
            .step("Load the roles", QueryEntities.of(SecurityEntities.ROLE_DATASET, ctx -> all(
                new QueryPredicate.In("roleCode", codes(QbRoles.all(), r -> ((QbRoles.Role) r).code()))), ROLES))
            .step("Load their permissions", QueryEntities.of(SecurityEntities.ROLE_PERMISSION_DATASET,
                ctx -> all(new QueryPredicate.In("roleId", new ArrayList<>(list(ctx, ROLES).stream()
                    .map(EntityInstance::id).toList()))), GRANTS))
            // F-S2c2b: the grants of codes that no longer exist, on any role (removed below; nothing left is nothing
            // to do). Grants of them scheduled to begin later cannot be cancelled from here (their time and version
            // are not read): the first run after they begin removes them.
            .step("Load the grants of retired codes", QueryEntities.of(SecurityEntities.ROLE_PERMISSION_DATASET,
                ctx -> all(new QueryPredicate.In("permission", new ArrayList<>(QbPermissions.RETIRED))),
                RETIRED_GRANTS))
            .step("Load the roles scheduled to begin", RunTemplate.at("qb.setup.roles", ctx -> Map.of(),
                ctx -> AHEAD, ctx -> null, ROLES_AHEAD))
            .step("Load the grants scheduled to begin", RunTemplate.at("qb.setup.grants", ctx -> Map.of(),
                ctx -> AHEAD, ctx -> null, GRANTS_AHEAD))
            .step("Load the ledger accounts", QueryEntities.of(LedgerEntities.ACCOUNT_DATASET, ctx -> all(
                new QueryPredicate.In("accountCode", codes(QbLedger.ACCOUNTS, a -> ((QbLedger.Account) a).code()))),
                ACCOUNTS))
            .step("Load the parameters", QueryEntities.of(ParamEntities.DATASET, ctx -> all(
                new QueryPredicate.In(ParamEntities.KEY, codes(QbParams.ALL, p -> ((QbParams.Param) p).key()))),
                PARAMS))
            .step("Load the countries", QueryEntities.of(QbCountries.DATASET, ctx -> all(
                new QueryPredicate.In("code", codes(catalog.countries(), c -> ((CountryData.Country) c).code()))),
                COUNTRIES))
            .step("Load the approval rules", QueryEntities.of(ApprovalEntities.RULE_DATASET, ctx -> all(
                new QueryPredicate.In("ruleCode", codes(QbApprovalRules.ALL, r -> ((QbApprovalRules.Rule) r).code()))),
                RULES))
            .step("Load the separation of duties", QueryEntities.of(ApprovalEntities.SOD_RULE_DATASET, ctx -> all(
                new QueryPredicate.In("ruleCode", codes(QbSodRules.ALL, r -> ((QbSodRules.Rule) r).code()))),
                SOD_RULES))
            .step("Load the drafts of the legal texts", QueryEntities.of(QbLegal.defaultDataset(QbLegal.DOC),
                ctx -> all(new QueryPredicate.In("kind", new ArrayList<>(QbLegal.KINDS))), LEGAL_DOCS))
            .step("Load the AI help's manuals", QueryEntities.of(
                QbHelpMaterials.defaultDataset(QbHelpMaterials.MANUAL), ctx -> all(), HELP_MANUALS))
            .compute("Add what has never existed", (metadata, ctx) -> setup(ctx, catalog.countries(), firstLaunch))
            .step("Open the ledger accounts", CallProcess.forEach(LedgerProcesses.OPEN_ACCOUNT, 1,
                ctx -> listOf(ctx, OPEN), null))
            .step("Declare the parameters", CallProcess.forEach("PARAM_CREATE", 1,
                ctx -> listOf(ctx, CREATE), null))
            .step("Propose the controlled parameters", CallProcess.forEach(ControlChanges.PROPOSE, 1,
                ctx -> listOf(ctx, PROPOSE), PROPOSED)));
    }

    private static SetupOutput output(ProcessContext ctx) {
        SetupOutput made = ctx.get(OUTPUT, SetupOutput.class);
        List<String> proposals = listOf(ctx, PROPOSED).stream()
            .map(change -> ((ControlChanges.ChangeOutput) change).changeId()).toList();
        return new SetupOutput(made.rolesCreated(), made.permissionsAdded(), made.permissionsRemoved(),
            made.accountsOpened(),
            made.countriesAdded(), made.paramsCreated(), made.paramsProposed(), made.rulesProposed(), proposals,
            made.legalDraftsCreated(), made.legalDraftIds(), made.helpManualsCreated());
    }

    static void setup(ProcessContext ctx, List<CountryData.Country> catalog, boolean firstLaunch) {
        Set<String> seen = new HashSet<>();
        list(ctx, RECORDS).forEach(record -> seen.add(record.get("itemKey")));
        Set<String> found = new HashSet<>();
        Map<String, Object> roleIds = new HashMap<>();
        for (EntityInstance role : list(ctx, ROLES)) {
            roleIds.put(role.get("roleCode"), role.id());
            found.add(QbSetupRecords.role(role.get("roleCode")));
        }
        Map<Object, String> roleCodes = new HashMap<>();
        roleIds.forEach((code, id) -> roleCodes.put(String.valueOf(id), code));
        for (EntityInstance grant : list(ctx, GRANTS)) {
            String code = roleCodes.get(String.valueOf((Object) grant.get("roleId")));
            found.add(QbSetupRecords.grant(code, grant.get("permission")));
        }
        rows(ctx, ROLES_AHEAD).forEach(row -> found.add(QbSetupRecords.role(String.valueOf(row.get("roleCode")))));
        rows(ctx, GRANTS_AHEAD).forEach(row -> found.add(QbSetupRecords.grant(String.valueOf(row.get("roleCode")),
            String.valueOf(row.get("permission")))));
        list(ctx, ACCOUNTS).forEach(account -> found.add(QbSetupRecords.account(account.get("accountCode"))));
        list(ctx, PARAMS).forEach(param -> found.add(QbSetupRecords.param(param.get(ParamEntities.KEY))));
        list(ctx, COUNTRIES).forEach(country -> found.add(QbSetupRecords.country(country.get("code"))));
        list(ctx, RULES).forEach(rule -> found.add(QbSetupRecords.approvalRule(rule.get("ruleCode"))));
        list(ctx, SOD_RULES).forEach(rule -> found.add(QbSetupRecords.sodRule(rule.get("ruleCode"))));
        list(ctx, LEGAL_DOCS).forEach(doc -> found.add(QbSetupRecords.legalDraft(doc.get("kind"))));
        list(ctx, HELP_MANUALS).forEach(manual -> found.add(QbSetupRecords.helpManual(manual.get("entry"))));

        Recorder recorder = new Recorder(ctx, seen, found);
        List<String> created = new ArrayList<>();
        int added = 0;
        for (QbRoles.Role role : QbRoles.all()) {
            if (recorder.isNew(QbSetupRecords.role(role.code()))) {
                roleIds.put(role.code(), ctx.changes().insert(SecurityEntities.ROLE, Map.of("roleCode", role.code(),
                    "labels", role.labels(), "enabled", true, "requireMfa", role.requireMfa())));
                created.add(role.code());
            }
            Object roleId = roleIds.get(role.code());
            for (String permission : role.permissions()) {
                String key = QbSetupRecords.grant(role.code(), permission);
                // A role that is gone (or only scheduled) gets nothing: its grants wait, unrecorded, for the role.
                if ((roleId != null || recorder.known(key)) && recorder.isNew(key)) {
                    ctx.changes().insert(SecurityEntities.ROLE_PERMISSION,
                        Map.of("roleId", roleId, "permission", permission));
                    added++;
                }
            }
        }

        // F-S2c2b: removing a grant grants nothing, so it is no protected change (platform D48).
        int removed = 0;
        for (EntityInstance grant : list(ctx, RETIRED_GRANTS)) {
            ctx.changes().delete(SecurityEntities.ROLE_PERMISSION, grant.id(), grant.version());
            removed++;
        }

        List<LedgerProcesses.OpenAccountInput> open = new ArrayList<>();
        for (QbLedger.Account account : QbLedger.ACCOUNTS) {
            if (recorder.isNew(QbSetupRecords.account(account.code()))) {
                open.add(new LedgerProcesses.OpenAccountInput(account.code(), account.name(), account.type()));
            }
        }

        List<ParamProcesses.CreateInput> create = new ArrayList<>();
        List<ControlChanges.ProposeInput> propose = new ArrayList<>();
        List<String> proposed = new ArrayList<>();
        for (QbParams.Param param : QbParams.ALL) {
            if (!recorder.isNew(QbSetupRecords.param(param.key()))) {
                continue;
            }
            Object value = FirstLaunchSwitches.valueFor(param, firstLaunch);
            if (QbParams.CONTROLLED.contains(param.key())) {
                Map<String, Object> values = new LinkedHashMap<>();
                values.put(ParamEntities.KEY, param.key());
                values.put(ParamEntities.KIND, param.valueKind());
                values.put(ParamEntities.VALUE, value);
                values.put(ParamEntities.DESCRIPTION, param.description());
                propose.add(new ControlChanges.ProposeInput(ParamEntities.ENTITY, null, false, values, null,
                    (firstLaunch ? "First launch value" : "First value") + " of the QuizBuks parameter, proposed by "
                        + SETUP));
                proposed.add(param.key());
            } else {
                create.add(new ParamProcesses.CreateInput(param.key(), param.valueKind(), value,
                    param.description()));
            }
        }

        int countriesAdded = 0;
        for (CountryData.Country country : catalog) {
            if (recorder.isNew(QbSetupRecords.country(country.code()))) {
                Map<String, Object> row = new LinkedHashMap<>();
                row.put("code", country.code());
                row.put("name", country.names());
                row.put("regions", country.regions());
                ctx.changes().insert(QbCountries.COUNTRY, row);
                countriesAdded++;
            }
        }

        List<String> rules = new ArrayList<>();
        for (QbApprovalRules.Rule rule : QbApprovalRules.ALL) {
            if (recorder.isNew(QbSetupRecords.approvalRule(rule.code()))) {
                Map<String, Object> values = new LinkedHashMap<>();
                values.put("ruleCode", rule.code());
                values.put("subject", rule.subject());
                values.put("condition", rule.condition());
                values.put("levels", rule.levels());
                values.put("priority", rule.priority());
                values.put("enabled", true);
                values.put("description", rule.description());
                propose.add(new ControlChanges.ProposeInput(ApprovalEntities.RULE, null, false, values, null,
                    "QuizBuks approval rule, proposed by " + SETUP));
                rules.add(rule.code());
            }
        }
        for (QbSodRules.Rule rule : QbSodRules.ALL) {
            if (recorder.isNew(QbSetupRecords.sodRule(rule.code()))) {
                Map<String, Object> values = new LinkedHashMap<>();
                values.put("ruleCode", rule.code());
                values.put("leftPermissions", String.join(",", rule.left()));
                values.put("rightPermissions", String.join(",", rule.right()));
                values.put("enabled", true);
                values.put("description", rule.description());
                propose.add(new ControlChanges.ProposeInput(ApprovalEntities.SOD_RULE, null, false, values, null,
                    "QuizBuks separation of duties, proposed by " + SETUP));
                rules.add(rule.code());
            }
        }

        // Q7b: one draft per kind of legal text, a marked test placeholder (the real texts come from the owner).
        List<String> drafts = new ArrayList<>();
        List<String> draftIds = new ArrayList<>();
        for (String kind : QbLegal.KINDS) {
            if (recorder.isNew(QbSetupRecords.legalDraft(kind))) {
                LegalDrafts.Draft draft = LegalDrafts.of(kind);
                Map<String, Object> row = new LinkedHashMap<>();
                row.put("kind", kind);
                row.put("title", draft.title());
                row.put("body", draft.body());
                draftIds.add(String.valueOf(ctx.changes().insert(QbLegal.DOC, row)));
                drafts.add(kind);
            }
        }

        // Who runs the site, empty: the content administrators fill it in, and the legal texts show it.
        if (recorder.isNew(QbSetupRecords.siteOwner())) {
            ctx.changes().insert(SiteOwner.ENTITY, Map.of("ownerKey", SiteOwner.KEY));
        }

        // F-C10b: one draft of the AI help's usage manual per entry, the repository's text (published by a content
        // administrator after reading it).
        List<String> manuals = new ArrayList<>();
        for (String entry : QbHelp.ENTRIES) {
            if (recorder.isNew(QbSetupRecords.helpManual(entry))) {
                Map<String, String> body = HelpManualDrafts.of(entry);
                Map<String, Object> row = new LinkedHashMap<>();
                row.put("entry", entry);
                row.put("body", body);
                row.put("sourceHash", HelpManualDrafts.hash(body));
                ctx.changes().insert(QbHelpMaterials.MANUAL, row);
                manuals.add(entry);
            }
        }

        ctx.put(OPEN, List.copyOf(open));
        ctx.put(CREATE, List.copyOf(create));
        ctx.put(PROPOSE, List.copyOf(propose));
        ctx.put(OUTPUT, new SetupOutput(List.copyOf(created), added, removed,
            open.stream().map(LedgerProcesses.OpenAccountInput::accountCode).toList(), countriesAdded,
            create.stream().map(ParamProcesses.CreateInput::key).toList(), List.copyOf(proposed), List.copyOf(rules),
            List.of(), List.copyOf(drafts), List.copyOf(draftIds), List.copyOf(manuals)));
    }

    /**
     * Decides each item once: an item with a record is old; one that exists (or is scheduled) without a record gets
     * its record now and is old too; anything else is new and recorded, for the caller to make.
     */
    private record Recorder(ProcessContext ctx, Set<String> seen, Set<String> found) {

        /** Whether setup has a record of the item or finds it in the data. */
        boolean known(String key) {
            return seen.contains(key) || found.contains(key);
        }

        boolean isNew(String key) {
            if (seen.contains(key)) {
                return false;
            }
            seen.add(key);
            ctx.changes().insert(QbSetupRecords.RECORD, Map.of("itemKey", key));
            return !found.contains(key);
        }
    }

    @SuppressWarnings("unchecked")
    private static List<EntityInstance> list(ProcessContext ctx, String key) {
        List<EntityInstance> found = (List<EntityInstance>) ctx.get(key);
        return found == null ? List.of() : found;
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> rows(ProcessContext ctx, String key) {
        List<Map<String, Object>> found = (List<Map<String, Object>>) ctx.get(key);
        return found == null ? List.of() : found;
    }

    private static List<?> listOf(ProcessContext ctx, String key) {
        return ctx.contains(key) ? (List<?>) ctx.get(key) : List.of();
    }

    private QbSetupProcesses() {}
}
