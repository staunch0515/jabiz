package com.jabiz.quizbuks.content.ai;

import com.jabiz.context.RequestContext;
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
import com.jabiz.quizbuks.setup.QbParams;
import com.jabiz.runtime.BusinessRuleViolationException;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.EntityNotFoundException;
import com.jabiz.runtime.param.ParamEntities;
import com.jabiz.runtime.process.steps.HoldLock;
import com.jabiz.runtime.process.steps.PublishEvent;
import com.jabiz.runtime.process.steps.QueryEntities;
import com.jabiz.runtime.process.steps.RunTemplate;
import com.jabiz.runtime.process.steps.StartExternalJob;
import com.jabiz.runtime.security.RandomBytesStep;
import com.jabiz.security.Sensitive;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * The AI consultation of a business-site visitor (boards B11, Ai, AiStates, AiPhone; the requester, 2026-12-18): five
 * answers free, paid by the platform, then the plan and "成为发起方". The visitor does not sign in; the processes are
 * the platform's visitor processes (decision D100), limited per address and per instance
 * ({@code jabiz.process.rate-limits}) and, all visitors together, to {@link QbParams#AI_CONSULT_VISITOR_DAILY} answers
 * a day.
 *
 * <p>Nothing of the visitor is kept but a random key their browser keeps (their rounds; the "became a Sponsor" mark)
 * and, for each round, the hash of a secret only the visitor's browser holds: a round is read and answered with it, a
 * wrong one is the same 404 as none. Neither is in the process record ({@code @Sensitive}) nor in an observation.
 *
 * <p>The visitor's process only writes their answer and publishes {@value #ANSWERED_EVENT}; the platform itself
 * starts the AI's job ({@value #RUN}, an event consumer: only the system may give the job the help materials of the
 * Sponsor page, a file a visitor may not read) and pays for it. The job's outcome is every consultation's
 * ({@link ConsultOutcomes}); a failed one is not counted and the visitor tries again ({@code retry}).
 *
 * <p>Lock order: {@code qb.ai-consult:<consultation>} → {@code qb.ai:system} → {@code qb.ai:*}.
 */
public final class ConsultVisitorProcesses {

    public static final String ASK = "QB_AI_CONSULT_VISITOR_ASK";
    public static final String READ = "QB_AI_CONSULT_VISITOR_READ";
    public static final String RUN = "QB_AI_CONSULT_VISITOR_RUN";
    public static final String BECAME_SPONSOR = "QB_AI_CONSULT_VISITOR_BECAME_SPONSOR";
    /** A visitor's answer waits for the platform to start its job. */
    public static final String ANSWERED_EVENT = "qb.ai-consult.visitor-answered";
    public static final String ANSWERED_CONSUMER = "qb.ai-consult-visitor-run";
    /** The template of the day's total. */
    static final String TODAY_TEMPLATE = "qb.system.ai-consult-visitor-today";
    /**
     * An answer whose job the platform has not started this long after it was written (the event's delivery failed
     * for good): the visitor may try it again, as a failed one.
     */
    static final Duration STALE = Duration.ofMinutes(5);
    /** The rounds of one visitor marked at once (a visitor has a few). */
    static final int VISITOR_ROUNDS = 50;

    static final String INPUT = AiProcesses.INPUT;
    static final String CONSULT = "visitorConsult";
    static final String MESSAGES = "visitorMessages";
    static final String PARAMS = "visitorParams";
    static final String TODAY = "visitorToday";
    static final String MATERIAL = "visitorMaterial";
    static final String OUT = "visitorOut";
    static final String START = "visitorStart";
    static final String ANSWER = "visitorAnswer";
    static final String ROUNDS = "visitorRounds";

    /** The new round's secret: drawn in a blocking step (SecureRandom may wait for the system's entropy). */
    static final String RANDOM = "visitorRandom";
    static final int SECRET_BYTES = 32;
    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final List<String> PARAM_KEYS = List.of(QbParams.AI_CONSULT_ENABLED, QbParams.AI_CONSULT_ANSWERS,
        QbParams.AI_CONSULT_VISITOR_DAILY);

    private ConsultVisitorProcesses() {}

    // ---- the visitor's answer -------------------------------------------------------------------------------------

    /**
     * @param consultId  the round to go on with; none starts a new one
     * @param roundKey   the round's secret, as the start gave it (with {@code consultId}); not named "secret": a
     *                   name with it is masked even in the answer that gives it ({@code sensitive-name-fragments})
     * @param visitorKey the random key the visitor's browser keeps (a new round only)
     * @param answer     an option tapped or what they wrote; none with {@code retry}
     * @param retry      ask again for the last answer the AI failed to answer
     * @param language   the page's language (a new round keeps it)
     */
    public record AskInput(UUID consultId, @Sensitive @Size(max = 100) String roundKey, @Sensitive UUID visitorKey,
        @Sensitive @Size(max = QbConsult.ANSWER_LENGTH) String answer, Boolean retry,
        @Pattern(regexp = "en|zh|ja") String language) {

        @Override
        public String toString() {
            return "AskInput[consultId=" + consultId + ", roundKey=***, visitorKey=***, answer="
                + (answer == null ? "null" : "***") + ", retry=" + retry + ", language=" + language + "]";
        }
    }

    /** @param newRoundKey the new round's secret, given once (none when going on with a round) */
    public record AskOutput(String consultId, @Sensitive(returned = true) String newRoundKey, int answers,
        int maxAnswers) {

        @Override
        public String toString() {
            return "AskOutput[consultId=" + consultId + ", newRoundKey=" + (newRoundKey == null ? "null" : "***")
                + ", answers=" + answers + ", maxAnswers=" + maxAnswers + "]";
        }
    }

    public static ProcessDefinition<AskInput, AskOutput, ProcessContext> ask(ZoneId zone) {
        return ProcessDefinition.define(ASK, 1, AskInput.class, AskOutput.class, ProcessContext.class,
            pb -> pb
                .description("Sends a business-site visitor's answer to the AI consultation; the platform asks the "
                    + "AI, and the visitor reads its next question or plan.")
                .publicVisitor()
                .contextFactory((start, input) -> {
                    ProcessContext ctx = new ProcessContext(start);
                    ctx.put(INPUT, input);
                    return ctx;
                })
                .outputMapper(ctx -> ctx.get(OUT, AskOutput.class))
                .step("Lock the round", HoldLock.<ProcessContext>exclusive(ctx -> QbConsult.lock(roundOf(ctx))))
                .step("Load the round", QueryEntities.<ProcessContext>all(
                    roundQuery(ctx -> roundOf(ctx)), messagesQuery(ctx -> roundOf(ctx)), paramsQuery()))
                .step("Count the visitors' answers of the day", RunTemplate.<ProcessContext>of(TODAY_TEMPLATE,
                    ctx -> Map.of("since", AiLimits.dayStart(ctx.opTime(), zone)), TODAY))
                .step("Draw a new round's secret", RandomBytesStep.class,
                    new RandomBytesStep.Metadata(RANDOM, SECRET_BYTES))
                .compute("Write the answer", (metadata, ctx) -> answer(ctx))
                .step("Ask the platform to start the AI's job", PublishEvent.<ProcessContext>of(ANSWERED_EVENT,
                    ctx -> ctx.get(START))));
    }

    static String roundOf(ProcessContext ctx) {
        UUID id = ctx.get(INPUT, AskInput.class).consultId();
        return id == null ? "" : id.toString();
    }

    private static QueryEntities.Metadata<ProcessContext> roundQuery(
        java.util.function.Function<ProcessContext, String> consultId) {
        return QueryEntities.query(QbConsult.defaultDataset(QbConsult.CONSULT), ctx -> EntityQuery.builder()
            .where(new QueryPredicate.And(List.of(new QueryPredicate.Eq("consultId", consultId.apply(ctx)),
                new QueryPredicate.Eq("channel", QbConsult.VISITOR)))).limit(1).build(), CONSULT);
    }

    private static QueryEntities.Metadata<ProcessContext> messagesQuery(
        java.util.function.Function<ProcessContext, String> consultId) {
        return QueryEntities.query(QbConsult.defaultDataset(QbConsult.MESSAGE), ctx -> EntityQuery.builder()
            .where(new QueryPredicate.Eq("consultId", consultId.apply(ctx))).limit(ConsultJob.MAX_TURNS + 1).build(),
            MESSAGES);
    }

    private static QueryEntities.Metadata<ProcessContext> paramsQuery() {
        return QueryEntities.query(ParamEntities.DATASET, ctx -> EntityQuery.builder()
            .where(new QueryPredicate.In(ParamEntities.KEY, new ArrayList<>(PARAM_KEYS))).limit(6).build(), PARAMS);
    }

    static void answer(ProcessContext ctx) {
        AskInput input = ctx.get(INPUT, AskInput.class);
        Params params = params(ctx);
        List<Violation> problems = new ArrayList<>();
        if (!params.enabled()) {
            problems.add(new Violation(null, AiCodes.CONSULT_OFF, "The AI consultation is not open", Map.of()));
            throw new BusinessRuleViolationException(problems);
        }
        EntityInstance consult = round(ctx, input.consultId(), input.roundKey());
        List<EntityInstance> messages = ordered(ctx);
        EntityInstance last = messages.isEmpty() ? null : messages.getLast();
        boolean retry = Boolean.TRUE.equals(input.retry());
        String answer = input.answer() == null ? "" : input.answer().strip();
        int answered = consult == null ? 0 : (int) QuizEditing.number(consult.get("answers"));
        boolean lastWaits = last != null && QbConsult.PERSON.equals(last.get("role"));
        boolean lastFailed = lastWaits && (QbConsult.FAILED.equals(last.get("jobStatus"))
            || stale(last, consult, ctx.opTime()));
        if (consult == null && input.visitorKey() == null) {
            problems.add(new Violation("visitorKey", AiCodes.CONSULT_ANSWER_REQUIRED, "A new round needs the "
                + "visitor's key", Map.of()));
        }
        if (consult != null && (QbConsult.PLANNED.equals(consult.get("status")) || answered >= params.answers())) {
            problems.add(new Violation(null, AiCodes.CONSULT_USED_UP, "The round's free answers are used up",
                Map.of("answers", params.answers())));
        } else if (lastWaits && !lastFailed) {
            problems.add(new Violation(null, AiCodes.CONSULT_BUSY, "The AI is still answering", Map.of()));
        } else if (retry) {
            if (!lastFailed) {
                problems.add(new Violation("retry", AiCodes.CONSULT_NOTHING_TO_RETRY,
                    "There is no unanswered answer to try again", Map.of()));
            }
        } else if (answer.isEmpty()) {
            problems.add(new Violation("answer", AiCodes.CONSULT_ANSWER_REQUIRED, "Write or choose an answer",
                Map.of()));
        } else if (lastWaits) {
            problems.add(new Violation("retry", AiCodes.CONSULT_NOTHING_TO_RETRY, "Try the last answer again first",
                Map.of()));
        }
        // A new answer counts against the day's total of all visitors; a retry is the same answer again.
        if (problems.isEmpty() && !retry && todayAnswers(ctx) >= params.daily()) {
            problems.add(new Violation(null, AiCodes.CONSULT_VISITORS_BUSY,
                "The visitors' answers of the day are used up", Map.of()));
        }
        if (!problems.isEmpty()) {
            throw new BusinessRuleViolationException(problems);
        }
        String secret = null;
        Object consultId;
        long seq;
        if (consult == null) {
            // A new round: the consultation, opened by the platform's question (as the page showed it).
            secret = newSecret(ctx.get(RANDOM, byte[].class));
            String language = input.language() == null ? "en" : input.language();
            Map<String, Object> values = new LinkedHashMap<>();
            values.put("channel", QbConsult.VISITOR);
            values.put("visitorKey", input.visitorKey().toString());
            values.put("tokenHash", hash(secret));
            values.put("language", language);
            values.put("answers", BigDecimal.ZERO);
            values.put("status", QbConsult.OPEN);
            values.put("becameSponsor", false);
            values.put("createdAt", ctx.opTime());
            values.put("lastActivityAt", ctx.opTime());
            consultId = ctx.changes().insert(QbConsult.CONSULT, values);
            ctx.changes().insert(QbConsult.MESSAGE, message(consultId, 1, QbConsult.AI,
                ConsultMessages.toJson(ConsultMessages.visitorOpening(language)), ctx));
            seq = 2;
        } else {
            consultId = consult.id();
            seq = QuizEditing.number(last == null ? 0 : last.get("seq")) + 1;
            ctx.changes().update(QbConsult.CONSULT, consult.id(), consult.version(),
                Map.of("lastActivityAt", ctx.opTime()));
        }
        if (retry) {
            // The failed answer waits again, its job to be started anew.
            seq = QuizEditing.number(last.get("seq"));
            Map<String, Object> waiting = new LinkedHashMap<>();
            waiting.put("jobStatus", QbConsult.QUEUED);
            waiting.put("jobId", null);
            waiting.put("aiJobId", null);
            ctx.changes().update(QbConsult.MESSAGE, last.id(), last.version(), waiting);
        } else {
            Map<String, Object> person = message(consultId, seq, QbConsult.PERSON, answer, ctx);
            person.put("jobStatus", QbConsult.QUEUED);
            ctx.changes().insert(QbConsult.MESSAGE, person);
        }
        ctx.put(START, Map.of("consultId", String.valueOf(consultId), "seq", seq));
        ctx.put(OUT, new AskOutput(String.valueOf(consultId), secret, answered, params.answers()));
    }

    /** The round asked about, if the secret is its own; none for a new one; 404 for any other (one answer for all). */
    static EntityInstance round(ProcessContext ctx, UUID consultId, String secret) {
        EntityInstance consult = AiProcesses.first(ctx, CONSULT);
        if (consultId == null) {
            return null;
        }
        if (consult == null || secret == null || !matches(secret, (String) consult.get("tokenHash"))) {
            throw new EntityNotFoundException("Consultation not found");
        }
        return consult;
    }

    private static List<EntityInstance> ordered(ProcessContext ctx) {
        List<EntityInstance> messages = new ArrayList<>(AiProcesses.rows(ctx, MESSAGES));
        messages.sort(Comparator.comparingLong(message -> QuizEditing.number(message.get("seq"))));
        return messages;
    }

    /**
     * An answer still waiting, with no job, long after it was last sent: its event was not delivered. "Sent" is the
     * later of when it was written and the round's last activity (a retry, which writes no new message, is one: an
     * answer whose job failed after longer than {@link #STALE} would otherwise be stale again the moment it is retried).
     */
    static boolean stale(EntityInstance message, EntityInstance consult, Instant now) {
        if (!QbConsult.QUEUED.equals(message.get("jobStatus")) || message.get("jobId") != null
            || !(message.get("createdAt") instanceof Instant written)) {
            return false;
        }
        Instant sent = consult != null && consult.get("lastActivityAt") instanceof Instant active
            && active.isAfter(written) ? active : written;
        return sent.plus(STALE).isBefore(now);
    }

    @SuppressWarnings("unchecked")
    private static long todayAnswers(ProcessContext ctx) {
        List<Map<String, Object>> found = (List<Map<String, Object>>) ctx.get(TODAY);
        return found == null || found.isEmpty() ? 0 : QuizEditing.number(found.getFirst().get("answers"));
    }

    record Params(boolean enabled, int answers, long daily) {}

    static Params params(ProcessContext ctx) {
        Map<String, String> values = new LinkedHashMap<>();
        for (EntityInstance row : AiProcesses.rows(ctx, PARAMS)) {
            Object value = row.get(ParamEntities.VALUE);
            values.put(String.valueOf((Object) row.get(ParamEntities.KEY)), value == null ? null : value.toString());
        }
        long daily;
        try {
            String value = values.get(QbParams.AI_CONSULT_VISITOR_DAILY);
            // Not set (never published): none a day, as every money switch that is not there (deny by default).
            daily = value == null ? 0 : Long.parseLong(value.strip());
        } catch (NumberFormatException e) {
            daily = 0;
        }
        return new Params("true".equals(values.get(QbParams.AI_CONSULT_ENABLED)),
            ConsultProcesses.answersOf(values.get(QbParams.AI_CONSULT_ANSWERS)), daily);
    }

    static String newSecret(byte[] bytes) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    static String hash(String secret) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                .digest(secret.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    /** In constant time, so that the answer tells nothing of how near a guess came. */
    static boolean matches(String secret, String stored) {
        return stored != null && MessageDigest.isEqual(hash(secret).getBytes(StandardCharsets.US_ASCII),
            stored.getBytes(StandardCharsets.US_ASCII));
    }

    private static Map<String, Object> message(Object consultId, long seq, String role, String body,
        ProcessContext ctx) {
        Map<String, Object> message = new LinkedHashMap<>();
        message.put("consultId", String.valueOf(consultId));
        message.put("seq", BigDecimal.valueOf(seq));
        message.put("role", role);
        message.put("body", body);
        message.put("createdAt", ctx.opTime());
        return message;
    }

    // ---- what the visitor reads -----------------------------------------------------------------------------------

    /** @param consultId the round to read, with its secret; none reads only whether the consultation is open */
    public record ReadInput(UUID consultId, @Sensitive @Size(max = 100) String roundKey,
        @Pattern(regexp = "en|zh|ja") String language) {

        @Override
        public String toString() {
            return "ReadInput[consultId=" + consultId + ", roundKey=***, language=" + language + "]";
        }
    }

    /** @param body the person's words, or the AI's turn as stored ({@link ConsultMessages#toJson}) */
    public record VisitorMessage(int seq, String role, String body, String state) {}

    /**
     * @param open       whether the consultation is open to visitors (the page shows nothing otherwise)
     * @param opening    the first question of a new round, in the language (the AI's turn as stored)
     * @param status     the round's: {@code OPEN} or {@code PLANNED}; none without a round
     * @param answers    the round's answers the AI answered
     * @param maxAnswers the free answers of a round
     */
    public record ReadOutput(boolean open, String opening, String status, int answers, int maxAnswers,
        List<VisitorMessage> messages) {}

    public static ProcessDefinition<ReadInput, ReadOutput, ProcessContext> read() {
        return ProcessDefinition.define(READ, 1, ReadInput.class, ReadOutput.class, ProcessContext.class,
            pb -> pb
                .description("Reads a business-site visitor's AI consultation: whether it is open, and their round "
                    + "with its secret.")
                .publicVisitor()
                .contextFactory((start, input) -> {
                    ProcessContext ctx = new ProcessContext(start);
                    ctx.put(INPUT, input);
                    return ctx;
                })
                .outputMapper(ctx -> ctx.get(OUT, ReadOutput.class))
                .step("Load the round", QueryEntities.<ProcessContext>all(
                    roundQuery(ConsultVisitorProcesses::readRoundOf), messagesQuery(ConsultVisitorProcesses::readRoundOf),
                    paramsQuery()))
                .compute("Read the round", (metadata, ctx) -> ctx.put(OUT, readOf(ctx))));
    }

    static String readRoundOf(ProcessContext ctx) {
        UUID id = ctx.get(INPUT, ReadInput.class).consultId();
        return id == null ? "" : id.toString();
    }

    static ReadOutput readOf(ProcessContext ctx) {
        ReadInput input = ctx.get(INPUT, ReadInput.class);
        Params params = params(ctx);
        String language = input.language() == null ? "en" : input.language();
        String opening = ConsultMessages.toJson(ConsultMessages.visitorOpening(language));
        EntityInstance consult = round(ctx, input.consultId(), input.roundKey());
        if (consult == null) {
            return new ReadOutput(params.enabled(), opening, null, 0, params.answers(), List.of());
        }
        List<VisitorMessage> messages = new ArrayList<>();
        for (EntityInstance message : ordered(ctx)) {
            String state = (String) message.get("jobStatus");
            if (state != null && stale(message, consult, ctx.opTime())) {
                state = QbConsult.FAILED;
            }
            messages.add(new VisitorMessage((int) QuizEditing.number(message.get("seq")),
                String.valueOf((Object) message.get("role")), String.valueOf((Object) message.get("body")), state));
        }
        return new ReadOutput(params.enabled(), opening, String.valueOf((Object) consult.get("status")),
            (int) QuizEditing.number(consult.get("answers")), params.answers(), messages);
    }

    // ---- the platform starts the AI's job -------------------------------------------------------------------------

    /** @param seq the visitor's answer waiting for its job */
    public record RunInput(@NotNull String consultId, long seq) {}

    public record RunOutput(String consultId, String status) {}

    public static ProcessDefinition<RunInput, RunOutput, ProcessContext> run(ZoneId zone, AiUserKeys userKeys) {
        return ProcessDefinition.define(RUN, 1, RunInput.class, RunOutput.class, ProcessContext.class,
            pb -> {
                pb.description("Starts the AI's job for a business-site visitor's answer, paid by the platform.")
                    .permissions(QbPermissions.AI_SYSTEM)
                    .internal()
                    .contextFactory((start, input) -> {
                        ProcessContext ctx = new ProcessContext(start);
                        ctx.put(INPUT, input);
                        return ctx;
                    })
                    .outputMapper(ctx -> new RunOutput(ctx.get(INPUT, RunInput.class).consultId(),
                        ctx.contains(AiProcesses.OUTPUT) ? QbConsult.QUEUED : QbConsult.FAILED))
                    .step("Lock the round", HoldLock.<ProcessContext>exclusive(
                        ctx -> QbConsult.lock(ctx.get(INPUT, RunInput.class).consultId())))
                    .step("Lock the platform's AI requests", HoldLock.<ProcessContext>exclusive(
                        ctx -> QbAi.lockName(RequestContext.SYSTEM_ACTOR)))
                    .step("Lock everybody's usage", HoldLock.<ProcessContext>exclusive(ctx -> QbAi.GLOBAL_LOCK))
                    .step("Load the round", QueryEntities.<ProcessContext>all(
                        roundQuery(ctx -> ctx.get(INPUT, RunInput.class).consultId()),
                        messagesQuery(ctx -> ctx.get(INPUT, RunInput.class).consultId()), paramsQuery(),
                        AiProcesses.settingsQuery(),
                        QueryEntities.query(QbAi.defaultDataset(QbAi.USAGE), ctx -> AiProcesses.usageOf(
                            QbAi.EVERYBODY, AiLimits.month(ctx.opTime(), zone)), AiProcesses.USAGE)))
                    .step("Load the help materials", QueryEntities.<ProcessContext>of(
                        QbHelpMaterials.defaultDataset(QbHelpMaterials.MATERIAL), ctx -> EntityQuery.builder()
                            .where(new QueryPredicate.And(List.of(new QueryPredicate.Eq("entry", QbHelp.SPONSOR),
                                new QueryPredicate.Eq("language", runLanguage(ctx))))).limit(1).build(), MATERIAL))
                    .step("Load everybody's unfinished jobs", RunTemplate.<ProcessContext>of(
                        AiProcesses.OPEN_TEMPLATE, ctx -> Map.of(), AiProcesses.GLOBAL_OPEN))
                    .compute("Prepare the job", (metadata, ctx) -> prepareRun(ctx, userKeys))
                    .step("Start the job", StartExternalJob.<ProcessContext>of(ConsultJob.VISITOR_TYPE,
                            ctx -> ctx.get(AiProcesses.JOB_INPUT))
                        .when(ctx -> ctx.contains(AiProcesses.JOB_INPUT))
                        .reference(ctx -> QbConsult.reference(ctx.get(INPUT, RunInput.class).consultId()))
                        .files(ctx -> ctx.contains(MATERIAL_FILE) ? List.of((UUID) ctx.get(MATERIAL_FILE))
                            : List.of())
                        .outputKey(AiProcesses.EXTERNAL_JOB_ID))
                    .compute("Record the job", (metadata, ctx) -> {
                        if (ctx.contains(AiProcesses.JOB_INPUT)) {
                            AiProcesses.record(ctx, zone);
                            recordJob(ctx);
                        }
                    });
            });
    }

    static final String MATERIAL_FILE = "visitorMaterialFile";

    static String runLanguage(ProcessContext ctx) {
        EntityInstance consult = AiProcesses.first(ctx, CONSULT);
        return consult == null ? "en" : String.valueOf((Object) consult.get("language"));
    }

    static void prepareRun(ProcessContext ctx, AiUserKeys userKeys) {
        RunInput input = ctx.get(INPUT, RunInput.class);
        EntityInstance consult = AiProcesses.first(ctx, CONSULT);
        List<EntityInstance> messages = ordered(ctx);
        EntityInstance answer = messages.stream()
            .filter(message -> QuizEditing.number(message.get("seq")) == input.seq()
                && QbConsult.PERSON.equals(message.get("role")) && QbConsult.QUEUED.equals(message.get("jobStatus"))
                && message.get("jobId") == null)
            .findFirst().orElse(null);
        if (consult == null || answer == null) {
            // Delivered again, or the round is gone: nothing to do.
            return;
        }
        ctx.put(ANSWER, answer);
        Params params = params(ctx);
        AiSettings settings = AiProcesses.settings(ctx);
        String language = runLanguage(ctx);
        List<ConsultJob.Turn> history = new ArrayList<>();
        for (EntityInstance message : messages) {
            if (QuizEditing.number(message.get("seq")) >= input.seq()) {
                break;
            }
            boolean ai = QbConsult.AI.equals(message.get("role"));
            String body = String.valueOf((Object) message.get("body"));
            history.add(new ConsultJob.Turn(ai ? "ai" : "person", ai ? ConsultMessages.historyText(body) : body));
        }
        EntityInstance material = AiProcesses.first(ctx, MATERIAL);
        UUID materialFile = material == null || material.get("fileId") == null ? null
            : UUID.fromString(String.valueOf((Object) material.get("fileId")));
        long materialBytes = materialFile == null ? 0 : QuizEditing.number(material.get("bytes"));
        int answered = (int) QuizEditing.number(consult.get("answers"));
        String model = settings.model();
        ConsultJob.Input draft = new ConsultJob.Input(model, QbConsult.VISITOR, language, null, history,
            String.valueOf((Object) answer.get("body")), answered, params.answers(),
            userKeys.of("visitor:" + consult.get("visitorKey")), 0);
        String cases = ConsultPrompt.cases(language);
        long reservedInput = ConsultPrompt.reservedInput(materialBytes, AiProcesses.bytes(cases),
            ConsultPrompt.user(draft, JSON));
        long estimate = (long) ConsultJob.ATTEMPTS * (reservedInput + ConsultJob.MAX_TOKENS);
        // The switch, the AI's settings and everybody's month: refused, the answer is not answered (the visitor tries
        // again later, as after a failure), never a job the platform may not start.
        boolean refused = !params.enabled() || !settings.problems().isEmpty()
            || AiProcesses.tokens(AiProcesses.usageRow(ctx, QbAi.EVERYBODY)) + AiProcesses.globalOpenEstimate(ctx)
                + estimate > settings.limits().globalMonthlyTokens();
        if (refused) {
            ctx.changes().update(QbConsult.MESSAGE, answer.id(), answer.version(),
                Map.of("jobStatus", QbConsult.FAILED));
            return;
        }
        if (materialFile != null) {
            ctx.put(MATERIAL_FILE, materialFile);
        }
        ConsultJob.Input job = new ConsultJob.Input(draft.model(), draft.channel(), draft.language(), null,
            draft.history(), draft.answer(), draft.answers(), draft.maxAnswers(), draft.userKey(), reservedInput);
        Map<String, Object> jobParams = new LinkedHashMap<>();
        jobParams.put("consultId", String.valueOf(consult.id()));
        jobParams.put("language", language);
        jobParams.put("reservedInputTokens", reservedInput);
        // The platform's own: no notice to accept, no fee (AiFees: none frozen is FEE_NONE).
        AiProcesses.prepared(ctx, new AiProcesses.Common(List.of(), settings, List.of()), QbAi.KIND_CONSULT, job,
            jobParams, AiProcesses.bytes(JSON.writeValueAsString(job)), estimate, List.of());
    }

    /** The answer now has its job: the outcome finds it by the job, as every consultation's. */
    static void recordJob(ProcessContext ctx) {
        EntityInstance answer = ctx.get(ANSWER, EntityInstance.class);
        AiProcesses.RequestOutput output = ctx.get(AiProcesses.OUTPUT, AiProcesses.RequestOutput.class);
        Map<String, Object> job = new LinkedHashMap<>();
        job.put("jobId", output.externalJobId());
        job.put("aiJobId", output.aiJobId());
        ctx.changes().update(QbConsult.MESSAGE, answer.id(), answer.version(), job);
    }

    // ---- the visitor became a Sponsor -----------------------------------------------------------------------------

    /** @param visitorKey the key the business site's pages kept in this browser */
    public record BecameInput(@NotNull @Sensitive UUID visitorKey) {

        @Override
        public String toString() {
            return "BecameInput[visitorKey=***]";
        }
    }

    public record BecameOutput(int marked) {}

    /**
     * The Sponsor page, signed in, gives the key the business site kept in the same browser: the visitor's rounds are
     * marked "became a Sponsor" (board B12), a yes or no only, never which Sponsor (nothing of them is written on the
     * rounds). Rounds of another key are untouched; a key no round has marks nothing.
     */
    public static ProcessDefinition<BecameInput, BecameOutput, ProcessContext> becameSponsor() {
        return ProcessDefinition.define(BECAME_SPONSOR, 1, BecameInput.class, BecameOutput.class,
            ProcessContext.class, pb -> pb
                .description("Marks a business-site visitor's AI consultations as having become a Sponsor, without "
                    + "saying which.")
                .permissions(QbPermissions.AI_CONSULT_USE)
                .contextFactory((start, input) -> {
                    ProcessContext ctx = new ProcessContext(start);
                    ctx.put(INPUT, input);
                    return ctx;
                })
                .outputMapper(ctx -> ctx.get(OUT, BecameOutput.class))
                .step("Load the visitor's rounds", QueryEntities.<ProcessContext>of(
                    QbConsult.defaultDataset(QbConsult.CONSULT), ctx -> EntityQuery.builder()
                        .where(new QueryPredicate.And(List.of(
                            new QueryPredicate.Eq("visitorKey", ctx.get(INPUT, BecameInput.class).visitorKey()
                                .toString()),
                            new QueryPredicate.Eq("channel", QbConsult.VISITOR),
                            new QueryPredicate.Eq("becameSponsor", false)))).limit(VISITOR_ROUNDS).build(), ROUNDS))
                .compute("Mark them", (metadata, ctx) -> {
                    List<EntityInstance> rounds = AiProcesses.rows(ctx, ROUNDS);
                    for (EntityInstance round : rounds) {
                        ctx.changes().update(QbConsult.CONSULT, round.id(), round.version(),
                            Map.of("becameSponsor", true));
                    }
                    ctx.put(OUT, new BecameOutput(rounds.size()));
                }));
    }
}
