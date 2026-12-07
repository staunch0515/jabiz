package com.jabiz.quizbuks.content.ai;

import com.jabiz.entity.Violation;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinitionBuilder;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.quizbuks.tree.SponsorGates;
import com.jabiz.runtime.process.steps.LoadParams;

import java.util.List;
import java.util.Map;

/**
 * Q119v (the requester's ruling R1, board S36 「开通：用 AI 额度出题和翻译」): the gate {@value QbParams#TREE_GATE_AI}. Unset
 * (absent or blank), every Sponsor may ask the AI for questions and translations as before; set, only a Sponsor who
 * lit the node it names ({@link SponsorGates}, as the reward methods' gates), otherwise 422
 * {@value AiCodes#GATE_CLOSED}. Read before any lock by every request of a Sponsor and its quote; a reviewer's check
 * is not a Sponsor's and is not gated.
 */
final class AiGate {

    static final String PARAMS = "aiGate.params";
    static final String PREFIX = "aiGate.";

    private AiGate() {}

    /** The gate's parameter at the operation time and, when it names a node, the caller's lighting of it. */
    static <I, O> void load(ProcessDefinitionBuilder<I, O, ProcessContext> pb) {
        pb.step("Load the AI gate", LoadParams.<ProcessContext>optional(ProcessContext::opTime, PARAMS,
                QbParams.TREE_GATE_AI))
            .steps(b -> SponsorGates.load(b, PARAMS, List.of(QbParams.TREE_GATE_AI), PREFIX));
    }

    /** The refusal when the gate holds AI back from the caller; none when it lets them through. */
    static List<Violation> problems(ProcessContext ctx) {
        return SponsorGates.allows(ctx, PARAMS, QbParams.TREE_GATE_AI, PREFIX) ? List.of()
            : List.of(new Violation(null, AiCodes.GATE_CLOSED, "AI questions and translations open once the "
                + "Sponsor lights the node " + QbParams.TREE_GATE_AI + " names", Map.of()));
    }
}
