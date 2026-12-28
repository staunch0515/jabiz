package com.jabiz.quizbuks.videoview;

import com.jabiz.context.RequestContext;
import com.jabiz.dataset.DatasetDefinition;
import com.jabiz.entity.EntityDefinition;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.operator.OperatorScopes;
import com.jabiz.quizbuks.play.VideoViews;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.time.ZoneId;
import java.time.ZoneOffset;

/**
 * Registers the video publications watched (Q127, docs/quizbuks/plans/impl/Q127.md): the entity, its default dataset
 * (written by the report only, read directly by no role: templates give the sponsors their own figures, an operator's
 * session its own sponsors' rows only), the caller's own rows for the feed and the record, and the report.
 */
@Configuration
public class VideoViewConfig {

    private final String poolRef;
    /** The deployment's zone ({@code jabiz.fiscal-year-zone}): the days of the daily cap. */
    private final ZoneId zone;

    VideoViewConfig(@Value("${jabiz.storage.default-pool-ref:default}") String poolRef,
        @Value("${jabiz.fiscal-year-zone:UTC}") String zone) {
        this.poolRef = poolRef;
        // An invalid zone is the platform's startup error (RETENTION): UTC here so that it is reported, not this.
        ZoneId zoneId;
        try {
            zoneId = ZoneId.of(zone);
        } catch (java.time.DateTimeException e) {
            zoneId = ZoneOffset.UTC;
        }
        this.zone = zoneId;
    }

    @Bean
    EntityDefinition qbVideoViewEntity() {
        return QbVideoViews.ENTITY;
    }

    @Bean
    DatasetDefinition qbVideoViewDataset() {
        return DatasetDefinition.define(QbVideoViews.DEFAULT_DATASET, d -> d
            .targetEntityType(QbVideoViews.VIEW)
            .asDefault()
            .permissions(QbPermissions.SPONSOR_VIEW_WRITE, QbPermissions.SPONSOR_VIEW_WRITE)
            .scope(OperatorScopes.of(QbVideoViews.VIEW))
            .policy(p -> p.processOnlyWrites())
            .storage(s -> s.driver("r2dbc-postgresql").connectionPoolRef(poolRef)));
    }

    /** The caller's own rows (read only). */
    @Bean
    DatasetDefinition qbMyVideoViewDataset() {
        return DatasetDefinition.define(QbVideoViews.MY_DATASET, d -> d
            .targetEntityType(QbVideoViews.VIEW)
            .permissions(QbPermissions.PLAY, QbPermissions.SPONSOR_VIEW_WRITE)
            .policy(p -> p.readOnly(true).allowTimeTravel(false))
            .storage(s -> s.driver("r2dbc-postgresql").connectionPoolRef(poolRef))
            .scope(s -> s.fromContext("userId", "actorId", RequestContext::actorId)));
    }

    @Bean
    ProcessDefinition<VideoViews.ReportInput, VideoViews.ReportOutput, ProcessContext> qbVideoViewReport() {
        return VideoViews.report(zone);
    }

    /**
     * Whether a watching may count as an exposure of a shared video: the same reads as a video view's, asked by
     * {@code QB_EXPOSURE_REPORT} (a sub-process only; it lives with the play's reads it shares).
     */
    @Bean
    ProcessDefinition<com.jabiz.quizbuks.exposure.ExposureProcesses.EligibilityRef,
        com.jabiz.quizbuks.exposure.ExposureProcesses.Eligibility, ProcessContext> qbExposureEligible() {
        return com.jabiz.quizbuks.play.ExposureEligibility.eligible();
    }
}
