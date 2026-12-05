package com.jabiz.runtime.erasure;

import com.jabiz.entity.FieldDefinition;
import com.jabiz.query.custom.AdvancedQueryDefinition;
import com.jabiz.query.custom.ProjectedField;
import com.jabiz.runtime.entity.EntityDefinitionRegistry;
import com.jabiz.runtime.mail.MailEntities;
import com.jabiz.runtime.security.SecurityEntities;
import com.jabiz.runtime.security.protect.ProtectedChangeEntities;
import com.jabiz.security.erasure.ErasedEntity;
import org.springframework.stereotype.Component;

import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Which values are personal information, as a fact the metadata states (decision D85; what clients do with
 * them is theirs to decide): the personal fields of the platform's own entities and of
 * every {@link com.jabiz.security.erasure.PersonalDataEraser} entity (decision D62), and every sensitive or masked
 * field; and the result columns of a template that come {@code from} such a field or that its header lists under
 * {@code personal:}.
 */
@Component
public class PersonalFields {

    /**
     * The personal fields of the platform's entities, which the purge overwrites (docs/design/21-audit-retention.md
     * section 2.5); the account erasure finds their rows by the user, not through an eraser.
     */
    static final Map<String, List<String>> PLATFORM = platform();

    private final EntityDefinitionRegistry entities;
    private final Map<String, Set<String>> declared;

    public PersonalFields(EntityDefinitionRegistry entities, PersonalDataErasers erasers) {
        this.entities = entities;
        Map<String, Set<String>> fields = new LinkedHashMap<>();
        PLATFORM.forEach((entity, names) -> fields.computeIfAbsent(entity, key -> new LinkedHashSet<>())
            .addAll(names));
        fields.computeIfAbsent(MailEntities.ADDRESS_OPT_OUT, key -> new LinkedHashSet<>()).add("address");
        // The browser that asked for a sign-in link (decision D87 item 8): cleared with the message's address.
        fields.computeIfAbsent(MailEntities.MESSAGE, key -> new LinkedHashSet<>())
            .addAll(List.of("requestedBrowser", "requestedOs"));
        for (ErasedEntity erased : erasers.entities()) {
            fields.computeIfAbsent(erased.entity(), key -> new LinkedHashSet<>()).addAll(erased.fields());
        }
        fields.replaceAll((entity, names) -> Set.copyOf(names));
        this.declared = Map.copyOf(fields);
    }

    /** Whether {@code entity.field} is personal information. */
    public boolean personal(String entity, String field) {
        if (declared.getOrDefault(entity, Set.of()).contains(field)) {
            return true;
        }
        return entities.find(entity).flatMap(def -> def.findField(field))
            .map(PersonalFields::secret).orElse(false);
    }

    /** Whether the template's column is personal information. */
    public boolean personal(AdvancedQueryDefinition query, ProjectedField column) {
        if (query.personal() != null && query.personal().declares(column.name())) {
            return true;
        }
        return derived(column);
    }

    /** Whether the column comes from a field that is personal information. */
    public boolean derived(ProjectedField column) {
        return column.sourceEntity() != null && column.sourceField() != null
               && personal(column.sourceEntity(), column.sourceField());
    }

    /** Whether any column of the template is personal: its exports and reports are then personal too. */
    public boolean personal(AdvancedQueryDefinition query) {
        return query.resultFields().stream().anyMatch(column -> personal(query, column));
    }

    /** The personal fields declared for the entity (platform and erasers), without sensitive and masked ones. */
    public Set<String> declared(String entity) {
        return declared.getOrDefault(entity, Set.of());
    }

    /** Every field of the entity that is personal information: declared, sensitive or masked. */
    public Set<String> named(String entity) {
        Set<String> names = new LinkedHashSet<>(declared(entity));
        entities.find(entity).ifPresent(def -> def.fields.values().stream().filter(PersonalFields::secret)
            .forEach(field -> names.add(field.name())));
        return names;
    }

    private static boolean secret(FieldDefinition field) {
        return field.sensitive() || field.isMasked();
    }

    private static Map<String, List<String>> platform() {
        Map<String, List<String>> fields = new LinkedHashMap<>();
        fields.put(SecurityEntities.USER, List.of("userName", "displayName", "email", "locale", "verifiedEmail",
            "registeredEmail", "passwordHash"));
        fields.put(SecurityEntities.USER_IDENTITY, List.of("subject", "email"));
        fields.put(SecurityEntities.LOGIN_RECORD, List.of("userName", "clientIp", "userAgent"));
        fields.put(SecurityEntities.USER_MFA, List.of("secret", "recoveryCodes"));
        fields.put(ProtectedChangeEntities.CHANGE, List.of("email", "subject", "passwordHash"));
        return java.util.Collections.unmodifiableMap(fields);
    }
}
