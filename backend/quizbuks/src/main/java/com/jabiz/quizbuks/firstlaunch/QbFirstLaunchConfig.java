package com.jabiz.quizbuks.firstlaunch;

import com.jabiz.firstlaunch.FirstLaunchConfig;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * The QuizBuks sections of the first-launch configuration (F-LAUNCH, docs/quizbuks/plans/impl/F-LAUNCH.md section
 * 1.3), as written: {@code operators}, {@code sponsors}, {@code platformMap} and {@code params}. Reading never fails; what is wrong is
 * reported by {@link QbFirstLaunchChecks} with the place it was found.
 *
 * @param operators the operators, in the order written
 * @param sponsors  the operators' sponsors, in the order written: each operator's lead, and other accounts (Q119m)
 * @param params    the parameters to set, by key, as written (YAML scalars)
 * @param platformMap the official platform map Takers light (㊸), with the nodes the two gates name; null when not
 *                  written
 * @param aiNotice  the text of the AI notice the run publishes (the requester, 2026-12-16: the AI is on after a
 *                  reset); null when not written: the run publishes {@code QB_SETUP}'s draft as it is (refused on
 *                  production, where it is a test placeholder)
 * @param legalTexts the other legal texts the run publishes (the requester, 2026-12-23: a reset publishes everything,
 *                  no text is pasted by hand), by kind ({@link #LEGAL_TEXT_KEYS}), in the order written; empty when
 *                  {@code legalTexts} is not written: their drafts stay test placeholders (refused on production)
 */
public record QbFirstLaunchConfig(List<Operator> operators, List<Sponsor> sponsors, Map<String, Object> params,
    PlatformMap platformMap, LegalText aiNotice, Map<String, LegalText> legalTexts) {

    public QbFirstLaunchConfig(List<Operator> operators, List<Sponsor> sponsors, Map<String, Object> params,
        PlatformMap platformMap) {
        this(operators, sponsors, params, platformMap, null, Map.of());
    }

    /**
     * The keys of {@code legalTexts} and the kinds of legal text they publish (the AI notice is {@code aiNotice}, which
     * came first): the takers' terms, the Sponsors' terms, the privacy policy, the notice under the Act on Specified
     * Commercial Transactions and the rules of reward campaigns.
     */
    public static final Map<String, String> LEGAL_TEXT_KEYS = legalTextKeys();

    private static Map<String, String> legalTextKeys() {
        Map<String, String> keys = new LinkedHashMap<>();
        keys.put("termsApp", com.jabiz.quizbuks.messaging.QbLegal.TERMS_APP);
        keys.put("termsSponsor", com.jabiz.quizbuks.messaging.QbLegal.TERMS_SPONSOR);
        keys.put("privacy", com.jabiz.quizbuks.messaging.QbLegal.PRIVACY);
        keys.put("commerceNotice", com.jabiz.quizbuks.messaging.QbLegal.COMMERCE_NOTICE);
        keys.put("contestRules", com.jabiz.quizbuks.messaging.QbLegal.CONTEST_RULES);
        return java.util.Collections.unmodifiableMap(keys);
    }

    /**
     * A legal text the run publishes, as written: its title by language, and its text by language as a Markdown file
     * relative to the configuration's directory.
     *
     * @param title the title by language
     * @param body  the path of the text's file by language
     */
    public record LegalText(Map<String, Object> title, Map<String, Object> body) {}

    /** The gate a node of the platform map is: becoming a scholar ({@code qb.tree.gate.scholar-node}). */
    public static final String GATE_SCHOLAR = "scholar";
    /** The gate a node of the platform map is: referring friends ({@code qb.tree.gate.referrer-node}). */
    public static final String GATE_REFERRER = "referrer";
    /**
     * The gates the official platform map must name (the requester, 2026-12-13, ㊸ v264): becoming a scholar and referring
     * friends. Becoming a Sponsor is not on the map: Sponsors take no part in the skill maps; its quiz is the gate before
     * onboarding (Q124), a publication written {@code sponsorGate: true}.
     */
    public static final List<String> GATES = List.of(GATE_SCHOLAR, GATE_REFERRER);

    /**
     * A node of the official platform map, as a package's map node is written.
     *
     * @param key         the node's name within the configuration (publications name it as {@code platformNode})
     * @param name        its name by language
     * @param description its description by language, optional
     * @param condition   its condition as a package writes it, naming the map's nodes and achievements by their keys;
     *                    none: passing a publication bound to it
     * @param gate        {@link #GATE_SCHOLAR}, {@link #GATE_REFERRER} or null
     */
    public record MapNode(String key, Map<String, Object> name, Map<String, Object> description,
        Map<String, Object> condition, String gate) {

        /** The condition the node is saved with. */
        public Map<String, Object> conditionOrPassed() {
            return condition == null || condition.isEmpty()
                ? Map.of("op", "ALL", "items", List.of(Map.of("passed", true))) : condition;
        }
    }

    /**
     * The official platform map (㊸), made, reviewed and put in effect by the run as the system; its gate nodes' quizzes
     * are publications of an operator's own sponsor ({@code platformNode}); once they are live the run names the gates.
     */
    public record PlatformMap(Map<String, Object> name, Map<String, Object> description, List<MapNode> nodes,
        List<MapAchievement> achievements) {

        public PlatformMap(Map<String, Object> name, Map<String, Object> description, List<MapNode> nodes) {
            this(name, description, nodes, List.of());
        }

        public PlatformMap {
            nodes = List.copyOf(nodes);
            achievements = List.copyOf(achievements);
        }

        /** The achievement with this key, if any. */
        public java.util.Optional<MapAchievement> achievement(String key) {
            return achievements.stream().filter(a -> Objects.equals(a.key(), key)).findFirst();
        }

        /** The node of a gate, if exactly one is. */
        public java.util.Optional<MapNode> gateNode(String gate) {
            List<MapNode> found = nodes.stream().filter(n -> gate.equals(n.gate())).toList();
            return found.size() == 1 ? java.util.Optional.of(found.getFirst()) : java.util.Optional.empty();
        }

        /** The node with this key, if any. */
        public java.util.Optional<MapNode> node(String key) {
            return nodes.stream().filter(n -> Objects.equals(n.key(), key)).findFirst();
        }
    }

    /**
     * An achievement of the official Sponsor (the requester, 2026-12-13, ㊸c): got from the answers by its rule
     * ({@code achievement.RecordRule}); the map's nodes name it in their conditions by its key. The official Sponsor is
     * the lead of the default operator.
     *
     * @param key         its name within the configuration
     * @param name        its name by language
     * @param description its description by language, optional
     * @param recordRule  its rule on the answers, as {@code QB_ACHIEVEMENT_SAVE} takes it
     */
    public record MapAchievement(String key, Map<String, Object> name, Map<String, Object> description,
        Map<String, Object> recordRule) {}

    /** {@code startAt: launch}: the moment the run began. */
    public static final String LAUNCH = "launch";

    /**
     * {@code endAt: max}: the longest a publication may run from its start ({@code PublishingLimits.MAX_RUNNING}).
     * The official quizzes are the gates to becoming a scholar and a Sponsor and must stay open; their date is not
     * known when the configuration is written (the requester, 2026-12-13: the longest window, republished before it
     * ends, operations.md).
     */
    public static final String MAX = "max";

    /**
     * @param index     its place in {@code operators}
     * @param isDefault {@code default: true}: the operator new sponsors go to
     * @param lead      the account key of its lead, who is also its own sponsor
     * @param members   account keys of the other members, added once each has accepted the invitation
     * @param prices    {@code prices}: the operator's three price lists at launch, or null (none written)
     */
    public record Operator(int index, String key, String name, boolean isDefault, String lead, List<String> members,
        Prices prices) {

        public Operator(int index, String key, String name, boolean isDefault, String lead, List<String> members) {
            this(index, key, name, isDefault, lead, members, null);
        }
    }

    /**
     * An operator's price lists at launch (the requester, 2026-12-23), each as written (checked by
     * {@code QbFirstLaunchChecks}; a list not written is not set): {@code distribution} ({@code rate},
     * {@code unitFloor}, {@code unitCeiling}, {@code minimumDeposit}), {@code audience} ({@code minimumFee},
     * {@code dailyPrice}: every kind of rule at that price, only the billable ones are charged) and {@code exposure}
     * ({@code unit}). Yen; the distribution rate is yen per Kudos.
     */
    public record Prices(Map<String, Object> distribution, Map<String, Object> audience,
        Map<String, Object> exposure) {

        /** The value written under {@code key}, as an exact decimal; null when it is not a number. */
        public static BigDecimal decimal(Map<String, Object> list, String key) {
            Object value = list == null ? null : list.get(key);
            if (value instanceof Number || value instanceof String) {
                try {
                    return new BigDecimal(value.toString().strip());
                } catch (NumberFormatException e) {
                    return null;
                }
            }
            return null;
        }
    }

    /**
     * What the configuration adds to a publication of the package (the package carries no money or times).
     *
     * @param startAt {@link #LAUNCH} or a time with its offset
     * @param endAt   {@link #MAX} or a time with its offset
     * @param prizeName the prize's name (Q123e), optional: without it the save takes the description's first sentence
     * @param digitalDelivery    a digital prize's delivery (Q119m): {@code POOL}, {@code SHARED} or
     *                           {@code SPONSOR_SENT}; null takes the package's
     * @param digitalDescription a digital prize's description (Q119m); null takes the package's
     * @param sampleDigital      {@code sampleDigital: true} (Q119m, never on production): the run makes made-up codes
     *                           {@code SAMPLE-…} for a pool or a shared code, as the samples' prizes are made up
     * @param platformNode       the key of a node of the official platform map the publication is bound to (an
     *                           official quiz, an operator's own sponsor's only, with no reward); null for none
     * @param sponsorGate        {@code sponsorGate: true} (Q124): the gate quiz of becoming a Sponsor, at most one in
     *                           the configuration, an operator's own sponsor's, bound to no node and with no reward;
     *                           the run names it ({@code qb.become-sponsor.publication}) before submitting it
     */
    public record PublicationExtra(String rewardMethod, String redeemDescription, String startAt, String endAt,
        String prizeName, String digitalDelivery, String digitalDescription, boolean sampleDigital,
        String platformNode, boolean sponsorGate) {

        public PublicationExtra(String rewardMethod, String redeemDescription, String startAt, String endAt,
            String prizeName, String digitalDelivery, String digitalDescription, boolean sampleDigital,
            String platformNode) {
            this(rewardMethod, redeemDescription, startAt, endAt, prizeName, digitalDelivery, digitalDescription,
                sampleDigital, platformNode, false);
        }

        /** An official quiz: bound to the node {@code platformNode} of the official platform map, without a reward. */
        public boolean official() {
            return platformNode != null && !platformNode.isEmpty();
        }

        /** Whether the publication pays nothing: an official quiz, or the gate quiz of becoming a Sponsor (Q124). */
        public boolean noReward() {
            return official() || sponsorGate;
        }

        /** Whether the prize is a digital one (Q119m). */
        public boolean digital() {
            return QbFirstLaunchChecks.DIGITAL.equals(rewardMethod);
        }

        /** The start: the run's when {@link #LAUNCH}; null when not a time. */
        public Instant start(Instant launch) {
            return LAUNCH.equals(startAt) ? launch : time(startAt);
        }

        /**
         * The end, for a publication starting at {@code start}; null when not a time (or no start for {@link #MAX}).
         * {@link #MAX} counts from the start to the millisecond: the draft keeps the start as the package input writes
         * it (epoch milliseconds, PackageStepInputs), and the run's clock is finer (staging, 2026-12-14: the end came
         * out a fraction of a millisecond past the longest run and the submission was refused).
         */
        public Instant end(Instant start) {
            if (MAX.equals(endAt)) {
                return start == null ? null : start.truncatedTo(java.time.temporal.ChronoUnit.MILLIS)
                    .plus(com.jabiz.quizbuks.publishing.PublishingLimits.MAX_RUNNING);
            }
            return time(endAt);
        }
    }

    /**
     * @param index         its place in {@code sponsors}
     * @param operator      the operator's key
     * @param account       the account key of the sponsor (Q119m): another account of the run, made one of the
     *                      operator's sponsors; null for the operator's lead, its own sponsor
     * @param packagePath   the package, relative to the configuration's directory
     * @param rewardMethods the reward methods the sponsor may use
     * @param publications  the package's publications' additions, by the publication's name
     */
    public record Sponsor(int index, String operator, String account, String packagePath, List<String> rewardMethods,
        Map<String, PublicationExtra> publications) {}

    public QbFirstLaunchConfig {
        operators = List.copyOf(operators);
        sponsors = List.copyOf(sponsors);
        params = java.util.Collections.unmodifiableMap(new LinkedHashMap<>(params));
        legalTexts = legalTexts == null ? Map.of() : java.util.Collections.unmodifiableMap(
            new LinkedHashMap<>(legalTexts));
    }

    /** Reads the sections from the configuration's main file. */
    public static QbFirstLaunchConfig of(FirstLaunchConfig config) {
        Map<String, Object> document = config.document();
        List<Operator> operators = new ArrayList<>();
        List<Object> written = list(document.get("operators"));
        for (int i = 0; i < written.size(); i++) {
            Map<String, Object> o = map(written.get(i));
            Object prices = o.get("prices");
            operators.add(new Operator(i, text(o.get("key")), text(o.get("name")),
                Boolean.TRUE.equals(o.get("default")), text(o.get("lead")), texts(o.get("members")),
                prices instanceof Map<?, ?> lists ? new Prices(listOrNull(lists.get("distribution")),
                    listOrNull(lists.get("audience")), listOrNull(lists.get("exposure"))) : null));
        }
        List<Sponsor> sponsors = new ArrayList<>();
        written = list(document.get("sponsors"));
        for (int i = 0; i < written.size(); i++) {
            Map<String, Object> s = map(written.get(i));
            Map<String, PublicationExtra> publications = new LinkedHashMap<>();
            map(s.get("publications")).forEach((name, value) -> {
                Map<String, Object> p = map(value);
                publications.put(name, new PublicationExtra(text(p.get("rewardMethod")),
                    text(p.get("redeemDescription")), text(p.get("startAt")), text(p.get("endAt")),
                    text(p.get("prizeName")), text(p.get("digitalDelivery")), text(p.get("digitalDescription")),
                    Boolean.TRUE.equals(p.get("sampleDigital")), text(p.get("platformNode")),
                    Boolean.TRUE.equals(p.get("sponsorGate"))));
            });
            sponsors.add(new Sponsor(i, text(s.get("operator")), text(s.get("account")), text(s.get("package")),
                texts(s.get("rewardMethods")), publications));
        }
        Object notice = document.get("aiNotice");
        Map<String, LegalText> legalTexts = new LinkedHashMap<>();
        map(document.get("legalTexts")).forEach((key, text) -> {
            String kind = LEGAL_TEXT_KEYS.get(key);
            if (kind != null && text instanceof Map<?, ?>) {
                legalTexts.put(kind, legalText(text));
            }
        });
        return new QbFirstLaunchConfig(operators, sponsors, map(document.get("params")),
            platformMap(document.get("platformMap")), notice instanceof Map<?, ?> ? legalText(notice) : null,
            legalTexts);
    }

    private static LegalText legalText(Object written) {
        return new LegalText(map(map(written).get("title")), map(map(written).get("body")));
    }

    private static PlatformMap platformMap(Object value) {
        if (!(value instanceof Map<?, ?>)) {
            return null;
        }
        Map<String, Object> m = map(value);
        List<MapNode> nodes = new ArrayList<>();
        for (Object node : list(m.get("nodes"))) {
            Map<String, Object> n = map(node);
            nodes.add(new MapNode(text(n.get("key")), map(n.get("name")), mapOrNull(n.get("description")),
                mapOrNull(n.get("condition")), text(n.get("gate"))));
        }
        List<MapAchievement> achievements = new ArrayList<>();
        for (Object achievement : list(m.get("achievements"))) {
            Map<String, Object> a = map(achievement);
            achievements.add(new MapAchievement(text(a.get("key")), map(a.get("name")), mapOrNull(a.get("description")),
                mapOrNull(a.get("recordRule"))));
        }
        return new PlatformMap(map(m.get("name")), mapOrNull(m.get("description")), nodes, achievements);
    }

    private static Map<String, Object> mapOrNull(Object value) {
        return value instanceof Map<?, ?> ? map(value) : null;
    }

    /** The default operator, if exactly one is. */
    public java.util.Optional<Operator> defaultOperator() {
        List<Operator> found = operators.stream().filter(Operator::isDefault).toList();
        return found.size() == 1 ? java.util.Optional.of(found.getFirst()) : java.util.Optional.empty();
    }

    /** The operator with this key, if any. */
    public java.util.Optional<Operator> operator(String key) {
        return operators.stream().filter(o -> Objects.equals(o.key(), key)).findFirst();
    }

    /** A time with its offset ({@code 2026-12-01T09:00+09:00}), or null. */
    static Instant time(String value) {
        if (value == null) {
            return null;
        }
        try {
            return OffsetDateTime.parse(value).toInstant();
        } catch (DateTimeParseException e) {
            return null;
        }
    }

    private static Map<String, Object> listOrNull(Object value) {
        return value instanceof Map<?, ?> ? map(value) : null;
    }

    static List<Object> list(Object value) {
        return value instanceof List<?> list ? new ArrayList<>(list) : List.of();
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> map(Object value) {
        if (!(value instanceof Map<?, ?> map)) {
            return Map.of();
        }
        Map<String, Object> copy = new LinkedHashMap<>();
        ((Map<Object, Object>) map).forEach((k, v) -> copy.put(String.valueOf(k), v));
        return copy;
    }

    static String text(Object value) {
        return value == null ? null : String.valueOf(value).strip();
    }

    static List<String> texts(Object value) {
        return list(value).stream().map(QbFirstLaunchConfig::text).filter(Objects::nonNull).toList();
    }
}
