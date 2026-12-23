package com.jabiz.query;

import java.util.Objects;

/**
 * Which operations were committed when a read was archived (docs/design/04-temporal-append-only.md section 5.1,
 * decision D103). An operation's records carry the time it started and become visible when it commits, so a recorded
 * time alone does not say what a read could see: an operation that started before and committed after it would join
 * the same read made again later. With a commit point such operations are left out, now and later.
 *
 * @param snapshot  the PostgreSQL snapshot ({@code pg_snapshot} as text) taken before the read
 * @param floor     operations up to this number were committed whatever the snapshot says of their transaction ids:
 *                  those of a database restored into another cluster, where the ids start over; 0 for none
 * @param operation the operation the read belongs to: what its own transaction recorded under numbers up to this one
 *                  counts as committed, what it records under later ones does not
 */
public record CommitPoint(String snapshot, long floor, long operation) {
    public CommitPoint {
        Objects.requireNonNull(snapshot, "snapshot must not be null");
    }
}
