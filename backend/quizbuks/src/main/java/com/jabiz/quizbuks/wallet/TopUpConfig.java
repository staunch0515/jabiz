package com.jabiz.quizbuks.wallet;

import com.jabiz.approval.ApprovalSubject;
import com.jabiz.context.RequestContext;
import com.jabiz.dataset.DatasetDefinition;
import com.jabiz.dictionary.StaticDictionary;
import com.jabiz.document.DocumentLayout;
import com.jabiz.entity.EntityDefinition;
import com.jabiz.event.EventSubscription;
import com.jabiz.external.ExternalJobCompletion;
import com.jabiz.external.ExternalJobFailure;
import com.jabiz.external.ExternalJobType;
import com.jabiz.external.ExternalService;
import com.jabiz.job.JobDefinition;
import com.jabiz.job.JobItems;
import com.jabiz.numbering.NumberSequence;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.identity.AccountLinks;
import com.jabiz.quizbuks.operator.OperatorSettlements;
import com.jabiz.retention.RetentionPolicy;
import com.jabiz.runtime.approval.ApprovalProcesses;
import com.jabiz.runtime.inbound.InboundEntities;
import com.jabiz.runtime.inbound.InboundEvents;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.time.Duration;
import java.time.Period;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;

/**
 * Registers top-ups and the daily reconciliation (docs/quizbuks/plans/Q6-payments.md, Q6a): Stripe's service and
 * settings, the top-up and reconciliation entities with their datasets and dictionaries, the jobs that call Stripe,
 * the processes, the consumers of Stripe's events and the two scheduled jobs; and the top-up receipts (Q9d).
 */
@Configuration
class TopUpConfig {

    private final String poolRef;

    TopUpConfig(@Value("${jabiz.storage.default-pool-ref:default}") String poolRef) {
        this.poolRef = poolRef;
    }

    @Bean
    StripeSettings stripeSettings(@Value("${quizbuks.stripe.livemode:false}") boolean livemode,
        @Value("${quizbuks.stripe.api-version:2025-03-31.basil}") String apiVersion,
        @Value("${quizbuks.stripe.checkout-ttl:PT1H}") Duration checkoutTtl,
        @Value("${quizbuks.stripe.checkout-url-prefix:" + StripeSettings.STRIPE_CHECKOUT + "}") String urlPrefix,
        @Value("${quizbuks.stripe.settlement-currency:" + StripeService.CURRENCY + "}") String settlementCurrency,
        AccountLinks links) {
        return new StripeSettings(livemode, apiVersion, checkoutTtl, urlPrefix, links.sponsor(), settlementCurrency);
    }

    @Bean
    ExternalService stripeService() {
        return StripeService.DEFINITION;
    }

    // ---- entities, datasets, dictionaries --------------------------------------------------------------------------

    @Bean
    EntityDefinition qbTopUpEntity() {
        return QbTopUps.TOPUP_ENTITY;
    }

    /** Finance administrators read every top-up; only the processes write them. */
    @Bean
    DatasetDefinition qbTopUpDataset() {
        return processOnly(QbTopUps.defaultDataset(QbTopUps.TOPUP), QbTopUps.TOPUP, QbPermissions.ADMIN_FINANCE_READ,
            100);
    }

    /** A sponsor's own top-ups, read only (the checkout's address included: it is theirs). */
    @Bean
    DatasetDefinition qbSponsorTopUpDataset() {
        return DatasetDefinition.define(QbTopUps.SPONSOR_TOPUPS, d -> d
            .targetEntityType(QbTopUps.TOPUP)
            .permissions(QbPermissions.SPONSOR_FINANCE_READ, QbPermissions.SPONSOR_VIEW_WRITE)
            .policy(p -> p.readOnly(true).allowTimeTravel(false))
            .storage(s -> s.driver("r2dbc-postgresql").connectionPoolRef(poolRef))
            .scope(s -> s.fromContext("sponsorId", "actorId", RequestContext::actorId)
                // A manual credit only once it is paid (Q18b): under review it may still be rejected.
                .fixed("sponsorVisible", true)));
    }

    /** The receipts issued (Q9d): read by finance, written by {@code QB_TOPUP_RECEIPT_ISSUE} only. */
    @Bean
    EntityDefinition qbTopUpReceiptEntity() {
        return TopUpReceipts.RECEIPT_ENTITY;
    }

    @Bean
    DatasetDefinition qbTopUpReceiptDataset() {
        return processOnly(QbTopUps.defaultDataset(TopUpReceipts.RECEIPT), TopUpReceipts.RECEIPT,
            QbPermissions.ADMIN_FINANCE_READ, 10);
    }

    /** Q18a: the bank top-up's settings, proposed in one step (another administrator publishes them). */
    @Bean
    ProcessDefinition<BankSettings.ProposeInput, BankSettings.ProposeOutput, ProcessContext> qbBankSettingsPropose() {
        return BankSettings.propose();
    }

    @Bean
    ProcessDefinition<BankSettings.PublishInput, BankSettings.PublishOutput, ProcessContext> qbBankSettingsPublish() {
        return BankSettings.publish();
    }

    @Bean
    DocumentLayout qbTopUpReceiptLayout() {
        return TopUpReceipts.LAYOUT;
    }

    @Bean
    ProcessDefinition<TopUpReceipts.IssueInput, TopUpReceipts.IssueOutput, ProcessContext> qbTopUpReceiptIssue() {
        return TopUpReceipts.issue();
    }

    @Bean
    EntityDefinition qbReconRunEntity() {
        return Reconciliation.RUN_ENTITY;
    }

    @Bean
    EntityDefinition qbReconItemEntity() {
        return Reconciliation.ITEM_ENTITY;
    }

    @Bean
    DatasetDefinition qbReconRunDataset() {
        return processOnly(Reconciliation.defaultDataset(Reconciliation.RUN_ENTITY_NAME),
            Reconciliation.RUN_ENTITY_NAME, QbPermissions.RECONCILE, 10);
    }

    @Bean
    DatasetDefinition qbReconItemDataset() {
        return processOnly(Reconciliation.defaultDataset(Reconciliation.ITEM_ENTITY_NAME),
            Reconciliation.ITEM_ENTITY_NAME, QbPermissions.RECONCILE, WalletLimits.MAX_RECON_ITEMS + 10);
    }

    private DatasetDefinition processOnly(String id, String entity, String readPermission, int maxWriteBatch) {
        return DatasetDefinition.define(id, d -> d
            .targetEntityType(entity)
            .asDefault()
            .permissions(readPermission, QbPermissions.SPONSOR_VIEW_WRITE)
            .policy(p -> p.processOnlyWrites().maxWriteBatchSize(maxWriteBatch))
            .storage(s -> s.driver("r2dbc-postgresql").connectionPoolRef(poolRef)));
    }

    @Bean
    StaticDictionary qbTopUpStatusDictionary() {
        return StaticDictionary.define(QbTopUps.STATUS_DICTIONARY, d -> d
            .item(TopUpStatus.OPENING, "en", "Opening", "zh", "创建中", "ja", "作成中")
            .item(TopUpStatus.OPEN, "en", "Awaiting payment", "zh", "待支付", "ja", "支払い待ち")
            .item(TopUpStatus.PAID, "en", "Paid", "zh", "已到账", "ja", "入金済み")
            .item(TopUpStatus.EXPIRED, "en", "Expired", "zh", "已过期", "ja", "期限切れ")
            .item(TopUpStatus.FAILED, "en", "Failed", "zh", "失败", "ja", "失敗")
            .item(TopUpStatus.AWAITING, "en", "Awaiting transfer", "zh", "待汇款", "ja", "振込待ち")
            .item(TopUpStatus.REPORTED, "en", "Transfer reported", "zh", "已报告汇款", "ja", "振込連絡済み")
            .item(TopUpStatus.REVIEW, "en", "Being confirmed", "zh", "确认中", "ja", "確認中")
            .item(TopUpStatus.CANCELLED, "en", "Cancelled", "zh", "已取消", "ja", "取消済み"));
    }

    @Bean
    StaticDictionary qbTopUpMethodDictionary() {
        return StaticDictionary.define(QbTopUps.METHOD_DICTIONARY, d -> d
            .item(QbTopUps.STRIPE, "en", "Card", "zh", "银行卡", "ja", "カード")
            .item(QbTopUps.BANK, "en", "Bank transfer", "zh", "银行转账", "ja", "銀行振込")
            .item(QbTopUps.MANUAL, "en", "Manual credit", "zh", "手工加币", "ja", "手動付与"));
    }

    /** Q87a: where a top-up goes. */
    @Bean
    StaticDictionary qbTopUpTargetDictionary() {
        return StaticDictionary.define(TopUpTargets.DICTIONARY, d -> d
            .item(TopUpTargets.KUDOS, "en", "Kudos wallet", "zh", "学分钱包", "ja", "クドスウォレット")
            .item(TopUpTargets.CASH, "en", "Cash account", "zh", "现金账户", "ja", "現金口座"));
    }

    @Bean
    StaticDictionary qbTopUpManualKindDictionary() {
        return StaticDictionary.define(QbTopUps.MANUAL_KIND_DICTIONARY, d -> d
            .item(QbTopUps.PAID_OUTSIDE, "en", "Paid outside the system", "zh", "系统外收款", "ja", "システム外の入金")
            .item(QbTopUps.GRANT, "en", "Granted", "zh", "赠送", "ja", "付与"));
    }

    /** The codes a sponsor puts before the payer's name of a bank transfer (Q13a): seven digits, never repeated. */
    @Bean
    NumberSequence qbTopUpTransferCodes() {
        return NumberSequence.define(QbTopUps.TRANSFER_CODE_SEQUENCE, s -> s.format("{n:7}").startAt(1000001));
    }

    @Bean
    ApprovalSubject qbBankTopUpApprovalSubject() {
        return ApprovalSubject.define(BankTopUps.APPROVAL_SUBJECT, s -> s.entity(QbTopUps.TOPUP).bool("bank")
            .number("amount").text("sponsorId"));
    }

    @Bean
    ApprovalSubject qbManualCreditApprovalSubject() {
        return ApprovalSubject.define(ManualCredits.APPROVAL_SUBJECT, s -> s.entity(QbTopUps.TOPUP).bool("manual")
            .number("amount").text("sponsorId").text("kind"));
    }

    @Bean
    StaticDictionary qbReconCheckDictionary() {
        return StaticDictionary.define(Reconciliation.CHECK_DICTIONARY, d -> d
            .item(ReconChecks.SPONSOR_WALLET, "en", "Sponsor wallet", "zh", "发起方钱包", "ja", "主催者ウォレット")
            .item(ReconChecks.SPONSOR_PENDING_COUNT, "en", "Pending rewards (count)", "zh", "待支付笔数",
                "ja", "支払待ち件数")
            .item(ReconChecks.SPONSOR_PENDING_AMOUNT, "en", "Pending rewards (amount)", "zh", "待支付金额",
                "ja", "支払待ち金額")
            .item(ReconChecks.TOTAL_2110, "en", "Total of sponsor wallets", "zh", "发起方钱包合计",
                "ja", "主催者ウォレット合計")
            .item(ReconChecks.LEDGER_ZERO, "en", "Ledger balance", "zh", "账本平衡", "ja", "元帳の貸借")
            .item(ReconChecks.TOPUP_LEDGER, "en", "Top-up posting", "zh", "充值分录", "ja", "チャージの仕訳")
            .item(ReconChecks.TOPUP_ARRIVALS, "en", "Top-up postings (count)", "zh", "充值分录笔数",
                "ja", "チャージの仕訳件数")
            .item(ReconChecks.TOPUP_REFUNDS, "en", "Top-up refunds", "zh", "充值退款", "ja", "チャージの返金")
            .item(ReconChecks.TOPUP_FEE, "en", "Top-up fee", "zh", "充值手续费", "ja", "チャージの手数料")
            .item(ReconChecks.TAKER_WALLET, "en", "Learner wallet", "zh", "用户钱包", "ja", "学者ウォレット")
            .item(ReconChecks.TAKER_IN_TRANSFER, "en", "Learner wallet (in transfer)", "zh", "用户钱包（转账中）",
                "ja", "学者ウォレット（送金中）")
            .item(ReconChecks.TAKER_WALLET_LAG, "en", "Learner wallet behind (note)", "zh", "用户钱包落后（提示）",
                "ja", "学者ウォレットの遅れ（注記）")
            .item(ReconChecks.TRANSFER_LEDGER, "en", "Transfer posting", "zh", "转账分录", "ja", "送金の仕訳")
            .item(ReconChecks.TRANSFER_IN_TRANSIT, "en", "Transfer in transit", "zh", "转账在途", "ja", "送金の未達")
            .item(ReconChecks.CASH_ACCOUNT, "en", "Sponsor cash account", "zh", "发起方现金账户", "ja", "主催者の現金口座")
            .item(ReconChecks.TOTAL_2160, "en", "Total of sponsor cash accounts", "zh", "发起方现金账户合计",
                "ja", "主催者の現金口座合計")
            .item(ReconChecks.FEES_RECEIVABLE, "en", "Platform fees receivable", "zh", "应收平台费",
                "ja", "未収プラットフォーム料金")
            .item(ReconChecks.ENTRY_FEES_UNSETTLED, "en", "Entry fees unsettled", "zh", "报名费待入账",
                "ja", "未精算の参加費")
            .item(ReconChecks.FEE_CREDIT, "en", "Granted credit (2190)", "zh", "赠送额度（2190）",
                "ja", "付与クレジット（2190）")
            .item(ReconChecks.CASH_LOTS, "en", "Cash account by arrival", "zh", "现金账户（按进账）",
                "ja", "現金口座（入金ごと）")
            .item(ReconChecks.FEE_PAYMENTS, "en", "Platform fee payments", "zh", "平台费付款", "ja", "利用料の支払い")
            .item(ReconChecks.FEE_CREDIT_PROMOTION, "en", "Promotion expenses of granted credit (5140, by operator)",
                "zh", "赠送额度推广费（5140，按运营商）", "ja", "付与クレジットの販促費（5140、運営パートナー別）")
            .item(ReconChecks.FEE_CREDIT_ALLOWANCE, "en", "Allowance for granted credit that is a discount (2195)",
                "zh", "赠送额度备抵（2195）", "ja", "値引きとなる付与クレジットの引当（2195）")
            .item(ReconChecks.CERTIFIED_GRANTS, "en", "Top-ups of verified companies", "zh", "企业认证的补发",
                "ja", "企業認証の追加付与")
            .item(ReconChecks.OPERATOR_ACCOUNT, "en", "Operators' accounts (2140)", "zh", "运营商账户（2140）",
                "ja", "運営パートナーの口座（2140）")
            .item(ReconChecks.PREPAYMENTS, "en", "Platform fee prepayments (2180)", "zh", "平台费预付款（2180）",
                "ja", "プラットフォーム料金の前払金（2180）")
            .item(ReconChecks.PREPAYMENT_STALE, "en", "Prepayments not given back (draft, ended, or no publication)",
                "zh", "应退回而未退回的预付款（草稿、已结束或发布不存在）", "ja", "戻っていない前払金（下書き・終了・掲載なし）")
            .item(ReconChecks.PREPAYMENT_PARTS, "en", "Prepayments against their parts",
                "zh", "预付款与其分摊", "ja", "前払金と内訳")
            .item(ReconChecks.PREPAYMENT_UNCHARGED, "en", "Audience fees not charged though the publication started",
                "zh", "发布已开始但未记的受众规则费", "ja", "開始済みの掲載で未請求のオーディエンス料金")
            .item(ReconChecks.DISTRIBUTION_DEPOSITS, "en", "Distribution fee deposits (2180, by publication)",
                "zh", "配送费预付（2180，按发布）", "ja", "配信料の前払い（2180、掲載ごと）")
            .item(ReconChecks.DISTRIBUTION_UNSETTLED, "en", "Distribution fees not settled for a month",
                "zh", "某月未结算的配送费", "ja", "未精算の月がある配信料")
            .item(ReconChecks.DISTRIBUTION_FINAL_MISSING, "en", "Ended publications without their final distribution "
                + "settlement", "zh", "已结束但无最终结算的配送费", "ja", "終了後に最終精算がない配信料")
            .item(ReconChecks.DISTRIBUTION_PRICE_RANGE, "en", "Distribution prices outside the headquarters' "
                + "range", "zh", "超出平台范围的配送费价目", "ja", "プラットフォームの範囲外の配信料の価格")
            .item(ReconChecks.DISTRIBUTION_AT_FLOOR, "en", "Publications charged the least distribution price (a note)",
                "zh", "按下限计费的配送费（仅提示）", "ja", "下限で計算した配信料（お知らせのみ）")
            .item(ReconChecks.AUDIENCE_REFUND_MISSING, "en", "Audience fees of ended publications not decided",
                "zh", "已结束发布中未判定的受众规则费", "ja", "終了した公開で未判定の対象者ルール料")
            .item(ReconChecks.AUDIENCE_REFUND_NO_PERIOD, "en", "Audience fees without a period to count the unused days "
                + "by", "zh", "没有计费期间、无法计算未用天数的受众规则费", "ja", "未使用日数を数える期間がない対象者ルール料")
            .item(ReconChecks.AUDIENCE_FEE_NOT_LIVE, "en", "Audience fees of publications that never went on",
                "zh", "从未上架的发布的受众规则费", "ja", "公開されなかった公開の対象者ルール料")
            .item(ReconChecks.HELP_USAGE_TOTAL, "en", "AI help usage of a month: everybody's row below the people's",
                "zh", "AI 帮助某月用量：全平台行小于各人之和", "ja", "AIヘルプの月間利用量：全体の行が個人の合計を下回る")
            .item(ReconChecks.AI_RESERVATION_SHORT, "en", "AI jobs whose fee went beyond their reservation (a note)",
                "zh", "AI 费用超出预留的作业（仅提示）", "ja", "AI 利用料が予約額を超えたジョブ（お知らせのみ）")
            .item(ReconChecks.AI_CREDIT, "en", "AI credit against the ledger (2180, purpose AI) and its movements",
                "zh", "AI 额度与账（2180，用途 AI）及其变动", "ja", "AI クレジットと元帳（2180、用途 AI）・変動")
            .item(ReconChecks.AI_FEE_MONTH, "en", "AI fees against the fees of the jobs they took in",
                "zh", "AI 费与其收进的作业费用", "ja", "AI 利用料と取り込んだジョブの料金")
            .item(ReconChecks.AI_FEE_UNBILLED, "en", "AI jobs not charged after their month",
                "zh", "月份结束后仍未记费的 AI 作业", "ja", "月の終了後も請求されていない AI ジョブ")
            .item(ReconChecks.AI_FEE_RESERVED, "en", "Finished AI jobs still holding a reservation",
                "zh", "已结束仍有预留的 AI 作业", "ja", "終了したのに予約が残る AI ジョブ")
            .item(ReconChecks.AI_CREDIT_EXPIRED_HELD, "en", "Expired granted credit still in an AI credit",
                "zh", "AI 额度中仍有已到期的赠送额度", "ja", "AI クレジットに残る期限切れの付与クレジット")
            .item(ReconChecks.EXPOSURE_DEPOSITS, "en", "Exposure fee deposits (2180, by publication)",
                "zh", "曝光费预付（2180，按发布）", "ja", "露出料の前払い（2180、掲載ごと）")
            .item(ReconChecks.EXPOSURE_SETTLED_OVER, "en", "Exposures charged beyond what was bought",
                "zh", "结算次数超过已购次数", "ja", "購入数を超えて請求した露出")
            .item(ReconChecks.EXPOSURE_UNSETTLED, "en", "Exposure fees not settled for a month",
                "zh", "某月未结算的曝光费", "ja", "未精算の月がある露出料")
            .item(ReconChecks.EXPOSURE_FINAL_MISSING, "en", "Ended publications without their final exposure "
                + "settlement", "zh", "已结束但无最终结算的曝光费", "ja", "終了後に最終精算がない露出料")
            .item(ReconChecks.EXPOSURE_PRICE_RANGE, "en", "Exposure prices outside the headquarters' range",
                "zh", "超出平台范围的曝光价目", "ja", "プラットフォームの範囲外の露出単価")
            .item(ReconChecks.EXPOSURE_UNIT_MISMATCH, "en", "Exposures bought without a price frozen, or a price "
                + "without a purchase", "zh", "有已购次数却没有冻结单价，或有单价却没有已购", "ja",
                "購入数があるのに単価が固定されていない、またはその逆")
            .item(ReconChecks.EXPOSURE_SETTLED_SHORT, "en", "Final exposure settlements that counted fewer than "
                + "were counted", "zh", "最终结算的次数少于已计入的次数", "ja", "最終精算の回数が計上済みの回数より少ない")
            .item(ReconChecks.EXPOSURE_AMOUNT_MISMATCH, "en", "Exposure settlements whose amounts do not add up to "
                + "the count", "zh", "曝光结算的金额之和与次数不符", "ja", "精算額の合計が回数と一致しない露出料")
            .item(ReconChecks.EXPOSURE_UNPURCHASED, "en", "Publications of another's video that bought no exposures "
                + "(a note)", "zh", "用他人视频却没有购买曝光的发布（仅提示）", "ja", "他人の動画を使い露出を購入していない公開（お知らせのみ）")
            .item(ReconChecks.CREDIT_NOTE_USES, "en", "Credit notes against what they gave back and paid",
                "zh", "贷项凭证与其退回和抵用", "ja", "返還インボイスと返金・充当")
            .item(ReconChecks.CREDIT_NOTE_LIMITS, "en", "Fees whose credit notes come to more than them",
                "zh", "贷项凭证合计超过原费用的费用", "ja", "返還インボイスの合計が料金を超える料金")
            .item(ReconChecks.CREDIT_NOTE_USE_VOID, "en", "Credit used on voided invoices",
                "zh", "抵用到已作废账单的贷项", "ja", "取消済みの請求書への充当")
            .item(ReconChecks.CREDIT_UNUSED_WITH_DUE, "en", "Credit left while an invoice is unpaid",
                "zh", "有未用贷项却有未付账单", "ja", "返還インボイスの残高があるのに未払いの請求書")
            .item(ReconChecks.INVOICE_PAID_SUM, "en", "Invoices whose paid amount or credit does not add up",
                "zh", "已付金额或抵用与明细之和不符的账单", "ja", "支払額または充当額が明細の合計と一致しない請求書")
            .item(ReconChecks.AUTO_PAY_MISSED, "en", "Unpaid invoices of sponsors whose account has money, with the "
                + "automatic payment on", "zh", "开启自动付款后，账户有钱却仍未付的账单", "ja",
                "自動支払いが有効なのに、口座に残高がある主催者の未払い請求書")
            .item(ReconChecks.OPERATOR_SETTLEMENT_WAITING, "en", "Operators without their settlement of a month "
                + "(and the step they wait for)", "zh", "尚无某月结算的运营商（及其等待的步骤）",
                "ja", "月の精算がまだない運営パートナー（待っている手順つき）")
            .item(ReconChecks.OPERATOR_SETTLEMENT_COVERAGE, "en", "Operators' settlements against their lines, and "
                + "fees or credit used not counted", "zh", "运营商结算与明细行，及未算入的费用或赠送额度支付",
                "ja", "運営パートナーの精算と明細行、および未計上の料金・クレジット利用")
            .item(ReconChecks.GIFT_RECOVERY, "en", "Granted credit taken back from operators (5140, by month)",
                "zh", "向运营商扣回的赠送额度（5140，按月）", "ja", "運営パートナーから回収した付与クレジット（5140、月別）")
            .item(ReconChecks.OPERATOR_CHARGE_NO_OPERATOR, "en", "Platform fees without an operator",
                "zh", "没有运营商的平台费", "ja", "運営パートナーのないプラットフォーム料金")
            .item(ReconChecks.OPERATOR_GIFT_CARRY_OPEN, "en", "Suspended operators that still carry credit to take "
                + "back (a note)", "zh", "已停用的运营商仍有待扣回的赠送额度（仅提示）",
                "ja", "停止中の運営パートナーに回収待ちのクレジットが残っている（お知らせのみ）")
            // F-M15 b: the wind-ups of erased sponsors' platform fee accounts.
            .item(ReconChecks.ERASED_GIFT_LEFT, "en", "Granted credit left after an erased Sponsor's wind-up",
                "zh", "已注销发起方收尾后仍有剩余的赠送额度", "ja", "削除された主催者の精算後に残る付与クレジット")
            .item(ReconChecks.ERASED_CLOSE_OPEN, "en", "Erased Sponsors' wind-ups taking long",
                "zh", "迟迟未完成的已注销发起方收尾", "ja", "完了しない削除済み主催者の精算")
            .item(ReconChecks.ERASED_FEE_OWED, "en", "Fees an erased Sponsor still owes (a note)",
                "zh", "已注销发起方仍欠的平台费（仅提示）", "ja", "削除された主催者の未払い料金（お知らせのみ）")
            .item(ReconChecks.ERASED_NO_CLOSURE, "en", "Erased Sponsors with money and no wind-up",
                "zh", "有资金却没有收尾记录的已注销发起方", "ja", "資金があるのに精算記録のない削除済み主催者")

            // Retired: named in the summaries of runs written before its rename (ReconChecks.RETIRED).
            .disabledItem(ReconChecks.DISTRIBUTION_PRICE_OUT_OF_RANGE, "en", "Distribution prices outside the "
                + "headquarters' range (former name)", "zh", "超出平台范围的配送费价目（旧名）", "ja",
                "プラットフォームの範囲外の配信料の価格（旧名）")
            // Retired by Q125c: nothing grants for a lighting any more.
            .disabledItem(ReconChecks.LIGHT_GRANTS, "en", "Grants for lit nodes not earned", "zh", "无对应点亮的点亮赠送",
                "ja", "対応する解放のない解放の付与")
            .disabledItem(ReconChecks.LIGHT_VOIDS, "en", "Grants left after a revoked lighting", "zh",
                "撤销点亮后赠送的剩余", "ja", "取り消された解放の付与の残り"));
    }

    /**
     * F-M14 (docs/quizbuks/plans/impl/F-M14.md §2): each check's level, for the pages (the levels themselves live in
     * {@link ReconChecks}, from which this is made).
     */
    @Bean
    StaticDictionary qbReconLevelDictionary() {
        return StaticDictionary.define(ReconChecks.LEVEL_DICTIONARY, d -> {
            for (String check : ReconChecks.ALL) {
                switch (ReconChecks.level(check)) {
                    case DIFFERENCE -> d.item(check, "en", "Difference", "zh", "差异", "ja", "差異");
                    case ATTENTION -> d.item(check, "en", "Needs attention", "zh", "需关注", "ja", "要確認");
                    case NOTE -> d.item(check, "en", "Note", "zh", "提示", "ja", "注記");
                }
            }
        });
    }

    /** F-M14: the item that asks a check's owner about one object for attention. */
    @Bean
    ProcessDefinition<ReconTasks.AttentionInput, ReconTasks.ItemOutput, ProcessContext> qbReconAttentionTask() {
        return ReconTasks.attentionItem();
    }

    /** F-M14: the item that closes the reconciliation's tasks of one source. */
    @Bean
    ProcessDefinition<ReconTasks.CloseInput, ReconTasks.ItemOutput, ProcessContext> qbReconTaskClose() {
        return ReconTasks.closeItem();
    }

    /** F-M14: every day at 18:52 UTC, after the reconciliation: one task per check and object for attention. */
    @Bean
    JobDefinition<ReconTasks.AttentionInput> qbReconAttentionJob(
        ProcessDefinition<ReconTasks.AttentionInput, ReconTasks.ItemOutput, ProcessContext> qbReconAttentionTask) {
        List<String> checks = List.copyOf(ReconChecks.ATTENTION);
        return JobDefinition.forEach(ReconTasks.ATTENTION_JOB, ReconTasks.CRON, ZoneOffset.UTC,
                JobItems.template(ReconTasks.ATTENTION_DUE_TEMPLATE, scheduledTime -> Map.of("at", scheduledTime,
                    "checks", checks), "itemKey"),
                qbReconAttentionTask,
                (scheduledTime, row) -> new ReconTasks.AttentionInput(String.valueOf(row.get("sourceKey")),
                    String.valueOf(row.get("checkCode")), text(row.get("partyId")), text(row.get("reference")),
                    number(row.get("expected")), number(row.get("actual"))))
            .maxItems(ReconTasks.MAX_ITEMS);
    }

    /** F-M14: every day at 18:52 UTC, after the reconciliation: the tasks its latest run settled. */
    @Bean
    JobDefinition<ReconTasks.CloseInput> qbReconTasksCloseJob(
        ProcessDefinition<ReconTasks.CloseInput, ReconTasks.ItemOutput, ProcessContext> qbReconTaskClose) {
        return JobDefinition.forEach(ReconTasks.CLOSE_JOB, ReconTasks.CRON, ZoneOffset.UTC,
                JobItems.template(ReconTasks.CLOSE_DUE_TEMPLATE, scheduledTime -> Map.of("at", scheduledTime),
                    "itemKey"),
                qbReconTaskClose,
                (scheduledTime, row) -> new ReconTasks.CloseInput(String.valueOf(row.get("sourceKey")),
                    String.valueOf(row.get("outcome"))))
            .maxItems(ReconTasks.MAX_ITEMS);
    }

    private static String text(Object value) {
        return value == null ? null : value.toString();
    }

    private static java.math.BigDecimal number(Object value) {
        return value == null ? null : new java.math.BigDecimal(value.toString());
    }

    /** Accounting evidence is kept ten years from the end of its fiscal year (Q10b, item 13; L-4). */
    static final Period RETENTION = Period.ofYears(10);

    /**
     * The bodies of Stripe's events may hold payers' names and addresses: kept as accounting evidence is (ten years
     * from the end of the fiscal year received; seven before Q10b).
     */
    @Bean
    RetentionPolicy qbInboundEventRetention() {
        return RetentionPolicy.of(InboundEntities.EVENT).keep(RETENTION).from("receivedTime").afterFiscalYearEnd();
    }

    /** A top-up is a receipt of money: kept from the end of the fiscal year it was paid in (unpaid ones always). */
    @Bean
    RetentionPolicy qbTopUpRetention() {
        return RetentionPolicy.of(QbTopUps.TOPUP).keep(RETENTION).from("paidAt").afterFiscalYearEnd();
    }

    /** Q87a: an exchange between cash and Kudos is a posting's source document: kept as the top-ups are. */
    @Bean
    RetentionPolicy qbKudosExchangeRetention() {
        return RetentionPolicy.of(KudosExchanges.EXCHANGE).keep(RETENTION).from("createdAt").afterFiscalYearEnd();
    }

    /** A receipt from the end of the fiscal year it was issued in (those issued before Q10b have no date: kept). */
    @Bean
    RetentionPolicy qbTopUpReceiptRetention() {
        return RetentionPolicy.of(TopUpReceipts.RECEIPT).keep(RETENTION).from("issuedAt").afterFiscalYearEnd();
    }

    /**
     * The PDFs as issued (DOCUMENT_ISSUE keeps them in the platform's DocumentRun, platform 16v-1 item 8) of the
     * records the accounts keep, as long as those: the top-up receipts and the operators' settlement statements only
     * (platform 17zd, decision D70). The takers' certificates (Q77) are kept by no policy, so deleting an account
     * clears their PDFs with the rest.
     */
    @Bean
    RetentionPolicy qbDocumentRunRetention() {
        return RetentionPolicy.of("DocumentRun").only("layoutId", TopUpReceipts.LAYOUT_ID, OperatorSettlements.LAYOUT_ID,
                com.jabiz.quizbuks.fee.FeeProcesses.LAYOUT_ID, com.jabiz.quizbuks.fee.QbCreditNotes.LAYOUT_ID,
                com.jabiz.quizbuks.fee.FeeStatements.LAYOUT_ID)
            .keep(RETENTION).from("issuedTime").afterFiscalYearEnd();
    }

    // ---- jobs of Stripe --------------------------------------------------------------------------------------------

    @Bean
    ExternalJobType<CheckoutRequest.CheckoutInput, StripeObjects.CheckoutSession> qbCheckoutCreateJob() {
        return TopUpJobs.CHECKOUT_JOB;
    }

    @Bean
    ExternalJobType<TopUpJobs.SessionCheckInput, StripeObjects.CheckoutSession> qbSessionCheckJob() {
        return TopUpJobs.SESSION_CHECK_JOB;
    }

    @Bean
    ExternalJobType<TopUpJobs.FeeInput, TopUpChecks.Fee> qbPaymentFeeJob() {
        return TopUpJobs.FEE_JOB;
    }

    // ---- processes -------------------------------------------------------------------------------------------------

    @Bean
    ProcessDefinition<TopUpProcesses.StartInput, TopUpProcesses.StartOutput, ProcessContext> qbTopUpStart(
        StripeSettings settings) {
        return TopUpProcesses.start(settings);
    }

    @Bean
    ProcessDefinition<ExternalJobCompletion, TopUpProcesses.TopUpOutput, ProcessContext> qbTopUpOpened(
        StripeSettings settings) {
        return TopUpProcesses.opened(settings);
    }

    @Bean
    ProcessDefinition<ExternalJobFailure, TopUpProcesses.TopUpOutput, ProcessContext> qbTopUpOpenFailed() {
        return TopUpProcesses.openFailed();
    }

    @Bean
    ProcessDefinition<TopUpProcesses.TopUpRef, TopUpProcesses.TopUpOutput, ProcessContext> qbTopUpCheck() {
        return TopUpProcesses.check();
    }

    @Bean
    ProcessDefinition<ExternalJobCompletion, TopUpCrediting.Outcome, ProcessContext> qbTopUpChecked(
        StripeSettings settings) {
        return TopUpProcesses.checked(settings);
    }

    @Bean
    ProcessDefinition<ExternalJobFailure, TopUpProcesses.TopUpOutput, ProcessContext> qbTopUpCheckFailed() {
        return TopUpProcesses.checkFailed();
    }

    @Bean
    ProcessDefinition<ExternalJobCompletion, TopUpProcesses.TopUpOutput, ProcessContext> qbTopUpFeeRecord(
        StripeSettings settings) {
        return TopUpProcesses.feeRecord(settings);
    }

    @Bean
    ProcessDefinition<ExternalJobFailure, TopUpProcesses.TopUpOutput, ProcessContext> qbTopUpFeeFailed() {
        return TopUpProcesses.feeFailed();
    }

    @Bean
    ProcessDefinition<TopUpEvents.InboundRef, TopUpCrediting.Outcome, ProcessContext> qbTopUpConfirm(
        StripeSettings settings) {
        return TopUpEvents.confirm(settings);
    }

    @Bean
    ProcessDefinition<TopUpEvents.InboundRef, TopUpCrediting.Outcome, ProcessContext> qbTopUpExpire(
        StripeSettings settings) {
        return TopUpEvents.expire(settings);
    }

    @Bean
    ProcessDefinition<TopUpEvents.InboundRef, TopUpClawback.ClawbackOutput, ProcessContext> qbTopUpRefunded(
        StripeSettings settings) {
        return TopUpClawback.refunded(settings);
    }

    @Bean
    ProcessDefinition<TopUpEvents.InboundRef, TopUpClawback.ClawbackOutput, ProcessContext> qbTopUpDisputeOpened(
        StripeSettings settings) {
        return TopUpClawback.disputeOpened(settings);
    }

    @Bean
    ProcessDefinition<TopUpEvents.InboundRef, TopUpClawback.ClawbackOutput, ProcessContext> qbTopUpDisputeClosed(
        StripeSettings settings) {
        return TopUpClawback.disputeClosed(settings);
    }

    // ---- bank transfers (Q13a) ---------------------------------------------------------------------------------------

    @Bean
    ProcessDefinition<BankTopUps.StartInput, BankTopUps.StartOutput, ProcessContext> qbBankTopUpStart() {
        return BankTopUps.start();
    }

    @Bean
    ProcessDefinition<BankTopUps.ReportInput, BankTopUps.BankOutput, ProcessContext> qbBankTopUpReport() {
        return BankTopUps.report();
    }

    @Bean
    ProcessDefinition<TopUpProcesses.TopUpRef, BankTopUps.BankOutput, ProcessContext> qbBankTopUpCancel() {
        return BankTopUps.cancel();
    }

    @Bean
    ProcessDefinition<BankTopUps.RecordInput, BankTopUps.BankOutput, ProcessContext> qbBankTopUpRecord() {
        return BankTopUps.record();
    }

    /** Q18b: manual credits, recorded by finance and approved by another administrator. */
    @Bean
    ProcessDefinition<ManualCredits.RecordInput, ManualCredits.ManualOutput, ProcessContext> qbManualCreditRecord() {
        return ManualCredits.record();
    }

    @Bean
    ProcessDefinition<TransferProcesses.ApprovalResultInput, ManualCredits.ManualOutput, ProcessContext>
        qbManualCreditApprovalResult() {
        return ManualCredits.approvalResult();
    }

    @Bean
    EventSubscription<TransferProcesses.ApprovalResultInput> qbManualCreditApprovedSubscription(
        ProcessDefinition<TransferProcesses.ApprovalResultInput, ManualCredits.ManualOutput, ProcessContext>
            qbManualCreditApprovalResult) {
        return EventSubscription.of("qb.topup-manual-approved", ApprovalProcesses.APPROVED_EVENT,
            qbManualCreditApprovalResult, TransferProcesses::resultInput);
    }

    @Bean
    EventSubscription<TransferProcesses.ApprovalResultInput> qbManualCreditRejectedSubscription(
        ProcessDefinition<TransferProcesses.ApprovalResultInput, ManualCredits.ManualOutput, ProcessContext>
            qbManualCreditApprovalResult) {
        return EventSubscription.of("qb.topup-manual-rejected", ApprovalProcesses.REJECTED_EVENT,
            qbManualCreditApprovalResult, TransferProcesses::resultInput);
    }

    @Bean
    ProcessDefinition<TransferProcesses.ApprovalResultInput, BankTopUps.BankOutput, ProcessContext>
        qbBankTopUpApprovalResult() {
        return BankTopUps.approvalResult();
    }

    @Bean
    ProcessDefinition<TopUpProcesses.TopUpRef, BankTopUps.BankOutput, ProcessContext> qbBankTopUpExpire() {
        return BankTopUps.expire();
    }

    @Bean
    EventSubscription<TransferProcesses.ApprovalResultInput> qbBankTopUpApprovedSubscription(
        ProcessDefinition<TransferProcesses.ApprovalResultInput, BankTopUps.BankOutput, ProcessContext>
            qbBankTopUpApprovalResult) {
        return EventSubscription.of("qb.topup-bank-approved", ApprovalProcesses.APPROVED_EVENT,
            qbBankTopUpApprovalResult, TransferProcesses::resultInput);
    }

    @Bean
    EventSubscription<TransferProcesses.ApprovalResultInput> qbBankTopUpRejectedSubscription(
        ProcessDefinition<TransferProcesses.ApprovalResultInput, BankTopUps.BankOutput, ProcessContext>
            qbBankTopUpApprovalResult) {
        return EventSubscription.of("qb.topup-bank-rejected", ApprovalProcesses.REJECTED_EVENT,
            qbBankTopUpApprovalResult, TransferProcesses::resultInput);
    }

    /**
     * Every day at 19:23 UTC (04:23 in Tokyo): the bank top-ups still waiting for money 30 days after they were asked
     * for, each expired by {@code QB_TOPUP_BANK_EXPIRE} in a transaction of its own (platform decision D42).
     */
    @Bean
    JobDefinition<TopUpProcesses.TopUpRef> qbBankTopUpExpireJob(
        ProcessDefinition<TopUpProcesses.TopUpRef, BankTopUps.BankOutput, ProcessContext> qbBankTopUpExpire) {
        return JobDefinition.forEach(BankTopUps.EXPIRE_JOB, "0 23 19 * * *", ZoneOffset.UTC,
                JobItems.template(BankTopUps.EXPIRE_TEMPLATE, scheduledTime -> Map.of(
                    "createdBefore", scheduledTime.minus(BankTransfers.EXPIRES_AFTER)), "topUpId"),
                qbBankTopUpExpire,
                (scheduledTime, row) -> new TopUpProcesses.TopUpRef(String.valueOf(row.get("topUpId"))))
            .maxItems(BankTransfers.EXPIRE_BATCH);
    }

    @Bean
    ProcessDefinition<Reconciliation.ReconcileInput, Reconciliation.ReconcileOutput, ProcessContext>
        qbReconcileRun(@org.springframework.beans.factory.annotation.Value("${jabiz.fiscal-year-zone:UTC}") String zone) {
        java.time.ZoneId zoneId;
        try {
            zoneId = java.time.ZoneId.of(zone);
        } catch (RuntimeException e) {
            zoneId = java.time.ZoneOffset.UTC;
        }
        return Reconciliation.process(zoneId);
    }

    // ---- Stripe's events -------------------------------------------------------------------------------------------

    @Bean
    EventSubscription<TopUpEvents.InboundRef> qbTopUpConfirmSubscription(
        ProcessDefinition<TopUpEvents.InboundRef, TopUpCrediting.Outcome, ProcessContext> qbTopUpConfirm) {
        return inbound(TopUpEvents.CONFIRM_CONSUMER, StripeService.CHECKOUT_COMPLETED, qbTopUpConfirm);
    }

    @Bean
    EventSubscription<TopUpEvents.InboundRef> qbTopUpExpireSubscription(
        ProcessDefinition<TopUpEvents.InboundRef, TopUpCrediting.Outcome, ProcessContext> qbTopUpExpire) {
        return inbound(TopUpEvents.EXPIRE_CONSUMER, StripeService.CHECKOUT_EXPIRED, qbTopUpExpire);
    }

    @Bean
    EventSubscription<TopUpEvents.InboundRef> qbTopUpRefundSubscription(
        ProcessDefinition<TopUpEvents.InboundRef, TopUpClawback.ClawbackOutput, ProcessContext> qbTopUpRefunded) {
        return inbound(TopUpClawback.REFUND_CONSUMER, StripeService.CHARGE_REFUNDED, qbTopUpRefunded);
    }

    @Bean
    EventSubscription<TopUpEvents.InboundRef> qbTopUpDisputeOpenSubscription(
        ProcessDefinition<TopUpEvents.InboundRef, TopUpClawback.ClawbackOutput, ProcessContext>
            qbTopUpDisputeOpened) {
        return inbound(TopUpClawback.DISPUTE_OPEN_CONSUMER, StripeService.DISPUTE_CREATED, qbTopUpDisputeOpened);
    }

    @Bean
    EventSubscription<TopUpEvents.InboundRef> qbTopUpDisputeCloseSubscription(
        ProcessDefinition<TopUpEvents.InboundRef, TopUpClawback.ClawbackOutput, ProcessContext>
            qbTopUpDisputeClosed) {
        return inbound(TopUpClawback.DISPUTE_CLOSE_CONSUMER, StripeService.DISPUTE_CLOSED, qbTopUpDisputeClosed);
    }

    private static EventSubscription<TopUpEvents.InboundRef> inbound(String consumer, String type,
        ProcessDefinition<TopUpEvents.InboundRef, ?, ?> process) {
        return EventSubscription.of(consumer, InboundEvents.type(StripeService.PROVIDER, type), process,
            TopUpEvents::input);
    }

    // ---- scheduled jobs --------------------------------------------------------------------------------------------

    /**
     * Every hour at minute 17 (D-Q6-4): the open top-ups whose checkout expired an hour ago without word from Stripe
     * (a lost event), each asked about at Stripe by {@code QB_TOPUP_CHECK} in a transaction of its own (platform
     * decision D42); one asked within six hours is left alone.
     */
    @Bean
    JobDefinition<TopUpProcesses.TopUpRef> qbTopUpStaleJob(
        ProcessDefinition<TopUpProcesses.TopUpRef, TopUpProcesses.TopUpOutput, ProcessContext> qbTopUpCheck) {
        return JobDefinition.forEach(TopUpProcesses.STALE_JOB, "0 17 * * * *", ZoneOffset.UTC,
                JobItems.template(TopUpProcesses.STALE_TEMPLATE, scheduledTime -> Map.of(
                    "expiredBefore", scheduledTime.minus(WalletLimits.CHECK_AFTER_EXPIRY),
                    "askedBefore", scheduledTime.minus(WalletLimits.CHECK_AGAIN_AFTER)), "topUpId"),
                qbTopUpCheck,
                (scheduledTime, row) -> new TopUpProcesses.TopUpRef(String.valueOf(row.get("topUpId"))))
            .maxItems(WalletLimits.STALE_BATCH);
    }

    /**
     * Every day at 18:37 UTC (03:37 in Tokyo), F-06. Only the end-to-end tests run it more often
     * ({@code QB_RECONCILE_RUN_CRON}: the journal export waits for a clean run; refused next to live mode,
     * {@link TransferScheduleCheck}).
     */
    @Bean
    JobDefinition<Reconciliation.ReconcileInput> qbReconcileJob(
        ProcessDefinition<Reconciliation.ReconcileInput, Reconciliation.ReconcileOutput, ProcessContext>
            qbReconcileRun,
        @Value("${" + Reconciliation.RUN_CRON_SETTING + ":" + Reconciliation.RUN_CRON + "}") String cron) {
        return JobDefinition.cron(Reconciliation.JOB, cron.strip(), ZoneOffset.UTC, qbReconcileRun,
            Reconciliation.ReconcileInput::new);
    }
}
