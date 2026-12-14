package com.jabiz.quizbuks.reward;

import com.jabiz.approval.ApprovalSubject;
import com.jabiz.context.RequestContext;
import com.jabiz.dataset.DatasetDefinition;
import com.jabiz.dictionary.StaticDictionary;
import com.jabiz.entity.EntityDefinition;
import com.jabiz.event.EventSubscription;
import com.jabiz.job.JobDefinition;
import com.jabiz.job.JobItems;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.operator.OperatorScopes;
import com.jabiz.quizbuks.setup.FirstLaunchSwitches;
import com.jabiz.runtime.approval.ApprovalProcesses;
import com.jabiz.runtime.web.JabizWebProperties;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.time.ZoneOffset;

import static com.jabiz.quizbuks.reward.SponsorFeatureProcesses.ApprovalResultInput;
import static com.jabiz.quizbuks.reward.SponsorFeatureProcesses.CarryInput;
import static com.jabiz.quizbuks.reward.SponsorFeatureProcesses.CarryOutput;
import static com.jabiz.quizbuks.reward.SponsorFeatureProcesses.FeatureOutput;

/**
 * Registers the Sponsors' reward methods and features opened by application (Q125): the entities, the administrators'
 * dataset (operators: their own Sponsors', Q59c-2; written by the processes only, its write permission one no role
 * holds), the Sponsor's own, the carry-over's, the dictionaries, the review's subject and its events, the processes and
 * the carry-over job.
 */
@Configuration
public class SponsorFeatureConfig {

    /** One definition for both subscriptions (an approval and a rejection) and the process bean. */
    private static final ProcessDefinition<ApprovalResultInput, FeatureOutput, ProcessContext> APPROVAL_RESULT =
        SponsorFeatureProcesses.approvalResult();

    private final String poolRef;

    SponsorFeatureConfig(@Value("${jabiz.storage.default-pool-ref:default}") String poolRef) {
        this.poolRef = poolRef;
    }

    @Bean
    EntityDefinition qbSponsorFeatureEntity() {
        return QbSponsorFeatures.FEATURE_ENTITY;
    }

    @Bean
    EntityDefinition qbSponsorFeatureCarryEntity() {
        return QbSponsorFeatures.CARRY_ENTITY;
    }

    @Bean
    DatasetDefinition qbSponsorFeatureDataset() {
        return DatasetDefinition.define(QbSponsorFeatures.DEFAULT_DATASET, d -> d
            .targetEntityType(QbSponsorFeatures.FEATURE)
            .asDefault()
            .permissions(QbPermissions.ADMIN_USERS_READ, QbPermissions.SPONSOR_VIEW_WRITE)
            .scope(OperatorScopes.of(QbSponsorFeatures.FEATURE))
            // The carry-over writes a Sponsor's items in one commit: at most one row per item.
            .policy(p -> p.processOnlyWrites().maxWriteBatchSize(QbSponsorFeatures.FEATURES.size()))
            .storage(s -> s.driver("r2dbc-postgresql").connectionPoolRef(poolRef)));
    }

    /** The Sponsor's own rows (the page S30–32 reads them through {@code qb.sponsor.features}). */
    @Bean
    DatasetDefinition qbMySponsorFeatureDataset() {
        return DatasetDefinition.define(QbSponsorFeatures.MY_DATASET, d -> d
            .targetEntityType(QbSponsorFeatures.FEATURE)
            .permissions(QbPermissions.SPONSOR_ME, QbPermissions.SPONSOR_VIEW_WRITE)
            .policy(p -> p.readOnly(true).allowTimeTravel(false))
            .storage(s -> s.driver("r2dbc-postgresql").connectionPoolRef(poolRef))
            .scope(s -> s.fromContext("userId", "actorId", RequestContext::actorId)));
    }

    /** The carry-over's cohort: the system's only (the job and its item); no role reads it. */
    @Bean
    DatasetDefinition qbSponsorFeatureCarryDataset() {
        return DatasetDefinition.define(QbSponsorFeatures.CARRY_DATASET, d -> d
            .targetEntityType(QbSponsorFeatures.CARRY)
            .asDefault()
            .permissions(QbPermissions.SPONSOR_SYSTEM, QbPermissions.SPONSOR_VIEW_WRITE)
            .policy(p -> p.processOnlyWrites().maxWriteBatchSize(1))
            .storage(s -> s.driver("r2dbc-postgresql").connectionPoolRef(poolRef)));
    }

    @Bean
    StaticDictionary qbSponsorFeatureDictionary() {
        return StaticDictionary.define(QbSponsorFeatures.FEATURE_DICTIONARY, d -> d
            .item("PLATFORM", "en", "Kudos", "zh", "学分", "ja", "クドス")
            .item("OFFLINE_REDEEM", "en", "In-person redemption", "zh", "到店兑换", "ja", "店頭での引き換え")
            .item("DIGITAL_PRIZE", "en", "Digital prize", "zh", "电子奖品", "ja", "デジタル賞品")
            .item("SPONSOR_CASH", "en", "Cash", "zh", "现金", "ja", "現金")
            .item(QbSponsorFeatures.BENEFIT_SPONSOR, "en", "Sponsor benefits", "zh", "赞助权益", "ja", "協賛特典")
            .item(QbSponsorFeatures.BENEFIT_PROVIDER, "en", "Provide benefits", "zh", "提供权益", "ja", "特典の提供")
            .item(QbSponsorFeatures.AI, "en", "AI questions", "zh", "AI 出题", "ja", "AI 出題"));
    }

    @Bean
    StaticDictionary qbSponsorFeatureStatusDictionary() {
        return StaticDictionary.define(QbSponsorFeatures.STATUS_DICTIONARY, d -> d
            .item(QbSponsorFeatures.PENDING, "en", "In review", "zh", "审核中", "ja", "審査中")
            .item(QbSponsorFeatures.GRANTED, "en", "Open", "zh", "已开通", "ja", "開通済み")
            .item(QbSponsorFeatures.REJECTED, "en", "Not approved", "zh", "未通过", "ja", "不承認"));
    }

    @Bean
    ApprovalSubject qbSponsorFeatureApprovalSubject() {
        return SponsorFeatureApprovals.subject();
    }

    @Bean
    EventSubscription<ApprovalResultInput> qbSponsorFeatureApprovedSubscription() {
        return EventSubscription.of("qb.sponsor-feature-approved", ApprovalProcesses.APPROVED_EVENT,
            APPROVAL_RESULT, SponsorFeatureProcesses::resultInput);
    }

    @Bean
    EventSubscription<ApprovalResultInput> qbSponsorFeatureRejectedSubscription() {
        return EventSubscription.of("qb.sponsor-feature-rejected", ApprovalProcesses.REJECTED_EVENT,
            APPROVAL_RESULT, SponsorFeatureProcesses::resultInput);
    }

    @Bean
    ProcessDefinition<SponsorFeatureProcesses.ApplyInput, FeatureOutput, ProcessContext> qbSponsorFeatureApply(
        JabizWebProperties web) {
        return SponsorFeatureProcesses.apply(FirstLaunchSwitches.appliesTo(web.environment()));
    }

    @Bean
    ProcessDefinition<SponsorFeatureProcesses.LimitInput, FeatureOutput, ProcessContext> qbSponsorFeatureLimitSet() {
        return SponsorFeatureProcesses.limitSet();
    }

    @Bean
    ProcessDefinition<ApprovalResultInput, FeatureOutput, ProcessContext> qbSponsorFeatureApprovalResult() {
        return APPROVAL_RESULT;
    }

    @Bean
    ProcessDefinition<CarryInput, CarryOutput, ProcessContext> qbSponsorFeatureCarry() {
        return SponsorFeatureProcesses.carry();
    }

    /** Every minute until the cohort is carried; then each run lists nobody. */
    @Bean
    JobDefinition<CarryInput> qbSponsorFeatureCarryJob(
        ProcessDefinition<CarryInput, CarryOutput, ProcessContext> qbSponsorFeatureCarry) {
        return JobDefinition.forEach(SponsorFeatureProcesses.CARRY_JOB, SponsorFeatureProcesses.CARRY_CRON,
                ZoneOffset.UTC, JobItems.template(SponsorFeatureProcesses.CARRY_DUE_TEMPLATE, "userId"),
                qbSponsorFeatureCarry,
                (scheduledTime, row) -> new CarryInput(String.valueOf(row.get("userId")),
                    row.get("features") == null ? "" : String.valueOf(row.get("features"))))
            .maxItems(10_000);
    }
}
