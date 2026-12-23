package com.jabiz.runtime.operation;

import com.jabiz.query.BoundValue;
import com.jabiz.query.CommitPoint;
import com.jabiz.runtime.storage.StorageAdapterRegistry;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

import java.util.Map;

/**
 * Takes the {@link CommitPoint} of a read that is archived and made again later (decision D104). It is taken before
 * the read, and the read itself is restricted to it: transactions run READ COMMITTED, so operations may commit
 * between the two statements.
 */
@Component
public class CommitPoints {

    /**
     * The snapshot, and the floor: the latest operation this statement sees although the snapshot calls its
     * transaction id unfinished. Within one cluster there is none but the operation's own.
     */
    private static final String TAKE = "SELECT CAST(pg_current_snapshot() AS text) AS snapshot,"
        + " COALESCE((SELECT max(o.process_seq_id) FROM op_process o"
        + " JOIN op_process own ON own.process_seq_id = :operation"
        + " WHERE o.op_time > own.op_time - interval '1 day' AND o.tx_id <> own.tx_id"
        + " AND NOT pg_visible_in_snapshot(o.tx_id, pg_current_snapshot())), 0) AS floor";

    private final StorageAdapterRegistry storages;
    private final String poolRef;

    public CommitPoints(StorageAdapterRegistry storages,
        @Value("${jabiz.storage.default-pool-ref:default}") String poolRef) {
        this.storages = storages;
        this.poolRef = poolRef;
    }

    /** The commit point for a read of the running operation {@code processSeqId}, in its transaction. */
    public Mono<CommitPoint> take(long processSeqId) {
        return storages.getEngine(poolRef).select(TAKE, Map.of("operation", BoundValue.of(processSeqId)))
            .next()
            .map(row -> new CommitPoint((String) row.get("snapshot"), ((Number) row.get("floor")).longValue(),
                processSeqId));
    }

    /** The commit point an archived run was read at, from its stored columns; null for runs issued before D104. */
    public static CommitPoint archived(Object snapshot, Object floor, long processSeqId) {
        return snapshot == null ? null
            : new CommitPoint((String) snapshot, floor == null ? 0 : ((Number) floor).longValue(), processSeqId);
    }
}
