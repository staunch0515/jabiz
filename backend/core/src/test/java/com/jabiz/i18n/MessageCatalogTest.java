package com.jabiz.i18n;

import com.jabiz.entity.Violation;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Locale;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class MessageCatalogTest {

    private static final List<Locale> SUPPORTED = List.of(Locale.CHINESE, Locale.JAPANESE, Locale.ENGLISH);

    private final MessageCatalog catalog = new MessageCatalog(
        List.of(MessageCatalog.PLATFORM_BUNDLE, "i18ntest/messages"), SUPPORTED, Locale.ENGLISH,
        MessageCatalogTest.class.getClassLoader());

    @Test
    void sameViolationInThreeLanguages() {
        Violation required = new Violation("title", "REQUIRED", "Field 'title' is required");

        assertThat(catalog.message(required, Locale.ENGLISH)).isEqualTo("Field \"title\" is required.");
        assertThat(catalog.message(required, Locale.JAPANESE)).isEqualTo("項目「title」は必須です。");
        assertThat(catalog.message(required, Locale.SIMPLIFIED_CHINESE)).isEqualTo("字段“title”为必填项。");
    }

    @Test
    void parametersFillPlaceholders() {
        Violation v = new Violation(null, "BATCH_TOO_LARGE", "x", Map.of("size", 4, "limit", 3));
        assertThat(catalog.message(v, Locale.ENGLISH)).isEqualTo("Too many changes at once: 4 (at most 3).");
        assertThat(catalog.message(new Violation(null, "GREETING", "x", Map.of("name", "Ken")), Locale.JAPANESE))
            .isEqualTo("こんにちは、Kenさん");
    }

    /** A parameter naming one of a fixed set is shown in the language; unknown values stay as they are. */
    @Test
    void parameterValuesWithTextsOfTheirOwnAreLocalized() {
        Violation timeout = new Violation(null, PlatformErrorCodes.EXTERNAL_CALL_FAILED, "x",
            Map.of("service", "demo-ai", "kind", "TIMEOUT"));
        assertThat(catalog.message(timeout, Locale.ENGLISH))
            .isEqualTo("The external service demo-ai could not be used (no answer in time); try again later.");
        assertThat(catalog.message(timeout, Locale.JAPANESE)).contains("demo-ai", "時間内に応答がありません")
            .doesNotContain("TIMEOUT");
        assertThat(catalog.message(timeout, Locale.SIMPLIFIED_CHINESE)).contains("未在时限内响应");
        assertThat(catalog.message(new Violation(null, PlatformErrorCodes.EXTERNAL_CALL_FAILED, "x",
            Map.of("service", "demo-ai", "kind", "SOMETHING_NEW")), Locale.ENGLISH)).contains("(SOMETHING_NEW)");
        for (String kind : List.of("REFUSED", "TIMEOUT", "TOO_LARGE", "UNAVAILABLE", "BAD_RESPONSE")) {
            for (Locale locale : SUPPORTED) {
                assertThat(catalog.find(PlatformErrorCodes.EXTERNAL_CALL_FAILED + ".kind." + kind, locale))
                    .as(kind + " " + locale).isPresent();
            }
        }
    }

    /** The platform's Chinese says 你, never 您 (phase 17zz37, as the sign-in pages since 17zz35). */
    @Test
    void platformChineseSaysNi() throws java.io.IOException {
        try (var in = MessageCatalogTest.class.getClassLoader()
            .getResourceAsStream(MessageCatalog.PLATFORM_BUNDLE + "_zh.properties")) {
            assertThat(in).isNotNull();
            String text = new String(in.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
            assertThat(text).contains("你").doesNotContain("您");
        }
        assertThat(catalog.find("PASSWORD_NOT_SET", Locale.SIMPLIFIED_CHINESE)).hasValueSatisfying(
            m -> assertThat(m).startsWith("你的账号"));
    }

    @Test
    void bundlesAreSearchedInOrder() {
        assertThat(catalog.find("REQUIRED", Locale.ENGLISH)).contains("Field \"{field}\" is required.");
    }

    @Test
    void unsupportedLanguageUsesTheDefault() {
        assertThat(catalog.supported(Locale.GERMAN)).isEqualTo(Locale.ENGLISH);
        assertThat(catalog.supported(null)).isEqualTo(Locale.ENGLISH);
        assertThat(catalog.supported(Locale.JAPAN)).isEqualTo(Locale.JAPANESE);
        assertThat(catalog.find("GREETING", Locale.GERMAN)).contains("Hello {name}");
    }

    @Test
    void noFallbackToAnotherLanguageAndCodeAsLastResort() {
        assertThat(catalog.find("ONLY_EN", Locale.JAPANESE)).isEmpty();
        assertThat(catalog.message(new Violation("f", "ONLY_EN", "x"), Locale.JAPANESE)).isEqualTo("ONLY_EN");
        assertThat(catalog.message(new Violation("f", "UNKNOWN_CODE", "x"), Locale.ENGLISH)).isEqualTo("UNKNOWN_CODE");
    }

    @Test
    void missingListsEveryCodeAndLanguageGap() {
        assertThat(catalog.missing(List.of("ONLY_EN", "GREETING", "NOPE", "ONLY_EN")))
            .containsExactly("NOPE [zh]", "NOPE [ja]", "NOPE [en]", "ONLY_EN [zh]", "ONLY_EN [ja]");
    }

    @Test
    void platformBundleCoversEveryPlatformCodeInEveryLanguage() {
        MessageCatalog platform = new MessageCatalog(List.of(MessageCatalog.PLATFORM_BUNDLE), SUPPORTED,
            Locale.ENGLISH, MessageCatalogTest.class.getClassLoader());
        assertThat(platform.missing(PlatformErrorCodes.ALL)).isEmpty();
    }

    @Test
    void invalidConfigurationIsRejected() {
        ClassLoader loader = MessageCatalogTest.class.getClassLoader();
        assertThatThrownBy(() -> new MessageCatalog(List.of(), SUPPORTED, Locale.ENGLISH, loader))
            .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new MessageCatalog(List.of("x"), List.of(), Locale.ENGLISH, loader))
            .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new MessageCatalog(List.of("x"), SUPPORTED, Locale.GERMAN, loader))
            .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("not among");
    }

    /**
     * The JDK caches bundles only softly, so after a GC {@code ResourceBundle.getBundle} reads the jar again; on an
     * event loop that is a blocking read (BlockHound: 500 instead of 400). The catalog reads every bundle once, when it
     * is built, and keeps it.
     */
    @Test
    void lookupsNeverReadBundlesAgainAfterTheJdkCacheIsCleared() {
        CountingLoader loader = new CountingLoader(MessageCatalogTest.class.getClassLoader());
        MessageCatalog counted = new MessageCatalog(List.of(MessageCatalog.PLATFORM_BUNDLE, "i18ntest/messages"),
            SUPPORTED, Locale.ENGLISH, loader);
        lookUpInEveryLanguage(counted);
        assertThat(loader.reads.get()).as("bundles were read from the class loader").isPositive();

        // What a GC does to the JDK's soft cache.
        java.util.ResourceBundle.clearCache(loader);
        loader.reads.set(0);
        lookUpInEveryLanguage(counted);

        assertThat(loader.reads.get()).as("resource reads after the JDK cache was cleared").isZero();
    }

    private static void lookUpInEveryLanguage(MessageCatalog catalog) {
        for (Locale locale : List.of(Locale.CHINESE, Locale.JAPANESE, Locale.ENGLISH, Locale.GERMAN, Locale.US)) {
            assertThat(catalog.find("REQUIRED", locale)).isPresent();
            assertThat(catalog.find("NO_SUCH_CODE", locale)).isEmpty();
            assertThat(catalog.message(new Violation("title", "REQUIRED", "x"), locale)).contains("title");
        }
    }

    /** Counts every resource lookup, i.e. every time a bundle would be read from the class path. */
    private static final class CountingLoader extends ClassLoader {

        final java.util.concurrent.atomic.AtomicInteger reads = new java.util.concurrent.atomic.AtomicInteger();

        CountingLoader(ClassLoader parent) {
            super(parent);
        }

        @Override
        public java.net.URL getResource(String name) {
            reads.incrementAndGet();
            return super.getResource(name);
        }

        @Override
        public java.io.InputStream getResourceAsStream(String name) {
            reads.incrementAndGet();
            return super.getResourceAsStream(name);
        }

        @Override
        protected Class<?> loadClass(String name, boolean resolve) throws ClassNotFoundException {
            if (name.startsWith("jabiz.") || name.startsWith("i18ntest.")) {
                reads.incrementAndGet();
            }
            return super.loadClass(name, resolve);
        }
    }
}
