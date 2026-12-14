package com.jabiz.quizbuks.it;

import com.jabiz.job.JobDefinition;
import com.jabiz.quizbuks.reward.SponsorFeatureCodes;
import com.jabiz.quizbuks.reward.SponsorFeatureProcesses;
import com.jabiz.quizbuks.setup.QbParams;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Q125 carry-over (the coordinator's ruling, point 1): a Sponsor who existed when applications came in keeps what they
 * could use then, written once as GRANTED rows of source CARRIED by the job {@value SponsorFeatureProcesses#CARRY_JOB};
 * methods by the default and own settings unless a holding gate is set, AI while its gate is unset, the rest when the
 * gate's node was lit. A Sponsor after the migration is not in the cohort and applies.
 */
class SponsorFeatureCarryIT extends TreeItSupport {

    @Autowired
    @Qualifier("qbSponsorFeatureCarryJob")
    JobDefinition<SponsorFeatureProcesses.CarryInput> carryJob;

    void param(String key, String value) {
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("paramKey", key);
        values.put("value", value);
        Map<String, Object> change = run("CONTROL_CHANGE_PROPOSE", proposer(), body("targetEntity", "SysParam",
            "values", values, "reason", "Q125 carry test"));
        run("CONTROL_CHANGE_PUBLISH", financeAdmin(), body("changeId", change.get("changeId")));
    }

    /** As the migration does for the Sponsors there were. */
    static void inCohort(String sponsor) {
        execute("INSERT INTO qb_sponsor_feature_carry (user_id, status, version) VALUES (?, 'PENDING', 1)", sponsor);
    }

    void runJob() {
        execute("UPDATE jabiz_shedlock SET lock_until = locked_at");
        jobRunner.run(carryJob, clock.instant());
    }

    static List<String> granted(String sponsor) {
        return query("SELECT feature FROM qb_sponsor_feature WHERE user_id = ? AND status = 'GRANTED' AND source = "
            + "'CARRIED' ORDER BY feature", sponsor).stream().map(row -> (String) row.get("feature")).toList();
    }

    @Test
    void whatTheCohortCouldUseIsGrantedOnceAndNewSponsorsApply() {
        param(QbParams.REWARD_DEFAULT_METHODS, "PLATFORM,DIGITAL_PRIZE");
        String old = newSponsor(unique("s-q125-old"));
        String fresh = newSponsor(unique("s-q125-new"));
        // Never approved (no onboarding approved): carried nothing, applies like a new Sponsor once approved.
        String applicant = user(unique("s-q125-unapproved"));
        inCohort(old);
        inCohort(applicant);

        // Before the carry-over an application could hold back what the Sponsor uses: refused.
        assertThat(codes(refused(SponsorFeatureProcesses.APPLY, sponsorToken(old), body("feature", "AI",
            "rulesRead", true), 422))).contains(SponsorFeatureCodes.CARRY_PENDING);

        runJob();
        assertThat(granted(applicant)).isEmpty();
        assertThat(query("SELECT status FROM qb_sponsor_feature_carry WHERE user_id = ?", applicant).getFirst())
            .containsEntry("status", "DONE");
        // Gates unset: the default methods and AI, which was open to everybody; not cash or the benefits.
        assertThat(granted(old)).containsExactly("AI", "DIGITAL_PRIZE", "PLATFORM");
        assertThat(granted(fresh)).isEmpty();
        Map<String, Object> carry = query("SELECT status, carried FROM qb_sponsor_feature_carry WHERE user_id = ?",
            old).getFirst();
        assertThat(carry.get("status")).isEqualTo("DONE");
        assertThat(((Number) carry.get("carried")).intValue()).isEqualTo(3);

        // Once: a later change of the default neither takes away nor adds.
        param(QbParams.REWARD_DEFAULT_METHODS, "OFFLINE_REDEEM");
        runJob();
        assertThat(granted(old)).containsExactly("AI", "DIGITAL_PRIZE", "PLATFORM");
    }
}
