package com.jabiz.quizbuks.publishing;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * A draft publication after it is saved or copied, with what the wizard's last step shows (M-30, M-32, M-33;
 * docs/quizbuks/plans/Q4-publishing.md, D-Q4-6): every problem submitting it would be refused for, the full score of
 * its version, the highest reward and the most it can pay out.
 *
 * @param tierIds         the tiers, in their order
 * @param problems        empty when the publication can be submitted
 * @param video           Q127, of a video publication only: its video (null without one yet)
 * @param languages       Q127, of a video publication only: the languages with a title, the base first
 * @param exposureSeconds Q127, of a video publication only: the seconds a Taker watches for it to count
 */
public record SaveOutput(UUID publicationId, String status, long revision, Instant editedAt, Integer fullScore,
    BigDecimal maxReward, BigDecimal maxSpend, List<UUID> tierIds, List<Problem> problems,
    @JsonInclude(JsonInclude.Include.NON_NULL) VideoPublications.Video video,
    @JsonInclude(JsonInclude.Include.NON_NULL) List<String> languages,
    @JsonInclude(JsonInclude.Include.NON_NULL) Integer exposureSeconds) {

    public SaveOutput {
        tierIds = List.copyOf(tierIds);
        problems = List.copyOf(problems);
        languages = languages == null ? null : List.copyOf(languages);
    }

    /** A quiz publication's: nothing of a video. */
    public SaveOutput(UUID publicationId, String status, long revision, Instant editedAt, Integer fullScore,
        BigDecimal maxReward, BigDecimal maxSpend, List<UUID> tierIds, List<Problem> problems) {
        this(publicationId, status, revision, editedAt, fullScore, maxReward, maxSpend, tierIds, problems, null, null,
            null);
    }

    /** One problem the publication would be refused for at submission, the message in the caller's language. */
    public record Problem(String field, String code, String message, Map<String, Object> params) {}
}
