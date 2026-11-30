package com.jabiz.runtime.web;

import com.jabiz.context.RequestContext;
import com.jabiz.dataset.DatasetDefinition;
import com.jabiz.entity.EntityDefinition;
import com.jabiz.entity.JsonSchemaExporter;
import com.jabiz.entity.MetaModelExporter;
import com.jabiz.i18n.MessageCatalog;
import com.jabiz.process.ActsOn;
import com.jabiz.process.ProcessDefinition;
import com.jabiz.runtime.EntityNotFoundException;
import com.jabiz.runtime.context.RequestContexts;
import com.jabiz.runtime.dataset.DatasetRegistry;
import com.jabiz.runtime.entity.EntityDefinitionRegistry;
import com.jabiz.runtime.erasure.PersonalFields;
import com.jabiz.runtime.file.FilePolicyExport;
import com.jabiz.runtime.process.ProcessInputLabels;
import com.jabiz.runtime.process.ProcessInputSchemas;
import com.jabiz.runtime.process.ProcessRegistry;
import com.jabiz.runtime.security.MfaPolicy;
import com.jabiz.runtime.security.Permissions;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ServerWebExchange;
import reactor.core.publisher.Mono;

import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Exposes the metamodel so that clients can build pages, forms and client-side validation from it
 * (docs/design/02-metamodel.md section 8, docs/design/12-frontend.md section 2).
 *
 * <p>The catalogs list only what the caller may use (default deny: an undeclared permission counts only in the dev
 * profile). They drive navigation, never access: every entry point still checks its own permissions.
 */
@RestController
@RequestMapping("/api/meta")
class MetaModelController {

    /**
     * One dataset the caller may read. {@code canWrite}: the caller holds the write permission and the policy lets
     * the dataset API write (not read-only, not written by processes only, the entity is writable).
     */
    record DatasetEntry(String id, String entity, String label, boolean isDefault, boolean temporal,
        boolean allowScheduled, boolean readOnly, boolean processOnlyWrites, boolean allowTimeTravel,
        boolean softDelete, String listView, int maxQueryBatchSize, boolean canWrite, boolean writeRequiresMfa,
        boolean writeRequiresVerifiedEmail) {}

    /**
     * One process the caller may run, with the JSON Schema of its input; the description and the inputs' names
     * ({@code title}) and help ({@code description}) are in the language of the request (decision D85).
     * {@code requiresMfa}: running it needs a
     * recent second factor (docs/design/10-security.md section 10); {@code requiresVerifiedEmail}: a verified e-mail
     * address (section 15).
     */
    record ProcessEntry(String name, int version, boolean latest, boolean deprecated, String label,
        String description, Map<String, Object> input, ActsOnEntry actsOn, boolean requiresMfa,
        boolean requiresVerifiedEmail) {}

    /**
     * The entity a process acts on and the input that takes its primary key; {@code when}, if present, only tells
     * clients when to offer the action (docs/design/16-content-authoring.md section 3).
     */
    record ActsOnEntry(String entity, String input, WhenEntry when) {}

    record WhenEntry(String field, List<String> values) {}

    private final EntityDefinitionRegistry registry;
    private final DatasetRegistry datasets;
    private final ProcessRegistry processes;
    private final MessageCatalog messages;
    private final FilePolicyExport fileExport;
    private final boolean development;
    private final MfaPolicy mfa;
    private final PersonalFields personal;
    private final CatalogVersions versions;

    MetaModelController(EntityDefinitionRegistry registry, DatasetRegistry datasets, ProcessRegistry processes,
        MessageCatalog messages, FilePolicyExport fileExport, Environment environment, MfaPolicy mfa,
        PersonalFields personal, CatalogVersions versions) {
        this.versions = versions;
        this.mfa = mfa;
        this.personal = personal;
        this.fileExport = fileExport;
        this.registry = registry;
        this.datasets = datasets;
        this.processes = processes;
        this.messages = messages;
        this.development = environment.acceptsProfiles(Profiles.of("dev"));
    }

    /** The entity with labels and message templates in the language of the request. */
    @GetMapping("/entities/{name}")
    Mono<Map<String, Object>> getEntity(@PathVariable("name") String name) {
        EntityDefinition def = find(name);
        return RequestContexts.current().map(context -> {
            Map<String, Object> exported = MetaModelExporter.export(def, messages, context.locale());
            fileExport.complete(exported);
            markPersonal(def, exported);
            return exported;
        });
    }

    /** Decision D85: {@code personal} on every field: whether it is personal information. */
    @SuppressWarnings("unchecked")
    private void markPersonal(EntityDefinition def, Map<String, Object> exported) {
        if (exported.get("fields") instanceof List<?> fields) {
            for (Object field : fields) {
                Map<String, Object> json = (Map<String, Object>) field;
                json.put("personal", personal.personal(def.name, (String) json.get("name")));
            }
        }
    }

    /** JSON Schema (draft 2020-12) of the attributes of one instance. */
    @GetMapping(value = "/schema/{name}", produces = {"application/schema+json", "application/json"})
    Map<String, Object> getSchema(@PathVariable("name") String name) {
        return JsonSchemaExporter.export(find(name));
    }

    /** Datasets the caller may read, ordered by label. */
    @GetMapping("/datasets")
    Mono<List<DatasetEntry>> datasets() {
        return RequestContexts.current().map(context -> datasets.all().stream()
            .filter(dataset -> Permissions.allowsDeclared(context, dataset.permissions().read(), development))
            .flatMap(dataset -> registry.find(dataset.targetEntityType()).map(def -> entry(dataset, def, context))
                .stream())
            .sorted(Comparator.comparing(DatasetEntry::label).thenComparing(DatasetEntry::id))
            .toList());
    }

    /**
     * Processes the caller may run through the process API, except internal ones, ordered by label and version; with
     * a version mark ({@link CatalogVersions}).
     */
    @GetMapping("/processes")
    Mono<ResponseEntity<List<ProcessEntry>>> processes(ServerWebExchange exchange) {
        return RequestContexts.current().map(context -> versions.answer(processes.all().stream()
            .filter(ProcessDefinition::listed)
            .filter(definition -> Permissions.allowsAll(context, definition.permissionsFor(context::hasPermission),
                development))
            .map(definition -> entry(definition, context))
            .sorted(Comparator.comparing(ProcessEntry::label).thenComparing(ProcessEntry::version))
            .toList(), exchange));
    }

    private DatasetEntry entry(DatasetDefinition dataset, EntityDefinition def, RequestContext context) {
        var policy = dataset.policy();
        boolean writable = !policy.readOnly() && !policy.processOnlyWrites() && def.versionColumn().isPresent()
                           && Permissions.allowsDeclared(context, dataset.permissions().write(), development);
        String label = label("dataset." + dataset.resourceId(), context)
            .or(() -> label(MetaModelExporter.labelKey(def.name, null), context))
            .orElse(def.name);
        return new DatasetEntry(dataset.resourceId(), def.name, label, dataset.isDefault(), def.temporal,
            def.temporal && def.temporalSpec.allowScheduled(), policy.readOnly(), policy.processOnlyWrites(),
            policy.allowTimeTravel(), policy.softDelete(), dataset.listView(), policy.maxQueryBatchSize(), writable,
            mfa.applies(policy.writeMfa()), policy.writeVerifiedEmail());
    }

    private ProcessEntry entry(ProcessDefinition<?, ?, ?> definition, RequestContext context) {
        boolean latest = processes.findLatest(definition.name())
            .map(newest -> newest.version() == definition.version()).orElse(false);
        return new ProcessEntry(definition.name(), definition.version(), latest, definition.deprecated(),
            label("process." + definition.name(), context).orElse(definition.name()),
            ProcessInputLabels.description(definition.name(), definition.description(), messages, context.locale()),
            ProcessInputLabels.localize(ProcessInputSchemas.of(definition.inputType()).schema(), definition.name(),
                messages, context.locale()),
            actsOn(definition.actsOn()),
            mfa.applies(definition.mfa()), definition.verifiedEmail());
    }

    private static ActsOnEntry actsOn(ActsOn actsOn) {
        if (actsOn == null) {
            return null;
        }
        WhenEntry when = actsOn.whenField() == null ? null : new WhenEntry(actsOn.whenField(), actsOn.whenValues());
        return new ActsOnEntry(actsOn.entity(), actsOn.input(), when);
    }

    private Optional<String> label(String key, RequestContext context) {
        return messages.find(key, context.locale());
    }

    private EntityDefinition find(String name) {
        return registry.find(name).orElseThrow(
            () -> new EntityNotFoundException("Unregistered entity type: " + name));
    }
}
