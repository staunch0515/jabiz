package com.jabiz.app.it.fixture;

import com.jabiz.dataset.DatasetDefinition;
import com.jabiz.entity.BaseEntityDefinitions;
import com.jabiz.entity.EntityDefinition;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * A wide entity, 400 text columns besides its key, owner and version (table {@code it_wide_row}): a few reads of it
 * combined into one statement pass PostgreSQL's limit of 1664 entries in a select list (ROADMAP 17zz38).
 */
public final class ItWideFixtures extends BaseEntityDefinitions {

    public static final String WIDE = "ItWide";
    public static final String DATASET = "urn:jabiz:dataset:it:ItWide";

    /** The text columns {@code c001} … {@code c400}. */
    public static final int TEXT_COLUMNS = 400;

    public static final EntityDefinition ENTITY = EntityDefinition.define(WIDE, eb -> {
        eb.physicalTable("it_wide_row");
        eb.primaryKey("wideId");
        eb.field("wideId", semanticIdentity("f_id", "urn:jabiz:entity:it:wide"));
        eb.field("owner", f -> f.physicalColumn("f_owner").asText(64));
        for (int i = 1; i <= TEXT_COLUMNS; i++) {
            String column = String.format("c%03d", i);
            eb.field(column, f -> f.physicalColumn(column).asText(100));
        }
        eb.field("rowVersion", rowVersion("f_version"));
    });

    private ItWideFixtures() {}

    @Configuration
    static class Beans {

        @Bean
        EntityDefinition itWideEntity() {
            return ENTITY;
        }

        @Bean
        DatasetDefinition itWideDataset(@Value("${jabiz.storage.default-pool-ref:default}") String pool) {
            return DatasetDefinition.define(DATASET, d -> d
                .targetEntityType(WIDE)
                .asDefault()
                .permissions("it.read", "it.write")
                .storage(s -> s.connectionPoolRef(pool)));
        }
    }
}
