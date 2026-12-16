package com.jabiz.quizbuks.publishing;

import com.jabiz.quizbuks.content.QuizSnapshot;
import com.jabiz.quizbuks.content.VideoEmbeds;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** The card's video (Q63, Q75, F-S12, F-S15): the materials' order and the shared video's place in it. */
class CardVideoTest {

    static final String YOUTUBE = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
    static final String SHORTS = "https://www.youtube.com/shorts/dQw4w9WgXcQ";
    static final String BILIBILI = "https://www.bilibili.com/video/BV1GJ411x7h7";
    static final String FILE = "https://videos.example.com/cats.mp4";
    static final String PAGE = "https://videos.example.com/watch/cats";

    static QuizSnapshot.Material video(String url, boolean watch) {
        return video(url, watch, watch ? 60 : null);
    }

    static QuizSnapshot.Material video(String url, boolean watch, Integer durationSec) {
        return new QuizSnapshot.Material(1, "VIDEO_LINK", "Video", null, null, url, null, null, List.of(), watch, null,
            durationSec, false);
    }

    static PublicationSharedVideos.Frozen shared(String url, boolean vertical) {
        return new PublicationSharedVideos.Frozen("v1", url, 30, vertical, "p1");
    }

    static String player(String url) {
        return VideoEmbeds.player(url).orElseThrow();
    }

    @Test
    void theMaterialsGiveTheWatchedVideoThenASiteOrAFileThenAPage() {
        assertThat(PublicationEditing.cardVideo(List.of(video(PAGE, false), video(BILIBILI, false), video(YOUTUBE,
            true)))).isEqualTo(new PublicationEditing.CardVideo(player(YOUTUBE), true, 60, false));
        assertThat(PublicationEditing.cardVideo(List.of(video(PAGE, false), video(FILE, false))).player())
            .isEqualTo(player(FILE));
        assertThat(PublicationEditing.cardVideo(List.of(video(PAGE, false))).player()).isEqualTo(player(PAGE));
        assertThat(PublicationEditing.cardVideo(List.of())).isEqualTo(PublicationEditing.CardVideo.NONE);
    }

    @Test
    void aSharedVideoTakesTheCardUnlessOneMustBeWatched() {
        // Before the materials' videos, whatever its kind (F-S15: a page too), never one to watch.
        assertThat(PublicationEditing.cardVideo(List.of(video(BILIBILI, false)), shared(PAGE, false)))
            .isEqualTo(new PublicationEditing.CardVideo(player(PAGE), false, 30, false));
        assertThat(PublicationEditing.cardVideo(List.of(video(FILE, false)), shared(SHORTS, false)))
            .isEqualTo(new PublicationEditing.CardVideo(player(SHORTS), false, 30, true));
        assertThat(PublicationEditing.cardVideo(List.of(), shared(FILE, true)))
            .isEqualTo(new PublicationEditing.CardVideo(player(FILE), false, 30, true));
        // A video to watch keeps the card (Q75); the shared one then only counts as foreign.
        assertThat(PublicationEditing.cardVideo(List.of(video(FILE, true)), shared(YOUTUBE, false)))
            .isEqualTo(new PublicationEditing.CardVideo(player(FILE), true, 60, false));
    }

    /**
     * P13: every card video carries its length when it is known (the pages show it; watching first is no longer
     * required), the watched one's as before, an ordinary one's from its material, a shared one's from the share; an
     * unknown length stays none.
     */
    @Test
    void everyCardVideoCarriesItsKnownLength() {
        assertThat(PublicationEditing.cardVideo(List.of(video(PAGE, false, 45), video(YOUTUBE, false, 130))))
            .isEqualTo(new PublicationEditing.CardVideo(player(YOUTUBE), false, 130, false));
        assertThat(PublicationEditing.cardVideo(List.of(video(PAGE, false, 45))))
            .isEqualTo(new PublicationEditing.CardVideo(player(PAGE), false, 45, false));
        assertThat(PublicationEditing.cardVideo(List.of(video(YOUTUBE, true, 130), video(FILE, false, 20))))
            .isEqualTo(new PublicationEditing.CardVideo(player(YOUTUBE), true, 130, false));
        assertThat(PublicationEditing.cardVideo(List.of(video(YOUTUBE, false, null))))
            .isEqualTo(new PublicationEditing.CardVideo(player(YOUTUBE), false, null, false));
        assertThat(PublicationEditing.cardVideo(List.of(video(FILE, false, 20)), shared(YOUTUBE, false)).durationSec())
            .isEqualTo(30);
    }

    /** 2026-12-16: the card's video in each offered language whose translated materials give another one. */
    @Test
    void eachLanguageHasItsOwnVideoWhenItsMaterialsGiveAnother() {
        QuizSnapshot snapshot = new QuizSnapshot("T", null, null, 300, false, List.of(video(BILIBILI, false, 90)),
            List.of(), false, java.util.Map.of(
                "ja", new QuizSnapshot.Language(java.util.Map.of(), java.util.Map.of(), List.of(video(FILE, false, null))),
                "en", new QuizSnapshot.Language(java.util.Map.of(), java.util.Map.of(), List.of(video(BILIBILI, false)))));
        PublicationEditing.CardVideo main = PublicationEditing.cardVideo(snapshot.materials());
        var videos = PublicationEditing.languageVideos(snapshot, List.of("zh", "ja", "en"), "zh", null, main);
        // ja: its own file, the base's length where it gives none; en: the same video as the base's, so none of its own.
        assertThat(videos).containsOnlyKeys("ja");
        assertThat(videos.get("ja")).isEqualTo(new PublicationEditing.CardVideo(player(FILE), false, 90, false));
        // A language not offered has none; a shared video is every language's.
        assertThat(PublicationEditing.languageVideos(snapshot, List.of("zh"), "zh", null, main)).isEmpty();
        PublicationEditing.CardVideo sharedMain = PublicationEditing.cardVideo(snapshot.materials(), shared(YOUTUBE, false));
        assertThat(PublicationEditing.languageVideos(snapshot, List.of("zh", "ja"), "zh", shared(YOUTUBE, false),
            sharedMain)).isEmpty();
    }
}
