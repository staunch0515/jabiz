package com.jabiz.quizbuks.operator;

import com.jabiz.context.RequestContext;
import com.jabiz.dataset.DatasetDefinition;
import com.jabiz.approval.ApprovalSubject;
import com.jabiz.dictionary.StaticDictionary;
import com.jabiz.document.DocumentLayout;
import com.jabiz.event.EventSubscription;
import com.jabiz.job.JobDefinition;
import com.jabiz.job.JobItems;
import com.jabiz.quizbuks.wallet.Reconciliation;
import com.jabiz.quizbuks.wallet.TransferProcesses;
import com.jabiz.runtime.approval.ApprovalProcesses;
import com.jabiz.entity.EntityDefinition;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.identity.AccountEditing;
import com.jabiz.quizbuks.identity.BanProcesses;
import com.jabiz.quizbuks.publishing.PublicationAdmin;
import com.jabiz.quizbuks.publishing.PublicationOutput;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.properties.bind.Bindable;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;

import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * Registers operators (docs/quizbuks/plans/Q48-operators.md, Q48a): the four entities and their default datasets,
 * read by headquarters ({@code qb.admin.operators.read}) and written by the processes only; the three dictionaries;
 * headquarters' processes ({@link OperatorProcesses}) and the operator's acts (the takedowns of
 * {@link PublicationAdmin} and the bans of {@link BanProcesses}, each in the operator's form). Operators read their
 * own data through templates ({@code queries/qb/operator}), never through these datasets.
 */
@Configuration
public class OperatorConfig {

    private final String poolRef;
    private final ZoneId zone;
    private final int maxLines;

    OperatorConfig(@Value("${jabiz.storage.default-pool-ref:default}") String poolRef,
        @Value("${jabiz.fiscal-year-zone:UTC}") String zone,
        @Value("${quizbuks.operator-settlement.max-lines:" + OperatorSettlements.MAX_LINES + "}") int maxLines) {
        this.poolRef = poolRef;
        this.maxLines = maxLines;
        ZoneId zoneId;
        try {
            zoneId = ZoneId.of(zone);
        } catch (RuntimeException e) {
            zoneId = ZoneOffset.UTC;
        }
        this.zone = zoneId;
    }

    private DatasetDefinition defaultDataset(String entity) {
        return DatasetDefinition.define(QbOperators.defaultDataset(entity), d -> d
            .targetEntityType(entity)
            .asDefault()
            .permissions(QbPermissions.OPERATORS_READ, QbPermissions.SPONSOR_VIEW_WRITE)
            .policy(p -> p.processOnlyWrites())
            .storage(s -> s.driver("r2dbc-postgresql").connectionPoolRef(poolRef)));
    }

    @Bean
    EntityDefinition qbOperatorEntity() {
        return QbOperators.OPERATOR_ENTITY;
    }

    @Bean
    EntityDefinition qbOperatorMemberEntity() {
        return QbOperators.MEMBER_ENTITY;
    }

    @Bean
    EntityDefinition qbSponsorOperatorEntity() {
        return QbOperators.ASSIGNMENT_ENTITY;
    }

    @Bean
    EntityDefinition qbReviewSpotCheckEntity() {
        return QbOperators.SPOT_CHECK_ENTITY;
    }

    @Bean
    DatasetDefinition qbOperatorDataset() {
        return defaultDataset(QbOperators.OPERATOR);
    }

    /**
     * Q119h (board S4): an operator's name, for the public trial page ("这份体验由…为你准备"), read only through the
     * public trial template, which names the operator of the trial asked for by its random key.
     */
    @Bean
    DatasetDefinition qbPublicOperatorDataset() {
        return DatasetDefinition.define(QbOperators.PUBLIC_DATASET, d -> d
            .targetEntityType(QbOperators.OPERATOR)
            // Operators that run: a suspended one's trial names nobody (the page names the platform).
            .scope(s -> s.fixed("status", QbOperators.ACTIVE))
            // Package 3: the name in the other languages, for a visitor reading one of them.
            .publicRead(p -> p.fields("operatorId", "name", "nameTranslations", "defaultForNew"))
            .permissions(QbPermissions.OPERATORS_READ, QbPermissions.SPONSOR_VIEW_WRITE)
            .policy(p -> p.readOnly(true).allowTimeTravel(false))
            .storage(s -> s.driver("r2dbc-postgresql").connectionPoolRef(poolRef)));
    }

    @Bean
    EntityDefinition qbOperatorPushCodeEntity() {
        return QbOperators.PUSH_CODE_ENTITY;
    }

    @Bean
    DatasetDefinition qbOperatorPushCodeDataset() {
        return defaultDataset(QbOperators.PUSH_CODE);
    }

    /**
     * Q124 (boards ㉕+, ㉕+c): a push code as the page it opens shows it before anyone signs in, read only through the
     * public template {@code qb.public.push-code} by the code asked for. Every code, stopped ones too (the page says
     * the link no longer works); a code is random (50 bits), so the codes cannot be walked through.
     */
    @Bean
    DatasetDefinition qbPublicOperatorPushCodeDataset() {
        return DatasetDefinition.define(PushCodes.PUBLIC_DATASET, d -> d
            .targetEntityType(QbOperators.PUSH_CODE)
            .publicRead(p -> p.allRows().fields("code", "operatorId", "stoppedAt"))
            .permissions(QbPermissions.OPERATORS_READ, QbPermissions.SPONSOR_VIEW_WRITE)
            .policy(p -> p.readOnly(true).allowTimeTravel(false))
            .storage(s -> s.driver("r2dbc-postgresql").connectionPoolRef(poolRef)));
    }

    /**
     * Q124 (board O1 "扫码打开"): the visitors who opened a push code's page, once a day each, owned by the code's
     * operator (the template {@code qb.operator.recruit} sums its own codes').
     */
    @Bean
    com.jabiz.dataset.PublicCounter qbPushCodeOpens() {
        return com.jabiz.dataset.PublicCounter.define(PushCodes.OPENS,
            c -> c.keys(PushCodes.PUBLIC_DATASET, "code").owner("operatorId").zone(zone.getId()));
    }

    @Bean
    ProcessDefinition<PushCodes.IssueInput, PushCodes.IssueOutput, ProcessContext> qbOperatorPushCodeIssue() {
        return PushCodes.issue();
    }

    @Bean
    DatasetDefinition qbOperatorMemberDataset() {
        return defaultDataset(QbOperators.MEMBER);
    }

    @Bean
    DatasetDefinition qbSponsorOperatorDataset() {
        return defaultDataset(QbOperators.ASSIGNMENT);
    }

    @Bean
    DatasetDefinition qbReviewSpotCheckDataset() {
        return defaultDataset(QbOperators.SPOT_CHECK);
    }

    /**
     * The caller's own memberships, read only and without history: the operator's templates start from it to know
     * which operator the caller acts for ({@code qb.operator.use}).
     */
    @Bean
    DatasetDefinition qbOwnOperatorMemberDataset() {
        return DatasetDefinition.define(QbOperators.OWN_MEMBERSHIP_DATASET, d -> d
            .targetEntityType(QbOperators.MEMBER)
            .permissions(QbPermissions.OPERATOR_USE, QbPermissions.SPONSOR_VIEW_WRITE)
            .policy(p -> p.readOnly(true).allowTimeTravel(false))
            .storage(s -> s.driver("r2dbc-postgresql").connectionPoolRef(poolRef))
            .scope(s -> s.fromContext("userId", "actorId", context -> AccountEditing.uuidOrNull(context.actorId()))));
    }

    /**
     * The Sponsor's own assignment, read only and without history: the Sponsor app shows which operator looks after
     * the caller and how to reach it (F-S1b, {@code qb.sponsor.operator}).
     */
    @Bean
    DatasetDefinition qbOwnSponsorOperatorDataset() {
        return DatasetDefinition.define(QbOperators.OWN_ASSIGNMENT_DATASET, d -> d
            .targetEntityType(QbOperators.ASSIGNMENT)
            .permissions(QbPermissions.SPONSOR_ME, QbPermissions.SPONSOR_VIEW_WRITE)
            .policy(p -> p.readOnly(true).allowTimeTravel(false))
            .storage(s -> s.driver("r2dbc-postgresql").connectionPoolRef(poolRef))
            .scope(s -> s.fromContext("userId", "actorId", RequestContext::actorId)));
    }

    @Bean
    StaticDictionary qbOperatorStatusDictionary() {
        return StaticDictionary.define(QbOperators.STATUS_DICTIONARY, d -> d
            .item(QbOperators.ACTIVE, "en", "Active", "zh", "运营中", "ja", "稼働中")
            .item(QbOperators.SUSPENDED, "en", "Suspended", "zh", "已停用", "ja", "停止中"));
    }

    @Bean
    StaticDictionary qbOperatorCollectionDictionary() {
        return StaticDictionary.define(QbOperators.COLLECTION_DICTIONARY, d -> d
            .item(QbOperators.PLATFORM, "en", "Collected by the platform, settled monthly", "zh", "平台代收、按月结算",
                "ja", "プラットフォームが代理受領し月次で精算")
            .item(QbOperators.DIRECT, "en", "Collected by the operator", "zh", "运营商直接收款",
                "ja", "運営パートナーが直接受領"));
    }

    @Bean
    StaticDictionary qbSpotCheckResultDictionary() {
        return StaticDictionary.define(QbOperators.SPOT_CHECK_DICTIONARY, d -> d
            .item(QbOperators.CHECK_OK, "en", "Checked", "zh", "已抽查", "ja", "確認済み")
            .item(QbOperators.CHECK_PROBLEM, "en", "Problem", "zh", "有问题", "ja", "問題あり"));
    }

    // ---- headquarters ------------------------------------------------------------------------------------------------

    @Bean
    ProcessDefinition<OperatorProcesses.SaveInput, OperatorProcesses.SaveOutput, ProcessContext> qbOperatorSave() {
        return OperatorProcesses.save();
    }

    @Bean
    ProcessDefinition<OperatorProcesses.MemberInput, OperatorProcesses.MemberOutput, ProcessContext>
        qbOperatorMemberAdd() {
        return OperatorProcesses.memberAdd();
    }

    @Bean
    ProcessDefinition<OperatorProcesses.MemberRef, OperatorProcesses.MemberOutput, ProcessContext>
        qbOperatorMemberRemove() {
        return OperatorProcesses.memberRemove();
    }

    @Bean
    ProcessDefinition<OperatorProcesses.AssignInput, OperatorProcesses.AssignOutput, ProcessContext>
        qbSponsorOperatorAssign(com.jabiz.runtime.approval.ApprovalScopeMoveSettings moves) {
        // The platform's single-call limit of moving approvals (jabiz.approval.scope-move.max-items, F-S1).
        return OperatorProcesses.assign(moves.maxItems());
    }

    @Bean
    ProcessDefinition<OperatorHealth.RunInput, OperatorHealth.RunOutput, ProcessContext> qbOperatorCheckRun() {
        return OperatorHealth.run();
    }

    /** F-S1: the daily check of the operators' structure. */
    @Bean
    com.jabiz.job.JobDefinition<OperatorHealth.RunInput> qbOperatorCheckJob(
        ProcessDefinition<OperatorHealth.RunInput, OperatorHealth.RunOutput, ProcessContext> qbOperatorCheckRun) {
        return com.jabiz.job.JobDefinition.cron(OperatorHealth.JOB, OperatorHealth.CRON, java.time.ZoneOffset.UTC,
            qbOperatorCheckRun, OperatorHealth.RunInput::new);
    }

    @Bean
    ProcessDefinition<OperatorHandover.Input, OperatorHandover.Output, ProcessContext> qbOperatorTaskHandover() {
        return OperatorHandover.handover();
    }

    @Bean
    ProcessDefinition<OperatorHandover.Move, OperatorHandover.Output, ProcessContext> qbOperatorTaskMove() {
        return OperatorHandover.move();
    }

    @Bean
    ProcessDefinition<OperatorProcesses.SpotCheckInput, OperatorProcesses.SpotCheckOutput, ProcessContext>
        qbReviewSpotCheck() {
        return OperatorProcesses.spotCheck();
    }

    // ---- the operator's own acts -------------------------------------------------------------------------------------

    /**
     * Q124 (board O1): the first passes of the gate quiz by the operator's own push codes, read only and only through
     * {@code qb.operator.recruits} (D64: the pass's code, through the codes' table, is the operator's).
     */
    @Bean
    DatasetDefinition qbOperatorRecruitPassDataset() {
        return DatasetDefinition.define(QbOperators.RECRUIT_PASS_DATASET, d -> d
            .targetEntityType(com.jabiz.quizbuks.play.QbPlay.SPONSOR_GATE_PASS)
            .permissions(QbPermissions.OPERATOR_USE, QbPermissions.PLAY_SYSTEM)
            .policy(p -> p.readOnly(true).allowTimeTravel(false))
            .scope(s -> s.withinEntryScope(QbOperators.SCOPE, "pushCode",
                com.jabiz.dataset.EntryScopeVia.of(QbOperators.PUSH_CODE, "code", "operatorId")))
            .storage(s -> s.driver("r2dbc-postgresql").connectionPoolRef(poolRef)));
    }

    /** Q124 (board O1): who the operator's push codes brought lately. */
    @Bean
    ProcessDefinition<OperatorRecruits.RecruitsInput, OperatorRecruits.RecruitsOutput, ProcessContext>
        qbOperatorRecruits() {
        return OperatorRecruits.recruits();
    }

    @Bean
    ProcessDefinition<OperatorProcesses.TeamInput, OperatorProcesses.TeamOutput, ProcessContext> qbOperatorTeam() {
        return OperatorProcesses.team();
    }

    @Bean
    ProcessDefinition<OperatorProcesses.MemberRef, OperatorProcesses.MemberOutput, ProcessContext>
        qbOperatorMemberDrop() {
        return OperatorProcesses.memberDrop();
    }

    @Bean
    ProcessDefinition<PublicationAdmin.AdminInput, PublicationOutput, ProcessContext> qbOperatorPublicationPause() {
        return PublicationAdmin.operatorPause();
    }

    @Bean
    ProcessDefinition<PublicationAdmin.AdminInput, PublicationOutput, ProcessContext> qbOperatorPublicationResume() {
        return PublicationAdmin.operatorResume();
    }

    @Bean
    ProcessDefinition<PublicationAdmin.AdminInput, PublicationOutput, ProcessContext> qbOperatorPublicationEnd() {
        return PublicationAdmin.operatorEnd();
    }

    /** As {@code QB_USER_BAN}: administrators (the roles the administration's entry accepts) are not banned. */
    @Bean
    ProcessDefinition<BanProcesses.BanInput, BanProcesses.BanOutput, ProcessContext> qbOperatorSponsorBan(
        Environment environment) {
        List<String> admins = Binder.get(environment).bind("jabiz.security.entries.admin.accepted-roles",
            Bindable.listOf(String.class)).orElse(List.of("*"));
        return BanProcesses.operatorBan(admins.stream().map(String::strip).filter(code -> !code.isEmpty())
            .collect(Collectors.toSet()));
    }

    @Bean
    ProcessDefinition<BanProcesses.UnbanInput, BanProcesses.BanOutput, ProcessContext> qbOperatorSponsorUnban() {
        return BanProcesses.operatorUnban();
    }

    // ---- Q48b: the monthly settlements ---------------------------------------------------------------------------------

    @Bean
    EntityDefinition qbOperatorSettlementEntity() {
        return OperatorSettlements.SETTLEMENT_ENTITY;
    }

    /** Finance reads them (and the operator through its own template); only the processes write them. */
    @Bean
    DatasetDefinition qbOperatorSettlementDataset() {
        return DatasetDefinition.define(QbOperators.defaultDataset(OperatorSettlements.SETTLEMENT), d -> d
            .targetEntityType(OperatorSettlements.SETTLEMENT)
            .asDefault()
            .permissions(QbPermissions.ADMIN_FINANCE_READ, QbPermissions.SPONSOR_VIEW_WRITE)
            .policy(p -> p.processOnlyWrites())
            .storage(s -> s.driver("r2dbc-postgresql").connectionPoolRef(poolRef)));
    }

    @Bean
    StaticDictionary qbOperatorSettlementStatusDictionary() {
        return StaticDictionary.define(OperatorSettlements.STATUS_DICTIONARY, d -> d
            .item(OperatorSettlements.ISSUED, "en", "Issued", "zh", "已出具", "ja", "発行済み")
            .item(OperatorSettlements.PAYING, "en", "Payment in approval", "zh", "付款审批中", "ja", "支払い承認待ち")
            .item(OperatorSettlements.PAID, "en", "Paid", "zh", "已付款", "ja", "支払い済み")
            .item(OperatorSettlements.CREDITED, "en", "Credited to the account", "zh", "已记入账户", "ja",
                "口座に記入済み"));
    }

    @Bean
    DocumentLayout qbOperatorSettlementLayout() {
        return OperatorSettlements.LAYOUT;
    }

    // ---- F-M12: the settlement lines -----------------------------------------------------------------------------

    @Bean
    EntityDefinition qbOperatorSettlementLineEntity() {
        return QbSettlementLines.LINE_ENTITY;
    }

    /** Finance reads every line (the operator its own through its own template); only the processes write them. */
    @Bean
    DatasetDefinition qbOperatorSettlementLineDataset() {
        return DatasetDefinition.define(QbSettlementLines.defaultDataset(), d -> d
            .targetEntityType(QbSettlementLines.LINE)
            .asDefault()
            .permissions(QbPermissions.ADMIN_FINANCE_READ, QbPermissions.SPONSOR_VIEW_WRITE)
            // One settlement writes its lines in one commit: the cap's, which they never exceed (the platform's default is 100).
            .policy(p -> p.processOnlyWrites().maxWriteBatchSize(Math.max(maxLines, 100)))
            .storage(s -> s.driver("r2dbc-postgresql").connectionPoolRef(poolRef)));
    }

    /** The operator reads only its own lines (D64): limited to the session's entry scope by the line's operator. */
    @Bean
    DatasetDefinition qbOperatorOwnSettlementLineDataset() {
        return DatasetDefinition.define(QbSettlementLines.OPERATOR_DATASET, d -> d
            .targetEntityType(QbSettlementLines.LINE)
            .permissions(QbPermissions.OPERATOR_USE, QbPermissions.SPONSOR_VIEW_WRITE)
            .policy(p -> p.readOnly(true).allowTimeTravel(false))
            .scope(s -> s.withinEntryScope(QbOperators.SCOPE, "operatorId"))
            .storage(s -> s.driver("r2dbc-postgresql").connectionPoolRef(poolRef)));
    }

    /**
     * F-M14b: the reconciliation's items of the operator's own sponsors (D64, through the sponsor's assignment), read
     * only and only by {@code qb.operator.recon-notes}; see {@link Reconciliation#OPERATOR_ITEM_DATASET}.
     */
    @Bean
    DatasetDefinition qbOperatorReconItemDataset() {
        return DatasetDefinition.define(Reconciliation.OPERATOR_ITEM_DATASET, d -> d
            .targetEntityType(Reconciliation.ITEM_ENTITY_NAME)
            .permissions(QbPermissions.RECONCILE, QbPermissions.SPONSOR_VIEW_WRITE)
            .policy(p -> p.readOnly(true).allowTimeTravel(false))
            .scope(OperatorScopes.of(Reconciliation.ITEM_ENTITY_NAME))
            .storage(s -> s.driver("r2dbc-postgresql").connectionPoolRef(poolRef)));
    }

    @Bean
    StaticDictionary qbOperatorSettlementLineKindDictionary() {
        return StaticDictionary.define(QbSettlementLines.KIND_DICTIONARY, d -> d
            .item(QbSettlementLines.CHARGE, "en", "Fee", "zh", "费用", "ja", "料金")
            .item(QbSettlementLines.VOID, "en", "Voided fee", "zh", "作废费用", "ja", "取消料金")
            .item(QbSettlementLines.GIFT, "en", "Granted credit", "zh", "赠送额度", "ja", "付与クレジット"));
    }

    /** Accounting evidence: ten years from the end of its fiscal year (as the platform fees). */
    @Bean
    com.jabiz.retention.RetentionPolicy qbOperatorSettlementLineRetention() {
        return com.jabiz.retention.RetentionPolicy.of(QbSettlementLines.LINE)
            .keep(java.time.Period.ofYears(10)).from("occurredAt").afterFiscalYearEnd();
    }

    @Bean
    ApprovalSubject qbOperatorSettlementApprovalSubject() {
        return ApprovalSubject.define(OperatorSettlements.APPROVAL_SUBJECT, s -> s.entity(OperatorSettlements.SETTLEMENT)
            .bool("operatorPayment").number("amount").text("operatorId"));
    }

    @Bean
    ProcessDefinition<OperatorSettlements.RunInput, OperatorSettlements.SettlementOutput, ProcessContext>
        qbOperatorSettlementRun(@Value("${quizbuks.operator-settlement.max-lines:"
            + OperatorSettlements.MAX_LINES + "}") int maxLines) {
        return OperatorSettlements.run(zone, maxLines);
    }

    @Bean
    ProcessDefinition<OperatorSettlements.WaitingInput, OperatorSettlements.WaitingOutput, ProcessContext>
        qbOperatorSettlementsWaiting() {
        return OperatorSettlements.waiting(zone);
    }

    @Bean
    ProcessDefinition<OperatorSettlements.StatementInput, OperatorSettlements.SettlementOutput, ProcessContext>
        qbOperatorSettlementStatement() {
        return OperatorSettlements.statement();
    }

    @Bean
    ProcessDefinition<OperatorSettlements.PayInput, OperatorSettlements.SettlementOutput, ProcessContext>
        qbOperatorSettlementPay() {
        return OperatorSettlements.pay();
    }

    @Bean
    ProcessDefinition<TransferProcesses.ApprovalResultInput, OperatorSettlements.SettlementOutput, ProcessContext>
        qbOperatorSettlementApprovalResult() {
        return OperatorSettlements.approvalResult();
    }

    @Bean
    EventSubscription<TransferProcesses.ApprovalResultInput> qbOperatorSettlementApprovedSubscription(
        ProcessDefinition<TransferProcesses.ApprovalResultInput, OperatorSettlements.SettlementOutput, ProcessContext>
            qbOperatorSettlementApprovalResult) {
        return EventSubscription.of("qb.operator-settlement-approved", ApprovalProcesses.APPROVED_EVENT,
            qbOperatorSettlementApprovalResult, TransferProcesses::resultInput);
    }

    @Bean
    EventSubscription<TransferProcesses.ApprovalResultInput> qbOperatorSettlementRejectedSubscription(
        ProcessDefinition<TransferProcesses.ApprovalResultInput, OperatorSettlements.SettlementOutput, ProcessContext>
            qbOperatorSettlementApprovalResult) {
        return EventSubscription.of("qb.operator-settlement-rejected", ApprovalProcesses.REJECTED_EVENT,
            qbOperatorSettlementApprovalResult, TransferProcesses::resultInput);
    }

    /**
     * Every day at 02:13 in the fiscal year's zone except the 1st ({@code quizbuks.operator-settlement.cron},
     * {@code QUIZBUKS_OPERATOR_SETTLEMENT_CRON}; F-M12 b, plan §3.1): each operator's earliest month that has ended
     * without a settlement, one operator a transaction. A month that is stuck (its previous step not done, a failure) stays
     * the one taken until it is settled, then the next day takes the one after it; the data decides what is taken, not
     * the time. An hour later than the monthly run it replaces (01:13 Tokyo) on purpose: the distribution fees (00:37) and
     * the invoices (01:17) of the day come first.
     */
    @Bean
    JobDefinition<OperatorSettlements.RunInput> qbOperatorSettlementJob(
        ProcessDefinition<OperatorSettlements.RunInput, OperatorSettlements.SettlementOutput, ProcessContext>
            qbOperatorSettlementRun,
        @Value("${quizbuks.operator-settlement.cron:0 13 2 2-31 * *}") String cron) {
        return JobDefinition.forEach(OperatorSettlements.JOB, cron, zone,
                JobItems.template(OperatorSettlements.DUE_TEMPLATE, scheduledTime -> Map.of("current",
                    OperatorSettlements.currentMonth(scheduledTime, zone), "zone", zone.getId()), "operatorId"),
                qbOperatorSettlementRun,
                (scheduledTime, row) -> new OperatorSettlements.RunInput(String.valueOf(row.get("operatorId")),
                    String.valueOf(row.get("month"))))
            .maxItems(1_000);
    }

    // ---- Q48e-2: plans, accounts and withdrawals -------------------------------------------------------------------

    @Bean
    EntityDefinition qbOperatorPlanEntity() {
        return OperatorPlans.PLAN_ENTITY;
    }

    /** Headquarters reads the changes (the operator through its own template); only the processes write them. */
    @Bean
    DatasetDefinition qbOperatorPlanDataset() {
        return defaultDataset(OperatorPlans.PLAN);
    }

    @Bean
    EntityDefinition qbOperatorBankAccountEntity() {
        return OperatorWithdrawals.BANK_ACCOUNT_ENTITY;
    }

    @Bean
    EntityDefinition qbOperatorWithdrawalEntity() {
        return OperatorWithdrawals.WITHDRAWAL_ENTITY;
    }

    /** Finance reads the accounts and withdrawals (the operator through its own templates). */
    @Bean
    DatasetDefinition qbOperatorBankAccountDataset() {
        return financeDataset(OperatorWithdrawals.BANK_ACCOUNT);
    }

    @Bean
    DatasetDefinition qbOperatorWithdrawalDataset() {
        return financeDataset(OperatorWithdrawals.WITHDRAWAL);
    }

    private DatasetDefinition financeDataset(String entity) {
        return DatasetDefinition.define(QbOperators.defaultDataset(entity), d -> d
            .targetEntityType(entity)
            .asDefault()
            .permissions(QbPermissions.ADMIN_FINANCE_READ, QbPermissions.SPONSOR_VIEW_WRITE)
            .policy(p -> p.processOnlyWrites())
            .storage(s -> s.driver("r2dbc-postgresql").connectionPoolRef(poolRef)));
    }

    @Bean
    StaticDictionary qbOperatorPlanDictionary() {
        return StaticDictionary.define(OperatorPlans.PLAN_DICTIONARY, d -> d
            .item("1", "en", "Plan 1", "zh", "方案 1", "ja", "プラン 1")
            .item("2", "en", "Plan 2", "zh", "方案 2", "ja", "プラン 2")
            .item("3", "en", "Plan 3", "zh", "方案 3", "ja", "プラン 3")
            .item("4", "en", "Plan 4", "zh", "方案 4", "ja", "プラン 4")
            .item("5", "en", "Plan 5", "zh", "方案 5", "ja", "プラン 5"));
    }

    @Bean
    StaticDictionary qbOperatorPlanStatusDictionary() {
        return StaticDictionary.define(OperatorPlans.STATUS_DICTIONARY, d -> d
            .item(OperatorPlans.PENDING, "en", "Waiting for approval", "zh", "待审批", "ja", "承認待ち")
            .item(OperatorPlans.APPROVED, "en", "Approved", "zh", "已批准", "ja", "承認済み")
            .item(OperatorPlans.REJECTED, "en", "Rejected", "zh", "已驳回", "ja", "却下"));
    }

    @Bean
    StaticDictionary qbOperatorWithdrawalStatusDictionary() {
        return StaticDictionary.define(OperatorWithdrawals.STATUS_DICTIONARY, d -> d
            .item(OperatorWithdrawals.REQUESTED, "en", "Asked for", "zh", "已申请", "ja", "申請済み")
            .item(OperatorWithdrawals.PAYING, "en", "Payment in approval", "zh", "付款审批中", "ja", "支払い承認待ち")
            .item(OperatorWithdrawals.PAID, "en", "Paid", "zh", "已付款", "ja", "支払い済み")
            .item(OperatorWithdrawals.REJECTED, "en", "Rejected", "zh", "已驳回", "ja", "却下")
            .item(OperatorWithdrawals.CANCELLED, "en", "Cancelled", "zh", "已取消", "ja", "取消済み"));
    }

    @Bean
    ApprovalSubject qbOperatorPlanApprovalSubject() {
        return ApprovalSubject.define(OperatorPlans.APPROVAL_SUBJECT, s -> s.entity(OperatorPlans.PLAN)
            .bool("operatorPlan"));
    }

    @Bean
    ApprovalSubject qbOperatorWithdrawalApprovalSubject() {
        return ApprovalSubject.define(OperatorWithdrawals.APPROVAL_SUBJECT, s -> s.entity(OperatorWithdrawals.WITHDRAWAL)
            .bool("operatorWithdrawal").number("amount").text("operatorId"));
    }

    @Bean
    ProcessDefinition<OperatorPlans.SetInput, OperatorPlans.PlanOutput, ProcessContext> qbOperatorPlanSet() {
        return OperatorPlans.set(zone);
    }

    @Bean
    ProcessDefinition<TransferProcesses.ApprovalResultInput, OperatorPlans.PlanOutput, ProcessContext>
        qbOperatorPlanApprovalResult() {
        return OperatorPlans.approvalResult();
    }

    @Bean
    EventSubscription<TransferProcesses.ApprovalResultInput> qbOperatorPlanApprovedSubscription(
        ProcessDefinition<TransferProcesses.ApprovalResultInput, OperatorPlans.PlanOutput, ProcessContext>
            qbOperatorPlanApprovalResult) {
        return EventSubscription.of("qb.operator-plan-approved", ApprovalProcesses.APPROVED_EVENT,
            qbOperatorPlanApprovalResult, TransferProcesses::resultInput);
    }

    @Bean
    EventSubscription<TransferProcesses.ApprovalResultInput> qbOperatorPlanRejectedSubscription(
        ProcessDefinition<TransferProcesses.ApprovalResultInput, OperatorPlans.PlanOutput, ProcessContext>
            qbOperatorPlanApprovalResult) {
        return EventSubscription.of("qb.operator-plan-rejected", ApprovalProcesses.REJECTED_EVENT,
            qbOperatorPlanApprovalResult, TransferProcesses::resultInput);
    }

    // ---- F-M4: the operator's account to its direct Sponsor ----------------------------------------------------------

    @Bean
    EntityDefinition qbOperatorTransferEntity() {
        return OperatorTransfers.TRANSFER_ENTITY;
    }

    /** Finance reads the transfers (the operator through its own template); only the transfer writes them. */
    @Bean
    DatasetDefinition qbOperatorTransferDataset() {
        return financeDataset(OperatorTransfers.TRANSFER_ENTITY_NAME);
    }

    @Bean
    ProcessDefinition<OperatorTransfers.TransferInput, OperatorTransfers.TransferOutput, ProcessContext>
        qbOperatorTransferToDirect() {
        return OperatorTransfers.transfer();
    }

    /** Accounting evidence: ten years from the end of its fiscal year (as the platform fees). */
    @Bean
    com.jabiz.retention.RetentionPolicy qbOperatorTransferRetention() {
        return com.jabiz.retention.RetentionPolicy.of(OperatorTransfers.TRANSFER_ENTITY_NAME)
            .keep(java.time.Period.ofYears(10)).from("transferredAt").afterFiscalYearEnd();
    }

    @Bean
    ProcessDefinition<OperatorWithdrawals.BankAccountInput, OperatorWithdrawals.BankAccountOutput, ProcessContext>
        qbOperatorBankAccountSave() {
        return OperatorWithdrawals.saveBankAccount();
    }

    @Bean
    ProcessDefinition<OperatorWithdrawals.RequestInput, OperatorWithdrawals.WithdrawalOutput, ProcessContext>
        qbOperatorWithdrawalRequest() {
        return OperatorWithdrawals.request();
    }

    @Bean
    ProcessDefinition<OperatorWithdrawals.WithdrawalRef, OperatorWithdrawals.WithdrawalOutput, ProcessContext>
        qbOperatorWithdrawalCancel() {
        return OperatorWithdrawals.cancel();
    }

    @Bean
    ProcessDefinition<OperatorWithdrawals.PayInput, OperatorWithdrawals.WithdrawalOutput, ProcessContext>
        qbOperatorWithdrawalPay() {
        return OperatorWithdrawals.pay();
    }

    @Bean
    ProcessDefinition<OperatorWithdrawals.RejectInput, OperatorWithdrawals.WithdrawalOutput, ProcessContext>
        qbOperatorWithdrawalReject() {
        return OperatorWithdrawals.reject();
    }

    @Bean
    ProcessDefinition<TransferProcesses.ApprovalResultInput, OperatorWithdrawals.WithdrawalOutput, ProcessContext>
        qbOperatorWithdrawalApprovalResult() {
        return OperatorWithdrawals.approvalResult();
    }

    @Bean
    EventSubscription<TransferProcesses.ApprovalResultInput> qbOperatorWithdrawalApprovedSubscription(
        ProcessDefinition<TransferProcesses.ApprovalResultInput, OperatorWithdrawals.WithdrawalOutput, ProcessContext>
            qbOperatorWithdrawalApprovalResult) {
        return EventSubscription.of("qb.operator-withdrawal-approved", ApprovalProcesses.APPROVED_EVENT,
            qbOperatorWithdrawalApprovalResult, TransferProcesses::resultInput);
    }

    @Bean
    EventSubscription<TransferProcesses.ApprovalResultInput> qbOperatorWithdrawalRejectedSubscription(
        ProcessDefinition<TransferProcesses.ApprovalResultInput, OperatorWithdrawals.WithdrawalOutput, ProcessContext>
            qbOperatorWithdrawalApprovalResult) {
        return EventSubscription.of("qb.operator-withdrawal-rejected", ApprovalProcesses.REJECTED_EVENT,
            qbOperatorWithdrawalApprovalResult, TransferProcesses::resultInput);
    }
}
