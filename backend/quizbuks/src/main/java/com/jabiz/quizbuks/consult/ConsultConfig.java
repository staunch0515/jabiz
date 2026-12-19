package com.jabiz.quizbuks.consult;

import com.jabiz.context.RequestContext;
import com.jabiz.dataset.DatasetDefinition;
import com.jabiz.dictionary.StaticDictionary;
import com.jabiz.entity.EntityDefinition;
import com.jabiz.job.JobDefinition;
import com.jabiz.job.JobItems;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.security.erasure.ErasedEntity;
import com.jabiz.security.erasure.PersonalDataEraser;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;

/**
 * The AI consultation's data (boards SAI, B11, B12): written only by the consultation's processes and its job's
 * outcomes ({@code content.ai.ConsultProcesses}, {@code ConsultOutcomes}); a Sponsor reads their own through their
 * templates, the administrators the figures and the list through theirs (no text) and a conversation only through
 * {@value ConsultUpkeep#OPEN}.
 */
@Configuration
public class ConsultConfig {

    /** The administrators' rows: the figures and the list, never a message. */
    public static final String ADMIN_DATASET = "urn:jabiz:dataset:admin:" + QbConsult.CONSULT;

    private final String poolRef;

    ConsultConfig(@Value("${jabiz.storage.default-pool-ref:default}") String poolRef) {
        this.poolRef = poolRef;
    }

    @Bean
    EntityDefinition qbAiConsultEntity() {
        return QbConsult.CONSULT_ENTITY;
    }

    @Bean
    EntityDefinition qbAiConsultMessageEntity() {
        return QbConsult.MESSAGE_ENTITY;
    }

    @Bean
    DatasetDefinition qbAiConsultDataset() {
        return processOnly(QbConsult.CONSULT);
    }

    @Bean
    DatasetDefinition qbAiConsultMessageDataset() {
        return processOnly(QbConsult.MESSAGE);
    }

    private DatasetDefinition processOnly(String entity) {
        return DatasetDefinition.define(QbConsult.defaultDataset(entity), d -> d
            .targetEntityType(entity)
            .asDefault()
            .permissions(QbPermissions.AI_SYSTEM, QbPermissions.SPONSOR_VIEW_WRITE)
            .policy(p -> p.processOnlyWrites())
            .storage(s -> s.driver("r2dbc-postgresql").connectionPoolRef(poolRef)));
    }

    @Bean
    DatasetDefinition qbSponsorAiConsultDataset() {
        return own(QbConsult.CONSULT);
    }

    @Bean
    DatasetDefinition qbSponsorAiConsultMessageDataset() {
        return own(QbConsult.MESSAGE);
    }

    /** The Sponsor's own rows, for their templates only (no role reads the dataset itself). */
    private DatasetDefinition own(String entity) {
        return DatasetDefinition.define(QbConsult.sponsorDataset(entity), d -> d
            .targetEntityType(entity)
            .permissions(QbPermissions.AI_SYSTEM, QbPermissions.SPONSOR_VIEW_WRITE)
            .policy(p -> p.readOnly(true).allowTimeTravel(false))
            .storage(s -> s.driver("r2dbc-postgresql").connectionPoolRef(poolRef))
            .scope(s -> s.fromContext("sponsorId", "actorId", RequestContext::actorId)));
    }

    /** The consultations for the administrators' templates (their texts are read through the opening only). */
    @Bean
    DatasetDefinition qbAdminAiConsultDataset() {
        return DatasetDefinition.define(ADMIN_DATASET, d -> d
            .targetEntityType(QbConsult.CONSULT)
            .permissions(QbPermissions.AI_SYSTEM, QbPermissions.SPONSOR_VIEW_WRITE)
            .policy(p -> p.readOnly(true).allowTimeTravel(false))
            .storage(s -> s.driver("r2dbc-postgresql").connectionPoolRef(poolRef)));
    }

    @Bean
    StaticDictionary qbAiConsultChannelDictionary() {
        return StaticDictionary.define(QbConsult.CHANNEL_DICTIONARY, d -> d
            .item(QbConsult.VISITOR, "en", "Business site visitor", "zh", "招商网站访客", "ja", "ビジネスサイトの訪問者")
            .item(QbConsult.SPONSOR, "en", "Sponsor", "zh", "发起方", "ja", "主催者"));
    }

    @Bean
    StaticDictionary qbAiConsultStatusDictionary() {
        return StaticDictionary.define(QbConsult.STATUS_DICTIONARY, d -> d
            .item(QbConsult.OPEN, "en", "In progress", "zh", "进行中", "ja", "進行中")
            .item(QbConsult.PLANNED, "en", "Plan given", "zh", "已给方案", "ja", "プラン提示済み"));
    }

    @Bean
    StaticDictionary qbAiConsultRoleDictionary() {
        return StaticDictionary.define(QbConsult.ROLE_DICTIONARY, d -> d
            .item(QbConsult.AI, "en", "AI", "zh", "AI", "ja", "AI")
            .item(QbConsult.PERSON, "en", "Person", "zh", "用户", "ja", "利用者"));
    }

    @Bean
    StaticDictionary qbAiConsultJobStatusDictionary() {
        return StaticDictionary.define(QbConsult.JOB_STATUS_DICTIONARY, d -> d
            .item(QbConsult.QUEUED, "en", "Answering", "zh", "回答中", "ja", "回答中")
            .item(QbConsult.ANSWERED, "en", "Answered", "zh", "已回答", "ja", "回答済み")
            .item(QbConsult.FAILED, "en", "Not answered", "zh", "未回答", "ja", "未回答"));
    }

    @Bean
    ProcessDefinition<ConsultUpkeep.ItemInput, ConsultUpkeep.ItemOutput, ProcessContext> qbAiConsultRetention() {
        return ConsultUpkeep.retention();
    }

    @Bean
    ProcessDefinition<ConsultUpkeep.OpenInput, ConsultUpkeep.OpenOutput, ProcessContext> qbAiConsultOpen() {
        return ConsultUpkeep.open();
    }

    /** Every day, each consultation past its keeping in a transaction of its own (decision D42). */
    @Bean
    JobDefinition<ConsultUpkeep.ItemInput> qbAiConsultRetentionJob(
        ProcessDefinition<ConsultUpkeep.ItemInput, ConsultUpkeep.ItemOutput, ProcessContext> qbAiConsultRetention) {
        return JobDefinition.forEach(ConsultUpkeep.RETENTION_JOB, ConsultUpkeep.RETENTION_CRON, ZoneOffset.UTC,
                JobItems.template(ConsultUpkeep.RETENTION_DUE, scheduledTime -> Map.of("at", scheduledTime),
                    "consultId"),
                qbAiConsultRetention,
                (scheduledTime, row) -> new ConsultUpkeep.ItemInput(String.valueOf(row.get("consultId"))))
            .maxItems(1_000);
    }

    /**
     * An erased Sponsor's consultations (platform decision D62): their messages and the consultations go, the texts
     * masked in the audit records. The jobs' inputs and results are the platform's to purge (by requester).
     */
    @Bean
    PersonalDataEraser qbAiConsultPersonalData() {
        return () -> List.of(
            ErasedEntity.delete(QbConsult.MESSAGE, "sponsorId", "body"),
            ErasedEntity.delete(QbConsult.CONSULT, "sponsorId", "industry", "pain", "summary"));
    }
}
