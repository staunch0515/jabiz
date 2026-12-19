package com.jabiz.runtime.test.scenario;

import com.jabiz.context.RequestContext;
import com.jabiz.dataset.DatasetDefinition;
import com.jabiz.entity.EntityDefinition;
import com.jabiz.entity.FieldDefinition;
import com.jabiz.entity.SemanticKind;
import com.jabiz.entity.TemporalSpec;
import com.jabiz.entity.Violation;
import com.jabiz.process.ProcessAccess;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.custom.AdvancedQueryDefinition;
import com.jabiz.query.custom.SemanticRow;
import com.jabiz.runtime.DatasetEntityManager;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.context.RequestContexts;
import com.jabiz.file.MediaTypeDetector;
import com.jabiz.file.MediaTypes;
import com.jabiz.imports.ImportDefinition;
import com.jabiz.imports.ImportMapping;
import com.jabiz.runtime.file.FileEntities;
import com.jabiz.runtime.file.FileKeys;
import com.jabiz.runtime.file.FileProcesses;
import com.jabiz.runtime.file.FileStore;
import com.jabiz.runtime.imports.ImportRegistry;
import com.jabiz.runtime.imports.ImportReport;
import com.jabiz.runtime.imports.ImportService;
import com.jabiz.inbound.InboundHeaders;
import com.jabiz.runtime.external.ExternalJobExecutor;
import com.jabiz.runtime.external.ExternalJobTypeHeldException;
import com.jabiz.runtime.inbound.InboundReceiver;
import com.jabiz.runtime.inbound.InboundRejectedException;
import com.jabiz.runtime.inbound.InboundWebhookProperties;
import com.jabiz.runtime.process.entity.EntityIdGenerator;
import org.springframework.core.io.buffer.DefaultDataBufferFactory;
import tools.jackson.databind.json.JsonMapper;
import com.jabiz.runtime.dataset.DatasetRegistry;
import com.jabiz.runtime.entity.EntityDefinitionRegistry;
import com.jabiz.runtime.param.ParamService;
import com.jabiz.job.JobDefinition;
import com.jabiz.runtime.event.OutboxDeliverer;
import com.jabiz.runtime.job.JobRegistry;
import com.jabiz.runtime.job.JobRunner;
import com.jabiz.runtime.process.ExecutionOptions;
import com.jabiz.runtime.process.ProcessExecutor;
import com.jabiz.runtime.process.ProcessInputs;
import com.jabiz.runtime.process.ProcessRegistry;
import com.jabiz.runtime.process.ProcessResult;
import com.jabiz.runtime.query.AdvancedQueryExecutor;
import com.jabiz.runtime.query.SqlTemplateRegistry;
import com.jabiz.runtime.security.SensitiveDataMasker;
import com.jabiz.runtime.test.MutableClock;
import com.jabiz.runtime.web.ProblemStatuses;
import org.springframework.context.ApplicationContext;
import reactor.core.Exceptions;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

import java.time.Duration;
import java.time.Instant;
import java.time.Period;
import java.time.ZoneOffset;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Replays a {@link Scenario} against a running application (docs/design/07-quality.md section 3). Processes run
 * through the {@link ProcessExecutor} with the scenario's actor as an explicit request context, as jobs do (decision
 * D11): entry-point permission checks do not apply, checks inside processes do. Who may start a process does
 * (decision D41): a step running an {@code internal()} process declares the system as its actor ({@code actor: {id:
 * system}}); a {@code subProcessOnly()} process is refused as the process API refuses it; a step of an
 * {@code entryOnly()} process runs as the step's actor as if from its platform entry point (the entity API, signing
 * up); the entry's own checks do not apply, the process's do. The {@code import} step goes through the import
 * service, its entry checks included. Inputs are converted exactly as the
 * process API converts request bodies, and failures are judged by the status and violations the API would answer
 * with ({@link ProblemStatuses}). All business time comes from the {@link MutableClock}.
 *
 * <p>A failed step throws an {@link AssertionError} naming the scenario, the step and what was expected.
 */
public final class ScenarioRunner {

    /** The most rows a query expectation reads; more fails the replay rather than compare part of them. */
    private static final int MAX_QUERY_ROWS = 100_000;

    /** What a replay produced. */
    public record Result(Scenario scenario, Map<String, Object> variables, Map<Integer, Object> outputs,
        Map<String, List<Map<String, Object>>> snapshot, Instant snapshotAsOf) {}

    private final ProcessRegistry processes;
    private final ProcessExecutor executor;
    private final ProcessInputs inputs;
    private final SensitiveDataMasker masker;
    private final SqlTemplateRegistry templates;
    private final AdvancedQueryExecutor queries;
    private final DatasetRegistry datasets;
    private final EntityDefinitionRegistry entities;
    private final DatasetEntityManager entityManager;
    private final ParamService params;
    private final MutableClock clock;
    private final JobRegistry jobs;
    private final JobRunner jobRunner;
    private final OutboxDeliverer deliverer;
    private final ImportRegistry imports;
    private final ImportService importService;
    private final FileStore fileStore;
    private final EntityIdGenerator ids;
    private final JsonMapper json;
    private final InboundWebhookProperties inboundProviders;
    private final InboundReceiver inboundReceiver;
    private final ExternalJobExecutor externalJobs;

    public ScenarioRunner(ApplicationContext context) {
        this.processes = context.getBean(ProcessRegistry.class);
        this.executor = context.getBean(ProcessExecutor.class);
        this.inputs = context.getBean(ProcessInputs.class);
        this.masker = context.getBean(SensitiveDataMasker.class);
        this.templates = context.getBean(SqlTemplateRegistry.class);
        this.queries = context.getBean(AdvancedQueryExecutor.class);
        this.datasets = context.getBean(DatasetRegistry.class);
        this.entities = context.getBean(EntityDefinitionRegistry.class);
        this.entityManager = context.getBean(DatasetEntityManager.class);
        this.params = context.getBean(ParamService.class);
        this.clock = context.getBean(MutableClock.class);
        this.jobs = context.getBean(JobRegistry.class);
        this.jobRunner = context.getBean(JobRunner.class);
        this.deliverer = context.getBean(OutboxDeliverer.class);
        this.imports = context.getBean(ImportRegistry.class);
        this.importService = context.getBean(ImportService.class);
        this.fileStore = context.getBean(FileStore.class);
        this.ids = context.getBean(EntityIdGenerator.class);
        this.json = context.getBean(JsonMapper.class);
        this.inboundProviders = context.getBean(InboundWebhookProperties.class);
        this.inboundReceiver = context.getBean(InboundReceiver.class);
        this.externalJobs = context.getBean(ExternalJobExecutor.class);
    }

    public Result run(Scenario scenario) {
        clock.set(scenario.clock());
        Map<String, Object> variables = new LinkedHashMap<>();
        Map<Integer, Object> outputs = new LinkedHashMap<>();
        for (Scenario.Step step : scenario.steps()) {
            try {
                runStep(scenario, step, variables, outputs);
            } catch (AssertionError e) {
                throw e;
            } catch (RuntimeException e) {
                throw failure(scenario, step, "could not run: " + e.getMessage(), e);
            }
        }
        if (scenario.snapshot() == null) {
            return new Result(scenario, variables, outputs, Map.of(), null);
        }
        Instant asOf = scenario.snapshot().asOf() == null ? clock.instant() : scenario.snapshot().asOf();
        return new Result(scenario, variables, outputs, export(scenario, scenario.snapshot().entities(), asOf), asOf);
    }

    private void runStep(Scenario scenario, Scenario.Step step, Map<String, Object> variables,
        Map<Integer, Object> outputs) {
        switch (step) {
            case Scenario.ProcessStep p -> {
                Object output;
                try {
                    output = runProcess(scenario, step, p.process(), ScenarioValues.resolveMap(p.input(), variables),
                        actor(p.actor(), variables));
                } catch (AssertionError e) {
                    throw e;
                } catch (Throwable e) {
                    throw failure(scenario, step, "process " + p.process() + " failed with "
                        + ProblemStatuses.status(e) + " " + describe(ProblemStatuses.violations(e))
                        + ": " + e.getMessage(), e);
                }
                outputs.put(step.number(), output);
                p.save().forEach((name, path) -> variables.put(name, ScenarioValues.extract(output, path)));
                if (p.expectOutput() != null) {
                    Object expected = ScenarioValues.resolve(p.expectOutput(), variables);
                    if (!ScenarioValues.matches(expected, output)) {
                        throw failure(scenario, step, "output " + output + " does not match " + expected, null);
                    }
                }
            }
            case Scenario.ImportStep i -> {
                Object output;
                try {
                    output = runImport(scenario, i, variables);
                } catch (AssertionError e) {
                    throw e;
                } catch (Throwable e) {
                    throw failure(scenario, step, "import " + i.importId() + " failed with "
                        + ProblemStatuses.status(e) + " " + describe(ProblemStatuses.violations(e))
                        + ": " + e.getMessage(), e);
                }
                outputs.put(step.number(), output);
                i.save().forEach((name, path) -> variables.put(name, ScenarioValues.extract(output, path)));
                if (i.expect() != null) {
                    Object expected = ScenarioValues.resolve(i.expect(), variables);
                    if (!ScenarioValues.matches(expected, output)) {
                        throw failure(scenario, step, "report " + output + " does not match " + expected, null);
                    }
                }
            }
            case Scenario.AdvanceClock a -> clock.set(advance(clock.instant(), a.amount()));
            case Scenario.SetClock s -> clock.set(s.time());
            case Scenario.RunJob j -> {
                JobDefinition<?> job = jobs.find(j.job())
                    .orElseThrow(() -> failure(scenario, step, "unknown job " + j.job(), null));
                JobRunner.JobRun run = jobRunner.execute(job, j.at() == null ? clock.instant() : j.at());
                if (!run.outcome().name().equals(j.outcome())) {
                    throw failure(scenario, step, "job " + j.job() + " ended " + run.outcome() + ", not "
                        + j.outcome(), null);
                }
                if (j.items() != null) {
                    Map<String, Integer> counts = run.items() == null ? Map.of() : Map.of(
                        "succeeded", run.items().succeeded(), "replayed", run.items().replayed(),
                        "busy", run.items().busy(), "failed", run.items().failed(),
                        "deferred", run.items().deferred());
                    j.items().forEach((name, expected) -> {
                        if (!expected.equals(counts.get(name))) {
                            throw failure(scenario, step, "job " + j.job() + " had " + counts.get(name) + " "
                                + name + " item(s), not " + expected + " (" + run.items() + ")", null);
                        }
                    });
                }
            }
            case Scenario.DeliverEvents d -> {
                // Until nothing is due; failed deliveries wait for their backoff, so this ends.
                for (int round = 0; round < 100 && deliverer.deliverPending().block() > 0; round++) {
                    // deliver again: consumers may publish events of their own
                }
            }
            case Scenario.InboundStep i -> inbound(scenario, i, variables);
            case Scenario.RunExternalJobs r -> {
                // Until nothing is due; failed attempts wait for their backoff, so this ends.
                for (int round = 0; round < 100 && externalJobs.runPending().block() > 0; round++) {
                    // run again: a handler may finish before another job of its type is due
                }
            }
            case Scenario.CompleteExternalJob c -> {
                Map<String, Long> usage = new LinkedHashMap<>();
                c.usage().forEach((metric, quantity) -> usage.put(metric, ((Number) quantity).longValue()));
                Object result = ScenarioValues.resolve(c.result(), variables);
                String reference = c.reference() == null ? null
                    : String.valueOf(ScenarioValues.resolve(c.reference(), variables));
                ExternalJobExecutor.Outcome outcome;
                try {
                    outcome = externalJobs.completeWithoutHandler(c.jobType(), reference, c.status(), result, usage,
                        c.errorCode(), c.errorMessage()).block();
                } catch (ExternalJobTypeHeldException held) {
                    // The executor would not claim the job either (decision D52 item 4).
                    throw failure(scenario, step, "external job type " + c.jobType() + " is paused: "
                        + held.reason(), null);
                }
                if (outcome == null) {
                    throw failure(scenario, step, "no open external job of type " + c.jobType()
                        + (reference == null ? "" : " with reference " + reference), null);
                }
            }
            case Scenario.VerifyEmail v -> verifyEmail(scenario, v, variables);
            case Scenario.Expect e -> expect(scenario, step, e.expectation(), variables);
            case Scenario.ExpectError e -> expectError(scenario, e, variables);
        }
    }

    /**
     * Signs the body as the provider would, with its first secret, and receives it as the endpoint does, with the
     * step's other headers.
     */
    private void inbound(Scenario scenario, Scenario.InboundStep step, Map<String, Object> variables) {
        InboundWebhookProperties.Provider provider = inboundProviders.find(step.provider())
            .orElseThrow(() -> failure(scenario, step, "unknown inbound webhook provider " + step.provider(), null));
        Object body = ScenarioValues.resolve(step.body(), variables);
        byte[] bytes = (body instanceof String text ? text : json.writeValueAsString(body))
            .getBytes(java.nio.charset.StandardCharsets.UTF_8);
        long signedAt = (step.at() == null ? clock.instant() : step.at()).getEpochSecond();
        Map<String, List<String>> headers = new LinkedHashMap<>();
        step.headers().forEach((name, value) ->
            headers.put(name, List.of(String.valueOf(ScenarioValues.resolve(value, variables)))));
        provider.signatureScheme().orElseThrow()
            .sign(provider.secrets().getFirst(), signedAt, bytes)
            .forEach((name, value) -> headers.put(name, List.of(value)));
        String outcome;
        try {
            outcome = as(scenario, inboundReceiver.receive(step.provider(), InboundHeaders.of(headers),
                "application/json", bytes)).name();
        } catch (InboundRejectedException e) {
            outcome = "REJECTED";
        }
        if (!outcome.equals(step.outcome())) {
            throw failure(scenario, step, "inbound request was " + outcome + ", not " + step.outcome(), null);
        }
    }

    /**
     * Marks the user's current address verified as the mailed link would ({@link ScenarioEmailVerification}): a
     * process of its own, run as the system, whose change set writes a new version of the user through the platform's
     * write path, audit record included.
     */
    private void verifyEmail(Scenario scenario, Scenario.VerifyEmail step, Map<String, Object> variables) {
        String user = String.valueOf(ScenarioValues.resolve(step.user(), variables));
        try {
            java.util.UUID.fromString(user);
        } catch (IllegalArgumentException e) {
            throw failure(scenario, step, "verifyEmail needs a user id, not " + user, null);
        }
        Scenario.Actor system = new Scenario.Actor(RequestContext.SYSTEM_ACTOR, null, java.util.Set.of(),
            java.util.Set.of());
        try {
            as(system, executor.run(ScenarioEmailVerification.DEFINITION,
                new ScenarioEmailVerification.Input(user), ExecutionOptions.NONE));
        } catch (Throwable e) {
            throw failure(scenario, step, "could not verify the address of user " + user + ": "
                + ProblemStatuses.status(e) + " " + describe(ProblemStatuses.violations(e)) + ": " + e.getMessage(), e);
        }
    }

    private void expectError(Scenario scenario, Scenario.ExpectError step, Map<String, Object> variables) {
        Object output;
        try {
            output = runProcess(scenario, step, step.process(), ScenarioValues.resolveMap(step.input(), variables),
                actor(step.actor(), variables));
        } catch (AssertionError e) {
            // The scenario itself is wrong (an unknown process, say): not a failure of the process.
            throw e;
        } catch (Throwable e) {
            int status = ProblemStatuses.status(e);
            List<Violation> violations = ProblemStatuses.violations(e);
            boolean ruleFound = step.ruleCode() == null || violations.stream().anyMatch(v ->
                v.ruleCode().equals(step.ruleCode()) && (step.field() == null || step.field().equals(v.field())));
            if (status != step.status() || !ruleFound) {
                throw failure(scenario, step, "expected " + step.status() + " " + step.ruleCode()
                    + (step.field() == null ? "" : " on " + step.field()) + " but got " + status + " "
                    + describe(violations) + ": " + e.getMessage(), e);
            }
            return;
        }
        throw failure(scenario, step, "expected " + step.status() + " " + step.ruleCode()
            + " but the process succeeded with " + output, null);
    }

    private void expect(Scenario scenario, Scenario.Step step, Scenario.Expectation expectation,
        Map<String, Object> variables) {
        switch (expectation) {
            case Scenario.QueryExpectation q -> {
                AdvancedQueryDefinition template = templates.find(q.query())
                    .orElseThrow(() -> failure(scenario, step, "unknown SQL template " + q.query(), null));
                // The whole result, not a page of the datasets' maxQueryBatchSize (decision D32).
                List<Map<String, Object>> rows = as(scenario, queries.all(template,
                    ScenarioValues.resolveMap(q.params(), variables),
                    new AdvancedQueryExecutor.At(q.asOf(), q.knownAt()), null, List.of(), MAX_QUERY_ROWS + 1)
                    .map(page -> page.items().stream().map(ScenarioRunner::row).toList()));
                if (rows.size() > MAX_QUERY_ROWS) {
                    throw failure(scenario, step, q.query() + " returned more than " + MAX_QUERY_ROWS + " rows", null);
                }
                if (q.rows() != null && rows.size() != q.rows()) {
                    throw failure(scenario, step, q.query() + " returned " + rows.size() + " rows, expected "
                        + q.rows() + ": " + rows, null);
                }
                List<?> expected = (List<?>) ScenarioValues.resolve(q.values(), variables);
                for (int i = 0; i < expected.size(); i++) {
                    if (i >= rows.size() || !ScenarioValues.matches(expected.get(i), rows.get(i))) {
                        throw failure(scenario, step, q.query() + " row " + i + " is "
                            + (i < rows.size() ? rows.get(i) : "missing") + ", expected " + expected.get(i), null);
                    }
                }
            }
            case Scenario.EntityExpectation e -> {
                EntityDefinition def = entities.getOrThrow(e.entity());
                DatasetDefinition dataset = datasets.findForEntity(e.entity()).orElseThrow();
                Object id = ScenarioValues.resolve(e.id(), variables);
                EntityInstance found = as(scenario, entityManager.findById(dataset, def, id,
                    def.temporal ? e.asOf() : null, null));
                if (found == null) {
                    throw failure(scenario, step, e.entity() + " " + id + " not found", null);
                }
                Object expected = ScenarioValues.resolve(e.fields(), variables);
                Map<String, Object> actual = new LinkedHashMap<>(masker.hide(found).attributes());
                actual.put("version", found.version());
                if (!ScenarioValues.matches(expected, actual)) {
                    throw failure(scenario, step, e.entity() + " " + id + " is " + actual + ", expected " + expected,
                        null);
                }
            }
            case Scenario.ParamExpectation p -> {
                Instant asOf = p.asOf() == null ? clock.instant() : p.asOf();
                Object value = as(scenario, params.get(p.param(), asOf));
                Object expected = ScenarioValues.resolve(p.value(), variables);
                if (!ScenarioValues.matches(expected, value)) {
                    throw failure(scenario, step, "parameter " + p.param() + " at " + asOf + " is " + value
                        + ", expected " + expected, null);
                }
            }
        }
    }

    /**
     * A step's actor whose id may name a saved variable ({@code id: "${customer}"}), for a step run as a user that an
     * earlier step created; null stays null (the scenario's actor).
     */
    private static Scenario.Actor actor(Scenario.Actor actor, Map<String, Object> variables) {
        if (actor == null || !actor.id().contains("${")) {
            return actor;
        }
        return new Scenario.Actor(String.valueOf(ScenarioValues.resolve(actor.id(), variables)), actor.tenant(),
            actor.roles(), actor.permissions(), actor.dataPeriod(), actor.mfa());
    }

    private Object runProcess(Scenario scenario, Scenario.Step step, String process, Map<String, Object> input,
        Scenario.Actor actor) {
        ProcessDefinition<?, ?, ?> definition = find(process)
            .orElseThrow(() -> failure(scenario, step, "unknown process " + process, null));
        ProcessResult<?> result = as(actor == null ? scenario.actor() : actor, Mono.defer(() -> run(definition, input)));
        return masker.toJsonWithoutSecrets(result.output());
    }

    private <I, O, C extends ProcessContext> Mono<ProcessResult<O>> run(ProcessDefinition<I, O, C> definition,
        Map<String, Object> input) {
        // A step of an entryOnly() process stands for its platform entry point (the entity API, signing up...), which
        // runs it as the caller; a step of an appProxy() one for its app proxy, the step's actor standing for the
        // proxy's caller (id app-proxy:<proxy>[:<customer>], the tenant, the proxy's permission; decision D60); a step
        // of a publicVisitor() one for the public entry, the step's actor standing for the visitor (decision D100);
        // other steps stand for the process API (decision D41).
        ExecutionOptions options = definition.access() == ProcessAccess.ENTRY_ONLY
            || definition.access() == ProcessAccess.APP_PROXY || definition.access() == ProcessAccess.PUBLIC_VISITOR
            ? ExecutionOptions.NONE.atEntryOf(definition) : ExecutionOptions.NONE;
        return executor.run(definition, inputs.convert(definition.inputType(), input), options);
    }

    /** Stores the scenario's file as an upload would, then previews or commits the import. */
    private Object runImport(Scenario scenario, Scenario.ImportStep step, Map<String, Object> variables)
        throws java.io.IOException {
        ImportDefinition<?> definition = imports.find(step.importId())
            .orElseThrow(() -> failure(scenario, step, "unknown import " + step.importId(), null));
        byte[] bytes = step.content().getBytes(java.nio.charset.StandardCharsets.UTF_8);
        MediaTypes type = MediaTypeDetector.detect(bytes)
            .orElseThrow(() -> failure(scenario, step, "the file is not of an import type", null));
        java.util.UUID fileId = java.util.UUID.fromString(String.valueOf(ids.next(FileEntities.SYS_FILE)));
        String sha256;
        try {
            sha256 = java.util.HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256")
                .digest(bytes));
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
        Scenario.Actor actor = step.actor() == null ? scenario.actor() : step.actor();
        fileStore.write(FileKeys.key(fileId, FileKeys.ORIGINAL),
            Flux.just(DefaultDataBufferFactory.sharedInstance.wrap(bytes))).block();
        // Stands in for the upload API, FILE_REGISTER's entry point (decision D41).
        as(actor, executor.run(FileProcesses.REGISTER_PROCESS, new FileProcesses.RegisterInput(fileId,
            definition.filePolicy(), type.contentType(), bytes.length, sha256, null, null, List.of(),
            step.fileName()), ExecutionOptions.NONE.atEntryOf(FileProcesses.REGISTER_PROCESS)));
        ImportMapping mapping = step.mapping() == null ? null
            : json.convertValue(ScenarioValues.resolveMap(step.mapping(), variables), ImportMapping.class);
        Map<String, Object> params = ScenarioValues.resolveMap(step.params(), variables);
        ImportReport report = as(actor, step.commit()
            ? importService.commit(step.importId(), fileId.toString(), mapping, params, step.notes())
            : importService.preview(step.importId(), fileId.toString(), mapping, params));
        return masker.toJsonWithoutSecrets(report);
    }

    private java.util.Optional<ProcessDefinition<?, ?, ?>> find(String process) {
        int at = process.lastIndexOf('@');
        String name = at < 0 ? process : process.substring(0, at);
        String version = at < 0 ? "latest" : process.substring(at + 1);
        return "latest".equals(version) ? processes.findLatest(name) : processes.find(name, Integer.parseInt(version));
    }

    /**
     * Current rows of the entities through their default datasets (at {@code asOf} for temporal entities), without
     * sensitive fields, in primary key order, normalized ({@link SnapshotNormalizer}).
     */
    private Map<String, List<Map<String, Object>>> export(Scenario scenario, List<String> names, Instant asOf) {
        Map<String, List<Map<String, Object>>> snapshot = new LinkedHashMap<>();
        for (String name : names) {
            EntityDefinition def = entities.getOrThrow(name);
            DatasetDefinition dataset = datasets.findForEntity(name).orElseThrow();
            int page = dataset.policy().maxQueryBatchSize();
            List<EntityInstance> all = new ArrayList<>();
            for (int offset = 0; ; offset += page) {
                EntityQuery query = EntityQuery.builder().offset(offset).limit(page).build();
                List<EntityInstance> found = as(scenario, Flux.defer(() -> entityManager.query(dataset, def, query,
                    def.temporal ? asOf : null, null)).collectList());
                all.addAll(found);
                if (found.size() < page) {
                    break;
                }
            }
            all.sort(Comparator.comparing(instance -> String.valueOf(instance.id())));
            snapshot.put(name, all.stream().map(instance -> row(def, masker.hide(instance))).toList());
        }
        return SnapshotNormalizer.normalize(snapshot);
    }

    private static Map<String, Object> row(EntityDefinition def, EntityInstance instance) {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put(def.primaryKey, instance.id());
        for (FieldDefinition field : def.fields.values()) {
            String name = field.name();
            if (name.equals(def.primaryKey) || field.sensitive() || TemporalSpec.DELETED.equals(name)) {
                continue;
            }
            // The version lives on the instance, not among its attributes.
            row.put(name, field.kind() instanceof SemanticKind.Version ? instance.version() : instance.get(name));
        }
        return row;
    }

    private static Map<String, Object> row(SemanticRow row) {
        Map<String, Object> values = new LinkedHashMap<>();
        row.getAllColumns().forEach((column, value) -> values.put(column, value.value()));
        return values;
    }

    private <T> T as(Scenario scenario, Mono<T> pipeline) {
        return as(scenario.actor(), pipeline);
    }

    private <T> T as(Scenario.Actor actor, Mono<T> pipeline) {
        RequestContext request = new RequestContext(actor.id(), actor.tenant(), Locale.ENGLISH, "scenario",
            // Not an entry point: a replayed actor's address counts as verified (docs/design/10-security.md section 15).
            actor.roles(), actor.permissions(), actor.mfa() ? clock.instant() : null, actor.dataPeriod(), null,
            true);
        try {
            return pipeline.contextWrite(view -> RequestContexts.put(view, request)).block();
        } catch (RuntimeException e) {
            Throwable cause = Exceptions.unwrap(e);
            if (cause instanceof RuntimeException runtime) {
                throw runtime;
            }
            throw e;
        }
    }

    static Instant advance(Instant now, String amount) {
        try {
            return now.plus(Duration.parse(amount));
        } catch (DateTimeParseException e) {
            return now.atZone(ZoneOffset.UTC).plus(Period.parse(amount)).toInstant();
        }
    }

    private static String describe(List<Violation> violations) {
        return violations.stream().map(v -> v.ruleCode() + (v.field() == null ? "" : "@" + v.field())).toList()
            .toString();
    }

    private static AssertionError failure(Scenario scenario, Scenario.Step step, String message, Throwable cause) {
        AssertionError error = new AssertionError(scenario.source() + " (" + scenario.name() + "), step "
            + step.number() + ": " + message);
        if (cause != null) {
            error.initCause(cause);
        }
        return error;
    }
}
