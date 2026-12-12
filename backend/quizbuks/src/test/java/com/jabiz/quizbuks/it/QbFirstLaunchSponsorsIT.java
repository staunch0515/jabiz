package com.jabiz.quizbuks.it;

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
 * Q119m (docs/quizbuks/plans/impl/Q119m.md section 5): one operator with several sponsors and a sample's digital
 * prize. The lead stays the operator's own sponsor; two other accounts of the run become its sponsors (an approved
 * onboarding, an assignment that is not fixed, made by the first launch); each sponsor's package is imported as that
 * sponsor; the digital prize's pool gets the made-up codes {@code SAMPLE-…}, one for each winner, sealed as the sponsor
 * loads them, before it is submitted. Everything goes live; no money moved; no code is left in the run's records.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.MOCK, properties = {
    "jabiz.first-launch.await-interval=100ms", "jabiz.jobs.lock-at-least-for=0s", "jabiz.events.delivery.enabled=true", "jabiz.mail.enabled=true",
    "jabiz.mail.from=quizbuks@example.com", "jabiz.mail.base-url=https://app.quizbuks.test",
    "spring.mail.host=localhost", "spring.mail.port=3044"})
@Import(QbFirstLaunchSponsorsIT.Exits.class)
class QbFirstLaunchSponsorsIT extends PostgresIntegrationTest {

    static final List<Integer> EXITS = new CopyOnWriteArrayList<>();
    static Path directory;

    @TestConfiguration
    static class Exits {
        @Bean
        FirstLaunchExit qbFirstLaunchSponsorsItExit() {
            return EXITS::add;
        }
    }

    static final String CONFIG = """
        version: 1
        site:
          language: en
        allowedEmailDomains: [example.co.jp]
        accounts:
          - key: A
            email: a.suzuki@example.co.jp
            name: Ichiro Suzuki
            roles: [QB_ADMIN_SUPER, QB_OPERATOR]
            report: true
          - key: B
            email: b.tanaka@example.co.jp
            name: Misaki Tanaka
            roles: [QB_OPERATOR]
          - key: D
            email: d.sato@example.co.jp
            name: Daisuke Sato
            roles: [QB_TAKER]
          - key: E
            email: e.ito@example.co.jp
            name: Emi Ito
            roles: [QB_TAKER]
        operators:
          - key: samples
            name: Sample Operations
            default: true
            lead: B
            members: [A]
        sponsors:
          - operator: samples
            package: sponsors/lead.json
            rewardMethods: [OFFLINE_REDEEM]
            publications:
              Spring quiz:
                rewardMethod: OFFLINE_REDEEM
                redeemDescription: Show the result page at the till.
                startAt: launch
                endAt: 2026-12-31T23:59+09:00
          - operator: samples
            account: D
            package: sponsors/sato.json
            rewardMethods: [OFFLINE_REDEEM]
            publications:
              Spring quiz:
                rewardMethod: OFFLINE_REDEEM
                redeemDescription: Show the result page at the shop.
                startAt: launch
                endAt: 2026-12-31T23:59+09:00
          - operator: samples
            account: E
            package: sponsors/ito.json
            rewardMethods: [OFFLINE_REDEEM, DIGITAL_PRIZE]
            publications:
              Spring quiz:
                rewardMethod: DIGITAL_PRIZE
                digitalDelivery: POOL
                digitalDescription: A made-up gift code for the samples.
                sampleDigital: true
                startAt: launch
                endAt: 2026-12-31T23:59+09:00
        """;

    @DynamicPropertySource
    static void firstLaunch(DynamicPropertyRegistry registry) {
        registry.add("jabiz.first-launch.config", QbFirstLaunchSponsorsIT::write);
    }

    static String write() {
        try {
            directory = Files.createTempDirectory("qb-first-launch-sponsors");
            Files.createDirectories(directory.resolve("sponsors"));
            Files.writeString(directory.resolve("first-launch.yml"), CONFIG);
            byte[] jpeg = QbFirstLaunchIT.jpeg();
            String template;
            try (InputStream in = QbFirstLaunchSponsorsIT.class.getResourceAsStream(
                "/first-launch/example/sponsors/package.template.json")) {
                template = new String(in.readAllBytes(), StandardCharsets.UTF_8)
                    .replace("__JPEG__", Base64.getEncoder().encodeToString(jpeg))
                    .replace("__SIZE__", String.valueOf(jpeg.length));
            }
            for (String[] sponsor : List.of(new String[] {"lead", "Sample Direct", "Misaki Tanaka"},
                new String[] {"sato", "Sato Books", "Daisuke Sato"}, new String[] {"ito", "Ito Garden", "Emi Ito"})) {
                Files.writeString(directory.resolve("sponsors/" + sponsor[0] + ".json"), template
                    .replace("__HANDLE__", "sample-" + sponsor[0]).replace("__COMPANY__", sponsor[1])
                    .replace("__CONTACT__", sponsor[2]));
            }
            return directory.resolve("first-launch.yml").toString();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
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
    FirstLaunchRuns runs;

    @Autowired
    com.jabiz.runtime.process.ProcessExecutor executor;

    @Autowired
    com.jabiz.runtime.process.ProcessRegistry registry;

    private static final RequestContext SYSTEM = RequestContext.system(Locale.ENGLISH, "it");

    private void awaitContent() {
        long end = System.nanoTime() + Duration.ofMinutes(2).toNanos();
        while (!gate.isOpen()) {
            if (!EXITS.isEmpty() || System.nanoTime() > end) {
                throw new AssertionError("The content phase did not finish (exits " + EXITS + "): "
                    + query("SELECT kind, step_key, reason_code, reason FROM sys_first_launch_event ORDER BY event_time")
                    + "; pages " + query("SELECT user_id, status FROM qb_sponsor_page")
                    + "; graphs " + query("SELECT tree_id, status FROM qb_tree_version")
                    + "; approvals " + latest("sys_approval_request_version", "request_id", "true").stream()
                        .map(row -> row.get("subject") + ":" + row.get("status")).toList());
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

    @Test
    void oneOperatorsSponsorsAndASamplesDigitalPrizeGoLive() {
        awaitContent();
        FirstLaunchRun run = runs.current().contextWrite(view -> RequestContexts.put(view, SYSTEM)).block()
            .orElseThrow();
        assertThat(run.state()).isEqualTo(FirstLaunchRun.State.CONTENT_DONE);
        assertThat(EXITS).isEmpty();

        String lead = userOf("b.tanaka@example.co.jp");
        String sato = userOf("d.sato@example.co.jp");
        String ito = userOf("e.ito@example.co.jp");
        Map<String, Object> operator = query("SELECT * FROM qb_operator").getFirst();
        assertThat(String.valueOf(operator.get("direct_sponsor_id"))).isEqualTo(lead);

        // Each sponsor belongs to the operator: the lead fixed, the others as any sponsor, made by the first launch.
        List<Map<String, Object>> assignments = query("SELECT * FROM qb_sponsor_operator");
        assertThat(assignments).hasSize(3).allSatisfy(row -> assertThat(String.valueOf(row.get("operator_id")))
            .isEqualTo(String.valueOf(operator.get("operator_id"))));
        assertThat(assignments).filteredOn(row -> lead.equals(String.valueOf(row.get("user_id"))))
            .singleElement().satisfies(row -> {
                assertThat(row.get("fixed")).isEqualTo(true);
                assertThat(row.get("assigned_by")).isEqualTo("auto:direct");
            });
        assertThat(assignments).filteredOn(row -> !lead.equals(String.valueOf(row.get("user_id"))))
            .extracting(row -> String.valueOf(row.get("user_id")), row -> row.get("fixed"), row -> row.get("assigned_by"))
            .containsExactlyInAnyOrder(org.assertj.core.groups.Tuple.tuple(sato, false, "auto:first-launch"),
                org.assertj.core.groups.Tuple.tuple(ito, false, "auto:first-launch"));
        List<Map<String, Object>> onboardings = latest("qb_sponsor_version", "onboarding_id", "true");
        assertThat(onboardings).extracting(row -> String.valueOf(row.get("user_id")), row -> row.get("review_status"),
                row -> row.get("company"))
            .contains(org.assertj.core.groups.Tuple.tuple(sato, "APPROVED", "Sato Books"),
                org.assertj.core.groups.Tuple.tuple(ito, "APPROVED", "Ito Garden"));
        // Only the operator's staff are its members: a sponsor is none.
        assertThat(query("SELECT user_id FROM qb_operator_member")).extracting(row -> String.valueOf(row.get("user_id")))
            .doesNotContain(sato, ito);

        // Each sponsor's page, graph and publication are its own and in effect.
        assertThat(query("SELECT * FROM qb_sponsor_page")).extracting(row -> String.valueOf(row.get("user_id")))
            .containsExactlyInAnyOrder(lead, sato, ito);
        assertThat(query("SELECT * FROM qb_sponsor_page")).extracting(row -> row.get("status")).containsOnly("PUBLISHED");
        List<Map<String, Object>> publications = latest("qb_publication_version", "publication_id", "true");
        assertThat(publications).extracting(row -> row.get("status")).containsOnly("LIVE").hasSize(3);
        assertThat(publications).extracting(row -> String.valueOf(row.get("sponsor_id")), row -> row.get("reward_method"))
            .containsExactlyInAnyOrder(org.assertj.core.groups.Tuple.tuple(lead, "OFFLINE_REDEEM"),
                org.assertj.core.groups.Tuple.tuple(sato, "OFFLINE_REDEEM"),
                org.assertj.core.groups.Tuple.tuple(ito, "DIGITAL_PRIZE"));
        Map<String, Object> digital = publications.stream().filter(row -> ito.equals(String.valueOf(
            row.get("sponsor_id")))).findFirst().orElseThrow();
        assertThat(digital.get("digital_delivery")).isEqualTo("POOL");
        assertThat(digital.get("digital_description")).isEqualTo("A made-up gift code for the samples.");
        assertThat(query("SELECT uploaded_by FROM sys_file")).extracting(row -> String.valueOf(row.get("uploaded_by")))
            .containsOnly(lead, sato, ito);

        // The pool holds a made-up code for each winner, sealed: only its hint is in the clear.
        List<Map<String, Object>> codes = query("SELECT * FROM qb_digital_code WHERE publication_id = '"
            + digital.get("publication_id") + "'");
        assertThat(codes).hasSize(100).allSatisfy(row -> {
            assertThat(row.get("status")).isEqualTo("AVAILABLE");
            assertThat(String.valueOf(row.get("sealed_content"))).doesNotContain("SAMPLE-");
        });
        // No code is in the run's records: the load's input is masked.
        assertThat(query("SELECT 1 FROM op_process WHERE input_summary::text LIKE '%SAMPLE-S%'")).isEmpty();
        assertThat(query("SELECT 1 FROM sys_first_launch_event WHERE reason LIKE '%SAMPLE-S%'")).isEmpty();

        // Nothing moved money or was held for it.
        assertThat(query("SELECT 1 FROM ledger_transaction_version")).isEmpty();
        assertThat(query("SELECT 1 FROM ledger_entry_version")).isEmpty();
        assertThat(query("SELECT 1 FROM qb_prepayment")).isEmpty();
        assertThat(query("SELECT 1 FROM qb_wallet WHERE balance <> 0 OR pending_amount <> 0 OR pending_out <> 0"))
            .isEmpty();

        // Once the content phase is done, the system makes no sponsor this way, not even of an account the run made.
        String admin = userOf("a.suzuki@example.co.jp");
        @SuppressWarnings("unchecked")
        var sponsor = (com.jabiz.process.ProcessDefinition<Object, Object, com.jabiz.process.ProcessContext>)
            registry.findLatest(com.jabiz.quizbuks.firstlaunch.QbFirstLaunchProcesses.SPONSOR).orElseThrow();
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> executor.execute(sponsor,
                new com.jabiz.quizbuks.firstlaunch.QbFirstLaunchProcesses.SponsorInput(lead, admin, "A", "A"))
                .contextWrite(view -> RequestContexts.put(view, SYSTEM)).block())
            .isInstanceOf(com.jabiz.runtime.PermissionDeniedException.class);
        assertThat(query("SELECT 1 FROM qb_sponsor_operator")).hasSize(3);
    }
}
