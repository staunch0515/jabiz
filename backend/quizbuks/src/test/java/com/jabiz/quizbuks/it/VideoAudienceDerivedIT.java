package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.achievement.AchievementProcesses;
import com.jabiz.quizbuks.asset.AssetProcesses;
import com.jabiz.quizbuks.audience.AudienceCriteria;
import com.jabiz.quizbuks.block.BlockProcesses;
import com.jabiz.quizbuks.play.VideoViews;
import com.jabiz.quizbuks.publishing.VideoPublications;
import com.jabiz.quizbuks.region.RegionExceptions;
import com.jabiz.quizbuks.reward.StaffProcesses;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.quizbuks.topic.TopicProcesses;
import com.jabiz.quizbuks.tree.TreeProcesses;
import com.jabiz.quizbuks.tree.TreeRules;
import com.jabiz.quizbuks.videoview.VideoViewRules;
import com.jabiz.runtime.test.TestTokens;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Q127 package C: the criteria derived from the account and what the scholar did (item 5 of "who may see"), on a video
 * publication. A class of its own: the scholar gate and the official owner are the schema's parameters (as
 * {@link AudienceDerivedIT}), and with a gate named nobody else of {@link VideoAudienceIT} could answer.
 */
class VideoAudienceDerivedIT extends VideoAudienceItSupport {

    @AfterEach
    void onlyInserted() {
        assertNothingUpdated();
    }

    // ---- 5: the derived criteria ------------------------------------------------------------------------------------

    @Test
    void theDerivedCriteriaDecideIt() {
        String sponsor = newSponsor(unique("s-q127c-derived"));
        credit(sponsor, 100_000);

        // The scholar gate and the official Sponsor's achievement, granted by passing their quiz.
        Gate gate = gate();
        nameGate(QbParams.TREE_GATE_SCHOLAR, gate);
        String officialOwner = newSponsorIn(unique("s-q127c-official"), "ja");
        String officialToken = sponsorToken(officialOwner);
        String platformFriend = achievement(officialToken, "Platform friend");
        setControlledParam(QbParams.ACHIEVEMENT_OFFICIAL_OWNER, officialOwner, QbParams.ACHIEVEMENT_OFFICIAL_OWNER_KIND);
        Map<String, Object> grant = node(null, "grant", "Friend", all(passed()));
        grant.put("achievementId", platformFriend);
        Map<String, Object> tree = graph(officialToken, "Friends", null, List.of(grant));
        String friendQuiz = liveBound(officialOwner, unique("Friend quiz"), String.valueOf(tree.get("treeId")),
            nodeIds(tree).get("grant"), FREE);

        // fresh: a scholar in Japanese (one pass, the gate's). friend: also passed the official quiz, holds its achievement.
        String fresh = newTaker(unique("t-q127c-fresh"), "JP");
        locale(fresh, "ja");
        String friend = newTaker(unique("t-q127c-friend"), "JP");
        locale(friend, "zh");
        light(gate, fresh, friend);
        assertThat(play(friend, friendQuiz, true, true)).containsEntry("passed", true);
        deliverEvents();
        deliverEvents();

        matchedOnly("the account's language", liveVideoFor(sponsor, condition("language", List.of("ja"), null, null)),
            taker(fresh), taker(friend));
        matchedOnly("how many passed", liveVideoFor(sponsor, condition("passes", null, 2,
            AudienceCriteria.MAX_PASSES)), taker(friend), taker(fresh));
        matchedOnly("the platform's achievement", liveVideoFor(sponsor, condition("platformAchievement",
            List.of(platformFriend), null, null)), taker(friend), taker(fresh));
        // A scholar since this month: of those of at least a month none, of those of any time every one.
        String veterans = liveVideoFor(sponsor, condition("tenure", null, 1, AudienceCriteria.MAX_TENURE_MONTHS));
        sees("a scholar for a month", taker(fresh), veterans, false, false, VideoViewRules.NOT_VISIBLE);
        String anyTime = liveVideoFor(sponsor, condition("tenure", null, 0, AudienceCriteria.MAX_TENURE_MONTHS));
        sees("a scholar of any time", taker(fresh), anyTime, true, true, VideoViewRules.COUNTED);
    }
}
