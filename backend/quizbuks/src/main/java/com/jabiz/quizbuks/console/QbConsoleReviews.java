package com.jabiz.quizbuks.console;

import com.jabiz.console.ConsoleSource;
import com.jabiz.console.ConsoleView;
import com.jabiz.quizbuks.identity.SponsorStatus;
import com.jabiz.quizbuks.page.QbSponsorPages;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Users and the review queues described for OneDesk (plan Q116c; see {@link QbConsole}). A list opens one kind of
 * detail, so each review queue is a page of its own. The publication review is described without its approval: on
 * the old page a reviewer decides only after seeing the quiz and ticking every language (plan Q116 §2.3), which a
 * description cannot ask for; that page names the old one, where the decision is made.
 */
@Configuration
class QbConsoleReviews {

    static final String USERS_GROUP = "users";
    static final String REVIEWS_GROUP = "reviews";

    private static final String ADMIN = "/admin";

    @Bean
    ConsoleView qbConsoleUsers() {
        return ConsoleView.list("qb.users", page -> page
            .group(USERS_GROUP).order(10)
            .legacy(ADMIN + "/qb/users")
            .source("qb.admin.users")
            .opens("qb.user", "userId"));
    }

    @Bean
    ConsoleView qbConsoleUser() {
        // The transfer preview, transferring now and the region exceptions stay on the old page (plan Q116 §1).
        return ConsoleView.detail("qb.user", page -> page
            .group(USERS_GROUP).order(20)
            .legacy(ADMIN + "/qb/users/{userId}")
            .key("userId")
            .summary("qb.admin.users")
            .section("attempts", "qb.admin.attempts")
            .section("consents", "qb.admin.consents")
            .section("certificates", "qb.admin.certificates")
            .section("rewards", "qb.admin.attempt-rewards")
            .section("transfers", "qb.admin.transfers")
            .section("payout-accounts", "qb.admin.payout-accounts")
            .section("topups", "qb.admin.topups")
            .legacySection("payouts", ADMIN + "/qb/users/{userId}"));
    }

    @Bean
    ConsoleView qbConsolePublicationReviews() {
        return ConsoleView.list("qb.publication-reviews", page -> page
            .group(REVIEWS_GROUP).order(10)
            .legacy(ADMIN + "/qb/reviews?tab=publications")
            .source(ConsoleSource.template("qb.admin.publications").param("inReview", true))
            .opens("qb.publication-review", "publicationId"));
    }

    @Bean
    ConsoleView qbConsolePublicationReview() {
        return ConsoleView.detail("qb.publication-review", page -> page
            .group(REVIEWS_GROUP).order(11)
            .legacy(ADMIN + "/qb/reviews/publications/{publicationId}")
            .key("publicationId")
            .summary("qb.admin.publications")
            .section("languages", "qb.admin.publication-languages")
            // Q127 F: an exposure video's viewers and exposure fee (no row for a quiz's publication); the amounts
            // set aside and charged are finance's.
            .section("video", "qb.admin.video-publication")
            .section("exposure-fee", "qb.admin.video-publication-fee")
            .legacySection("review", ADMIN + "/qb/reviews/publications/{publicationId}"));
    }

    @Bean
    ConsoleView qbConsoleSponsorReviews() {
        return ConsoleView.list("qb.sponsor-reviews", page -> page
            .group(REVIEWS_GROUP).order(20)
            .legacy(ADMIN + "/qb/reviews?tab=sponsors")
            .source(ConsoleSource.template("qb.admin.sponsors").param("reviewStatus", SponsorStatus.PENDING))
            .opens("qb.sponsor-review", "userId"));
    }

    @Bean
    ConsoleView qbConsoleSponsorReview() {
        // The introduction (Markdown), the avatar, the assets and the fee account stay on the old page.
        return ConsoleView.detail("qb.sponsor-review", page -> page
            .group(REVIEWS_GROUP).order(21)
            .legacy(ADMIN + "/qb/reviews/sponsors/{userId}")
            .key("userId")
            .summary("qb.admin.sponsors")
            .section("verifications", "qb.admin.sponsor-verifications")
            .legacySection("application", ADMIN + "/qb/reviews/sponsors/{userId}")
            .action("QB_SPONSOR_REWARD_METHODS_SET", action -> action.input("userId", "userId"))
            .approval("pendingApprovalId"));
    }

    @Bean
    ConsoleView qbConsoleSponsorPageReviews() {
        return ConsoleView.list("qb.sponsor-page-reviews", page -> page
            .group(REVIEWS_GROUP).order(30)
            .legacy(ADMIN + "/qb/reviews?tab=pages")
            .source(ConsoleSource.template("qb.admin.sponsor-pages").param("status", QbSponsorPages.PENDING))
            .opens("qb.sponsor-page-review", "userId"));
    }

    @Bean
    ConsoleView qbConsoleSponsorPageReview() {
        return ConsoleView.detail("qb.sponsor-page-review", page -> page
            .group(REVIEWS_GROUP).order(31)
            .legacy(ADMIN + "/qb/sponsor-pages/{userId}")
            .key("userId")
            .summary("qb.admin.sponsor-pages")
            .legacySection("content", ADMIN + "/qb/sponsor-pages/{userId}")
            .action("QB_SPONSOR_PAGE_TAKEDOWN", action -> action.input("userId", "userId")
                .when("status", QbSponsorPages.PUBLISHED))
            .approval("pendingApprovalId"));
    }

    /** An operator's own sponsors (their own template): their review queue and one sponsor. */
    @Bean
    ConsoleView qbConsoleOperatorSponsorReviews() {
        return ConsoleView.list("qb.operator.sponsor-reviews", page -> page
            .group(REVIEWS_GROUP).order(40)
            .legacy(ADMIN + "/qb/operator/sponsors")
            .source(ConsoleSource.template("qb.operator.sponsors").param("reviewStatus", SponsorStatus.PENDING))
            .opens("qb.operator.sponsor-review", "userId"));
    }

    @Bean
    ConsoleView qbConsoleOperatorSponsorReview() {
        return ConsoleView.detail("qb.operator.sponsor-review", page -> page
            .group(REVIEWS_GROUP).order(41)
            .legacy(ADMIN + "/qb/reviews/sponsors/{userId}")
            .key("userId")
            .summary("qb.operator.sponsors")
            .legacySection("application", ADMIN + "/qb/reviews/sponsors/{userId}")
            .action("QB_FEE_CREDIT_ONBOARDING", action -> action.input("sponsorId", "userId")
                .when("reviewStatus", SponsorStatus.APPROVED))
            .approval("pendingApprovalId"));
    }
}
