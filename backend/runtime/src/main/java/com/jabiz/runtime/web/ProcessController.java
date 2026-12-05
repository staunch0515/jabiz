package com.jabiz.runtime.web;

import com.jabiz.context.RequestContext;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.runtime.EntityNotFoundException;
import com.jabiz.runtime.context.RequestContexts;
import com.jabiz.runtime.process.ExecutionOptions;
import com.jabiz.runtime.process.ProcessExecutor;
import com.jabiz.runtime.process.ProcessInputs;
import com.jabiz.runtime.process.ProcessInternalException;
import com.jabiz.runtime.process.ProcessRegistry;
import com.jabiz.runtime.process.ProcessResult;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.security.MfaPolicy;
import com.jabiz.runtime.security.Permissions;
import com.jabiz.runtime.security.SensitiveDataMasker;
import com.jabiz.runtime.sod.SodGuard;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.http.ResponseEntity;
import org.springframework.http.server.reactive.ServerHttpRequest;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import reactor.core.publisher.Mono;

import java.util.Map;

/**
 * Process API (docs/design/06-process.md section 8): {@code POST /api/processes/{name}/{version|latest}} runs a
 * registered process with the request body as its input. The body is converted to the input record and checked with
 * Bean Validation (400 with all violations); the caller needs every permission the process declares (403). The
 * response carries the output and the operation's {@code processSeqId}. An actor who holds both groups of a
 * segregation-of-duties rule cannot run a process that needs either ({@link SodGuard}, 403 {@code SOD_CONFLICT}).
 * Processes outside the catalog - declared {@code internal()}, {@code entryOnly()} or {@code subProcessOnly()} - are
 * refused with 403 {@code PROCESS_INTERNAL} whoever asks, before the input is read; the message says how the process
 * runs instead (decision D41). 403 rather than 404: the process exists, and the catalog already hides it.
 *
 * <p>Requests beyond a rate limit of {@code jabiz.process.rate-limits.<process>} are answered 429 {@code RATE_LIMITED}
 * after the permissions and before any read ({@link ProcessRateLimits}); a process declaring an admission queue may be
 * answered 503 {@code PROCESS_BUSY} with {@code Retry-After} when its queue is full (decision D45).
 *
 * <p>With an {@code Idempotency-Key} header, a repeated request of the same actor returns the first result without
 * running again, flagged by the response header {@code Idempotency-Replayed: true} (decision D4).
 */
@RestController
@RequestMapping("/api/processes")
class ProcessController {

    record ExecuteResponse(long processSeqId, Object output) {}

    static final String IDEMPOTENCY_KEY = "Idempotency-Key";
    static final String REPLAYED = "Idempotency-Replayed";

    private final ProcessRegistry registry;
    private final ProcessExecutor executor;
    private final ProcessInputs inputs;
    private final boolean development;
    private final SensitiveDataMasker masker;
    private final SodGuard sod;
    private final MfaPolicy mfa;
    private final ProcessRateLimits rateLimits;
    private final ClientAddresses clientAddresses;

    ProcessController(ProcessRegistry registry, ProcessExecutor executor, ProcessInputs inputs,
        Environment environment, SensitiveDataMasker masker, SodGuard sod, MfaPolicy mfa,
        ProcessRateLimits rateLimits, ClientAddresses clientAddresses) {
        this.clientAddresses = clientAddresses;
        this.mfa = mfa;
        this.rateLimits = rateLimits;
        this.masker = masker;
        this.sod = sod;
        this.registry = registry;
        this.executor = executor;
        this.inputs = inputs;
        this.development = environment.acceptsProfiles(Profiles.of("dev"));
    }

    @PostMapping("/{name}/{version}")
    Mono<ResponseEntity<ExecuteResponse>> execute(
        @PathVariable String name,
        @PathVariable String version,
        @RequestBody(required = false) Map<String, Object> body,
        @RequestHeader(name = IDEMPOTENCY_KEY, required = false) String idempotencyKey,
        ServerHttpRequest http
    ) {
        return RequestContexts.current().flatMap(context -> {
            ProcessDefinition<?, ?, ?> definition = find(name, version);
            // Before anything about the input is said: only processes of the catalog run here, whoever asks - the
            // system too, which never calls over HTTP (decision D41).
            if (!definition.listed()) {
                throw new ProcessInternalException(definition.name(), definition.access(), "Process "
                    + definition.name() + " is not run through the process API: "
                    + ProcessInternalException.howItRuns(definition.access()));
            }
            requirePermissions(definition, context, development);
            // Before anything reads the database (decision D45): a caller beyond its limit holds no connection.
            rateLimits.check(definition, context, http);
            mfa.require(context, definition.mfa(), "Running process " + definition.name());
            com.jabiz.runtime.security.VerifiedEmailPolicy.require(context, definition.verifiedEmail(),
                "Running process " + definition.name());
            // A process with alternative permissions checks segregation of duties for those it actually uses
            // (APPROVAL_DECIDE, decision D51, review M3): the set it was started with may not be them.
            return (definition.alternativePermissions().isEmpty()
                    ? sod.check(context, definition.permissionsFor(context::hasPermission)) : Mono.<Void>empty())
                .then(Mono.defer(() -> run(definition, body == null ? Map.of() : body,
                    new ExecutionOptions(idempotencyKey))))
                // The client's address for LoadClientCountry (decision D74), in the Reactor context only.
                .contextWrite(com.jabiz.runtime.geo.ClientAddressContext.with(clientAddresses.addressOf(http)))
                // The browser that asks for a sign-in link (decision D87), coarse codes only, in the Reactor context.
                .contextWrite(ClientAgentContext.of(http))
                .map(result -> {
                    ResponseEntity.BodyBuilder response = ResponseEntity.ok();
                    if (result.replayed()) {
                        response.header(REPLAYED, "true");
                    }
                    // The generic entity processes return the instance: masked as every read API shows it.
                    Object output = result.output() instanceof EntityInstance instance
                        ? masker.hide(instance) : result.output();
                    return response.body(new ExecuteResponse(result.processSeqId(),
                        masker.toJsonWithoutSecrets(output)));
                });
        });
    }

    private <I, O, C extends ProcessContext> Mono<ProcessResult<O>> run(
        ProcessDefinition<I, O, C> definition, Map<String, Object> body, ExecutionOptions options
    ) {
        return Mono.defer(() -> executor.run(definition, inputs.convert(definition.inputType(), body), options));
    }

    private ProcessDefinition<?, ?, ?> find(String name, String version) {
        if ("latest".equals(version)) {
            return registry.findLatest(name)
                .orElseThrow(() -> new EntityNotFoundException("Unknown process " + name));
        }
        int number;
        try {
            number = Integer.parseInt(version);
        } catch (NumberFormatException e) {
            throw ListRequests.invalid("version", "version must be a number or 'latest'");
        }
        return registry.find(name, number)
            .orElseThrow(() -> new EntityNotFoundException("Unknown process " + name + " version " + number));
    }

    /**
     * The caller needs every permission the process declares (or every one of its alternative set, decision D51).
     * Default deny: a process without permissions runs only in the dev profile (the startup check rejects it
     * elsewhere, but can be turned off).
     */
    static void requirePermissions(ProcessDefinition<?, ?, ?> definition, RequestContext context,
        boolean development) {
        Permissions.requireAll(context, definition.permissionsFor(context::hasPermission), development,
            "Running process " + definition.name());
    }
}
