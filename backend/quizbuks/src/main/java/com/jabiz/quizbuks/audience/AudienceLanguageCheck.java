package com.jabiz.quizbuks.audience;

import com.jabiz.quizbuks.country.CountryCatalog;
import com.jabiz.runtime.check.CheckProblem;
import com.jabiz.runtime.check.PlatformCheck;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Locale;

/**
 * Q119r: an account without a language counts, for the criterion {@code language}, as the application's default. The
 * plugin {@code audience/language} cannot read configuration, so it writes {@link AudienceCriteria#FALLBACK_LANGUAGE}; this check (category
 * {@code QUIZBUKS}, at startup and in {@code platformCheck}) reports an error when {@code jabiz.i18n.default-locale}
 * says another language, so that the two never drift apart unseen.
 */
@Component
class AudienceLanguageCheck implements PlatformCheck {

    static final String PROPERTY = "jabiz.i18n.default-locale";

    private final Environment environment;

    AudienceLanguageCheck(Environment environment) {
        this.environment = environment;
    }

    @Override
    public List<CheckProblem> check() {
        return problems(environment.getProperty(PROPERTY));
    }

    /** The language of a tag: {@code en} of {@code en-US}. */
    static String language(String tag) {
        return tag.isBlank() ? AudienceCriteria.FALLBACK_LANGUAGE : Locale.forLanguageTag(tag.strip()).getLanguage();
    }

    static List<CheckProblem> problems(String configured) {
        if (configured == null || language(configured).equals(AudienceCriteria.FALLBACK_LANGUAGE)) {
            return List.of();
        }
        return List.of(CheckProblem.error(CountryCatalog.CATEGORY, PROPERTY, "The default language " + configured
            + " is not AudienceCriteria.FALLBACK_LANGUAGE (" + AudienceCriteria.FALLBACK_LANGUAGE + "), which the "
            + "matching templates count an account without a language as: change both"));
    }
}
