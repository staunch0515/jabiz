package com.jabiz.quizbuks.it;

import com.jabiz.quizbuks.conversation.ConversationProcesses;
import com.jabiz.quizbuks.page.SponsorPageProcesses;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * T4c (board ㉒): the taker sees one thread a Sponsor. {@code qb.app.sponsor-thread} gives the messages of all the
 * caller's conversations with the Sponsor of the one named (one a quiz, Q82), newest first with the quiz each is
 * about, older pages before a message; never another taker's, never another Sponsor's, never who wrote.
 * {@code qb.app.conversations} names the Sponsor's picture and published page for the head.
 */
class ConversationThreadIT extends InboxItSupport {

    private String publishedPage(String sponsor) {
        String token = sponsorToken(sponsor);
        saveSponsorProfile(token, body("displayName", "Ann", "company", "Tea House", "intro", "Hello"));
        String handle = "t4c-" + UUID.randomUUID().toString().substring(0, 8);
        run(SponsorPageProcesses.SAVE, token, body("handle", handle, "language", "en", "headline", "Leaves",
            "website", "https://example.com"));
        Map<String, Object> submitted = run(SponsorPageProcesses.SUBMIT, token, body());
        run("APPROVAL_DECIDE", sponsorReviewer(), body("requestId", submitted.get("approvalRequestId"),
            "decision", "APPROVE"));
        deliverEvents();
        return handle;
    }

    private String open(String taker, String publication, String text) {
        clock.advance(Duration.ofMinutes(1));
        return (String) run(ConversationProcesses.OPEN, taker(taker), body("publicationId", publication, "body", text))
            .get("conversationId");
    }

    private void reply(String sponsor, String conversationId, String text) {
        clock.advance(Duration.ofMinutes(1));
        run(ConversationProcesses.SEND, sponsorToken(sponsor), body("conversationId", conversationId, "body", text));
    }

    private List<Map<String, Object>> thread(String taker, Map<String, Object> params, int limit) {
        return items("qb.app.sponsor-thread", taker(taker), Map.of("params", params, "limit", limit));
    }

    @Test
    void oneThreadASponsorAcrossItsQuizzesNewestFirstPagedByTime() {
        String sponsor = newSponsor(unique("s-t4c"));
        credit(sponsor, 1_000);
        String handle = publishedPage(sponsor);
        String leaf = livePublication(sponsor, "T4c leaf", Map.of("regions", List.of("GLOBAL")));
        String habits = livePublication(sponsor, "T4c habits", Map.of("regions", List.of("GLOBAL")));
        String other = newSponsor(unique("s-t4c-other"));
        credit(other, 1_000);
        String elsewhere = livePublication(other, "T4c elsewhere", Map.of("regions", List.of("GLOBAL")));
        String taker = newTaker(unique("t-t4c"), "JP");
        String stranger = newTaker(unique("t-t4c-stranger"), "JP");
        for (String publication : List.of(leaf, habits, elsewhere)) play(taker, publication, true, true);
        play(stranger, leaf, true, true);

        String first = open(taker, habits, "Which water for black tea?");
        reply(sponsor, first, "About 90 degrees.");
        String second = open(taker, leaf, "Open on weekends?");
        reply(sponsor, second, "Yes, show your code.");
        open(taker, elsewhere, "Not this Sponsor");
        open(stranger, leaf, "Not this taker");

        // From either conversation the same thread: both quizzes, newest first, each message with its quiz.
        List<Map<String, Object>> all = thread(taker, Map.of("conversationId", second), 50);
        assertThat(all).extracting(row -> row.get("body")).containsExactly("Yes, show your code.", "Open on weekends?",
            "About 90 degrees.", "Which water for black tea?");
        assertThat(all).extracting(row -> row.get("conversationId")).containsExactly(second, second, first, first);
        assertThat(all).extracting(row -> row.get("publicationName"))
            .containsExactly("T4c leaf", "T4c leaf", "T4c habits", "T4c habits");
        assertThat(all).extracting(row -> row.get("sender")).containsExactly("SPONSOR", "TAKER", "SPONSOR", "TAKER");
        assertThat(all.getFirst()).containsOnlyKeys("messageId", "conversationId", "publicationId", "publicationName",
            "cover", "sender", "body", "createdAt");
        assertThat(thread(taker, Map.of("conversationId", first), 50)).isEqualTo(all);

        // Older ones before the oldest shown.
        Map<String, Object> oldest = thread(taker, Map.of("conversationId", second), 2).getLast();
        assertThat(thread(taker, Map.of("conversationId", second, "before", oldest.get("createdAt"),
            "beforeId", oldest.get("messageId")), 50)).extracting(row -> row.get("body"))
            .containsExactly("About 90 degrees.", "Which water for black tea?");

        // Only the caller's conversations: another taker's is not there, nor is it a way in.
        assertThat(thread(stranger, Map.of("conversationId", second), 50)).isEmpty();
        assertThat(thread(taker, Map.of("conversationId", UUID.randomUUID().toString()), 50)).isEmpty();

        // The head: the Sponsor's picture and page.
        assertThat(items("qb.app.conversations", taker(taker), Map.of("params", Map.of("conversationId", second))))
            .singleElement().satisfies(row -> assertThat(row).containsEntry("sponsorHandle", handle)
                .containsKey("sponsorAvatar"));
    }
}
