package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.conversation.ConversationProcesses;
import com.jabiz.quizbuks.page.SponsorPageProcesses;
import com.jabiz.quizbuks.publishing.RewardMethod;
import com.jabiz.quizbuks.publishing.RewardMethodProcesses;
import com.jabiz.quizbuks.reward.RedemptionProcesses;
import com.jabiz.runtime.test.TestTokens;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * T4 (boards ㉑ ㉑b): what a taker's view of one Sponsor's site reads by the page's handle. {@code qb.app.sponsor-record}
 * (the numbers of 学历), {@code qb.app.sponsor-events} (往来), {@code qb.app.sponsor-past-publications} (发布 · 已结束)
 * and {@code qb.app.feed}'s {@code sponsor} (发布 · 进行中). Only the caller's own, only that Sponsor's.
 */
class SponsorSiteIT extends PayoutItSupport {

    private String methodsAdmin() {
        return TestTokens.bearer(tokens, "t4-admin", QbPermissions.ADMIN_REWARD_METHODS,
            QbPermissions.ADMIN_USERS_READ, QbPermissions.ADMIN_PUBLICATION_READ);
    }

    /** An approved Sponsor's published page; returns its handle. */
    private String publishedPage(String sponsor) {
        String token = sponsorToken(sponsor);
        saveSponsorProfile(token, body("displayName", "Ann", "company", "Tea House", "intro", "Hello"));
        String handle = "t4-" + UUID.randomUUID().toString().substring(0, 8);
        run(SponsorPageProcesses.SAVE, token, body("handle", handle, "language", "en", "headline", "Leaves",
            "website", "https://example.com"));
        Map<String, Object> submitted = run(SponsorPageProcesses.SUBMIT, token, body());
        run("APPROVAL_DECIDE", sponsorReviewer(), body("requestId", submitted.get("approvalRequestId"),
            "decision", "APPROVE"));
        deliverEvents();
        return handle;
    }

    private String publication(String sponsor, String name, String method, Map<String, Object> more) {
        Map<String, Object> overrides = new LinkedHashMap<>();
        overrides.put("regions", List.of("GLOBAL"));
        overrides.put("rewardMethod", method);
        overrides.putAll(more);
        return livePublication(sponsor, name, overrides);
    }

    private Map<String, Object> record(String token, String handle) {
        return items("qb.app.sponsor-record", token, Map.of("params", Map.of("handle", handle))).getFirst();
    }

    private List<Map<String, Object>> events(String token, String handle) {
        return items("qb.app.sponsor-events", token, Map.of("params", Map.of("handle", handle), "limit", 50));
    }

    private List<Map<String, Object>> past(String token, String handle) {
        return items("qb.app.sponsor-past-publications", token, Map.of("params",
            Map.of("handle", handle, "at", clock.instant().toString(), "language", "en"), "limit", 50));
    }

    private static long number(Map<String, Object> row, String key) {
        return ((Number) row.get(key)).longValue();
    }

    @Test
    void theRecordTheEventsAndThePublicationsAreTheCallersWithThatSponsorOnly() {
        String tea = newSponsor(unique("s-t4-tea"));
        String other = newSponsor(unique("s-t4-other"));
        credit(tea, 50_000);
        credit(other, 50_000);
        run(RewardMethodProcesses.SET, methodsAdmin(), body("userId", tea, "methods",
            List.of(RewardMethod.PLATFORM, RewardMethod.OFFLINE_REDEEM), "note", "T4 test"));
        String handle = publishedPage(tea);
        String otherHandle = publishedPage(other);

        String leaf = publication(tea, unique("T4 leaf"), RewardMethod.PLATFORM, Map.of());
        String cup = publication(tea, unique("T4 cup"), RewardMethod.OFFLINE_REDEEM,
            Map.of("redeemDescription", "A tasting cup"));
        String brew = publication(tea, unique("T4 brew"), RewardMethod.PLATFORM, Map.of());
        String elsewhere = publication(other, unique("T4 elsewhere"), RewardMethod.PLATFORM, Map.of());

        String takerId = newTaker(unique("t-t4"), "JP");
        String token = taker(takerId);

        // Never answered there: zeros, no first day, no events (㉑g).
        Map<String, Object> none = record(token, handle);
        assertThat(none.get("firstAt")).isNull();
        assertThat(number(none, "answered")).isZero();
        assertThat(none.get("conversationId")).isNull();
        assertThat(events(token, handle)).isEmpty();

        // In progress: the feed's rows of the one Sponsor, the others' left out.
        assertThat(feed(token, "JP", Map.of("sponsor", handle, "includeAnswered", true)))
            .extracting(row -> row.get("publicationId")).containsExactlyInAnyOrder(leaf, cup, brew);

        assertThat(play(takerId, leaf, true, true)).containsEntry("passed", true);
        clock.advance(Duration.ofMinutes(1));
        assertThat(play(takerId, brew, false, false)).containsEntry("passed", false);
        clock.advance(Duration.ofMinutes(1));
        String attempt = (String) start(token, cup).get("attemptId");
        clock.advance(Duration.ofSeconds(1));
        assertThat(submit(token, attempt, answers(true, true))).containsEntry("rewardStatus", "REDEEM");
        assertThat(play(takerId, elsewhere, true, true)).containsEntry("passed", true);
        deliverEvents();

        // ㉑f 发消息 / ㉑ 往来: the taker writes about a quiz they completed; the Sponsor's reply is a 往来.
        Object conversationId = run(ConversationProcesses.OPEN, token, body("publicationId", leaf, "body", "Open on Sunday?"))
            .get("conversationId");
        clock.advance(Duration.ofSeconds(1));
        run(ConversationProcesses.SEND, sponsorToken(tea), body("conversationId", conversationId,
            "body", "Yes, come by."));

        Map<String, Object> row = record(token, handle);
        assertThat(row.get("conversationId")).isEqualTo(String.valueOf(conversationId));
        assertThat(row.get("firstAt")).isNotNull();
        assertThat(number(row, "answered")).isEqualTo(3);
        assertThat(number(row, "passed")).isEqualTo(2);
        assertThat(number(row, "kudos")).isPositive();
        assertThat(number(row, "prizesOpen")).isEqualTo(1);
        assertThat(number(row, "prizesGot")).isZero();

        // The prize handed over at the counter: got, no longer open; the event of collecting it.
        String code = (String) run(RedemptionProcesses.ISSUE, sponsorToken(tea), body("kind", "ROTATING"))
            .get("redeemKey");
        String redemptionId = (String) items("qb.app.prizes", token, Map.of("params", Map.of("open", true),
            "limit", 10)).getFirst().get("prizeId");
        run(RedemptionProcesses.CLAIM, token, body("scannedKey", code, "redemptionId", redemptionId));
        row = record(token, handle);
        assertThat(number(row, "prizesOpen")).isZero();
        assertThat(number(row, "prizesGot")).isEqualTo(1);

        List<Map<String, Object>> happened = events(token, handle);
        assertThat(happened).extracting(event -> event.get("kind"))
            .containsOnly("MESSAGE", "RESULT", "PRIZE", "COLLECTED");
        // Only the Sponsor's words: the taker's own message is not a 往来.
        assertThat(happened).filteredOn(event -> "MESSAGE".equals(event.get("kind"))).singleElement()
            .satisfies(event -> assertThat(event).containsEntry("body", "Yes, come by."));
        assertThat(happened).filteredOn(event -> "RESULT".equals(event.get("kind"))).hasSize(3);
        assertThat(happened).filteredOn(event -> "PRIZE".equals(event.get("kind"))).singleElement()
            .satisfies(event -> assertThat(event).containsEntry("title", "A tasting cup"));
        assertThat(happened.getFirst()).containsEntry("kind", "COLLECTED");

        // The other Sponsor's site: only its own.
        assertThat(number(record(token, otherHandle), "answered")).isEqualTo(1);
        assertThat(record(token, otherHandle).get("conversationId")).isNull();
        assertThat(events(token, otherHandle)).extracting(event -> event.get("kind")).containsOnly("RESULT");

        // Ended: after a week the three are past, the caller's state with each; another taker sees none as theirs.
        assertThat(past(token, handle)).isEmpty();
        clock.advance(Duration.ofDays(8));
        List<Map<String, Object>> ended = past(taker(takerId), handle);
        assertThat(ended).extracting(p -> p.get("publicationId")).containsExactlyInAnyOrder(leaf, cup, brew);
        assertThat(ended).filteredOn(p -> leaf.equals(p.get("publicationId"))).singleElement()
            .satisfies(p -> assertThat(p).containsEntry("myPassed", true).containsEntry("answered", true));
        assertThat(ended).filteredOn(p -> brew.equals(p.get("publicationId"))).singleElement()
            .satisfies(p -> assertThat(p).containsEntry("myPassed", false).containsEntry("answered", true));
        assertThat(past(taker(newTaker(unique("t-t4-new"), "JP")), handle))
            .allSatisfy(p -> assertThat(p).containsEntry("myPassed", false).containsEntry("answered", false));

        // An unknown handle: nothing, never an error.
        assertThat(number(record(taker(takerId), "t4-nobody"), "answered")).isZero();
    }

    private Map<String, Object> replyTime(String token, String handle) {
        return replyTime(token, handle, Duration.ZERO);
    }

    private Map<String, Object> replyTime(String token, String handle, Duration later) {
        return items("qb.app.sponsor-reply-time", token, Map.of("params",
            Map.of("handle", handle, "at", clock.instant().plus(later).toString()))).getFirst();
    }

    /** ㉑f "一般…内回复": the Sponsor's median reply, said only from 5 answered waits of the last 90 days. */
    @Test
    void theReplyTimeIsSaidOnlyFromFiveAnsweredWaits() {
        String tea = newSponsor(unique("s-t4-reply"));
        credit(tea, 50_000);
        String handle = publishedPage(tea);
        String takerId = newTaker(unique("t-t4-reply"), "JP");
        String token = taker(takerId);
        List<Object> conversations = new java.util.ArrayList<>();
        for (int i = 0; i < 6; i++) {
            String publication = publication(tea, unique("T4 reply " + i), RewardMethod.PLATFORM, Map.of());
            play(takerId, publication, true, true);
            conversations.add(run(ConversationProcesses.OPEN, token, body("publicationId", publication,
                "body", "Question " + i)).get("conversationId"));
            clock.advance(Duration.ofMinutes(1));
        }
        // Nobody answered yet: nothing to say, and the page leaves the line out.
        assertThat(number(replyTime(taker(takerId), handle), "replies")).isZero();
        assertThat(replyTime(taker(takerId), handle).get("bucket")).isNull();

        // Four answers in half an hour: still too few.
        for (int i = 0; i < 4; i++) {
            clock.advance(Duration.ofMinutes(30));
            run(ConversationProcesses.SEND, sponsorToken(tea), body("conversationId", conversations.get(i),
                "body", "Answer " + i));
        }
        assertThat(number(replyTime(taker(takerId), handle), "replies")).isEqualTo(4);
        assertThat(replyTime(taker(takerId), handle).get("bucket")).isNull();

        // The fifth: the median is about two hours (the waits started minutes apart), within a day.
        clock.advance(Duration.ofMinutes(30));
        run(ConversationProcesses.SEND, sponsorToken(tea), body("conversationId", conversations.get(4),
            "body", "Answer 4"));
        Map<String, Object> five = replyTime(taker(newTaker(unique("t-t4-other"), "JP")), handle);
        assertThat(number(five, "replies")).isEqualTo(5);
        assertThat(five.get("bucket")).isEqualTo("DAY");

        // The sixth still waiting is not counted; quick answers to new questions bring the median under an hour.
        for (int i = 0; i < 4; i++) {
            run(ConversationProcesses.SEND, taker(takerId), body("conversationId", conversations.get(i), "body", "And?"));
            clock.advance(Duration.ofMinutes(5));
            run(ConversationProcesses.SEND, sponsorToken(tea), body("conversationId", conversations.get(i),
                "body", "Sure."));
        }
        assertThat(number(replyTime(taker(takerId), handle), "replies")).isEqualTo(9);
        assertThat(replyTime(taker(takerId), handle).get("bucket")).isEqualTo("HOUR");

        // Ninety days on, those waits are too old to say anything (the page's now is the parameter).
        assertThat(number(replyTime(taker(takerId), handle, Duration.ofDays(91)), "replies")).isZero();
        assertThat(replyTime(taker(takerId), handle, Duration.ofDays(91)).get("bucket")).isNull();
    }

    private Map<String, Object> contrib(String token, String handle) {
        return items("qb.app.sponsor-contrib", token, Map.of("params",
            Map.of("handle", handle, "at", clock.instant().toString(), "zone", "Asia/Tokyo"))).getFirst();
    }

    /** ㉑c 贡献: the Sponsor's totals over every 学者, the months before this one, the three answered most. */
    @Test
    @SuppressWarnings("unchecked")
    void theContributionCountsEveryTakersFinishedAttempts() {
        String tea = newSponsor(unique("s-t4-contrib"));
        credit(tea, 50_000);
        String handle = publishedPage(tea);
        String leaf = publication(tea, unique("T4 contrib leaf"), RewardMethod.PLATFORM, Map.of());
        String brew = publication(tea, unique("T4 contrib brew"), RewardMethod.PLATFORM, Map.of());
        String ann = newTaker(unique("t-t4-ann"), "JP");
        String bob = newTaker(unique("t-t4-bob"), "JP");

        Map<String, Object> none = contrib(taker(ann), handle);
        assertThat(none.get("joinedAt")).isNotNull();
        assertThat(number(none, "publications")).isEqualTo(2);
        assertThat(number(none, "attempts")).isZero();
        assertThat((String) none.get("top")).isEqualTo("[]");

        play(ann, leaf, true, true);
        play(bob, leaf, false, false);
        play(ann, brew, true, true);
        Map<String, Object> row = contrib(taker(bob), handle);
        assertThat(number(row, "attempts")).isEqualTo(3);
        assertThat(number(row, "passes")).isEqualTo(2);
        assertThat(number(row, "kudos")).isPositive();
        var json = tools.jackson.databind.json.JsonMapper.builder().build();
        List<Map<String, Object>> top = json.readValue((String) row.get("top"), List.class);
        assertThat(top).extracting(p -> p.get("publicationId")).containsExactly(leaf, brew);
        assertThat(top.getFirst()).containsEntry("attempts", 2).containsEntry("passes", 1);
        // This month's attempts are not in the months (the board: up to last month).
        List<Map<String, Object>> months = json.readValue((String) row.get("months"), List.class);
        assertThat(months).hasSize(12);
        assertThat(months).allSatisfy(m -> assertThat(m.get("count")).isEqualTo(0));

        // Five weeks on, they are in one of the months before.
        clock.advance(Duration.ofDays(35));
        months = json.readValue((String) contrib(taker(bob), handle).get("months"), List.class);
        assertThat(months).hasSize(12);
        assertThat(months.stream().mapToInt(m -> ((Number) m.get("count")).intValue()).sum()).isEqualTo(3);

        // An unknown handle: zeros, never an error.
        assertThat(number(contrib(taker(bob), "t4-nobody"), "attempts")).isZero();
    }
}
