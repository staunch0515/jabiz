package com.jabiz.quizbuks.it;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * T3 (board ㉟b at the sign-up link, platform 17zz46): the countries anybody may read, so that the welcome step asks
 * where one lives before the account exists. The code and the name only, never the regions; without a token.
 */
class PublicCountriesIT extends QbItSupport {

    @Test
    @SuppressWarnings("unchecked")
    void listsEveryCountryByCodeWithItsNamesAndNothingElse() {
        setup();
        Map<String, Object> page = client.get().uri(b -> b.path("/api/public/queries/qb.public.countries")
                .queryParam("limit", 100).queryParam("offset", 0).build())
            .exchange().expectStatus().isOk().expectBody(MAP).returnResult().getResponseBody();
        List<Map<String, Object>> items = (List<Map<String, Object>>) page.get("items");
        assertThat(items).isNotEmpty().allSatisfy(item -> assertThat(item).containsOnlyKeys("code", "name"));
        // In code order, from the first.
        assertThat(items.get(0).get("code")).isEqualTo("AD");
        Map<String, Object> rest = client.get().uri(b -> b.path("/api/public/queries/qb.public.countries")
                .queryParam("limit", 100).queryParam("offset", 100).build())
            .exchange().expectStatus().isOk().expectBody(MAP).returnResult().getResponseBody();
        List<Map<String, Object>> later = (List<Map<String, Object>>) rest.get("items");
        Map<String, Object> japan = later.stream().filter(item -> "JP".equals(item.get("code"))).findFirst()
            .orElseThrow();
        assertThat((Map<String, Object>) japan.get("name")).containsKeys("en", "zh", "ja");
    }
}
