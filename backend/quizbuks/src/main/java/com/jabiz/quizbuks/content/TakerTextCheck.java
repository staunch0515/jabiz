package com.jabiz.quizbuks.content;

import com.jabiz.entity.EntityDefinition;
import com.jabiz.query.custom.AdvancedQueryDefinition;
import com.jabiz.quizbuks.country.CountryCatalog;
import com.jabiz.runtime.check.CheckProblem;
import com.jabiz.runtime.check.PlatformCheck;
import com.jabiz.runtime.query.SqlTemplateRegistry;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

/**
 * The three languages, package 4: every template a Taker reads shows texts in several languages only through
 * {@code qb_text(…, :__language, …)} ({@link TakerTextRules}). Category {@code QUIZBUKS}, at startup and in
 * {@code platformCheck}; each problem is printed {@code QUIZBUKS | template | column | code: description}. The
 * findings named in {@link TakerTextExceptions} are not reported.
 */
@Component
public class TakerTextCheck implements PlatformCheck {

    private final SqlTemplateRegistry templates;
    private final List<EntityDefinition> entities;

    public TakerTextCheck(SqlTemplateRegistry templates, List<EntityDefinition> entities) {
        this.templates = templates;
        this.entities = entities;
    }

    @Override
    public List<CheckProblem> check() {
        return problems(findings());
    }

    /** Every finding over the registered templates, the exceptions included. */
    public List<TakerTextRules.Finding> findings() {
        return findings(new TakerTextRules(entities), templates.all());
    }

    public static List<TakerTextRules.Finding> findings(TakerTextRules rules, Iterable<AdvancedQueryDefinition> queries) {
        List<TakerTextRules.Finding> findings = new ArrayList<>();
        for (AdvancedQueryDefinition query : queries) {
            if (TakerTextRules.takerReads(query.queryId())) {
                int firstLine = query.source() == null ? 1 : query.source().firstLine();
                findings.addAll(rules.check(query.queryId(), query.sqlTemplate(), firstLine));
            }
        }
        findings.sort(Comparator.comparing(TakerTextRules.Finding::templateId)
            .thenComparingInt(TakerTextRules.Finding::line));
        return findings;
    }

    public static List<CheckProblem> problems(List<TakerTextRules.Finding> findings) {
        return findings.stream()
            .filter(f -> !TakerTextExceptions.excepted(f.key()))
            .map(f -> CheckProblem.error(CountryCatalog.CATEGORY, f.templateId(),
                f.column() + " | " + f.code() + ": " + f.message()))
            .toList();
    }
}
