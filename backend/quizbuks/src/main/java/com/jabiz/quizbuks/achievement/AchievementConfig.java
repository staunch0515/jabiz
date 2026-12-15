package com.jabiz.quizbuks.achievement;

import com.jabiz.context.RequestContext;
import com.jabiz.dataset.DatasetDefinition;
import com.jabiz.dictionary.StaticDictionary;
import com.jabiz.entity.EntityDefinition;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.quizbuks.QbPermissions;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * The achievements (Q118a2): the entity, the platform's dataset (read with {@code qb.admin.trees.read}, written by the
 * processes only), the Sponsor's own catalog (read only, for the templates) and the processes.
 */
@Configuration
public class AchievementConfig {

    private final String poolRef;

    AchievementConfig(@Value("${jabiz.storage.default-pool-ref:default}") String poolRef) {
        this.poolRef = poolRef;
    }

    @Bean
    EntityDefinition qbAchievementEntity() {
        return QbAchievements.ENTITY;
    }

    @Bean
    DatasetDefinition qbAchievementDataset() {
        return DatasetDefinition.define(QbAchievements.DEFAULT_DATASET, d -> d
            .targetEntityType(QbAchievements.ACHIEVEMENT)
            .asDefault()
            .permissions(QbPermissions.TREES_READ, QbPermissions.SPONSOR_VIEW_WRITE)
            .policy(p -> p.processOnlyWrites())
            .storage(s -> s.driver("r2dbc-postgresql").connectionPoolRef(poolRef)));
    }

    @Bean
    DatasetDefinition qbSponsorAchievementDataset() {
        return DatasetDefinition.define(QbAchievements.SPONSOR_DATASET, d -> d
            .targetEntityType(QbAchievements.ACHIEVEMENT)
            .permissions(QbPermissions.SPONSOR_ME, QbPermissions.SPONSOR_VIEW_WRITE)
            .policy(p -> p.readOnly(true).allowTimeTravel(false))
            .storage(s -> s.driver("r2dbc-postgresql").connectionPoolRef(poolRef))
            .scope(s -> s.fromContext("ownerId", "actorId", RequestContext::actorId)));
    }

    /**
     * The official Sponsor's user id, public (a public certificate of the platform's map is issued by the official
     * Sponsor, the requester 2026-12-15: its logo and page): the row of that one parameter, its key and value only. An
     * id of a Sponsor that publishes is no secret: the Sponsor's page and the search already name the Sponsor.
     */
    @Bean
    DatasetDefinition qbPublicOfficialSponsorDataset() {
        return DatasetDefinition.define(QbAchievements.PUBLIC_OFFICIAL_SPONSOR, d -> d
            .targetEntityType(com.jabiz.runtime.param.ParamEntities.ENTITY)
            .permissions(com.jabiz.runtime.param.ParamPermissions.READ, com.jabiz.runtime.param.ParamPermissions.WRITE)
            .policy(p -> p.readOnly(true).allowTimeTravel(false))
            .storage(s -> s.driver("r2dbc-postgresql").connectionPoolRef(poolRef))
            .scope(s -> s.fixed(com.jabiz.runtime.param.ParamEntities.KEY,
                com.jabiz.quizbuks.setup.QbParams.ACHIEVEMENT_OFFICIAL_OWNER))
            .publicRead(p -> p.fields(com.jabiz.runtime.param.ParamEntities.KEY,
                com.jabiz.runtime.param.ParamEntities.VALUE)));
    }

    @Bean
    EntityDefinition qbAchievementAwardEntity() {
        return QbAchievements.AWARD_ENTITY;
    }

    @Bean
    EntityDefinition qbAchievementAwardRevocationEntity() {
        return QbAchievements.AWARD_REVOCATION_ENTITY;
    }

    @Bean
    EntityDefinition qbAchievementTallyEntity() {
        return QbAchievements.TALLY_ENTITY;
    }

    @Bean
    DatasetDefinition qbAchievementAwardDataset() {
        return processOnly(QbAchievements.AWARD);
    }

    @Bean
    DatasetDefinition qbAchievementAwardRevocationDataset() {
        return processOnly(QbAchievements.AWARD_REVOCATION);
    }

    @Bean
    DatasetDefinition qbAchievementTallyDataset() {
        return processOnly(QbAchievements.TALLY);
    }

    /** Q118d: the caller's own awards, revocations and counts (a Taker's), read only, for the templates. */
    @Bean
    DatasetDefinition qbMyAchievementAwardDataset() {
        return mine(QbAchievements.MY_AWARDS, QbAchievements.AWARD, com.jabiz.quizbuks.tree.QbTrees.USER);
    }

    @Bean
    DatasetDefinition qbMyAchievementAwardRevocationDataset() {
        return mine(QbAchievements.MY_AWARD_REVOCATIONS, QbAchievements.AWARD_REVOCATION,
            com.jabiz.quizbuks.tree.QbTrees.USER);
    }

    @Bean
    DatasetDefinition qbMyAchievementTallyDataset() {
        return mine(QbAchievements.MY_TALLIES, QbAchievements.TALLY, null);
    }

    private DatasetDefinition processOnly(String entity) {
        return DatasetDefinition.define(QbAchievements.defaultDataset(entity), d -> d
            .targetEntityType(entity)
            .asDefault()
            .permissions(QbPermissions.TREES_READ, QbPermissions.SPONSOR_VIEW_WRITE)
            .policy(p -> p.processOnlyWrites())
            .storage(s -> s.driver("r2dbc-postgresql").connectionPoolRef(poolRef)));
    }

    @Bean
    DatasetDefinition qbMySponsorAchievementAwardDataset() {
        return mine(QbAchievements.MY_SPONSOR_AWARDS, QbAchievements.AWARD, com.jabiz.quizbuks.tree.QbTrees.SPONSOR);
    }

    @Bean
    DatasetDefinition qbMySponsorAchievementAwardRevocationDataset() {
        return mine(QbAchievements.MY_SPONSOR_AWARD_REVOCATIONS, QbAchievements.AWARD_REVOCATION,
            com.jabiz.quizbuks.tree.QbTrees.SPONSOR);
    }

    /** The caller's own rows; of one kind of subject when {@code subjectKind} is given (the tally has none). */
    private DatasetDefinition mine(String id, String entity, String subjectKind) {
        return DatasetDefinition.define(id, d -> d
            .targetEntityType(entity)
            .permissions(QbPermissions.TREES_READ, QbPermissions.SPONSOR_VIEW_WRITE)
            .policy(p -> p.readOnly(true).allowTimeTravel(false))
            .storage(s -> s.driver("r2dbc-postgresql").connectionPoolRef(poolRef))
            .scope(s -> {
                s.fromContext("subjectId", "actorId", RequestContext::actorId);
                if (subjectKind != null) {
                    s.fixed("subjectKind", subjectKind);
                }
            }));
    }

    @Bean
    StaticDictionary qbAchievementSourceDictionary() {
        return StaticDictionary.define(QbAchievements.SOURCE_DICTIONARY, d -> d
            .item(QbAchievements.NODE, "en", "A node lit", "zh", "点亮技能点", "ja", "スキルポイントの点灯")
            .item(QbAchievements.RECORD, "en", "The answers", "zh", "答题记录", "ja", "回答の記録"));
    }

    @Bean
    StaticDictionary qbAchievementStatusDictionary() {
        return StaticDictionary.define(QbAchievements.STATUS_DICTIONARY, d -> d
            .item(QbAchievements.ACTIVE, "en", "In use", "zh", "使用中", "ja", "使用中")
            .item(QbAchievements.RETIRED, "en", "Retired", "zh", "已停用", "ja", "停止済み"));
    }

    @Bean
    ProcessDefinition<AchievementProcesses.SaveInput, AchievementProcesses.AchievementOutput, ProcessContext>
        qbAchievementSave() {
        return AchievementProcesses.save();
    }

    @Bean
    ProcessDefinition<AchievementProcesses.RetireInput, AchievementProcesses.AchievementOutput, ProcessContext>
        qbAchievementRetire() {
        return AchievementProcesses.retire();
    }

    // ---- Q118d: achievements got from the answers ---------------------------------------------------------------

    @Bean
    ProcessDefinition<AchievementRecords.EvaluateInput, AchievementRecords.EvaluateOutput, ProcessContext>
        qbAchievementEvaluate() {
        return AchievementRecords.evaluate();
    }

    /** An award revoked: the rules may hold another way. */
    @Bean
    com.jabiz.event.EventSubscription<AchievementRecords.EvaluateInput> qbAchievementRecheckSubscription(
        ProcessDefinition<AchievementRecords.EvaluateInput, AchievementRecords.EvaluateOutput, ProcessContext>
            qbAchievementEvaluate) {
        return com.jabiz.event.EventSubscription.of(AchievementRecords.RECHECK_CONSUMER,
            AchievementRecords.RECHECK_EVENT, qbAchievementEvaluate, AchievementRecords::recheckInput);
    }

    /** Every minute: the people whose answers settled in the last minutes, and the lit records without an award. */
    @Bean
    com.jabiz.job.JobDefinition<AchievementRecords.EvaluateInput> qbAchievementRecordsJob(
        ProcessDefinition<AchievementRecords.EvaluateInput, AchievementRecords.EvaluateOutput, ProcessContext>
            qbAchievementEvaluate) {
        return job(AchievementRecords.JOB, AchievementRecords.JOB_CRON, qbAchievementEvaluate,
            scheduledTime -> scheduledTime.minus(AchievementRecords.WINDOW));
    }

    /** Once a day, everyone who ever answered an owner with a rule (whatever the minutes missed). */
    @Bean
    com.jabiz.job.JobDefinition<AchievementRecords.EvaluateInput> qbAchievementRecordsDailyJob(
        ProcessDefinition<AchievementRecords.EvaluateInput, AchievementRecords.EvaluateOutput, ProcessContext>
            qbAchievementEvaluate) {
        return job(AchievementRecords.DAILY_JOB, AchievementRecords.DAILY_CRON, qbAchievementEvaluate,
            scheduledTime -> java.time.Instant.EPOCH);
    }

    private static com.jabiz.job.JobDefinition<AchievementRecords.EvaluateInput> job(String id, String cron,
        ProcessDefinition<AchievementRecords.EvaluateInput, AchievementRecords.EvaluateOutput, ProcessContext> process,
        java.util.function.UnaryOperator<java.time.Instant> from) {
        return com.jabiz.job.JobDefinition.forEach(id, cron, java.time.ZoneOffset.UTC,
                com.jabiz.job.JobItems.template(AchievementRecords.DUE_TEMPLATE,
                    scheduledTime -> java.util.Map.of("from", from.apply(scheduledTime)), "itemKey"),
                process,
                (scheduledTime, row) -> new AchievementRecords.EvaluateInput(String.valueOf(row.get("subjectKind")),
                    String.valueOf(row.get("subjectId"))))
            .maxItems(10_000);
    }

    // ---- Q118d-2: revoking by hand, and judging now ---------------------------------------------------------------

    private static final ProcessDefinition<com.jabiz.quizbuks.tree.TreeProcesses.ApprovalResultInput,
        AchievementRevocations.RevokeOutput, ProcessContext> REVOKE_RESULT = AchievementRevocations.approvalResult();

    @Bean
    EntityDefinition qbAchievementRevokeRequestEntity() {
        return QbAchievements.REVOKE_REQUEST_ENTITY;
    }

    @Bean
    DatasetDefinition qbAchievementRevokeRequestDataset() {
        return processOnly(QbAchievements.REVOKE_REQUEST);
    }

    @Bean
    EntityDefinition qbAchievementReawardEntity() {
        return QbAchievements.REAWARD_ENTITY;
    }

    @Bean
    DatasetDefinition qbAchievementReawardDataset() {
        return processOnly(QbAchievements.REAWARD);
    }

    @Bean
    EntityDefinition qbAchievementReawardItemEntity() {
        return QbAchievements.REAWARD_ITEM_ENTITY;
    }

    @Bean
    DatasetDefinition qbAchievementReawardItemDataset() {
        return processOnly(QbAchievements.REAWARD_ITEM);
    }

    @Bean
    StaticDictionary qbAchievementRevocationKindDictionary() {
        return StaticDictionary.define(QbAchievements.REVOCATION_KIND_DICTIONARY, d -> d
            .item(QbAchievements.LIT, "en", "With its lit node", "zh", "随点亮撤销", "ja", "点灯の取り消しに伴う")
            .item(QbAchievements.MANUAL, "en", "By hand", "zh", "人工撤销", "ja", "手動の取り消し"));
    }

    @Bean
    StaticDictionary qbAchievementRevokeStatusDictionary() {
        return StaticDictionary.define(QbAchievements.REVOKE_STATUS_DICTIONARY, d -> d
            .item(QbAchievements.REVOKE_REVIEW, "en", "In review", "zh", "审核中", "ja", "審査中")
            .item(QbAchievements.REVOKE_DONE, "en", "Revoked", "zh", "已撤销", "ja", "取り消し済み")
            .item(QbAchievements.REVOKE_REJECTED, "en", "Rejected", "zh", "已驳回", "ja", "却下"));
    }

    @Bean
    StaticDictionary qbAchievementReawardStatusDictionary() {
        return StaticDictionary.define(QbAchievements.REAWARD_STATUS_DICTIONARY, d -> d
            .item(QbAchievements.RUNNING, "en", "Judging", "zh", "判断中", "ja", "判定中")
            .item(QbAchievements.DONE, "en", "Done", "zh", "已完成", "ja", "完了"));
    }

    @Bean
    com.jabiz.approval.ApprovalSubject qbAchievementAwardApprovalSubject() {
        return AchievementRevocations.subject();
    }

    @Bean
    ProcessDefinition<AchievementRevocations.RevokeInput, AchievementRevocations.RevokeOutput, ProcessContext>
        qbAchievementRevoke() {
        return AchievementRevocations.revoke();
    }

    @Bean
    ProcessDefinition<com.jabiz.quizbuks.tree.TreeProcesses.ApprovalResultInput, AchievementRevocations.RevokeOutput,
        ProcessContext> qbAchievementRevokeResult() {
        return REVOKE_RESULT;
    }

    @Bean
    com.jabiz.event.EventSubscription<com.jabiz.quizbuks.tree.TreeProcesses.ApprovalResultInput>
        qbAchievementAwardApprovedSubscription() {
        return com.jabiz.event.EventSubscription.of("qb.achievement-award-approved",
            com.jabiz.runtime.approval.ApprovalProcesses.APPROVED_EVENT, REVOKE_RESULT,
            AchievementRevocations::resultInput);
    }

    @Bean
    com.jabiz.event.EventSubscription<com.jabiz.quizbuks.tree.TreeProcesses.ApprovalResultInput>
        qbAchievementAwardRejectedSubscription() {
        return com.jabiz.event.EventSubscription.of("qb.achievement-award-rejected",
            com.jabiz.runtime.approval.ApprovalProcesses.REJECTED_EVENT, REVOKE_RESULT,
            AchievementRevocations::resultInput);
    }

    @Bean
    ProcessDefinition<AchievementReawards.ReawardInput, AchievementReawards.ReawardOutput, ProcessContext>
        qbAchievementReaward() {
        return AchievementReawards.reaward();
    }

    @Bean
    ProcessDefinition<AchievementReawards.ItemInput, AchievementReawards.ItemOutput, ProcessContext>
        qbAchievementReawardItem() {
        return AchievementReawards.item();
    }

    /** Every minute: the people of the running reawards not judged yet, and the reawards with no one left. */
    @Bean
    com.jabiz.job.JobDefinition<AchievementReawards.ItemInput> qbAchievementReawardJob(
        ProcessDefinition<AchievementReawards.ItemInput, AchievementReawards.ItemOutput, ProcessContext>
            qbAchievementReawardItem) {
        return com.jabiz.job.JobDefinition.forEach(AchievementReawards.JOB, AchievementReawards.JOB_CRON,
                java.time.ZoneOffset.UTC,
                com.jabiz.job.JobItems.template(AchievementReawards.DUE_TEMPLATE, scheduledTime -> java.util.Map.of(),
                    "itemKey"),
                qbAchievementReawardItem,
                (scheduledTime, row) -> new AchievementReawards.ItemInput(String.valueOf(row.get("reawardId")),
                    row.get("subjectId") == null ? null : String.valueOf(row.get("subjectId"))))
            .maxItems(10_000);
    }
}
