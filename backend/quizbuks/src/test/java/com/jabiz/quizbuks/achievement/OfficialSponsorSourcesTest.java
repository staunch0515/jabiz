package com.jabiz.quizbuks.achievement;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

/**
 * One source for who the official Sponsor is and for its picture (the requester, 2026-12-15: 「如果那两个页面的 logo 不是
 * 来自一个地方，说明你的设计有问题」; one-source-audit §1.4): processes and templates compare the official Sponsor's id
 * one way, and no template flags it for the pages to draw differently. Fails when one does it another way again.
 */
class OfficialSponsorSourcesTest {

    private static final Path QUERIES = Path.of("src/main/resources/queries/qb");
    /** The computed audience conditions' calculations, pasted into the templates at build time. */
    private static final Path AUDIENCE = Path.of("src/main/resources/audience");
    private static final Path JAVA = Path.of("src/main/java/com/jabiz/quizbuks");
    private static final String KEY = "'qb.achievement.official-owner'";
    /** How a template reads a parameter's value as an id. */
    private static final Pattern READ = Pattern.compile(
        "(lower\\()?nullif\\(trim\\(CAST\\(\\w+\\.\\{\\{SysParam\\.value}} AS text\\)\\), ''\\)");

    @Test
    void theIdsCompareTrimmedAndInLowerCase() {
        assertThat(OfficialSponsor.id("  0190F1A2-AAAA-7BBB-8CCC-DDDDEEEEFFFF "))
            .isEqualTo("0190f1a2-aaaa-7bbb-8ccc-ddddeeeeffff");
        assertThat(OfficialSponsor.id("   ")).isNull();
        assertThat(OfficialSponsor.id(null)).isNull();
        assertThat(OfficialSponsor.is(" ABC ", "abc")).isTrue();
        assertThat(OfficialSponsor.is("abc", "ABD")).isFalse();
        assertThat(OfficialSponsor.is(null, null)).isFalse();
        assertThat(OfficialSponsor.is("", "")).isFalse();
    }

    @Test
    void everyTemplateReadsTheOfficialSponsorOneWay() throws IOException {
        List<String> found = new ArrayList<>();
        List<String> other = new ArrayList<>();
        for (Path file : templates()) {
            String text = Files.readString(file);
            if (!text.contains(KEY)) {
                continue;
            }
            found.add(file.getFileName().toString());
            Matcher read = READ.matcher(text);
            while (read.find()) {
                if (read.group(1) == null) {
                    other.add(Path.of("src/main/resources").relativize(file) + ": " + read.group());
                }
            }
        }
        assertThat(found).hasSizeGreaterThan(6);
        assertThat(other).as("read as lower(nullif(trim(…), '')), the way OfficialSponsor.id does").isEmpty();
    }

    @Test
    void noTemplateTellsThePagesToDrawTheOfficialSponsorAnotherWay() throws IOException {
        // The official Sponsor's picture is its avatar, as any Sponsor's (the requester, 2026-12-15: 「作为发起方用的
        // 使用圆形」); only what the platform owns (ownerKind PLATFORM) is its mark. Q126's flags that had the pages draw
        // the mark for the official Sponsor are gone and stay gone.
        List<String> flagged = new ArrayList<>();
        for (Path file : templates()) {
            if (Pattern.compile("\\bofficial(Publisher|Owner)\\b").matcher(Files.readString(file)).find()) {
                flagged.add(Path.of("src/main/resources").relativize(file).toString());
            }
        }
        assertThat(flagged).isEmpty();
    }

    @Test
    void everyProcessComparesTheOfficialSponsorThroughOneClass() throws IOException {
        // Where the parameter is only declared, proposed or loaded for a template; the rest compare through
        // OfficialSponsor (one-source-audit §1.4: trim only, equals, equalsIgnoreCase, each in its own place).
        Set<String> onlyLoading = Set.of("QbParams.java", "SetupConfig.java", "QbFirstLaunch.java",
            "QbFirstLaunchProcesses.java", "ScholarGate.java", "AchievementConfig.java", "QbAchievements.java");
        List<String> missing = new ArrayList<>();
        try (Stream<Path> files = Files.walk(JAVA)) {
            for (Path file : files.filter(path -> path.toString().endsWith(".java")).toList()) {
                String text = Files.readString(file);
                String name = file.getFileName().toString();
                if (text.contains("ACHIEVEMENT_OFFICIAL_OWNER") && !onlyLoading.contains(name)
                    && !name.equals("OfficialSponsor.java") && !text.contains("OfficialSponsor.")) {
                    missing.add(name);
                }
            }
        }
        assertThat(missing).isEmpty();
    }

    private static List<Path> templates() throws IOException {
        try (Stream<Path> files = Stream.concat(Files.walk(QUERIES), Files.walk(AUDIENCE))) {
            return files.filter(path -> path.toString().endsWith(".sql")).sorted().toList();
        }
    }

    private static String header(String template) {
        int end = template.indexOf("---*/");
        return end < 0 ? "" : template.substring(0, end);
    }
}
