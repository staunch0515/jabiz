package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.asset.AssetProcesses;
import com.jabiz.quizbuks.fee.DistributionPrices;
import com.jabiz.quizbuks.publishing.VideoPublications;
import com.jabiz.runtime.test.TestTokens;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;

import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Q127 package B: the statements of a video publication's submission that freezes its exposure fee, and its locks. The
 * submissions of quizzes are counted where they were ({@link SubmitStatementBudgetIT},
 * {@link ExposureSubmitStatementBudgetIT}): their numbers did not change with this package.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.MOCK, properties = "it.sql-log.enabled=true")
class VideoSubmitStatementBudgetIT extends ExposureFeeItSupport {

    /** A video, no audience rule, 100 takers planned (prepaid), approved at once: measured, then fixed here on purpose. */
    static final int SUBMIT_VIDEO = 42;

    String draft(String sponsor) {
        String token = sponsorToken(sponsor);
        String assetId = (String) run(AssetProcesses.SAVE, token, body("kind", "VIDEO_LINK", "name", "Clip",
            "language", "en", "url", "https://www.bilibili.com/video/BV1GJ411x7h7", "durationSec", 95)).get("assetId");
        Map<String, Object> input = new LinkedHashMap<>();
        input.put("assetId", assetId);
        input.put("titles", Map.of("en", "How we roast"));
        input.put("viewsPlanned", 100);
        return (String) run(VideoPublications.SAVE, token, input).get("publicationId");
    }

    @Test
    void theStatementsOfAVideoSubmissionThatFreezesItsExposureFee() {
        autoApprove(true);
        String sponsor = reviewedSponsor("q127b-budget");
        run(DistributionPrices.SET, TestTokens.bearer(tokens, "q127b-budget-hq", QbPermissions.FEE_MANAGE),
            body("operatorId", String.valueOf(query("SELECT operator_id FROM qb_sponsor_operator WHERE user_id = ?",
                sponsor).getFirst().get("operator_id")), "rate", "0.05", "unitFloor", "3", "unitCeiling", "20",
                "minimumDeposit", 500, "reason", "Q127"));
        grant(sponsor, 100_000, clock.instant().plus(Duration.ofDays(90)));
        counted(sponsor, draft(sponsor));
        List<String> statements = counted(sponsor, draft(sponsor));
        List<String> locks = SqlStatementLog.locks();
        System.out.println("[statement-budget] video submission: " + statements.size() + "\n" + listing(statements));
        System.out.println("[statement-budget] locks: " + locks);
        // The order of any submission, without a quiz's lock (it has none): the publication, then the sponsor's
        // wallet. It goes on at once, so the step that charges what was set aside takes the wallet's lock again (held
        // already), as a quiz's that goes on at its submission does; then the sub-process that sets the purchase takes
        // the publication's (held already: no wait).
        assertThat(locks).hasSize(4);
        assertThat(locks.get(0)).startsWith("qb.pub:");
        assertThat(locks.get(1)).isEqualTo("qb.wallet:SPONSOR:" + sponsor);
        assertThat(locks.get(2)).isEqualTo(locks.get(1));
        assertThat(locks.get(3)).isEqualTo(locks.get(0));
        assertThat(statements).as("video submission:\n" + listing(statements)).hasSize(SUBMIT_VIDEO);
    }

    List<String> counted(String sponsor, String publicationId) {
        SqlStatementLog.clear();
        assertThat(submit(sponsorToken(sponsor), publicationId)).containsEntry("status", "LIVE");
        List<List<String>> own = SqlStatementLog.transactions().stream()
            .filter(t -> t.stream().anyMatch(sql -> sql.startsWith("INSERT INTO op_process ("))).toList();
        assertThat(own).as("one transaction").hasSize(1);
        return own.getFirst();
    }

    private static String listing(List<String> statements) {
        return IntStream.range(0, statements.size())
            .mapToObj(i -> String.format("%3d  %s", i + 1, statements.get(i).replaceAll("\\s+", " ")))
            .collect(Collectors.joining("\n"));
    }
}
