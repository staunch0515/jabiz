package com.jabiz.runtime.publicread;

import com.jabiz.context.RequestContext;
import com.jabiz.entity.ValidationException;
import com.jabiz.entity.Violation;
import com.jabiz.i18n.PlatformErrorCodes;
import com.jabiz.process.ProcessContext;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.EntityNotFoundException;
import com.jabiz.runtime.PayloadTooLargeException;
import com.jabiz.runtime.context.RequestContexts;
import com.jabiz.runtime.observability.PlatformObservations;
import com.jabiz.runtime.process.ExecutionOptions;
import com.jabiz.runtime.process.ProcessExecutor;
import com.jabiz.runtime.process.ProcessInputs;
import com.jabiz.runtime.process.ProcessResult;
import com.jabiz.runtime.security.SensitiveDataMasker;
import com.jabiz.runtime.web.ProcessRateLimits;
import com.jabiz.security.PublicVisitorCaller;
import io.micrometer.common.KeyValues;
import org.springframework.core.io.buffer.DataBufferLimitException;
import org.springframework.core.io.buffer.DataBufferUtils;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.http.server.reactive.ServerHttpRequest;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;
import reactor.core.publisher.Mono;
import tools.jackson.core.JacksonException;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Runs a process for an anonymous visitor of the application's own pages (decision D100;
 * docs/design/15-public-access.md section 11): {@code POST /api/public/processes/{process}}, the JSON body its input.
 * {@code PublicAccessWebFilter} has answered already when public access or visitor processes are off (404), for other
 * methods (405) and beyond the public per-address limit (429). Then, before anything reads the database:
 * <ol>
 *   <li>the process must be the latest version of one declared {@code publicVisitor()}: otherwise 404, as for a
 *       process that does not exist;</li>
 *   <li>an {@code Idempotency-Key} is refused (400 {@code IDEMPOTENCY_KEY_NOT_ACCEPTED}): results are kept per actor,
 *       and every visitor is the same one;</li>
 *   <li>its rate limits count per address and per instance ({@link ProcessRateLimits}): 429 beyond them;</li>
 *   <li>the body is read up to {@code jabiz.public.visitor-processes.max-body-size} (413 beyond).</li>
 * </ol>
 * The process then runs from this entry as {@link PublicVisitorCaller}: actor {@value PublicVisitorCaller#ACTOR}, the
 * process's own permission alone, no roles, no tenant of its own. The body is untrusted input as anything a visitor
 * sends. The answer is the process's output, never cached. No cookie is read or set and nothing opens CORS: the
 * application's pages call it from their own origin.
 */
@RestController
class PublicVisitorProcessController {

    static final String PATH = "/api/public/processes/{process}";
    static final String IDEMPOTENCY_KEY = "Idempotency-Key";

    private static final TypeReference<Map<String, Object>> OBJECT = new TypeReference<>() {};

    private final PublicVisitorProcesses visitors;
    private final ProcessExecutor executor;
    private final ProcessInputs inputs;
    private final ProcessRateLimits rateLimits;
    private final SensitiveDataMasker masker;
    private final JsonMapper json;
    private final PlatformObservations observations;
    private final int maxBodySize;

    PublicVisitorProcessController(PublicVisitorProcesses visitors, ProcessExecutor executor, ProcessInputs inputs,
        ProcessRateLimits rateLimits, SensitiveDataMasker masker, JsonMapper json, PlatformObservations observations,
        PublicProperties properties) {
        this.observations = observations;
        this.visitors = visitors;
        this.executor = executor;
        this.inputs = inputs;
        this.rateLimits = rateLimits;
        this.masker = masker;
        this.json = json;
        this.maxBodySize = Math.max(1, properties.visitorProcesses().maxBodySize());
    }

    @PostMapping(PATH)
    Mono<ResponseEntity<Object>> post(@PathVariable String process, ServerHttpRequest http) {
        return RequestContexts.current().flatMap(base -> {
            ProcessDefinition<?, ?, ?> definition = visitors.find(process)
                .orElseThrow(() -> new EntityNotFoundException("Not found"));
            if (http.getHeaders().containsHeader(IDEMPOTENCY_KEY)) {
                throw new ValidationException(List.of(new Violation(null,
                    PlatformErrorCodes.IDEMPOTENCY_KEY_NOT_ACCEPTED, "A visitor's request takes no idempotency key",
                    Map.of())));
            }
            PublicVisitorCaller caller = new PublicVisitorCaller(definition.name());
            // No tenant, whatever the request carried: the visitor is nobody's (decision D100 item 2).
            RequestContext context = new RequestContext(caller.actorId(), null, base.locale(),
                base.requestId(), Set.of(), Set.of(caller.permission()));
            rateLimits.check(definition, context, http);
            long declared = http.getHeaders().getContentLength();
            if (declared > maxBodySize) {
                throw tooLarge();
            }
            return DataBufferUtils.join(http.getBody(), maxBodySize)
                .map(buffer -> {
                    try {
                        byte[] bytes = new byte[buffer.readableByteCount()];
                        buffer.read(bytes);
                        return bytes;
                    } finally {
                        DataBufferUtils.release(buffer);
                    }
                })
                .onErrorMap(DataBufferLimitException.class, e -> tooLarge())
                .defaultIfEmpty(new byte[0])
                .flatMap(bytes -> execute(definition, input(bytes)))
                .contextWrite(view -> RequestContexts.put(view, context))
                .map(result -> {
                    // An instance is masked as every read API shows it.
                    Object output = result.output() instanceof EntityInstance instance ? masker.hide(instance)
                        : result.output();
                    return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                        .body(masker.toJsonWithoutSecrets(output));
                });
        });
    }

    /** The body as a JSON object; empty for no body. Anything else is a 400, whatever it holds. */
    private Map<String, Object> input(byte[] bytes) {
        if (bytes.length == 0) {
            return Map.of();
        }
        try {
            Map<String, Object> body = json.readValue(bytes, OBJECT);
            return body == null ? Map.of() : body;
        } catch (JacksonException e) {
            throw new ValidationException(List.of(new Violation(null, PlatformErrorCodes.INVALID_VALUE,
                "The body is not a JSON object", Map.of())));
        }
    }

    private <I, O, C extends ProcessContext> Mono<ProcessResult<O>> execute(ProcessDefinition<I, O, C> definition,
        Map<String, Object> body) {
        return observations.mono(PlatformObservations.PUBLIC_VISITOR_PROCESS, "public visitor process",
            KeyValues.of("process", definition.name()), Mono.defer(() -> executor.run(definition,
                inputs.convert(definition.inputType(), body), ExecutionOptions.NONE.atEntryOf(definition))));
    }

    private PayloadTooLargeException tooLarge() {
        return new PayloadTooLargeException(new Violation(null, PlatformErrorCodes.PUBLIC_BODY_TOO_LARGE,
            "The request body is larger than " + maxBodySize + " bytes", Map.of("max", maxBodySize)));
    }
}
