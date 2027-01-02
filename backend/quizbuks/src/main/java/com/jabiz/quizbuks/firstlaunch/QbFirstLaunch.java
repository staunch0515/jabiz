package com.jabiz.quizbuks.firstlaunch;

import com.jabiz.firstlaunch.FirstLaunchAccount;
import com.jabiz.firstlaunch.FirstLaunchConfig;
import com.jabiz.firstlaunch.FirstLaunchHandler;
import com.jabiz.firstlaunch.FirstLaunchProblem;
import com.jabiz.firstlaunch.FirstLaunchResults;
import com.jabiz.firstlaunch.FirstLaunchStep;
import com.jabiz.i18n.MessageCatalog;
import com.jabiz.quizbuks.achievement.AchievementProcesses;
import com.jabiz.quizbuks.audience.AudiencePlugins;
import com.jabiz.quizbuks.audience.AudiencePricingProcesses;
import com.jabiz.quizbuks.fee.DistributionPrices;
import com.jabiz.quizbuks.fee.ExposurePrices;
import com.jabiz.quizbuks.messaging.LegalProcesses;
import com.jabiz.quizbuks.messaging.QbLegal;
import com.jabiz.quizbuks.operator.OperatorProcesses;
import com.jabiz.quizbuks.page.ProfilePackage;
import com.jabiz.quizbuks.page.SponsorPageProcesses;
import com.jabiz.quizbuks.publishing.PublicationLifecycle;
import com.jabiz.quizbuks.publishing.PublicationProcesses;
import com.jabiz.quizbuks.publishing.RewardMethodProcesses;
import com.jabiz.quizbuks.reward.DigitalCodeProcesses;
import com.jabiz.quizbuks.setup.FirstLaunchParams;
import com.jabiz.quizbuks.setup.FirstLaunchSwitches;
import com.jabiz.quizbuks.setup.QbApprovalRules;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.quizbuks.setup.QbSetupProcesses;
import com.jabiz.quizbuks.setup.QbSodRules;
import com.jabiz.quizbuks.sponsorpackage.PackageImportProcesses;
import com.jabiz.quizbuks.sponsorpackage.PackagePlan;
import com.jabiz.quizbuks.sponsorpackage.PackageStepInputs;
import com.jabiz.quizbuks.tree.TreeProcesses;
import com.jabiz.runtime.approval.ControlChanges;
import com.jabiz.runtime.param.ParamProcesses;
import com.jabiz.runtime.process.ProcessRegistry;
import com.jabiz.runtime.web.JabizWebProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;
import java.util.stream.Stream;

/**
 * QuizBuks's part of the first launch (F-LAUNCH, docs/quizbuks/plans/impl/F-LAUNCH.md sections 2.3 and 7.2): reads
 * {@code operators}, {@code sponsors} and {@code params} of the configuration, checks them, and gives the steps of
 * the content phase after the platform has made the accounts:
 * <ol>
 *   <li>{@code QB_SETUP}; the initial values of the parameters (the configured settable ones, the money switches at
 *       their first launch's values) and the approval rules, published by the platform's first-launch publication
 *       (D82); separation of duties and the switches that wait for a decision stay proposals;</li>
 *   <li>each operator with its lead as its own sponsor ({@code QB_OPERATOR_SAVE}); each other sponsor account made
 *       one of its operator's sponsors ({@code QB_FIRST_LAUNCH_SPONSOR}, Q119m); each sponsor's reward methods;</li>
 *   <li>each sponsor's package, imported as the sponsor (acting): its files stored, then each step of the import
 *       the sponsor page would run, the publications with the configuration's reward and times, and the made-up
 *       codes of a sample's digital prize (Q119m, never on production);</li>
 *   <li>the page and the graphs submitted as the sponsor, approved by the first launch, and waited for; then the
 *       publications, the same way.</li>
 * </ol>
 * Nothing moves money (section 4): the checks refuse what would. An offline or digital prize moves none.
 */
@Component
public class QbFirstLaunch implements FirstLaunchHandler {

    private static final Logger LOG = LoggerFactory.getLogger(QbFirstLaunch.class);

    /** The processes a step runs as a sponsor (section 6.3: the platform refuses any other). */
    static final Set<String> ACTING = Set.of(PackageImportProcesses.START, PackageImportProcesses.STEP,
        SponsorPageProcesses.SUBMIT, TreeProcesses.SUBMIT, PublicationLifecycle.SUBMIT, DigitalCodeProcesses.LOAD,
        AchievementProcesses.SAVE);

    /** The prefix of the made-up codes of a sample's digital prize (Q119m). */
    static final String SAMPLE_CODE = "SAMPLE-";

    private static final String MESSAGES = "qb.firstLaunch.";

    /**
     * The key of an account's one step once it is ready ({@link QbFirstLaunchChecks} keeps an account to one
     * operator). The platform records the key and refuses one that holds the account's key (its user's name), which
     * is made of letters, digits, '-' and '_': this key has none of them, so no account's key is in it.
     */
    public static final String MEMBER_STEP = "::";

    private final JsonMapper json;
    private final MessageCatalog messages;
    private final Clock clock;
    private final JabizWebProperties web;
    /** The package last read for a file step: each of its files is picked out of the same bytes. */
    private final AtomicReference<QbPackages.Package> lastPackage = new AtomicReference<>();
    /** The processes, to find what they load as required ({@link QbFirstLaunchChecks#requiredParams}); none in tests. */
    private final ObjectProvider<ProcessRegistry> processes;

    public QbFirstLaunch(JsonMapper json, MessageCatalog messages, Clock clock, JabizWebProperties web) {
        this(json, messages, clock, web, null);
    }

    @Autowired
    public QbFirstLaunch(JsonMapper json, MessageCatalog messages, Clock clock, JabizWebProperties web,
        ObjectProvider<ProcessRegistry> processes) {
        this.json = json;
        this.messages = messages;
        this.clock = clock;
        this.web = web;
        this.processes = processes;
    }

    @Override
    public String name() {
        return "QuizBuks";
    }

    @Override
    public List<FirstLaunchProblem> validate(FirstLaunchConfig config) {
        QbFirstLaunchConfig sections = QbFirstLaunchConfig.of(config);
        Locale locale = locale(config);
        // Warnings stop nothing; they are logged here, before anything is written, in the dry run and the run alike.
        QbFirstLaunchChecks.warnings(config, sections, path -> packageAt(config, path)).forEach(warning -> LOG.warn("First launch: warning: {}",
            new FirstLaunchProblem(warning.location(), say(locale, "problem." + warning.code(), warning.params()),
                say(locale, "fix." + warning.code(), warning.params())).format()));
        List<QbFirstLaunchChecks.Problem> problems = new ArrayList<>(QbFirstLaunchChecks.check(config, sections,
            path -> packageAt(config, path), clock.instant(), web.production()));
        ProcessRegistry registry = processes == null ? null : processes.getIfAvailable();
        if (registry != null) {
            problems.addAll(QbFirstLaunchChecks.requiredParams(QbFirstLaunchChecks.requiredReads(registry.all()),
                QbFirstLaunchChecks.inEffect(sections.params().keySet())));
        }
        return problems.stream()
            .map(problem -> new FirstLaunchProblem(problem.location(),
                say(locale, "problem." + problem.code(), problem.params()),
                say(locale, "fix." + problem.code(), problem.params())))
            .toList();
    }

    @Override
    public Set<String> actingProcesses() {
        return ACTING;
    }

    /** The waiting phase's steps: only adding the configured members to their operators. */
    @Override
    public Set<String> accountReadyProcesses() {
        return Set.of(QbFirstLaunchProcesses.MEMBER);
    }

    /**
     * Once an account's own roles are in effect (its address verified by the invitation, a second factor bound): it
     * joins each operator that names it among its members (plan section 5.2). The operator is found by its lead, as
     * the waiting phase keeps no output of the content phase.
     */
    @Override
    public List<FirstLaunchStep> whenAccountReady(FirstLaunchConfig config, FirstLaunchAccount account,
        FirstLaunchResults results) {
        List<FirstLaunchStep> steps = new ArrayList<>();
        for (QbFirstLaunchConfig.Operator operator : QbFirstLaunchConfig.of(config).operators()) {
            if (operator.members().contains(account.key())) {
                steps.add(FirstLaunchStep.run(MEMBER_STEP, QbFirstLaunchProcesses.MEMBER,
                    ready -> new QbFirstLaunchProcesses.MemberInput(ready.userId(operator.lead()),
                        ready.userId(account.key())))
                    // Shown in the log and the run's report: in the configuration's language, as the plan's steps.
                    .describedAs(say(locale(config), "step.member", Map.of("operator", operator.name()))));
                break;
            }
        }
        return steps;
    }

    @Override
    public Set<String> filePolicies() {
        return QbPackages.POLICIES;
    }

    /** The parameters whose proposals the run publishes, and the approval rules. */
    @Override
    public Set<String> publishableControlKeys() {
        Set<String> keys = new LinkedHashSet<>(switchesAtLaunch().keySet());
        keys.addAll(asDeclared());
        QbApprovalRules.ALL.forEach(rule -> keys.add(rule.code()));
        // Declared always (this has no configuration); the plan publishes them only when no account conflicts.
        QbSodRules.ALL.forEach(rule -> keys.add(rule.code()));
        keys.addAll(GATE_PARAMS.values());
        keys.add(QbParams.BECOME_SPONSOR_PUBLICATION);
        keys.add(QbParams.ACHIEVEMENT_OFFICIAL_OWNER);
        keys.add(QbParams.EXPOSURE_VIDEO_FREE_PUBLISHERS);
        return keys;
    }

    @Override
    public List<FirstLaunchStep> plan(FirstLaunchConfig config) {
        QbFirstLaunchConfig sections = QbFirstLaunchConfig.of(config);
        Instant launch = clock.instant();
        String reason = "First launch configuration " + config.hash().substring(0, Math.min(12,
            config.hash().length()));
        List<FirstLaunchStep> steps = new ArrayList<>();
        steps.add(FirstLaunchStep.run(SETUP, QbSetupProcesses.SETUP, results -> new QbSetupProcesses.SetupInput())
            .describedAs("QB_SETUP: roles, ledger accounts, parameters, approval rules"));
        params(sections, reason, steps);
        for (QbApprovalRules.Rule rule : QbApprovalRules.ALL) {
            steps.add(FirstLaunchStep.run("qb:rule:" + rule.code(), ControlChanges.FIRST_LAUNCH_PUBLISH,
                results -> new ControlChanges.ChangeInput(proposal(results, rule.code(), true)))
                .describedAs("Approval rule " + rule.code()));
        }
        sodSteps(config, steps);
        aiNoticeSteps(config, sections, steps);
        helpSteps(config, steps);
        for (QbFirstLaunchConfig.Operator operator : sections.operators()) {
            FirstLaunchAccount lead = config.account(operator.lead()).orElseThrow();
            steps.add(FirstLaunchStep.run(operatorStep(operator), OperatorProcesses.SAVE,
                results -> new OperatorProcesses.SaveInput(null, operator.name(), lead.name() == null
                    ? operator.name() : lead.name(), lead.email(), null, null, null, language(lead, config),
                    results.userId(lead.key()), operator.isDefault() ? Boolean.TRUE : null))
                .describedAs("Operator " + operator.name() + (operator.isDefault() ? " (default)" : "")
                    + ", lead " + lead.key()));
        }
        // Q127 (rule 2): the official account's Exposure videos pay no exposure fee. The official Sponsor is the default
        // operator's lead (as the map's official owner); the list takes effect with the first launch, no one publishes
        // it afterwards (the requester: a reset publishes everything itself).
        sections.defaultOperator().ifPresent(operator -> steps.add(FirstLaunchStep.run(VIDEO_FREE_STEP,
            QbFirstLaunchProcesses.GATE, results -> new QbFirstLaunchProcesses.GateInput(
                QbParams.EXPOSURE_VIDEO_FREE_PUBLISHERS, results.userId(operator.lead()), reason))
            .describedAs("Parameter " + QbParams.EXPOSURE_VIDEO_FREE_PUBLISHERS + " = the default operator's lead")));
        // The official platform map first (the requester, 2026-12-13): the official quizzes are bound to its nodes when
        // the packages are imported, which needs them in effect.
        if (sections.platformMap() != null) {
            platformMapSteps(sections, reason, steps);
        }
        List<Sponsored> sponsored = new ArrayList<>();
        for (QbFirstLaunchConfig.Sponsor sponsor : sections.sponsors()) {
            QbFirstLaunchConfig.Operator operator = sections.operator(sponsor.operator()).orElseThrow();
            Sponsored made = new Sponsored(operator, sponsor, packageAt(config, sponsor.packagePath()));
            if (sponsor.account() != null) {
                FirstLaunchAccount account = config.account(sponsor.account()).orElseThrow();
                ProfilePackage.Basics basics = basics(made.pkg());
                String name = account.name() == null || account.name().isBlank() ? account.key() : account.name();
                String contact = basics != null && basics.contactName() != null && !basics.contactName().isBlank()
                    ? basics.contactName() : name;
                String company = basics != null && basics.company() != null && !basics.company().isBlank()
                    ? basics.company() : name;
                steps.add(FirstLaunchStep.run(made.prefix() + "sponsor", QbFirstLaunchProcesses.SPONSOR,
                    results -> new QbFirstLaunchProcesses.SponsorInput(results.userId(operator.lead()),
                        results.userId(account.key()), contact, company, companyLanguage(made.pkg()),
                        basics == null || basics.company() == null || basics.company().isBlank() ? null
                            : basics.companyNames()))
                    .describedAs("Sponsor " + company + " of the operator " + operator.name()));
            }
            steps.add(FirstLaunchStep.run(made.prefix() + "rewards", RewardMethodProcesses.SET,
                results -> new RewardMethodProcesses.SetInput(results.userId(made.account()),
                    sponsor.rewardMethods(), reason))
                .describedAs("Reward methods of " + operator.key() + "'s sponsor"
                    + (sponsor.account() == null ? "" : " " + (sponsor.index() + 1))));
            sponsored.add(made);
            importSteps(made, launch, steps);
        }
        // The page and the graphs first: a publication is submitted once the node it is bound to is in effect.
        for (Sponsored made : sponsored) {
            if (hasPage(made.pkg())) {
                steps.add(made.acting(FirstLaunchStep.run(made.prefix() + "page", SponsorPageProcesses.SUBMIT,
                    results -> new SponsorPageProcesses.SubmitInput(null))).describedAs("Submit the sponsor page"));
            }
            for (PackagePlan.Step step : made.pkg().planned().steps()) {
                if (step instanceof PackagePlan.Step.TreeStep tree) {
                    steps.add(made.acting(FirstLaunchStep.run(made.prefix() + "submit:" + tree.key(),
                        TreeProcesses.SUBMIT, results -> new TreeProcesses.TreeInput(String.valueOf(
                            made.result(results, tree.key()).get("treeId")), null)))
                        .describedAs("Submit the graph " + tree.key()));
                }
            }
        }
        steps.add(FirstLaunchStep.run("qb:approve:content", QbFirstLaunchProcesses.APPROVE,
            results -> new QbFirstLaunchProcesses.ApproveInput()).describedAs("Approve the pages and graphs"));
        steps.add(FirstLaunchStep.await("qb:wait:content", QbFirstLaunchProcesses.READY,
            results -> ready(sponsored, results, false)).describedAs("Wait for the pages and graphs"));
        // Q124: the gate quiz of becoming a Sponsor is named before it is submitted: its submission asks no reward of
        // it because it is the one the parameter names (PublicationEditing.gatePublication). Not live yet, it opens
        // nothing: the Sponsor entry needs its pass, which nobody has before it is live.
        for (Sponsored made : sponsored) {
            for (PackagePlan.Step step : made.pkg().planned().steps()) {
                if (step instanceof PackagePlan.Step.PublicationStep publication
                    && made.sponsor().publications().get(publication.name()) != null
                    && made.sponsor().publications().get(publication.name()).sponsorGate()) {
                    steps.add(FirstLaunchStep.run("qb:gate:sponsor", QbFirstLaunchProcesses.GATE,
                        results -> new QbFirstLaunchProcesses.GateInput(QbParams.BECOME_SPONSOR_PUBLICATION,
                            publicationId(made, results, publication.key()).toString(), reason))
                        .describedAs("Gate " + QbParams.BECOME_SPONSOR_PUBLICATION + " = the publication "
                            + publication.name()));
                }
            }
        }
        for (Sponsored made : sponsored) {
            for (PackagePlan.Step step : made.pkg().planned().steps()) {
                if (step instanceof PackagePlan.Step.PublicationStep publication) {
                    steps.add(made.acting(FirstLaunchStep.run(made.prefix() + "submit:" + publication.key(),
                        PublicationLifecycle.SUBMIT, results -> new PublicationProcesses.PublicationRef(
                            publicationId(made, results, publication.key()), null)))
                        .describedAs("Submit the publication " + publication.name()));
                }
            }
        }
        steps.add(FirstLaunchStep.run("qb:approve:publications", QbFirstLaunchProcesses.APPROVE,
            results -> new QbFirstLaunchProcesses.ApproveInput()).describedAs("Approve the publications"));
        steps.add(FirstLaunchStep.await("qb:wait:publications", QbFirstLaunchProcesses.READY,
            results -> ready(sponsored, results, true)).describedAs("Wait for the publications to go live"));
        // Once the official quizzes are live: the gates name their nodes, so nobody is shut out by a gate that has no
        // quiz to light it.
        if (sections.platformMap() != null) {
            for (String gate : QbFirstLaunchConfig.GATES) {
                sections.platformMap().gateNode(gate).ifPresent(node -> steps.add(FirstLaunchStep.run(
                    "qb:gate:" + gate, QbFirstLaunchProcesses.GATE, results -> new QbFirstLaunchProcesses.GateInput(
                        GATE_PARAMS.get(gate), mapTreeId(results) + "/" + mapNodeId(results, node.key()), reason))
                    .describedAs("Gate " + GATE_PARAMS.get(gate) + " = the platform map's node " + node.key())));
            }
        }
        // The launch's prices last: a price applies to what is submitted after it, so the run's own publications
        // (the official ones, free of charge) are not charged and the run moves no money (section 4).
        sections.operators().forEach(operator -> priceSteps(operator, steps));
        // Last: once the terms and the privacy policy are in effect, the run's Sponsors could not submit before
        // accepting them, and accepting is the person's own act; each accepts at their first sign-in.
        legalTextSteps(config, sections, steps);
        return steps;
    }

    /** The parameter each gate of the official platform map names. */
    static final Map<String, String> GATE_PARAMS = Map.of(
        QbFirstLaunchConfig.GATE_SCHOLAR, QbParams.TREE_GATE_SCHOLAR,
        QbFirstLaunchConfig.GATE_REFERRER, QbParams.TREE_GATE_REFERRER);
    // Becoming a Sponsor: its official quiz is no node of the map (the requester, 2026-12-13, ㊸ v264). The gate before
    // onboarding is named by the publication (sponsorGate: true, qb.become-sponsor.publication, Q124).

    static final String OFFICIAL_OWNER_STEP = "qb:map:official-owner";
    static final String VIDEO_FREE_STEP = "qb:video:free-publishers";

    static String achievementStep(String key) {
        return "qb:map:achievement:" + key;
    }

    /** A condition as written, with each achievement named by its key replaced by the id its step gave. */
    @SuppressWarnings("unchecked")
    static Map<String, Object> achievementIds(Map<String, Object> condition, FirstLaunchResults results) {
        Map<String, Object> copy = new LinkedHashMap<>(condition);
        if (copy.get("achievement") != null) {
            copy.put("achievement", results.output(achievementStep(String.valueOf(copy.get("achievement"))),
                AchievementProcesses.AchievementOutput.class).achievementId());
        }
        if (copy.get("items") instanceof List<?> items) {
            copy.put("items", items.stream().map(item -> item instanceof Map<?, ?> m
                ? (Object) achievementIds((Map<String, Object>) m, results) : item).toList());
        }
        return copy;
    }

    static final String MAP_CREATE = "qb:map:create";
    static final String MAP_SAVE = "qb:map:save";

    /**
     * The official platform map, lit by Takers: made and saved as the system (which writes the platform's templates),
     * submitted, approved by the first launch and waited for.
     */
    private void platformMapSteps(QbFirstLaunchConfig sections, String reason, List<FirstLaunchStep> steps) {
        QbFirstLaunchConfig.PlatformMap map = sections.platformMap();
        if (!map.achievements().isEmpty()) {
            // The official Sponsor (the default operator's lead) first: the map's conditions may name only its
            // achievements, and its achievements alone may count every publisher's answers.
            String lead = sections.defaultOperator().orElseThrow().lead();
            steps.add(FirstLaunchStep.run(OFFICIAL_OWNER_STEP, QbFirstLaunchProcesses.GATE,
                results -> new QbFirstLaunchProcesses.GateInput(QbParams.ACHIEVEMENT_OFFICIAL_OWNER,
                    results.userId(lead), reason))
                .describedAs("Parameter " + QbParams.ACHIEVEMENT_OFFICIAL_OWNER + " = the default operator's lead"));
            for (QbFirstLaunchConfig.MapAchievement achievement : map.achievements()) {
                steps.add(FirstLaunchStep.run(achievementStep(achievement.key()), AchievementProcesses.SAVE,
                    results -> new AchievementProcesses.SaveInput(null, null, texts(achievement.name()),
                        achievement.description() == null ? null : texts(achievement.description()),
                        achievement.recordRule()))
                    .asAccount(lead).describedAs("Official achievement " + achievement.key()));
            }
        }
        Map<String, String> name = texts(map.name());
        Map<String, String> description = map.description() == null ? null : texts(map.description());
        steps.add(FirstLaunchStep.run(MAP_CREATE, TreeProcesses.CREATE, results -> new TreeProcesses.CreateInput(
            com.jabiz.quizbuks.tree.QbTrees.PLATFORM, com.jabiz.quizbuks.tree.QbTrees.TAKER, name, description))
            .describedAs("Create the official platform map"));
        steps.add(FirstLaunchStep.run(MAP_SAVE, TreeProcesses.SAVE, results -> {
            TreeProcesses.TreeOutput created = results.output(MAP_CREATE, TreeProcesses.TreeOutput.class);
            List<TreeProcesses.NodeInput> nodes = map.nodes().stream().map(node -> new TreeProcesses.NodeInput(null,
                node.key(), texts(node.name()), node.description() == null ? null : texts(node.description()),
                achievementIds(node.conditionOrPassed(), results))).toList();
            return new TreeProcesses.SaveInput(created.treeId(), created.revision(), name, description, nodes);
        }).describedAs("Save the official platform map's nodes"));
        steps.add(FirstLaunchStep.run("qb:map:submit", TreeProcesses.SUBMIT,
            results -> new TreeProcesses.TreeInput(mapTreeId(results), null)).describedAs("Submit the platform map"));
        steps.add(FirstLaunchStep.run("qb:approve:map", QbFirstLaunchProcesses.APPROVE,
            results -> new QbFirstLaunchProcesses.ApproveInput()).describedAs("Approve the platform map"));
        steps.add(FirstLaunchStep.await("qb:wait:map", QbFirstLaunchProcesses.READY,
            results -> new QbFirstLaunchProcesses.ReadyInput(List.of(mapTreeId(results)), List.of(), List.of()))
            .describedAs("Wait for the platform map"));
    }

    private static String mapTreeId(FirstLaunchResults results) {
        return results.output(MAP_CREATE, TreeProcesses.TreeOutput.class).treeId();
    }

    private static String mapNodeId(FirstLaunchResults results, String key) {
        String id = results.output(MAP_SAVE, TreeProcesses.TreeOutput.class).nodeIds().get(key);
        if (id == null) {
            throw new IllegalStateException("The platform map has no node " + key);
        }
        return id;
    }

    /** A name by language as the configuration writes it, as text. */
    private static Map<String, String> texts(Map<String, Object> written) {
        Map<String, String> texts = new LinkedHashMap<>();
        written.forEach((language, text) -> {
            if (text != null && !String.valueOf(text).isBlank()) {
                texts.put(language, String.valueOf(text).strip());
            }
        });
        return texts;
    }

    @Override
    public List<String> remaining(FirstLaunchConfig config) {
        QbFirstLaunchConfig sections = QbFirstLaunchConfig.of(config);
        Locale locale = locale(config);
        List<String> remaining = new ArrayList<>();
        // The texts the run did not publish (the AI notice it always publishes): still test placeholders.
        if (!sections.legalTexts().keySet().containsAll(QbFirstLaunchConfig.LEGAL_TEXT_KEYS.values())) {
            remaining.add(say(locale, "remaining.legal", Map.of()));
        }
        sections.operators().forEach(operator -> remaining.add(say(locale, "remaining.join",
            Map.of("account", operator.lead()))));
        sections.sponsors().stream().filter(sponsor -> sponsor.account() != null)
            .forEach(sponsor -> remaining.add(say(locale, "remaining.joinSponsor",
                Map.of("account", sponsor.account()))));
        if (!publishesSod(config)) {
            remaining.add(say(locale, "remaining.sod", Map.of()));
        }
        // The requester, 2026-12-16: the AI is on after a reset; each Sponsor is still granted it (Q125).
        remaining.add(say(locale, "remaining.aiGrant", Map.of()));
        FirstLaunchSwitches.ALL.stream().filter(row -> row.prerequisite() != null)
            .forEach(row -> remaining.add(say(locale, "remaining.prerequisite",
                Map.of("key", row.key(), "prerequisite", row.prerequisite()))));
        remaining.add(say(locale, "remaining.verification", Map.of()));
        remaining.add(say(locale, "remaining.money", Map.of()));
        return remaining;
    }

    // ---- steps ------------------------------------------------------------------------------------------------------

    static String sodStep(String code) {
        return "qb:sod:" + code;
    }

    /**
     * Whether the run publishes the separation-of-duties rules: when no configured account would hold both sides of
     * one ({@link QbFirstLaunchChecks#sodConflicts}; the requester, 2026-12-24, role-separated accounts). Automatic,
     * no switch: the accounts decide it, and the dry run warns of each conflict that keeps them proposals.
     */
    static boolean publishesSod(FirstLaunchConfig config) {
        return QbFirstLaunchChecks.sodConflicts(config).isEmpty();
    }

    /**
     * The separation-of-duties rules, published as {@code QB_SETUP} proposed them, right after its roles and the
     * approval rules exist: the configured roles are granted later (the waiting phase), each grant then checked against
     * them ({@code SOD_CONFLICT}), which the accounts were checked to pass.
     */
    private static void sodSteps(FirstLaunchConfig config, List<FirstLaunchStep> steps) {
        if (!publishesSod(config)) {
            return;
        }
        for (QbSodRules.Rule rule : QbSodRules.ALL) {
            steps.add(FirstLaunchStep.run(sodStep(rule.code()), ControlChanges.FIRST_LAUNCH_PUBLISH,
                results -> new ControlChanges.ChangeInput(proposal(results, rule.code(), true)))
                .describedAs("Separation of duties " + rule.code()));
        }
    }

    static final String SETUP = "qb:setup";

    /**
     * A sponsor with its operator and package, and the keys of its steps: the lead's own sponsor's are
     * {@code qb:<operator>:…}, another account's {@code qb:<operator>:s<entry>:…} (Q119m; the account's key is never in
     * a step key, which the platform records).
     */
    private record Sponsored(QbFirstLaunchConfig.Operator operator, QbFirstLaunchConfig.Sponsor sponsor,
        QbPackages.Package pkg) {

        String prefix() {
            return "qb:" + operator.key() + ":" + (sponsor.account() == null ? "" : "s" + sponsor.index() + ":");
        }

        /** The account the sponsor is: another account of the run, or the operator's lead. */
        String account() {
            return sponsor.account() != null ? sponsor.account() : operator.lead();
        }

        String stepKey(String importStep) {
            return prefix() + "import:" + importStep;
        }

        FirstLaunchStep acting(FirstLaunchStep step) {
            return step.asAccount(account());
        }

        /** What an import step made ({@code StepOutput.result}). */
        Map<String, Object> result(FirstLaunchResults results, String importStep) {
            return results.output(stepKey(importStep), PackageImportProcesses.StepOutput.class).result();
        }
    }

    /** Why the first launch sets an operator's prices (the audit keeps it). */
    static final String PRICE_REASON = "首发：上线价目";

    /**
     * The operator's price lists at launch (the requester, 2026-12-23), each by the headquarters' own process run as
     * the system, as finance would save it (its range checks apply: the parameters are published before), after the
     * run's publications are live (prices apply to what is submitted afterwards, so they cost nothing): the
     * distribution price, the audience price list (every kind of rule at the written daily price; which are open and
     * which are charged for stay as {@code QB_SETUP} has them) and the exposure price.
     */
    private static void priceSteps(QbFirstLaunchConfig.Operator operator, List<FirstLaunchStep> steps) {
        QbFirstLaunchConfig.Prices prices = operator.prices();
        if (prices == null) {
            return;
        }
        String step = operatorStep(operator);
        if (prices.distribution() != null) {
            Map<String, Object> d = prices.distribution();
            steps.add(FirstLaunchStep.run(step + ":price:distribution", DistributionPrices.SET,
                results -> new DistributionPrices.PriceInput(operatorId(results, step),
                    QbFirstLaunchConfig.Prices.decimal(d, "rate"), QbFirstLaunchConfig.Prices.decimal(d, "unitFloor"),
                    QbFirstLaunchConfig.Prices.decimal(d, "unitCeiling"),
                    QbFirstLaunchConfig.Prices.decimal(d, "minimumDeposit"), PRICE_REASON))
                .describedAs("Distribution price of the operator " + operator.name()));
        }
        if (prices.audience() != null) {
            long daily = QbFirstLaunchConfig.Prices.decimal(prices.audience(), "dailyPrice").longValueExact();
            long minimum = QbFirstLaunchConfig.Prices.decimal(prices.audience(), "minimumFee").longValueExact();
            steps.add(FirstLaunchStep.run(step + ":price:audience", AudiencePricingProcesses.PRICES_SET,
                results -> new AudiencePricingProcesses.PricesInput(operatorId(results, step), minimum,
                    Stream.concat(AudiencePlugins.ALL.stream().map(AudiencePlugins.Plugin::key),
                        SEEDED_CONDITIONS.stream())
                        .map(rule -> new AudiencePricingProcesses.PriceInput(rule, daily)).toList(), PRICE_REASON))
                .describedAs("Audience price list of the operator " + operator.name()));
        }
        if (prices.exposure() != null) {
            steps.add(FirstLaunchStep.run(step + ":price:exposure", ExposurePrices.SET,
                results -> new ExposurePrices.PriceInput(operatorId(results, step),
                    QbFirstLaunchConfig.Prices.decimal(prices.exposure(), "unit"), PRICE_REASON))
                .describedAs("Exposure price of the operator " + operator.name()));
        }
    }

    private static String operatorId(FirstLaunchResults results, String operatorStep) {
        return results.output(operatorStep, OperatorProcesses.SaveOutput.class).operatorId();
    }

    private static String operatorStep(QbFirstLaunchConfig.Operator operator) {
        return "qb:operator:" + operator.key();
    }

    /** The conditions kept as data that a new system comes with (the migration V192). */
    private static final List<String> SEEDED_CONDITIONS = List.of("age", "gender", "occupation", "interest");

    /**
     * The money switches with the value the run puts into effect ({@link FirstLaunchSwitches.Row#valueAtLaunch}): their
     * first launch's value, and off for those that wait for a prerequisite (the requester, 2026-12-15).
     */
    static Map<String, Object> switchesAtLaunch() {
        Map<String, Object> values = new LinkedHashMap<>();
        FirstLaunchSwitches.ALL.stream().filter(row -> row.valueAtLaunch() != null)
            .forEach(row -> values.put(row.key(), row.valueAtLaunch()));
        return values;
    }

    private static void params(QbFirstLaunchConfig sections, String reason, List<FirstLaunchStep> steps) {
        Map<String, Object> values = new LinkedHashMap<>(switchesAtLaunch());
        values.putAll(QbFirstLaunchChecks.values(sections));
        // A settable parameter not configured, and one fixed at its declared value, take the value QB_SETUP proposed
        // (the declared one; the launch's own processes read it from now on).
        for (String key : asDeclared()) {
            if (QbParams.CONTROLLED.contains(key) && !values.containsKey(key)) {
                steps.add(FirstLaunchStep.run("qb:param:" + key, ControlChanges.FIRST_LAUNCH_PUBLISH,
                    results -> new ControlChanges.ChangeInput(proposal(results, key, false)))
                    .describedAs("Parameter " + key + " as declared"));
            }
        }
        values.forEach((key, value) -> {
            QbParams.Param param = QbFirstLaunchChecks.param(key);
            if (QbParams.CONTROLLED.contains(key)) {
                steps.add(FirstLaunchStep.run("qb:param:" + key, QbFirstLaunchProcesses.PARAM,
                    results -> new QbFirstLaunchProcesses.ParamInput(proposal(results, key, false), key,
                        param.valueKind(), value, param.description(), reason))
                    .describedAs("Parameter " + key + " = " + value));
            } else {
                steps.add(FirstLaunchStep.run("qb:param:" + key, "PARAM_SET",
                    results -> new ParamProcesses.SetInput(key, value)).describedAs("Parameter " + key + " = "
                    + value));
            }
        });
    }

    /**
     * The controlled parameters the run publishes as {@code QB_SETUP} proposed them: every one {@code QB_SETUP}
     * proposes (amounts, ranges, thresholds, limits, the receiving bank account still empty, the settable keys unless
     * configured, those {@link FirstLaunchParams#FIXED_VALUES fixed} at their declared value) but the money switches,
     * which take the run's own value ({@link #switchesAtLaunch}). The requester, 2026-12-15: "以后重置，就直接发布"
     * (after the staging reset of 2026-12-14 left the top-up's four amounts proposals and a Sponsor's top-up failed with
     * {@code PARAM_NOT_FOUND}); nothing of {@code QB_SETUP} is left for people to publish but the separation-of-duties
     * rules when an account conflicts with them ({@link #publishesSod}; they are not parameters). The configuration still
     * sets no amount (H4): these take the value {@code QB_SETUP} proposed. {@link QbFirstLaunchChecks#proposalsLeft}
     * refuses a run that would leave one.
     */
    static Set<String> asDeclared() {
        Set<String> keys = new LinkedHashSet<>();
        FirstLaunchParams.SETTABLE.stream().filter(QbParams.CONTROLLED::contains).forEach(keys::add);
        FirstLaunchParams.FIXED_VALUES.keySet().stream().filter(QbParams.CONTROLLED::contains).forEach(keys::add);
        Map<String, Object> switches = switchesAtLaunch();
        QbParams.ALL.stream().map(QbParams.Param::key).filter(QbParams.CONTROLLED::contains)
            .filter(key -> !switches.containsKey(key)).forEach(keys::add);
        return keys;
    }

    /** The money switches the run turns on (those it puts into effect as {@code true}). */
    static List<String> switchesOn() {
        return switchesAtLaunch().entrySet().stream().filter(entry -> Boolean.TRUE.equals(entry.getValue()))
            .map(Map.Entry::getKey).toList();
    }

    static final String AI_NOTICE_TEXT = "qb:legal:ai-notice:text";
    static final String AI_NOTICE = "qb:legal:ai-notice";

    /**
     * The AI notice, published as an administrator would ({@code QB_LEGAL_PUBLISH}, as the system): the requester,
     * 2026-12-16 ("AI 为什么不能用？…包括重置时也要打开"): the AI is on after a reset ({@code qb.ai.enabled}), and
     * nothing of it works while no notice is in effect ({@code QB_AI_NOTICE_MISSING}). Its text is the
     * configuration's {@code aiNotice}; without one, {@code QB_SETUP}'s draft as it is (its checks refuse that on
     * production). Each Sponsor accepts it at their first request, and still applies for the AI (Q125).
     */
    private static void aiNoticeSteps(FirstLaunchConfig config, QbFirstLaunchConfig sections,
        List<FirstLaunchStep> steps) {
        QbFirstLaunchConfig.LegalText text = sections.aiNotice();
        legalSteps(config, QbLegal.AI_NOTICE, text, AI_NOTICE_TEXT, AI_NOTICE, steps,
            text == null ? "AI notice: the setup's draft" : "AI notice: the configured text", "Publish the AI notice");
    }

    /**
     * The configured {@code legalTexts}, each published as the AI notice is (the requester, 2026-12-23: a reset
     * publishes everything, no legal text is pasted by hand): the terms, the privacy policy, the notice under the Act
     * on Specified Commercial Transactions and the rules of reward campaigns. A kind not written stays
     * {@code QB_SETUP}'s draft, unpublished (refused on production for the texts users accept).
     */
    private static void legalTextSteps(FirstLaunchConfig config, QbFirstLaunchConfig sections,
        List<FirstLaunchStep> steps) {
        sections.legalTexts().forEach((kind, text) -> {
            String key = "qb:legal:" + kind.toLowerCase(Locale.ROOT).replace('_', '-');
            legalSteps(config, kind, text, key + ":text", key, steps, kind + ": the configured text",
                "Publish " + kind);
        });
    }

    private static void legalSteps(FirstLaunchConfig config, String kind, QbFirstLaunchConfig.LegalText text,
        String textKey, String publishKey, List<FirstLaunchStep> steps, String textDescription,
        String publishDescription) {
        Map<String, String> title = text == null ? null : texts(text.title());
        Map<String, String> body = null;
        if (text != null) {
            body = new LinkedHashMap<>();
            for (Map.Entry<String, Object> file : text.body().entrySet()) {
                body.put(file.getKey(), new String(config.files().read(String.valueOf(file.getValue()).strip()),
                    java.nio.charset.StandardCharsets.UTF_8).strip());
            }
        }
        Map<String, String> configuredTitle = title;
        Map<String, String> configuredBody = body;
        steps.add(FirstLaunchStep.run(textKey, QbFirstLaunchProcesses.LEGAL,
            results -> new QbFirstLaunchProcesses.LegalInput(kind, configuredTitle, configuredBody))
            .describedAs(textDescription));
        steps.add(FirstLaunchStep.run(publishKey, LegalProcesses.PUBLISH, results -> {
            QbFirstLaunchProcesses.LegalOutput draft = results.output(textKey,
                QbFirstLaunchProcesses.LegalOutput.class);
            return new LegalProcesses.PublishInput(draft.docId(), null, true, draft.revision(), false);
        }).describedAs(publishDescription));
    }

    /**
     * The help centre's questions and answers of the configuration's {@code help} files, each saved as published
     * ({@link QbFirstLaunchHelp}): the requester, 2026-12-15, a reset publishes everything itself.
     */
    private static void helpSteps(FirstLaunchConfig config, List<FirstLaunchStep> steps) {
        for (QbFirstLaunchHelp.Entry entry : QbFirstLaunchHelp.entries(config)) {
            steps.add(FirstLaunchStep.run("qb:help:" + entry.seq(), QbFirstLaunchProcesses.FAQ,
                results -> new QbFirstLaunchProcesses.FaqInput(entry.audience(), entry.category(), entry.question(),
                    entry.answer(), entry.seq()))
                .describedAs("Help " + entry.audience() + " " + entry.category() + " #" + entry.seq()));
        }
    }

    /** The change {@code QB_SETUP} proposed of a parameter or an approval rule. */
    static UUID proposal(FirstLaunchResults results, String key, boolean rule) {
        QbSetupProcesses.SetupOutput setup = results.output(SETUP, QbSetupProcesses.SetupOutput.class);
        int index = rule ? setup.rulesProposed().indexOf(key) : setup.paramsProposed().indexOf(key);
        if (index < 0) {
            throw new IllegalStateException("QB_SETUP proposed no " + key + ": the database is not a new one");
        }
        return UUID.fromString(setup.proposals().get(rule ? setup.paramsProposed().size() + index : index));
    }

    private void importSteps(Sponsored made, Instant launch, List<FirstLaunchStep> steps) {
        QbPackages.Package pkg = made.pkg();
        PackagePlan.Planned planned = pkg.planned();
        String path = made.sponsor().packagePath();
        steps.add(made.acting(FirstLaunchStep.run(made.prefix() + "import", PackageImportProcesses.START,
            results -> new PackageImportProcesses.StartInput(pkg.hash(), pkg.document().version(), planned.mode().name(),
                planned.batchSize(), planned.batchBytes() > 0 ? (int) planned.batchBytes() : null,
                planned.steps().size())))
            .describedAs("Import " + path));
        Map<String, List<QbPackages.Upload>> uploads = pkg.uploads();
        for (PackagePlan.Step step : planned.steps()) {
            List<QbPackages.Upload> files = uploads.getOrDefault(step.key(), List.of());
            for (QbPackages.Upload upload : files) {
                steps.add(made.acting(FirstLaunchStep.file(fileKey(made, step, upload),
                    new FirstLaunchStep.FileSource(upload.policy(), path, bytes -> pick(bytes, upload), "file"))));
            }
            steps.add(made.acting(FirstLaunchStep.run(made.stepKey(step.key()), PackageImportProcesses.STEP,
                results -> stepInput(made, step, files, results, launch)))
                .describedAs("Import " + step.kind() + " " + step.key()));
            if (step instanceof PackagePlan.Step.PublicationStep publication) {
                sampleCodeSteps(made, publication, steps);
            }
        }
    }

    /**
     * A sample's pool of codes (Q119m, {@code sampleDigital}): made-up codes, as many as the winners, loaded as the
     * sponsor before the publication is submitted ({@code QB_DIGITAL_CODES_LOAD}, at most its limit a load). The checks
     * refuse them on production; a shared code is the save's {@code digitalContent} instead.
     */
    private static void sampleCodeSteps(Sponsored made, PackagePlan.Step.PublicationStep step,
        List<FirstLaunchStep> steps) {
        QbFirstLaunchConfig.PublicationExtra extra = made.sponsor().publications().get(step.name());
        PackagePlan.Publication publication = publication(made, step.name());
        if (extra == null || !extra.sampleDigital() || !QbFirstLaunchChecks.POOL.equals(
            QbFirstLaunchChecks.digitalDelivery(extra, publication.settings()))) {
            return;
        }
        int winners = ((Number) publication.settings().get("maxWinners")).intValue();
        String stem = sampleStem(made, step);
        int per = com.jabiz.quizbuks.publishing.PublishingLimits.DIGITAL_CODES_PER_LOAD;
        for (int from = 1, load = 1; from <= winners; from += per, load++) {
            int first = from;
            int last = Math.min(winners, from + per - 1);
            steps.add(made.acting(FirstLaunchStep.run(made.prefix() + "codes:" + step.key() + ":" + load,
                DigitalCodeProcesses.LOAD, results -> new DigitalCodeProcesses.LoadInput(
                    publicationId(made, results, step.key()), sampleCodes(stem, first, last))))
                .describedAs("Load sample codes " + first + "-" + last + " of the publication " + step.name()));
        }
    }

    /** The stem of a sample publication's made-up codes: its sponsor entry and its place in the package. */
    private static String sampleStem(Sponsored made, PackagePlan.Step.PublicationStep step) {
        int index = made.pkg().document().publications().indexOf(publication(made, step.name()));
        return SAMPLE_CODE + "S" + (made.sponsor().index() + 1) + "P" + (index + 1) + "-";
    }

    /** Made-up codes {@code <stem>0001} … one a line. */
    static String sampleCodes(String stem, int first, int last) {
        StringBuilder codes = new StringBuilder();
        for (int n = first; n <= last; n++) {
            codes.append(stem).append(String.format(Locale.ROOT, "%04d", n)).append('\n');
        }
        return codes.toString();
    }

    private static PackagePlan.Publication publication(Sponsored made, String name) {
        return made.pkg().document().publications().stream().filter(p -> p.name().equals(name)).findFirst()
            .orElseThrow();
    }

    private static String fileKey(Sponsored made, PackagePlan.Step step, QbPackages.Upload upload) {
        return made.prefix() + "file:" + step.key() + ":" + upload.key();
    }

    /** The bytes of an upload out of the package's bytes (read again: the platform gives the file as it is now). */
    private byte[] pick(byte[] bytes, QbPackages.Upload upload) {
        String hash = QbPackages.sha256(bytes);
        QbPackages.Package pkg = lastPackage.get();
        if (pkg == null || !pkg.hash().equals(hash)) {
            pkg = QbPackages.read(bytes, json);
            lastPackage.set(pkg);
        }
        return pkg.document() == null ? null : pkg.bytes(upload);
    }

    private PackageImportProcesses.StepInput stepInput(Sponsored made, PackagePlan.Step step,
        List<QbPackages.Upload> files, FirstLaunchResults results, Instant launch) {
        Map<String, Map<String, Object>> done = new LinkedHashMap<>();
        for (PackagePlan.Step earlier : made.pkg().planned().steps()) {
            if (earlier == step) {
                break;
            }
            done.put(earlier.key(), made.result(results, earlier.key()));
        }
        Map<String, String> uploaded = new LinkedHashMap<>();
        files.forEach(upload -> uploaded.put(upload.key(),
            String.valueOf(results.output(fileKey(made, step, upload), UUID.class))));
        Instant start = launch;
        QbFirstLaunchConfig.PublicationExtra extra = null;
        if (step instanceof PackagePlan.Step.PublicationStep publication) {
            extra = made.sponsor().publications().get(publication.name());
            start = extra.start(launch);
        }
        Map<String, Object> input = new LinkedHashMap<>(PackageStepInputs.inputOf(step, made.pkg().document(), done,
            Set.of(), start, new PackageStepInputs.Uploads(files.isEmpty() ? null : uploaded, null)));
        if (extra != null) {
            @SuppressWarnings("unchecked")
            Map<String, Object> publication = new LinkedHashMap<>((Map<String, Object>) input.get("publication"));
            @SuppressWarnings("unchecked")
            Map<String, Object> save = new LinkedHashMap<>((Map<String, Object>) publication.get("save"));
            save.put("rewardMethod", extra.rewardMethod());
            if (extra.official()) {
                // An official quiz (the requester, 2026-12-13): bound to the platform map's node, no reward.
                save.put("redeemDescription", null);
                save.put("treeId", mapTreeId(results));
                save.put("treeNodeId", mapNodeId(results, extra.platformNode()));
            } else if (extra.sponsorGate()) {
                // Q124: the gate quiz of becoming a Sponsor: bound to no node, no reward.
                save.put("redeemDescription", null);
            } else if (extra.digital()) {
                // Q119m: a digital prize, the configuration's delivery and description or else the package's.
                Map<String, Object> settings = publication(made, ((PackagePlan.Step.PublicationStep) step).name())
                    .settings();
                String delivery = QbFirstLaunchChecks.digitalDelivery(extra, settings);
                save.put("redeemDescription", null);
                save.put("digitalDelivery", delivery);
                save.put("digitalDescription", QbFirstLaunchChecks.digitalDescription(extra, settings));
                save.put("digitalSendDays", "SPONSOR_SENT".equals(delivery) ? settings.get("digitalSendDays") : null);
                if (extra.sampleDigital() && QbFirstLaunchChecks.SHARED.equals(delivery)) {
                    save.put("digitalContent", sampleStem(made, (PackagePlan.Step.PublicationStep) step) + "SHARED");
                }
            } else {
                save.put("redeemDescription", extra.redeemDescription());
            }
            if (extra.prizeName() != null) {
                save.put("prizeName", extra.prizeName());
            }
            save.put("endAt", extra.end(start).toString());
            // No Kudos at the first launch (section 4): a budget of 0 is no budget.
            if (save.get("budgetCap") instanceof Number budget && budget.doubleValue() == 0) {
                save.put("budgetCap", null);
            }
            publication.put("save", save);
            input.put("publication", publication);
        }
        UUID importId = results.output(made.prefix() + "import", PackageImportProcesses.ImportView.class).importId();
        input.put("importId", importId.toString());
        input.put("step", step.key());
        return json.convertValue(input, PackageImportProcesses.StepInput.class);
    }

    private static UUID publicationId(Sponsored made, FirstLaunchResults results, String importStep) {
        return UUID.fromString(String.valueOf(made.result(results, importStep).get("publicationId")));
    }

    /** The package's profile basics (its name and company), if any. */
    private static ProfilePackage.Basics basics(QbPackages.Package pkg) {
        if (pkg == null || pkg.document() == null || pkg.document().profile() == null) {
            return null;
        }
        ProfilePackage profile = ProfilePackage.read(pkg.document().profile()).profile();
        return profile == null ? null : profile.basics();
    }

    /** The language the package's company is written in: its base language. */
    private static String companyLanguage(QbPackages.Package pkg) {
        if (pkg == null || pkg.document() == null || pkg.document().profile() == null) {
            return null;
        }
        ProfilePackage profile = ProfilePackage.read(pkg.document().profile()).profile();
        return profile == null ? null : profile.base();
    }

    private static boolean hasPage(QbPackages.Package pkg) {
        if (pkg.document().profile() == null) {
            return false;
        }
        ProfilePackage profile = ProfilePackage.read(pkg.document().profile()).profile();
        return profile != null && profile.page() != null;
    }

    private static QbFirstLaunchProcesses.ReadyInput ready(List<Sponsored> sponsored, FirstLaunchResults results,
        boolean publications) {
        List<String> trees = new ArrayList<>();
        List<String> pages = new ArrayList<>();
        List<UUID> made = new ArrayList<>();
        for (Sponsored sponsor : sponsored) {
            for (PackagePlan.Step step : sponsor.pkg().planned().steps()) {
                if (step instanceof PackagePlan.Step.TreeStep) {
                    trees.add(String.valueOf(sponsor.result(results, step.key()).get("treeId")));
                } else if (publications && step instanceof PackagePlan.Step.PublicationStep) {
                    made.add(publicationId(sponsor, results, step.key()));
                }
            }
            if (hasPage(sponsor.pkg())) {
                pages.add(results.userId(sponsor.account()));
            }
        }
        return new QbFirstLaunchProcesses.ReadyInput(trees, pages, made);
    }

    // ---- reading ----------------------------------------------------------------------------------------------------

    /** The package at a path of the configuration's directory, read and planned; null when there is no such file. */
    private QbPackages.Package packageAt(FirstLaunchConfig config, String path) {
        if (path == null || !config.files().exists(path)) {
            return null;
        }
        return QbPackages.read(config.files().read(path), json);
    }

    private static String language(FirstLaunchAccount account, FirstLaunchConfig config) {
        String language = account.language() != null ? account.language() : config.language();
        return language != null && Set.of("ja", "zh", "en").contains(language) ? language : null;
    }

    private Locale locale(FirstLaunchConfig config) {
        return config.language() == null || config.language().isBlank() ? messages.defaultLocale()
            : messages.supported(Locale.forLanguageTag(config.language()));
    }

    /** The message {@code qb.firstLaunch.<key>} in the configuration's language, its {@code {name}}s filled in. */
    private String say(Locale locale, String key, Map<String, ?> params) {
        String text = messages.find(MESSAGES + key, locale).orElse(MESSAGES + key);
        for (Map.Entry<String, ?> param : params.entrySet()) {
            text = text.replace("{" + param.getKey() + "}", String.valueOf(param.getValue()));
        }
        return text;
    }
}
