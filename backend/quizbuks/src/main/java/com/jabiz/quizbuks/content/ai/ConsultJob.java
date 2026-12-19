package com.jabiz.quizbuks.content.ai;

import com.jabiz.external.ExternalJobType;
import com.jabiz.quizbuks.help.QbHelpMaterials;
import com.jabiz.quizbuks.setup.QbParams;

import java.time.Duration;
import java.util.List;

/**
 * The asynchronous external job {@value #TYPE} (需求方 2026-12-18, board SAI): the AI consultation's next turn, a
 * question with its options or the plan. A Sponsor's is their AI job of kind {@value QbAi#KIND_CONSULT}, charged to
 * their AI credit and finished by the AI's outcome processes as every request of theirs. The handler reads no
 * database: the input holds the conversation so far, the Sponsor's figures (totals only, never a Taker) and the
 * anonymous key; its one file is the published materials of the Sponsor's entry and language (the AI help's snapshot,
 * {@link QbHelpMaterials}). Paused while {@code qb.ai.consult.enabled} is not {@code true} (platform decision D52
 * item 4).
 */
public final class ConsultJob {

    public static final String TYPE = "qb.ai.consult";
    /**
     * A business-site visitor's answer (board B11): the same handler, started by the platform itself
     * ({@code QB_AI_CONSULT_VISITOR_RUN}, the system's request: only it may give the job the help materials) and paid
     * by it. A type of its own so that the visitors' jobs, all the one requester's, have their own number open at a
     * time ({@value #VISITOR_MAX_OPEN}) rather than a Sponsor's two.
     */
    public static final String VISITOR_TYPE = "qb.ai.consult-visitor";
    /** The visitors' answers being answered at once, all of them (the rest are refused as busy: ⑦ "再试一次"). */
    public static final int VISITOR_MAX_OPEN = 20;

    /** The output one turn may use, thinking included: a plan is the longest. */
    public static final int MAX_TOKENS = 6_000;
    public static final String EFFORT = "low";
    public static final int ATTEMPTS = 2;
    public static final Duration ATTEMPT_TIMEOUT = Duration.ofMinutes(3);
    public static final int MAX_JOB_INPUT_BYTES = 64 * 1024;
    /** The turns of the conversation sent with an answer: the latest ones (a consultation is short). */
    public static final int MAX_TURNS = 40;

    /** One message of the conversation so far: the AI's ({@code ai}) or the person's ({@code person}). */
    public record Turn(String role, String text) {}

    /**
     * @param channel             {@code SPONSOR} or {@code VISITOR}
     * @param facts               the Sponsor's figures as JSON (none for a visitor)
     * @param answers             the person's answers the AI answered before this one
     * @param reservedInputTokens what an attempt's input may come to (the estimate charged for an attempt that recorded
     *                            nothing)
     */
    public record Input(String model, String channel, String language, String facts, List<Turn> history,
        String answer, int answers, int maxAnswers, String userKey, long reservedInputTokens) {

        public Input {
            history = history == null ? List.of() : List.copyOf(history);
        }

        /** Sizes only: the conversation is the person's. */
        @Override
        public String toString() {
            return "Input[model=" + model + ", channel=" + channel + ", language=" + language + ", facts="
                + (facts == null ? 0 : facts.length()) + " chars, history=" + history.size() + " turns, answer="
                + (answer == null ? 0 : answer.length()) + " chars, answers=" + answers + "]";
        }
    }

    /** @param reply the AI's next turn, checked ({@link ConsultReply#check}) */
    public record Result(String servedModel, boolean fellBack, ConsultReply reply) {

        @Override
        public String toString() {
            return "Result[servedModel=" + servedModel + ", kind=" + (reply == null ? null : reply.kind()) + "]";
        }
    }

    /**
     * The job type of a Sponsor's consultation: short calls, {@value #ATTEMPTS} attempts, one open per consultation
     * (its reference), held while the consultation's switch is off.
     */
    public static ExternalJobType<Input, Result> type(int maxConcurrency) {
        return type(TYPE, maxConcurrency, AiQuestionsJob.MAX_OPEN);
    }

    /** The job type of a visitor's consultation ({@value #VISITOR_TYPE}): as a Sponsor's, its own open number. */
    public static ExternalJobType<Input, Result> visitorType(int maxConcurrency) {
        return type(VISITOR_TYPE, maxConcurrency, VISITOR_MAX_OPEN);
    }

    private static ExternalJobType<Input, Result> type(String name, int maxConcurrency, int maxOpen) {
        return ExternalJobType.define(name, Input.class, Result.class, t -> t
            .handler(ConsultHandler.class).services(ClaudeService.SERVICE)
            .timeout(ATTEMPT_TIMEOUT).retry(ATTEMPTS, Duration.ofSeconds(5), Duration.ofSeconds(30))
            .maxConcurrency(maxConcurrency).maxOpenPerRequester(maxOpen).oneOpenPerReference()
            .maxInputSize(MAX_JOB_INPUT_BYTES)
            .inputFiles(1, QbHelpMaterials.MAX_FILE_BYTES, QbHelpMaterials.POLICY)
            .onCompleted(AiProcesses.COMPLETED).onFailed(AiProcesses.FAILED)
            .onCancelled(AiProcesses.CANCELLED_JOB).enabledBy(QbParams.AI_CONSULT_ENABLED));
    }

    private ConsultJob() {}
}
