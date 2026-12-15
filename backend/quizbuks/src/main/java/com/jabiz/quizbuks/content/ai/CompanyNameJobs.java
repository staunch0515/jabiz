package com.jabiz.quizbuks.content.ai;

import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinitionBuilder;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.content.ContentLanguages;
import com.jabiz.quizbuks.content.QbContent;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.process.steps.QueryEntities;
import com.jabiz.runtime.process.steps.StartExternalJob;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Three languages, package 2 (boards S33i, S5bi): the AI fills in a Sponsor's company or brand name in the languages
 * they did not write it in, for the operator's review with the name. Its jobs are of {@value AiTranslateJob#COMPANY_NAME_TYPE}:
 * the quiz translation's handler, input, prompt and answer (one segment, the name, under the title
 * {@value #TITLE}), recorded as AI jobs of kind {@value QbAi#KIND_COMPANY_NAME} and finished by the AI's outcome
 * processes as a translation is.
 *
 * <p>The saves of the name ({@code QB_SPONSOR_APPLY}, {@code QB_SPONSOR_PROFILE_SAVE}) start them, one per language
 * left for the AI, after the save is decided: only while the AI's settings are complete and {@code qb.ai.enabled} is
 * on (otherwise none, and the name shows as written in every language until the Sponsor or a later save gives it), and
 * never twice for one language of one name while one is open. The platform pays: no AI grant, AI notice or fee is
 * asked (only the name the Sponsor asks to show publicly is sent); the usage is counted as every job's. Its outcome
 * publishes {@value #READY_EVENT}, whose consumer puts the name on the onboarding (identity.CompanyNameFill).
 */
public final class CompanyNameJobs {

    /** The segment's key: the company. */
    public static final String KEY = "company";
    public static final String TITLE = "Company or brand name";
    /** As the company's ({@code AccountLimits.COMPANY_LENGTH}). */
    public static final int MAX_LENGTH = 100;
    /** A job of a company's name became ready (payload {@code aiJobId}). */
    public static final String READY_EVENT = "qb.sponsor.company-name.ready";
    /** Set by the completion: the id of the company name's job it made ready. */
    static final String READY = "companyNameReady";

    /** What a save asks of the AI: the name as written and its language, and the languages to fill. */
    public record Wanted(String userId, String onboardingId, String name, String language, List<String> languages) {
        public Wanted {
            languages = languages == null ? List.of() : List.copyOf(languages);
        }
    }

    /** The context's key of what the save wants ({@link Wanted}). */
    public static final String WANTED = "companyNameWanted";
    private static final String SETTINGS_ROWS = "companyNameSettings";
    private static final String OPEN = "companyNameOpen";
    /** At most this many of today's jobs are read; the daily limit is capped to it. */
    static final int TODAY_MAX = 1000;
    private static final String INPUTS = "companyNameInputs";
    private static final String STARTED = "companyNameJob.";

    private static final JsonMapper JSON = JsonMapper.builder().build();

    /**
     * The steps that start the jobs, to follow the save's last write: read the AI's settings and the Sponsor's open
     * name jobs (one statement), work out the jobs, start each, record them. Nothing when the save wants none or
     * was refused.
     */
    public static <I, O> void start(ProcessDefinitionBuilder<I, O, ProcessContext> pb, AiUserKeys userKeys,
        ZoneId zone) {
        pb.step("Read the AI's settings and its open name jobs", QueryEntities.<ProcessContext>all(
            QueryEntities.query(com.jabiz.runtime.param.ParamEntities.DATASET, ctx -> wants(ctx)
                ? EntityQuery.builder().where(new QueryPredicate.In(com.jabiz.runtime.param.ParamEntities.KEY,
                    new ArrayList<>(AiSettings.KEYS))).limit(AiSettings.KEYS.size() * 2).build()
                : none(com.jabiz.runtime.param.ParamEntities.KEY), SETTINGS_ROWS),
            // Today's name jobs of the Sponsor: the open ones are not asked again, and the platform pays for at most
            // the Sponsor's daily number of AI requests (qb.ai.sponsor.daily-jobs) of them.
            QueryEntities.query(QbAi.defaultDataset(QbAi.JOB), ctx -> wants(ctx)
                ? EntityQuery.builder().where(new QueryPredicate.And(List.of(
                    new QueryPredicate.Eq("sponsorId", wanted(ctx).userId()),
                    new QueryPredicate.Eq("kind", QbAi.KIND_COMPANY_NAME),
                    new QueryPredicate.Gte("requestedAt", AiLimits.dayStart(ctx.opTime(), zone)))))
                    .limit(TODAY_MAX).build()
                : none("kind"), OPEN)));
        pb.compute("Work out the AI's names", (metadata, ctx) -> prepare(ctx, userKeys));
        for (String language : QbContent.LANGUAGES) {
            pb.step("Ask the AI for the name in " + language, StartExternalJob.<ProcessContext>of(
                    AiTranslateJob.COMPANY_NAME_TYPE, ctx -> inputs(ctx).get(language))
                .when(ctx -> !ctx.hasViolations() && inputs(ctx).containsKey(language))
                .reference(ctx -> "company:" + wanted(ctx).userId())
                .outputKey(STARTED + language));
        }
        pb.compute("Record the AI's name jobs", (metadata, ctx) -> record(ctx, zone));
    }

    private static boolean wants(ProcessContext ctx) {
        return !ctx.hasViolations() && ctx.contains(WANTED) && !wanted(ctx).languages().isEmpty();
    }

    private static Wanted wanted(ProcessContext ctx) {
        return ctx.get(WANTED, Wanted.class);
    }

    /** A query of nothing, on a field of the dataset it is run against. */
    private static EntityQuery none(String field) {
        return EntityQuery.builder().where(new QueryPredicate.In(field, new ArrayList<>())).limit(1).build();
    }

    @SuppressWarnings("unchecked")
    private static Map<String, AiTranslateJob.Input> inputs(ProcessContext ctx) {
        Object inputs = ctx.contains(INPUTS) ? ctx.get(INPUTS) : null;
        return inputs == null ? Map.of() : (Map<String, AiTranslateJob.Input>) inputs;
    }

    @SuppressWarnings("unchecked")
    private static List<EntityInstance> rows(ProcessContext ctx, String key) {
        Object rows = ctx.contains(key) ? ctx.get(key) : null;
        return rows == null ? List.of() : (List<EntityInstance>) rows;
    }

    static void prepare(ProcessContext ctx, AiUserKeys userKeys) {
        if (!wants(ctx)) {
            return;
        }
        Map<String, String> values = new LinkedHashMap<>();
        for (EntityInstance row : rows(ctx, SETTINGS_ROWS)) {
            Object value = row.get(com.jabiz.runtime.param.ParamEntities.VALUE);
            values.put(String.valueOf((Object) row.get(com.jabiz.runtime.param.ParamEntities.KEY)),
                value == null ? null : value.toString());
        }
        AiSettings settings = AiSettings.of(values);
        if (!settings.problems().isEmpty()) {
            // The AI is off or not set up: the name shows as written until it is given or the AI is back.
            return;
        }
        Wanted wanted = wanted(ctx);
        String name = wanted.name().strip();
        String hash = ContentLanguages.sourceHash(name);
        Map<String, AiTranslateJob.Input> inputs = new LinkedHashMap<>();
        List<EntityInstance> today = rows(ctx, OPEN);
        int left = Math.min(settings.dailyJobs(), TODAY_MAX) - today.size();
        for (String language : wanted.languages()) {
            // Queued, or ready and not yet put in: the same name in the same language is not asked twice.
            boolean open = today.stream().anyMatch(job -> {
                Map<String, Object> params = AiProcesses.params(job);
                return (QbAi.QUEUED.equals(job.get("status")) || QbAi.READY.equals(job.get("status")))
                    && language.equals(params.get("language")) && hash.equals(params.get("sourceHash"));
            });
            if (open || language.equals(wanted.language())) {
                continue;
            }
            if (left <= 0) {
                // Over the day's number: the name shows as written until the Sponsor gives it or saves tomorrow.
                break;
            }
            left--;
            inputs.put(language, new AiTranslateJob.Input(settings.model(), wanted.language(), language, TITLE,
                List.of(new AiTranslateJob.Segment(1, KEY, hash, name, false)), userKeys.of(wanted.userId()),
                reservedInput(wanted, language)));
        }
        ctx.put(INPUTS, inputs);
    }

    /** What one call may take in: the prompt and the name, as the translation's estimate counts it. */
    private static long reservedInput(Wanted wanted, String language) {
        AiTranslateJob.Input probe = new AiTranslateJob.Input(null, wanted.language(), language, TITLE,
            List.of(new AiTranslateJob.Segment(1, KEY, null, wanted.name(), false)), null, null);
        int bytes = AiTranslatePrompt.SYSTEM.getBytes(StandardCharsets.UTF_8).length
            + AiTranslatePrompt.user(probe, probe.segments(), JSON).getBytes(StandardCharsets.UTF_8).length;
        return AiLimits.reservedInput(bytes, 0);
    }

    static void record(ProcessContext ctx, ZoneId zone) {
        Map<String, AiTranslateJob.Input> inputs = inputs(ctx);
        if (ctx.hasViolations() || inputs.isEmpty()) {
            return;
        }
        Wanted wanted = wanted(ctx);
        inputs.forEach((language, input) -> {
            Object jobId = ctx.contains(STARTED + language) ? ctx.get(STARTED + language) : null;
            if (jobId == null) {
                return;
            }
            Map<String, Object> params = new LinkedHashMap<>();
            params.put("language", language);
            params.put("from", wanted.language());
            params.put("sourceHash", input.segments().getFirst().sourceHash());
            params.put("onboardingId", wanted.onboardingId());
            params.put("batches", 1);
            params.put("reservedInputTokens", input.reservedInputTokens());
            int size = JSON.writeValueAsString(input).getBytes(StandardCharsets.UTF_8).length;
            long estimate = (long) AiQuestionsJob.ATTEMPTS * (input.reservedInputTokens()
                + AiTranslateJob.BATCH_MAX_TOKENS);
            Map<String, Object> values = new LinkedHashMap<>();
            values.put("externalJobId", String.valueOf(jobId));
            values.put("sponsorId", wanted.userId());
            values.put("kind", QbAi.KIND_COMPANY_NAME);
            values.put("params", JSON.writeValueAsString(params));
            values.put("model", input.model());
            values.put("status", QbAi.QUEUED);
            values.put("inputBytes", BigDecimal.valueOf(size));
            values.put("estimatedTokens", BigDecimal.valueOf(estimate));
            values.put("inputTokens", BigDecimal.ZERO);
            values.put("outputTokens", BigDecimal.ZERO);
            values.put("requestedAt", ctx.opTime());
            values.put("zone", zone.getId());
            values.put("feeMode", QbAi.FEE_NONE);
            values.put("reservedYen", BigDecimal.ZERO);
            ctx.changes().insert(QbAi.JOB, values);
        });
    }

    /** The AI's name in the job's candidates (its one segment), or null. */
    public static String candidate(EntityInstance job) {
        return AiTranslations.fromJson(job.get("candidates")).stream().filter(c -> KEY.equals(c.key()))
            .map(AiTranslateJob.Translated::text).findFirst().orElse(null);
    }

    /** A job's language, the hash of the name it translated and the onboarding it was for. */
    public static Map<String, Object> params(EntityInstance job) {
        return AiProcesses.params(job);
    }

    private CompanyNameJobs() {}
}
