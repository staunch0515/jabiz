package com.jabiz.quizbuks;

import org.junit.jupiter.api.Test;
import org.yaml.snakeyaml.Yaml;

import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The switch of QuizBuks for Shopify (application-shopify.yml; the requester, 2026-12-13): application.yml holds
 * nothing of it (no entry, token provider, webhooks, app proxy, storefront rate limits or front end), and the profile's
 * list of front ends is application.yml's with the two Shopify ones added: Spring replaces a list as a whole, so a front
 * end added to one list only would vanish, or come back, with the switch.
 */
class ShopifySwitchTest {

    @SuppressWarnings("unchecked")
    private static Map<String, Object> yaml(String resource) throws IOException {
        try (InputStream in = ShopifySwitchTest.class.getResourceAsStream("/" + resource)) {
            assertThat(in).as(resource).isNotNull();
            return (Map<String, Object>) new Yaml().load(in);
        }
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> at(Map<String, Object> root, String... path) {
        Map<String, Object> node = root;
        for (String key : path) {
            node = (Map<String, Object>) node.getOrDefault(key, Map.of());
        }
        return node;
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> spa(Map<String, Object> root) {
        return (List<Map<String, Object>>) at(root, "jabiz", "web").get("spa");
    }

    @Test
    void applicationYmlHoldsNothingOfShopify() throws IOException {
        Map<String, Object> base = yaml("application.yml");
        assertThat(at(base, "jabiz", "security", "entries")).doesNotContainKey("shopify");
        assertThat(at(base, "jabiz", "security", "external-tokens")).doesNotContainKey("shopify");
        assertThat(at(base, "jabiz", "inbound-webhooks", "providers")).doesNotContainKey("shopify");
        assertThat(at(base, "jabiz", "app-proxies")).doesNotContainKey("shopify");
        assertThat(at(base, "jabiz", "process", "rate-limits").keySet()).noneMatch(key -> key.contains("QBS_"));
        assertThat(spa(base)).extracting(spa -> spa.get("path")).doesNotContain("/shopify", "/shopify-app");
        assertThat(at(base, "quizbuks", "shopify")).doesNotContainKey("enabled");
    }

    @Test
    void theProfileAddsShopifyAndKeepsTheOtherFrontEndsAsTheyAre() throws IOException {
        Map<String, Object> profile = yaml("application-shopify.yml");
        assertThat(at(profile, "quizbuks", "shopify")).containsEntry("enabled", true);
        assertThat(at(profile, "jabiz", "security", "entries")).containsOnlyKeys("shopify");
        assertThat(at(profile, "jabiz", "security", "external-tokens")).containsOnlyKeys("shopify");
        assertThat(at(profile, "jabiz", "inbound-webhooks", "providers")).containsOnlyKeys("shopify");
        assertThat(at(profile, "jabiz", "app-proxies")).containsOnlyKeys("shopify");
        List<Map<String, Object>> withShopify = spa(profile);
        List<Map<String, Object>> others = new ArrayList<>(withShopify);
        others.removeIf(spa -> List.of("/shopify", "/shopify-app").contains(spa.get("path")));
        assertThat(withShopify).hasSize(others.size() + 2);
        assertThat(others).isEqualTo(spa(yaml("application.yml")));
    }
}
