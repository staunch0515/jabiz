package com.jabiz.quizbuks.publishing;

import com.jabiz.entity.Violation;
import com.jabiz.quizbuks.content.ContentCodes;
import com.jabiz.quizbuks.content.QbContent;
import com.jabiz.quizbuks.content.QuizSnapshot;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.groups.Tuple.tuple;

class PublicationReadinessTest {

    private static final Instant NOW = Instant.parse("2026-10-11T00:00:00Z");
    private static final UUID VERSION = UUID.fromString("0190a000-0000-7000-8000-0000000000aa");

    /** A complete quiz of full score 5: two questions worth 2 and 3. */
    private static QuizSnapshot quiz() {
        return new QuizSnapshot("Capitals", null, null, 300, false, List.of(), List.of(
            new QuizSnapshot.Question(1, "France?", null, 2, List.of(new QuizSnapshot.Option(1, "Paris", null, true),
                new QuizSnapshot.Option(2, "Lyon", null, false))),
            new QuizSnapshot.Question(2, "Japan?", null, 3, List.of(new QuizSnapshot.Option(1, "Tokyo", null, true),
                new QuizSnapshot.Option(2, "Osaka", null, false)))));
    }

    private static PublicationReadiness.Draft ready() {
        return new PublicationReadiness.Draft(VERSION, "Autumn quiz", "GLOBAL", NOW.plus(Duration.ofDays(1)),
            NOW.plus(Duration.ofDays(8)), 300, 3, BigDecimal.valueOf(10_000), 50);
    }

    private static List<TierCoverage.Tier> tiers() {
        return List.of(new TierCoverage.Tier(0, 2, BigDecimal.ZERO), new TierCoverage.Tier(3, 4, BigDecimal.TEN),
            new TierCoverage.Tier(5, 5, BigDecimal.valueOf(100)));
    }

    @Test
    void aCompletePublicationIsReady() {
        assertThat(PublicationReadiness.check(ready(), tiers(), quiz(), NOW)).isEmpty();
        // The start may lie in the past (question Q4-7): it goes live at once.
        PublicationReadiness.Draft started = new PublicationReadiness.Draft(VERSION, "Now", "JP,ASIA",
            NOW.minus(Duration.ofDays(1)), NOW.plusSeconds(1), 30, 0, null, null);
        assertThat(PublicationReadiness.check(started, tiers(), quiz(), NOW)).isEmpty();
    }

    /** Q25: an invited publication's list replaces its regions. */
    @Test
    void anInvitedDraftNeedsNoRegions() {
        PublicationReadiness.Draft invited = new PublicationReadiness.Draft(VERSION, "Invited", null,
            NOW.plus(Duration.ofDays(1)), NOW.plus(Duration.ofDays(8)), 300, 3, BigDecimal.valueOf(10_000), 50,
            RewardMethod.PLATFORM, null, Audience.INVITED);
        assertThat(invited.invited()).isTrue();
        assertThat(PublicationReadiness.check(invited, tiers(), quiz(), NOW)).isEmpty();
        PublicationReadiness.Draft open = new PublicationReadiness.Draft(VERSION, "Open", null,
            NOW.plus(Duration.ofDays(1)), NOW.plus(Duration.ofDays(8)), 300, 3, BigDecimal.valueOf(10_000), 50,
            RewardMethod.PLATFORM, null, Audience.PUBLIC);
        assertThat(PublicationReadiness.check(open, tiers(), quiz(), NOW))
            .extracting(Violation::field, Violation::ruleCode)
            .containsExactly(tuple("regions", PublishingCodes.FIELD_REQUIRED));
    }

    @Test
    void aDraftWithOnlyANameReportsEveryProblemAtOnce() {
        PublicationReadiness.Draft empty = new PublicationReadiness.Draft(null, "Only a name", null, null, null,
            null, null, null, null);
        assertThat(PublicationReadiness.check(empty, List.of(), null, NOW))
            .extracting(Violation::field, Violation::ruleCode).containsExactly(
                tuple("versionId", PublishingCodes.NO_VERSION),
                tuple("regions", PublishingCodes.FIELD_REQUIRED),
                tuple("startAt", PublishingCodes.FIELD_REQUIRED),
                tuple("endAt", PublishingCodes.FIELD_REQUIRED),
                tuple("timeLimitSec", PublishingCodes.FIELD_REQUIRED),
                tuple("passScore", PublishingCodes.FIELD_REQUIRED),
                tuple("tiers", PublishingCodes.TIER_NO_REWARD));
    }

    @Test
    void timesPassMarkBudgetAndTiers() {
        PublicationReadiness.Draft bad = new PublicationReadiness.Draft(VERSION, "Bad", "GLOBAL",
            NOW.minus(Duration.ofDays(400)), NOW, 10, 6, BigDecimal.valueOf(50), 1);
        assertThat(PublicationReadiness.check(bad, tiers(), quiz(), NOW))
            .extracting(Violation::field, Violation::ruleCode).containsExactly(
                tuple("endAt", PublishingCodes.END_PASSED),
                tuple("endAt", PublishingCodes.TOO_LONG),
                tuple("timeLimitSec", PublishingCodes.TIME_LIMIT_RANGE),
                tuple("passScore", PublishingCodes.PASS_SCORE_RANGE),
                tuple("budgetCap", PublishingCodes.BUDGET_BELOW_MAX_REWARD));
        PublicationReadiness.Draft backwards = new PublicationReadiness.Draft(VERSION, "Backwards", "GLOBAL",
            NOW.plus(Duration.ofDays(3)), NOW.plus(Duration.ofDays(2)), 60, 0, null, null);
        assertThat(PublicationReadiness.check(backwards, tiers(), quiz(), NOW)).extracting(Violation::ruleCode)
            .containsExactly(PublishingCodes.TIME_ORDER);
        // Tiers are checked against the version's full score.
        assertThat(PublicationReadiness.check(ready(), List.of(new TierCoverage.Tier(0, 4, BigDecimal.ONE)), quiz(),
            NOW)).extracting(Violation::ruleCode).containsExactly(PublishingCodes.TIER_NOT_TO_FULL);
        // Exactly 366 days is allowed.
        PublicationReadiness.Draft year = new PublicationReadiness.Draft(VERSION, "Year", "GLOBAL", NOW,
            NOW.plus(PublishingLimits.MAX_RUNNING), 60, 0, null, null);
        assertThat(PublicationReadiness.check(year, tiers(), quiz(), NOW)).isEmpty();
    }

    @Test
    void theVersionIsCheckedAgainOnItsSnapshot() {
        QuizSnapshot incomplete = new QuizSnapshot("Old", null, null, 300, false, List.of(), List.of(
            new QuizSnapshot.Question(1, "One option?", null, 5, List.of(
                new QuizSnapshot.Option(1, "Only", null, true)))));
        assertThat(PublicationReadiness.check(ready(), tiers(), incomplete, NOW))
            .extracting(Violation::field, Violation::ruleCode)
            .containsExactly(tuple("version.questions[0].options", ContentCodes.OPTION_COUNT));
    }

    /** A survey of two questions: full score 2. */
    private static QuizSnapshot survey() {
        return new QuizSnapshot("Habits", null, null, 300, false, List.of(), List.of(
            new QuizSnapshot.Question(1, "Often?", null, 1, List.of(new QuizSnapshot.Option(1, "Yes", null, false),
                new QuizSnapshot.Option(2, "No", null, false)), QbContent.SINGLE),
            new QuizSnapshot.Question(2, "Which?", null, 1, List.of(new QuizSnapshot.Option(1, "Tea", null, false),
                new QuizSnapshot.Option(2, "Coffee", null, false)), QbContent.MULTIPLE)), true);
    }

    private static PublicationReadiness.Draft surveyDraft(int passScore) {
        return new PublicationReadiness.Draft(VERSION, "Habits", "GLOBAL", NOW.plus(Duration.ofDays(1)),
            NOW.plus(Duration.ofDays(8)), 300, passScore, BigDecimal.valueOf(10_000), 50);
    }

    @Test
    void aSurveyPaysOneRewardForACompleteResponseOnly() {
        List<TierCoverage.Tier> one = List.of(new TierCoverage.Tier(0, 1, BigDecimal.ZERO),
            new TierCoverage.Tier(2, 2, BigDecimal.valueOf(50)));
        assertThat(PublicationReadiness.check(surveyDraft(2), one, survey(), NOW)).isEmpty();
        assertThat(PublicationReadiness.check(surveyDraft(1), one, survey(), NOW))
            .extracting(Violation::field, Violation::ruleCode)
            .containsExactly(tuple("passScore", PublishingCodes.SURVEY_PASS_SCORE));
        List<TierCoverage.Tier> partial = List.of(new TierCoverage.Tier(0, 0, BigDecimal.ZERO),
            new TierCoverage.Tier(1, 1, BigDecimal.TEN), new TierCoverage.Tier(2, 2, BigDecimal.valueOf(50)));
        assertThat(PublicationReadiness.check(surveyDraft(2), partial, survey(), NOW))
            .extracting(Violation::field, Violation::ruleCode)
            .containsExactly(tuple("tiers[1].reward", PublishingCodes.SURVEY_TIERS));
        List<TierCoverage.Tier> wide = List.of(new TierCoverage.Tier(0, 0, BigDecimal.ZERO),
            new TierCoverage.Tier(1, 2, BigDecimal.valueOf(50)));
        assertThat(PublicationReadiness.check(surveyDraft(2), wide, survey(), NOW))
            .extracting(Violation::field, Violation::ruleCode)
            .containsExactly(tuple("tiers[1].reward", PublishingCodes.SURVEY_TIERS));
        // A scored quiz may still reward any tier.
        assertThat(PublicationReadiness.check(ready(), tiers(), quiz(), NOW)).isEmpty();
    }

    @Test
    void aTierAboveTheHighestRewardAllowedIsAProblemOfThatTier() {
        // Q28: the parameter qb.reward.max-per-attempt; the top tier pays 100.
        assertThat(PublicationReadiness.check(ready(), tiers(), quiz(), NOW, BigDecimal.valueOf(50))).singleElement()
            .satisfies(problem -> {
                assertThat(problem.ruleCode()).isEqualTo(PublishingCodes.REWARD_ABOVE_MAX);
                assertThat(problem.field()).isEqualTo("tiers[2].reward");
                assertThat(problem.params()).containsEntry("tier", 3).containsEntry("max", BigDecimal.valueOf(50));
            });
        assertThat(PublicationReadiness.check(ready(), tiers(), quiz(), NOW, BigDecimal.valueOf(100))).isEmpty();
        // No cap: zero, or none given.
        assertThat(PublicationReadiness.check(ready(), tiers(), quiz(), NOW, BigDecimal.ZERO)).isEmpty();
        assertThat(PublicationReadiness.check(ready(), tiers(), quiz(), NOW, null)).isEmpty();
    }

    @Test
    void aPrizeAtTheSponsorsPlaceIsDescribed() {
        // Q22: OFFLINE_REDEEM needs the description; the other methods never do.
        PublicationReadiness.Draft base = ready();
        PublicationReadiness.Draft prize = new PublicationReadiness.Draft(base.versionId(), base.name(),
            base.regions(), base.startAt(), base.endAt(), base.timeLimitSec(), base.passScore(), base.budgetCap(),
            base.maxWinners(), RewardMethod.OFFLINE_REDEEM, "  ");
        assertThat(PublicationReadiness.check(prize, tiers(), quiz(), NOW))
            .extracting(Violation::field, Violation::ruleCode)
            .containsExactly(tuple("redeemDescription", PublishingCodes.FIELD_REQUIRED),
                tuple("prizeName", PublishingCodes.FIELD_REQUIRED));
        PublicationReadiness.Draft described = new PublicationReadiness.Draft(base.versionId(), base.name(),
            base.regions(), base.startAt(), base.endAt(), base.timeLimitSec(), base.passScore(), base.budgetCap(),
            base.maxWinners(), RewardMethod.OFFLINE_REDEEM, "A coffee at the counter, 9-18h");
        assertThat(PublicationReadiness.check(described, tiers(), quiz(), NOW)).isEmpty();
        PublicationReadiness.Draft cash = new PublicationReadiness.Draft(base.versionId(), base.name(),
            base.regions(), base.startAt(), base.endAt(), base.timeLimitSec(), base.passScore(), base.budgetCap(),
            base.maxWinners(), RewardMethod.SPONSOR_CASH, null);
        assertThat(PublicationReadiness.check(cash, tiers(), quiz(), NOW)).isEmpty();
        assertThat(base.rewardMethod()).isEqualTo(RewardMethod.PLATFORM);
    }

    @Test
    void aPrizeHasAName() {
        // Q123e: a prize at the Sponsor's place or a digital one is shown by its name; a draft written before the
        // field takes it from the description's first sentence, as a save does.
        PublicationReadiness.Draft base = ready();
        PublicationReadiness.Draft unnamed = new PublicationReadiness.Draft(base.versionId(), base.name(),
            base.regions(), base.startAt(), base.endAt(), base.timeLimitSec(), base.passScore(), base.budgetCap(),
            base.maxWinners(), RewardMethod.OFFLINE_REDEEM, "A coffee. At the counter, 9-18h", Audience.PUBLIC, null,
            null, false, null, null, null, Map.of(), " ");
        assertThat(PublicationReadiness.check(unnamed, tiers(), quiz(), NOW))
            .extracting(Violation::field, Violation::ruleCode)
            .containsExactly(tuple("prizeName", PublishingCodes.FIELD_REQUIRED));
        PublicationReadiness.Draft before = new PublicationReadiness.Draft(base.versionId(), base.name(),
            base.regions(), base.startAt(), base.endAt(), base.timeLimitSec(), base.passScore(), base.budgetCap(),
            base.maxWinners(), RewardMethod.OFFLINE_REDEEM, "A coffee. At the counter, 9-18h", Audience.PUBLIC, null,
            null, false, null, null, null, Map.of());
        assertThat(before.prizeName()).isEqualTo("A coffee");
        assertThat(PublicationReadiness.check(before, tiers(), quiz(), NOW)).isEmpty();
        // The other methods have no prize to name.
        PublicationReadiness.Draft cash = new PublicationReadiness.Draft(base.versionId(), base.name(),
            base.regions(), base.startAt(), base.endAt(), base.timeLimitSec(), base.passScore(), base.budgetCap(),
            base.maxWinners(), RewardMethod.SPONSOR_CASH, null, Audience.PUBLIC, null, null, false, null, null, null,
            Map.of(), null);
        assertThat(PublicationReadiness.check(cash, tiers(), quiz(), NOW)).isEmpty();
    }

    /** Q81: three questions of one point each, full score 3. */
    private static QuizSnapshot equalPoints() {
        return new QuizSnapshot("Capitals", null, null, 300, false, List.of(), List.of(
            new QuizSnapshot.Question(1, "France?", null, 1, List.of(new QuizSnapshot.Option(1, "Paris", null, true),
                new QuizSnapshot.Option(2, "Lyon", null, false))),
            new QuizSnapshot.Question(2, "Japan?", null, 1, List.of(new QuizSnapshot.Option(1, "Tokyo", null, true),
                new QuizSnapshot.Option(2, "Osaka", null, false))),
            new QuizSnapshot.Question(3, "Italy?", null, 1, List.of(new QuizSnapshot.Option(1, "Rome", null, true),
                new QuizSnapshot.Option(2, "Milan", null, false)))));
    }

    private static PublicationReadiness.Draft picking(Integer pickCount, int passScore) {
        return new PublicationReadiness.Draft(VERSION, "Pick", "GLOBAL", NOW.plus(Duration.ofDays(1)),
            NOW.plus(Duration.ofDays(8)), 300, passScore, BigDecimal.valueOf(10_000), 50, RewardMethod.PLATFORM, null,
            Audience.PUBLIC, null, null, false, null, pickCount);
    }

    /** Q81 (D-Q81-1, D-Q81-2): a pick of equal-point questions sets the full score; the pass mark and tiers follow. */
    @Test
    void aPickSetsTheFullScoreToKTimesThePoints() {
        assertThat(PublicationReadiness.fullScore(equalPoints(), 2)).isEqualTo(2);
        assertThat(PublicationReadiness.fullScore(equalPoints(), null)).isEqualTo(3);
        assertThat(PublicationReadiness.commonPoints(equalPoints())).isEqualTo(1);
        assertThat(PublicationReadiness.commonPoints(quiz())).isNull();
        List<TierCoverage.Tier> tiers = List.of(new TierCoverage.Tier(0, 1, BigDecimal.ZERO),
            new TierCoverage.Tier(2, 2, BigDecimal.TEN));
        assertThat(PublicationReadiness.check(picking(2, 2), tiers, equalPoints(), NOW)).isEmpty();
        // Over the version's full score the pass mark and the top tier are too high.
        assertThat(PublicationReadiness.check(picking(2, 3), tiers(), equalPoints(), NOW))
            .extracting(Violation::ruleCode).containsExactly(PublishingCodes.PASS_SCORE_RANGE,
                PublishingCodes.TIER_NOT_TO_FULL);
    }

    @Test
    void aPickNeedsEqualPointsAndIsLessThanEveryQuestion() {
        assertThat(PublicationReadiness.check(picking(3, 2), List.of(new TierCoverage.Tier(0, 2, BigDecimal.ZERO)),
            equalPoints(), NOW)).extracting(Violation::field, Violation::ruleCode)
            .contains(tuple("pickCount", PublishingCodes.PICK_RANGE));
        assertThat(PublicationReadiness.pickProblems(0, equalPoints())).extracting(Violation::ruleCode)
            .containsExactly(PublishingCodes.PICK_RANGE);
        // Unequal points: the pick is refused and the full score stays the version's (5).
        assertThat(PublicationReadiness.pickProblems(1, quiz())).extracting(Violation::ruleCode)
            .containsExactly(PublishingCodes.PICK_UNEQUAL_POINTS);
        assertThat(PublicationReadiness.fullScore(quiz(), 1)).isEqualTo(5);
        assertThat(PublicationReadiness.pickProblems(1, survey())).extracting(Violation::ruleCode)
            .containsExactly(PublishingCodes.PICK_SURVEY);
        assertThat(PublicationReadiness.pickProblems(null, quiz())).isEmpty();
        assertThat(PublicationReadiness.pickProblems(1, null)).isEmpty();
    }

    /** F-S7: the version of {@link #equalPoints()} with each question's difficulty (null: none). */
    private static QuizSnapshot graded(String... levels) {
        List<QuizSnapshot.Question> questions = new java.util.ArrayList<>();
        for (QuizSnapshot.Question q : equalPoints().questions()) {
            questions.add(new QuizSnapshot.Question(q.no(), q.stem(), q.image(), q.points(), q.options(), null,
                levels[q.no() - 1]));
        }
        return new QuizSnapshot("Graded", null, null, 300, false, List.of(), questions);
    }

    /** F-S7 (§2): a draw by difficulty needs every question to have one and each level enough questions. */
    @Test
    void aDrawByDifficultyNeedsEnoughOfEachLevelAndEveryQuestionGraded() {
        QuizSnapshot version = graded("EASY", "EASY", "HARD");
        assertThat(PublicationReadiness.difficultyProblems(Map.of("EASY", 1, "HARD", 1), version)).isEmpty();
        assertThat(PublicationReadiness.difficultyProblems(Map.of("HARD", 2), version))
            .extracting(Violation::field, Violation::ruleCode)
            .containsExactly(tuple("pickByDifficulty.HARD", PublishingCodes.PICK_DIFFICULTY_SHORT));
        assertThat(PublicationReadiness.difficultyProblems(Map.of("EASY", 1), graded("EASY", null, "HARD")))
            .extracting(Violation::ruleCode).containsExactly(PublishingCodes.PICK_DIFFICULTY_UNSET);
        assertThat(PublicationReadiness.difficultyProblems(Map.of("TRICKY", 1), version))
            .extracting(Violation::ruleCode).containsExactly(PublishingCodes.PICK_DIFFICULTY_INVALID);
        assertThat(PublicationReadiness.difficultyProblems(Map.of("EASY", -1), version))
            .extracting(Violation::ruleCode).containsExactly(PublishingCodes.PICK_DIFFICULTY_INVALID);
        assertThat(PublicationReadiness.difficultyProblems(Map.of("EASY", 1), survey()))
            .extracting(Violation::ruleCode).containsExactly(PublishingCodes.PICK_SURVEY);
        assertThat(PublicationReadiness.difficultyProblems(Map.of(), version)).isEmpty();
        // In the whole check, with the pick's count their sum; the full score is k times the points.
        PublicationReadiness.Draft draft = new PublicationReadiness.Draft(VERSION, "Graded", "GLOBAL",
            NOW.plus(Duration.ofDays(1)), NOW.plus(Duration.ofDays(8)), 300, 2, BigDecimal.valueOf(10_000), 50,
            RewardMethod.PLATFORM, null, Audience.PUBLIC, null, null, false, null, 2, null,
            Map.of("EASY", 1, "HARD", 1));
        List<TierCoverage.Tier> tiers = List.of(new TierCoverage.Tier(0, 1, BigDecimal.ZERO),
            new TierCoverage.Tier(2, 2, BigDecimal.TEN));
        assertThat(PublicationReadiness.check(draft, tiers, version, NOW)).isEmpty();
        assertThat(PublicationReadiness.check(draft, tiers, graded("EASY", "EASY", null), NOW))
            .extracting(Violation::ruleCode).contains(PublishingCodes.PICK_DIFFICULTY_UNSET);
    }

    /** F-S6: a version larger than one attempt holds must be drawn from, and no pick is larger than one attempt. */
    @Test
    void aBankLargerThanOneAttemptMustBeDrawnFrom() {
        int most = com.jabiz.quizbuks.play.PlayLimits.MAX_PER_ATTEMPT_TECH;
        List<QuizSnapshot.Question> questions = new java.util.ArrayList<>();
        for (int q = 1; q <= most + 50; q++) {
            questions.add(new QuizSnapshot.Question(q, "Q" + q + "?", null, 1, List.of(
                new QuizSnapshot.Option(1, "Yes", null, true), new QuizSnapshot.Option(2, "No", null, false))));
        }
        QuizSnapshot bank = new QuizSnapshot("Bank", null, null, 300, false, List.of(), questions);
        assertThat(PublicationReadiness.pickProblems(null, bank)).extracting(Violation::ruleCode)
            .containsExactly(PublishingCodes.PICK_REQUIRED);
        assertThat(PublicationReadiness.pickProblems(most + 1, bank)).extracting(Violation::ruleCode)
            .containsExactly(PublishingCodes.PICK_TOO_MANY);
        assertThat(PublicationReadiness.pickProblems(most, bank)).isEmpty();
        assertThat(PublicationReadiness.pickProblems(most + 50, bank)).extracting(Violation::ruleCode)
            .containsExactly(PublishingCodes.PICK_RANGE);
        // Up to one attempt's worth, asking all of them stays possible.
        assertThat(PublicationReadiness.pickProblems(null, equalPoints())).isEmpty();
    }
}
