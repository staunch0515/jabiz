package com.jabiz.quizbuks.console;

import com.jabiz.console.ConsoleSource;
import com.jabiz.console.ConsoleView;
import com.jabiz.quizbuks.page.QbSponsorProducts;
import com.jabiz.quizbuks.reward.DigitalPrizeStatus;
import com.jabiz.quizbuks.reward.RedemptionStatus;
import com.jabiz.quizbuks.sharedvideo.QbSharedVideos;
import com.jabiz.quizbuks.verification.QbVerifications;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * The second batch of admin pages described for OneDesk (plan Q117a; see {@link QbConsole}): content, rewards and the
 * operators as headquarters sees them. A quiz's draft and versions, an operator's members and sponsors, and adding a
 * region exception to a publication need pickers or previews: those stay on the old pages, which each description
 * names.
 */
@Configuration
class QbConsoleContent {

    static final String REWARDS_GROUP = "rewards";
    static final String OPERATORS_GROUP = "operators";

    private static final String ADMIN = "/admin";

    @Bean
    ConsoleView qbConsoleQuizzes() {
        return ConsoleView.list("qb.quizzes", page -> page
            .group(QbConsole.CONTENT).order(20)
            .legacy(ADMIN + "/qb/quizzes")
            .source("qb.admin.quizzes"));
    }

    @Bean
    ConsoleView qbConsolePublications() {
        return ConsoleView.list("qb.publications", page -> page
            .group(QbConsole.CONTENT).order(30)
            .legacy(ADMIN + "/qb/publications")
            .source("qb.admin.publications")
            .opens("qb.publication-review", "publicationId"));
    }

    @Bean
    ConsoleView qbConsoleSponsorPages() {
        return ConsoleView.list("qb.sponsor-pages", page -> page
            .group(QbConsole.CONTENT).order(40)
            .legacy(ADMIN + "/qb/sponsor-pages")
            .source("qb.admin.sponsor-pages")
            .opens("qb.sponsor-page-review", "userId"));
    }

    @Bean
    ConsoleView qbConsoleSponsorProducts() {
        // Headquarters' and an operator's own takedowns are different processes; each caller sees the one it may run.
        return ConsoleView.list("qb.sponsor-products", page -> page
            .group(QbConsole.CONTENT).order(50)
            .legacy(ADMIN + "/qb/sponsor-products")
            .source("qb.admin.sponsor-products")
            .rowAction("QB_PRODUCT_TAKEDOWN", action -> action.input("productId", "productId")
                .when("status", QbSponsorProducts.LISTED, QbSponsorProducts.UNLISTED))
            .rowAction("QB_PRODUCT_RESTORE", action -> action.input("productId", "productId")
                .when("status", QbSponsorProducts.TAKEN_DOWN))
            .rowAction("QB_OPERATOR_PRODUCT_TAKEDOWN", action -> action.input("productId", "productId")
                .when("status", QbSponsorProducts.LISTED, QbSponsorProducts.UNLISTED))
            .rowAction("QB_OPERATOR_PRODUCT_RESTORE", action -> action.input("productId", "productId")
                .when("status", QbSponsorProducts.TAKEN_DOWN)));
    }

    @Bean
    ConsoleView qbConsoleSharedVideos() {
        return ConsoleView.list("qb.shared-videos", page -> page
            .group(QbConsole.CONTENT).order(60)
            .legacy(ADMIN + "/qb/shared-videos")
            .source("qb.admin.shared-videos")
            .opens("qb.shared-video", "sharedVideoId"));
    }

    @Bean
    ConsoleView qbConsoleSharedVideo() {
        return ConsoleView.detail("qb.shared-video", page -> page
            .group(QbConsole.CONTENT).order(61)
            .legacy(ADMIN + "/qb/shared-videos/{sharedVideoId}")
            .key("sharedVideoId")
            .summary("qb.admin.shared-videos")
            .section("uses", "qb.admin.shared-video-uses")
            .action("QB_SHARED_VIDEO_TAKEDOWN", action -> action.input("sharedVideoId", "sharedVideoId")
                .when("status", QbSharedVideos.APPROVED, QbSharedVideos.WITHDRAWN))
            .approval("approvalRequestId"));
    }

    @Bean
    ConsoleView qbConsoleSponsorVerifications() {
        return ConsoleView.list("qb.sponsor-verifications", page -> page
            .group(QbConsoleReviews.REVIEWS_GROUP).order(50)
            .legacy(ADMIN + "/qb/sponsor-verifications")
            .source("qb.admin.sponsor-verifications")
            .opens("qb.sponsor-verification", "verificationId"));
    }

    @Bean
    ConsoleView qbConsoleSponsorVerification() {
        return ConsoleView.detail("qb.sponsor-verification", page -> page
            .group(QbConsoleReviews.REVIEWS_GROUP).order(51)
            .legacy(ADMIN + "/qb/sponsor-verifications/{verificationId}")
            .key("verificationId")
            .summary("qb.admin.sponsor-verifications")
            .action("QB_SPONSOR_VERIFICATION_REVOKE", action -> action.input("sponsorId", "sponsorId")
                .when("status", QbVerifications.APPROVED))
            .approval("approvalRequestId"));
    }

    @Bean
    ConsoleView qbConsoleBlocks() {
        return ConsoleView.list("qb.blocks", page -> page
            .group(QbConsoleReviews.USERS_GROUP).order(30)
            .legacy(ADMIN + "/qb/blocks")
            .tab("kinds", ConsoleSource.template("qb.admin.blocks"))
            .tab("sponsors", ConsoleSource.template("qb.admin.blocked-sponsors")));
    }

    @Bean
    ConsoleView qbConsoleExposure() {
        return ConsoleView.list("qb.exposure", page -> page
            .group(QbConsoleReviews.USERS_GROUP).order(40)
            .legacy(ADMIN + "/qb/exposure")
            .source("qb.admin.exposure-suspicious"));
    }

    /** Q127 F: the Takers who watched many exposure videos on one day (headquarters and the operators, scoped). */
    @Bean
    ConsoleView qbConsoleVideoViews() {
        return ConsoleView.list("qb.video-views", page -> page
            .group(QbConsoleReviews.USERS_GROUP).order(41)
            .legacy(ADMIN + "/qb/exposure")
            .source("qb.admin.video-view-suspicious"));
    }

    @Bean
    ConsoleView qbConsoleCashRewards() {
        return ConsoleView.list("qb.cash-rewards", page -> page
            .group(REWARDS_GROUP).order(10)
            .legacy(ADMIN + "/qb/cash-rewards")
            .source("qb.admin.cash-rewards"));
    }

    @Bean
    ConsoleView qbConsoleRedemptions() {
        return ConsoleView.list("qb.redemptions", page -> page
            .group(REWARDS_GROUP).order(20)
            .legacy(ADMIN + "/qb/redemptions")
            .source("qb.admin.redemptions")
            .rowAction("QB_REDEMPTION_VOID", action -> action.input("redemptionId", "redemptionId")
                .when("status", RedemptionStatus.DUE, RedemptionStatus.CLAIMED)));
    }

    @Bean
    ConsoleView qbConsoleDigitalPrizes() {
        // Only a disputed prize may be resolved otherwise than void; the process checks which resolution it may take.
        return ConsoleView.list("qb.digital-prizes", page -> page
            .group(REWARDS_GROUP).order(30)
            .legacy(ADMIN + "/qb/digital-prizes")
            .source("qb.admin.digital-prizes")
            .rowAction("QB_DIGITAL_PRIZE_RESOLVE", action -> action.input("digitalPrizeId", "digitalPrizeId")
                .when("status", DigitalPrizeStatus.DISPUTED, DigitalPrizeStatus.DUE, DigitalPrizeStatus.DELIVERED,
                    DigitalPrizeStatus.OVERDUE)));
    }

    @Bean
    ConsoleView qbConsoleReferrals() {
        return ConsoleView.list("qb.referrals", page -> page
            .group(REWARDS_GROUP).order(40)
            .legacy(ADMIN + "/qb/referrals")
            .source("qb.admin.referrals"));
    }

    @Bean
    ConsoleView qbConsoleOperators() {
        // An operator's members, plan and sponsors are picked from lists: its page stays on the old admin.
        return ConsoleView.list("qb.operators", page -> page
            .group(OPERATORS_GROUP).order(10)
            .legacy(ADMIN + "/qb/operators")
            .source("qb.admin.operators")
            .pageAction("QB_OPERATOR_SAVE"));
    }

    @Bean
    ConsoleView qbConsoleOperatorReviews() {
        return ConsoleView.list("qb.operator-reviews", page -> page
            .group(OPERATORS_GROUP).order(20)
            .legacy(ADMIN + "/qb/operator-reviews")
            .tab("unchecked", ConsoleSource.template("qb.admin.operator-reviews").param("unchecked", true))
            .tab("all", ConsoleSource.template("qb.admin.operator-reviews").param("unchecked", false))
            .rowAction("QB_REVIEW_SPOT_CHECK", action -> action.input("decisionId", "decisionId")));
    }

    @Bean
    ConsoleView qbConsoleDistributionPrices() {
        return ConsoleView.list("qb.distribution-prices", page -> page
            .group(OPERATORS_GROUP).order(30)
            .legacy(ADMIN + "/qb/distribution/prices")
            .source("qb.admin.distribution-prices")
            .rowAction("QB_DISTRIBUTION_PRICE_SET", action -> action.input("operatorId", "operatorId")
                .prefill("rate", "rate").prefill("unitFloor", "unitFloor").prefill("unitCeiling", "unitCeiling")
                .prefill("minimumDeposit", "minimumDeposit")));
    }

    @Bean
    ConsoleView qbConsoleExposurePrices() {
        return ConsoleView.list("qb.exposure-prices", page -> page
            .group(OPERATORS_GROUP).order(40)
            .legacy(ADMIN + "/qb/exposure-fee/prices")
            .source("qb.admin.exposure-prices")
            .rowAction("QB_EXPOSURE_PRICE_SET", action -> action.input("operatorId", "operatorId")
                .prefill("unit", "unit")));
    }
}
