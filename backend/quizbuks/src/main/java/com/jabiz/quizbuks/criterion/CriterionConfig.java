package com.jabiz.quizbuks.criterion;

import com.jabiz.context.RequestContext;
import com.jabiz.dataset.DatasetDefinition;
import com.jabiz.dictionary.StaticDictionary;
import com.jabiz.entity.EntityDefinition;
import com.jabiz.job.JobDefinition;
import com.jabiz.job.JobItems;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.quizbuks.QbPermissions;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.time.ZoneOffset;
import java.util.Map;

/**
 * The custom items (Q119d): the entities, their datasets (written by the processes only, read by nobody directly:
 * a Sponsor through their own read-only views in their templates), the processes and the daily figures.
 */
@Configuration
public class CriterionConfig {

    private final String poolRef;

    CriterionConfig(@Value("${jabiz.storage.default-pool-ref:default}") String poolRef) {
        this.poolRef = poolRef;
    }

    @Bean
    EntityDefinition qbSponsorCriterionEntity() {
        return QbSponsorCriteria.ITEM_ENTITY;
    }

    @Bean
    EntityDefinition qbSponsorCriterionStatEntity() {
        return QbSponsorCriteria.STAT_ENTITY;
    }

    @Bean
    DatasetDefinition qbSponsorCriterionDataset() {
        return DatasetDefinition.define(QbSponsorCriteria.ITEM_DATASET, d -> d
            .targetEntityType(QbSponsorCriteria.ITEM)
            .asDefault()
            .permissions(QbPermissions.AUDIENCE_SYSTEM, QbPermissions.SPONSOR_VIEW_WRITE)
            .policy(p -> p.processOnlyWrites())
            .storage(s -> s.driver("r2dbc-postgresql").connectionPoolRef(poolRef)));
    }

    @Bean
    DatasetDefinition qbSponsorCriterionStatDataset() {
        return DatasetDefinition.define(QbSponsorCriteria.STAT_DATASET, d -> d
            .targetEntityType(QbSponsorCriteria.STAT)
            .asDefault()
            .permissions(QbPermissions.AUDIENCE_SYSTEM, QbPermissions.SPONSOR_VIEW_WRITE)
            .policy(p -> p.processOnlyWrites())
            .storage(s -> s.driver("r2dbc-postgresql").connectionPoolRef(poolRef)));
    }

    /** The caller's own items (a Sponsor's), read only, for their templates. */
    @Bean
    DatasetDefinition qbSponsorOwnCriterionDataset() {
        return DatasetDefinition.define(QbSponsorCriteria.SPONSOR_ITEM_DATASET, d -> d
            .targetEntityType(QbSponsorCriteria.ITEM)
            .permissions(QbPermissions.SPONSOR_ME, QbPermissions.SPONSOR_VIEW_WRITE)
            .policy(p -> p.readOnly(true).allowTimeTravel(false))
            .storage(s -> s.driver("r2dbc-postgresql").connectionPoolRef(poolRef))
            .scope(s -> s.fromContext("ownerId", "actorId", RequestContext::actorId)));
    }

    @Bean
    DatasetDefinition qbSponsorOwnCriterionStatDataset() {
        return DatasetDefinition.define(QbSponsorCriteria.SPONSOR_STAT_DATASET, d -> d
            .targetEntityType(QbSponsorCriteria.STAT)
            .permissions(QbPermissions.SPONSOR_ME, QbPermissions.SPONSOR_VIEW_WRITE)
            .policy(p -> p.readOnly(true).allowTimeTravel(false))
            .storage(s -> s.driver("r2dbc-postgresql").connectionPoolRef(poolRef))
            .scope(s -> s.fromContext("ownerId", "actorId", RequestContext::actorId)));
    }

    @Bean
    StaticDictionary qbCriterionKindDictionary() {
        return StaticDictionary.define(QbSponsorCriteria.KIND_DICTIONARY, d -> d
            .item(QbSponsorCriteria.SINGLE, "en", "One option", "zh", "单选", "ja", "単一選択")
            .item(QbSponsorCriteria.MULTI, "en", "Several options", "zh", "多选", "ja", "複数選択")
            .item(QbSponsorCriteria.NUMBER, "en", "A number", "zh", "填一个数", "ja", "数値"));
    }

    @Bean
    StaticDictionary qbCriterionStatusDictionary() {
        return StaticDictionary.define(QbSponsorCriteria.STATUS_DICTIONARY, d -> d
            .item(QbSponsorCriteria.ACTIVE, "en", "In use", "zh", "使用中", "ja", "使用中")
            .item(QbSponsorCriteria.DISABLED, "en", "Disabled", "zh", "已停用", "ja", "停止中"));
    }

    @Bean
    ProcessDefinition<CriterionProcesses.SaveInput, CriterionProcesses.ItemOutput, ProcessContext>
        qbSponsorCriterionSave() {
        return CriterionProcesses.save();
    }

    @Bean
    ProcessDefinition<CriterionProcesses.StatusInput, CriterionProcesses.ItemOutput, ProcessContext>
        qbSponsorCriterionDisable() {
        return CriterionProcesses.disable();
    }

    @Bean
    ProcessDefinition<CriterionProcesses.StatusInput, CriterionProcesses.ItemOutput, ProcessContext>
        qbSponsorCriterionEnable() {
        return CriterionProcesses.enable();
    }

    @Bean
    ProcessDefinition<CriterionProcesses.AnswersInput, CriterionProcesses.AnswersOutput, ProcessContext>
        qbCriterionAnswersSave() {
        return CriterionProcesses.answersSave();
    }

    @Bean
    ProcessDefinition<CriterionProcesses.ClearInput, CriterionProcesses.AnswersOutput, ProcessContext>
        qbCriterionAnswersClear() {
        return CriterionProcesses.answersClear();
    }

    @Bean
    ProcessDefinition<CriterionStats.RefreshInput, CriterionStats.RefreshOutput, ProcessContext>
        qbCriterionStatsRefresh() {
        return CriterionStats.refresh();
    }

    /** One Sponsor an item, one transaction each (platform decision D42). */
    @Bean
    JobDefinition<CriterionStats.RefreshInput> qbCriterionStatsJob(
        ProcessDefinition<CriterionStats.RefreshInput, CriterionStats.RefreshOutput, ProcessContext>
            qbCriterionStatsRefresh) {
        return JobDefinition.forEach(CriterionStats.JOB, CriterionStats.CRON, ZoneOffset.UTC,
            JobItems.template(CriterionStats.DUE_TEMPLATE, scheduledTime -> Map.of(), "ownerId"),
            qbCriterionStatsRefresh, (scheduledTime, row) -> new CriterionStats.RefreshInput(
                String.valueOf(row.get("ownerId")), scheduledTime));
    }
}
