package com.jabiz.quizbuks.audience;

import com.jabiz.quizbuks.audience.AudienceCriterion.Measure;
import com.jabiz.quizbuks.audience.AudienceCriterion.Param;
import com.jabiz.quizbuks.audience.AudienceCriterion.Source;
import com.jabiz.quizbuks.audience.AudienceCriterion.Values;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.stream.StreamSupport;

/**
 * The audience conditions made by a folder of {@code src/main/resources/audience} ({@code audience/README.md}): their
 * definitions, which the build lists in {@code audience/plugins.json}. Adding one is adding a folder; nothing here names
 * one. Read once; an unsound definition stops the application at startup.
 */
public final class AudiencePlugins {

    private static final String LIST = "/audience/plugins.json";

    /**
     * @param key       the key a rule's record and price name it by
     * @param order     its place while headquarters set none
     * @param criterion what a condition of it may say; none for the custom items ({@code custom}): each of them has its
     *                  own criterion, and they are managed and priced as this one
     */
    public record Plugin(String key, int order, Optional<AudienceCriterion> criterion) {}

    /** Every plugin in its own order. */
    public static final List<Plugin> ALL = read();

    /** Every list a condition of a plugin is checked against, by the template that reads it. */
    public static final List<String> VALUE_TEMPLATES = ALL.stream().flatMap(p -> p.criterion().stream())
        .flatMap(c -> c.lists().stream()).map(Values::template).distinct().sorted().toList();

    /** The criterion of a plugin the code itself knows (the city and the postal code, written with the profile). */
    public static AudienceCriterion require(String key) {
        return ALL.stream().filter(plugin -> plugin.key().equals(key)).findFirst()
            .flatMap(Plugin::criterion).orElseThrow(() -> new IllegalStateException("No audience condition " + key));
    }

    private static List<Plugin> read() {
        try (InputStream in = AudiencePlugins.class.getResourceAsStream(LIST)) {
            Objects.requireNonNull(in, LIST + " is made by the build (audience.gradle.kts)");
            List<Plugin> plugins = new ArrayList<>();
            for (JsonNode node : JsonMapper.builder().build().readTree(in)) {
                String key = node.get("key").asString();
                plugins.add(new Plugin(key, node.get("order").asInt(), criterion(key, node)));
            }
            return List.copyOf(plugins);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static Optional<AudienceCriterion> criterion(String key, JsonNode node) {
        String kind = node.get("kind").asString();
        if ("CUSTOM".equals(kind)) {
            return Optional.empty();
        }
        Source source = Source.valueOf(node.get("source").asString());
        boolean multiple = node.path("multiple").asBoolean(false);
        return Optional.of(switch (kind) {
            case "OPTIONS" -> node.has("values") ? AudienceCriterion.listed(key, source, multiple, values(node))
                : node.has("pattern") ? AudienceCriterion.open(key, source, multiple, node.get("pattern").asString())
                : AudienceCriterion.options(key, source, multiple, StreamSupport.stream(
                    node.get("options").spliterator(), false).map(option -> option.get("code").asString()).toList());
            case "RANGE" -> AudienceCriterion.range(key, source, node.get("min").asInt(), node.get("max").asInt(),
                Measure.VALUE);
            case "PARAMS" -> AudienceCriterion.params(key, source, StreamSupport.stream(
                node.get("params").spliterator(), false).map(AudiencePlugins::param).toList());
            default -> throw new IllegalStateException("The audience condition " + key + " is of no kind: " + kind);
        });
    }

    private static Param param(JsonNode node) {
        boolean listed = "VALUE".equals(node.get("type").asString());
        return new Param(node.get("name").asString(), listed ? values(node) : null,
            listed ? null : node.get("min").asInt(), listed ? null : node.get("max").asInt());
    }

    private static Values values(JsonNode node) {
        return new Values(node.get("values").get("template").asString(), node.get("values").get("kind").asString());
    }

    private AudiencePlugins() {}
}
