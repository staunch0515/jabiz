package com.jabiz.quizbuks.publishing;

import com.jabiz.entity.Violation;
import com.jabiz.process.ProcessContext;
import com.jabiz.runtime.EntityInstance;

import java.util.Map;

/**
 * What a publication is (Q127, docs/quizbuks/plans/impl/Q127.md §2): a quiz or a survey ({@link #QUIZ}, also every
 * publication written before the field was: none), or one video and its title with no questions and no reward
 * ({@link #VIDEO}, {@link VideoPublications}). Written when the draft is made and never changed. A card's
 * {@code kind} tells the three apart for the takers: the version's {@code QUIZ} or {@code SURVEY}, or {@link #VIDEO}.
 */
public final class PublicationForm {

    public static final String QUIZ = "QUIZ";
    public static final String VIDEO = "VIDEO";

    public static final String DICTIONARY = "urn:jabiz:dict:quizbuks:publication-form";
    /** The kinds of a card: a quiz, a survey or a video. */
    public static final String KIND_DICTIONARY = "urn:jabiz:dict:quizbuks:publication-kind";

    /** Whether the values of a publication (or the kind of a card) say a video publication. */
    public static boolean video(Object form) {
        return VIDEO.equals(form == null ? null : form.toString());
    }

    public static boolean video(EntityInstance publication) {
        return publication != null && video((Object) publication.get("form"));
    }

    /** Whether a card is a video publication's. */
    public static boolean videoCard(EntityInstance card) {
        return card != null && video((Object) card.get("kind"));
    }

    /**
     * Refuses (422 {@value PublishingCodes#IS_VIDEO}) a process of quizzes asked of a video publication.
     *
     * @return whether it was refused
     */
    public static boolean refuseVideo(ProcessContext ctx, EntityInstance publication) {
        if (!video(publication)) {
            return false;
        }
        ctx.reject(new Violation("publicationId", PublishingCodes.IS_VIDEO, "This publication is a video: it has no "
            + "quiz, version, questions or reward", Map.of()));
        return true;
    }

    /**
     * Refuses (422 {@value PublishingCodes#NOT_VIDEO}) a process of video publications asked of a quiz's.
     *
     * @return whether it was refused
     */
    public static boolean refuseQuiz(ProcessContext ctx, EntityInstance publication) {
        if (video(publication)) {
            return false;
        }
        ctx.reject(new Violation("publicationId", PublishingCodes.NOT_VIDEO, "This publication is not a video",
            Map.of()));
        return true;
    }

    private PublicationForm() {}
}
