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
}
