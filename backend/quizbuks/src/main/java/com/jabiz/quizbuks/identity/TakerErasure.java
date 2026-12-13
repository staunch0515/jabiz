package com.jabiz.quizbuks.identity;

import com.jabiz.quizbuks.audience.QbAudience;
import com.jabiz.quizbuks.certification.QbCertificates;
import com.jabiz.quizbuks.invitation.QbInvitations;
import com.jabiz.quizbuks.report.QbReports;
import com.jabiz.quizbuks.reward.CashRewardStatus;
import com.jabiz.quizbuks.reward.QbRewards;
import com.jabiz.quizbuks.reward.RedemptionStatus;
import com.jabiz.quizbuks.wallet.QbPayouts;
import com.jabiz.quizbuks.wallet.QbWallets;
import com.jabiz.quizbuks.wallet.TransferStatus;
import com.jabiz.security.erasure.ErasedEntity;
import com.jabiz.security.erasure.ErasureLoad;
import com.jabiz.security.erasure.ErasureNotice;
import com.jabiz.security.erasure.ErasureSubject;
import com.jabiz.security.erasure.PersonalDataEraser;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * A taker's account deleted (Q71; docs/quizbuks/plans/Q71-taker-erasure.md; platform decision D62): what QuizBuks
 * erases of a taker, beyond what every account shares with a sponsor ({@link SponsorErasure}: profile, settings,
 * inbox), and what the taker is told before asking.
 *
 * <p>Their "about me", bank account, Stripe onboarding link, the invitations they claimed (their address) and their
 * place on a sponsor's staff go. Withdrawals stay as the records the accounts need (kept ten years) with the holder's
 * name and the account number emptied (migration V52); so do the rewards owed to them, with the notes people wrote
 * about them. Their attempts, views, vouchers, consents, certifications, bans, wallet, ledger and Stripe payout account
 * hold only the user's id and stay (decision D62 item 4): the sponsors' statistics and the accounts rest on them. A
 * balance left in the wallet stays there, unpaid (the requester's choice, 2026-11-01).
 */
@Configuration
public class TakerErasure {

    static final String TRANSFERS = "takerTransfers";
    static final String CASH = "takerCashRewards";
    static final String REDEMPTIONS = "takerRedemptions";
    /** The platform-paid Kudos left in the taker's wallet (added up in the database). */
    static final String BALANCE = "takerBalance";

    /** The notices' codes (messages {@code erasure.notice.<code>}). */
    static final String NOTICE_WITHDRAWAL = "qb.withdrawal-in-progress";
    static final String NOTICE_REWARDS = "qb.rewards-unclaimed";
    /** Platform-paid Kudos left, and nothing to collect. */
    static final String NOTICE_BALANCE = "qb.kudos-left";
    /** Both, in one line as board ㉖b says it ("你还有 120 平台支付学分和 1 份待领的奖品。…"). */
    static final String NOTICE_BALANCE_REWARDS = "qb.kudos-and-rewards-left";

    /** A withdrawal not yet settled either way. */
    static final Set<String> OPEN_TRANSFERS = Set.of(TransferStatus.REVIEW, TransferStatus.SENDING,
        TransferStatus.CHECK);
    /** A cash reward a sponsor still owes the taker. */
    static final Set<String> OPEN_CASH = Set.of(CashRewardStatus.DUE, CashRewardStatus.MARKED_PAID,
        CashRewardStatus.DISPUTED, CashRewardStatus.OVERDUE);
    /** A voucher the taker has not used yet. */
    static final Set<String> OPEN_REDEMPTIONS = Set.of(RedemptionStatus.DUE, RedemptionStatus.CLAIMED);

    @Bean
    PersonalDataEraser qbTakerPersonalData() {
        return new PersonalDataEraser() {
            @Override
            public List<ErasedEntity> entities() {
                return List.of(
                    // What only the taker uses: gone, with its personal values masked in the audit records.
                    ErasedEntity.delete(QbAudience.ATTRIBUTE, "userId"),
                    ErasedEntity.delete(QbPayouts.BANK_ACCOUNT, "userId", "accountNumber", "accountHolder"),
                    ErasedEntity.delete(QbPayouts.ONBOARDING, "userId", "url"),
                    // Found by who claimed them, not by who sent them as the sponsor's are (decision D62 item 8).
                    ErasedEntity.delete(QbInvitations.INVITATION, "userId", "email"),
                    ErasedEntity.delete(QbRewards.STAFF, "userId"),
                    // Q121e: their staff code goes with them (a new account gets a new one).
                    ErasedEntity.delete(com.jabiz.quizbuks.reward.StaffCodes.ENTITY, "userId"),
                    // Q89c: the taker's passes go with them (only hashes, but the rows say whose prize).
                    ErasedEntity.delete(QbRewards.PASS, "userId"),
                    // Q124: the record of their pass of becoming a Sponsor (its push code and trial key).
                    ErasedEntity.delete(com.jabiz.quizbuks.play.QbPlay.SPONSOR_GATE_PASS, "userId"),
                    // Q82: the sponsors they blocked (their conversations stay, holding only their id; what they wrote
                    // is emptied with every account's messages, SponsorErasure).
                    ErasedEntity.delete(com.jabiz.quizbuks.conversation.QbConversations.BLOCK, "takerId"),
                    // F-S8: what they blocked (publications, quizzes, Sponsors, video providers) goes with them; the
                    // rows naming an erased Sponsor as the object stay, holding ids only.
                    ErasedEntity.delete(com.jabiz.quizbuks.block.QbBlocks.BLOCK, "userId"),
                    // Q77, F-S5a: their certificates, as a Taker or as a Sponsor (the verify page finds none since) and
                    // the PDFs issued of them; what the node's certificate was named is the node's, not theirs, but goes
                    // with the row.
                    ErasedEntity.delete(QbCertificates.CERTIFICATE, "userId", "holderName", "verifyKey",
                            "certificateNames")
                        .documents(QbCertificates.LAYOUT_ID, QbCertificates.NODE_LAYOUT_ID,
                            QbCertificates.NODE_SPONSOR_LAYOUT_ID),
                    // Records the accounts need (ten years): who was paid stays a number, not a name.
                    ErasedEntity.keep(QbPayouts.TRANSFER, "userId", "accountNumber", "accountHolder"),
                    ErasedEntity.keep(QbRewards.CASH_REWARD, "userId", "markedPaidNote", "disputeNote",
                        "resolveNote"),
                    ErasedEntity.keep(QbRewards.REDEMPTION, "userId", "voidNote"),
                    // Q33b: a digital prize stays a record like a cash reward; what the sponsor wrote them when sending
                    // it, what they said was wrong and what was decided go.
                    ErasedEntity.keep(com.jabiz.quizbuks.reward.QbDigitalPrizes.DIGITAL_PRIZE, "userId", "sendNote",
                        "disputeNote", "resolveNote"),
                    // Q49a: their reports stay for the review under way; what they wrote goes.
                    ErasedEntity.keep(QbReports.REPORT, "reporterId", "note"),
                    // F-S2b1: the nodes they lit stay as records holding their id only (the nodes' counts rest on
                    // them); what lit them and why a lighting was revoked go.
                    ErasedEntity.keep(com.jabiz.quizbuks.tree.QbTrees.LIT, "subjectId", "basis"),
                    ErasedEntity.keep(com.jabiz.quizbuks.tree.QbTrees.REVOCATION, "subjectId", "reason"),
                    // Q118d: the achievements they got stay as records holding their id only (holders are counted on
                    // them), as the lit records do; what was counted, and why an award was revoked, go. What the
                    // rules last counted of their answers goes with them.
                    ErasedEntity.keep(com.jabiz.quizbuks.achievement.QbAchievements.AWARD, "subjectId", "basis"),
                    ErasedEntity.keep(com.jabiz.quizbuks.achievement.QbAchievements.AWARD_REVOCATION,
                        "subjectId", "reason"),
                    ErasedEntity.delete(com.jabiz.quizbuks.achievement.QbAchievements.TALLY, "subjectId"),
                    // Q118d-2: a request to revoke what they got stays for its review and the bar it set (their id
                    // only); why it was asked or turned down goes. Who a "judge now" run judged goes.
                    ErasedEntity.keep(com.jabiz.quizbuks.achievement.QbAchievements.REVOKE_REQUEST, "subjectId",
                        "reason", "rejectReason"),
                    ErasedEntity.delete(com.jabiz.quizbuks.achievement.QbAchievements.REAWARD_ITEM, "subjectId"));
            }

            @Override
            public List<ErasureLoad> loads() {
                return List.of(
                    // F-M15 a: counts of the open ones, however many rows the user has (a row load reads at most 100).
                    ErasureLoad.count(TRANSFERS, QbPayouts.defaultDataset(QbPayouts.TRANSFER), "userId")
                        .where("status", OPEN_TRANSFERS.stream().sorted().toArray()),
                    ErasureLoad.count(CASH, QbRewards.defaultDataset(QbRewards.CASH_REWARD), "userId")
                        .where("status", OPEN_CASH.stream().sorted().toArray()),
                    ErasureLoad.count(REDEMPTIONS, QbRewards.defaultDataset(QbRewards.REDEMPTION), "userId")
                        .where("status", OPEN_REDEMPTIONS.stream().sorted().toArray()),
                    ErasureLoad.sum(BALANCE, QbWallets.defaultDataset(QbWallets.WALLET), "ownerId", "balance")
                        .where("kind", QbWallets.TAKER));
            }

            @Override
            public List<ErasureNotice> notices(ErasureSubject subject) {
                return TakerErasure.notices(subject);
            }
        };
    }

    /**
     * What a taker should know before asking (they inform, they do not refuse): a withdrawal under way should arrive
     * first (a bank transfer not yet paid cannot be paid once the purge empties its account details), and rewards not
     * yet received are given up, and so are the platform-paid Kudos left in the wallet (no longer paid out). The Kudos
     * and the rewards are one line when there are both, as board ㉖b says it (walk 12-08): "你还有 120 平台支付学分和 1 份
     * 待领的奖品。删除后就不能再转出或领取。"; a sponsor's own wallet is {@link SponsorErasure}'s notice.
     */
    static List<ErasureNotice> notices(ErasureSubject subject) {
        List<ErasureNotice> notices = new ArrayList<>();
        long withdrawals = subject.count(TRANSFERS);
        if (withdrawals > 0) {
            notices.add(ErasureNotice.of(NOTICE_WITHDRAWAL, Map.of("count", withdrawals)));
        }
        long rewards = subject.count(CASH) + subject.count(REDEMPTIONS);
        java.math.BigDecimal balance = subject.sum(BALANCE);
        boolean kudos = balance != null && balance.signum() > 0;
        if (kudos && rewards > 0) {
            notices.add(ErasureNotice.of(NOTICE_BALANCE_REWARDS, Map.of("balance", balance.toPlainString(),
                "count", rewards)));
        } else if (kudos) {
            notices.add(ErasureNotice.of(NOTICE_BALANCE, Map.of("balance", balance.toPlainString())));
        } else if (rewards > 0) {
            notices.add(ErasureNotice.of(NOTICE_REWARDS, Map.of("count", rewards)));
        }
        return List.copyOf(notices);
    }
}
