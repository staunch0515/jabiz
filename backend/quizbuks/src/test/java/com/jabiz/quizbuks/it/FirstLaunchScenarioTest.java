package com.jabiz.quizbuks.it;

import com.jabiz.context.RequestContext;
import com.jabiz.param.ParamValues;
import com.jabiz.quizbuks.QuizbuksApp;
import com.jabiz.quizbuks.fee.GatePassGrants;
import com.jabiz.quizbuks.setup.FirstLaunchSwitches;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.runtime.context.RequestContexts;
import com.jabiz.runtime.event.OutboxDeliverer;
import com.jabiz.runtime.param.ParamService;
import com.jabiz.runtime.firstlaunch.FirstLaunchExit;
import com.jabiz.runtime.firstlaunch.FirstLaunchRun;
import com.jabiz.runtime.firstlaunch.FirstLaunchRuns;
import com.jabiz.runtime.test.scenario.Scenario;
import com.jabiz.runtime.test.scenario.ScenarioContexts;
import com.jabiz.runtime.test.scenario.ScenarioReplay;
import com.jabiz.runtime.test.scenario.ScenarioRunner;
import com.jabiz.runtime.test.scenario.SnapshotStore;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Locale;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * F-LAUNCH Q4 (docs/quizbuks/plans/impl/F-LAUNCH.md section 9, item 22): the replay of a first launch. The configuration
 * is the sample handed to the requester ({@code docs/quizbuks/first-launch-sample/}), used as it is, so the sample is
 * known to run. The content phase runs when the application starts (in the background, on the test clock's start), so
 * the test waits for it before replaying {@code first-launch/scenario.yml} (the waiting phase); the generic
 * {@code ScenarioTest} has no such wait, which is why this scenario is not under {@code scenarios/}.
 */
class FirstLaunchScenarioTest {

    static final String SCENARIO = "first-launch/scenario.yml";
    /** The sample, from the module's directory (where Gradle runs the tests). */
    static final Path SAMPLE = Path.of("../../docs/quizbuks/first-launch-sample/first-launch.yml");
    static final Duration CONTENT_PHASE = Duration.ofMinutes(3);
    static final Duration DELIVERY = Duration.ofMinutes(1);
    static final List<Integer> EXITS = new CopyOnWriteArrayList<>();

    /** A failed run ends the application ({@code System.exit} without this): the test records the code instead. */
    @Configuration(proxyBeanMethods = false)
    static class Exits {
        @Bean
        FirstLaunchExit firstLaunchScenarioExit() {
            return EXITS::add;
        }
    }

    private static final RequestContext SYSTEM = RequestContext.system(Locale.ENGLISH, "first-launch-scenario");

    @Test
    @Timeout(value = 10, unit = TimeUnit.MINUTES)
    void theSampleLaunchesAndExpiresWithItsReport() throws Exception {
        assertThat(Files.isRegularFile(SAMPLE)).as("the sample " + SAMPLE.toAbsolutePath()).isTrue();
        Scenario scenario = ScenarioReplay.load(SCENARIO);
        Map<String, String> properties = new LinkedHashMap<>(scenario.properties());
        properties.put("jabiz.first-launch.config", SAMPLE.toAbsolutePath().normalize().toString());
        properties.put("spring.main.sources", Exits.class.getName());
        try (ScenarioContexts.Started started = ScenarioContexts.start(QuizbuksApp.class, properties)) {
            FirstLaunchRuns runs = started.context().getBean(FirstLaunchRuns.class);
            FirstLaunchRun run = awaitContent(runs);
            assertThat(run.state()).as("the content phase").isEqualTo(FirstLaunchRun.State.CONTENT_DONE);
            // The content phase's events (the approvals, then the publications going live) are delivered in the
            // background; delivering what is left now, on the content phase's clock, keeps the mails they send (the
            // publication's approval) from landing at whichever step of the replay the poll happens to meet.
            OutboxDeliverer deliverer = started.context().getBean(OutboxDeliverer.class);
            deliverRemaining(deliverer);
            everySwitchOnWorks(started.context());
            theAiNoticeIsTheSamplesText(started.context());
            theHelpIsTheSamples(started.context());
            theOfficialCompanyIsInEveryLanguage(started.context());
            theSeparationOfDutiesIsPublished(started.context());
            theOfficialVideoIsUpright(started.context());
            ScenarioRunner.Result result = new ScenarioRunner(started.context()).run(scenario);
            assertThat(current(runs).state()).as("after the deadline").isEqualTo(FirstLaunchRun.State.EXPIRED);
            assertThat(EXITS).isEmpty();
            SnapshotStore.verify(result);
        }
    }

    /**
     * The requester, 2026-12-24: the sample's accounts are role-separated (no account holds both sides of a rule), so
     * the run publishes the three separation-of-duties rules as well; nothing of QB_SETUP is left a proposal.
     */
    private static void theSeparationOfDutiesIsPublished(org.springframework.context.ApplicationContext context) {
        org.springframework.r2dbc.core.DatabaseClient db =
            context.getBean(org.springframework.r2dbc.core.DatabaseClient.class);
        List<Map<String, Object>> changes = db.sql("SELECT DISTINCT ON (change_id) target_entity, target_key, status"
                + " FROM sys_control_change_version ORDER BY change_id, effect_start_time DESC, version_no DESC")
            .fetch().all().collectList().block();
        assertThat(changes).filteredOn(row -> "SysSodRule".equals(row.get("target_entity")))
            .extracting(row -> row.get("target_key"))
            .containsExactlyInAnyOrderElementsOf(com.jabiz.quizbuks.setup.QbSodRules.ALL.stream()
                .map(com.jabiz.quizbuks.setup.QbSodRules.Rule::code).toList());
        assertThat(changes).filteredOn(row -> "SysSodRule".equals(row.get("target_entity")))
            .allSatisfy(row -> assertThat(row.get("status")).isEqualTo("PUBLISHED"));
        // Nothing is left for people (a switch's proposal is withdrawn where the run puts its own value in effect).
        assertThat(changes).filteredOn(row -> "PROPOSED".equals(row.get("status")))
            .extracting(row -> row.get("target_key")).isEmpty();
        List<Map<String, Object>> rules = db.sql("SELECT DISTINCT ON (rule_id) rule_code, enabled"
                + " FROM sys_sod_rule_version ORDER BY rule_id, effect_start_time DESC, version_no DESC")
            .fetch().all().collectList().block();
        assertThat(rules).extracting(row -> row.get("rule_code"), row -> row.get("enabled"))
            .containsExactlyInAnyOrder(com.jabiz.quizbuks.setup.QbSodRules.ALL.stream()
                .map(rule -> org.assertj.core.groups.Tuple.tuple(rule.code(), true))
                .toArray(org.assertj.core.groups.Tuple[]::new));
    }

    /**
     * Staging reset, 2026-12-14: every money switch the sample's run turned on has the parameters its feature reads in
     * effect (not left as {@code QB_SETUP}'s proposals), and a gate pass now earns the onboarding grant.
     */
    private static void everySwitchOnWorks(org.springframework.context.ApplicationContext context) {
        List<String> on = FirstLaunchSwitches.ALL.stream().filter(FirstLaunchSwitches.Row::takesEffectAtLaunch)
            .filter(row -> Boolean.TRUE.equals(row.value())).map(FirstLaunchSwitches.Row::key).toList();
        assertThat(on).contains(QbParams.FEE_CREDIT_GRANT_ENABLED, QbParams.DISTRIBUTION_BILLING_ENABLED,
            QbParams.AUDIENCE_BILLING_ENABLED, QbParams.EXPOSURE_BILLING_ENABLED, QbParams.AI_ENABLED);
        List<String> needed = new java.util.ArrayList<>(on);
        on.forEach(key -> needed.addAll(FirstLaunchSwitches.REQUIRES.get(key)));
        ParamValues values = context.getBean(ParamService.class)
            .loadAvailable(needed, context.getBean(java.time.Clock.class).instant())
            .contextWrite(view -> RequestContexts.put(view, SYSTEM)).block();
        assertThat(values.values().keySet()).as("in effect after the first launch").containsAll(needed);
        on.forEach(key -> assertThat(values.get(key, Boolean.class)).as(key).isTrue());
        assertThat(GatePassGrants.amountAtPass(values)).as("the grant a gate pass earns now").isPositive();
    }

    /**
     * The requester, 2026-12-16: the AI is on after a reset, so the run publishes the AI notice, here the sample's own
     * text (docs/quizbuks/first-launch-sample/legal/), not QB_SETUP's placeholder; 2026-12-23: a reset publishes every
     * legal text, so the sample's legalTexts are published the same way, each its first version, accepted by users.
     */
    private static void theAiNoticeIsTheSamplesText(org.springframework.context.ApplicationContext context) {
        org.springframework.r2dbc.core.DatabaseClient db =
            context.getBean(org.springframework.r2dbc.core.DatabaseClient.class);
        List<Map<String, Object>> versions = db.sql("SELECT kind, legal_version_no, requires_consent, "
                + "title->>'ja' AS title, body->>'ja' AS body, body->>'zh' AS zh, body->>'en' AS en "
                + "FROM qb_legal_version_version")
            .fetch().all().collectList().block();
        assertThat(versions).extracting(version -> version.get("kind")).containsExactlyInAnyOrder("AI_NOTICE",
            "TERMS_APP", "TERMS_SPONSOR", "PRIVACY", "COMMERCE_NOTICE", "CONTEST_RULES");
        Map<String, String> titles = Map.of("AI_NOTICE", "AI 利用に関する説明", "TERMS_APP", "利用規約",
            "TERMS_SPONSOR", "主催者利用規約", "PRIVACY", "プライバシーポリシー", "COMMERCE_NOTICE",
            "特定商取引法に基づく表記", "CONTEST_RULES", "懸賞キャンペーンの規約");
        assertThat(versions).allSatisfy(version -> {
            assertThat(version).containsEntry("requires_consent", true)
                .containsEntry("title", titles.get(String.valueOf(version.get("kind"))));
            assertThat(String.valueOf(version.get("legal_version_no"))).isEqualTo("1");
            assertThat(String.valueOf(version.get("body"))).doesNotContain("[TEST PLACEHOLDER]");
            assertThat(version.get("zh")).isNotNull();
            assertThat(version.get("en")).isNotNull();
        });
        assertThat(versions).filteredOn(version -> "AI_NOTICE".equals(version.get("kind"))).singleElement()
            .satisfies(version -> assertThat(String.valueOf(version.get("body"))).contains("Anthropic"));
        assertThat(versions).filteredOn(version -> "COMMERCE_NOTICE".equals(version.get("kind"))).singleElement()
            .satisfies(version -> assertThat(String.valueOf(version.get("body"))).contains("配信料", "対象条件の料金",
                "露出料"));
    }

    /**
     * The help centre is not empty after a reset (launch checklist 2.5, 3.1): the sample's help files, every entry
     * published, in the order written, in all three languages, for the app, the Sponsors and the operators.
     */
    private static void theHelpIsTheSamples(org.springframework.context.ApplicationContext context) {
        org.springframework.r2dbc.core.DatabaseClient db =
            context.getBean(org.springframework.r2dbc.core.DatabaseClient.class);
        List<Map<String, Object>> entries = db.sql("SELECT audience, seq, published, question->>'zh' AS zh, "
                + "question->>'ja' AS ja, answer->>'en' AS en FROM "
                + "(SELECT DISTINCT ON (faq_id) * FROM qb_faq_entry_version ORDER BY faq_id, version_no DESC) f "
                + "ORDER BY seq")
            .fetch().all().collectList().block();
        assertThat(entries).extracting(entry -> entry.get("audience")).containsSubsequence("APP", "SPONSOR", "OPERATOR")
            .containsOnly("APP", "SPONSOR", "OPERATOR");
        assertThat(entries).hasSize(42).allSatisfy(entry -> {
            assertThat(entry.get("published")).isEqualTo(true);
            assertThat(entry.get("zh")).isNotNull();
            assertThat(entry.get("ja")).isNotNull();
            assertThat(entry.get("en")).isNotNull();
        });
        assertThat(entries.getFirst().get("zh")).isEqualTo("怎样注册和登录？");
    }

    /**
     * The three languages, package 3: the official Sponsor's company, as the sample's package gives it in Chinese,
     * Japanese and English, reads in each Taker's interface language (it showed 「好好学习吧平台官方」 in English), with
     * no company-name job of the AI in between. Read as the templates read it (the company exit of {@code qb.app.feed}).
     */
    private static void theOfficialCompanyIsInEveryLanguage(org.springframework.context.ApplicationContext context) {
        org.springframework.r2dbc.core.DatabaseClient db =
            context.getBean(org.springframework.r2dbc.core.DatabaseClient.class);
        for (var expected : List.of(List.of("zh", "好好学习吧平台官方"), List.of("ja", "クイズdeおトク公式"),
            List.of("en", "QuizBuks Official"))) {
            List<String> shown = db.sql("SELECT CASE WHEN s.company_untranslated IS TRUE THEN s.company "
                    + "ELSE qb_text(CAST(s.company_translations AS jsonb), 'company', :language, s.company) END AS name "
                    + "FROM (SELECT DISTINCT ON (user_id) * FROM qb_sponsor_version ORDER BY user_id, version_no DESC) s "
                    + "WHERE s.company = '好好学习吧平台官方'")
                .bind("language", expected.get(0)).map(row -> row.get("name", String.class)).all().collectList()
                .block();
            assertThat(shown).as(expected.get(0)).containsExactly(expected.get(1));
        }
    }

    /**
     * 2026-12-24 (「让所有的视频播放的地方都读取视频的方向」): the official quiz's portrait video file is marked
     * {@code vertical} in the sample's package, so its card freezes {@code videoVertical} as the editor's tick would
     * (staging's cards all said false and played it in a 16:9 box).
     */
    private static void theOfficialVideoIsUpright(org.springframework.context.ApplicationContext context) {
        org.springframework.r2dbc.core.DatabaseClient db =
            context.getBean(org.springframework.r2dbc.core.DatabaseClient.class);
        List<Boolean> vertical = db.sql("SELECT video_vertical FROM qb_publication_card WHERE video = :video")
            .bind("video", "https://videos.quizbuks.com/quizbuks/8537e50d025846e1.mp4")
            .map(row -> row.get("video_vertical", Boolean.class)).all().collectList().block();
        assertThat(vertical).as("the official quiz's card").isNotEmpty().containsOnly(true);
    }

    /**
     * Delivers until nothing is due. Bounded: an attempt refused as busy does not count towards the attempts, so a
     * consumer that stays busy would otherwise keep the loop going (CI's shard would hang rather than fail).
     */
    private static void deliverRemaining(OutboxDeliverer deliverer) {
        long end = System.nanoTime() + DELIVERY.toNanos();
        int rounds = 0;
        while (deliverer.deliverPending().block() > 0) {
            rounds++;
            if (System.nanoTime() > end) {
                throw new AssertionError("Events were still due after " + rounds + " rounds of delivery");
            }
        }
    }

    private static FirstLaunchRun awaitContent(FirstLaunchRuns runs) throws InterruptedException {
        long end = System.nanoTime() + CONTENT_PHASE.toNanos();
        while (true) {
            FirstLaunchRun run = runs.current().contextWrite(view -> RequestContexts.put(view, SYSTEM)).block()
                .orElse(null);
            if (run != null && run.state() != FirstLaunchRun.State.RUNNING) {
                return run;
            }
            if (!EXITS.isEmpty() || System.nanoTime() > end) {
                throw new AssertionError("The content phase did not finish (exits " + EXITS + "): " + run);
            }
            Thread.sleep(100);
        }
    }

    private static FirstLaunchRun current(FirstLaunchRuns runs) {
        return runs.current().contextWrite(view -> RequestContexts.put(view, SYSTEM)).block().orElseThrow();
    }
}
