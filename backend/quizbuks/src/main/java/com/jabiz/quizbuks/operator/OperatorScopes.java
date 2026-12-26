package com.jabiz.quizbuks.operator;

import com.jabiz.runtime.publicread.PublicCounterEntities;
import com.jabiz.dataset.DatasetScope;
import com.jabiz.dataset.EntryScopeVia;
import com.jabiz.quizbuks.audience.QbAudience;
import com.jabiz.quizbuks.content.QbContent;
import com.jabiz.quizbuks.conversation.QbConversations;
import com.jabiz.quizbuks.identity.QbAccounts;
import com.jabiz.quizbuks.invitation.QbInvitations;
import com.jabiz.quizbuks.page.QbSponsorPages;
import com.jabiz.quizbuks.page.QbSponsorProducts;
import com.jabiz.quizbuks.play.QbPlay;
import com.jabiz.quizbuks.publishing.QbPublications;
import com.jabiz.quizbuks.report.QbReports;
import com.jabiz.quizbuks.reward.QbDigitalPrizes;
import com.jabiz.quizbuks.reward.QbRewards;
import com.jabiz.quizbuks.stats.QbAnalytics;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.function.Consumer;

/**
 * What of the data an operator's session sees (Q59c-2, platform decision D64): the rows of the sponsors the operator
 * looks after now ({@code QbSponsorOperator}), through the field of each entity that holds the sponsor; the rows only a
 * publication's id ties to a sponsor, through the operator its card froze when it went on. Headquarters and the other
 * entries are not limited. Every default dataset the operators' permissions read declares its entry here
 * ({@code OperatorScopesTest} checks it).
 */
public final class OperatorScopes {

    /** By entity, the field holding the sponsor's user id, or {@link #BY_CARD} for a publication's id. */
    static final Map<String, String> SPONSOR_FIELDS;

    /** The field of the entities that only a publication's id ties to a sponsor. */
    static final String BY_CARD = "publicationId";

    static {
        Map<String, String> fields = new LinkedHashMap<>();
        for (String entity : new String[] {QbContent.QUIZ, QbContent.MATERIAL, QbContent.MATERIAL_IMAGE,
            QbContent.QUESTION, QbContent.OPTION, QbContent.VERSION, QbContent.VERSION_FILE, QbContent.TRANSLATION,
            QbContent.QUESTION_IMPORT}) {
            fields.put(entity, "ownerId");
        }
        for (String entity : new String[] {QbPublications.PUBLICATION, QbPublications.TIER, QbPublications.CARD,
            QbRewards.CASH_REWARD, QbRewards.REDEMPTION, QbDigitalPrizes.DIGITAL_PRIZE, QbDigitalPrizes.DIGITAL_CODE,
            QbInvitations.INVITATION, QbAudience.CRITERION, QbAnalytics.HOUR, QbAnalytics.CURSOR,
            QbAnalytics.QUESTION_STAT, QbReports.REPORT,
            // Q82: the conversations with the operator's sponsors.
            QbConversations.CONVERSATION, QbConversations.MESSAGE, QbConversations.BLOCK}) {
            fields.put(entity, "publisherId");
        }
        fields.put(QbRewards.REDEEM_TOKEN, "sponsorId");
        fields.put(QbRewards.STAFF, "sponsorId");
        fields.put(QbRewards.PASS, "handlerId");
        fields.put(com.jabiz.quizbuks.benefit.QbBenefits.INCIDENT, "sponsorId");
        fields.put(QbInvitations.QUOTA, "sponsorId");
        fields.put(QbPublications.SPONSOR_METHODS, "userId");
        fields.put(QbAccounts.SPONSOR, "userId");
        fields.put(com.jabiz.quizbuks.identity.SponsorSearch.SEARCH, "userId");
        // Q88a: a sponsor's own certifications.
        fields.put(com.jabiz.quizbuks.certification.QbSponsorCertifications.CERTIFICATION, "sponsorId");
        fields.put(QbSponsorPages.PAGE, "userId");
        // Q125: a Sponsor's applications for reward methods and features (O2 「开通申请」).
        fields.put(com.jabiz.quizbuks.reward.QbSponsorFeatures.FEATURE, "userId");
        fields.put(QbSponsorProducts.PRODUCT, "userId");
        fields.put(QbSponsorProducts.QUIZ_LINK, "ownerId");
        // F-C1: a sponsor's asset library and where its assets were copied to.
        fields.put(com.jabiz.quizbuks.asset.QbAssets.ASSET, "sponsorId");
        fields.put(com.jabiz.quizbuks.asset.QbAssets.USE, "sponsorId");
        // F-C2: a sponsor's daily usage snapshots.
        fields.put(com.jabiz.quizbuks.usage.QbUsage.DAY, "sponsorId");
        // F-S11 (the requester, 2026-11-07): the exceptions for foreign videos, by the sponsor whose publications they
        // cover (a publication's: its publisher).
        fields.put(com.jabiz.quizbuks.region.QbRegion.EXCEPTION, "ownerId");
        // F-S12: the videos a sponsor shares, by their provider.
        fields.put(com.jabiz.quizbuks.sharedvideo.QbSharedVideos.VIDEO, "providerId");
        // F-S13: the exposures, by the publisher of the publication they are of.
        fields.put(com.jabiz.quizbuks.exposure.QbExposures.EXPOSURE, "publisherId");
        // Q127: the video publications watched, by the publisher of the publication.
        fields.put(com.jabiz.quizbuks.videoview.QbVideoViews.VIEW, "publisherId");
        // F-S14: the ledger of shared videos' uses and their figures, by the user (the publication's sponsor).
        fields.put(com.jabiz.quizbuks.videouse.QbVideoUses.USE, "sponsorId");
        fields.put(com.jabiz.quizbuks.videouse.QbVideoUses.FIGURES, "sponsorId");
        fields.put(com.jabiz.quizbuks.videouse.QbVideoUses.HISTORY, "sponsorId");
        // F-M3: a Sponsor's company verifications.
        fields.put(com.jabiz.quizbuks.verification.QbVerifications.VERIFICATION, "sponsorId");
        // F-C4: a Sponsor's imports of sponsor packages.
        fields.put(com.jabiz.quizbuks.sponsorpackage.QbPackageImports.IMPORT, "sponsorId");
        // F-C10: the AI help's conversations and messages, by their user (a Sponsor's; a Taker's are no operator's).
        fields.put(com.jabiz.quizbuks.help.QbHelp.THREAD, "userId");
        fields.put(com.jabiz.quizbuks.help.QbHelp.MESSAGE, "userId");
        // Q89: a benefit by its provider; the conversations and purchases by the sponsor that buys (the provider's
        // operator reads its side through its own datasets, Q89d).
        fields.put(com.jabiz.quizbuks.benefit.QbBenefits.OFFER, "providerId");
        fields.put(com.jabiz.quizbuks.benefit.QbBenefits.CONVERSATION, "sponsorId");
        fields.put(com.jabiz.quizbuks.benefit.QbBenefits.MESSAGE, "sponsorId");
        fields.put(com.jabiz.quizbuks.benefit.QbBenefits.PURCHASE, "sponsorId");
        fields.put(com.jabiz.quizbuks.benefit.QbBenefits.ALLOCATION, "sponsorId");
        // F-M14b: the daily reconciliation's items, by their party (a sponsor's), read only through the operator's
        // own dataset (Reconciliation.OPERATOR_ITEM_DATASET); the default dataset stays qb.reconcile's.
        fields.put(com.jabiz.quizbuks.wallet.Reconciliation.ITEM_ENTITY_NAME, "partyId");
        // Q60c-2: the public counters' counts of sponsors' pages and products, by their owner (the sponsor).
        fields.put(PublicCounterEntities.ENTITY, "ownerKey");
        for (String entity : new String[] {QbPublications.COUNTER, QbPublications.START_COUNTER,
            QbPublications.SCHEDULE, QbPublications.PAST_VERSION, QbPlay.VIEW, QbPlay.STATS}) {
            fields.put(entity, BY_CARD);
        }
        SPONSOR_FIELDS = Map.copyOf(fields);
    }

    private OperatorScopes() {}

    /** The scope of {@code entity}'s default dataset; fails for an entity this class does not know. */
    public static Consumer<DatasetScope.Builder> of(String entity) {
        String field = SPONSOR_FIELDS.get(entity);
        if (field == null) {
            throw new IllegalArgumentException("No operator scope is declared for " + entity);
        }
        return BY_CARD.equals(field)
            ? s -> s.withinEntryScope(QbOperators.SCOPE, field,
                EntryScopeVia.of(QbPublications.CARD, "publicationId", "operatorId"))
            : s -> s.withinEntryScope(QbOperators.SCOPE, field,
                EntryScopeVia.of(QbOperators.ASSIGNMENT, "userId", "operatorId"));
    }
}
