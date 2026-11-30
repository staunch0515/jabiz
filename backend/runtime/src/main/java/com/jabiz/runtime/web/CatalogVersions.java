package com.jabiz.runtime.web;

import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;

import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.List;

/**
 * Version marks of the catalogs clients keep (decision D85; docs/design/12-frontend.md section 15.2): an
 * {@code ETag} that is the hash of the answer, so a client asks again with {@code If-None-Match} and gets
 * {@code 304 Not Modified} while nothing changed. The answer depends on the caller's permissions and language, so the
 * mark is private and varies by both; clients revalidate every time ({@code no-cache}).
 */
@Component
public class CatalogVersions {

    private final JsonMapper mapper;

    public CatalogVersions(JsonMapper mapper) {
        this.mapper = mapper;
    }

    /** The answer with its mark, or 304 when the request already holds that mark. */
    public <T> ResponseEntity<T> answer(T body, ServerWebExchange exchange) {
        String etag = etag(body);
        ResponseEntity.BodyBuilder builder = ResponseEntity.status(matches(exchange, etag) ? HttpStatus.NOT_MODIFIED
                : HttpStatus.OK)
            .eTag(etag)
            .cacheControl(CacheControl.noCache().cachePrivate())
            .varyBy(HttpHeaders.AUTHORIZATION, HttpHeaders.ACCEPT_LANGUAGE);
        return matches(exchange, etag) ? builder.build() : builder.body(body);
    }

    String etag(Object body) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(mapper.writeValueAsBytes(body));
            return "\"" + HexFormat.of().formatHex(digest, 0, 16) + "\"";
        } catch (JacksonException | NoSuchAlgorithmException e) {
            throw new IllegalStateException("Cannot mark a catalog", e);
        }
    }

    private static boolean matches(ServerWebExchange exchange, String etag) {
        List<String> given = exchange.getRequest().getHeaders().getIfNoneMatch();
        return given.contains(etag) || given.contains("W/" + etag) || given.contains("*");
    }
}
