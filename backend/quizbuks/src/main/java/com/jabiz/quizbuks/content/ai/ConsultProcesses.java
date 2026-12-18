package com.jabiz.quizbuks.content.ai;

import com.jabiz.entity.Violation;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.consult.ConsultMessages;
import com.jabiz.quizbuks.consult.QbConsult;
import com.jabiz.quizbuks.content.QuizEditing;
import com.jabiz.quizbuks.help.QbHelp;
import com.jabiz.quizbuks.help.QbHelpMaterials;
import com.jabiz.quizbuks.identity.CallerChecks;
import com.jabiz.quizbuks.messaging.ConsentChecks;
import com.jabiz.quizbuks.messaging.QbLegal;
import com.jabiz.quizbuks.publishing.SponsorChecks;
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.runtime.BusinessRuleViolationException;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.EntityNotFoundException;
import com.jabiz.runtime.param.ParamEntities;
import com.jabiz.runtime.process.steps.HoldLock;
import com.jabiz.runtime.process.steps.QueryEntities;
import com.jabiz.runtime.process.steps.RunTemplate;
import com.jabiz.runtime.process.steps.StartExternalJob;
import com.jabiz.security.Sensitive;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * The AI consultation of a Sponsor (boards SAI, SAI-s, SAI-m; the requester, 2026-12-18): the Sponsor answers the AI's
 * questions about their goal and the AI ends with a plan of what to do in QuizBuks. Each answer is one job
 * {@value ConsultJob#TYPE} of kind {@value QbAi#KIND_CONSULT}, charged to the Sponsor's AI credit and counted in their AI
 * limits as every request of theirs, finished by the AI's outcome processes ({@link ConsultOutcomes}); a failed one is
 * not counted as an answer, and the Sponsor tries it again ({@code retry}).
 *
 * <p>The opening question is the platform's own ({@link ConsultMessages#sponsorOpening}), written when the first answer
 * starts the consultation: opening the drawer costs nothing. The AI is sent the help materials of the Sponsor page (the
 * job's file, as the AI help's), the consultation so far and the Sponsor's own figures (their quizzes, publications,
 * maps and achievements, through their own templates); nothing of a Taker. The fee and the "next step" buttons are the
 * page's fixed text, never the AI's.
 *
 * <p>Lock order: {@code qb.ai-consult:<consultation>} → {@code qb.ai:<sponsor>} → {@code qb.ai:*}.
 */
public final class ConsultProcesses {

    public static final String ASK = "QB_AI_CONSULT_ASK";
    /** The prompt's cases are files: read with the processes at start-up, not on the first request (BlockHound). */
    static final int CASE_LANGUAGES = ConsultPrompt.load();

    static final String CONSULT = "consult";
    static final String MESSAGES = "consultMessages";
    static final String MATERIAL = "consultMaterial";
    static final String MATERIAL_FILE = "consultMaterialFile";
    static final String CONSULT_PARAMS = "consultParams";
    static final String QUIZZES = "consultQuizzes";
    static final String PUBLICATIONS = "consultPublications";
    static final String TREES = "consultTrees";
    static final String ACHIEVEMENTS = "consultAchievements";
    static final String CONSULT_ID = "consultId";
    static final String PERSON_MESSAGE = "consultPersonMessage";

    /** The figures sent of each list: the latest ones (the AI needs what the Sponsor has, not all of it). */
    static final int FACT_ROWS = 20;
    /** The longest text of a figure sent (a title, a name). */
    static final int FACT_TEXT = 120;

    private static final JsonMapper JSON = JsonMapper.builder().build();

    /**
     * @param consultId         the consultation to go on with; none starts a new one (a new round)
     * @param answer            the Sponsor's answer: an option they tapped or what they wrote; none with {@code retry}
     * @param retry             ask the AI again for the last answer it failed to answer
     * @param language          the page's language: the AI answers in it (a new consultation keeps it)
     * @param aiNoticeVersionNo the version of the AI notice the page showed, when the Sponsor accepts it now
     */
    public record AskInput(UUID consultId, @Sensitive @Size(max = QbConsult.ANSWER_LENGTH) String answer,
        Boolean retry, @Pattern(regexp = "en|zh|ja") String language, @Positive Integer aiNoticeVersionNo) {

        /**
         * The answer is masked in the process record ({@code input_summary}) and here: the conversation is kept a year
         * and read only through the recorded {@code QB_AI_CONSULT_OPEN} (AI notice, privacy policy), never in the
         * process log that outlives it.
         */
        @Override
        public String toString() {
            return "AskInput[consultId=" + consultId + ", answer=" + (answer == null ? "null" : "***") + ", retry="
                + retry + ", language=" + language + ", aiNoticeVersionNo=" + aiNoticeVersionNo + "]";
        }
    }

    /** @param estimatedTokens what the job may use at most, counted against the month until it finishes */
    public record AskOutput(String consultId, String aiJobId, String externalJobId, String status,
        long estimatedTokens) {}

    private ConsultProcesses() {}

    public static ProcessDefinition<AskInput, AskOutput, ProcessContext> ask(ZoneId zone, AiUserKeys userKeys) {
        return ProcessDefinition.define(ASK, 1, AskInput.class, AskOutput.class, ProcessContext.class,
            pb -> {
                pb.description("Sends the Sponsor's answer to the AI consultation; the AI's next question or plan "
                        + "follows when its job finishes.")
                    .permissions(QbPermissions.AI_CONSULT_USE)
                    .requiresVerifiedEmail()
                    .steps(CallerChecks::refuseBanned)
                    .contextFactory((start, input) -> {
                        ProcessContext ctx = new ProcessContext(start);
                        ctx.put(AiProcesses.INPUT, input);
                        return ctx;
                    })
                    .outputMapper(ctx -> {
                        AiProcesses.RequestOutput job = ctx.get(AiProcesses.OUTPUT, AiProcesses.RequestOutput.class);
                        return new AskOutput(String.valueOf((Object) ctx.get(CONSULT_ID)), job.aiJobId(),
                            job.externalJobId(), job.status(), job.estimatedTokens());
                    })
                    .step("Lock the consultation", HoldLock.<ProcessContext>exclusive(
                        ctx -> QbConsult.lock(consultOf(ctx))))
                    .steps(SponsorChecks::load)
                    .steps(b -> ConsentChecks.load(b, "Load the AI notice", List.of(QbLegal.AI_NOTICE),
                        ctx -> ctx.request().actorId()))
                    .step("Load the settings", AiProcesses.loadSettings())
                    .steps(AiGate::load)
                    // The caller's own consultation (another's is none: 404), its messages, the help materials of the
                    // Sponsor page in the language, and the consultation's own parameters.
                    .step("Load the consultation", QueryEntities.<ProcessContext>all(
                        QueryEntities.query(QbConsult.defaultDataset(QbConsult.CONSULT), ctx -> EntityQuery.builder()
                            .where(new QueryPredicate.And(List.of(
                                new QueryPredicate.Eq("consultId", consultOf(ctx)),
                                new QueryPredicate.Eq("channel", QbConsult.SPONSOR),
                                new QueryPredicate.Eq("sponsorId", ctx.request().actorId())))).limit(1).build(),
                            CONSULT),
                        QueryEntities.query(QbConsult.defaultDataset(QbConsult.MESSAGE), ctx -> EntityQuery.builder()
                            .where(new QueryPredicate.And(List.of(
                                new QueryPredicate.Eq("consultId", consultOf(ctx)),
                                new QueryPredicate.Eq("sponsorId", ctx.request().actorId()))))
                            .limit(ConsultJob.MAX_TURNS + 1).build(), MESSAGES),
                        QueryEntities.query(QbHelpMaterials.defaultDataset(QbHelpMaterials.MATERIAL),
                            ctx -> EntityQuery.builder().where(new QueryPredicate.And(List.of(
                                new QueryPredicate.Eq("entry", QbHelp.SPONSOR),
                                new QueryPredicate.Eq("language", languageOf(ctx))))).limit(1).build(), MATERIAL),
                        QueryEntities.query(ParamEntities.DATASET, ctx -> EntityQuery.builder()
                            .where(new QueryPredicate.In(ParamEntities.KEY, List.of(QbParams.AI_CONSULT_ENABLED,
                                QbParams.AI_CONSULT_ANSWERS))).limit(4).build(), CONSULT_PARAMS)))
                    // The Sponsor's own figures, through the templates of their own pages (each scoped to them).
                    .step("Load the Sponsor's quizzes", RunTemplate.<ProcessContext>of("qb.sponsor.quizzes",
                        ctx -> Map.of(), QUIZZES))
                    .step("Load the Sponsor's publications", RunTemplate.<ProcessContext>of("qb.sponsor.publications",
                        ctx -> Map.of(), PUBLICATIONS))
                    .step("Load the Sponsor's maps", RunTemplate.<ProcessContext>of("qb.sponsor.trees",
                        ctx -> Map.of(), TREES))
                    .step("Load the Sponsor's achievements", RunTemplate.<ProcessContext>of("qb.sponsor.achievements",
                        ctx -> Map.of(), ACHIEVEMENTS))
                    .compute("Prepare the answer", (metadata, ctx) -> prepare(ctx, userKeys));
                AiProcesses.limited(pb, zone);
                pb.step("Start the job", StartExternalJob.<ProcessContext>of(ConsultJob.TYPE,
                            ctx -> ctx.get(AiProcesses.JOB_INPUT))
                        .reference(ctx -> QbConsult.reference(ctx.get(CONSULT_ID)))
                        .files(ctx -> ctx.contains(MATERIAL_FILE) ? List.of((UUID) ctx.get(MATERIAL_FILE)) : List.of())
                        .outputKey(AiProcesses.EXTERNAL_JOB_ID))
                    .compute("Record the job", (metadata, ctx) -> {
                        AiProcesses.record(ctx, zone);
                        recordAnswer(ctx);
                    });
            });
    }

    /** The consultation asked about ({@code ""} for a new one: a value no consultation has). */
    static String consultOf(ProcessContext ctx) {
        UUID id = ctx.get(AiProcesses.INPUT, AskInput.class).consultId();
        return id == null ? "" : id.toString();
    }

    static String languageOf(ProcessContext ctx) {
        AskInput input = ctx.get(AiProcesses.INPUT, AskInput.class);
        EntityInstance consult = AiProcesses.first(ctx, CONSULT);
        if (consult != null) {
            return String.valueOf((Object) consult.get("language"));
        }
        return input.language() == null ? "en" : input.language();
    }

    static void prepare(ProcessContext ctx, AiUserKeys userKeys) {
        AskInput input = ctx.get(AiProcesses.INPUT, AskInput.class);
        String actor = ctx.request().actorId();
        AiProcesses.Common common = AiProcesses.common(ctx, input.aiNoticeVersionNo());
        List<Violation> problems = common.problems();
        Map<String, String> params = new LinkedHashMap<>();
        for (EntityInstance row : AiProcesses.rows(ctx, CONSULT_PARAMS)) {
            Object value = row.get(ParamEntities.VALUE);
            params.put(String.valueOf((Object) row.get(ParamEntities.KEY)), value == null ? null : value.toString());
        }
        if (!"true".equals(params.get(QbParams.AI_CONSULT_ENABLED))) {
            problems.add(new Violation(null, AiCodes.CONSULT_OFF, "The AI consultation is not open", Map.of()));
        }
        int maxAnswers = answersOf(params.get(QbParams.AI_CONSULT_ANSWERS));
        EntityInstance consult = AiProcesses.first(ctx, CONSULT);
        if (input.consultId() != null && consult == null) {
            throw new EntityNotFoundException("Consultation not found");
        }
        List<EntityInstance> messages = new ArrayList<>(AiProcesses.rows(ctx, MESSAGES));
        messages.sort(Comparator.comparingLong(message -> QuizEditing.number(message.get("seq"))));
        EntityInstance last = messages.isEmpty() ? null : messages.getLast();
        boolean retry = Boolean.TRUE.equals(input.retry());
        String answer = input.answer() == null ? "" : input.answer().strip();
        if (last != null && QbConsult.PERSON.equals(last.get("role"))
            && QbConsult.QUEUED.equals(last.get("jobStatus"))) {
            problems.add(new Violation(null, AiCodes.CONSULT_BUSY, "The AI is still answering", Map.of()));
        } else if (retry) {
            if (last == null || !QbConsult.PERSON.equals(last.get("role"))
                || !QbConsult.FAILED.equals(last.get("jobStatus"))) {
                problems.add(new Violation("retry", AiCodes.CONSULT_NOTHING_TO_RETRY,
                    "There is no unanswered answer to try again", Map.of()));
            } else {
                answer = String.valueOf((Object) last.get("body"));
            }
        } else if (answer.isEmpty()) {
            problems.add(new Violation("answer", AiCodes.CONSULT_ANSWER_REQUIRED, "Write or choose an answer",
                Map.of()));
        } else if (last != null && QbConsult.PERSON.equals(last.get("role"))) {
            // An answer the AI failed to answer is tried again, not answered over.
            problems.add(new Violation("retry", AiCodes.CONSULT_NOTHING_TO_RETRY,
                "Try the last answer again first", Map.of()));
        }
        // Two messages a turn, and the answer and the reply still to come.
        if (!retry && messages.size() + 2 > ConsultJob.MAX_TURNS) {
            problems.add(new Violation(null, AiCodes.CONSULT_TOO_LONG, "Start a new round", Map.of(
                "turns", ConsultJob.MAX_TURNS)));
        }
        if (!problems.isEmpty() && !ctx.contains(AiProcesses.QUOTING)) {
            throw new BusinessRuleViolationException(problems);
        }
        String language = languageOf(ctx);
        List<ConsultJob.Turn> history = new ArrayList<>();
        Object consultId;
        long seq;
        if (consult == null) {
            // A new round: the consultation, opened by the platform's question (as the drawer showed it).
            Map<String, Object> values = new LinkedHashMap<>();
            values.put("channel", QbConsult.SPONSOR);
            values.put("sponsorId", actor);
            values.put("language", language);
            values.put("answers", BigDecimal.ZERO);
            values.put("status", QbConsult.OPEN);
            values.put("becameSponsor", false);
            values.put("createdAt", ctx.opTime());
            values.put("lastActivityAt", ctx.opTime());
            consultId = ctx.changes().insert(QbConsult.CONSULT, values);
            String opening = ConsultMessages.toJson(ConsultMessages.sponsorOpening(language));
            ctx.changes().insert(QbConsult.MESSAGE, message(consultId, actor, 1, QbConsult.AI, opening, ctx));
            history.add(new ConsultJob.Turn("ai", ConsultMessages.historyText(opening)));
            seq = 2;
        } else {
            consultId = consult.id();
            List<EntityInstance> sent = retry ? messages.subList(0, messages.size() - 1) : messages;
            for (EntityInstance message : sent) {
                boolean ai = QbConsult.AI.equals(message.get("role"));
                String body = String.valueOf((Object) message.get("body"));
                history.add(new ConsultJob.Turn(ai ? "ai" : "person", ai ? ConsultMessages.historyText(body) : body));
            }
            seq = retry ? QuizEditing.number(last.get("seq")) : last == null ? 1 : QuizEditing.number(last.get("seq")) + 1;
        }
        ctx.put(CONSULT_ID, consultId);
        int answered = consult == null ? 0 : (int) QuizEditing.number(consult.get("answers"));
        EntityInstance material = AiProcesses.first(ctx, MATERIAL);
        UUID materialFile = material == null || material.get("fileId") == null ? null
            : UUID.fromString(String.valueOf((Object) material.get("fileId")));
        long materialBytes = materialFile == null ? 0 : QuizEditing.number(material.get("bytes"));
        if (materialFile != null) {
            ctx.put(MATERIAL_FILE, materialFile);
        }
        String facts = facts(ctx);
        ConsultJob.Input draft = new ConsultJob.Input(common.settings().model(), QbConsult.SPONSOR, language, facts,
            history, answer, answered, maxAnswers, userKeys.of(actor), 0);
        String cases = ConsultPrompt.cases(language);
        long reservedInput = ConsultPrompt.reservedInput(materialBytes, AiProcesses.bytes(cases),
            ConsultPrompt.user(draft, JSON));
        ConsultJob.Input job = new ConsultJob.Input(draft.model(), draft.channel(), draft.language(), draft.facts(),
            draft.history(), draft.answer(), draft.answers(), draft.maxAnswers(), draft.userKey(), reservedInput);
        Map<String, Object> jobParams = new LinkedHashMap<>();
        jobParams.put("consultId", String.valueOf(consultId));
        jobParams.put("language", language);
        jobParams.put("reservedInputTokens", reservedInput);
        long estimate = (long) ConsultJob.ATTEMPTS * (reservedInput + ConsultJob.MAX_TOKENS);
        ctx.put(PERSON_MESSAGE, retry ? last : Map.of("seq", seq, "body", answer));
        AiProcesses.prepared(ctx, new AiProcesses.Common(problems, common.settings(), common.accept()),
            QbAi.KIND_CONSULT, job, jobParams, AiProcesses.bytes(JSON.writeValueAsString(job)), estimate, List.of());
    }

    /** The answers a round takes before the plan; the declared 5 when the parameter is missing or unreadable. */
    static int answersOf(String value) {
        try {
            int answers = value == null ? 5 : Integer.parseInt(value.strip());
            return Math.max(1, Math.min(answers, (ConsultJob.MAX_TURNS - 2) / 2));
        } catch (NumberFormatException e) {
            return 5;
        }
    }

    /** The person's answer after the job is started: a new message, or the failed one queued again. */
    @SuppressWarnings("unchecked")
    static void recordAnswer(ProcessContext ctx) {
        Object consultId = ctx.get(CONSULT_ID);
        String actor = ctx.request().actorId();
        AiProcesses.RequestOutput output = ctx.get(AiProcesses.OUTPUT, AiProcesses.RequestOutput.class);
        Object person = ctx.get(PERSON_MESSAGE);
        Map<String, Object> job = new LinkedHashMap<>();
        job.put("jobId", output.externalJobId());
        job.put("aiJobId", output.aiJobId());
        job.put("jobStatus", QbConsult.QUEUED);
        if (person instanceof EntityInstance failed) {
            ctx.changes().update(QbConsult.MESSAGE, failed.id(), failed.version(), job);
        } else {
            Map<String, Object> values = (Map<String, Object>) person;
            Map<String, Object> message = message(consultId, actor, ((Number) values.get("seq")).longValue(),
                QbConsult.PERSON, (String) values.get("body"), ctx);
            message.putAll(job);
            ctx.changes().insert(QbConsult.MESSAGE, message);
        }
        EntityInstance consult = AiProcesses.first(ctx, CONSULT);
        if (consult != null) {
            ctx.changes().update(QbConsult.CONSULT, consult.id(), consult.version(),
                Map.of("lastActivityAt", ctx.opTime()));
        }
    }

    private static Map<String, Object> message(Object consultId, String sponsorId, long seq, String role, String body,
        ProcessContext ctx) {
        Map<String, Object> message = new LinkedHashMap<>();
        message.put("consultId", String.valueOf(consultId));
        message.put("sponsorId", sponsorId);
        message.put("seq", BigDecimal.valueOf(seq));
        message.put("role", role);
        message.put("body", body);
        message.put("createdAt", ctx.opTime());
        return message;
    }

    /**
     * The Sponsor's figures as the AI reads them: how many of each, and the latest few by name and state. Names are the
     * Sponsor's own texts (as their pages show them); nothing of a Taker.
     */
    static String facts(ProcessContext ctx) {
        Map<String, Object> facts = new LinkedHashMap<>();
        facts.put("quizzes", rows(ctx, QUIZZES, List.of("title", "status", "questionCount", "livePublications",
            "answered", "passed")));
        facts.put("publications", rows(ctx, PUBLICATIONS, List.of("name", "status", "rewardMethod", "starts",
            "completions", "passes", "winners")));
        facts.put("skillMaps", rows(ctx, TREES, List.of("name", "status", "nodes")));
        facts.put("achievements", rows(ctx, ACHIEVEMENTS, List.of("name", "status", "holders")));
        return JSON.writeValueAsString(facts);
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> rows(ProcessContext ctx, String key, List<String> columns) {
        List<Map<String, Object>> found = ctx.contains(key) ? (List<Map<String, Object>>) ctx.get(key) : List.of();
        List<Map<String, Object>> latest = new ArrayList<>();
        for (Map<String, Object> row : found.subList(0, Math.min(found.size(), FACT_ROWS))) {
            Map<String, Object> kept = new LinkedHashMap<>();
            for (String column : columns) {
                Object value = row.get(column);
                if (value == null) {
                    continue;
                }
                String text = value instanceof Number || value instanceof Boolean ? null : value.toString();
                kept.put(column, text == null ? value : text.length() > FACT_TEXT ? text.substring(0, FACT_TEXT)
                    : text);
            }
            latest.add(kept);
        }
        Map<String, Object> list = new LinkedHashMap<>();
        list.put("count", found.size());
        list.put("latest", latest);
        return list;
    }
}
