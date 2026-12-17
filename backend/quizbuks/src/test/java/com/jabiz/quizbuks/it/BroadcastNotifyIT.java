package com.jabiz.quizbuks.it;

import com.jabiz.job.JobDefinition;
import com.jabiz.runtime.job.JobRunner;
import com.jabiz.quizbuks.messaging.BroadcastNotify;
import com.jabiz.runtime.context.Actor;
import com.jabiz.runtime.test.TestPushService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpHeaders;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.TestPropertySource;

import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Board ㉚ (T2): the job {@value BroadcastNotify#JOB} tells takers of a notice by push and mail, once each.
 * A Sponsor's notice ({@code qb.sponsor-news}) goes to the takers it reaches who answered one of that Sponsor's
 * publications; the platform's announcement or promotion ({@code qb.platform-news}) to those it reaches, never a system
 * message, a promotion not to those who turned promotions off. The cells the board draws off are off until the taker
 * turns them on (decision D90): the delivery decides, the lists of a taker's notifications show them off.
 */
@TestPropertySource(properties = {"spring.profiles.active=push", "JABIZ_PUSH_SUBJECT=mailto:push@example.com"})
class BroadcastNotifyIT extends InboxItSupport {

    static final String[] VAPID = TestPushService.vapidKeys();

    @DynamicPropertySource
    static void keys(DynamicPropertyRegistry registry) {
        registry.add("JABIZ_PUSH_PUBLIC_KEY", () -> VAPID[0]);
        registry.add("JABIZ_PUSH_PRIVATE_KEY", () -> VAPID[1]);
    }

    @Autowired
    @Qualifier("qbBroadcastNotifyJob")
    JobDefinition<BroadcastNotify.NotifyInput> notifyJob;

    private JobRunner.JobRun runNotify() {
        execute("UPDATE jabiz_shedlock SET lock_until = locked_at");
        return jobRunner.execute(notifyJob, clock.instant());
    }

    /** The news pushes queued for a user: their template and link. */
    private static List<String> newsPushesOf(String userId) {
        return query("""
            SELECT payload->>'template' AS template, payload->>'link' AS link FROM sys_outbox_event
            WHERE event_type = 'jabiz.push.queued' AND payload->>'userId' = ?
              AND payload->>'template' IN ('qb.sponsor-news', 'qb.platform-news') ORDER BY event_seq""", userId)
            .stream().map(row -> row.get("template") + " " + row.get("link")).toList();
    }

    private static List<Map<String, Object>> newsMailTo(String userId) {
        return mailTo(userId).stream()
            .filter(m -> String.valueOf(m.get("template")).matches("qb\\.(sponsor|platform)-news")).toList();
    }

    private static List<Object> notifiedOf(String userId) {
        return query("SELECT broadcast_id FROM qb_broadcast_notified WHERE user_id = ?", userId).stream()
            .map(row -> String.valueOf(row.get("broadcast_id"))).map(Object.class::cast).toList();
    }

    @Test
    void aSponsorsNoticeIsPushedAndMailedOnceToTheTakersWhoAnsweredThatSponsor() {
        String sponsor = newSponsor(unique("s-news"));
        credit(sponsor, 20_000);
        String publicationId = livePublication(sponsor, "News");
        String answered = newTaker(unique("t-news-answered"), "JP");
        String started = newTaker(unique("t-news-started"), "JP");
        String stranger = newTaker(unique("t-news-stranger"), "JP");
        play(answered, publicationId, true, true);
        start(taker(started), publicationId);
        clock.advance(Duration.ofMinutes(1));

        String notice = notice(sponsor, publicationId, List.of("JP"));
        runNotify();

        assertThat(newsPushesOf(answered)).containsExactly("qb.sponsor-news inbox");
        assertThat(newsMailTo(answered)).singleElement().satisfies(m -> {
            assertThat(m.get("template")).isEqualTo("qb.sponsor-news");
            assertThat(m.get("category")).isEqualTo("NOTIFICATION");
            assertThat(String.valueOf(m.get("params"))).contains("sponsor");
        });
        assertThat(notifiedOf(answered)).containsExactly(notice);
        // Who only started (no submitted attempt) and who never played hear nothing; nor does the Sponsor.
        assertThat(newsPushesOf(started)).isEmpty();
        assertThat(newsPushesOf(stranger)).isEmpty();
        assertThat(newsMailTo(stranger)).isEmpty();
        assertThat(newsPushesOf(sponsor)).isEmpty();

        // The next minute's run tells nobody again.
        clock.advance(Duration.ofMinutes(1));
        runNotify();
        assertThat(newsPushesOf(answered)).hasSize(1);
        assertThat(newsMailTo(answered)).hasSize(1);
    }

    /** The push of a Sponsor's notice for a taker of {@code userId}: its parameters as queued. */
    private static String newsPushParams(String userId) {
        return query("""
            SELECT payload::text AS p FROM sys_outbox_event
            WHERE event_type = 'jabiz.push.queued' AND payload->>'userId' = ?
              AND payload->>'template' = 'qb.sponsor-news' ORDER BY event_seq""", userId)
            .stream().map(row -> String.valueOf(row.get("p"))).findFirst().orElse("");
    }

    private void language(String userId, String locale) {
        client.post().uri("/api/auth/account/locale").contentType(org.springframework.http.MediaType.APPLICATION_JSON)
            .header(HttpHeaders.AUTHORIZATION, "Bearer " + tokens.issue(new Actor(userId, null, Set.of(), Set.of(),
                clock.instant(), null, "app", true)).token())
            .bodyValue(Map.of("locale", locale)).exchange().expectStatus().is2xxSuccessful();
    }

    /**
     * Every text a Taker sees in their language (the requester, 2026-12-16): the push and the mail name the Sponsor's
     * company in the taker's language, else as the Sponsor wrote it.
     */
    @Test
    void theNoticeNamesTheCompanyInEachTakersLanguage() {
        String sponsor = newSponsor(unique("s-news-lang"));
        credit(sponsor, 20_000);
        saveSponsorProfile(sponsorToken(sponsor), body("displayName", "Ann", "company", "云岭茶舍", "intro", "Hello",
            "companyNames", Map.of("en", Map.of("text", "Yunling Teahouse"))));
        String publicationId = livePublication(sponsor, "News");
        String english = newTaker(unique("t-news-en"), "JP");
        String japanese = newTaker(unique("t-news-ja"), "JP");
        language(english, "en");
        language(japanese, "ja");
        play(english, publicationId, true, true);
        play(japanese, publicationId, true, true);
        clock.advance(Duration.ofMinutes(1));

        notice(sponsor, publicationId, List.of("JP"));
        runNotify();

        assertThat(newsPushParams(english)).contains("Yunling Teahouse");
        assertThat(newsPushParams(japanese)).contains("云岭茶舍").doesNotContain("Yunling Teahouse");
        assertThat(String.valueOf(newsMailTo(english).getFirst().get("params"))).contains("Yunling Teahouse");
        assertThat(String.valueOf(newsMailTo(japanese).getFirst().get("params"))).contains("云岭茶舍");
    }

    @Test
    void thePlatformsNewsGoesToItsAudienceButNeverASystemMessageNorAPromotionTurnedOff() {
        String reader = newTaker(unique("t-pnews-reader"), "JP");
        String noPromo = newTaker(unique("t-pnews-nopromo"), "JP");
        run("QB_INBOX_SETTINGS_SAVE", taker(noPromo), body("promoOff", true));
        clock.advance(Duration.ofMinutes(1));

        String system = announce(announcement("Maintenance"));
        String news = announce(announcement("New feature", "type", "NOTICE"));
        String promo = announce(announcement("Spring event", "type", "PROMO"));
        runNotify();

        assertThat(newsPushesOf(reader)).containsExactly("qb.platform-news inbox", "qb.platform-news inbox");
        assertThat(notifiedOf(reader)).containsExactlyInAnyOrder(news, promo).doesNotContain(system);
        assertThat(newsMailTo(reader)).extracting(m -> m.get("template"))
            .containsExactly("qb.platform-news", "qb.platform-news");
        // The taker who turned promotions off hears of the announcement only.
        assertThat(notifiedOf(noPromo)).containsExactly(news);
        assertThat(newsPushesOf(noPromo)).hasSize(1);

        // Once each.
        clock.advance(Duration.ofMinutes(1));
        runNotify();
        assertThat(newsPushesOf(reader)).hasSize(2);

        // A notice older than a day is not told late: a taker registered since does not hear of it.
        clock.advance(Duration.ofDays(2));
        String late = newTaker(unique("t-pnews-late"), "JP");
        runNotify();
        assertThat(notifiedOf(late)).isEmpty();
    }

    @Test
    @SuppressWarnings("unchecked")
    void theCellsTheBoardDrawsOffAreOffUntilTheTakerTurnsThemOn() {
        String takerId = newTaker(unique("t-pnews-prefs"), "JP");
        String bearer = "Bearer " + tokens.issue(new Actor(takerId, null, Set.of(), Set.of(), clock.instant(), null,
            "app", true)).token();
        Map<String, Object> mail = client.get().uri("/api/auth/mail/preferences")
            .header(HttpHeaders.AUTHORIZATION, bearer).header(HttpHeaders.ACCEPT_LANGUAGE, "zh").exchange()
            .expectStatus().isOk().expectBody(MAP).returnResult().getResponseBody();
        Map<String, Object> push = client.get().uri("/api/auth/account/push")
            .header(HttpHeaders.AUTHORIZATION, bearer).header(HttpHeaders.ACCEPT_LANGUAGE, "zh").exchange()
            .expectStatus().isOk().expectBody(MAP).returnResult().getResponseBody();
        // Board ㉚: off are the replies' mail, the answered Sponsors' mail, the invitations' push and both of the
        // platform's; the rest start on.
        assertThat(subscribed((List<Map<String, Object>>) mail.get("templates"))).containsAllEntriesOf(Map.of(
            "qb.prize-won", true, "qb.conversation-reply", false, "qb.sponsor-news", false, "qb.invitation", true,
            "qb.platform-news", false));
        assertThat(subscribed((List<Map<String, Object>>) push.get("templates"))).containsAllEntriesOf(Map.of(
            "qb.prize-won", true, "qb.conversation-reply", true, "qb.sponsor-news", true, "qb.invitation", false,
            "qb.platform-news", false));
        assertThat((List<Map<String, Object>>) mail.get("templates"))
            .filteredOn(t -> String.valueOf(t.get("template")).matches("qb\\.(sponsor|platform)-news"))
            .extracting(t -> t.get("displayName")).containsExactlyInAnyOrder("答过的发起方", "平台消息");
    }

    private static Map<Object, Object> subscribed(List<Map<String, Object>> templates) {
        Map<Object, Object> out = new java.util.HashMap<>();
        templates.forEach(t -> out.put(t.get("template"), t.get("subscribed")));
        return out;
    }
}
