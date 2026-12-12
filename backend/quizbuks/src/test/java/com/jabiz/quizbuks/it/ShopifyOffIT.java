package com.jabiz.quizbuks.it;

import com.jabiz.runtime.check.CheckProblem;
import com.jabiz.runtime.check.PlatformCheck;
import com.jabiz.runtime.process.ProcessRegistry;
import com.jabiz.runtime.proxy.AppProxies;
import com.jabiz.runtime.security.ExternalTokenProviders;
import com.jabiz.runtime.security.SignInEntries;
import com.jabiz.runtime.test.PostgresIntegrationTest;
import com.jabiz.runtime.web.JabizWebProperties;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationContext;
import org.springframework.core.env.Environment;
import org.springframework.http.MediaType;
import org.springframework.test.web.reactive.server.WebTestClient;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * QuizBuks for Shopify switched off (the requester, 2026-12-13: not part of the first launch; application-shopify.yml),
 * as a jar built without QB_SHOPIFY=on runs, and without any Shopify secret: the application starts with no error of
 * the startup checks, and nothing of Shopify is reachable: no entry "shopify" (so no sign-in or sign-up with a session
 * token), no token provider, no webhooks at /api/inbound/shopify, no app proxy and no storefront process, and neither
 * of its front ends is configured. Its code and tables stay: the other tests run with it on.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.MOCK, properties = {
    "qb.test.shopify-profile=",
    "SHOPIFY_API_KEY=",
    "SHOPIFY_API_SECRET="})
class ShopifyOffIT extends PostgresIntegrationTest {

    @Autowired
    ApplicationContext context;

    @Autowired
    Environment environment;

    private WebTestClient client;

    @BeforeEach
    void client() {
        client = WebTestClient.bindToApplicationContext(context).build();
    }

    @Test
    void theProfileIsNotActiveAndTheStartupChecksHaveNoError() {
        assertThat(environment.getActiveProfiles()).doesNotContain("shopify");
        assertThat(environment.getProperty("quizbuks.shopify.enabled")).isNull();
        List<CheckProblem> errors = context.getBeansOfType(PlatformCheck.class).values().stream()
            .flatMap(check -> check.check().stream())
            .filter(problem -> problem.severity() == CheckProblem.Severity.ERROR).toList();
        assertThat(errors).isEmpty();
    }

    @Test
    void thereIsNoEntryProviderProxyOrPage() {
        assertThat(context.getBean(SignInEntries.class).find("shopify")).isEmpty();
        assertThat(context.getBean(ExternalTokenProviders.class).find("shopify")).isEmpty();
        assertThat(context.getBean(AppProxies.class).find("shopify")).isEmpty();
        ProcessRegistry processes = context.getBean(ProcessRegistry.class);
        for (String process : List.of("QBS_SF_CAMPAIGN", "QBS_SF_START", "QBS_SF_SUBMIT")) {
            assertThat(processes.findLatest(process)).as(process).isEmpty();
        }
        assertThat(context.getBean(JabizWebProperties.class).spa()).extracting(JabizWebProperties.Spa::path)
            .doesNotContain("/shopify", "/shopify-app")
            .containsExactly("/taker", "/sponsor", "/admin", "/operator", "/biz");
        assertThat(environment.getProperty("jabiz.inbound-webhooks.providers.shopify.scheme")).isNull();
    }

    @Test
    void aSessionTokenSignsNobodyInAndWebhooksAndTheStorefrontAreUnknown() {
        client.post().uri("/api/auth/external-token").contentType(MediaType.APPLICATION_JSON)
            .bodyValue(Map.of("token", "x.y.z", "entry", "shopify")).exchange()
            .expectStatus().value(status -> assertThat(status).isBetween(400, 499));
        client.post().uri("/api/inbound/shopify").contentType(MediaType.APPLICATION_JSON)
            .header("X-Shopify-Topic", "app/uninstalled").header("X-Shopify-Shop-Domain", "a.myshopify.com")
            .bodyValue("{}").exchange().expectStatus().isNotFound();
        client.get().uri("/api/proxy/shopify/QBS_SF_CAMPAIGN?shop=a.myshopify.com").exchange()
            .expectStatus().value(status -> assertThat(status).isBetween(400, 499));
    }
}
