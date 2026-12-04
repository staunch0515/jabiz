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
}
