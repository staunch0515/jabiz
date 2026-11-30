package com.jabiz.runtime.erasure;

import com.jabiz.query.custom.AdvancedQueryDefinition;
import com.jabiz.query.custom.ProjectedField;
import com.jabiz.runtime.check.CheckProblem;
import com.jabiz.runtime.check.PlatformCheck;
import com.jabiz.runtime.query.SqlTemplateRegistry;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Startup checks of the personal columns of the SQL templates (decision D85), category {@code SQL_TEMPLATE}:
 * <ul>
 *   <li>{@code personal: none} on a template with a column taken {@code from} a personal, sensitive or masked field
 *       is an error: the column is personal all the same, and the header says otherwise;</li>
 *   <li>a column that is not personal but has the name of a personal, sensitive or masked field of one of the
 *       template's entities is
 *       warned about: it may well carry that field's values without saying {@code from}.</li>
 * </ul>
 */
@Component
public class PersonalColumnChecks implements PlatformCheck {

    private final SqlTemplateRegistry templates;
    private final PersonalFields personal;

    public PersonalColumnChecks(SqlTemplateRegistry templates, PersonalFields personal) {
        this.templates = templates;
        this.personal = personal;
    }

    @Override
    public List<CheckProblem> check() {
        List<CheckProblem> problems = new ArrayList<>();
        for (AdvancedQueryDefinition query : templates.all()) {
            for (ProjectedField column : query.resultFields()) {
                if (personal.personal(query, column)) {
                    if (query.personal() != null && query.personal().columns().isEmpty()) {
                        problems.add(CheckProblem.error(SqlTemplateRegistry.CATEGORY, query.queryId(),
                            "says personal: none, but column " + column.name() + " comes from "
                            + column.sourceEntity() + "." + column.sourceField()
                            + ", whose values clients may not keep (decision D85): list it under personal"));
                    }
                    continue;
                }
                for (String entity : query.participatingEntities()) {
                    java.util.Optional<String> field = personal.named(entity).stream()
                        .filter(name -> name.toLowerCase(Locale.ROOT).equals(column.name().toLowerCase(Locale.ROOT)))
                        .findFirst();
                    if (field.isPresent()) {
                        problems.add(CheckProblem.warning(SqlTemplateRegistry.CATEGORY, query.queryId(),
                            "column " + column.name() + " has the name of a personal field of " + entity
                            + " but is not personal: take it from " + entity + "." + field.get()
                            + " or list it under personal (decision D85)"));
                        break;
                    }
                }
            }
        }
        return problems;
    }
}
