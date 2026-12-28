package com.jabiz.quizbuks.firstlaunch;

import com.jabiz.firstlaunch.FirstLaunchAccount;
import com.jabiz.firstlaunch.FirstLaunchConfig;
import com.jabiz.quizbuks.audience.QbAudiencePricing;
import com.jabiz.quizbuks.content.ForeignVideos;
import com.jabiz.quizbuks.content.QbContent;
import com.jabiz.quizbuks.content.transfer.QuizFileChecks;
import com.jabiz.quizbuks.content.transfer.QuizFileFormat;
import com.jabiz.quizbuks.fee.DistributionPrices;
import com.jabiz.quizbuks.fee.DistributionRules;
import com.jabiz.quizbuks.fee.ExposureFeeRules;
import com.jabiz.quizbuks.fee.ExposurePrices;
import com.jabiz.quizbuks.page.ProfilePackage;
import com.jabiz.quizbuks.publishing.PublishingLimits;
import com.jabiz.quizbuks.setup.FirstLaunchParams;
import com.jabiz.quizbuks.setup.FirstLaunchSwitches;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.quizbuks.setup.QbRoles;
import com.jabiz.quizbuks.setup.QbSodRules;
import com.jabiz.quizbuks.sponsorpackage.PackageJson;
import com.jabiz.quizbuks.sponsorpackage.PackagePlan;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;

/**
 * The checks of the QuizBuks sections (F-LAUNCH plan section 6.2): references, the money rules of section 4, the
 * packages and the parameters. Every problem at once, each with a code whose words are in the messages
 * ({@code qb.firstLaunch.problem.<code>} and {@code qb.firstLaunch.fix.<code>}).
 */
public final class QbFirstLaunchChecks {

    /** The reward methods the first launch allows (plan section 4; the digital prize since Q119m): neither moves money. */
    static final String OFFLINE = "OFFLINE_REDEEM";
    static final String DIGITAL = "DIGITAL_PRIZE";
    static final List<String> METHODS = List.of(OFFLINE, DIGITAL);
    /** A digital prize's deliveries ({@code DigitalDelivery}); the first two need codes, which only samples make up. */
    static final String POOL = "POOL";
    static final String SHARED = "SHARED";
    static final List<String> DELIVERIES = List.of(POOL, SHARED, "SPONSOR_SENT");

    /**
     * @param location where in the configuration
     * @param code     the problem's code
     * @param params   the values its words name
     */
    public record Problem(String location, String code, Map<String, Object> params) {
        public Problem {
            params = params == null ? Map.of() : Map.copyOf(params);
        }
    }

    private QbFirstLaunchChecks() {}

    /**
     * Every problem of the sections.
     *
     * @param packages   reads the package at a path (null when the file does not exist)
     * @param production whether {@code jabiz.web.environment} is {@code production}: no made-up codes there (Q119m)
     */
    static List<Problem> check(FirstLaunchConfig config, QbFirstLaunchConfig sections,
        Function<String, QbPackages.Package> packages, Instant launch, boolean production) {
        List<Problem> problems = new ArrayList<>();
        Set<String> accounts = new HashSet<>();
        config.accounts().forEach(account -> accounts.add(account.key()));
        shapes(config.document(), problems);
        operators(sections, accounts, problems);
        prices(config.document(), sections, problems);
        operatorRoles(config, sections, problems);
        sponsors(sections, accounts, packages, launch, production, problems);
        platformMap(sections, production, problems);
        sponsorGate(sections, production, problems);
        aiNotice(config, sections, production, problems);
        legalTexts(config, sections, production, problems);
        QbFirstLaunchHelp.check(config, problems);
        params(sections, config.allowedEmailDomains(), problems);
        problems.addAll(switchParams(sections.params().keySet()));
        problems.addAll(proposalsLeft(sections.params().keySet()));
        problems.addAll(videos(sections, packages).errors());
        return problems;
    }

    /**
     * Every switch the run turns on has what its feature reads in effect once the run is done (staging reset,
     * 2026-12-14: the onboarding grant was on with its amounts still proposals, and nobody was granted anything): each
     * is declared in {@link FirstLaunchSwitches#REQUIRES}, and each parameter listed there is one the run publishes or
     * {@code QB_SETUP} sets at once.
     */
    static List<Problem> switchParams(Set<String> configured) {
        return switchParams(QbFirstLaunch.switchesOn(), FirstLaunchSwitches.REQUIRES, inEffect(configured));
    }

    /**
     * The application's parameters that have a value once the run is done: the money switches at their launch value,
     * the configured keys, those the run publishes as {@code QB_SETUP} proposed them ({@link QbFirstLaunch#asDeclared}),
     * and the ordinary ones {@code QB_SETUP} sets at once.
     */
    public static Set<String> inEffect(Set<String> configured) {
        Set<String> inEffect = new HashSet<>(QbFirstLaunch.switchesAtLaunch().keySet());
        inEffect.addAll(configured);
        inEffect.addAll(QbFirstLaunch.asDeclared());
        QbParams.ALL.stream().map(QbParams.Param::key).filter(key -> !QbParams.CONTROLLED.contains(key))
            .forEach(inEffect::add);
        return inEffect;
    }

    /**
     * Every controlled parameter {@code QB_SETUP} proposes that the run would leave a proposal (the requester,
     * 2026-12-15: "以后重置，就直接发布": nothing is left for people to publish but the separation-of-duties rules,
     * which are not parameters and stay proposals in the two-account setup). Empty today; a parameter added to
     * {@link QbParams#CONTROLLED} is published as proposed unless something takes it out of
     * {@link QbFirstLaunch#asDeclared}, which this refuses.
     */
    static List<Problem> proposalsLeft(Set<String> configured) {
        return proposalsLeftOf(inEffect(configured));
    }

    static List<Problem> proposalsLeftOf(Set<String> inEffect) {
        return QbParams.ALL.stream().map(QbParams.Param::key).filter(QbParams.CONTROLLED::contains)
            .filter(key -> !inEffect.contains(key))
            .map(key -> new Problem("params." + key, "proposalLeft", Map.of("key", key))).toList();
    }

    /**
     * The parameters each process loads as required ({@code LoadParams.of}: a key without a value in effect fails the
     * process with {@code PARAM_NOT_FOUND}), each with the processes that do; read from the definitions themselves, so
     * the list cannot fall behind the code. {@code LoadParams.optional} reads are left out: their process decides what
     * "not set" means.
     */
    public static Map<String, Set<String>> requiredReads(
        java.util.Collection<? extends com.jabiz.process.ProcessDefinition<?, ?, ?>> definitions) {
        Map<String, Set<String>> reads = new java.util.TreeMap<>();
        for (com.jabiz.process.ProcessDefinition<?, ?, ?> definition : definitions) {
            for (com.jabiz.process.StepDefinition<?, ?> step : definition.steps()) {
                if ((Object) step.handlerClass() == com.jabiz.runtime.process.steps.LoadParams.class
                    && step.metadata() instanceof com.jabiz.runtime.process.steps.LoadParams.Metadata<?> load
                    && !load.optional()) {
                    load.keys().forEach(key -> reads.computeIfAbsent(key, k -> new java.util.TreeSet<>())
                        .add(definition.name()));
                }
            }
        }
        return reads;
    }

    /**
     * Every application parameter ({@code qb.}) a process loads as required that the run leaves without a value
     * (staging reset, 2026-12-14, the second time: the top-up's four amounts stayed proposals, and a Sponsor's top-up
     * failed with {@code PARAM_NOT_FOUND}). The platform's own parameters are the platform's to set.
     *
     * @param reads    {@link #requiredReads}
     * @param inEffect {@link #inEffect}
     */
    public static List<Problem> requiredParams(Map<String, Set<String>> reads, Set<String> inEffect) {
        List<Problem> problems = new ArrayList<>();
        new java.util.TreeMap<>(reads).forEach((key, processes) -> {
            if (key.startsWith("qb.") && !inEffect.contains(key)) {
                problems.add(new Problem("params." + key, "requiredParam",
                    Map.of("key", key, "processes", String.join(", ", new java.util.TreeSet<>(processes)))));
            }
        });
        return problems;
    }

    static List<Problem> switchParams(List<String> on, Map<String, List<String>> requires, Set<String> inEffect) {
        List<Problem> problems = new ArrayList<>();
        for (String key : on) {
            List<String> needed = requires.get(key);
            if (needed == null) {
                problems.add(new Problem("params." + key, "switchUndeclared", Map.of("key", key)));
                continue;
            }
            needed.stream().filter(param -> !inEffect.contains(param)).forEach(param -> problems.add(
                new Problem("params." + param, "switchParam", Map.of("switch", key, "key", param))));
        }
        return problems;
    }

    /** What the videos of the configured publications give: errors and warnings. */
    record VideoFindings(List<Problem> errors, List<Problem> warnings) {}

    /**
     * Whether mainland China plays the configured publications' videos, by the sites the run sets
     * ({@code qb.video.mainland-accessible-sites}, else {@code QB_SETUP}'s) and the rule that freezes a card's
     * {@code foreignVideo} when it goes live ({@link ForeignVideos}). Staging reset, 2026-12-14: the sites named a host
     * no video was on, so every official quiz froze as foreign and mainland China could not answer how to become a
     * scholar. A gate quiz's or an official quiz's foreign video is an error (every Taker answers them); another
     * publication's a warning; a host of the sites no video is on, a warning (a misspelt or another environment's
     * host). The known sites' keys are not warned of: they are for the Sponsors' own videos later.
     */
    static VideoFindings videos(QbFirstLaunchConfig sections, Function<String, QbPackages.Package> packages) {
        List<Problem> errors = new ArrayList<>();
        List<Problem> warnings = new ArrayList<>();
        Object configured = sections.params().get(QbParams.VIDEO_MAINLAND_SITES);
        String sites = configured instanceof String text ? text : null;
        ForeignVideos.Accessible accessible = ForeignVideos.sites(sites);
        List<String> all = new ArrayList<>();
        for (QbFirstLaunchConfig.Sponsor sponsor : sections.sponsors()) {
            QbPackages.Package pkg = sponsor.packagePath() == null ? null : packages.apply(sponsor.packagePath());
            if (pkg == null || pkg.read().document() == null) {
                continue;
            }
            for (PackagePlan.Publication publication : pkg.document().publications()) {
                QbFirstLaunchConfig.PublicationExtra extra = sponsor.publications().get(publication.name());
                if (extra == null) {
                    continue;
                }
                List<String> links = videoLinks(quizFile(pkg.document(), publication));
                all.addAll(links);
                List<String> foreign = links.stream().filter(url -> !accessible.plays(url)).toList();
                if (foreign.isEmpty()) {
                    continue;
                }
                String at = "sponsors[" + sponsor.index() + "].publications." + publication.name();
                Map<String, Object> params = Map.of("name", publication.name(), "links", String.join(", ", foreign),
                    "sites", sites == null ? ForeignVideos.DEFAULT_SITES : sites);
                if (extra.sponsorGate() || extra.official()) {
                    errors.add(new Problem(at, "officialForeignVideo", params));
                } else {
                    warnings.add(new Problem(at, "foreignVideo", params));
                }
            }
        }
        for (String host : accessible.hosts()) {
            ForeignVideos.Accessible only = new ForeignVideos.Accessible(Set.of(), Set.of(host));
            if (all.stream().noneMatch(only::plays)) {
                warnings.add(new Problem("params." + QbParams.VIDEO_MAINLAND_SITES, "videoSiteUnused",
                    Map.of("host", host)));
            }
        }
        return new VideoFindings(errors, warnings);
    }

    /** The video links of a quiz file's materials, the base's and every other language's own (as a version's). */
    static List<String> videoLinks(Map<String, Object> file) {
        QuizFileFormat.Reading reading = file == null ? null : QuizFileFormat.read(file);
        if (reading == null || !reading.supported()) {
            return List.of();
        }
        List<com.jabiz.quizbuks.content.transfer.QuizFile.Material> materials = new ArrayList<>(
            reading.file().materials());
        reading.file().translations().values().forEach(language -> language.materials()
            .forEach(numbered -> materials.add(numbered.material())));
        return materials.stream()
            .filter(material -> com.jabiz.quizbuks.content.MaterialKind.VIDEO_LINK.name().equals(material.kind()))
            .map(com.jabiz.quizbuks.content.transfer.QuizFile.Material::url)
            .filter(url -> url != null && !url.isBlank()).toList();
    }

    /**
     * The official platform map (the requester, 2026-12-13): becoming a scholar and becoming a Sponsor both need its
     * node lit, so a production system's first launch makes it, with one node for each gate and an official quiz bound
     * to each (an operator's own sponsor's publication with {@code platformNode}), and names the gates. Elsewhere a
     * configuration without it is only warned of ({@link #warnings}).
     */
    private static void platformMap(QbFirstLaunchConfig sections, boolean production, List<Problem> problems) {
        QbFirstLaunchConfig.PlatformMap map = sections.platformMap();
        if (map == null) {
            if (production) {
                problems.add(new Problem("platformMap", "platformMapMissing", null));
            }
            return;
        }
        if (!named(map.name())) {
            problems.add(new Problem("platformMap.name", "platformMapName", null));
        } else {
            languages("platformMap.name", map.name(), problems);
        }
        if (map.nodes().isEmpty()) {
            problems.add(new Problem("platformMap.nodes", "platformMapNodes", null));
        }
        Set<String> keys = new HashSet<>();
        for (int i = 0; i < map.nodes().size(); i++) {
            QbFirstLaunchConfig.MapNode node = map.nodes().get(i);
            String at = "platformMap.nodes[" + i + "]";
            if (node.key() == null || node.key().isEmpty() || !keys.add(node.key())) {
                problems.add(new Problem(at + ".key", "platformNodeKey", Map.of("key", String.valueOf(node.key()))));
            }
            if (!named(node.name())) {
                problems.add(new Problem(at + ".name", "platformMapName", null));
            } else {
                languages(at + ".name", node.name(), problems);
            }
            if (node.gate() != null && !QbFirstLaunchConfig.GATES.contains(node.gate())) {
                problems.add(new Problem(at + ".gate", "platformGateUnknown", Map.of("gate", node.gate())));
            }
        }
        Set<String> achievementKeys = new HashSet<>();
        for (int i = 0; i < map.achievements().size(); i++) {
            QbFirstLaunchConfig.MapAchievement achievement = map.achievements().get(i);
            String at = "platformMap.achievements[" + i + "]";
            if (achievement.key() == null || achievement.key().isEmpty() || !achievementKeys.add(achievement.key())) {
                problems.add(new Problem(at + ".key", "platformAchievementKey",
                    Map.of("key", String.valueOf(achievement.key()))));
            }
            if (!named(achievement.name())) {
                problems.add(new Problem(at + ".name", "platformMapName", null));
            } else {
                languages(at + ".name", achievement.name(), problems);
            }
            if (achievement.description() != null) {
                languages(at + ".description", achievement.description(), problems);
            }
            try {
                com.jabiz.quizbuks.achievement.RecordRule.parse(achievement.recordRule() == null ? Map.of()
                    : achievement.recordRule());
            } catch (IllegalArgumentException e) {
                problems.add(new Problem(at + ".recordRule", "platformAchievementRule",
                    Map.of("key", String.valueOf(achievement.key()), "problems", String.valueOf(e.getMessage()))));
            }
        }
        if (!map.achievements().isEmpty() && sections.defaultOperator().isEmpty()) {
            // The official Sponsor is the default operator's lead; operators() reports the missing default.
            problems.add(new Problem("platformMap.achievements", "platformAchievementRule",
                Map.of("key", "*", "problems", "no default operator, whose lead is the official Sponsor")));
        }
        Set<String> nodeKeys = new HashSet<>();
        map.nodes().forEach(node -> nodeKeys.add(node.key()));
        for (int i = 0; i < map.nodes().size(); i++) {
            Map<String, Object> condition = map.nodes().get(i).condition();
            if (condition != null) {
                references("platformMap.nodes[" + i + "].condition", condition, nodeKeys, achievementKeys, problems);
            }
        }
        Set<String> quizzes = new HashSet<>();
        sections.sponsors().forEach(sponsor -> sponsor.publications().values().stream()
            .filter(QbFirstLaunchConfig.PublicationExtra::official)
            .forEach(extra -> quizzes.add(extra.platformNode())));
        for (String gate : QbFirstLaunchConfig.GATES) {
            java.util.Optional<QbFirstLaunchConfig.MapNode> node = map.gateNode(gate);
            if (node.isEmpty()) {
                problems.add(new Problem("platformMap.nodes", "platformGate", Map.of("gate", gate)));
            } else if (!quizzes.contains(node.get().key())) {
                problems.add(new Problem("platformMap.nodes", "platformQuiz", Map.of("gate", gate,
                    "node", node.get().key())));
            }
        }
    }

    /** The nodes and achievements a condition names by key are the map's (the run puts their ids in their place). */
    private static void references(String at, Map<String, Object> condition, Set<String> nodes,
        Set<String> achievements, List<Problem> problems) {
        Object node = condition.get("node");
        if (node != null && !nodes.contains(String.valueOf(node))) {
            problems.add(new Problem(at, "platformConditionRef", Map.of("kind", "node", "key", String.valueOf(node))));
        }
        Object achievement = condition.get("achievement");
        if (achievement != null && !achievements.contains(String.valueOf(achievement))) {
            problems.add(new Problem(at, "platformConditionRef",
                Map.of("kind", "achievement", "key", String.valueOf(achievement))));
        }
        List<Object> items = QbFirstLaunchConfig.list(condition.get("items"));
        for (int i = 0; i < items.size(); i++) {
            if (items.get(i) instanceof Map<?, ?>) {
                references(at + ".items[" + i + "]", QbFirstLaunchConfig.map(items.get(i)), nodes, achievements,
                    problems);
            }
        }
    }

    /**
     * Takers read the platform map in their own language: a name lacking one of the app's languages would show them
     * another language's (the requester, 2026-12-13).
     */
    private static void languages(String at, Map<String, Object> name, List<Problem> problems) {
        List<String> missing = QbContent.LANGUAGES.stream().filter(language -> name.get(language) == null
            || String.valueOf(name.get(language)).isBlank()).toList();
        if (!missing.isEmpty()) {
            problems.add(new Problem(at, "platformMapLanguages", Map.of("languages", String.join(", ", missing))));
        }
    }

    private static boolean named(Map<String, Object> name) {
        return name != null && name.values().stream().anyMatch(v -> v != null && !String.valueOf(v).isBlank());
    }

    private static void operators(QbFirstLaunchConfig sections, Set<String> accounts, List<Problem> problems) {
        if (sections.operators().isEmpty()) {
            problems.add(new Problem("operators", "operators", null));
            return;
        }
        Set<String> keys = new HashSet<>();
        Set<String> placed = new HashSet<>();
        int defaults = 0;
        for (QbFirstLaunchConfig.Operator operator : sections.operators()) {
            String at = "operators[" + operator.index() + "]";
            if (operator.key() == null || operator.key().isEmpty() || !keys.add(operator.key())) {
                problems.add(new Problem(at + ".key", "operatorKey", Map.of("key", String.valueOf(operator.key()))));
            }
            if (operator.name() == null || operator.name().isEmpty()) {
                problems.add(new Problem(at + ".name", "operatorName", null));
            }
            if (operator.isDefault()) {
                defaults++;
            }
            if (operator.lead() == null || !accounts.contains(operator.lead())) {
                problems.add(new Problem(at + ".lead", "account", Map.of("key", String.valueOf(operator.lead()))));
            } else if (!placed.add(operator.lead())) {
                problems.add(new Problem(at + ".lead", "accountTwice", Map.of("key", operator.lead())));
            }
            for (int i = 0; i < operator.members().size(); i++) {
                String member = operator.members().get(i);
                if (!accounts.contains(member)) {
                    problems.add(new Problem(at + ".members[" + i + "]", "account", Map.of("key", member)));
                } else if (!placed.add(member)) {
                    // A person belongs to one operator only (QB_OPERATOR_MEMBER_ADD refuses MEMBER_ELSEWHERE).
                    problems.add(new Problem(at + ".members[" + i + "]", "accountTwice", Map.of("key", member)));
                }
            }
            // The lead's own sponsor entry (no account) at most once; the other sponsors name their accounts (Q119m).
            long sponsors = sections.sponsors().stream().filter(s -> Objects.equals(s.operator(), operator.key())
                && s.account() == null).count();
            if (sponsors > 1) {
                problems.add(new Problem(at, "operatorSponsor", Map.of("count", sponsors)));
            }
        }
        if (defaults != 1) {
            problems.add(new Problem("operators", "operatorDefault", Map.of("count", defaults)));
        }
    }

    /**
     * The operators' people hold {@code QB_OPERATOR}: the role that signs in to the Operator Management System and
     * decides reviews. Without it the run would still add the member (QB_LAUNCH_MEMBER_ADD) and the operator's page
     * would show it as holding no role. An account the configuration does not list is reported by
     * {@link #operators} already.
     */
    private static void operatorRoles(FirstLaunchConfig config, QbFirstLaunchConfig sections, List<Problem> problems) {
        for (QbFirstLaunchConfig.Operator operator : sections.operators()) {
            String at = "operators[" + operator.index() + "]";
            requireOperatorRole(config, at + ".lead", operator.lead(), problems);
            for (int i = 0; i < operator.members().size(); i++) {
                requireOperatorRole(config, at + ".members[" + i + "]", operator.members().get(i), problems);
            }
        }
    }

    private static void requireOperatorRole(FirstLaunchConfig config, String at, String key, List<Problem> problems) {
        if (key == null) {
            return;
        }
        config.account(key).filter(account -> !account.roles().contains(QbRoles.OPERATOR))
            .ifPresent(account -> problems.add(new Problem(at, "operatorRole",
                Map.of("key", key, "role", QbRoles.OPERATOR))));
    }

    /**
     * What does not stop the run but leaves an operator's own sponsor with nobody to review it (the lead prepares its
     * publications, so another member decides them): a member who would lose approvals once the separation of duties
     * {@link QbSodRules#SECURITY} is published (the super administrator: the two-account setup keeps that rule
     * unpublished, so this is no problem), and an operator with no member besides the lead who can review. Logged as
     * warnings in the dry run and the run alike; the daily check {@code FEW_REVIEWERS} watches the same afterwards.
     */
    /** As {@link #warnings(FirstLaunchConfig, QbFirstLaunchConfig)}, and the videos' ({@link #videos}). */
    static List<Problem> warnings(FirstLaunchConfig config, QbFirstLaunchConfig sections,
        Function<String, QbPackages.Package> packages) {
        List<Problem> warnings = new ArrayList<>(warnings(config, sections));
        warnings.addAll(videos(sections, packages).warnings());
        // Off production (where it is an error): the run publishes QB_SETUP's placeholder as the AI notice.
        if (config.document().get("aiNotice") == null) {
            warnings.add(new Problem("aiNotice", "aiNoticePlaceholder", null));
        }
        warnings.addAll(legalTextWarnings(config, sections));
        // Without help the help centres stay empty until the content administrators publish entries.
        if (config.document().get("help") == null) {
            warnings.add(new Problem("help", "helpMissing", null));
        }
        return warnings;
    }

    static List<Problem> warnings(FirstLaunchConfig config, QbFirstLaunchConfig sections) {
        // First: whether the run publishes the separation-of-duties rules decides what the warnings below mean.
        List<Problem> warnings = new ArrayList<>(sodConflicts(config));
        for (QbFirstLaunchConfig.Operator operator : sections.operators()) {
            String at = "operators[" + operator.index() + "]";
            int reviewers = 0;
            for (int i = 0; i < operator.members().size(); i++) {
                String member = operator.members().get(i);
                if (Objects.equals(member, operator.lead())) {
                    continue;
                }
                List<String> roles = config.account(member).map(FirstLaunchAccount::roles).orElse(List.of());
                if (!roles.contains(QbRoles.OPERATOR)) {
                    continue;
                }
                if (losesApprovals(roles)) {
                    warnings.add(new Problem(at + ".members[" + i + "]", "memberSod",
                        Map.of("key", member, "rule", QbSodRules.SECURITY.code())));
                } else {
                    reviewers++;
                }
            }
            if (reviewers == 0) {
                warnings.add(new Problem(at + ".members", "operatorReviewer",
                    Map.of("rule", QbSodRules.SECURITY.code())));
            }
        }
        if (sections.platformMap() == null) {
            // Refused on production (platformMap): there the scholar gate is always named.
            warnings.add(new Problem("platformMap", "platformMapMissing", null));
        }
        if (!sections.sponsors().isEmpty() && sections.sponsors().stream()
            .flatMap(sponsor -> sponsor.publications().values().stream())
            .noneMatch(QbFirstLaunchConfig.PublicationExtra::sponsorGate)) {
            // Refused on production (sponsorGate): there becoming a Sponsor always has its gate quiz. A document without
            // sponsors has nobody to publish it (and is refused there for that).
            warnings.add(new Problem("sponsors", "sponsorGateMissing", null));
        }
        // Q127: a Taker who watched an Exposure video costs the floor of the operator's distribution price. A default
        // operator without one leaves its Sponsors unable to submit a video (QB_PUBLICATION_VIDEO_PRICE_MISSING) until
        // finance sets a price; the official account, on the free list, is not held up. A warning: prices can be set
        // after the launch as well.
        sections.defaultOperator()
            .filter(operator -> operator.prices() == null || operator.prices().distribution() == null)
            .ifPresent(operator -> warnings.add(new Problem("operators[" + operator.index() + "].prices",
                "videoPriceMissing", Map.of("key", operator.key()))));
        return warnings;
    }

    /**
     * What keeps the run from publishing the separation-of-duties rules ({@link QbSodRules}): an account whose
     * configured roles, with the permissions {@code QB_SETUP} gives them ({@link QbRoles}), hold a permission on both
     * sides of a rule ({@code sodConflict}, one per account and rule), or a role that is no QuizBuks role, whose
     * permissions the run cannot know ({@code sodUnknownRole}: default deny). Empty: role-separated accounts, and the
     * run publishes the three rules (the requester, 2026-12-24); otherwise they stay proposals for people, as in the
     * two-account setup (a super administrator who is also {@code QB_OPERATOR}, or one account with both finance and
     * content). Warnings, never errors: the two-account setup is still allowed.
     */
    static List<Problem> sodConflicts(FirstLaunchConfig config) {
        Map<String, QbRoles.Role> known = new HashMap<>();
        QbRoles.all().forEach(role -> known.put(role.code(), role));
        List<Problem> conflicts = new ArrayList<>();
        List<FirstLaunchAccount> accounts = config.accounts();
        for (int i = 0; i < accounts.size(); i++) {
            FirstLaunchAccount account = accounts.get(i);
            String at = "accounts[" + i + "].roles";
            Set<String> held = new HashSet<>();
            for (String role : account.roles()) {
                QbRoles.Role found = known.get(role);
                if (found == null) {
                    conflicts.add(new Problem(at, "sodUnknownRole", Map.of("key", account.key(), "role", role)));
                } else {
                    held.addAll(found.permissions());
                }
            }
            for (QbSodRules.Rule rule : QbSodRules.ALL) {
                if (rule.left().stream().anyMatch(held::contains) && rule.right().stream().anyMatch(held::contains)) {
                    conflicts.add(new Problem(at, "sodConflict", Map.of("key", account.key(), "rule", rule.code())));
                }
            }
        }
        return conflicts;
    }

    /**
     * Whether roles give a permission of the left side of {@link QbSodRules#SECURITY} (managing roles or their
     * holders), whose right side holds {@code approval.decide}: once that rule is published its holder decides no
     * approval. Codes that are no QuizBuks role give nothing here.
     */
    static boolean losesApprovals(List<String> roles) {
        Map<String, QbRoles.Role> known = new HashMap<>();
        QbRoles.all().forEach(role -> known.put(role.code(), role));
        return roles.stream().map(known::get).filter(Objects::nonNull)
            .flatMap(role -> role.permissions().stream())
            .anyMatch(QbSodRules.SECURITY.left()::contains);
    }

    private static void sponsors(QbFirstLaunchConfig sections, Set<String> accounts,
        Function<String, QbPackages.Package> packages, Instant launch, boolean production, List<Problem> problems) {
        Set<String> staff = new HashSet<>();
        sections.operators().forEach(operator -> {
            staff.add(operator.lead());
            staff.addAll(operator.members());
        });
        Set<String> sponsorAccounts = new HashSet<>();
        for (QbFirstLaunchConfig.Sponsor sponsor : sections.sponsors()) {
            String at = "sponsors[" + sponsor.index() + "]";
            if (sections.operator(sponsor.operator()).isEmpty()) {
                problems.add(new Problem(at + ".operator", "sponsorOperator",
                    Map.of("key", String.valueOf(sponsor.operator()))));
            }
            // Q119m: another account of the run, made a sponsor of the operator. A member of an operator's staff runs
            // no sponsor account (QB_OPERATOR_MEMBER_ADD refuses MEMBER_IS_SPONSOR), and one account is one sponsor.
            if (sponsor.account() != null) {
                if (!accounts.contains(sponsor.account()) || staff.contains(sponsor.account())) {
                    problems.add(new Problem(at + ".account", "sponsorAccount", Map.of("key", sponsor.account())));
                } else if (!sponsorAccounts.add(sponsor.account())) {
                    problems.add(new Problem(at + ".account", "sponsorAccountTwice",
                        Map.of("key", sponsor.account())));
                }
            }
            if (sponsor.rewardMethods().isEmpty() || !METHODS.containsAll(sponsor.rewardMethods())
                || new HashSet<>(sponsor.rewardMethods()).size() != sponsor.rewardMethods().size()) {
                problems.add(new Problem(at + ".rewardMethods", "rewardMethods", null));
            }
            if (sponsor.packagePath() == null) {
                problems.add(new Problem(at + ".package", "packageMissing", Map.of("path", "")));
                continue;
            }
            QbPackages.Package pkg = packages.apply(sponsor.packagePath());
            if (pkg == null) {
                problems.add(new Problem(at + ".package", "packageMissing", Map.of("path", sponsor.packagePath())));
                continue;
            }
            if (pkg.read().document() == null) {
                problems.add(new Problem(sponsor.packagePath(), "packageRead", Map.of("problem",
                    String.valueOf(pkg.read().problem()), "places", String.join(", ", pkg.read().places()))));
                continue;
            }
            packageContent(sponsor, pkg, problems);
            publications(at, sponsor, sections, pkg.document(), launch, production, problems);
        }
    }

    private static void packageContent(QbFirstLaunchConfig.Sponsor sponsor, QbPackages.Package pkg,
        List<Problem> problems) {
        String at = sponsor.packagePath();
        PackagePlan.Document document = pkg.document();
        if (document.profile() != null) {
            ProfilePackage.Read profile = ProfilePackage.read(document.profile());
            profile.problems().forEach(v -> problems.add(new Problem(at + " profile" + field(v.field()),
                "profile", Map.of("code", v.ruleCode()))));
            if (profile.profile() != null && profile.profile().mailServer() != null) {
                problems.add(new Problem(at + " profile.mailServer", "profileMail", null));
            }
            for (String path : QbPackages.profileLinks(document.profile())) {
                problems.add(new Problem(at + " profile." + path, "link", null));
            }
        }
        for (PackagePlan.Quiz quiz : document.quizzes()) {
            List<Map<String, Object>> files = new ArrayList<>();
            quiz.versions().forEach(version -> files.add(version.file()));
            if (quiz.current() != null) {
                files.add(quiz.current());
            }
            for (Map<String, Object> file : files) {
                QuizFileFormat.Reading reading = QuizFileFormat.read(file);
                if (!reading.supported()) {
                    problems.add(new Problem(at + " quizzes." + quiz.key(), "quizFile",
                        Map.of("code", String.valueOf(reading.problem()))));
                    continue;
                }
                QuizFileChecks.check(reading.file(), QbPackages.declared(QbParams.CONTENT_MAX_QUESTIONS))
                    .forEach(v -> problems.add(new Problem(at + " quizzes." + quiz.key() + field(v.field()),
                        "quizFile", Map.of("code", v.ruleCode()))));
            }
        }
        PackagePlan.Planned planned = pkg.planned();
        List<String> left = new ArrayList<>();
        planned.tooLarge().forEach(title -> left.add(title));
        planned.oversized().forEach(o -> left.add(o.title()));
        planned.orphans().forEach(left::add);
        planned.unbound().forEach(left::add);
        planned.treesSkipped().forEach(tree -> left.add(String.valueOf(tree)));
        if (!left.isEmpty()) {
            problems.add(new Problem(at, "packagePlan", Map.of("items", String.join(", ", left))));
        }
        pkg.uploads().forEach((step, uploads) -> uploads.forEach(upload -> {
            if (pkg.bytes(upload) == null) {
                problems.add(new Problem(at + " " + upload.source() + ".files." + upload.fileKey(), "fileData",
                    null));
            }
        }));
    }

    /**
     * Q124: the gate quiz of becoming a Sponsor ({@code sponsorGate: true}): at most one in the configuration, and on a
     * production system exactly one (without it the Sponsor pages would take any new address).
     */
    /** The languages an AI notice's title and text may be written in; Japanese and English are required. */
    static final Set<String> NOTICE_LANGUAGES = Set.of("zh", "ja", "en");

    /**
     * The AI notice the run publishes (the requester, 2026-12-16: the AI is on after a reset): its title and the files
     * of its text in Japanese and English at least (what {@code QB_LEGAL_PUBLISH} requires), no other language, each
     * file there, within the lengths, and not a test placeholder. Without {@code aiNotice} the run publishes
     * {@code QB_SETUP}'s draft, a marked test placeholder: refused on production.
     */
    static void aiNotice(FirstLaunchConfig config, QbFirstLaunchConfig sections, boolean production,
        List<Problem> problems) {
        Object written = config.document().get("aiNotice");
        if (written == null) {
            if (production) {
                problems.add(new Problem("aiNotice", "aiNoticeMissing", null));
            }
            return;
        }
        if (!(written instanceof Map<?, ?> fields)) {
            problems.add(new Problem("aiNotice", "shape", Map.of("shape", "map")));
            return;
        }
        legalText(config, "aiNotice", "aiNotice", fields, sections.aiNotice(), production, problems);
    }

    /**
     * The other legal texts the run publishes (the requester, 2026-12-23: a reset publishes everything, nothing is
     * pasted by hand), each as {@link #aiNotice} is checked, under its key of
     * {@link QbFirstLaunchConfig#LEGAL_TEXT_KEYS}. Production needs every text users accept before going live
     * ({@code QbLegal.REQUIRED_FOR_LIVE}: the terms and the privacy policy), and none may still have an unfilled
     * 【…】 placeholder of a fact (the operator's name, address…) there; elsewhere those are warnings
     * ({@link #legalTextWarnings}).
     */
    static void legalTexts(FirstLaunchConfig config, QbFirstLaunchConfig sections, boolean production,
        List<Problem> problems) {
        Object written = config.document().get("legalTexts");
        if (written != null && !(written instanceof Map<?, ?>)) {
            problems.add(new Problem("legalTexts", "shape", Map.of("shape", "map")));
            return;
        }
        Map<String, Object> texts = QbFirstLaunchConfig.map(written);
        texts.forEach((key, text) -> {
            String at = "legalTexts." + key;
            if (!QbFirstLaunchConfig.LEGAL_TEXT_KEYS.containsKey(key)) {
                problems.add(new Problem(at, "unknownKey", Map.of("key", key)));
            } else if (!(text instanceof Map<?, ?> fields)) {
                problems.add(new Problem(at, "shape", Map.of("shape", "map")));
            } else {
                legalText(config, at, "legalText", fields,
                    sections.legalTexts().get(QbFirstLaunchConfig.LEGAL_TEXT_KEYS.get(key)), production, problems);
            }
        });
        if (production) {
            QbFirstLaunchConfig.LEGAL_TEXT_KEYS.forEach((key, kind) -> {
                if (com.jabiz.quizbuks.messaging.QbLegal.REQUIRED_FOR_LIVE.contains(kind)
                    && !sections.legalTexts().containsKey(kind)) {
                    problems.add(new Problem("legalTexts." + key, "legalTextMissing", Map.of("key", key)));
                }
            });
        }
    }

    /**
     * Off production: the texts users accept that the run leaves as test placeholders, and the configured texts that
     * still have a 【…】 placeholder of a fact (published as they are: a test system may show them).
     */
    static List<Problem> legalTextWarnings(FirstLaunchConfig config, QbFirstLaunchConfig sections) {
        List<Problem> warnings = new ArrayList<>();
        QbFirstLaunchConfig.LEGAL_TEXT_KEYS.forEach((key, kind) -> {
            if (com.jabiz.quizbuks.messaging.QbLegal.REQUIRED_FOR_LIVE.contains(kind)
                && !sections.legalTexts().containsKey(kind)) {
                warnings.add(new Problem("legalTexts." + key, "legalTextPlaceholder", Map.of("key", key)));
            }
        });
        List<Problem> unfilled = new ArrayList<>();
        if (sections.aiNotice() != null) {
            unfilled(config, "aiNotice", sections.aiNotice(), unfilled);
        }
        QbFirstLaunchConfig.LEGAL_TEXT_KEYS.forEach((key, kind) -> {
            QbFirstLaunchConfig.LegalText text = sections.legalTexts().get(kind);
            if (text != null) {
                unfilled(config, "legalTexts." + key, text, unfilled);
            }
        });
        warnings.addAll(unfilled);
        return warnings;
    }

    /** A placeholder of a fact still to be filled in a legal text: 【運営者名】, 【住所】… */
    static final java.util.regex.Pattern UNFILLED = java.util.regex.Pattern.compile("【[^】\\n]{1,40}】");

    private static void unfilled(FirstLaunchConfig config, String place, QbFirstLaunchConfig.LegalText text,
        List<Problem> problems) {
        text.body().forEach((language, path) -> {
            String file = path == null ? null : String.valueOf(path).strip();
            if (file == null || file.isEmpty() || !config.files().exists(file)) {
                return;
            }
            java.util.regex.Matcher matcher = UNFILLED.matcher(
                new String(config.files().read(file), java.nio.charset.StandardCharsets.UTF_8));
            java.util.Set<String> found = new java.util.TreeSet<>();
            while (matcher.find()) {
                found.add(matcher.group());
            }
            if (!found.isEmpty()) {
                problems.add(new Problem(place + ".body." + language, "legalTextUnfilled",
                    Map.of("placeholders", String.join(" ", found))));
            }
        });
    }

    /**
     * One legal text as written: its title and the files of its text in Japanese and English at least (what
     * {@code QB_LEGAL_PUBLISH} requires), no other language or key, each file there, within the lengths, not a test
     * placeholder, and on production with no 【…】 placeholder of a fact left.
     *
     * @param codes the problems' codes start with it: {@code aiNotice} (its codes came first) or {@code legalText}
     */
    private static void legalText(FirstLaunchConfig config, String place, String codes, Map<?, ?> fields,
        QbFirstLaunchConfig.LegalText notice, boolean production, List<Problem> problems) {
        fields.keySet().stream().map(String::valueOf).filter(key -> !Set.of("title", "body").contains(key))
            .forEach(key -> problems.add(new Problem(place + "." + key, "unknownKey", Map.of("key", key))));
        noticeLanguages(place + ".title", codes, notice.title(), problems);
        noticeLanguages(place + ".body", codes, notice.body(), problems);
        notice.title().forEach((language, title) -> {
            String text = title == null ? "" : String.valueOf(title).strip();
            if (text.length() > com.jabiz.quizbuks.messaging.QbLegal.TITLE_LENGTH
                || text.contains(com.jabiz.quizbuks.messaging.LegalDrafts.MARKER)) {
                problems.add(new Problem(place + ".title." + language, codes + "Text", Map.of("lang", language)));
            }
        });
        notice.body().forEach((language, path) -> {
            String file = path == null ? null : String.valueOf(path).strip();
            if (file == null || file.isEmpty() || !config.files().exists(file)) {
                problems.add(new Problem(place + ".body." + language, codes + "File", Map.of("path",
                    String.valueOf(path))));
                return;
            }
            String text = new String(config.files().read(file), java.nio.charset.StandardCharsets.UTF_8).strip();
            if (text.isEmpty() || text.length() > com.jabiz.quizbuks.messaging.QbLegal.BODY_LENGTH
                || text.contains(com.jabiz.quizbuks.messaging.LegalDrafts.MARKER)) {
                problems.add(new Problem(place + ".body." + language, codes + "Text", Map.of("lang", language)));
            }
        });
        if (production) {
            unfilled(config, place, notice, problems);
        }
    }

    private static void noticeLanguages(String place, String codes, Map<String, Object> written,
        List<Problem> problems) {
        written.keySet().stream().filter(language -> !NOTICE_LANGUAGES.contains(language))
            .forEach(language -> problems.add(new Problem(place + "." + language, "unknownKey",
                Map.of("key", language))));
        List<String> missing = com.jabiz.quizbuks.messaging.QbLegal.REQUIRED_LANGUAGES.stream()
            .filter(language -> written.get(language) == null || String.valueOf(written.get(language)).isBlank())
            .toList();
        if (!missing.isEmpty()) {
            problems.add(new Problem(place, codes + "Languages", Map.of("languages", String.join(", ", missing))));
        }
    }

    private static void sponsorGate(QbFirstLaunchConfig sections, boolean production, List<Problem> problems) {
        long gates = sections.sponsors().stream().flatMap(sponsor -> sponsor.publications().values().stream())
            .filter(QbFirstLaunchConfig.PublicationExtra::sponsorGate).count();
        if (gates > 1) {
            problems.add(new Problem("sponsors", "sponsorGateTwice", null));
        } else if (gates == 0 && production) {
            problems.add(new Problem("sponsors", "sponsorGateMissing", null));
        }
    }

    /**
     * Q124: the gate quiz is an operator's own sponsor's (as the official quizzes), bound to no node (passing it opens
     * the Sponsor entry, not a node), without a reward, and in every language of the app (every new Sponsor answers it).
     */
    private static void sponsorGateQuiz(String place, QbFirstLaunchConfig.Sponsor sponsor,
        PackagePlan.Document document, PackagePlan.Publication publication, QbFirstLaunchConfig.PublicationExtra extra,
        List<Problem> problems) {
        if (extra.official() || publication.node() != null) {
            problems.add(new Problem(place + ".sponsorGate", "sponsorGateNode", null));
        }
        if (sponsor.account() != null) {
            problems.add(new Problem(place + ".sponsorGate", "platformNodeSponsor", null));
        }
        List<String> missing = officialLanguagesMissing(document, publication);
        if (!missing.isEmpty()) {
            problems.add(new Problem(place, "platformQuizLanguages", Map.of("name", publication.name(),
                "languages", String.join(", ", missing))));
        }
        if (extra.rewardMethod() != null || extra.redeemDescription() != null || extra.prizeName() != null
            || extra.digitalDelivery() != null || extra.digitalDescription() != null || extra.sampleDigital()) {
            problems.add(new Problem(place, "platformReward", null));
        }
    }

    /**
     * An official quiz ({@code platformNode}): a node of the official platform map, bound only by an operator's own
     * sponsor ({@code PublicationNodes.mayBind}), not bound in the package as well, and without a reward (the official
     * quizzes have none).
     */
    private static void official(String place, QbFirstLaunchConfig.Sponsor sponsor, QbFirstLaunchConfig sections,
        PackagePlan.Document document, PackagePlan.Publication publication, QbFirstLaunchConfig.PublicationExtra extra, List<Problem> problems) {
        if (sections.platformMap() == null || sections.platformMap().node(extra.platformNode()).isEmpty()) {
            problems.add(new Problem(place + ".platformNode", "platformNodeUnknown",
                Map.of("key", extra.platformNode())));
        }
        if (sponsor.account() != null) {
            problems.add(new Problem(place + ".platformNode", "platformNodeSponsor", null));
        }
        if (publication.node() != null) {
            problems.add(new Problem(place + ".platformNode", "platformNodeTwice", null));
        }
        List<String> missing = officialLanguagesMissing(document, publication);
        if (!missing.isEmpty()) {
            problems.add(new Problem(place, "platformQuizLanguages", Map.of("name", publication.name(),
                "languages", String.join(", ", missing))));
        }
        if (extra.rewardMethod() != null || extra.redeemDescription() != null || extra.prizeName() != null
            || extra.digitalDelivery() != null || extra.digitalDescription() != null || extra.sampleDigital()) {
            problems.add(new Problem(place, "platformReward", null));
        }
    }

    /**
     * The app's languages an official quiz does not offer (the requester, 2026-12-13: every Taker answers it first, in
     * their own language): those its version would not have ({@link QuizFileChecks#completeLanguages}), the
     * publication does not offer ({@code languages}; none is the base only), or whose publication name is not
     * translated (official quizzes have no reward, so the name is their only text).
     */
    static List<String> officialLanguagesMissing(PackagePlan.Document document, PackagePlan.Publication publication) {
        Map<String, Object> file = quizFile(document, publication);
        QuizFileFormat.Reading reading = file == null ? null : QuizFileFormat.read(file);
        List<String> version = reading == null || !reading.supported() ? List.of()
            : QuizFileChecks.completeLanguages(reading.file());
        String base = version.isEmpty() ? null : version.getFirst();
        List<String> offered = PackageJson.items(publication.settings().get("languages")).stream()
            .map(String::valueOf).toList();
        if (offered.isEmpty() && base != null) {
            offered = List.of(base);
        }
        Map<String, Object> translations = PackageJson.isObject(publication.settings().get("translations"))
            ? PackageJson.object(publication.settings().get("translations")) : Map.of();
        List<String> missing = new ArrayList<>();
        for (String language : QbContent.LANGUAGES) {
            boolean named = language.equals(base) || PackageJson.isObject(translations.get(language))
                && PackageJson.object(translations.get(language)).get("name") instanceof String name
                && !name.isBlank();
            if (!version.contains(language) || !offered.contains(language) || !named) {
                missing.add(language);
            }
        }
        return missing;
    }

    /** The quiz file a publication's version names: that version's, else the quiz's current or last one; or null. */
    private static Map<String, Object> quizFile(PackagePlan.Document document, PackagePlan.Publication publication) {
        for (PackagePlan.Quiz quiz : document.quizzes()) {
            if (!quiz.key().equals(publication.quiz())) {
                continue;
            }
            for (PackagePlan.QuizVersion version : quiz.versions()) {
                if (version.key().equals(publication.version())) {
                    return version.file();
                }
            }
            if (quiz.current() != null) {
                return quiz.current();
            }
            return quiz.versions().isEmpty() ? null : quiz.versions().getLast().file();
        }
        return null;
    }

    private static void publications(String at, QbFirstLaunchConfig.Sponsor sponsor, QbFirstLaunchConfig sections,
        PackagePlan.Document document, Instant launch, boolean production, List<Problem> problems) {
        Set<String> names = new HashSet<>();
        for (PackagePlan.Publication publication : document.publications()) {
            String name = publication.name();
            String place = at + ".publications." + name;
            if (!names.add(name)) {
                problems.add(new Problem(sponsor.packagePath(), "publicationTwice", Map.of("name", name)));
                continue;
            }
            QbFirstLaunchConfig.PublicationExtra extra = sponsor.publications().get(name);
            if (extra == null) {
                problems.add(new Problem(at + ".publications", "publicationMissing", Map.of("name", name)));
                continue;
            }
            if (extra.sponsorGate()) {
                sponsorGateQuiz(place, sponsor, document, publication, extra, problems);
            } else if (extra.official()) {
                official(place, sponsor, sections, document, publication, extra, problems);
            } else if (!METHODS.contains(extra.rewardMethod())
                || !sponsor.rewardMethods().contains(extra.rewardMethod())) {
                problems.add(new Problem(place + ".rewardMethod", "rewardMethod", null));
            }
            if (extra.noReward()) {
                // No reward: nothing of a prize to check.
            } else if (extra.digital()) {
                digital(place, extra, publication.settings(), production, problems);
            } else if (extra.redeemDescription() == null || extra.redeemDescription().isEmpty()
                || extra.redeemDescription().length() > PublishingLimits.REDEEM_DESCRIPTION_LENGTH) {
                problems.add(new Problem(place + ".redeemDescription", "redeemDescription",
                    Map.of("max", PublishingLimits.REDEEM_DESCRIPTION_LENGTH)));
            }
            if (!extra.digital() && (extra.digitalDelivery() != null || extra.digitalDescription() != null
                || extra.sampleDigital())) {
                problems.add(new Problem(place, "digitalOnly", null));
            }
            if (extra.prizeName() != null && (extra.prizeName().isBlank()
                || extra.prizeName().codePointCount(0, extra.prizeName().length())
                    > com.jabiz.quizbuks.publishing.PrizeNames.LENGTH)) {
                problems.add(new Problem(place + ".prizeName", "prizeName",
                    Map.of("max", com.jabiz.quizbuks.publishing.PrizeNames.LENGTH)));
            }
            Instant start = extra.start(launch);
            Instant end = extra.end(start);
            if (start == null) {
                problems.add(new Problem(place + ".startAt", "startAt", null));
            }
            if (end == null || start != null && !end.isAfter(start)) {
                problems.add(new Problem(place + ".endAt", "endAt", null));
            } else if (start != null && java.time.Duration.between(start, end)
                .compareTo(PublishingLimits.MAX_RUNNING) > 0) {
                problems.add(new Problem(place + ".endAt", "running", Map.of("days",
                    PublishingLimits.MAX_RUNNING.toDays())));
            }
            // With no reward (section 4) a publication is open only bound to a node of its graph (TierCoverage).
            if (publication.node() == null && !extra.noReward()) {
                problems.add(new Problem(place, "unbound", null));
            }
            money(place, publication, problems);
        }
        for (String name : sponsor.publications().keySet()) {
            if (!names.contains(name)) {
                problems.add(new Problem(at + ".publications." + name, "publicationUnknown", Map.of("name", name)));
            }
        }
    }

    /**
     * A digital prize (Q119m): its delivery and description, the configuration's or else the package's, and where its
     * codes come from. The configuration holds no codes (no secrets, D82): a pool or a shared code is made up by the
     * run ({@code sampleDigital}), which only a sample does and never on production.
     */
    private static void digital(String place, QbFirstLaunchConfig.PublicationExtra extra, Map<String, Object> settings,
        boolean production, List<Problem> problems) {
        String delivery = digitalDelivery(extra, settings);
        String description = digitalDescription(extra, settings);
        if (delivery == null || !DELIVERIES.contains(delivery)) {
            problems.add(new Problem(place + ".digitalDelivery", "digitalDelivery", null));
        }
        // Optional, as on the wizard (decision of 2026-12-16); only too long a one is refused.
        if (description != null && description.length() > PublishingLimits.REDEEM_DESCRIPTION_LENGTH) {
            problems.add(new Problem(place + ".digitalDescription", "digitalDescription",
                Map.of("max", PublishingLimits.REDEEM_DESCRIPTION_LENGTH)));
        }
        boolean coded = POOL.equals(delivery) || SHARED.equals(delivery);
        if (coded && !extra.sampleDigital() || !coded && extra.sampleDigital()) {
            problems.add(new Problem(place + ".sampleDigital", "digitalCodes", null));
        } else if (extra.sampleDigital() && production) {
            problems.add(new Problem(place + ".sampleDigital", "sampleProduction", null));
        }
        if (POOL.equals(delivery) && !(settings.get("maxWinners") instanceof Number winners
            && winners.intValue() > 0 && winners.intValue() <= PublishingLimits.MAX_POOL_WINNERS)) {
            problems.add(new Problem(place, "digitalPool", Map.of("max", PublishingLimits.MAX_POOL_WINNERS)));
        }
    }

    /** A digital prize's delivery: the configuration's, else the package's. */
    static String digitalDelivery(QbFirstLaunchConfig.PublicationExtra extra, Map<String, Object> settings) {
        return extra.digitalDelivery() != null ? extra.digitalDelivery() : (String) settings.get("digitalDelivery");
    }

    /** A digital prize's description: the configuration's, else the package's. */
    static String digitalDescription(QbFirstLaunchConfig.PublicationExtra extra, Map<String, Object> settings) {
        String description = extra.digitalDescription() != null ? extra.digitalDescription()
            : (String) settings.get("digitalDescription");
        return description == null ? null : description.strip();
    }

    /**
     * Section 4: nothing of the publication moves money or reserves any. A tier's reward is no money: the reward is
     * offline or digital (the configuration allows no other), and the amount only says what it is worth (Q119m).
     */
    private static void money(String place, PackagePlan.Publication publication, List<Problem> problems) {
        Map<String, Object> settings = publication.settings();
        boolean paid = nonZero(settings.get("budgetCap")) || nonZero(settings.get("entryFee"))
            || settings.get("referral") != null && PackageJson.isObject(settings.get("referral"));
        if (paid) {
            problems.add(new Problem(place, "money", null));
        }
        if (!PackageJson.items(settings.get("conditions")).isEmpty() && !"INVITED".equals(settings.get("audience"))
            || publication.sharedVideo() != null && !publication.sharedVideo().isEmpty()) {
            problems.add(new Problem(place, "audience", null));
        }
    }

    private static void params(QbFirstLaunchConfig sections, List<String> domains, List<Problem> problems) {
        sections.params().forEach((key, value) -> {
            String at = "params." + key;
            if (value == null || value instanceof Map<?, ?> || value instanceof List<?>) {
                problems.add(new Problem(at, "paramValue", Map.of("reason", "")));
                return;
            }
            FirstLaunchParams.Verdict verdict = FirstLaunchParams.verdict(key, String.valueOf(value));
            if (verdict != FirstLaunchParams.Verdict.SETTABLE) {
                problems.add(new Problem(at, "param" + switch (verdict) {
                    case VALUE_REFUSED -> "Refused";
                    case FIXED -> "Fixed";
                    case AMOUNT -> "Amount";
                    default -> "NotSettable";
                }, Map.of("key", key)));
                return;
            }
            // The same check of kind and range as the proposal makes (ParamKinds), before anything is written.
            Map<String, Object> kind = param(key).valueKind();
            if ("bool".equals(kind.get("type")) != (value instanceof Boolean)) {
                problems.add(new Problem(at, "paramValue", Map.of("reason", String.valueOf(kind.get("type")))));
                return;
            }
            try {
                com.jabiz.param.ParamKinds.canonical(com.jabiz.param.ParamKinds.parse(kind),
                    value instanceof Boolean ? value : String.valueOf(value));
            } catch (IllegalArgumentException e) {
                problems.add(new Problem(at, "paramValue", Map.of("reason", String.valueOf(e.getMessage()))));
                return;
            }
            if (QbParams.SUPPORT_EMAIL.equals(key) && !underDomains(String.valueOf(value), domains)) {
                problems.add(new Problem(at, "supportEmail", Map.of("domains", String.join(", ", domains))));
            }
        });
    }

    private static boolean underDomains(String address, List<String> domains) {
        int at = address.lastIndexOf('@');
        String domain = at < 0 ? "" : address.substring(at + 1).strip().toLowerCase(java.util.Locale.ROOT);
        return domains.stream().map(d -> d.strip().toLowerCase(java.util.Locale.ROOT))
            .anyMatch(d -> domain.equals(d) || domain.endsWith("." + d));
    }

    /** The keys each section may hold (S3: a misspelt key is refused rather than ignored). */
    private static final Set<String> OPERATOR_KEYS = Set.of("key", "name", "default", "lead", "members", "prices");
    /** The price lists an operator's {@code prices} may set, and what each is written with (all required). */
    static final Map<String, List<String>> PRICE_LISTS = Map.of(
        "distribution", List.of("rate", "unitFloor", "unitCeiling", "minimumDeposit"),
        "audience", List.of("minimumFee", "dailyPrice"),
        "exposure", List.of("unit"));
    private static final Set<String> SPONSOR_KEYS = Set.of("operator", "account", "package", "rewardMethods",
        "publications");
    private static final Set<String> PUBLICATION_KEYS = Set.of("rewardMethod", "redeemDescription", "startAt",
        "endAt", "prizeName", "digitalDelivery", "digitalDescription", "sampleDigital", "platformNode", "sponsorGate");
    private static final Set<String> MAP_KEYS = Set.of("name", "description", "nodes", "achievements");
    private static final Set<String> MAP_ACHIEVEMENT_KEYS = Set.of("key", "name", "description", "recordRule");
    private static final Set<String> MAP_NODE_KEYS = Set.of("key", "name", "description", "condition", "gate");

    /** The sections' shapes: lists and maps where they belong, and no key the first launch does not read. */
    private static void shapes(Map<String, Object> document, List<Problem> problems) {
        Object operators = document.get("operators");
        Object sponsors = document.get("sponsors");
        Object params = document.get("params");
        if (operators != null && !(operators instanceof List<?>)) {
            problems.add(new Problem("operators", "shape", Map.of("shape", "list")));
        }
        if (sponsors != null && !(sponsors instanceof List<?>)) {
            problems.add(new Problem("sponsors", "shape", Map.of("shape", "list")));
        }
        if (params != null && !(params instanceof Map<?, ?>)) {
            problems.add(new Problem("params", "shape", Map.of("shape", "map")));
        }
        keys("operators", operators, OPERATOR_KEYS, problems);
        keys("sponsors", sponsors, SPONSOR_KEYS, problems);
        Object map = document.get("platformMap");
        if (map != null) {
            if (!(map instanceof Map<?, ?> fields)) {
                problems.add(new Problem("platformMap", "shape", Map.of("shape", "map")));
            } else {
                fields.keySet().stream().map(String::valueOf).filter(key -> !MAP_KEYS.contains(key))
                    .forEach(key -> problems.add(new Problem("platformMap." + key, "unknownKey",
                        Map.of("key", key))));
                if (fields.get("nodes") != null && !(fields.get("nodes") instanceof List<?>)) {
                    problems.add(new Problem("platformMap.nodes", "shape", Map.of("shape", "list")));
                }
                keys("platformMap.nodes", fields.get("nodes"), MAP_NODE_KEYS, problems);
                if (fields.get("achievements") != null && !(fields.get("achievements") instanceof List<?>)) {
                    problems.add(new Problem("platformMap.achievements", "shape", Map.of("shape", "list")));
                }
                keys("platformMap.achievements", fields.get("achievements"), MAP_ACHIEVEMENT_KEYS, problems);
            }
        }
        List<Object> written = QbFirstLaunchConfig.list(sponsors);
        for (int i = 0; i < written.size(); i++) {
            if (!(written.get(i) instanceof Map<?, ?> sponsor)) {
                continue;
            }
            Object publications = sponsor.get("publications");
            String at = "sponsors[" + i + "].publications";
            if (publications != null && !(publications instanceof Map<?, ?>)) {
                problems.add(new Problem(at, "shape", Map.of("shape", "map")));
                continue;
            }
            QbFirstLaunchConfig.map(publications).forEach((name, extra) -> {
                if (!(extra instanceof Map<?, ?> fields)) {
                    problems.add(new Problem(at + "." + name, "shape", Map.of("shape", "map")));
                    return;
                }
                fields.keySet().stream().map(String::valueOf).filter(key -> !PUBLICATION_KEYS.contains(key))
                    .forEach(key -> problems.add(new Problem(at + "." + name + "." + key, "unknownKey",
                        Map.of("key", key))));
                Object sample = fields.get("sampleDigital");
                if (sample != null && !(sample instanceof Boolean)) {
                    problems.add(new Problem(at + "." + name + ".sampleDigital", "shape", Map.of("shape", "boolean")));
                }
            });
        }
    }

    private static void keys(String section, Object value, Set<String> allowed, List<Problem> problems) {
        List<Object> items = QbFirstLaunchConfig.list(value);
        for (int i = 0; i < items.size(); i++) {
            String at = section + "[" + i + "]";
            if (!(items.get(i) instanceof Map<?, ?> item)) {
                problems.add(new Problem(at, "shape", Map.of("shape", "map")));
                continue;
            }
            item.keySet().stream().map(String::valueOf).filter(key -> !allowed.contains(key))
                .forEach(key -> problems.add(new Problem(at + "." + key, "unknownKey", Map.of("key", key))));
        }
    }

    /**
     * Each operator's {@code prices} (the requester, 2026-12-23: the launch's price lists): only the three lists, each
     * with all its values; yen in whole numbers (the distribution rate, the floor, the ceiling and the exposure unit
     * with at most {@value DistributionRules#SCALE} decimals); and within the headquarters' range at launch, which is
     * the one {@code QB_SETUP} declares (the run publishes the range as declared; amounts are never configured), by
     * the same rules the price processes apply when the run saves them.
     */
    private static void prices(Map<String, Object> document, QbFirstLaunchConfig sections, List<Problem> problems) {
        List<Object> written = QbFirstLaunchConfig.list(document.get("operators"));
        for (QbFirstLaunchConfig.Operator operator : sections.operators()) {
            String at = "operators[" + operator.index() + "].prices";
            Object prices = written.get(operator.index()) instanceof Map<?, ?> o ? o.get("prices") : null;
            if (prices == null) {
                continue;
            }
            if (!(prices instanceof Map<?, ?> lists)) {
                problems.add(new Problem(at, "shape", Map.of("shape", "map")));
                continue;
            }
            lists.forEach((name, list) -> {
                String listAt = at + "." + name;
                List<String> fields = PRICE_LISTS.get(String.valueOf(name));
                if (fields == null) {
                    problems.add(new Problem(listAt, "unknownKey", Map.of("key", String.valueOf(name))));
                } else if (!(list instanceof Map<?, ?> values)) {
                    problems.add(new Problem(listAt, "shape", Map.of("shape", "map")));
                } else {
                    values.keySet().stream().map(String::valueOf).filter(key -> !fields.contains(key))
                        .forEach(key -> problems.add(new Problem(listAt + "." + key, "unknownKey",
                            Map.of("key", key))));
                }
            });
            QbFirstLaunchConfig.Prices set = operator.prices();
            if (set.distribution() != null) {
                Map<String, BigDecimal> v = priceValues(at + ".distribution", set.distribution(),
                    Map.of("rate", DistributionRules.SCALE, "unitFloor", DistributionRules.SCALE,
                        "unitCeiling", DistributionRules.SCALE, "minimumDeposit", 0), problems);
                if (v != null) {
                    DistributionRules.priceProblems(new DistributionRules.Price(v.get("rate"), v.get("unitFloor"),
                            v.get("unitCeiling"), v.get("minimumDeposit")), DistributionPrices.range(declared()))
                        .forEach(violation -> problems.add(priceRange(at + ".distribution", violation)));
                }
            }
            if (set.audience() != null) {
                Map<String, BigDecimal> v = priceValues(at + ".audience", set.audience(),
                    Map.of("minimumFee", 0, "dailyPrice", 0), problems);
                if (v != null) {
                    v.forEach((field, value) -> {
                        if (value.compareTo(BigDecimal.valueOf(QbAudiencePricing.MAX_PRICE)) > 0) {
                            problems.add(new Problem(at + ".audience." + field, "priceRange",
                                Map.of("rule", "0 – " + QbAudiencePricing.MAX_PRICE)));
                        }
                    });
                }
            }
            if (set.exposure() != null) {
                Map<String, BigDecimal> v = priceValues(at + ".exposure", set.exposure(),
                    Map.of("unit", ExposureFeeRules.SCALE), problems);
                if (v != null) {
                    ExposureFeeRules.priceProblems(v.get("unit"), ExposurePrices.range(declared()))
                        .forEach(violation -> problems.add(priceRange(at + ".exposure", violation)));
                }
            }
        }
    }

    /**
     * The values of one price list, each a number of at most {@code scales} decimals and not negative; null when one
     * is missing or wrong (each such is a problem).
     */
    private static Map<String, BigDecimal> priceValues(String at, Map<String, Object> list,
        Map<String, Integer> scales, List<Problem> problems) {
        Map<String, BigDecimal> values = new java.util.LinkedHashMap<>();
        boolean fine = true;
        for (Map.Entry<String, Integer> field : new java.util.TreeMap<>(scales).entrySet()) {
            BigDecimal value = QbFirstLaunchConfig.Prices.decimal(list, field.getKey());
            if (value == null || value.signum() < 0 || value.stripTrailingZeros().scale() > field.getValue()) {
                problems.add(new Problem(at + "." + field.getKey(), "priceValue",
                    Map.of("decimals", field.getValue())));
                fine = false;
            } else {
                values.put(field.getKey(), value);
            }
        }
        return fine ? values : null;
    }

    private static Problem priceRange(String at, com.jabiz.entity.Violation violation) {
        Map<String, Object> params = violation.params() == null ? Map.of() : violation.params();
        return new Problem(at + "." + violation.field(), "priceRange", Map.of("rule",
            params.containsKey("min") ? params.get("min") + " – " + params.get("max") : violation.ruleCode()));
    }

    /** The headquarters' price ranges at the values {@code QB_SETUP} declares (the ones the run publishes). */
    private static com.jabiz.param.ParamValues declared() {
        Map<String, Object> values = new java.util.HashMap<>();
        java.util.stream.Stream.concat(QbParams.DISTRIBUTION_RANGE.stream(), QbParams.EXPOSURE_RANGE.stream())
            .forEach(key -> values.put(key, new BigDecimal(String.valueOf(param(key).value()))));
        return new com.jabiz.param.ParamValues(Instant.EPOCH, values);
    }

    static QbParams.Param param(String key) {
        return QbParams.ALL.stream().filter(param -> param.key().equals(key)).findFirst()
            .orElseThrow(() -> new IllegalStateException("No parameter " + key));
    }

    private static boolean nonZero(Object value) {
        return value instanceof Number number && number.doubleValue() != 0
            || value instanceof String text && !text.isBlank() && !"0".equals(text.strip());
    }

    private static String field(String field) {
        return field == null || field.isEmpty() ? "" : "." + field;
    }

    /** The parameters' values as the proposals take them: a boolean stays one, anything else is text. */
    static Map<String, Object> values(QbFirstLaunchConfig sections) {
        Map<String, Object> values = new LinkedHashMap<>();
        sections.params().forEach((key, value) -> values.put(key, value instanceof Boolean ? value
            : String.valueOf(value)));
        return values;
    }
}
