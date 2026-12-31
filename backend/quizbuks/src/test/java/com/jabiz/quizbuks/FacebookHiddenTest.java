package com.jabiz.quizbuks;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.context.properties.bind.Bindable;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.context.annotation.Configuration;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Facebook hidden on a server (deploy/quizbuks/infra/setup-app.sh facebook off): its list of providers, given as
 * SPRING_APPLICATION_JSON, takes the place of the active profile's whole list, with the clients still taken from the
 * environment. Only the settings are read; nothing of the application starts.
 */
class FacebookHiddenTest {

    @Configuration
    static class Nothing { }

    @ParameterizedTest
    @CsvSource({"social,google line", "apple,google apple line"})
    void theOtherProvidersStay(String profile, String expected) {
        JsonNode list = JsonMapper.shared()
            .readTree(Path.of("../../deploy/quizbuks/infra/sign-in-without-facebook.json").toFile()).get(profile);
        String[] variables = Stream.of("JABIZ_OIDC_GOOGLE_CLIENT_ID", "JABIZ_OIDC_GOOGLE_CLIENT_SECRET",
            "JABIZ_OIDC_LINE_CLIENT_ID", "JABIZ_OIDC_LINE_CLIENT_SECRET", "JABIZ_OIDC_APPLE_CLIENT_ID",
            "JABIZ_OIDC_APPLE_TEAM_ID", "JABIZ_OIDC_APPLE_KEY_ID", "JABIZ_OIDC_APPLE_PRIVATE_KEY",
            "QB_OIDC_APPLE_FORM_POST", "QB_OIDC_REDIRECT_APP", "QB_OIDC_REDIRECT_SPONSOR")
            .map(name -> name + "=the-" + name).toArray(String[]::new);
        try (var context = new SpringApplicationBuilder(Nothing.class).web(WebApplicationType.NONE).profiles(profile)
            .properties(variables).run("--spring.application.json="
                + "{\"jabiz\":{\"security\":{\"oidc\":{\"providers\":" + list + "}}}}")) {
            List<Map<String, Object>> providers = Binder.get(context.getEnvironment())
                .bind("jabiz.security.oidc.providers", Bindable.listOf(Map.class)).get().stream()
                .map(provider -> (Map<String, Object>) provider).toList();
            assertThat(providers).extracting(provider -> provider.get("id")).containsExactly((Object[]) expected.split(" "));
            assertThat(providers.get(0)).containsEntry("client-id", "the-JABIZ_OIDC_GOOGLE_CLIENT_ID");
        }
    }
}
