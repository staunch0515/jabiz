package com.jabiz.runtime.process;

import com.jabiz.i18n.MessageCatalog;
import jakarta.validation.constraints.NotBlank;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/** {@link ProcessInputLabels}: the names and help of a process's inputs in the request's language (decision D85). */
class ProcessInputLabelsTest {

    record Line(@NotBlank String accountCode, BigDecimal amount) {}

    record Address(String city) {}

    record Post(String reference, List<Line> entries, Address address) {}

    private final MessageCatalog messages = new MessageCatalog(List.of("processlabels/messages"),
        List.of(Locale.CHINESE, Locale.ENGLISH), Locale.ENGLISH, getClass().getClassLoader());

    private final Map<String, Object> schema = ProcessInputSchemas.of(Post.class).schema();

    @Test
    void pathsNameEveryInputParentsFirstWithoutListSegments() {
        assertThat(ProcessInputLabels.paths(schema)).containsExactly("reference", "entries", "entries.accountCode",
            "entries.amount", "address", "address.city");
    }

    @Test
    @SuppressWarnings("unchecked")
    void localizeWritesTitlesAndHintsAndKeepsTheRest() {
        Map<String, Object> zh = ProcessInputLabels.localize(schema, "POST_IT", messages, Locale.CHINESE);
        Map<String, Object> properties = (Map<String, Object>) zh.get("properties");
        Map<String, Object> reference = (Map<String, Object>) properties.get("reference");
        // The shared name, and the process's own help.
        assertThat(reference).containsEntry("title", "参照号").containsEntry("description", "银行流水号")
            .containsEntry("type", "string");
        Map<String, Object> entries = (Map<String, Object>) properties.get("entries");
        assertThat(entries).containsEntry("title", "分录").containsEntry("type", "array");
        Map<String, Object> item = (Map<String, Object>) entries.get("items");
        // The class name of a nested record names a type, not the input.
        assertThat(item).doesNotContainKey("title").containsEntry("required", List.of("accountCode"));
        Map<String, Object> lineProperties = (Map<String, Object>) item.get("properties");
        assertThat((Map<String, Object>) lineProperties.get("amount")).containsEntry("title", "金额");
        assertThat((Map<String, Object>) lineProperties.get("accountCode")).doesNotContainKey("title");
        Map<String, Object> address = (Map<String, Object>) properties.get("address");
        assertThat(address).doesNotContainKey("title");
        assertThat((Map<String, Object>) ((Map<String, Object>) address.get("properties")).get("city"))
            .containsEntry("title", "城市");
        // The root keeps its own keys, and the original schema is untouched.
        assertThat(zh).containsEntry("title", "Post").containsEntry("additionalProperties", false);
        assertThat((Map<String, Object>) ((Map<String, Object>) schema.get("properties")).get("reference"))
            .doesNotContainKey("title");
    }

    @Test
    @SuppressWarnings("unchecked")
    void anotherLanguageHasItsOwnTexts() {
        Map<String, Object> en = ProcessInputLabels.localize(schema, "POST_IT", messages, Locale.ENGLISH);
        Map<String, Object> reference = (Map<String, Object>) ((Map<String, Object>) en.get("properties"))
            .get("reference");
        assertThat(reference).containsEntry("title", "Reference").doesNotContainKey("description");
        assertThat(ProcessInputLabels.description("POST_IT", "Posts it.", messages, Locale.ENGLISH))
            .isEqualTo("Posts it.");
        assertThat(ProcessInputLabels.description("POST_IT", "Posts it.", messages, Locale.CHINESE))
            .isEqualTo("记一笔交易。");
    }

    @Test
    void theProcessesOwnNameComesBeforeTheSharedOne() {
        assertThat(ProcessInputLabels.label("POST_IT", "entries.amount", messages, Locale.CHINESE)).contains("金额");
        assertThat(ProcessInputLabels.label("OTHER", "entries.amount", messages, Locale.CHINESE)).isEmpty();
        assertThat(ProcessInputLabels.label("OTHER", "x.reference", messages, Locale.CHINESE)).contains("参照号");
    }
}
