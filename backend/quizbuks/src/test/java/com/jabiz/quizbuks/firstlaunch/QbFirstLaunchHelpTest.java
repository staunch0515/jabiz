package com.jabiz.quizbuks.firstlaunch;

import com.jabiz.firstlaunch.FirstLaunchConfig;
import com.jabiz.quizbuks.messaging.QbLegal;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.dataformat.yaml.YAMLMapper;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The help centre's entries the first launch publishes ({@link QbFirstLaunchHelp}): the checks of {@code help} and its
 * files, and the sample handed to the requester ({@code docs/quizbuks/first-launch-sample/help/}) as it is: every entry
 * in Chinese, Japanese and English, in its audience's categories, and in the words of the glossary.
 */
class QbFirstLaunchHelpTest {

    /** The sample, from the module's directory (where Gradle runs the tests). */
    static final Path SAMPLE = Path.of("../../docs/quizbuks/first-launch-sample/");

    private static FirstLaunchConfig config(Map<String, Object> document, Map<String, String> files) {
        return new FirstLaunchConfig("0".repeat(64), document, "en", List.of("example.com"), List.of(),
            new FirstLaunchConfig.Files() {
                @Override
                public byte[] read(String relativePath) {
                    String text = files.get(relativePath);
                    if (text == null) {
                        throw new IllegalArgumentException("no " + relativePath);
                    }
                    return text.getBytes(StandardCharsets.UTF_8);
                }

                @Override
                public boolean exists(String relativePath) {
                    return files.containsKey(relativePath);
                }
            });
    }

    /** The configuration directory of the sample, as the platform reads it. */
    private static FirstLaunchConfig sample() {
        try {
            @SuppressWarnings("unchecked")
            Map<String, Object> document = YAMLMapper.builder().build().readValue(
                Files.readAllBytes(SAMPLE.resolve("first-launch.yml")), Map.class);
            return new FirstLaunchConfig("0".repeat(64), document, "zh", List.of("example.com"), List.of(),
                new FirstLaunchConfig.Files() {
                    @Override
                    public byte[] read(String relativePath) {
                        try {
                            return Files.readAllBytes(SAMPLE.resolve(relativePath));
                        } catch (IOException e) {
                            throw new UncheckedIOException(e);
                        }
                    }

                    @Override
                    public boolean exists(String relativePath) {
                        return Files.isRegularFile(SAMPLE.resolve(relativePath));
                    }
                });
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static List<QbFirstLaunchChecks.Problem> check(FirstLaunchConfig config) {
        List<QbFirstLaunchChecks.Problem> problems = new ArrayList<>();
        QbFirstLaunchHelp.check(config, problems);
        return problems;
    }

    private static final String VALID = """
        audience: APP
        entries:
          - category: ACCOUNT
            question: {zh: 怎样登录？, ja: ログインするには？, en: How do I sign in?}
            answer:
              zh: |
                输入邮箱，点"继续"。
              ja: |
                メールアドレスを入力して「続ける」を押します。
              en: |
                Enter your address and choose "Continue".
          - category: REWARDS
            question: {zh: 奖励？, ja: 報酬は？, en: Rewards?}
            answer: {zh: 四种。, ja: 4 種類。, en: Four.}
        """;

    @Test
    void entriesAreReadInTheirOrderWithAllThreeLanguages() {
        FirstLaunchConfig config = config(Map.of("help", List.of("help/a.yml", "help/b.yml")),
            Map.of("help/a.yml", VALID, "help/b.yml", VALID.replace("APP", "OPERATOR")));
        assertThat(check(config)).isEmpty();
        List<QbFirstLaunchHelp.Entry> entries = QbFirstLaunchHelp.entries(config);
        assertThat(entries).extracting(QbFirstLaunchHelp.Entry::seq).containsExactly(10, 20, 30, 40);
        assertThat(entries).extracting(QbFirstLaunchHelp.Entry::audience)
            .containsExactly("APP", "APP", "OPERATOR", "OPERATOR");
        assertThat(entries.getFirst().question()).containsEntry("ja", "ログインするには？").containsOnlyKeys("zh", "ja",
            "en");
        assertThat(entries.getFirst().answer().get("zh")).isEqualTo("输入邮箱，点\"继续\"。");
    }

    @Test
    void withoutHelpThereIsNothingToCheckOrPublish() {
        FirstLaunchConfig config = config(Map.of(), Map.of());
        assertThat(check(config)).isEmpty();
        assertThat(QbFirstLaunchHelp.entries(config)).isEmpty();
    }

    @Test
    void everyProblemIsReportedAtItsPlace() {
        String wrong = """
            audience: APP
            colour: red
            entries:
              - category: START
                question: {zh: 问题？, en: Question?}
                answer: {zh: 回答。, ja: 回答。, en: Answer., fr: Réponse.}
                seq: 3
              - just text
            """;
        FirstLaunchConfig config = config(Map.of("help", List.of("help/wrong.yml", "help/missing.yml",
            "help/broken.yml", "help/who.yml")), Map.of("help/wrong.yml", wrong, "help/broken.yml", "audience: [",
            "help/who.yml", VALID.replace("APP", "ALL")));
        List<QbFirstLaunchChecks.Problem> problems = check(config);
        assertThat(problems).extracting(p -> p.location() + " " + p.code()).contains(
            "help[0].colour unknownKey",
            "help[0].entries[0].seq unknownKey",
            "help[0].entries[0].category helpCategory",
            "help[0].entries[0].question helpLanguages",
            "help[0].entries[0].answer.fr unknownKey",
            "help[0].entries[1] shape",
            "help[1] helpFile",
            "help[2] helpYaml",
            "help[3].audience helpAudience");
        assertThat(problems).filteredOn(p -> p.code().equals("helpLanguages")).singleElement()
            .satisfies(p -> assertThat(p.params()).containsEntry("languages", "ja"));
    }

    @Test
    void textsLongerThanTheEntityTakesAndAWrongShapeAreRefused() {
        String longAnswer = "x".repeat(QbLegal.ANSWER_LENGTH + 1);
        String file = """
            audience: SPONSOR
            entries:
              - category: MONEY
                question: {zh: 问题？, ja: 質問？, en: Question?}
                answer: {zh: %s, ja: 回答。, en: Answer.}
            """.formatted(longAnswer);
        assertThat(check(config(Map.of("help", List.of("h.yml")), Map.of("h.yml", file))))
            .extracting(p -> p.location() + " " + p.code()).containsExactly("help[0].entries[0].answer.zh helpLength");
        assertThat(check(config(Map.of("help", "h.yml"), Map.of("h.yml", file))))
            .extracting(QbFirstLaunchChecks.Problem::code).containsExactly("shape");
    }

    @Test
    void theSampleIsValidAndCoversEveryAudience() {
        FirstLaunchConfig config = sample();
        assertThat(check(config)).isEmpty();
        List<QbFirstLaunchHelp.Entry> entries = QbFirstLaunchHelp.entries(config);
        assertThat(entries).extracting(QbFirstLaunchHelp.Entry::audience)
            .contains(QbLegal.AUDIENCE_APP, QbLegal.AUDIENCE_SPONSOR, QbLegal.AUDIENCE_OPERATOR);
        // Every category of the two help centres has something in it (an empty group is no help).
        for (String audience : List.of(QbLegal.AUDIENCE_APP, QbLegal.AUDIENCE_SPONSOR)) {
            assertThat(entries.stream().filter(e -> e.audience().equals(audience))
                .map(QbFirstLaunchHelp.Entry::category).distinct().toList())
                .as(audience).containsExactlyInAnyOrderElementsOf(QbFirstLaunchHelp.CATEGORIES.get(audience));
        }
        entries.forEach(entry -> {
            assertThat(entry.question()).as("question %s", entry.seq()).containsOnlyKeys("zh", "ja", "en");
            assertThat(entry.answer()).as("answer %s", entry.seq()).containsOnlyKeys("zh", "ja", "en");
        });
    }

    /**
     * Words the requester retired (2026-12-19/20, and the launch audit): テイカー is 学者 in Japanese too, a skill is
     * 解放 and an achievement 獲得 (never 点灯), the button is 挑战 / 挑戦 (never 去答 or 「クイズを始める」), a prize is
     * 賞品 in Japanese (never 景品; the contest rules are 懸賞キャンペーンの規約). The help files and the official
     * Sponsor's package are what a reset publishes, so both are held to them.
     */
    static final Map<String, Pattern> RETIRED = retired();

    private static Map<String, Pattern> retired() {
        Map<String, Pattern> retired = new LinkedHashMap<>();
        retired.put("学者", Pattern.compile("テイカー"));
        retired.put("解放 / 獲得", Pattern.compile("点灯|実績を解放|実績が解放"));
        retired.put("挑战", Pattern.compile("去答|「开始答题」|\"开始答题\""));
        retired.put("挑戦を始める", Pattern.compile("クイズを始める"));
        retired.put("Start the challenge", Pattern.compile("Start the quiz"));
        retired.put("賞品", Pattern.compile("景品"));
        return retired;
    }

    @Test
    void theSampleHelpAndTheOfficialPackageUseTheGlossarysWords() throws IOException {
        List<String> found = new ArrayList<>();
        List<Path> files = new ArrayList<>();
        try (var stream = Files.list(SAMPLE.resolve("help"))) {
            stream.filter(p -> p.toString().endsWith(".yml")).forEach(files::add);
        }
        files.add(SAMPLE.resolve("sponsors/official/package.json"));
        for (Path file : files) {
            String text = Files.readString(file);
            if (file.toString().endsWith(".json")) {
                // The package's texts as people read them (its JSON escapes quotation marks).
                text = String.valueOf(JsonMapper.builder().build().readTree(text));
                text = text.replace("\\\"", "\"");
            }
            for (Map.Entry<String, Pattern> word : RETIRED.entrySet()) {
                var matcher = word.getValue().matcher(text);
                while (matcher.find()) {
                    found.add(SAMPLE.relativize(file) + ": " + matcher.group() + " → " + word.getKey());
                }
            }
        }
        assertThat(found).isEmpty();
    }
}
