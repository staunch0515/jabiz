package com.jabiz.quizbuks.content.ai;

import com.jabiz.external.ExternalJobContext;
import com.jabiz.external.ExternalJobException;
import com.jabiz.external.ExternalJobFile;
import com.jabiz.external.ExternalJobHandler;
import com.jabiz.external.ExternalJobResult;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;

/**
 * The handler of {@value ConsultJob#TYPE}: one call of Claude as every QuizBuks AI job makes it
 * ({@link ClaudeCalls#ask}: usage recorded as soon as it is known, an attempt with no answer charged its estimate). It
 * reads no database: the conversation is in the input, the materials are its one file and the cases a resource of the
 * application. A reply that is not one the pages can show (no options, a plan without steps, a question when the last
 * free answer asks for the plan) fails the attempt, so it is tried again and, failing, charged nothing to the person.
 */
@Component
class ConsultHandler implements ExternalJobHandler<ConsultJob.Input, ConsultJob.Result> {

    private final JsonMapper json;
    private final Duration requestTimeout;

    ConsultHandler(JsonMapper json, ClaudeCalls.Settings settings) {
        this.json = json;
        this.requestTimeout = settings.requestTimeout();
    }

    @Override
    public ExternalJobResult<ConsultJob.Result> run(ConsultJob.Input input, ExternalJobContext ctx) {
        if (!ClaudeService.MODELS.contains(input.model())) {
            throw ExternalJobException.permanent(AiCodes.UNAVAILABLE, "The model is not one QuizBuks allows");
        }
        List<ExternalJobFile> files = ctx.files();
        String materials = files.isEmpty() ? "" : new String(files.getFirst().bytes(), StandardCharsets.UTF_8);
        ClaudeApi.Request request = new ClaudeApi.Request(input.model(), ConsultJob.EFFORT, ConsultJob.MAX_TOKENS,
            ConsultPrompt.system(materials, ConsultPrompt.cases(input.language())), ConsultPrompt.user(input, json),
            input.userKey(), ConsultPrompt.schema(), List.of());
        ClaudeCalls.Reserved reserved = new ClaudeCalls.Reserved(ConsultJob.TYPE, input.reservedInputTokens(),
            input.reservedInputTokens() + ConsultJob.MAX_TOKENS);
        ClaudeApi.Answer answer = ClaudeCalls.ask(ctx, json, request, requestTimeout, reserved);
        boolean mustPlan = input.maxAnswers() > 0 && input.answers() + 1 >= input.maxAnswers();
        ConsultReply reply = ConsultReply.check(ConsultPrompt.parse(answer.text(), json), mustPlan);
        if (reply == null) {
            throw ClaudeErrors.badResponse("is not a consultation's turn");
        }
        return ExternalJobResult.of(new ConsultJob.Result(answer.servedModel(), answer.fellBack(), reply));
    }
}
