package com.jabiz.app.it.process;

import com.jabiz.app.it.fixture.ItWideFixtures;
import com.jabiz.app.it.fixture.SqlStatementLog;
import com.jabiz.context.RequestContext;
import com.jabiz.dataset.DatasetDefinition;
import com.jabiz.entity.EntityDefinition;
import com.jabiz.query.EntityQuery;
import com.jabiz.query.QueryPredicate;
import com.jabiz.runtime.DatasetEntityManager;
import com.jabiz.runtime.EntityInstance;
import com.jabiz.runtime.dataset.DatasetRegistry;
import com.jabiz.runtime.entity.EntityDefinitionRegistry;
import com.jabiz.runtime.storage.R2dbcStorageEngine;
import com.jabiz.runtime.test.PostgresIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Reads combined into one statement (16p, T5) whose columns together pass PostgreSQL's limit of 1664 entries in a
 * select list (ROADMAP 17zz38): QuizBuks's statistics job inserted one row per new publication, each referencing a
 * publication of 76 columns, and the reference check read the 24 publications as one statement of 1824 columns, which
 * PostgreSQL refused. The reads are now sent in consecutive groups that each stay within the limit.
 */
@SpringBootTest(properties = "it.sql-log.enabled=true")
class CombinedReadWidthIT extends PostgresIntegrationTest {

    private static final RequestContext ADMIN = new RequestContext("it-writer", null, Locale.ENGLISH, "it-writer",
        Set.of(), Set.of("*"));

    @Autowired
    DatasetEntityManager entities;

    @Autowired
    DatasetRegistry datasets;

    @Autowired
    EntityDefinitionRegistry definitions;

    @Test
    void readsWiderThanOneSelectListAreSentInTwoStatementsAndGiveEveryReadsRows() {
        int perStatement = R2dbcStorageEngine.readsPerStatement(columns());
        // More reads than one statement takes, fewer than two take.
        int count = perStatement + perStatement / 2;
        assertThat(count * columns()).as("columns of all reads").isGreaterThan(R2dbcStorageEngine.MAX_SELECT_LIST);

        List<List<EntityInstance>> combined = readOwners("width", count, 2);

        assertThat(SqlStatementLog.STATEMENTS.stream().filter(sql -> sql.contains("it_wide_row")))
            .as("two statements").hasSize(2);
        assertThat(combined).hasSize(count);
        for (int i = 0; i < count; i++) {
            String owner = "width-" + i;
            assertThat(combined.get(i)).as("read " + i).hasSize(2).allSatisfy(found -> {
                assertThat(found.<String>get("owner")).isEqualTo(owner);
                assertThat(found.<String>get("c400")).isEqualTo(owner + " last");
            });
        }
    }

    @Test
    void readsThatFillOneSelectListAreStillOneStatement() {
        int count = R2dbcStorageEngine.readsPerStatement(columns());

        List<List<EntityInstance>> combined = readOwners("full", count, 1);

        assertThat(SqlStatementLog.STATEMENTS.stream().filter(sql -> sql.contains("it_wide_row")))
            .as("one statement").hasSize(1);
        assertThat(combined).hasSize(count).allSatisfy(found -> assertThat(found).hasSize(1));
    }

    /** The columns one read of the wide entity returns: its fields' (its version is one of them). */
    private int columns() {
        EntityDefinition wide = definitions.getOrThrow(ItWideFixtures.WIDE);
        Set<String> columns = new HashSet<>();
        wide.fields.values().forEach(field -> columns.add(field.physicalColumn().toLowerCase(Locale.ROOT)));
        wide.versionColumn().ifPresent(column -> columns.add(column.toLowerCase(Locale.ROOT)));
        assertThat(columns).hasSize(ItWideFixtures.TEXT_COLUMNS + 3);
        return columns.size();
    }

    /**
     * {@code rows} rows for each of {@code count} owners {@code prefix-<n>}, then read by owner through
     * {@code queryMany}, the statements sent recorded from the read on.
     */
    private List<List<EntityInstance>> readOwners(String prefix, int count, int rows) {
        execute("INSERT INTO it_wide_row (f_id, f_owner, c001, c400) SELECT ? || o || '-' || n, ? || o, 'first',"
            + " ? || o || ' last' FROM generate_series(0, ?) o, generate_series(1, ?) n", prefix + "-", prefix + "-",
            prefix + "-", count - 1, rows);
        DatasetDefinition dataset = datasets.findById(ItWideFixtures.DATASET).orElseThrow();
        EntityDefinition wide = definitions.getOrThrow(ItWideFixtures.WIDE);
        List<DatasetEntityManager.EntityRead> reads = IntStream.range(0, count)
            .mapToObj(i -> new DatasetEntityManager.EntityRead(dataset, wide, EntityQuery.builder()
                .where(new QueryPredicate.Eq("owner", prefix + "-" + i)).build()))
            .toList();
        SqlStatementLog.clear();
        return asRequest(ADMIN, entities.queryMany(reads)).block();
    }
}
