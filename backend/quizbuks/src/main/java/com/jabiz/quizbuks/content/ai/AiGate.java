package com.jabiz.quizbuks.content.ai;

import com.jabiz.entity.Violation;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinitionBuilder;
import com.jabiz.quizbuks.reward.QbSponsorFeatures;
import com.jabiz.quizbuks.reward.SponsorFeatureGrants;

import java.util.List;
import java.util.Map;

/**
 * Q125 (the requester 2026-12-13): a Sponsor asks the AI for questions and translations once their operator opened
 * {@value QbSponsorFeatures#AI} for them on application ({@link SponsorFeatureGrants}); otherwise 422
 * {@value AiCodes#NOT_GRANTED}. Before Q125 a lit node opened it (Q119v); those who could use it then were carried
 * over. Read before any lock by every request of a Sponsor and its quote; a reviewer's check is not a Sponsor's and is
 * not gated.
 */
final class AiGate {

    static final String GRANTED = "aiGate.granted";

    private AiGate() {}

    /** The caller's open items. */
    static <I, O> void load(ProcessDefinitionBuilder<I, O, ProcessContext> pb) {
        SponsorFeatureGrants.load(pb, GRANTED);
    }

    /** The refusal when AI is not open to the caller; none when it is. */
    static List<Violation> problems(ProcessContext ctx) {
        return SponsorFeatureGrants.has(ctx, GRANTED, QbSponsorFeatures.AI) ? List.of()
            : List.of(new Violation(null, AiCodes.NOT_GRANTED, "AI questions and translations open once the Sponsor's "
                + "operator opens them on application", Map.of()));
    }
}
