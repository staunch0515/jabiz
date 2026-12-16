package com.jabiz.quizbuks.content.ai;

import com.jabiz.entity.Violation;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.process.ProcessDefinitionBuilder;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.quizbuks.QbPermissions;
import com.jabiz.quizbuks.achievement.QbAchievements;
import com.jabiz.quizbuks.content.ContentLanguages;
import com.jabiz.quizbuks.identity.CallerChecks;
import com.jabiz.quizbuks.identity.QbAccounts;
import com.jabiz.quizbuks.messaging.ConsentChecks;
import com.jabiz.quizbuks.messaging.QbLegal;
import com.jabiz.quizbuks.publishing.PublicationLanguages;
import com.jabiz.quizbuks.publishing.SponsorChecks;
import com.jabiz.quizbuks.tree.QbTrees;
import com.jabiz.quizbuks.tree.SkillTexts;
import com.jabiz.quizbuks.tree.TreeProcesses;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.EntityNotFoundException;
import com.jabiz.runtime.process.steps.HoldLock;
import com.jabiz.runtime.process.steps.QueryEntities;
import com.jabiz.runtime.process.steps.StartExternalJob;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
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
 * The AI's translations of a Sponsor's map or achievements (boards S13t, S13bt: 「AI 翻译这 N 处」): as a publication's
 * texts' (Q73d-2), the job {@value AiTranslateJob#TYPE} of kind {@value QbAi#KIND_SKILL_TEXTS}, asked by the Sponsor
 * ({@code qb.ai.use}), charged to their AI credit and counted in their AI limits as every request of theirs, finished
 * by the AI's outcome processes. The candidates wait for the Sponsor: the page puts each in its box, and only the ones
 * the Sponsor ticks 「已确认」 are saved, by the map's draft save ({@code QB_TREE_DRAFT_SAVE}) or the achievement's
 * ({@code QB_ACHIEVEMENT_SAVE}) with their own rules; {@value #ACCEPT} then closes the job. Nothing is written into the
 * map or the achievements here.
 *
 * <ul>
 *   <li>{@value #REQUEST} / {@value #QUOTE}: the texts of one language not yet translated, or out of date (or all of
 *       them), of the Sponsor's own map (its draft, else its version in effect) or of their achievements in use.
 *       Segment keys: {@code map.<field>}, {@code node.<node>.<field>}, {@code achievement.<id>.<field>}.</li>
 *   <li>{@value #ACCEPT}: closes the Sponsor's ready job as used (how many were saved).</li>
 * </ul>
 * Lock order as every AI request: {@code qb.ai:<sponsor>} → {@code qb.ai:*}.
 */
public final class SkillTranslateProcesses {

    public static final String REQUEST = "QB_AI_SKILL_TRANSLATE_REQUEST";
    /** The quote of {@link #REQUEST} (read only). */
    public static final String QUOTE = "QB_AI_SKILL_TRANSLATE_QUOTE";
    public static final String ACCEPT = "QB_AI_SKILL_TRANSLATE_ACCEPT";

    /** A job's subject of the Sponsor's achievements; a map's is {@code tree:<map>}. */
    public static final String ACHIEVEMENTS = "achievements";
    static final String TITLE_ACHIEVEMENTS = "Achievements";

    private static final String SPONSOR = "skillSponsor";
    private static final String TREE = "skillTree";
    private static final String VERSIONS = "skillVersions";
    private static final String DEFS = "skillDefs";
    private static final String ACHIEVEMENT_ROWS = "skillAchievements";
    private static final JsonMapper JSON = JsonMapper.builder().build();

    /**
     * @param treeId            the Sponsor's own map; none for their achievements
     * @param language          the language to translate into, another than the Sponsor's
     * @param all               every text, also the ones translated and up to date (no: only those left)
     * @param aiNoticeVersionNo the version of the AI notice the page showed, when the Sponsor accepts it now
     */
    public record RequestInput(@Size(max = QbTrees.ID_LENGTH) String treeId,
        @NotNull @Pattern(regexp = "en|zh|ja") String language, Boolean all, @Positive Integer aiNoticeVersionNo) {}

    /** @param used how many of the AI's translations the Sponsor saved */
    public record AcceptInput(@NotNull UUID aiJobId, @Min(0) int used) {}

    private SkillTranslateProcesses() {}

    public static ProcessDefinition<RequestInput, AiProcesses.RequestOutput, ProcessContext> request(ZoneId zone,
        AiUserKeys userKeys) {
        return ProcessDefinition.define(REQUEST, 1, RequestInput.class, AiProcesses.RequestOutput.class,
            ProcessContext.class, pb -> {
                pb.description("Asks the AI to translate the Sponsor's map or achievements into another language, "
                        + "for the Sponsor to adopt.")
                    .outputMapper(ctx -> ctx.get(AiProcesses.OUTPUT, AiProcesses.RequestOutput.class));
                prefix(pb, userKeys, false);
                AiProcesses.limited(pb, zone);
                pb.step("Start the job", StartExternalJob.<ProcessContext>of(AiTranslateJob.TYPE,
                            ctx -> ctx.get(AiProcesses.JOB_INPUT))
                        .reference(ctx -> subject(ctx.get(AiProcesses.INPUT, RequestInput.class), ctx))
                        .outputKey(AiProcesses.EXTERNAL_JOB_ID))
                    .compute("Record the job", (metadata, ctx) -> AiProcesses.record(ctx, zone));
            });
    }

    public static ProcessDefinition<RequestInput, AiProcesses.QuoteOutput, ProcessContext> quote(ZoneId zone,
        AiUserKeys userKeys) {
        return ProcessDefinition.define(QUOTE, 1, RequestInput.class, AiProcesses.QuoteOutput.class,
            ProcessContext.class, pb -> {
                pb.description("Prices an AI translation of the Sponsor's map or achievements as the request would "
                        + "reserve it, writing no business data.")
                    .outputMapper(ctx -> ctx.get(AiProcesses.OUTPUT, AiProcesses.QuoteOutput.class));
                prefix(pb, userKeys, true);
                AiProcesses.quoted(pb, zone);
            });
    }

    public static ProcessDefinition<AcceptInput, AiProcesses.JobOutput, ProcessContext> accept() {
        return ProcessDefinition.define(ACCEPT, 1, AcceptInput.class, AiProcesses.JobOutput.class,
            ProcessContext.class, pb -> pb
                .description("Records that the Sponsor used the AI's translations of their map or achievements.")
                .permissions(QbPermissions.AI_USE)
                .requiresVerifiedEmail()
                .steps(CallerChecks::refuseBanned)
                .contextFactory((start, input) -> {
                    ProcessContext ctx = new ProcessContext(start);
                    ctx.put(AiProcesses.INPUT, input);
                    return ctx;
                })
                .outputMapper(ctx -> ctx.get(AiProcesses.OUTPUT, AiProcesses.JobOutput.class))
                .step("Lock the sponsor's AI requests", HoldLock.<ProcessContext>exclusive(
                    ctx -> QbAi.lockName(ctx.request().actorId())))
                .step("Load the job", AiProcesses.loadJob(ctx -> ctx.get(AiProcesses.INPUT, AcceptInput.class)
                    .aiJobId()))
                .compute("Close the job", (metadata, ctx) -> {
                    AcceptInput input = ctx.get(AiProcesses.INPUT, AcceptInput.class);
                    EntityInstance job = AiProcesses.first(ctx, AiProcesses.JOB);
                    if (job == null || !ctx.request().actorId().equals(job.get("sponsorId"))
                        || !QbAi.KIND_SKILL_TEXTS.equals(job.get("kind"))) {
                        throw new EntityNotFoundException("AI job not found");
                    }
                    AiProcesses.requireReady(ctx, job);
                    Map<String, Object> values = new LinkedHashMap<>();
                    values.put("status", QbAi.ACCEPTED);
                    values.put("candidates", null);
                    values.put("acceptedCount", BigDecimal.valueOf(input.used()));
                    values.put("closedAt", ctx.opTime());
                    ctx.changes().update(QbAi.JOB, job.id(), job.version(), values);
                    ctx.put(AiProcesses.OUTPUT, new AiProcesses.JobOutput(String.valueOf(job.id()), QbAi.ACCEPTED));
                }));
    }

    /** What the request and its quote share: who may, the standing, the notice, the settings, the texts. */
    private static <O> void prefix(ProcessDefinitionBuilder<RequestInput, O, ProcessContext> pb, AiUserKeys userKeys,
        boolean quote) {
        pb.permissions(QbPermissions.AI_USE)
            .requiresVerifiedEmail()
            .steps(CallerChecks::refuseBanned)
            .contextFactory((start, input) -> {
                ProcessContext ctx = new ProcessContext(start);
                ctx.put(AiProcesses.INPUT, input);
                if (quote) {
                    ctx.put(AiProcesses.QUOTING, true);
                }
                return ctx;
            })
            .steps(SponsorChecks::load)
            .steps(b -> ConsentChecks.load(b, "Load the AI notice", List.of(QbLegal.AI_NOTICE),
                ctx -> ctx.request().actorId()))
            .step("Load the settings", AiProcesses.loadSettings())
            .steps(AiGate::load)
            // The caller's own map (another's is none: 404) with its versions, or their achievements in use; and the
            // caller's language, the originals'.
            .step("Load the texts", QueryEntities.<ProcessContext>all(
                QueryEntities.query(QbAccounts.defaultDataset(QbAccounts.SPONSOR), ctx -> EntityQuery.builder()
                    .where(new QueryPredicate.Eq("userId", ctx.request().actorId())).limit(1).build(), SPONSOR),
                QueryEntities.query(QbTrees.defaultDataset(QbTrees.TREE), ctx -> EntityQuery.builder()
                    .where(new QueryPredicate.And(List.of(new QueryPredicate.Eq("treeId", treeOf(ctx)),
                        new QueryPredicate.Eq("ownerKind", QbTrees.SPONSOR),
                        new QueryPredicate.Eq("ownerId", ctx.request().actorId())))).limit(1).build(), TREE),
                QueryEntities.query(QbTrees.defaultDataset(QbTrees.VERSION), ctx -> EntityQuery.builder()
                    .where(new QueryPredicate.And(List.of(new QueryPredicate.Eq("treeId", treeOf(ctx)),
                        new QueryPredicate.In("status", List.of(QbTrees.DRAFT, QbTrees.REVIEW, QbTrees.REJECTED,
                            QbTrees.IN_EFFECT))))).limit(4).build(), VERSIONS),
                QueryEntities.query(QbAchievements.DEFAULT_DATASET, ctx -> EntityQuery.builder()
                    .where(new QueryPredicate.And(List.of(
                        new QueryPredicate.Eq("ownerId", treeOf(ctx).isEmpty() ? ctx.request().actorId() : ""),
                        new QueryPredicate.Eq("status", QbAchievements.ACTIVE))))
                    .limit(Integer.MAX_VALUE).build(), ACHIEVEMENT_ROWS)))
            .step("Load the map's nodes", QueryEntities.<ProcessContext>of(QbTrees.defaultDataset(QbTrees.NODE_DEF),
                ctx -> EntityQuery.builder().where(new QueryPredicate.Eq("versionId", versionOf(ctx) == null ? ""
                    : String.valueOf(versionOf(ctx).id()))).limit(Integer.MAX_VALUE).build(), DEFS))
            .compute("Prepare the request", (metadata, ctx) -> prepare(ctx, userKeys));
    }

    /** The map asked for ({@code ""} for the achievements: a value no map has). */
    private static String treeOf(ProcessContext ctx) {
        String tree = ctx.get(AiProcesses.INPUT, RequestInput.class).treeId();
        return tree == null || tree.isBlank() ? "" : tree.strip();
    }

    /** The map's version whose texts are translated: the one being worked on, else the one in effect. */
    private static EntityInstance versionOf(ProcessContext ctx) {
        List<EntityInstance> versions = AiProcesses.rows(ctx, VERSIONS);
        if (AiProcesses.rows(ctx, TREE).isEmpty()) {
            return null;
        }
        for (String status : List.of(QbTrees.DRAFT, QbTrees.REVIEW, QbTrees.REJECTED, QbTrees.IN_EFFECT)) {
            for (EntityInstance version : versions) {
                if (status.equals(version.get("status"))) {
                    return version;
                }
            }
        }
        return null;
    }

    private static String subject(RequestInput input, ProcessContext ctx) {
        return treeOf(ctx).isEmpty() ? ACHIEVEMENTS + ":" + ctx.request().actorId() : "tree:" + treeOf(ctx);
    }

    /** The key of a map's, a node's or an achievement's text. */
    static String key(String kind, String id, String field) {
        return id == null ? kind + "." + field : kind + "." + id + "." + field;
    }

    /** A key's field, when it is one of these jobs' keys; else null. */
    static String fieldOf(String key) {
        if (key == null) {
            return null;
        }
        String[] parts = key.split("\\.");
        boolean shaped = parts.length == 2 && "map".equals(parts[0])
            || parts.length == 3 && ("node".equals(parts[0]) || "achievement".equals(parts[0]));
        String field = parts[parts.length - 1];
        return shaped && SkillTexts.FIELDS.contains(field) ? field : null;
    }

    /** The longest translation of a key's text (null: not one of these jobs' keys). */
    static Integer maxLength(String key) {
        String field = fieldOf(key);
        return field == null ? null : SkillTexts.maxLength(field);
    }

    static void prepare(ProcessContext ctx, AiUserKeys userKeys) {
        RequestInput input = ctx.get(AiProcesses.INPUT, RequestInput.class);
        AiProcesses.Common common = AiProcesses.common(ctx, input.aiNoticeVersionNo());
        boolean ofTree = !treeOf(ctx).isEmpty();
        if (ofTree && AiProcesses.rows(ctx, TREE).isEmpty()) {
            throw new EntityNotFoundException("Map not found");
        }
        List<EntityInstance> sponsor = AiProcesses.rows(ctx, SPONSOR);
        String base = SkillTexts.base(sponsor.isEmpty() ? null : sponsor.getFirst().get("language"));
        boolean all = Boolean.TRUE.equals(input.all());
        List<AiTranslateJob.Segment> segments = new ArrayList<>();
        String title;
        if (ofTree) {
            EntityInstance version = versionOf(ctx);
            title = version == null ? "" : String.valueOf(original(base, version.get("name")));
            if (version != null) {
                // A map may have no description: a null-tolerant map.
                Map<String, Object> fields = new LinkedHashMap<>();
                fields.put(SkillTexts.NAME, version.get("name"));
                fields.put(SkillTexts.DESCRIPTION, version.get("description"));
                add(segments, base, input.language(), all, "map", null, version.get("translations"), fields);
            }
            List<EntityInstance> defs = new ArrayList<>(AiProcesses.rows(ctx, DEFS));
            defs.sort(Comparator.comparingLong(def -> ((Number) def.get("seq")).longValue()));
            for (EntityInstance def : defs) {
                Map<String, Object> fields = new LinkedHashMap<>();
                fields.put(SkillTexts.NAME, (def.get("name")));
                fields.put(SkillTexts.DESCRIPTION, (def.get("description")));
                // The certificate's own name only (one that is the node's name is translated with the name).
                Object certificate = def.get("certificateNames");
                if (certificate != null && def.get("achievementId") == null) {
                    String own = original(base, certificate);
                    if (own != null && !own.equals(original(base, def.get("name")))) {
                        fields.put(SkillTexts.CERTIFICATE, certificate);
                    }
                }
                add(segments, base, input.language(), all, "node", String.valueOf((Object) def.get("nodeId")),
                    def.get("translations"), fields);
            }
        } else {
            title = TITLE_ACHIEVEMENTS;
            List<EntityInstance> rows = new ArrayList<>(AiProcesses.rows(ctx, ACHIEVEMENT_ROWS));
            rows.sort(Comparator.comparing(row -> String.valueOf((Object) row.get("createdAt"))));
            for (EntityInstance row : rows) {
                Map<String, Object> fields = new LinkedHashMap<>();
                fields.put(SkillTexts.NAME, (row.get("name")));
                fields.put(SkillTexts.DESCRIPTION, (row.get("description")));
                add(segments, base, input.language(), all, "achievement", String.valueOf(row.id()),
                    row.get("translations"), fields);
            }
        }
        if (segments.isEmpty()) {
            common.problems().add(new Violation("all", AiCodes.NOTHING_TO_TRANSLATE, "Every text of "
                + input.language() + " is translated and up to date", Map.of("language", input.language())));
        }
        AiTranslateJob.Input job = new AiTranslateJob.Input(common.settings().model(), base, input.language(), title,
            segments, userKeys.of(ctx.request().actorId()), null);
        int size = AiProcesses.bytes(JSON.writeValueAsString(job));
        int callBytes = AiProcesses.bytes(AiTranslatePrompt.SYSTEM)
            + AiProcesses.bytes(AiTranslatePrompt.user(job, segments, JSON));
        long reservedInput = AiLimits.reservedInput(callBytes, 0);
        int batches = Math.max(1, AiTranslateJob.batches(segments).size());
        Map<String, Object> params = new LinkedHashMap<>();
        params.put("language", input.language());
        params.put("from", base);
        params.put("subject", ofTree ? "tree:" + treeOf(ctx) : ACHIEVEMENTS);
        params.put("all", all);
        params.put("segments", segments.size());
        params.put("batches", batches);
        params.put("reservedInputTokens", reservedInput);
        long estimate = (long) AiQuestionsJob.ATTEMPTS * batches * (reservedInput + AiTranslateJob.BATCH_MAX_TOKENS);
        AiProcesses.prepared(ctx, common, QbAi.KIND_SKILL_TEXTS, new AiTranslateJob.Input(job.model(), job.from(),
            job.to(), job.title(), job.segments(), job.userKey(), reservedInput), params, size, estimate, List.of());
    }

    /** A text's original: what Takers of the Sponsor's language read ({@link SkillTexts#normalized}). */
    private static String original(String base, Object texts) {
        if (texts == null) {
            return null;
        }
        return SkillTexts.original(base, TreeProcesses.i18n(texts));
    }

    /** A row's texts left to translate (or all), as segments. */
    private static void add(List<AiTranslateJob.Segment> segments, String base, String language, boolean all,
        String kind, String id, Object translations, Map<String, Object> fields) {
        Map<String, PublicationLanguages.Text> stored = SkillTexts.parse(translations).getOrDefault(language, Map.of());
        fields.forEach((field, texts) -> {
            String source = original(base, texts);
            // A text already in the language asked for is no text to translate into it.
            if (source == null || language.equals(SkillTexts.source(base, TreeProcesses.i18n(texts)))) {
                return;
            }
            String hash = ContentLanguages.sourceHash(source);
            PublicationLanguages.Text text = stored.get(field);
            boolean done = text != null && text.text() != null && !text.text().isBlank() && hash.equals(text.hash());
            if (all || !done) {
                segments.add(new AiTranslateJob.Segment(segments.size() + 1, key(kind, id, field), hash, source,
                    false));
            }
        });
    }
}
