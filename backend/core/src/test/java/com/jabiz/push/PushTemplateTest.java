package com.jabiz.push;

import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

class PushTemplateTest {

    /** Decision D90: a template pushed only to users who turned it on. */
    @Test
    void aTemplateMayBeOffByDefault() {
        PushTemplate offers = PushTemplate.define("app.offers", t -> t.param("item").entries("app").offByDefault());
        assertThat(offers.offByDefault()).isTrue();
        assertThat(offers.subscribedByDefault()).isFalse();
        assertThat(offers.params()).containsExactly("item");
        assertThat(PushTemplate.define("app.news", t -> t.param("item")).subscribedByDefault()).isTrue();
        // The constructor of before D90: on by default.
        assertThat(new PushTemplate("a.b", List.of(), Set.of()).subscribedByDefault()).isTrue();
    }
}
