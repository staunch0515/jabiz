package com.jabiz.quizbuks.audience;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class AudienceLanguageCheckTest {

    @Test
    void theDefaultLanguageMustBeTheTemplatesFallback() {
        assertThat(AudienceLanguageCheck.problems(null)).isEmpty();
        assertThat(AudienceLanguageCheck.problems("en")).isEmpty();
        assertThat(AudienceLanguageCheck.problems("en-US")).isEmpty();
        assertThat(AudienceLanguageCheck.problems("zh")).hasSize(1);
    }
}
