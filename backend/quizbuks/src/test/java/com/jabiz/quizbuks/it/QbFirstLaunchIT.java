package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.setup.QbParams;

import com.jabiz.context.RequestContext;
import com.jabiz.runtime.context.RequestContexts;
import com.jabiz.runtime.firstlaunch.FirstLaunchExit;
import com.jabiz.runtime.firstlaunch.FirstLaunchGate;
import com.jabiz.runtime.firstlaunch.FirstLaunchRun;
import com.jabiz.runtime.firstlaunch.FirstLaunchRuns;
import com.jabiz.runtime.test.PostgresIntegrationTest;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * F-LAUNCH Q3 (docs/quizbuks/plans/impl/F-LAUNCH.md section 9): the example configuration
 * ({@code first-launch/example/}) on a new database. The content phase makes the accounts, runs {@code QB_SETUP},
 * publishes the money switches at their first launch's values, the configured parameter and the approval rules,
 * makes the two operators with their leads as their own sponsors, imports each sponsor's package as that sponsor
 * (its images stored as uploaded by the sponsor), submits the pages and graphs, approves them, waits for them, then
 * the publications: the application opens with everything live, and no money moved. Then the waiting phase (item
 * 17): the job invites the accounts; the operators' leads accept, bind a second factor and get their roles; the super
 * administrator gets hers the same way (no fingerprint confirmation since D98); the run is done and its report mailed
 * with QuizBuks's items left for people; a taker passes a publication (offline redemption, no money); a start with
 * the configuration still there does nothing again. An operator's other member joins once her roles are in effect
 * (the platform's account-ready hook).
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.MOCK, properties = {
    "jabiz.first-launch.await-interval=100ms", "jabiz.jobs.lock-at-least-for=0s",
    "jabiz.events.delivery.enabled=true", "jabiz.mail.enabled=true",
    "jabiz.mail.from=quizbuks@example.com", "jabiz.mail.base-url=https://app.quizbuks.test",
    "spring.mail.host=localhost", "spring.mail.port=3043"})
@Import(QbFirstLaunchIT.Exits.class)
@org.junit.jupiter.api.TestMethodOrder(org.junit.jupiter.api.MethodOrderer.OrderAnnotation.class)
class QbFirstLaunchIT extends PostgresIntegrationTest {

    @org.junit.jupiter.api.extension.RegisterExtension
    static final com.icegreen.greenmail.junit5.GreenMailExtension MAIL =
        new com.icegreen.greenmail.junit5.GreenMailExtension(InvitationIT.patient(
            new com.icegreen.greenmail.util.ServerSetup(3043, null, com.icegreen.greenmail.util.ServerSetup.PROTOCOL_SMTP)));

    static final List<Integer> EXITS = new CopyOnWriteArrayList<>();
    static Path directory;

    @TestConfiguration
    static class Exits {
        @Bean
        FirstLaunchExit qbFirstLaunchItExit() {
            return EXITS::add;
        }
    }

    @DynamicPropertySource
    static void firstLaunch(DynamicPropertyRegistry registry) {
        registry.add("jabiz.first-launch.config", () -> example("kansai-direct"));
        // The AI is on after the launch: its jobs go to the AI tests' local stub, never the provider.
        registry.add("jabiz.external-services.anthropic.base-url", () -> AiItSupport.CLAUDE.url(""));
        registry.add("jabiz.external-services.anthropic.allowed-hosts", () -> "127.0.0.1");
    }

    /** The example written out, its packages made from the template with a real image. */
    static String example(String kansaiHandle) {
        try {
            directory = Files.createTempDirectory("qb-first-launch");
            Files.createDirectories(directory.resolve("sponsors/tokyo"));
            Files.createDirectories(directory.resolve("sponsors/kansai"));
            Files.writeString(directory.resolve("first-launch.yml"), resource("first-launch.yml"));
            byte[] jpeg = jpeg();
            String template = resource("sponsors/package.template.json")
                .replace("__JPEG__", Base64.getEncoder().encodeToString(jpeg))
                .replace("__SIZE__", String.valueOf(jpeg.length));
            // Tokyo's lead's own sponsor publishes the official quizzes of the platform map's two gates too.
            String official = resource("sponsors/package.official.template.json")
                .replace("__JPEG__", Base64.getEncoder().encodeToString(jpeg))
                .replace("__SIZE__", String.valueOf(jpeg.length));
            Files.writeString(directory.resolve("sponsors/tokyo/package.json"), official
                .replace("__HANDLE__", "tokyo-direct").replace("__COMPANY__", "Tokyo Direct")
                .replace("__CONTACT__", "Misaki Tanaka"));
            Files.writeString(directory.resolve("sponsors/kansai/package.json"), template
                .replace("__HANDLE__", kansaiHandle).replace("__COMPANY__", "Kansai Direct")
                .replace("__CONTACT__", "Ken Yamada"));
            return directory.resolve("first-launch.yml").toString();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static String resource(String path) throws IOException {
        try (InputStream in = QbFirstLaunchIT.class.getResourceAsStream("/first-launch/example/" + path)) {
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        }
    }

    static byte[] jpeg() throws IOException {
        BufferedImage image = new BufferedImage(64, 48, BufferedImage.TYPE_INT_RGB);
        Graphics2D graphics = image.createGraphics();
        graphics.setColor(new Color(240, 160, 190));
        graphics.fillRect(0, 0, 64, 48);
        graphics.dispose();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(image, "jpg", out);
        return out.toByteArray();
    }

    @AfterAll
    static void cleanUp() throws IOException {
        if (directory != null) {
            try (Stream<Path> paths = Files.walk(directory)) {
                paths.sorted(java.util.Comparator.reverseOrder()).forEach(path -> path.toFile().delete());
            }
        }
    }

    @Autowired
    FirstLaunchGate gate;

    @Autowired
    com.jabiz.runtime.external.ExternalJobExecutor jobExecutor;

    @Autowired
    FirstLaunchRuns runs;

    @Autowired
    com.jabiz.runtime.process.ProcessExecutor executor;

    @Autowired
    com.jabiz.runtime.process.ProcessRegistry registry;

    private static final RequestContext SYSTEM = RequestContext.system(Locale.ENGLISH, "it");

    private FirstLaunchRun run() {
        return runs.current().contextWrite(view -> RequestContexts.put(view, SYSTEM)).block().orElseThrow();
    }

    private void awaitContent() {
        long end = System.nanoTime() + Duration.ofMinutes(5).toNanos();
        while (!gate.isOpen()) {
            if (!EXITS.isEmpty() || System.nanoTime() > end) {
                throw new AssertionError("The content phase did not finish (exits " + EXITS + "): "
                    + query("SELECT kind, step_key, reason_code, reason FROM sys_first_launch_event ORDER BY event_time"));
            }
            try {
                Thread.sleep(100);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new AssertionError(e);
            }
        }
    }

    private static List<Map<String, Object>> latest(String table, String key, String where) {
        return query("SELECT * FROM (SELECT DISTINCT ON (" + key + ") * FROM " + table + " ORDER BY " + key
            + ", effect_start_time DESC, version_no DESC) v WHERE " + where);
    }

    private static String userOf(String email) {
        return String.valueOf(latest("sec_user_version", "user_id", "email = '" + email + "'").getFirst()
            .get("user_id"));
    }

    private static Object param(String key) {
        List<Map<String, Object>> rows = latest("sys_param_version", "param_key", "param_key = '" + key + "'");
        return rows.isEmpty() ? null : rows.getFirst().get("param_value");
    }

    @Test
    @org.junit.jupiter.api.Order(1)
    void theExampleLaunchesEverythingLiveAndMovesNoMoney() {
        awaitContent();
        assertThat(run().state()).isEqualTo(FirstLaunchRun.State.CONTENT_DONE);
        assertThat(EXITS).isEmpty();

        // Two operators, the first the default, each with its lead as its own sponsor.
        List<Map<String, Object>> operators = query("SELECT * FROM qb_operator");
        assertThat(operators).extracting(row -> row.get("name"))
            .containsExactlyInAnyOrder("Tokyo Operations", "Kansai Operations");
        assertThat(operators).filteredOn(row -> Boolean.TRUE.equals(row.get("default_for_new")))
            .extracting(row -> row.get("name")).containsExactly("Tokyo Operations");
        String tokyo = userOf("b.tanaka@example.co.jp");
        String kansai = userOf("c.yamada@example.co.jp");
        assertThat(operators).extracting(row -> String.valueOf(row.get("direct_sponsor_id")))
            .containsExactlyInAnyOrder(tokyo, kansai);

        // The pages are published, the graphs in effect and the publications live, all the sponsors' own.
        assertThat(query("SELECT * FROM qb_sponsor_page")).extracting(row -> row.get("status"))
            .containsOnly("PUBLISHED").hasSize(2);
        assertThat(query("SELECT * FROM qb_tree_version WHERE status = 'ACTIVE'")).hasSize(3);
        List<Map<String, Object>> publications = latest("qb_publication_version", "publication_id", "true");
        assertThat(publications).extracting(row -> row.get("status")).containsOnly("LIVE").hasSize(5);
        // The configured quizzes are offline redemptions; the official quizzes below pay nothing (Q124: the gate quiz of
        // becoming a Sponsor, bound to no node, is named by its parameter).
        String sponsorGate = String.valueOf(param(QbParams.BECOME_SPONSOR_PUBLICATION)).replaceAll("[^0-9a-f-]", "");
        assertThat(publications).filteredOn(row -> !String.valueOf(row.get("publication_id")).equals(sponsorGate))
            .filteredOn(row -> row.get("tree_id") == null
                || !"PLATFORM".equals(query("SELECT owner_kind FROM qb_tree WHERE tree_id = ?", row.get("tree_id"))
                    .getFirst().get("owner_kind")))
            .extracting(row -> row.get("reward_method")).containsOnly("OFFLINE_REDEEM").hasSize(2);
        assertThat(publications).extracting(row -> String.valueOf(row.get("sponsor_id")))
            .containsExactlyInAnyOrder(tokyo, tokyo, tokyo, tokyo, kansai);

        // The official platform map (the requester, 2026-12-13): the platform's, lit by Takers, made by the system and
        // in effect; Tokyo's lead's two official quizzes are bound to its nodes, without a reward; the two gates name
        // those nodes, and every new Sponsor has the two reward methods that move no money.
        List<Map<String, Object>> maps = query("SELECT * FROM qb_tree WHERE owner_kind = 'PLATFORM'");
        assertThat(maps).hasSize(1).allSatisfy(map -> {
            assertThat(map.get("subject_kind")).isEqualTo("TAKER");
            assertThat(map.get("created_by")).isEqualTo("system");
        });
        String map = String.valueOf(maps.getFirst().get("tree_id"));
        assertThat(query("SELECT 1 FROM qb_tree_version WHERE tree_id = ? AND status = 'ACTIVE'", map)).hasSize(1);
        Map<String, String> nodes = new java.util.HashMap<>();
        query("SELECT n.node_id, d.name->>'en' AS name FROM qb_tree_node n JOIN qb_tree_version v ON v.tree_id ="
            + " n.tree_id AND v.status = 'ACTIVE' JOIN qb_tree_node_def d ON d.version_id = v.version_id"
            + " AND d.node_id = n.node_id WHERE n.tree_id = ? AND n.active", map)
            .forEach(row -> nodes.put(String.valueOf(row.get("name")), String.valueOf(row.get("node_id"))));
        assertThat(nodes).containsOnlyKeys("Become a scholar", "Can refer friends", "Level 2");
        List<Map<String, Object>> official = publications.stream().filter(row -> map.equals(row.get("tree_id")))
            .toList();
        assertThat(official).hasSize(2).allSatisfy(row -> {
            assertThat(String.valueOf(row.get("sponsor_id"))).isEqualTo(tokyo);
            // No reward method was asked of it (PublicationEditing.paysNothing): its tiers all pay 0.
            assertThat(query("SELECT reward FROM qb_reward_tier_version WHERE publication_id = ?",
                row.get("publication_id"))).isNotEmpty().allSatisfy(tier -> assertThat(
                    ((java.math.BigDecimal) tier.get("reward")).signum()).isZero());
        });
        assertThat(official).extracting(row -> row.get("tree_node_id"))
            .containsExactlyInAnyOrder(nodes.get("Become a scholar"), nodes.get("Can refer friends"));
        assertThat(String.valueOf(param(QbParams.TREE_GATE_SCHOLAR)))
            .contains(map + "/" + nodes.get("Become a scholar"));
        // Q124: the gate quiz of becoming a Sponsor is Tokyo's lead's as well, bound to no node, paying nothing, and named.
        assertThat(publications).filteredOn(row -> String.valueOf(row.get("publication_id")).equals(sponsorGate))
            .singleElement().satisfies(row -> {
                assertThat(String.valueOf(row.get("sponsor_id"))).isEqualTo(tokyo);
                assertThat(row.get("tree_node_id")).isNull();
                assertThat(query("SELECT reward FROM qb_reward_tier_version WHERE publication_id = ?",
                    row.get("publication_id"))).isNotEmpty().allSatisfy(tier -> assertThat(
                        ((java.math.BigDecimal) tier.get("reward")).signum()).isZero());
            });
        assertThat(String.valueOf(param(QbParams.TREE_GATE_REFERRER)))
            .contains(map + "/" + nodes.get("Can refer friends"));
        // Becoming a Sponsor is off the map (the requester, 2026-12-13): the run no longer names its old gate.
        assertThat(param("qb.tree.gate.sponsor-apply-node")).isNull();
        // The official Sponsor is Tokyo's lead, and its achievements are on the map: the condition-only one holds the
        // level's condition, listed nowhere and with no certificate (the requester, 2026-12-13).
        assertThat(String.valueOf(param(QbParams.ACHIEVEMENT_OFFICIAL_OWNER))).contains(tokyo);
        // Q127: the official account's Exposure videos pay no exposure fee: the free list is the same account, in
        // effect with the first launch (nobody publishes it afterwards).
        assertThat(String.valueOf(param(QbParams.EXPOSURE_VIDEO_FREE_PUBLISHERS))).contains(tokyo);
        List<Map<String, Object>> achievements = query("SELECT name->>'en' AS name, record_rule, owner_id"
            + " FROM qb_achievement");
        assertThat(achievements).extracting(row -> String.valueOf(row.get("name")))
            .containsExactlyInAnyOrder("First pass", "2 passes as a Learner");
        assertThat(achievements).allSatisfy(row -> assertThat(String.valueOf(row.get("owner_id"))).isEqualTo(tokyo));
        assertThat(achievements).filteredOn(row -> "2 passes as a Learner".equals(row.get("name")))
            .singleElement().satisfies(row -> assertThat(String.valueOf(row.get("record_rule")))
                .contains("conditionOnly", "sinceScholar", "allPublishers"));
        assertThat(String.valueOf(param(QbParams.REWARD_DEFAULT_METHODS))).contains("DIGITAL_PRIZE,OFFLINE_REDEEM");
        // Both gates and the default methods were proposed by the system and published by the first launch.
        assertThat(latest("sys_control_change_version", "change_id", "true")).filteredOn(row ->
                QbParams.TREE_GATE_SCHOLAR.equals(row.get("target_key"))
                || QbParams.TREE_GATE_REFERRER.equals(row.get("target_key"))
                || QbParams.ACHIEVEMENT_OFFICIAL_OWNER.equals(row.get("target_key"))
                || QbParams.EXPOSURE_VIDEO_FREE_PUBLISHERS.equals(row.get("target_key"))
                || QbParams.BECOME_SPONSOR_PUBLICATION.equals(row.get("target_key")))
            .hasSize(5).allSatisfy(row -> assertThat(row.get("status")).isEqualTo("PUBLISHED"));

        // The images are stored as uploaded by the sponsors (avatar, cover and the question's image each).
        assertThat(query("SELECT uploaded_by FROM sys_file")).extracting(row -> String.valueOf(row.get("uploaded_by")))
            .hasSize(6).containsOnly(tokyo, kansai);

        // The configured parameter and a money switch took effect; a switch that waits for a decision did not.
        assertThat(String.valueOf(param("qb.ai.sponsor.daily-jobs"))).contains("5");
        assertThat(String.valueOf(param("qb.kudos.buy.enabled"))).contains("false");
        // The requester, 2026-12-15: a switch that waits for a decision is in effect as off, not left a proposal.
        assertThat(String.valueOf(param("qb.help.enabled"))).contains("false");
        // The requester, 2026-12-16: the AI is on after a reset, its notice published by the same run (this
        // configuration writes no aiNotice: off production the setup's draft is published as it is).
        assertThat(String.valueOf(param("qb.ai.enabled"))).contains("true");
        assertThat(query("SELECT legal_version_no, requires_consent, published_by FROM qb_legal_version_version"
            + " WHERE kind = 'AI_NOTICE'")).singleElement().satisfies(row -> {
                assertThat(String.valueOf(row.get("legal_version_no"))).isEqualTo("1");
                assertThat(row.get("requires_consent")).isEqualTo(true);
                assertThat(row.get("published_by")).isEqualTo(com.jabiz.context.RequestContext.SYSTEM_ACTOR);
            });
        assertThat(query("SELECT 1 FROM qb_legal_version_version WHERE kind <> 'AI_NOTICE'")).isEmpty();
        // Staging reset, 2026-12-14: a switch turned on has what its feature reads in effect, not left as proposals.
        com.jabiz.quizbuks.setup.FirstLaunchSwitches.ALL.stream()
            .filter(com.jabiz.quizbuks.setup.FirstLaunchSwitches.Row::takesEffectAtLaunch)
            .filter(row -> Boolean.TRUE.equals(row.value()))
            .forEach(row -> com.jabiz.quizbuks.setup.FirstLaunchSwitches.REQUIRES.get(row.key())
                .forEach(key -> assertThat(param(key)).as(row.key() + " needs " + key).isNotNull()));

        // Every approval the run asked for was decided by the first launch, level by level, bound to its content.
        List<Map<String, Object>> requests = latest("sys_approval_request_version", "request_id", "true");
        assertThat(requests).isNotEmpty().allSatisfy(request -> {
            assertThat(request.get("status")).isEqualTo("APPROVED");
            assertThat(String.valueOf(request.get("content_hash"))).hasSize(64);
        });
        List<Map<String, Object>> decisions = query("SELECT request_id, approver_id FROM sys_approval_decision");
        assertThat(decisions).hasSizeGreaterThanOrEqualTo(requests.size())
            .allSatisfy(row -> assertThat(String.valueOf(row.get("approver_id"))).startsWith("first-launch:"));
        assertThat(decisions).extracting(row -> String.valueOf(row.get("request_id"))).containsAll(
            requests.stream().map(row -> String.valueOf(row.get("request_id"))).toList());

        // The approval rules were published; the separation of duties stays a proposal for people (D82).
        List<Map<String, Object>> changes = latest("sys_control_change_version", "change_id", "true");
        assertThat(changes).filteredOn(row -> "SysApprovalRule".equals(row.get("target_entity")))
            .hasSize(com.jabiz.quizbuks.setup.QbApprovalRules.ALL.size())
            .allSatisfy(row -> assertThat(row.get("status")).isEqualTo("PUBLISHED"));
        assertThat(changes).filteredOn(row -> "SysSodRule".equals(row.get("target_entity")))
            .hasSize(com.jabiz.quizbuks.setup.QbSodRules.ALL.size())
            .allSatisfy(row -> assertThat(row.get("status")).isEqualTo("PROPOSED"));
        // The requester, 2026-12-15 ("以后重置，就直接发布"): nothing else of QB_SETUP is left a proposal.
        assertThat(changes).filteredOn(row -> !"SysSodRule".equals(row.get("target_entity")))
            .filteredOn(row -> "PROPOSED".equals(row.get("status")))
            .extracting(row -> String.valueOf(row.get("target_key"))).isEmpty();
        // Publications are reviewed: the switch is in effect at its declared value (no automatic approval).
        assertThat(String.valueOf(param("qb.review.publication.auto"))).contains("false");

        // Staging reset, 2026-12-14 (second time): the amounts QB_SETUP proposes are in effect, the top-up's four first
        // (the Sponsor's top-up dialog showed PARAM_NOT_FOUND); those left to people are not.
        for (String key : List.of(QbParams.TOPUP_MIN, QbParams.TOPUP_MAX, QbParams.TOPUP_NEW_SPONSOR_DAYS,
            QbParams.TOPUP_NEW_SPONSOR_MAX_TOTAL, QbParams.TRANSFER_THRESHOLD, QbParams.TRANSFER_REVIEW_ABOVE,
            QbParams.TRANSFER_FEE, QbParams.TRANSFER_HOLD_DAYS)) {
            assertThat(param(key)).as(key).isNotNull();
        }
        assertThat(String.valueOf(param(QbParams.PROSPECT_ENABLED))).contains("false");
        assertThat(String.valueOf(param(QbParams.HELP_ENABLED))).contains("false");
        QbParams.BANK_RECEIVING.forEach(key -> assertThat(param(key)).as(key).isNotNull());
        // The check over every process: nothing a process loads as required is left without a value, and taking
        // one of them out of what the run puts into effect is refused. (The top-up now loads its four limits as
        // optional and says QB_TOPUP_UNAVAILABLE, TopUpParamsUnsetIT; the second staging reset's case is refused by
        // proposalsLeft as well, QbFirstLaunchChecksTest.)
        Map<String, java.util.Set<String>> reads = com.jabiz.quizbuks.firstlaunch.QbFirstLaunchChecks.requiredReads(
            registry.all());
        java.util.Set<String> inEffect = com.jabiz.quizbuks.firstlaunch.QbFirstLaunchChecks.inEffect(
            java.util.Set.of("qb.ai.sponsor.daily-jobs"));
        assertThat(com.jabiz.quizbuks.firstlaunch.QbFirstLaunchChecks.requiredParams(reads, inEffect)).isEmpty();
        List<String> controlledReads = reads.keySet().stream().filter(QbParams.CONTROLLED::contains).toList();
        assertThat(controlledReads).isNotEmpty();
        java.util.Set<String> asOnStaging = new java.util.HashSet<>(inEffect);
        asOnStaging.removeAll(controlledReads);
        assertThat(com.jabiz.quizbuks.firstlaunch.QbFirstLaunchChecks.requiredParams(reads, asOnStaging))
            .extracting(problem -> problem.params().get("key")).containsExactlyInAnyOrderElementsOf(controlledReads);
        // Every consumer of the approvals decided takes them in its stride.
        assertThat(query("SELECT 1 FROM sys_outbox_event WHERE event_type = 'jabiz.approval.approved'")).isNotEmpty();
        while (deliverer.deliverPending().block() > 0) {
            // until every event is delivered
        }
        assertThat(query("SELECT consumer, error FROM sys_outbox_attempt")).isEmpty();
        assertThat(query("SELECT 1 FROM sys_event_consumption c JOIN sys_outbox_event e ON e.event_id = c.event_id"
            + " WHERE e.event_type = 'jabiz.approval.approved' AND c.consumer = 'qb.transfer-approved'")).isNotEmpty();

        // Nothing moved money or was held for it (plan section 4).
        assertThat(query("SELECT 1 FROM ledger_transaction_version")).isEmpty();
        assertThat(query("SELECT 1 FROM ledger_entry_version")).isEmpty();
        assertThat(query("SELECT 1 FROM qb_prepayment")).isEmpty();
        assertThat(query("SELECT 1 FROM qb_wallet WHERE balance <> 0 OR pending_amount <> 0 OR pending_out <> 0"))
            .isEmpty();

        // Once the content phase is done, no system call makes an operator with a lead who has not verified.
        String unverified = userOf("a.suzuki@example.co.jp");
        @SuppressWarnings("unchecked")
        var save = (com.jabiz.process.ProcessDefinition<Object, Object, com.jabiz.process.ProcessContext>)
            registry.findLatest(com.jabiz.quizbuks.operator.OperatorProcesses.SAVE).orElseThrow();
        long operatorsBefore = query("SELECT 1 FROM qb_operator").size();
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> executor.execute(save,
                new com.jabiz.quizbuks.operator.OperatorProcesses.SaveInput(null, "Late", "A", "a@example.co.jp",
                    null, null, null, "ja", unverified, null))
                .contextWrite(view -> RequestContexts.put(view, SYSTEM)).block())
            .isInstanceOf(com.jabiz.runtime.PermissionDeniedException.class);
        assertThat(query("SELECT 1 FROM qb_operator")).hasSize((int) operatorsBefore);
    }

    // ---- the waiting phase (plan section 9, item 17) ----------------------------------------------------------------

    static final String A = "a.suzuki@example.co.jp";
    static final String B = "b.tanaka@example.co.jp";
    static final String C = "c.yamada@example.co.jp";
    static final String OWN = "own horse battery staple";
    static final java.util.regex.Pattern INVITE = java.util.regex.Pattern.compile(
        "auth/invitation\\?entry=admin&token=([A-Za-z0-9_-]+)");

    @Autowired
    org.springframework.context.ApplicationContext context;

    @Autowired
    com.jabiz.runtime.job.JobRunner jobs;

    @Autowired
    @org.springframework.beans.factory.annotation.Qualifier("firstLaunchJob")
    com.jabiz.job.JobDefinition<com.jabiz.runtime.firstlaunch.accounts.FirstLaunchWaiting.AdvanceInput> job;

    @Autowired
    com.jabiz.runtime.security.JwtService tokens;

    @Autowired
    com.jabiz.runtime.event.OutboxDeliverer deliverer;

    private static int round;

    private org.springframework.test.web.reactive.server.WebTestClient client() {
        return org.springframework.test.web.reactive.server.WebTestClient.bindToApplicationContext(context)
            .configureClient().responseTimeout(Duration.ofSeconds(60))
            .defaultHeader(org.springframework.http.HttpHeaders.ACCEPT_LANGUAGE, "en").build();
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> post(String path, String token, Map<String, ?> body, int status) {
        var request = client().post().uri(path).contentType(org.springframework.http.MediaType.APPLICATION_JSON);
        if (token != null) {
            request = request.header(org.springframework.http.HttpHeaders.AUTHORIZATION, token);
        }
        var result = request.bodyValue(body).exchange().expectBody(Map.class).returnResult();
        // The answer's body in the message: a refusal says which rule refused.
        assertThat(result.getStatus().value()).as("%s answered %s", path, result.getResponseBody()).isEqualTo(status);
        return result.getResponseBody();
    }

    /** One run of the job at a scheduled time of its own, then a moment for the mail it queued to go out. */
    private void advance() {
        round++;
        java.time.Instant scheduled = clock.instant().plus(Duration.ofMinutes(1))
            .truncatedTo(java.time.temporal.ChronoUnit.MINUTES);
        clock.set(scheduled.plusSeconds(1));
        assertThat(jobs.run(job, scheduled)).isEqualTo(com.jabiz.runtime.job.JobRunner.Outcome.SUCCEEDED);
    }

    private List<jakarta.mail.internet.MimeMessage> to(String address) {
        return java.util.Arrays.stream(MAIL.getReceivedMessages()).filter(message -> {
            try {
                return message.getAllRecipients()[0].toString().equalsIgnoreCase(address);
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
        }).toList();
    }

    /** Waits for the event delivery to send the mail to {@code address}. */
    private List<jakarta.mail.internet.MimeMessage> awaitMail(String address, int count) throws InterruptedException {
        long end = System.nanoTime() + Duration.ofSeconds(30).toNanos();
        while (to(address).size() < count && System.nanoTime() < end) {
            Thread.sleep(100);
        }
        assertThat(to(address)).as("mail to " + address).hasSizeGreaterThanOrEqualTo(count);
        return to(address);
    }

    /** A mail's plain text, decoded. */
    private static String text(jakarta.mail.internet.MimeMessage message) {
        try {
            String found = plain(message);
            return found == null ? "" : found;
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private static String plain(jakarta.mail.Part part) throws Exception {
        if (part.isMimeType("text/plain")) {
            return String.valueOf(part.getContent());
        }
        if (part.getContent() instanceof jakarta.mail.Multipart multipart) {
            for (int i = 0; i < multipart.getCount(); i++) {
                String found = plain(multipart.getBodyPart(i));
                if (found != null) {
                    return found;
                }
            }
        }
        return null;
    }

    /** The token of the newest invitation to the address, waiting for it to be sent. */
    private String invitation(String address) throws InterruptedException {
        long end = System.nanoTime() + Duration.ofSeconds(30).toNanos();
        do {
            for (jakarta.mail.internet.MimeMessage message : to(address).reversed()) {
                java.util.regex.Matcher matcher = INVITE.matcher(text(message));
                if (matcher.find()) {
                    return matcher.group(1);
                }
            }
            Thread.sleep(100);
        } while (System.nanoTime() < end);
        throw new AssertionError("No invitation to " + address);
    }

    /** Accepts the invitation with a password of one's own, signs in and binds a second factor. */
    private void acceptAndBind(String address) throws InterruptedException {
        client().post().uri("/api/auth/invitation/confirm").contentType(org.springframework.http.MediaType.APPLICATION_JSON)
            .bodyValue(Map.of("token", invitation(address), "password", OWN)).exchange().expectStatus().isNoContent();
        Map<String, Object> first = post("/api/auth/login", null, Map.of("userName", address, "password", OWN,
            "entry", "admin"), 200);
        assertThat(first).containsEntry("status", "MFA_ENROLLMENT_REQUIRED");
        String challenge = (String) first.get("challenge");
        String secret = (String) post("/api/auth/challenge/enroll", null, Map.of("challenge", challenge), 200)
            .get("secret");
        post("/api/auth/challenge/enroll/confirm", null, Map.of("challenge", challenge, "code",
            com.jabiz.security.Totp.code(com.jabiz.security.Base32.decode(secret),
                com.jabiz.security.Totp.step(clock.instant()))), 200);
    }

    private static List<String> rolesOf(String userId) {
        return query("""
            SELECT r.role_code FROM (SELECT DISTINCT ON (user_role_id) role_id, is_deleted FROM sec_user_role_version
                WHERE user_id = ?::uuid ORDER BY user_role_id, version_no DESC) v
            JOIN (SELECT DISTINCT ON (role_id) role_id, role_code FROM sec_role_version
                ORDER BY role_id, version_no DESC) r ON r.role_id = v.role_id WHERE NOT v.is_deleted""", userId)
            .stream().map(row -> String.valueOf(row.get("role_code"))).toList();
    }

    @Test
    @org.junit.jupiter.api.Order(2)
    void theAccountsGetTheirRolesThenTheRunIsDoneAndATakerAnswers() throws Exception {
        awaitContent();
        String pending = com.jabiz.quizbuks.setup.FirstLaunchRoles.PENDING;
        assertThat(rolesOf(userOf(B))).containsExactly(pending);
        // The job invites every account once the content is in place.
        advance();
        invitation(A);
        invitation(B);
        invitation(C);

        // B and C accept and bind a second factor: their roles are given, then the waiting role goes.
        acceptAndBind(B);
        acceptAndBind(C);
        advance();
        assertThat(rolesOf(userOf(B))).contains("QB_OPERATOR");
        advance();
        assertThat(rolesOf(userOf(B))).containsExactly("QB_OPERATOR");
        assertThat(rolesOf(userOf(C))).containsExactly("QB_OPERATOR");

        // A, the super administrator, gets her roles once she has accepted and bound a second factor (D98: no
        // fingerprint confirmation by the operator).
        acceptAndBind(A);
        advance();
        assertThat(rolesOf(userOf(A))).contains("QB_ADMIN_SUPER");
        advance();
        // A, once her roles are in effect, joins the operator that names her among its members (account-ready hook).
        String tokyo = String.valueOf(query("SELECT operator_id FROM qb_operator WHERE direct_sponsor_id = ?",
            userOf(B)).getFirst().get("operator_id"));
        assertThat(query("SELECT 1 FROM qb_operator_member WHERE operator_id = ? AND user_id = ?::uuid", tokyo, userOf(A)))
            .hasSize(1);
        assertThat(query("SELECT 1 FROM qb_operator_member WHERE user_id = ?::uuid", userOf(C))).hasSize(1);
        // One step for the one member, run once: running the job again repeats nothing.
        assertThat(query("SELECT user_id::text AS user_id, step_key FROM sys_first_launch_ready"))
            .containsExactly(Map.of("user_id", userOf(A),
                "step_key", com.jabiz.quizbuks.firstlaunch.QbFirstLaunch.MEMBER_STEP));
        advance();
        assertThat(query("SELECT 1 FROM sys_first_launch_ready")).hasSize(1);
        assertThat(query("SELECT 1 FROM qb_operator_member WHERE user_id = ?::uuid", userOf(A))).hasSize(1);

        // Done: the report goes to A, with what is left for people (QuizBuks's items among them).
        assertThat(run().state()).isEqualTo(FirstLaunchRun.State.DONE);
        String report = text(awaitMail(A, 2).getLast());
        assertThat(report).contains("QB_LEGAL_PUBLISH").contains("qb.sod.*").contains("QB_ADMIN_SUPER");
        // Still no money moved.
        assertThat(query("SELECT 1 FROM ledger_transaction_version")).isEmpty();

        // A taker finds a publication and passes it (offline redemption: no Kudos move).
        String taker = String.valueOf(post("/api/processes/SEC_USER_CREATE/latest",
            com.jabiz.runtime.test.TestTokens.bearer(tokens, "it-admin", "*"), Map.of("userName", "fl-taker",
                "displayName", "Learner", "email", "taker@example.com"), 200).get("output") instanceof Map<?, ?> out
            ? out.get("userId") : null);
        String takerToken = com.jabiz.runtime.test.TestTokens.bearer(tokens, taker,
            com.jabiz.quizbuks.setup.QbRoles.of(com.jabiz.quizbuks.setup.QbRoles.TAKER).permissions()
                .toArray(String[]::new));
        String publicationId = String.valueOf(latest("qb_publication_version", "publication_id",
            "sponsor_id = '" + userOf(B) + "' AND reward_method = 'OFFLINE_REDEEM'").getFirst().get("publication_id"));
        // Not a scholar yet (the gate the first launch named): the Sponsor's quiz is not open to them.
        assertThat(String.valueOf(post("/api/processes/QB_ATTEMPT_START/latest", takerToken,
            Map.of("publicationId", publicationId), 422))).contains("QB_NOT_SCHOLAR");
        // The official quiz of "Become a scholar" lights its node.
        String scholarQuiz = String.valueOf(latest("qb_publication_version", "publication_id",
            "tree_node_id = '" + String.valueOf(param(QbParams.TREE_GATE_SCHOLAR))
                .replaceAll(".*/([0-9a-f-]{36}).*", "$1") + "'").getFirst().get("publication_id"));
        assertThat(answer(takerToken, scholarQuiz, Map.of("What is a person who answers here called?", "A Learner",
            "What comes before answering?", "The Sponsor's video and notes"))).containsEntry("passed", true);
        while (deliverer.deliverPending().block() > 0) {
            // until the node is lit
        }
        Map<String, Object> result = answer(takerToken, publicationId, Map.of("When do cherries blossom in Tokyo?",
            "Late March", "Which flower is this?", "Cherry", "Is a tulip a spring flower?", "Yes"));
        assertThat(result).containsEntry("passed", true);
        assertThat(query("SELECT 1 FROM ledger_transaction_version")).isEmpty();

        // Staging reset, 2026-12-14: the onboarding grant the first launch turned on works. The Taker passes the gate
        // quiz of becoming a Sponsor, applies, the operator of new Sponsors approves, and the grant is given at the
        // amount QB_SETUP proposed and the run published.
        String gateQuiz = String.valueOf(param(QbParams.BECOME_SPONSOR_PUBLICATION)).replaceAll("[^0-9a-f-]", "");
        assertThat(answer(takerToken, gateQuiz, Map.of("What does a Sponsor do?", "Writes and publishes quizzes",
            "What does a Sponsor's publication go through before it is live?", "A review")))
            .containsEntry("passed", true);
        while (deliverer.deliverPending().block() > 0) {
            // until the pass is known
        }
        String sponsorToken = com.jabiz.runtime.test.TestTokens.bearer(tokens, taker,
            com.jabiz.quizbuks.setup.QbRoles.of(com.jabiz.quizbuks.setup.QbRoles.SPONSOR).permissions()
                .toArray(String[]::new));
        @SuppressWarnings("unchecked")
        Map<String, Object> application = (Map<String, Object>) post("/api/processes/QB_SPONSOR_APPLY/latest",
            sponsorToken, Map.of("displayName", "Chen", "company", "Chen Coffee", "intro", "We roast coffee.",
                "acceptTerms", true), 200).get("output");
        assertThat(query("SELECT 1 FROM qb_fee_credit_grant WHERE sponsor_id = ?", taker)).isEmpty();
        if (!"APPROVED".equals(application.get("reviewStatus"))) {
            post("/api/processes/APPROVAL_DECIDE/latest", reviewerOf(taker),
                Map.of("requestId", application.get("approvalRequestId"), "decision", "APPROVE"), 200);
        }
        while (deliverer.deliverPending().block() > 0) {
            // until the grant is given
        }
        java.math.BigDecimal basic = new java.math.BigDecimal(String.valueOf(param(QbParams.FEE_CREDIT_GRANT_BASIC))
            .replaceAll("[^0-9.]", ""));
        assertThat(basic.signum()).isPositive();
        assertThat(query("SELECT * FROM qb_fee_credit_grant WHERE sponsor_id = ?", taker)).singleElement()
            .satisfies(grant -> {
                assertThat(grant).containsEntry("source_key", com.jabiz.quizbuks.fee.FeeCreditRules.ONBOARDING_KEY);
                assertThat(((java.math.BigDecimal) grant.get("amount")).compareTo(basic)).isZero();
            });

        theAiWorksOnceGranted(sponsorToken, taker);
        theOfficialAccountsExposureVideoCostsNothing();

        // Started again with the configuration still there: nothing is done again (a warning only).
        startedAgain();
    }

    /**
     * Q127 (wrap-up): after the first launch the official account (the default operator's lead) publishes an Exposure
     * video with nothing more to set up: the exposure fee is charged (the switch is on) and the launch's free list
     * names the account, so the funds check asks for nothing and the submission sets nothing aside.
     */
    @SuppressWarnings("unchecked")
    private void theOfficialAccountsExposureVideoCostsNothing() {
        String official = userOf(B);
        String token = com.jabiz.runtime.test.TestTokens.bearer(tokens, official,
            com.jabiz.quizbuks.setup.QbRoles.of(com.jabiz.quizbuks.setup.QbRoles.SPONSOR).permissions()
                .toArray(String[]::new));
        assertThat(String.valueOf(param(QbParams.EXPOSURE_BILLING_ENABLED))).contains("true");
        String assetId = String.valueOf(((Map<String, Object>) post("/api/processes/QB_ASSET_SAVE/latest", token,
            Map.of("kind", "VIDEO_LINK", "name", "Official clip", "language", "en", "url",
                "https://www.bilibili.com/video/BV1GJ411x7h7", "durationSec", 95), 200).get("output")).get("assetId"));
        String publicationId = String.valueOf(((Map<String, Object>) post(
            "/api/processes/QB_VIDEO_PUBLICATION_SAVE/latest", token, Map.of("assetId", assetId, "titles",
                Map.of("en", "Welcome"), "viewsPlanned", 1000), 200).get("output")).get("publicationId"));
        Map<String, Object> funds = (Map<String, Object>) post("/api/processes/QB_PUBLICATION_FUNDS_CHECK/latest",
            token, Map.of("publicationId", publicationId), 200).get("output");
        assertThat(funds).containsEntry("enough", true);
        assertThat((List<Map<String, Object>>) funds.get("items")).singleElement().satisfies(item -> {
            assertThat(item).containsEntry("purpose", "EXPOSURE");
            assertThat(new java.math.BigDecimal(String.valueOf(item.get("unit"))).signum()).isZero();
            assertThat(new java.math.BigDecimal(String.valueOf(item.get("amount"))).signum()).isZero();
        });
        post("/api/processes/QB_PUBLICATION_SUBMIT/latest", token, Map.of("publicationId", publicationId), 200);
        assertThat(query("SELECT 1 FROM qb_prepayment WHERE publication_id = ?", publicationId)).isEmpty();
    }

    /**
     * The requester, 2026-12-16 ("AI 为什么不能用？…包括重置时也要打开"): after the first launch the AI is on and its
     * notice in effect, so a Sponsor's AI translation is refused only for the grant (Q125: they apply, their operator
     * approves); once granted, the request is queued. The job is not run: the executor is off in tests, so no provider
     * is ever called.
     */
    @SuppressWarnings("unchecked")
    private void theAiWorksOnceGranted(String sponsorToken, String sponsor) {
        String quizId = String.valueOf(((Map<String, Object>) post("/api/processes/QB_QUIZ_SAVE/latest", sponsorToken,
            Map.of("title", "Coffee beans", "language", "en", "intro", "Where coffee grows.", "timeLimitSec", 300),
            200).get("output")).get("quizId"));
        post("/api/processes/QB_QUESTION_SAVE/latest", sponsorToken, Map.of("quizId", quizId,
            "stem", "Where does arabica come from?", "points", 1, "options", List.of(
                Map.of("text", "Ethiopia", "correct", true), Map.of("text", "Iceland", "correct", false))), 200);
        post("/api/processes/QB_QUIZ_LANGUAGES_SET/latest", sponsorToken,
            Map.of("quizId", quizId, "languages", List.of("ja")), 200);
        Map<String, Object> translate = Map.of("quizId", quizId, "language", "ja", "aiNoticeVersionNo", 1);
        // Not QB_AI_UNAVAILABLE (the switch is on) nor QB_AI_NOTICE_MISSING (the notice is published): the grant only.
        String refused = String.valueOf(post("/api/processes/" + com.jabiz.quizbuks.content.ai.AiProcesses
            .TRANSLATE_REQUEST + "/latest", sponsorToken, translate, 422));
        assertThat(refused).contains(com.jabiz.quizbuks.content.ai.AiCodes.NOT_GRANTED)
            .doesNotContain(com.jabiz.quizbuks.content.ai.AiCodes.UNAVAILABLE)
            .doesNotContain(com.jabiz.quizbuks.content.ai.AiCodes.NOTICE_MISSING);
        Map<String, Object> applied = (Map<String, Object>) post("/api/processes/"
            + com.jabiz.quizbuks.reward.SponsorFeatureProcesses.APPLY + "/latest", sponsorToken,
            Map.of("feature", "AI", "note", "Quizzes about our coffee.", "rulesRead", true), 200).get("output");
        post("/api/processes/APPROVAL_DECIDE/latest", reviewerOf(sponsor),
            Map.of("requestId", applied.get("approvalRequestId"), "decision", "APPROVE"), 200);
        while (deliverer.deliverPending().block() > 0) {
            // until the grant is written
        }
        // Joining queued the platform-paid translations of the company's name in the Sponsor's name (two, its open
        // jobs' limit): they finish as the provider answers, here the stub.
        assertThat(query("SELECT kind FROM qb_ai_job WHERE sponsor_id = ? AND status = ?", sponsor,
            com.jabiz.quizbuks.content.ai.QbAi.QUEUED)).extracting(job -> job.get("kind"))
            .containsOnly(com.jabiz.quizbuks.content.ai.QbAi.KIND_COMPANY_NAME);
        for (int round = 0; round < 10 && jobExecutor.runPending().block() > 0; round++) {
            while (deliverer.deliverPending().block() > 0) {
                // the jobs' outcomes
            }
        }
        Map<String, Object> requested = (Map<String, Object>) post("/api/processes/"
            + com.jabiz.quizbuks.content.ai.AiProcesses.TRANSLATE_REQUEST + "/latest", sponsorToken, translate, 200)
            .get("output");
        assertThat(query("SELECT kind, status FROM qb_ai_job WHERE ai_job_id::text = ?",
            String.valueOf(requested.get("aiJobId")))).singleElement().satisfies(job -> {
                assertThat(job).containsEntry("kind", com.jabiz.quizbuks.content.ai.QbAi.KIND_TRANSLATION)
                    .containsEntry("status", com.jabiz.quizbuks.content.ai.QbAi.QUEUED);
            });
        // The Sponsor accepted the notice the run published, with the request (source AI_REQUEST).
        assertThat(query("SELECT 1 FROM qb_consent_version WHERE user_id = ? AND kind = 'AI_NOTICE'", sponsor))
            .hasSize(1);
    }

    /** A token of the lead of the sponsor's operator, as the operator's reviewer (its entry and scope). */
    private String reviewerOf(String sponsor) {
        String operator = String.valueOf(query("SELECT operator_id FROM qb_sponsor_operator WHERE user_id = ?",
            sponsor).getFirst().get("operator_id"));
        String lead = String.valueOf(query("SELECT direct_sponsor_id FROM qb_operator WHERE operator_id = ?",
            operator).getFirst().get("direct_sponsor_id"));
        com.jabiz.runtime.context.Actor reviewer = new com.jabiz.runtime.context.Actor(lead, null,
            java.util.Set.of(com.jabiz.quizbuks.setup.QbRoles.OPERATOR), java.util.Set.copyOf(
                com.jabiz.quizbuks.setup.QbRoles.of(com.jabiz.quizbuks.setup.QbRoles.OPERATOR).permissions()),
            clock.instant(), null, com.jabiz.quizbuks.operator.QbOperators.ENTRY, true)
            .inScope(new com.jabiz.context.EntryScope(com.jabiz.quizbuks.operator.QbOperators.SCOPE, operator));
        return "Bearer " + tokens.issue(reviewer).token();
    }

    /** Answers a publication as the App does: by the options as this attempt shows them (their order is its own). */
    private Map<String, Object> answer(String takerToken, String publicationId, Map<String, String> right) {
        @SuppressWarnings("unchecked")
        Map<String, Object> started = (Map<String, Object>) post("/api/processes/QB_ATTEMPT_START/latest", takerToken,
            Map.of("publicationId", publicationId), 200).get("output");
        String attemptId = (String) started.get("attemptId");
        List<Object> answers = new java.util.ArrayList<>();
        for (Object shown : (List<?>) started.get("questions")) {
            Map<?, ?> question = (Map<?, ?>) shown;
            Object option = ((List<?>) question.get("options")).stream().map(Map.class::cast)
                .filter(o -> right.get(String.valueOf(question.get("stem"))).equals(o.get("text"))).findFirst()
                .orElseThrow().get("no");
            answers.add(Map.of("questionNo", question.get("no"), "selected", List.of(option)));
        }
        Map<String, Object> submission = new java.util.LinkedHashMap<>(Map.of("attemptId", attemptId,
            "publicationId", publicationId, "answers", answers));
        @SuppressWarnings("unchecked")
        Map<String, Object> result = (Map<String, Object>) post("/api/processes/QB_ATTEMPT_SUBMIT/latest", takerToken,
            submission, 200).get("output");
        return result;
    }

    private void startedAgain() {
        long events = query("SELECT 1 FROM sys_first_launch_event").size();
        FirstLaunchGate another = new FirstLaunchGate();
        new com.jabiz.runtime.firstlaunch.FirstLaunchRunner(context.getEnvironment(), runs, another,
            context.getBean(com.jabiz.runtime.process.ProcessExecutor.class),
            context.getBeanProvider(com.jabiz.firstlaunch.FirstLaunchHandler.class),
            context.getBeanProvider(com.jabiz.runtime.firstlaunch.FirstLaunchPlatformSteps.class),
            context.getBean(com.jabiz.i18n.MessageCatalog.class), context.getBean(java.time.Clock.class),
            context.getBeanProvider(FirstLaunchExit.class),
            context.getBean(tools.jackson.databind.json.JsonMapper.class),
            context.getBean(com.jabiz.runtime.firstlaunch.FirstLaunchPowers.class),
            context.getBean(com.jabiz.runtime.firstlaunch.FirstLaunchFiles.class)).afterSingletonsInstantiated();
        assertThat(another.isOpen()).isTrue();
        assertThat(query("SELECT 1 FROM sys_first_launch_event")).hasSize((int) events);
        assertThat(EXITS).isEmpty();
    }
}
