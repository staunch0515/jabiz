package com.jabiz.quizbuks.firstlaunch;

import com.jabiz.firstlaunch.FirstLaunchAccount;
import com.jabiz.firstlaunch.FirstLaunchConfig;
import com.jabiz.quizbuks.content.ForeignVideos;
import com.jabiz.quizbuks.reward.DigitalCodeProcesses;
import com.jabiz.quizbuks.setup.FirstLaunchParams;
import com.jabiz.quizbuks.setup.FirstLaunchSwitches;
import com.jabiz.quizbuks.setup.QbApprovalRules;
import com.jabiz.quizbuks.publishing.PublishingLimits;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.quizbuks.setup.QbSodRules;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * F-LAUNCH Q3: the checks of the QuizBuks sections (plan section 6.2) find every problem at once, with its place;
 * the example's package passes them; the controls the run publishes are the money switches that take effect, the
 * settable parameters and the approval rules, never an amount or a switch that waits for a decision.
 */
@SuppressWarnings("unchecked")
class QbFirstLaunchChecksTest {

    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final Instant LAUNCH = Instant.parse("2026-11-18T00:00:00Z");
    // The example ends on a fixed day, so the handler too reads the time of this launch, not today's.
    private static final java.time.Clock CLOCK = java.time.Clock.fixed(LAUNCH, java.time.ZoneOffset.UTC);
    private static final com.jabiz.runtime.web.JabizWebProperties WEB =
        new com.jabiz.runtime.web.JabizWebProperties(List.of(), "staging");

    private static String template() {
        try (InputStream in = QbFirstLaunchChecksTest.class.getResourceAsStream(
            "/first-launch/example/sponsors/package.template.json")) {
            return new String(in.readAllBytes(), StandardCharsets.UTF_8).replace("__JPEG__", "/9j/AAAA")
                .replace("__SIZE__", "4").replace("__HANDLE__", "shop").replace("__COMPANY__", "Shop")
                .replace("__CONTACT__", "Ann");
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    private static FirstLaunchConfig config(Map<String, Object> document) {
        return config(document, List.of(
            new FirstLaunchAccount("A", "a@example.co.jp", "A", "ja", List.of("QB_ADMIN_SUPER", "QB_OPERATOR"), true),
            new FirstLaunchAccount("B", "b@example.co.jp", "B", "ja", List.of("QB_OPERATOR"), false),
            new FirstLaunchAccount("C", "c@example.co.jp", "C", "ja", List.of("QB_OPERATOR"), false)));
    }

    private static FirstLaunchConfig config(Map<String, Object> document, List<FirstLaunchAccount> accounts) {
        return config(document, accounts, "en");
    }

    private static FirstLaunchConfig config(Map<String, Object> document, List<FirstLaunchAccount> accounts,
        String language) {
        return new FirstLaunchConfig("0".repeat(64), document, language, List.of("example.co.jp"), accounts,
            new FirstLaunchConfig.Files() {
                @Override
                public byte[] read(String relativePath) {
                    return (relativePath.endsWith(".md") ? NOTICE_TEXT.getOrDefault(relativePath, "")
                        : template()).getBytes(StandardCharsets.UTF_8);
                }

                @Override
                public boolean exists(String relativePath) {
                    return relativePath.endsWith("package.json") || NOTICE_TEXT.containsKey(relativePath);
                }
            });
    }

    /** The AI notice's files the test configurations have. */
    private static final Map<String, String> NOTICE_TEXT = Map.of("legal/ai-notice.ja.md", "## 第1条\n本文。",
        "legal/ai-notice.en.md", "## 1.\nText.", "legal/placeholder.en.md", "> [TEST PLACEHOLDER] Not a text.",
        "legal/text.ja.md", "## 第1条\n本文。", "legal/text.en.md", "## 1.\nText.",
        "legal/unfilled.ja.md", "運営者：【運営者名】、住所：【住所】、税理士：【税理士名】");

    /** A written AI notice in Japanese and English (production refuses a run without one). */
    private static Map<String, Object> aiNotice() {
        return Map.of("title", Map.of("ja", "AI 利用に関する説明", "en", "AI notice"),
            "body", Map.of("ja", "legal/ai-notice.ja.md", "en", "legal/ai-notice.en.md"));
    }

    /** A written legal text in Japanese and English. */
    private static Map<String, Object> legalText(String ja) {
        return Map.of("title", Map.of("ja", "題名", "en", "Title"),
            "body", Map.of("ja", ja, "en", "legal/text.en.md"));
    }

    /** The terms and the privacy policy (production refuses a run without them). */
    private static Map<String, Object> legalTexts() {
        Map<String, Object> texts = new LinkedHashMap<>();
        texts.put("termsApp", legalText("legal/text.ja.md"));
        texts.put("termsSponsor", legalText("legal/text.ja.md"));
        texts.put("privacy", legalText("legal/text.ja.md"));
        return texts;
    }

    private static Map<String, Object> withNotice(Map<String, Object> document) {
        Map<String, Object> copy = new LinkedHashMap<>(document);
        copy.putIfAbsent("aiNotice", aiNotice());
        copy.putIfAbsent("legalTexts", legalTexts());
        return copy;
    }

    private static Map<String, Object> publication(String name, String method, String end) {
        Map<String, Object> extra = new LinkedHashMap<>();
        extra.put("rewardMethod", method);
        extra.put("redeemDescription", "At the till.");
        extra.put("startAt", "launch");
        extra.put("endAt", end);
        return Map.of(name, extra);
    }

    private static Map<String, Object> valid() {
        Map<String, Object> document = new LinkedHashMap<>();
        document.put("operators", List.of(
            Map.of("key", "tokyo", "name", "Tokyo", "default", true, "lead", "B", "members", List.of("A")),
            Map.of("key", "kansai", "name", "Kansai", "lead", "C")));
        document.put("sponsors", List.of(
            Map.of("operator", "tokyo", "package", "sponsors/tokyo/package.json", "rewardMethods",
                List.of("OFFLINE_REDEEM"), "publications", publication("Spring quiz", "OFFLINE_REDEEM",
                    "2026-12-31T23:59+09:00")),
            Map.of("operator", "kansai", "package", "sponsors/kansai/package.json", "rewardMethods",
                List.of("OFFLINE_REDEEM"), "publications", publication("Spring quiz", "OFFLINE_REDEEM",
                    "2026-12-31T23:59+09:00"))));
        document.put("params", Map.of(QbParams.AI_SPONSOR_DAILY_JOBS, 5));
        return document;
    }

    private static List<QbFirstLaunchChecks.Problem> check(Map<String, Object> document) {
        FirstLaunchConfig config = config(document);
        return QbFirstLaunchChecks.check(config, QbFirstLaunchConfig.of(config),
            path -> config.files().exists(path) ? QbPackages.read(config.files().read(path), JSON) : null, LAUNCH, false);
    }

    private static List<String> codes(List<QbFirstLaunchChecks.Problem> problems) {
        return problems.stream().map(QbFirstLaunchChecks.Problem::code).toList();
    }

    @Test
    void theExampleHasNoProblem() {
        assertThat(check(valid())).isEmpty();
    }

    @Test
    void everyProblemIsFoundAtOnceWithItsPlace() {
        Map<String, Object> document = new LinkedHashMap<>(valid());
        document.put("operators", List.of(
            Map.of("key", "tokyo", "name", "", "default", true, "lead", "Z", "members", List.of("B")),
            Map.of("key", "tokyo", "name", "Kansai", "default", true, "lead", "C", "members", List.of("C")),
            Map.of("key", "osaka", "name", "Osaka", "lead", "C")));
        document.put("sponsors", List.of(
            Map.of("operator", "tokyo", "package", "sponsors/tokyo/package.json", "rewardMethods",
                List.of("OFFLINE_REDEEM", "PLATFORM"), "publications", publication("Spring quiz", "PLATFORM",
                    "2028-12-31T23:59+09:00")),
            Map.of("operator", "nowhere", "package", "sponsors/none.json", "rewardMethods",
                List.of("OFFLINE_REDEEM"), "publications", publication("Autumn", "OFFLINE_REDEEM", "soon"))));
        Map<String, Object> params = new LinkedHashMap<>();
        params.put(QbParams.KUDOS_BUY_ENABLED, true);
        params.put(QbParams.REWARD_DEFAULT_METHODS, "PLATFORM");
        params.put("qb.no.such", "x");
        params.put(QbParams.REVIEW_SPONSOR_AUTO, "yes");
        document.put("params", params);

        List<QbFirstLaunchChecks.Problem> problems = check(document);

        assertThat(codes(problems)).contains("operatorName", "account", "operatorKey", "accountTwice",
            "operatorDefault", "rewardMethods", "rewardMethod", "running", "sponsorOperator",
            "packageMissing", "paramFixed", "paramRefused", "paramNotSettable", "paramValue");
        assertThat(problems).anySatisfy(problem -> {
            assertThat(problem.code()).isEqualTo("account");
            assertThat(problem.location()).isEqualTo("operators[0].lead");
            assertThat(problem.params()).containsEntry("key", "Z");
        });
        assertThat(problems).anySatisfy(problem -> assertThat(problem.location())
            .isEqualTo("sponsors[0].publications.Spring quiz.rewardMethod"));
    }

    /** {@code endAt: max} runs the longest a publication may (the official quizzes stay open, 2026-12-13). */
    @Test
    void endAtMaxIsTheLongestRunFromTheStart() {
        Map<String, Object> document = new LinkedHashMap<>(valid());
        document.put("sponsors", List.of(
            Map.of("operator", "tokyo", "package", "sponsors/tokyo/package.json", "rewardMethods",
                List.of("OFFLINE_REDEEM"), "publications", publication("Spring quiz", "OFFLINE_REDEEM", "max"))));
        assertThat(codes(check(document))).doesNotContain("endAt", "running");
        QbFirstLaunchConfig.PublicationExtra extra = QbFirstLaunchConfig.of(config(document)).sponsors().get(0)
            .publications().get("Spring quiz");
        assertThat(extra.end(LAUNCH)).isEqualTo(LAUNCH.plus(PublishingLimits.MAX_RUNNING));
        assertThat(extra.end(null)).isNull();
    }

    /**
     * Staging, 2026-12-14: {@code startAt: launch} with {@code endAt: max} failed at the submission ("A publication
     * runs at most 366 days") on a real clock, which is not on a whole millisecond. The package input writes the start
     * to the millisecond (as JavaScript's Date, PackageStepInputs), so the end must be counted from that start.
     */
    @Test
    void endAtMaxStaysWithinTheLimitOfTheStartTheDraftKeeps() {
        Map<String, Object> document = new LinkedHashMap<>(valid());
        document.put("sponsors", List.of(
            Map.of("operator", "tokyo", "package", "sponsors/tokyo/package.json", "rewardMethods",
                List.of("OFFLINE_REDEEM"), "publications", publication("Spring quiz", "OFFLINE_REDEEM", "max"))));
        QbFirstLaunchConfig.PublicationExtra extra = QbFirstLaunchConfig.of(config(document)).sponsors().get(0)
            .publications().get("Spring quiz");
        Instant launch = Instant.parse("2026-12-14T03:04:05.123456789Z");
        Instant start = extra.start(launch);
        // What the draft keeps: PackageStepInputs writes the start as epoch milliseconds.
        Instant kept = Instant.ofEpochMilli(start.toEpochMilli());
        assertThat(java.time.Duration.between(kept, extra.end(start))).isEqualTo(PublishingLimits.MAX_RUNNING);
    }

    @Test
    void anAccountBelongsToOneOperatorOnly() {
        Map<String, Object> document = new LinkedHashMap<>(valid());
        document.put("operators", List.of(
            Map.of("key", "tokyo", "name", "Tokyo", "default", true, "lead", "B", "members", List.of("A")),
            Map.of("key", "kansai", "name", "Kansai", "lead", "C", "members", List.of("B"))));
        assertThat(check(document)).anySatisfy(problem -> {
            assertThat(problem.code()).isEqualTo("accountTwice");
            assertThat(problem.location()).isEqualTo("operators[1].members[0]");
        });
    }

    @Test
    void parameterValuesAreCheckedAsTheProposalChecksThem() {
        Map<String, Object> document = new LinkedHashMap<>(valid());
        Map<String, Object> params = new LinkedHashMap<>();
        params.put(QbParams.AI_SPONSOR_DAILY_JOBS, "lots");
        params.put(QbParams.SUPPORT_EMAIL, "help@elsewhere.example");
        document.put("params", params);
        List<QbFirstLaunchChecks.Problem> problems = check(document);
        assertThat(problems).anySatisfy(problem -> {
            assertThat(problem.code()).isEqualTo("paramValue");
            assertThat(problem.location()).isEqualTo("params." + QbParams.AI_SPONSOR_DAILY_JOBS);
        });
        assertThat(codes(problems)).contains("supportEmail");
        params.put(QbParams.SUPPORT_EMAIL, "help@example.co.jp");
        params.put(QbParams.AI_SPONSOR_DAILY_JOBS, 5);
        assertThat(check(document)).isEmpty();
    }

    @Test
    void aPrizeNameIsOptionalAndAtMostFortyCharacters() {
        // Q123e: none is fine (the save takes the description's first sentence); a written one is checked.
        assertThat(check(valid())).isEmpty();
        Map<String, Object> document = new LinkedHashMap<>(valid());
        List<Object> sponsors = new ArrayList<>((List<?>) document.get("sponsors"));
        Map<String, Object> named = new LinkedHashMap<>(publication("Spring quiz", "OFFLINE_REDEEM",
            "2026-12-31T23:59+09:00"));
        Map<String, Object> extra = new LinkedHashMap<>((Map<String, Object>) named.get("Spring quiz"));
        extra.put("prizeName", "A badge");
        sponsors.set(0, Map.of("operator", "tokyo", "package", "sponsors/tokyo/package.json", "rewardMethods",
            List.of("OFFLINE_REDEEM"), "publications", Map.of("Spring quiz", Map.copyOf(extra))));
        extra.put("prizeName", "x".repeat(41));
        sponsors.set(1, Map.of("operator", "kansai", "package", "sponsors/kansai/package.json", "rewardMethods",
            List.of("OFFLINE_REDEEM"), "publications", Map.of("Spring quiz", Map.copyOf(extra))));
        document.put("sponsors", sponsors);
        List<QbFirstLaunchChecks.Problem> problems = check(document);
        assertThat(problems).extracting(QbFirstLaunchChecks.Problem::location)
            .containsExactly("sponsors[1].publications.Spring quiz.prizeName");
        assertThat(codes(problems)).containsExactly("prizeName");
        assertThat(QbFirstLaunchConfig.of(config(document)).sponsors().get(0).publications().get("Spring quiz")
            .prizeName()).isEqualTo("A badge");
    }

    @Test
    void misspeltKeysAndWrongShapesAreRefused() {
        Map<String, Object> document = new LinkedHashMap<>(valid());
        List<Object> operators = new ArrayList<>((List<?>) document.get("operators"));
        Map<String, Object> tokyo = new LinkedHashMap<>((Map<String, Object>) operators.get(0));
        tokyo.put("membres", List.of());
        operators.set(0, tokyo);
        document.put("operators", operators);
        List<Object> sponsors = new ArrayList<>((List<?>) document.get("sponsors"));
        sponsors.set(1, Map.of("operator", "kansai", "package", "sponsors/kansai/package.json", "rewardMethods",
            List.of("OFFLINE_REDEEM"), "publications", Map.of("Spring quiz", Map.of("rewardMethod",
                "OFFLINE_REDEEM", "redeemDescription", "x", "startAt", "launch", "endAt", "2026-12-31T23:59+09:00",
                "endsAt", "2027-01-01T00:00+09:00"))));
        document.put("sponsors", sponsors);
        document.put("params", List.of("qb.ai.sponsor.daily-jobs"));
        List<QbFirstLaunchChecks.Problem> problems = check(document);
        assertThat(problems).extracting(QbFirstLaunchChecks.Problem::location).contains("operators[0].membres",
            "sponsors[1].publications.Spring quiz.endsAt", "params");
        assertThat(codes(problems)).contains("unknownKey", "shape");
    }

    @Test
    void aPublicationThatMovesMoneyOrIsUnconfiguredIsRefused() {
        Map<String, Object> document = new LinkedHashMap<>(valid());
        List<Object> sponsors = new ArrayList<>((List<?>) document.get("sponsors"));
        sponsors.set(0, Map.of("operator", "tokyo", "package", "sponsors/tokyo/package.json", "rewardMethods",
            List.of("OFFLINE_REDEEM"), "publications", publication("Other", "OFFLINE_REDEEM",
                "2026-12-31T23:59+09:00")));
        document.put("sponsors", sponsors);
        assertThat(codes(check(document))).contains("publicationMissing", "publicationUnknown");

        String paid = template().replace("\"budgetCap\": null", "\"budgetCap\": 1000")
            .replace("\"sharedVideo\": null", "\"sharedVideo\": \"v1\"");
        QbPackages.Package pkg = QbPackages.read(paid, JSON);
        FirstLaunchConfig config = config(valid());
        List<QbFirstLaunchChecks.Problem> problems = QbFirstLaunchChecks.check(config, QbFirstLaunchConfig.of(config),
            path -> pkg, LAUNCH, false);
        assertThat(codes(problems)).contains("money", "audience");
    }

    @Test
    void aPackageWithALinkOrAMailServerIsRefused() {
        String linked = template().replace("\"cover\": \"cover\"", "\"cover\": { \"url\": \"https://img.example/c.jpg\" }")
            .replace("\"products\": []", "\"products\": [], \"mailServer\": { \"host\": \"smtp.example\", \"port\": 587, "
                + "\"tls\": \"STARTTLS\", \"username\": \"shop\", \"fromAddress\": \"shop@example.com\" }");
        QbPackages.Package pkg = QbPackages.read(linked, JSON);
        FirstLaunchConfig config = config(valid());
        assertThat(codes(QbFirstLaunchChecks.check(config, QbFirstLaunchConfig.of(config), path -> pkg, LAUNCH, false)))
            .contains("link", "profileMail");
        QbPackages.Package broken = QbPackages.read("{ not json", JSON);
        assertThat(codes(QbFirstLaunchChecks.check(config, QbFirstLaunchConfig.of(config), path -> broken, LAUNCH, false)))
            .contains("packageRead");
    }

    @Test
    void theFilesOfEachStepAreItsImagesUnderTheirPolicies() {
        QbPackages.Package pkg = QbPackages.read(template(), JSON);
        Map<String, List<QbPackages.Upload>> uploads = pkg.uploads();
        assertThat(uploads.values().stream().flatMap(List::stream).map(QbPackages.Upload::policy))
            .containsExactlyInAnyOrder("qb.sponsor-avatar", "qb.sponsor-page-image", "qb.content.image");
        uploads.values().stream().flatMap(List::stream)
            .forEach(upload -> assertThat(pkg.bytes(upload)).as(upload.key()).isNotEmpty());
    }

    @Test
    void theRunPublishesNoAmountOfItsOwnAndHoldsOffTheSwitchesThatWait() {
        QbFirstLaunch handler = new QbFirstLaunch(JSON, null, CLOCK, WEB);
        var keys = handler.publishableControlKeys();
        QbApprovalRules.ALL.forEach(rule -> assertThat(keys).contains(rule.code()));
        assertThat(keys).contains(QbParams.KUDOS_BUY_ENABLED, QbParams.REVIEW_SPONSOR_AUTO,
            QbParams.REVIEW_PUBLICATION_AUTO);
        // A switch that waits for a decision is in effect as off, never at its proposed value (the requester,
        // 2026-12-15: nothing is left a proposal; turning it on is the decision's own change).
        FirstLaunchSwitches.ALL.stream().filter(row -> row.prerequisite() != null).forEach(row -> {
            assertThat(keys).contains(row.key());
            assertThat(QbFirstLaunch.switchesAtLaunch()).containsEntry(row.key(), false);
            assertThat(QbFirstLaunch.switchesOn()).doesNotContain(row.key());
        });
        // An amount only at the value the money switches' table gives for the launch (the fees at 0), or as QB_SETUP
        // proposed it (the requester's launch values; staging reset, 2026-12-14): never one the configuration gives.
        keys.stream().filter(key -> FirstLaunchParams.verdict(key) == FirstLaunchParams.Verdict.AMOUNT)
            .forEach(key -> assertThat(QbFirstLaunch.switchesAtLaunch().containsKey(key)
                || QbFirstLaunch.asDeclared().contains(key)).as(key).isTrue());
        // A fixed parameter is published as QB_SETUP proposed it: its declared value is the fixed one.
        FirstLaunchParams.FIXED_VALUES.forEach((key, value) -> {
            assertThat(QbFirstLaunch.asDeclared()).contains(key);
            assertThat(QbParams.ALL.stream().filter(param -> param.key().equals(key)).findFirst().orElseThrow()
                .value()).as(key).isEqualTo(value);
        });
        // Every parameter the run publishes is one QB_SETUP proposes.
        keys.stream().filter(key -> QbParams.ALL.stream().anyMatch(param -> param.key().equals(key)))
            .forEach(key -> assertThat(QbParams.CONTROLLED).as(key).contains(key));
    }

    /**
     * Review M5: the platform refuses an account's step whose key holds the account's key (its user's name), so the
     * member's step never names the operator's place or anything an account's key could be.
     */
    @Test
    void aMembersStepKeyHoldsNoAccountsKeyWhateverItIs() {
        QbFirstLaunch handler = new QbFirstLaunch(JSON, CATALOG, CLOCK, WEB);
        for (String key : List.of("member", "qb", "m", "e", "r", "b", "0", "1", "-", "_", "M-0_x")) {
            Map<String, Object> document = valid();
            document.put("operators", List.of(
                Map.of("key", "tokyo", "name", "Tokyo", "default", true, "lead", "B", "members", List.of(key)),
                Map.of("key", "kansai", "name", "Kansai", "lead", "C")));
            FirstLaunchAccount member = new FirstLaunchAccount(key, "m@example.co.jp", "M", "ja",
                List.of("QB_OPERATOR"), false);
            FirstLaunchConfig config = config(document, List.of(
                new FirstLaunchAccount("B", "b@example.co.jp", "B", "ja", List.of("QB_OPERATOR"), false),
                new FirstLaunchAccount("C", "c@example.co.jp", "C", "ja", List.of("QB_OPERATOR"), false), member));
            var steps = handler.whenAccountReady(config, member, null);
            assertThat(steps).as(key).singleElement().satisfies(step -> {
                assertThat(step.key()).as(key).doesNotContain(key);
                assertThat(step.process()).isEqualTo(QbFirstLaunchProcesses.MEMBER);
                assertThat(step.asAccount()).isNull();
                assertThat(step.await()).isFalse();
            });
            assertThat(handler.accountReadyProcesses()).containsExactly(QbFirstLaunchProcesses.MEMBER);
            // A lead, or an account no operator names among its members, has no step.
            assertThat(handler.whenAccountReady(config, config.accounts().getFirst(), null)).isEmpty();
        }
    }

    // ---- Q119m: several sponsors to an operator, digital prizes -------------------------------------------------

    private static final FirstLaunchAccount D = new FirstLaunchAccount("D", "d@example.co.jp", "D", "ja",
        List.of("QB_TAKER"), false);
    private static final FirstLaunchAccount E = new FirstLaunchAccount("E", "e@example.co.jp", "E", "ja",
        List.of("QB_TAKER"), false);

    private static List<QbFirstLaunchChecks.Problem> check(Map<String, Object> document, String pkg,
        boolean production) {
        // Production refuses a run without the AI notice's text (aiNoticeIsWrittenOnProduction); the other cases
        // have one.
        FirstLaunchConfig config = config(production ? withNotice(document) : document, List.of(
            new FirstLaunchAccount("A", "a@example.co.jp", "A", "ja", List.of("QB_ADMIN_SUPER", "QB_OPERATOR"), true),
            new FirstLaunchAccount("B", "b@example.co.jp", "B", "ja", List.of("QB_OPERATOR"), false),
            new FirstLaunchAccount("C", "c@example.co.jp", "C", "ja", List.of("QB_OPERATOR"), false), D, E));
        QbPackages.Package read = QbPackages.read(pkg, JSON);
        return QbFirstLaunchChecks.check(config, QbFirstLaunchConfig.of(config), path -> read, LAUNCH, production);
    }

    private static Map<String, Object> sponsor(String operator, String account, List<String> methods,
        Map<String, Object> publications) {
        Map<String, Object> sponsor = new LinkedHashMap<>();
        sponsor.put("operator", operator);
        if (account != null) {
            sponsor.put("account", account);
        }
        sponsor.put("package", "sponsors/" + operator + "/package.json");
        sponsor.put("rewardMethods", methods);
        sponsor.put("publications", publications);
        return sponsor;
    }

    private static Map<String, Object> withSponsors(Object... sponsors) {
        Map<String, Object> document = new LinkedHashMap<>(valid());
        document.put("sponsors", List.of(sponsors));
        return document;
    }

    private static Map<String, Object> offline() {
        return publication("Spring quiz", "OFFLINE_REDEEM", "2026-12-31T23:59+09:00");
    }

    private static Map<String, Object> digital(Map<String, Object> fields) {
        Map<String, Object> extra = new LinkedHashMap<>();
        extra.put("rewardMethod", "DIGITAL_PRIZE");
        extra.put("startAt", "launch");
        extra.put("endAt", "2026-12-31T23:59+09:00");
        extra.putAll(fields);
        return Map.of("Spring quiz", extra);
    }

    @Test
    void anOperatorHasItsLeadsSponsorAndOtherAccountsAsSponsors() {
        assertThat(check(withSponsors(sponsor("tokyo", null, List.of("OFFLINE_REDEEM"), offline()),
            sponsor("tokyo", "D", List.of("OFFLINE_REDEEM"), offline()),
            sponsor("tokyo", "E", List.of("OFFLINE_REDEEM"), offline())), template(), false)).isEmpty();
        // An operator may have no entry at all; its lead stays its own sponsor without a package.
        assertThat(check(withSponsors(sponsor("tokyo", "D", List.of("OFFLINE_REDEEM"), offline())), template(),
            false)).isEmpty();

        List<QbFirstLaunchChecks.Problem> problems = check(withSponsors(
            sponsor("tokyo", null, List.of("OFFLINE_REDEEM"), offline()),
            sponsor("tokyo", null, List.of("OFFLINE_REDEEM"), offline()),
            sponsor("tokyo", "B", List.of("OFFLINE_REDEEM"), offline()),
            sponsor("kansai", "A", List.of("OFFLINE_REDEEM"), offline()),
            sponsor("kansai", "Z", List.of("OFFLINE_REDEEM"), offline()),
            sponsor("kansai", "D", List.of("OFFLINE_REDEEM"), offline()),
            sponsor("tokyo", "D", List.of("OFFLINE_REDEEM"), offline())), template(), false);
        assertThat(problems).extracting(QbFirstLaunchChecks.Problem::location, QbFirstLaunchChecks.Problem::code)
            .containsExactlyInAnyOrder(org.assertj.core.groups.Tuple.tuple("operators[0]", "operatorSponsor"),
                org.assertj.core.groups.Tuple.tuple("sponsors[2].account", "sponsorAccount"),
                org.assertj.core.groups.Tuple.tuple("sponsors[3].account", "sponsorAccount"),
                org.assertj.core.groups.Tuple.tuple("sponsors[4].account", "sponsorAccount"),
                org.assertj.core.groups.Tuple.tuple("sponsors[6].account", "sponsorAccountTwice"));
    }

    @Test
    void aSamplesDigitalPrizeHasMadeUpCodesExceptOnProduction() {
        List<String> both = List.of("OFFLINE_REDEEM", "DIGITAL_PRIZE");
        Map<String, Object> pool = Map.of("digitalDelivery", "POOL", "digitalDescription", "A gift card code.",
            "sampleDigital", true);
        assertThat(check(withSponsors(sponsor("tokyo", "D", both, digital(pool))), template(), false)).isEmpty();
        assertThat(check(withSponsors(sponsor("tokyo", "D", both, digital(Map.of("digitalDelivery", "SHARED",
            "digitalDescription", "A shared code.", "sampleDigital", true)))), template(), false)).isEmpty();
        assertThat(check(withSponsors(sponsor("tokyo", "D", both, digital(Map.of("digitalDelivery",
            "SPONSOR_SENT", "digitalDescription", "Sent by mail.")))), template(), false)).isEmpty();

        // (Production also needs the official platform map and the gate quiz of becoming a Sponsor, which this
        // document lacks.)
        assertThat(codes(check(withSponsors(sponsor("tokyo", "D", both, digital(pool))), template(), true)))
            .containsExactly("sampleProduction", "platformMapMissing", "sponsorGateMissing");
        // Codes come from nowhere but a sample: a pool without sampleDigital, or sampleDigital without codes to make.
        assertThat(codes(check(withSponsors(sponsor("tokyo", "D", both, digital(Map.of("digitalDelivery", "POOL",
            "digitalDescription", "x")))), template(), false))).containsExactly("digitalCodes");
        assertThat(codes(check(withSponsors(sponsor("tokyo", "D", both, digital(Map.of("digitalDelivery",
            "SPONSOR_SENT", "digitalDescription", "x", "sampleDigital", true)))), template(), false)))
            .containsExactly("digitalCodes");
        // The package's offline publication has no delivery of its own; the description is optional (2026-12-16),
        // only too long a one is refused.
        assertThat(codes(check(withSponsors(sponsor("tokyo", "D", both, digital(Map.of()))), template(), false)))
            .contains("digitalDelivery").doesNotContain("digitalDescription");
        assertThat(codes(check(withSponsors(sponsor("tokyo", "D", both, digital(Map.of("digitalDelivery",
            "SPONSOR_SENT")))), template(), false))).isEmpty();
        assertThat(codes(check(withSponsors(sponsor("tokyo", "D", both, digital(Map.of("digitalDelivery",
            "SPONSOR_SENT", "digitalDescription", "x".repeat(PublishingLimits.REDEEM_DESCRIPTION_LENGTH + 1))))),
            template(), false))).containsExactly("digitalDescription");
        // Not among the sponsor's methods; a digital field on an offline prize; a flag that is not a boolean.
        assertThat(codes(check(withSponsors(sponsor("tokyo", "D", List.of("OFFLINE_REDEEM"), digital(pool))),
            template(), false))).containsExactly("rewardMethod");
        Map<String, Object> offline = new LinkedHashMap<>((Map<String, Object>) offline().get("Spring quiz"));
        offline.put("digitalDelivery", "POOL");
        assertThat(codes(check(withSponsors(sponsor("tokyo", "D", both, Map.of("Spring quiz", offline))),
            template(), false))).containsExactly("digitalOnly");
        assertThat(codes(check(withSponsors(sponsor("tokyo", "D", both, digital(Map.of("digitalDelivery",
            "POOL", "digitalDescription", "x", "sampleDigital", "yes")))), template(), false))).contains("shape");
        assertThat(codes(check(withSponsors(sponsor("tokyo", "D", List.of("DIGITAL_PRIZE", "PLATFORM"),
            digital(pool))), template(), false))).contains("rewardMethods");
        // A pool needs its winners.
        assertThat(codes(check(withSponsors(sponsor("tokyo", "D", both, digital(pool))),
            template().replace("\"maxWinners\": 100", "\"maxWinners\": null"), false))).contains("digitalPool");
    }

    @Test
    void aTiersRewardIsNoMoneyNow() {
        // Q119m: the reward is offline or digital, and its amount only says what it is worth.
        String worth = template().replace("\"reward\": 0", "\"reward\": 300");
        assertThat(check(withSponsors(sponsor("tokyo", null, List.of("OFFLINE_REDEEM"), offline())), worth, false))
            .isEmpty();
    }

    @Test
    void sampleCodesAreNumberedOneALine() {
        assertThat(QbFirstLaunch.sampleCodes("SAMPLE-S2P1-", 9, 11))
            .isEqualTo("SAMPLE-S2P1-0009\nSAMPLE-S2P1-0010\nSAMPLE-S2P1-0011\n");
    }

    @Test
    void anotherAccountsSponsorIsMadeAndActsUnderItsOwnKeys() {
        QbFirstLaunch handler = new QbFirstLaunch(JSON, CATALOG, CLOCK, WEB);
        Map<String, Object> document = withSponsors(sponsor("tokyo", null, List.of("OFFLINE_REDEEM"), offline()),
            sponsor("tokyo", "D", List.of("OFFLINE_REDEEM", "DIGITAL_PRIZE"), digital(Map.of("digitalDelivery",
                "POOL", "digitalDescription", "A code.", "sampleDigital", true))));
        FirstLaunchConfig config = config(document, List.of(
            new FirstLaunchAccount("A", "a@example.co.jp", "A", "ja", List.of("QB_ADMIN_SUPER", "QB_OPERATOR"), true),
            new FirstLaunchAccount("B", "b@example.co.jp", "B", "ja", List.of("QB_OPERATOR"), false),
            new FirstLaunchAccount("C", "c@example.co.jp", "C", "ja", List.of("QB_OPERATOR"), false), D));
        var steps = handler.plan(config);
        assertThat(steps).filteredOn(step -> QbFirstLaunchProcesses.SPONSOR.equals(step.process()))
            .singleElement().satisfies(step -> {
                assertThat(step.key()).isEqualTo("qb:tokyo:s1:sponsor");
                assertThat(step.asAccount()).isNull();
            });
        assertThat(steps).filteredOn(step -> step.key().startsWith("qb:tokyo:s1:") && step.asAccount() != null)
            .allSatisfy(step -> assertThat(step.asAccount()).isEqualTo("D"));
        assertThat(steps).filteredOn(step -> step.key().startsWith("qb:tokyo:import"))
            .allSatisfy(step -> assertThat(step.asAccount()).isEqualTo("B"));
        // 100 winners: one load of made-up codes, before the publication is submitted.
        List<String> keys = steps.stream().map(com.jabiz.firstlaunch.FirstLaunchStep::key).toList();
        assertThat(steps).filteredOn(step -> DigitalCodeProcesses.LOAD.equals(step.process())).singleElement()
            .satisfies(step -> assertThat(keys.indexOf(step.key())).isLessThan(keys.indexOf(keys.stream()
                .filter(key -> key.startsWith("qb:tokyo:s1:submit:")).findFirst().orElseThrow())));
        assertThat(handler.remaining(config)).anySatisfy(line -> assertThat(line).contains("sponsor D"));
    }

    private static final com.jabiz.i18n.MessageCatalog CATALOG = new com.jabiz.i18n.MessageCatalog(
        List.of(com.jabiz.i18n.MessageCatalog.PLATFORM_BUNDLE, "messages"),
        List.of(java.util.Locale.of("zh"), java.util.Locale.of("ja"), java.util.Locale.ENGLISH), java.util.Locale.ENGLISH,
        QbFirstLaunchChecksTest.class.getClassLoader());

    /** The member's step is described in the configuration's language, as the report and the log show it. */
    @Test
    void aMembersStepIsDescribedInTheConfigurationsLanguage() {
        QbFirstLaunch handler = new QbFirstLaunch(JSON, CATALOG, CLOCK, WEB);
        FirstLaunchAccount member = new FirstLaunchAccount("A", "a@example.co.jp", "A", "ja",
            List.of("QB_ADMIN_SUPER"), true);
        Map<String, String> expected = Map.of("zh", "加入运营商 Tokyo", "ja", "運営パートナー Tokyo のメンバーになる",
            "en", "Member of the operator Tokyo");
        expected.forEach((language, text) -> {
            FirstLaunchConfig config = config(valid(), List.of(member,
                new FirstLaunchAccount("B", "b@example.co.jp", "B", "ja", List.of("QB_OPERATOR"), false),
                new FirstLaunchAccount("C", "c@example.co.jp", "C", "ja", List.of("QB_OPERATOR"), false)), language);
            assertThat(handler.whenAccountReady(config, member, null)).as(language).singleElement()
                .satisfies(step -> assertThat(step.describe()).isEqualTo(text));
        });
    }

    // ---- Operators' reviewers (staging after the first launch) ---------------------------------------------------

    private static List<QbFirstLaunchChecks.Problem> warnings(Map<String, Object> document,
        List<FirstLaunchAccount> accounts) {
        FirstLaunchConfig config = config(document, accounts);
        // These documents have no official platform map nor gate quiz of becoming a Sponsor: those warnings have tests
        // of their own.
        return QbFirstLaunchChecks.warnings(config, QbFirstLaunchConfig.of(config)).stream()
            .filter(problem -> !"platformMapMissing".equals(problem.code())
                && !"sponsorGateMissing".equals(problem.code())
                && !"videoPriceMissing".equals(problem.code())).toList();
    }

    private static Map<String, Object> oneOperator(String lead, List<String> members) {
        Map<String, Object> document = new LinkedHashMap<>(valid());
        document.put("operators", List.of(Map.of("key", "tokyo", "name", "Tokyo", "default", true, "lead", lead,
            "members", members)));
        document.put("sponsors", List.of(((List<Object>) valid().get("sponsors")).getFirst()));
        return document;
    }

    private static FirstLaunchAccount account(String key, String... roles) {
        return new FirstLaunchAccount(key, key.toLowerCase() + "@example.co.jp", key, "ja", List.of(roles), false);
    }

    /** The staging configuration: the lead and the members must hold QB_OPERATOR, or the run is refused. */
    @Test
    void theLeadAndTheMembersHoldTheOperatorsRole() {
        Map<String, Object> document = oneOperator("C", List.of("A", "B"));
        FirstLaunchConfig config = config(document, List.of(account("A", "QB_ADMIN_SUPER", "QB_OPERATOR"),
            account("B", "QB_ADMIN_FINANCE", "QB_ADMIN_CONTENT"), account("C", "QB_ADMIN_FINANCE")));
        List<QbFirstLaunchChecks.Problem> problems = QbFirstLaunchChecks.check(config,
            QbFirstLaunchConfig.of(config), path -> config.files().exists(path)
                ? QbPackages.read(config.files().read(path), JSON) : null, LAUNCH, false);
        assertThat(problems).filteredOn(problem -> problem.code().equals("operatorRole"))
            .extracting(QbFirstLaunchChecks.Problem::location)
            .containsExactlyInAnyOrder("operators[0].lead", "operators[0].members[1]");
        assertThat(problems).filteredOn(problem -> problem.code().equals("operatorRole")).first()
            .satisfies(problem -> assertThat(problem.params()).containsEntry("role", "QB_OPERATOR"));
        // Its words, in every language.
        QbFirstLaunch handler = new QbFirstLaunch(JSON, CATALOG, CLOCK, WEB);
        for (String language : List.of("zh", "ja", "en")) {
            FirstLaunchConfig said = config(document, config.accounts(), language);
            assertThat(handler.validate(said)).as(language).filteredOn(problem -> problem.location()
                .equals("operators[0].members[1]")).singleElement().satisfies(problem -> {
                    assertThat(problem.problem()).contains("B").contains("QB_OPERATOR")
                        .doesNotContain("qb.firstLaunch");
                    assertThat(problem.fix()).contains("QB_OPERATOR").doesNotContain("qb.firstLaunch");
                });
        }
    }

    /**
     * A super administrator among the members is only a warning (the two-account setup keeps the separation of duties
     * unpublished, so it reviews); with no other member who can review the operator is warned of too.
     */
    @Test
    void aSuperAdministratorMemberIsAWarningAndSoIsAnOperatorNobodyButItCanReview() {
        Map<String, Object> document = oneOperator("B", List.of("A"));
        List<FirstLaunchAccount> accounts = List.of(account("A", "QB_ADMIN_SUPER", "QB_OPERATOR"),
            account("B", "QB_OPERATOR", "QB_ADMIN_FINANCE", "QB_ADMIN_CONTENT"));
        assertThat(warnings(document, accounts)).extracting(QbFirstLaunchChecks.Problem::code,
                QbFirstLaunchChecks.Problem::location)
            .containsExactly(
                // The two-account setup: both accounts conflict, so the run leaves the rules proposals.
                org.assertj.core.groups.Tuple.tuple("sodConflict", "accounts[0].roles"),
                org.assertj.core.groups.Tuple.tuple("sodConflict", "accounts[1].roles"),
                org.assertj.core.groups.Tuple.tuple("memberSod", "operators[0].members[0]"),
                org.assertj.core.groups.Tuple.tuple("operatorReviewer", "operators[0].members"));
        assertThat(warnings(document, accounts)).filteredOn(problem -> problem.code().equals("memberSod"))
            .singleElement().satisfies(problem -> assertThat(problem.params())
                .containsEntry("key", "A").containsEntry("rule", "qb.sod.security-administration"));
        // Warnings stop nothing: the configuration has no problem, and validate returns none.
        FirstLaunchConfig config = config(document, accounts);
        assertThat(QbFirstLaunchChecks.check(config, QbFirstLaunchConfig.of(config), path ->
            config.files().exists(path) ? QbPackages.read(config.files().read(path), JSON) : null, LAUNCH, false))
            .isEmpty();
        assertThat(new QbFirstLaunch(JSON, CATALOG, CLOCK, WEB).validate(config)).isEmpty();
    }

    @Test
    void anOperatorWithNoMemberButTheLeadHasNobodyToReview() {
        List<FirstLaunchAccount> accounts = List.of(account("B", "QB_OPERATOR"), account("C", "QB_OPERATOR"));
        assertThat(warnings(oneOperator("B", List.of()), accounts)).extracting(QbFirstLaunchChecks.Problem::code)
            .containsExactly("operatorReviewer");
        // A member without the role cannot review either (and is a problem of its own).
        assertThat(warnings(oneOperator("B", List.of("C")), List.of(account("B", "QB_OPERATOR"),
            account("C", "QB_ADMIN_CONTENT")))).extracting(QbFirstLaunchChecks.Problem::code)
            .containsExactly("operatorReviewer");
        // One member who can review besides a super administrator: only the super administrator is warned of.
        assertThat(warnings(oneOperator("B", List.of("A", "C")), List.of(account("A", "QB_ADMIN_SUPER", "QB_OPERATOR"),
            account("B", "QB_OPERATOR"), account("C", "QB_OPERATOR", "QB_ADMIN_FINANCE"))))
            .extracting(QbFirstLaunchChecks.Problem::code).containsExactly("sodConflict", "memberSod");
        assertThat(warnings(oneOperator("B", List.of("C")), accounts)).isEmpty();
    }

    @Test
    void aDefaultOperatorWithoutADistributionPriceIsWarnedOfForItsExposureVideos() {
        // Q127: a Taker who watched an Exposure video costs the floor of the operator's distribution price.
        List<FirstLaunchAccount> accounts = List.of(account("B", "QB_OPERATOR"), account("C", "QB_OPERATOR"));
        FirstLaunchConfig none = config(oneOperator("B", List.of("C")), accounts);
        assertThat(QbFirstLaunchChecks.warnings(none, QbFirstLaunchConfig.of(none)))
            .filteredOn(problem -> "videoPriceMissing".equals(problem.code())).singleElement()
            .satisfies(problem -> assertThat(problem.location()).isEqualTo("operators[0].prices"));

        // Another list alone does not price a video; the distribution price does.
        for (boolean distribution : new boolean[] {false, true}) {
            Map<String, Object> document = new LinkedHashMap<>(valid());
            Map<String, Object> prices = distribution
                ? Map.of("distribution", Map.of("rate", 0.05, "unitFloor", 5, "unitCeiling", 50, "minimumDeposit",
                    3000))
                : Map.of("exposure", Map.of("unit", 1));
            document.put("operators", List.of(Map.of("key", "tokyo", "name", "Tokyo", "default", true, "lead", "B",
                "members", List.of("C"), "prices", prices)));
            FirstLaunchConfig config = config(document, accounts);
            assertThat(QbFirstLaunchChecks.warnings(config, QbFirstLaunchConfig.of(config)))
                .extracting(QbFirstLaunchChecks.Problem::code)
                .filteredOn("videoPriceMissing"::equals).hasSize(distribution ? 0 : 1);
        }
    }

    /** The sample's accounts (the requester, 2026-12-24): one duty an account. */
    private static List<FirstLaunchAccount> roleSeparated() {
        return List.of(account("S1", "QB_ADMIN_SUPER"), account("S2", "QB_ADMIN_SUPER"),
            account("F", "QB_ADMIN_FINANCE"), account("T", "QB_ADMIN_CONTENT"), account("B", "QB_OPERATOR"),
            account("R1", "QB_OPERATOR"), account("R2", "QB_OPERATOR"));
    }

    /** The two-account setup (2026-11-17): a super administrator who reviews, and finance with content. */
    private static List<FirstLaunchAccount> twoAccounts() {
        return List.of(account("A", "QB_ADMIN_SUPER", "QB_OPERATOR"),
            account("B", "QB_OPERATOR", "QB_ADMIN_FINANCE", "QB_ADMIN_CONTENT"));
    }

    @Test
    void anAccountHoldingBothSidesOfASeparationOfDutiesRuleIsAConflict() {
        assertThat(QbFirstLaunchChecks.sodConflicts(config(valid(), roleSeparated()))).isEmpty();
        assertThat(QbFirstLaunchChecks.sodConflicts(config(valid(), twoAccounts())))
            .extracting(problem -> problem.params().get("key"), problem -> problem.params().get("rule"))
            .containsExactly(org.assertj.core.groups.Tuple.tuple("A", "qb.sod.security-administration"),
                org.assertj.core.groups.Tuple.tuple("B", "qb.sod.control-changes"));
        // A super administrator who writes mail texts: the content administrator's role decides approvals too.
        assertThat(QbFirstLaunchChecks.sodConflicts(config(valid(), List.of(account("X", "QB_ADMIN_SUPER",
            "QB_ADMIN_CONTENT"))))).extracting(problem -> problem.params().get("rule"))
            .containsExactlyInAnyOrder("qb.sod.security-administration", "qb.sod.mail-texts");
        // A role the run does not know: its permissions cannot be told, so the rules stay proposals (default deny).
        assertThat(QbFirstLaunchChecks.sodConflicts(config(valid(), List.of(account("X", "NO_SUCH_ROLE")))))
            .singleElement().satisfies(problem -> {
                assertThat(problem.code()).isEqualTo("sodUnknownRole");
                assertThat(problem.location()).isEqualTo("accounts[0].roles");
                assertThat(problem.params()).containsEntry("key", "X").containsEntry("role", "NO_SUCH_ROLE");
            });
    }

    /**
     * The requester, 2026-12-24: role-separated accounts have the run publish the three rules, right after the
     * approval rules (so every configured grant is checked against them), and the report no longer asks for it; the
     * two-account setup keeps today's: proposals, the remaining note, and a warning naming the account and the rule.
     */
    @Test
    void theRunPublishesTheSeparationOfDutiesOnlyWhenNoAccountConflicts() {
        QbFirstLaunch handler = new QbFirstLaunch(JSON, CATALOG, CLOCK, WEB);
        QbSodRules.ALL.forEach(rule -> assertThat(handler.publishableControlKeys()).contains(rule.code()));
        List<String> sodSteps = QbSodRules.ALL.stream().map(rule -> QbFirstLaunch.sodStep(rule.code())).toList();
        String remaining = said("remaining.sod", java.util.Locale.ENGLISH, Map.of());

        FirstLaunchConfig separated = config(oneOperator("B", List.of("R1", "R2")), roleSeparated());
        List<String> keys = handler.plan(separated).stream().map(com.jabiz.firstlaunch.FirstLaunchStep::key).toList();
        assertThat(keys).containsSubsequence(sodSteps);
        int lastRule = keys.indexOf("qb:rule:" + QbApprovalRules.ALL.getLast().code());
        assertThat(keys.indexOf(sodSteps.getFirst())).isEqualTo(lastRule + 1);
        assertThat(handler.plan(separated)).filteredOn(step -> sodSteps.contains(step.key()))
            .allSatisfy(step -> assertThat(step.process()).isEqualTo(
                com.jabiz.runtime.approval.ControlChanges.FIRST_LAUNCH_PUBLISH));
        assertThat(handler.remaining(separated)).doesNotContain(remaining);
        assertThat(warnings(oneOperator("B", List.of("R1", "R2")), roleSeparated())).isEmpty();

        FirstLaunchConfig conflicting = config(oneOperator("B", List.of("A")), twoAccounts());
        assertThat(handler.plan(conflicting)).extracting(com.jabiz.firstlaunch.FirstLaunchStep::key)
            .doesNotContainAnyElementsOf(sodSteps);
        assertThat(handler.remaining(conflicting)).contains(remaining);
        // The dry run's warning names the account and the rule, in every language.
        for (String language : List.of("zh", "ja", "en")) {
            java.util.Locale locale = java.util.Locale.of(language);
            assertThat(said("problem.sodConflict", locale,
                Map.of("key", "A", "rule", "qb.sod.security-administration"))).as(language).contains("A").contains("qb.sod.security-administration")
                .doesNotContain("qb.firstLaunch");
            assertThat(said("fix.sodConflict", locale, Map.of())).as(language)
                .doesNotContain("qb.firstLaunch");
            assertThat(said("problem.sodUnknownRole", locale, Map.of("key", "X", "role", "NO_SUCH_ROLE")))
                .as(language).contains("NO_SUCH_ROLE");
        }
    }

    /** A first launch's message as the handler says it. */
    private static String said(String key, java.util.Locale locale, Map<String, String> params) {
        String text = CATALOG.find("qb.firstLaunch." + key, locale).orElseThrow(() -> new AssertionError(key));
        for (Map.Entry<String, String> param : params.entrySet()) {
            text = text.replace("{" + param.getKey() + "}", param.getValue());
        }
        return text;
    }

    @Test
    void whoLosesApprovalsIsWhoseRolesManageRolesOrTheirHolders() {
        assertThat(QbFirstLaunchChecks.losesApprovals(List.of("QB_ADMIN_SUPER"))).isTrue();
        assertThat(QbFirstLaunchChecks.losesApprovals(List.of("QB_OPERATOR", "QB_ADMIN_FINANCE", "QB_ADMIN_CONTENT",
            "QB_TAKER", "QB_SPONSOR"))).isFalse();
        assertThat(QbFirstLaunchChecks.losesApprovals(List.of("NO_SUCH_ROLE"))).isFalse();
    }

    // ---- The official platform map: the gates to becoming a Taker and referring friends (the requester, 2026-12-13) -------

    private static String officialTemplate() {
        try (InputStream in = QbFirstLaunchChecksTest.class.getResourceAsStream(
            "/first-launch/example/sponsors/package.official.template.json")) {
            return new String(in.readAllBytes(), StandardCharsets.UTF_8).replace("__JPEG__", "/9j/AAAA")
                .replace("__SIZE__", "4").replace("__HANDLE__", "shop").replace("__COMPANY__", "Shop")
                .replace("__CONTACT__", "Ann");
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    private static Map<String, Object> officialQuiz(String node) {
        Map<String, Object> extra = new LinkedHashMap<>();
        extra.put("platformNode", node);
        extra.put("startAt", "launch");
        extra.put("endAt", "2026-12-31T23:59+09:00");
        return extra;
    }

    /** Q124: the gate quiz of becoming a Sponsor, no longer a node of the map. */
    private static Map<String, Object> sponsorGateQuiz() {
        Map<String, Object> extra = new LinkedHashMap<>();
        extra.put("sponsorGate", true);
        extra.put("startAt", "launch");
        extra.put("endAt", "2026-12-31T23:59+09:00");
        return extra;
    }

    private static Map<String, Object> mapNode(String key, String gate) {
        Map<String, Object> node = new LinkedHashMap<>();
        node.put("key", key);
        node.put("name", Map.of("en", "Become " + key, "ja", key + "になる", "zh", "成为" + key));
        if (gate != null) {
            node.put("gate", gate);
        }
        return node;
    }

    /** The example's shape: Tokyo's lead sponsor publishes the two official quizzes of the map's two gate nodes. */
    private static Map<String, Object> withPlatformMap(Map<String, Object> scholarQuiz, Object account,
        List<Map<String, Object>> nodes) {
        Map<String, Object> publications = new LinkedHashMap<>(offline());
        publications.put("How to become a scholar", scholarQuiz);
        publications.put("How to become a Sponsor", sponsorGateQuiz());
        publications.put("How to refer friends", officialQuiz("referrer"));
        Map<String, Object> tokyo = sponsor("tokyo", (String) account, List.of("OFFLINE_REDEEM"), publications);
        // The checks read the same package for both sponsors: Kansai's lead publishes the official quizzes as well.
        Map<String, Object> kansaiPublications = new LinkedHashMap<>(offline());
        kansaiPublications.put("How to become a scholar", new LinkedHashMap<>(scholarQuiz));
        // Q124: only one gate quiz of becoming a Sponsor (sponsorGateTwice): Kansai publishes the package's copy of it
        // as another official quiz of the scholar's quiz's node.
        kansaiPublications.put("How to become a Sponsor", new LinkedHashMap<>(scholarQuiz));
        kansaiPublications.put("How to refer friends", officialQuiz("referrer"));
        Map<String, Object> document = withSponsors(tokyo,
            sponsor("kansai", null, List.of("OFFLINE_REDEEM"), kansaiPublications));
        document.put("platformMap", Map.of("name", Map.of("en", "The platform's map", "ja", "スキルマップ", "zh",
            "技能图"), "nodes", nodes));
        return document;
    }

    /** Q124: the map's one gate (becoming a Sponsor is a gate quiz, not a node). */
    private static List<Map<String, Object>> bothGates() {
        return List.of(mapNode("scholar", "scholar"), mapNode("referrer", "referrer"));
    }

    @Test
    void theOfficialMapNamesBothGatesWithAnOfficialQuizEach() {
        assertThat(check(withPlatformMap(officialQuiz("scholar"), null, bothGates()), officialTemplate(), true))
            .isEmpty();

        // A gate without a node, a gate on two nodes, an unknown gate, a key twice, a node without a name.
        Map<String, Object> unnamed = mapNode("other", null);
        unnamed.put("name", Map.of("en", " "));
        assertThat(codes(check(withPlatformMap(officialQuiz("scholar"), null, List.of(mapNode("scholar", "scholar"),
            mapNode("scholar", "scholar"), mapNode("x", "mystery"), unnamed)), officialTemplate(), false)))
            .contains("platformGate", "platformNodeKey", "platformGateUnknown", "platformMapName");
        // An official quiz names a node the map lacks.
        assertThat(codes(check(withPlatformMap(officialQuiz("missing"), null, bothGates()), officialTemplate(), false)))
            .contains("platformNodeUnknown");

        // A gate's node without an official quiz.
        Map<String, Object> elsewhere = officialQuiz("third");
        List<Map<String, Object>> three = List.of(mapNode("scholar", "scholar"), mapNode("referrer", "referrer"),
            mapNode("third", null));
        assertThat(check(withPlatformMap(elsewhere, null, three), officialTemplate(), false))
            .filteredOn(problem -> problem.code().equals("platformQuiz"))
            .extracting(QbFirstLaunchChecks.Problem::params).containsExactly(Map.of("gate", "scholar", "node",
                "scholar"));
    }

    @Test
    void anOfficialQuizHasNoRewardAndIsAnOperatorsOwn() {
        Map<String, Object> rewarded = officialQuiz("scholar");
        rewarded.put("rewardMethod", "OFFLINE_REDEEM");
        rewarded.put("redeemDescription", "At the till.");
        assertThat(codes(check(withPlatformMap(rewarded, null, bothGates()), officialTemplate(), false)))
            .containsOnly("platformReward");
        // Another account's sponsor may not bind a platform map's node (PublicationNodes.mayBind).
        assertThat(codes(check(withPlatformMap(officialQuiz("scholar"), "D", bothGates()), officialTemplate(),
            false))).contains("platformNodeSponsor");
        // Bound in the package as well.
        String bound = officialTemplate().replaceFirst("\"node\": null",
            "\"node\": { \"tree\": \"spring\", \"node\": \"basics\" }");
        assertThat(codes(check(withPlatformMap(officialQuiz("scholar"), null, bothGates()), bound, false)))
            .contains("platformNodeTwice");
    }

    @Test
    void theGateQuizOfBecomingASponsorIsOneUnboundOfficialQuizWithoutAReward() {
        // Q124: none is refused on production and warned of elsewhere; two are refused.
        Map<String, Object> none = withPlatformMap(officialQuiz("scholar"), null, bothGates());
        ((Map<String, Object>) ((List<Map<String, Object>>) none.get("sponsors")).getFirst().get("publications"))
            .put("How to become a Sponsor", officialQuiz("scholar"));
        assertThat(codes(check(none, officialTemplate(), true))).contains("sponsorGateMissing");
        assertThat(codes(check(none, officialTemplate(), false))).doesNotContain("sponsorGateMissing");
        FirstLaunchConfig config = config(none, List.of());
        assertThat(QbFirstLaunchChecks.warnings(config, QbFirstLaunchConfig.of(config)))
            .extracting(QbFirstLaunchChecks.Problem::code).contains("sponsorGateMissing");

        Map<String, Object> twice = withPlatformMap(officialQuiz("scholar"), null, bothGates());
        ((Map<String, Object>) ((List<Map<String, Object>>) twice.get("sponsors")).get(1).get("publications"))
            .put("How to become a Sponsor", sponsorGateQuiz());
        assertThat(codes(check(twice, officialTemplate(), false))).contains("sponsorGateTwice");

        // Not on a node as well, and paying nothing.
        Map<String, Object> onNode = sponsorGateQuiz();
        onNode.put("platformNode", "scholar");
        Map<String, Object> rewarded = sponsorGateQuiz();
        rewarded.put("rewardMethod", "OFFLINE_REDEEM");
        rewarded.put("redeemDescription", "At the till.");
        for (Map<String, Object> quiz : List.of(onNode, rewarded)) {
            Map<String, Object> document = withPlatformMap(officialQuiz("scholar"), null, bothGates());
            ((Map<String, Object>) ((List<Map<String, Object>>) document.get("sponsors")).getFirst()
                .get("publications")).put("How to become a Sponsor", quiz);
            assertThat(codes(check(document, officialTemplate(), false)))
                .containsAnyOf("sponsorGateNode", "platformReward");
        }
    }

    @Test
    void theOfficialMapIsNamedInEveryLanguage() {
        // Takers read the map in their own language (the requester, 2026-12-13): a name lacking one is refused.
        Map<String, Object> document = withPlatformMap(officialQuiz("scholar"), null, List.of(mapNode("scholar",
            "scholar"), new LinkedHashMap<>(Map.of("key", "referrer", "gate", "referrer", "name",
                Map.of("zh", "成为发起方", "en", " ")))));
        document.put("platformMap", Map.of("name", Map.of("zh", "技能图"), "nodes",
            ((Map<String, Object>) document.get("platformMap")).get("nodes")));
        assertThat(check(document, officialTemplate(), false))
            .filteredOn(problem -> problem.code().equals("platformMapLanguages"))
            .extracting(QbFirstLaunchChecks.Problem::location, QbFirstLaunchChecks.Problem::params)
            .containsExactly(
                org.assertj.core.groups.Tuple.tuple("platformMap.name", Map.of("languages", "ja, en")),
                org.assertj.core.groups.Tuple.tuple("platformMap.nodes[1].name", Map.of("languages", "ja, en")));
    }

    @Test
    void anOfficialQuizIsOfferedInEveryLanguage() {
        Map<String, Object> document = withPlatformMap(officialQuiz("scholar"), null, bothGates());
        // The publication offers only its base language.
        String baseOnly = officialTemplate().replaceFirst("\"languages\": \\[\"en\", \"ja\", \"zh\"\\]",
            "\"languages\": []");
        assertThat(check(document, baseOnly, false))
            .filteredOn(problem -> problem.code().equals("platformQuizLanguages"))
            .extracting(QbFirstLaunchChecks.Problem::params)
            .contains(Map.of("name", "How to become a scholar", "languages", "ja, zh"));
        // The quiz's Japanese misses an option: its version would not have Japanese.
        String incomplete = officialTemplate().replaceFirst("\"q1\\.o2\\.text\": \"アドバイザー\", ", "");
        assertThat(check(document, incomplete, false))
            .filteredOn(problem -> problem.code().equals("platformQuizLanguages"))
            .extracting(QbFirstLaunchChecks.Problem::params)
            .contains(Map.of("name", "How to become a scholar", "languages", "ja"));
        // A translation of another base text (its hash names it) is out of date: the version leaves Chinese out.
        String stale = officialTemplate().replaceFirst("(\"zh\": \\{\"texts\": \\{[^}]*\\}, \"hashes\": \\{\"title\": \")"
            + "[0-9a-f]{16}", "$10000000000000000");
        assertThat(check(document, stale, false))
            .filteredOn(problem -> problem.code().equals("platformQuizLanguages"))
            .extracting(QbFirstLaunchChecks.Problem::params)
            .contains(Map.of("name", "How to become a scholar", "languages", "zh"));
        // The publication's name is not translated into Chinese.
        String unnamed = officialTemplate().replaceFirst("\"zh\": \\{\"name\": \"怎样成为学者\"\\}", "\"zh\": {}");
        assertThat(check(document, unnamed, false))
            .filteredOn(problem -> problem.code().equals("platformQuizLanguages"))
            .extracting(QbFirstLaunchChecks.Problem::params)
            // Both sponsors of the checks read the same package: the scholar's quiz of each, and nothing else.
            .containsOnly(Map.of("name", "How to become a scholar", "languages", "zh"));
    }

    @Test
    void theSampleHandedToTheRequesterIsOfferedInEveryLanguage() throws IOException {
        java.nio.file.Path sample = java.nio.file.Path.of(
            "../../docs/quizbuks/first-launch-sample/sponsors/official/package.json");
        QbPackages.Package pkg = QbPackages.read(java.nio.file.Files.readAllBytes(sample), JSON);
        assertThat(pkg.document().publications()).hasSize(9);
        for (var publication : pkg.document().publications()) {
            assertThat(QbFirstLaunchChecks.officialLanguagesMissing(pkg.document(), publication))
                .as(publication.name()).isEmpty();
        }
    }

    @Test
    void withoutTheMapProductionRefusesAndElsewhereWarns() {
        assertThat(codes(check(valid()))).doesNotContain("platformMapMissing");
        assertThat(codes(check(withSponsors(sponsor("tokyo", null, List.of("OFFLINE_REDEEM"), offline()),
            sponsor("kansai", null, List.of("OFFLINE_REDEEM"), offline())), template(), true)))
            .contains("platformMapMissing");
        FirstLaunchConfig config = config(valid());
        assertThat(QbFirstLaunchChecks.warnings(config, QbFirstLaunchConfig.of(config)))
            .extracting(QbFirstLaunchChecks.Problem::code).contains("platformMapMissing");
    }

    @Test
    void theOfficialMapsAchievementsAreCheckedAndNamedByKey() {
        // The levels (the requester, 2026-12-13): achievements of the official Sponsor, named in the nodes' conditions.
        Map<String, Object> level = mapNode("level2", null);
        level.put("condition", Map.of("op", "ALL", "items", List.of(Map.of("node", "scholar"),
            Map.of("achievement", "lv2"))));
        List<Map<String, Object>> nodes = List.of(mapNode("scholar", "scholar"), mapNode("referrer", "referrer"),
            level);
        Map<String, Object> lv2 = new LinkedHashMap<>();
        lv2.put("key", "lv2");
        lv2.put("name", Map.of("en", "3 passes", "ja", "3 回合格", "zh", "合格 3 次"));
        lv2.put("recordRule", Map.of("passed", 3, "allPublishers", true, "sinceScholar", true, "conditionOnly", true));
        Map<String, Object> document = withPlatformMap(officialQuiz("scholar"), null, nodes);
        document.put("platformMap", Map.of("name", Map.of("en", "Map", "ja", "マップ", "zh", "图"), "nodes", nodes,
            "achievements", List.of(lv2)));
        assertThat(check(document, officialTemplate(), true)).isEmpty();

        // A key twice, a name lacking languages, a rule that is not one, and a condition naming what is not there.
        Map<String, Object> twice = new LinkedHashMap<>(lv2);
        twice.put("name", Map.of("en", "Again"));
        twice.put("recordRule", Map.of("passed", 0));
        Map<String, Object> stray = mapNode("stray", null);
        stray.put("condition", Map.of("op", "ALL", "items", List.of(Map.of("node", "nowhere"),
            Map.of("achievement", "unknown"))));
        List<Map<String, Object>> more = List.of(mapNode("scholar", "scholar"), mapNode("referrer", "referrer"),
            level, stray);
        document.put("platformMap", Map.of("name", Map.of("en", "Map", "ja", "マップ", "zh", "图"), "nodes", more,
            "achievements", List.of(lv2, twice)));
        List<QbFirstLaunchChecks.Problem> problems = check(document, officialTemplate(), false);
        assertThat(codes(problems)).contains("platformAchievementKey", "platformMapLanguages",
            "platformAchievementRule");
        assertThat(problems).filteredOn(problem -> problem.code().equals("platformConditionRef"))
            .extracting(QbFirstLaunchChecks.Problem::params)
            .containsExactlyInAnyOrder(Map.of("kind", "node", "key", "nowhere"),
                Map.of("kind", "achievement", "key", "unknown"));
    }

    @Test
    void becomingASponsorIsNoLongerAGateOfTheMap() {
        // The requester, 2026-12-13: its quiz is off the map; a node still naming the old gate is refused.
        List<Map<String, Object>> nodes = List.of(mapNode("scholar", "scholar"), mapNode("referrer", "referrer"),
            mapNode("sponsor", "sponsorApply"));
        assertThat(check(withPlatformMap(officialQuiz("scholar"), null, nodes), officialTemplate(), false))
            .filteredOn(problem -> problem.code().equals("platformGateUnknown"))
            .extracting(QbFirstLaunchChecks.Problem::params).containsExactly(Map.of("gate", "sponsorApply"));
    }

    // ---- Staging reset, 2026-12-14: what the first launch turns on works, and the official videos play in China ------

    /**
     * A money switch the first launch turns on is in effect with the parameters its feature reads: the onboarding
     * grant's amounts and days, the distribution, audience and exposure fees' ranges and hours (the requester: the
     * range values are the launch values). Before, they stayed QB_SETUP's proposals and the grant gave nothing.
     */
    @Test
    void aSwitchTheLaunchTurnsOnHasItsParametersPublished() {
        QbFirstLaunch handler = new QbFirstLaunch(JSON, null, CLOCK, WEB);
        var keys = handler.publishableControlKeys();
        Map<String, List<String>> needed = Map.of(
            QbParams.FEE_CREDIT_GRANT_ENABLED, List.of(QbParams.FEE_CREDIT_GRANT_BASIC,
                QbParams.FEE_CREDIT_GRANT_CERTIFIED, QbParams.FEE_CREDIT_VALID_DAYS),
            QbParams.DISTRIBUTION_BILLING_ENABLED, QbParams.DISTRIBUTION_CONTROLLED,
            QbParams.AUDIENCE_BILLING_ENABLED, QbParams.AUDIENCE_BILLING_PARAMS,
            QbParams.EXPOSURE_BILLING_ENABLED, QbParams.EXPOSURE_CONTROLLED,
            // The requester, 2026-12-16: the AI is on after a reset.
            QbParams.AI_ENABLED, List.of(QbParams.AI_MODEL, QbParams.AI_EFFORT, QbParams.AI_SPONSOR_DAILY_JOBS,
                QbParams.AI_SPONSOR_MONTHLY_TOKENS, QbParams.AI_GLOBAL_MONTHLY_TOKENS));
        needed.forEach((on, parameters) -> {
            assertThat(QbFirstLaunch.switchesAtLaunch()).containsEntry(on, true);
            parameters.forEach(key -> assertThat(keys).as(on + " needs " + key).contains(key));
        });
    }

    /** The become-scholar quiz of the official template with one video, on the host given. */
    private static String officialWithVideo(String url) {
        String plain = "\"title\": \"How to become a scholar\", \"intro\": null, \"timeLimitSec\": null, "
            + "\"cover\": null, \"language\": \"en\"}, \"materials\": []";
        String template = officialTemplate();
        assertThat(template).contains(plain);
        return template.replace(plain, plain.replace("\"materials\": []", "\"materials\": [{\"kind\": "
            + "\"VIDEO_LINK\", \"title\": \"Welcome\", \"url\": \"" + url + "\"}]"));
    }

    private static Map<String, Object> withSites(Map<String, Object> document, String sites) {
        Map<String, Object> params = new LinkedHashMap<>((Map<String, Object>) document.get("params"));
        if (sites == null) {
            params.remove(QbParams.VIDEO_MAINLAND_SITES);
        } else {
            params.put(QbParams.VIDEO_MAINLAND_SITES, sites);
        }
        document.put("params", params);
        return document;
    }

    /**
     * Staging, 2026-12-14: the sites named a host no video was on, so the official quizzes' cards froze as foreign and
     * mainland China could not answer them. A gate's or an official quiz's video foreign there is refused in the dry
     * run.
     */
    @Test
    void anOfficialQuizsVideoMustPlayInMainlandChina() {
        String pkg = officialWithVideo("https://videos.quizbuks.com/official/scholar.mp4");
        Map<String, Object> wrongHost = withSites(withPlatformMap(officialQuiz("scholar"), null, bothGates()),
            "bilibili,youku,tencent,videos.staging.quizbuks.com");
        assertThat(check(wrongHost, pkg, false)).filteredOn(problem -> problem.code().equals("officialForeignVideo"))
            .isNotEmpty().allSatisfy(problem -> assertThat(problem.params()).containsEntry("name",
                "How to become a scholar"));
        // Not configured: QB_SETUP's sites, which name no host.
        assertThat(codes(check(withSites(withPlatformMap(officialQuiz("scholar"), null, bothGates()), null), pkg,
            false))).contains("officialForeignVideo");
        Map<String, Object> rightHost = withSites(withPlatformMap(officialQuiz("scholar"), null, bothGates()),
            "bilibili,youku,tencent,videos.quizbuks.com");
        assertThat(codes(check(rightHost, pkg, false))).doesNotContain("officialForeignVideo");
    }

    /** The dry run's check of the same: nothing today; a switch not declared, or a parameter left without a value. */
    @Test
    void theDryRunRefusesASwitchWhoseParametersWouldHaveNoValue() {
        assertThat(QbFirstLaunchChecks.switchParams(Set.of())).isEmpty();
        assertThat(codes(check(valid()))).doesNotContain("switchParam", "switchUndeclared");
        // Every switch the run turns on is declared.
        assertThat(FirstLaunchSwitches.REQUIRES).containsKeys(QbFirstLaunch.switchesOn().toArray(String[]::new));
        assertThat(QbFirstLaunchChecks.switchParams(List.of(QbParams.FEE_CREDIT_GRANT_ENABLED, "qb.mystery.enabled"),
            FirstLaunchSwitches.REQUIRES, Set.of(QbParams.FEE_CREDIT_GRANT_BASIC)))
            .extracting(QbFirstLaunchChecks.Problem::code, QbFirstLaunchChecks.Problem::params)
            .containsExactly(
                org.assertj.core.groups.Tuple.tuple("switchParam", Map.of("switch", QbParams.FEE_CREDIT_GRANT_ENABLED,
                    "key", QbParams.FEE_CREDIT_GRANT_CERTIFIED)),
                org.assertj.core.groups.Tuple.tuple("switchParam", Map.of("switch", QbParams.FEE_CREDIT_GRANT_ENABLED,
                    "key", QbParams.FEE_CREDIT_VALID_DAYS)),
                org.assertj.core.groups.Tuple.tuple("switchUndeclared", Map.of("key", "qb.mystery.enabled")));
        // A parameter QB_SETUP never makes (the manual grant's cap) cannot be one a switch needs.
        assertThat(QbFirstLaunch.asDeclared()).doesNotContain(QbParams.FEE_CREDIT_MANUAL_MAX);
    }

    /**
     * Staging reset, 2026-12-14 (second time): the top-up's four amounts stayed QB_SETUP's proposals, and a Sponsor's
     * top-up dialog showed "Business parameter qb.topup.min has no value in effect at …". The requester, 2026-12-15:
     * "以后重置，就直接发布": every controlled parameter QB_SETUP proposes takes effect, at its proposed value, but the
     * switches that wait for a decision, which take effect as off.
     */
    @Test
    @SuppressWarnings("unchecked")
    void everyParameterQbSetupProposesTakesEffect() {
        Set<String> declared = QbFirstLaunch.asDeclared();
        assertThat(declared).contains(QbParams.TOPUP_MIN, QbParams.TOPUP_MAX, QbParams.TOPUP_NEW_SPONSOR_DAYS,
            QbParams.TOPUP_NEW_SPONSOR_MAX_TOTAL, QbParams.TRANSFER_THRESHOLD, QbParams.TRANSFER_REVIEW_ABOVE,
            QbParams.TRANSFER_FEE, QbParams.TRANSFER_HOLD_DAYS, QbParams.PROSPECT_ENABLED);
        assertThat(declared).containsAll(QbParams.BANK_RECEIVING);
        Set<String> inEffect = QbFirstLaunchChecks.inEffect(Set.of());
        QbParams.ALL.stream().map(QbParams.Param::key).filter(QbParams.CONTROLLED::contains)
            .forEach(key -> assertThat(inEffect).as(key).contains(key));
        assertThat(QbFirstLaunchChecks.proposalsLeft(Set.of())).isEmpty();
        // The AI help waits for its decision; the AI is on from the launch (the requester, 2026-12-16).
        assertThat(QbFirstLaunch.switchesAtLaunch()).containsEntry(QbParams.AI_ENABLED, true)
            .containsEntry(QbParams.HELP_ENABLED, false);
        // H4 stands: the configuration still cannot set an amount.
        assertThat(FirstLaunchParams.verdict(QbParams.TOPUP_MIN)).isEqualTo(FirstLaunchParams.Verdict.AMOUNT);
        Map<String, Object> amount = valid();
        Map<String, Object> params = new LinkedHashMap<>((Map<String, Object>) amount.get("params"));
        params.put(QbParams.TOPUP_MIN, 1);
        amount.put("params", params);
        assertThat(check(amount)).isNotEmpty();
    }

    /**
     * The dry run refuses a parameter a process loads as required ({@code LoadParams.of}) that the run leaves without
     * a value: the second staging reset of 2026-12-14 (the top-up's four amounts) is caught.
     */
    @Test
    void theDryRunRefusesAParameterReadAsRequiredThatTheRunLeavesWithoutValue() {
        List<String> topUp = List.of(QbParams.TOPUP_MIN, QbParams.TOPUP_MAX, QbParams.TOPUP_NEW_SPONSOR_DAYS,
            QbParams.TOPUP_NEW_SPONSOR_MAX_TOTAL);
        Map<String, Set<String>> reads = new LinkedHashMap<>();
        topUp.forEach(key -> reads.put(key, Set.of("QB_TOPUP_START")));
        reads.put("jabiz.platform.something", Set.of("QB_TOPUP_START"));
        // What the run put into effect before: the switches, the settable and fixed keys, what the switches need.
        Set<String> before = new java.util.HashSet<>(QbFirstLaunch.switchesAtLaunch().keySet());
        before.addAll(FirstLaunchParams.SETTABLE);
        before.addAll(FirstLaunchParams.FIXED_VALUES.keySet());
        QbFirstLaunch.switchesOn().forEach(on -> before.addAll(FirstLaunchSwitches.REQUIRES.get(on)));
        assertThat(QbFirstLaunchChecks.requiredParams(reads, before))
            .extracting(QbFirstLaunchChecks.Problem::code, problem -> problem.params().get("key"))
            .containsExactlyInAnyOrderElementsOf(topUp.stream()
                .map(key -> org.assertj.core.groups.Tuple.tuple("requiredParam", key)).toList());
        assertThat(QbFirstLaunchChecks.requiredParams(reads, before)).first()
            .satisfies(problem -> assertThat(problem.params()).containsEntry("processes", "QB_TOPUP_START"));
        // Now: nothing.
        assertThat(QbFirstLaunchChecks.requiredParams(reads, QbFirstLaunchChecks.inEffect(Set.of()))).isEmpty();
        // And whatever reads them: the run that left them proposals is refused for leaving proposals at all.
        assertThat(QbFirstLaunchChecks.proposalsLeftOf(before)).extracting(problem -> problem.params().get("key"))
            .contains(topUp.toArray());
        // A parameter no step of the run puts into effect that a process reads as required is refused.
        assertThat(QbFirstLaunchChecks.requiredParams(Map.of("qb.mystery.amount", Set.of("QB_X")),
            QbFirstLaunchChecks.inEffect(Set.of()))).extracting(QbFirstLaunchChecks.Problem::code)
            .containsExactly("requiredParam");
    }

    private static List<QbFirstLaunchChecks.Problem> videoWarnings(Map<String, Object> document, String pkg) {
        FirstLaunchConfig config = config(document);
        QbPackages.Package read = QbPackages.read(pkg, JSON);
        return QbFirstLaunchChecks.videos(QbFirstLaunchConfig.of(config), path -> read).warnings();
    }

    @Test
    void anotherQuizsForeignVideoAndAHostWithNoVideoAreWarnings() {
        // The Spring quiz (an ordinary publication) with a YouTube video: a warning, not an error.
        String spring = "\"materials\": []";
        String template = template();
        assertThat(template).contains(spring);
        String withYoutube = template.replaceFirst(java.util.regex.Pattern.quote(spring), "\"materials\": [{\"kind\": "
            + "\"VIDEO_LINK\", \"title\": \"Spring\", \"url\": \"https://www.youtube.com/watch?v=dQw4w9WgXcQ\"}]");
        Map<String, Object> document = withSites(valid(), "bilibili,youku,tencent,videos.staging.quizbuks.com");
        assertThat(codes(check(document, withYoutube, false))).doesNotContain("officialForeignVideo", "foreignVideo");
        List<QbFirstLaunchChecks.Problem> warnings = videoWarnings(document, withYoutube);
        assertThat(warnings).extracting(QbFirstLaunchChecks.Problem::code)
            .containsOnly("foreignVideo", "videoSiteUnused");
        assertThat(warnings).filteredOn(problem -> problem.code().equals("videoSiteUnused"))
            .extracting(QbFirstLaunchChecks.Problem::params)
            .containsExactly(Map.of("host", "videos.staging.quizbuks.com"));
        // The host the videos are on: no warning of the host; YouTube listed: none at all.
        assertThat(videoWarnings(withSites(withPlatformMap(officialQuiz("scholar"), null, bothGates()),
            "youtube,videos.quizbuks.com"), officialWithVideo("https://videos.quizbuks.com/official/scholar.mp4")))
            .isEmpty();
        // The run's own warnings include them (the dry run logs them).
        FirstLaunchConfig config = config(document);
        QbPackages.Package read = QbPackages.read(withYoutube, JSON);
        assertThat(QbFirstLaunchChecks.warnings(config, QbFirstLaunchConfig.of(config), path -> read))
            .extracting(QbFirstLaunchChecks.Problem::code).contains("foreignVideo", "videoSiteUnused");
    }

    /** The sample handed to the requester: the official videos' host is the one its sites name. */
    @Test
    void theSamplesOfficialVideosPlayInMainlandChina() throws IOException {
        java.nio.file.Path sample = java.nio.file.Path.of("../../docs/quizbuks/first-launch-sample/first-launch.yml");
        assertThat(java.nio.file.Files.readString(sample))
            .contains(QbParams.VIDEO_MAINLAND_SITES + ": bilibili,youku,tencent,videos.quizbuks.com");
        QbPackages.Package pkg = QbPackages.read(java.nio.file.Files.readAllBytes(java.nio.file.Path.of(
            "../../docs/quizbuks/first-launch-sample/sponsors/official/package.json")), JSON);
        ForeignVideos.Accessible sites = ForeignVideos.sites("bilibili,youku,tencent,videos.quizbuks.com");
        List<String> links = new ArrayList<>();
        pkg.document().quizzes().forEach(quiz -> {
            quiz.versions().forEach(version -> links.addAll(QbFirstLaunchChecks.videoLinks(version.file())));
            if (quiz.current() != null) {
                links.addAll(QbFirstLaunchChecks.videoLinks(quiz.current()));
            }
        });
        assertThat(links).allSatisfy(url -> assertThat(sites.plays(url)).as(url).isTrue());
    }

    // ---- the AI notice (the requester, 2026-12-16: the AI is on after a reset) ----------------------------------

    /** The AI is on at the launch; the AI help still waits for its decision and is in effect as off. */
    @Test
    void theAiIsOnAtTheLaunchAndTheHelpStaysOff() {
        assertThat(QbFirstLaunch.switchesAtLaunch()).containsEntry(QbParams.AI_ENABLED, true)
            .containsEntry(QbParams.HELP_ENABLED, false).containsEntry(QbParams.SITE_PROFILE_ENABLED, false);
        assertThat(QbFirstLaunch.switchesOn()).contains(QbParams.AI_ENABLED);
    }

    /** Production publishes no test placeholder: the notice's text is required there, warned of elsewhere. */
    @Test
    void aiNoticeIsWrittenOnProduction() {
        Map<String, Object> document = valid();
        FirstLaunchConfig config = config(document);
        assertThat(codes(QbFirstLaunchChecks.check(config, QbFirstLaunchConfig.of(config), path -> null, LAUNCH,
            true))).contains("aiNoticeMissing");
        assertThat(codes(check(document))).doesNotContain("aiNoticeMissing");
        assertThat(QbFirstLaunchChecks.warnings(config, QbFirstLaunchConfig.of(config), path -> null))
            .extracting(QbFirstLaunchChecks.Problem::code).contains("aiNoticePlaceholder");
        FirstLaunchConfig written = config(withNotice(document));
        assertThat(codes(QbFirstLaunchChecks.check(written, QbFirstLaunchConfig.of(written), path -> null, LAUNCH,
            true))).noneMatch(code -> code.startsWith("aiNotice") || code.startsWith("legalText"));
        assertThat(QbFirstLaunchChecks.warnings(written, QbFirstLaunchConfig.of(written), path -> null))
            .extracting(QbFirstLaunchChecks.Problem::code).doesNotContain("aiNoticePlaceholder");
        assertThat(QbFirstLaunchConfig.of(written).aiNotice().body())
            .containsEntry("ja", "legal/ai-notice.ja.md");
    }

    /** Japanese and English at least, the files there, no placeholder, no other language or key. */
    @Test
    void aWrittenAiNoticeIsComplete() {
        Map<String, Object> document = valid();
        document.put("aiNotice", Map.of("title", Map.of("ja", "AI 利用に関する説明", "fr", "Avis"),
            "body", Map.of("en", "legal/placeholder.en.md", "zh", "legal/none.zh.md"), "summary", "x"));
        List<QbFirstLaunchChecks.Problem> problems = check(document);
        assertThat(problems).extracting(QbFirstLaunchChecks.Problem::location)
            .contains("aiNotice.title", "aiNotice.body", "aiNotice.title.fr", "aiNotice.body.en", "aiNotice.body.zh",
                "aiNotice.summary");
        assertThat(codes(problems)).contains("aiNoticeLanguages", "aiNoticeText", "aiNoticeFile", "unknownKey");
    }

    // ---- the launch's price lists (the requester, 2026-12-23) ---------------------------------------------------

    private static Map<String, Object> launchPrices() {
        return Map.of(
            "distribution", Map.of("rate", 0.05, "unitFloor", 5, "unitCeiling", 50, "minimumDeposit", 3000),
            "audience", Map.of("minimumFee", 300, "dailyPrice", 30),
            "exposure", Map.of("unit", 3));
    }

    private static Map<String, Object> withPrices(Object prices) {
        Map<String, Object> document = new LinkedHashMap<>(valid());
        Map<String, Object> tokyo = new LinkedHashMap<>(Map.of("key", "tokyo", "name", "Tokyo", "default", true,
            "lead", "B", "members", List.of("A")));
        tokyo.put("prices", prices);
        document.put("operators", List.of(tokyo, Map.of("key", "kansai", "name", "Kansai", "lead", "C")));
        return document;
    }

    /** The values decided for the launch pass, read as exact decimals. */
    @Test
    void theLaunchPricesAreReadExactlyAndPass() {
        assertThat(check(withPrices(launchPrices()))).isEmpty();
        QbFirstLaunchConfig.Prices prices = QbFirstLaunchConfig.of(config(withPrices(launchPrices())))
            .operators().get(0).prices();
        assertThat(QbFirstLaunchConfig.Prices.decimal(prices.distribution(), "rate")).isEqualByComparingTo("0.05");
        assertThat(QbFirstLaunchConfig.Prices.decimal(prices.distribution(), "minimumDeposit"))
            .isEqualByComparingTo("3000");
        assertThat(QbFirstLaunchConfig.Prices.decimal(prices.audience(), "dailyPrice")).isEqualByComparingTo("30");
        assertThat(QbFirstLaunchConfig.Prices.decimal(prices.exposure(), "unit")).isEqualByComparingTo("3");
        // An operator without prices sets none.
        assertThat(QbFirstLaunchConfig.of(config(withPrices(launchPrices()))).operators().get(1).prices()).isNull();
    }

    /** What is wrong is found in the dry run, at its place, by the price processes' own rules and the declared range. */
    @Test
    void wrongPricesAreFoundAtTheirPlace() {
        List<QbFirstLaunchChecks.Problem> problems = check(withPrices(Map.of(
            "distribution", Map.of("rate", 0.00001, "unitFloor", 60, "unitCeiling", 50, "minimumDeposit", 3000.5),
            "audience", Map.of("minimumFee", -1, "dailyPrice", 10_000_000),
            "exposure", Map.of("unit", 101),
            "delivery", Map.of())));
        assertThat(problems).extracting(QbFirstLaunchChecks.Problem::location, QbFirstLaunchChecks.Problem::code)
            .containsExactlyInAnyOrder(
                org.assertj.core.groups.Tuple.tuple("operators[0].prices.delivery", "unknownKey"),
                org.assertj.core.groups.Tuple.tuple("operators[0].prices.distribution.minimumDeposit", "priceValue"),
                org.assertj.core.groups.Tuple.tuple("operators[0].prices.distribution.rate", "priceValue"),
                org.assertj.core.groups.Tuple.tuple("operators[0].prices.audience.minimumFee", "priceValue"),
                org.assertj.core.groups.Tuple.tuple("operators[0].prices.exposure.unit", "priceRange"));
        // With the values readable, the range and the floor above the ceiling are found too.
        problems = check(withPrices(Map.of(
            "distribution", Map.of("rate", 2, "unitFloor", 60, "unitCeiling", 50, "minimumDeposit", 3000),
            "audience", Map.of("minimumFee", 300, "dailyPrice", 10_000_000),
            "exposure", Map.of("unit", 3, "count", 100))));
        assertThat(problems).extracting(QbFirstLaunchChecks.Problem::location, QbFirstLaunchChecks.Problem::code)
            .containsExactlyInAnyOrder(
                org.assertj.core.groups.Tuple.tuple("operators[0].prices.distribution.rate", "priceRange"),
                org.assertj.core.groups.Tuple.tuple("operators[0].prices.distribution.unitCeiling", "priceRange"),
                org.assertj.core.groups.Tuple.tuple("operators[0].prices.audience.dailyPrice", "priceRange"),
                org.assertj.core.groups.Tuple.tuple("operators[0].prices.exposure.count", "unknownKey"));
        assertThat(codes(check(withPrices("cheap")))).containsExactly("shape");
    }

    /** The sample handed to the requester carries the prices decided on 2026-12-23. */
    @Test
    void theSampleCarriesTheLaunchPrices() throws IOException {
        String sample = java.nio.file.Files.readString(
            java.nio.file.Path.of("../../docs/quizbuks/first-launch-sample/first-launch.yml"));
        assertThat(sample).contains("rate: 0.05", "unitFloor: 5 ", "unitCeiling: 50 ", "minimumDeposit: 3000 ",
            "minimumFee: 300 ", "dailyPrice: 30 ", "unit: 3 ");
    }

    /**
     * The requester, 2026-12-23: a reset publishes every legal text. Production needs the terms and the privacy
     * policy written; elsewhere that is a warning, and a 【…】 blank nothing fills is one everywhere.
     */
    @Test
    void theLegalTextsAreWrittenOnProduction() {
        Map<String, Object> document = valid();
        document.put("aiNotice", aiNotice());
        FirstLaunchConfig none = config(document);
        List<QbFirstLaunchChecks.Problem> refused = QbFirstLaunchChecks.check(none, QbFirstLaunchConfig.of(none),
            path -> null, LAUNCH, true);
        assertThat(refused).filteredOn(problem -> problem.code().equals("legalTextMissing"))
            .extracting(QbFirstLaunchChecks.Problem::location)
            .containsExactlyInAnyOrder("legalTexts.termsApp", "legalTexts.termsSponsor", "legalTexts.privacy");
        assertThat(codes(check(document))).doesNotContain("legalTextMissing");
        assertThat(QbFirstLaunchChecks.warnings(none, QbFirstLaunchConfig.of(none), path -> null))
            .extracting(QbFirstLaunchChecks.Problem::code).contains("legalTextPlaceholder");

        Map<String, Object> texts = legalTexts();
        texts.put("commerceNotice", legalText("legal/unfilled.ja.md"));
        document.put("legalTexts", texts);
        FirstLaunchConfig unfilled = config(document);
        // The requester, 2026-12-31: a blank stops nothing, on production too; the administration fills it in.
        assertThat(QbFirstLaunchChecks.check(unfilled, QbFirstLaunchConfig.of(unfilled), path -> null, LAUNCH, true))
            .noneMatch(problem -> problem.code().startsWith("legalText"));
        assertThat(codes(check(document))).noneMatch(code -> code.startsWith("legalText"));
        assertThat(QbFirstLaunchChecks.warnings(unfilled, QbFirstLaunchConfig.of(unfilled), path -> null))
            .filteredOn(problem -> problem.code().startsWith("legalText")).singleElement().satisfies(problem -> {
                assertThat(problem.code()).isEqualTo("legalTextUnfilled");
                assertThat(problem.location()).isEqualTo("legalTexts.commerceNotice.body.ja");
                // Only what no detail of who runs the site fills: its readers would see it.
                assertThat(problem.params()).containsEntry("placeholders", "【税理士名】");
            });
        assertThat(QbFirstLaunchConfig.of(unfilled).legalTexts()).containsOnlyKeys("TERMS_APP", "TERMS_SPONSOR",
            "PRIVACY", "COMMERCE_NOTICE");
    }

    /** A written legal text is checked as the AI notice is; an unknown kind is refused. */
    @Test
    void aWrittenLegalTextIsComplete() {
        Map<String, Object> document = valid();
        document.put("legalTexts", Map.of(
            "privacy", Map.of("title", Map.of("ja", "プライバシーポリシー", "fr", "Avis"),
                "body", Map.of("en", "legal/placeholder.en.md", "zh", "legal/none.zh.md"), "summary", "x"),
            "cookies", legalText("legal/text.ja.md"),
            "termsApp", "legal/text.ja.md"));
        List<QbFirstLaunchChecks.Problem> problems = check(document);
        assertThat(problems).extracting(QbFirstLaunchChecks.Problem::location)
            .contains("legalTexts.privacy.title", "legalTexts.privacy.body", "legalTexts.privacy.title.fr",
                "legalTexts.privacy.body.en", "legalTexts.privacy.body.zh", "legalTexts.privacy.summary",
                "legalTexts.cookies", "legalTexts.termsApp");
        assertThat(codes(problems)).contains("legalTextLanguages", "legalTextText", "legalTextFile", "unknownKey",
            "shape");
        document.put("legalTexts", List.of());
        assertThat(check(document)).extracting(QbFirstLaunchChecks.Problem::location).contains("legalTexts");
    }
}
