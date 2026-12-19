package com.jabiz.app.it.file;

import com.jabiz.app.PublicShippingQuote;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;

import java.util.Map;

/**
 * Public reads on do not open the processes anonymous visitors run: they have their own switch (decision D100), and
 * while it is off every request to them is 404, as if they did not exist.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.MOCK, properties = {
    "jabiz.public.enabled=true",
    "jabiz.public.visitor-processes.enabled=false"})
class PublicVisitorProcessOffIT extends FileItSupport {

    @Test
    void visitorProcessesOffAnswer404() {
        client.post().uri("/api/public/processes/" + PublicShippingQuote.NAME).contentType(MediaType.APPLICATION_JSON)
            .bodyValue(Map.of("weightKg", 1, "zone", "asia")).exchange().expectStatus().isNotFound();
        client.get().uri("/api/public/processes/" + PublicShippingQuote.NAME).exchange().expectStatus().isNotFound();
    }
}
