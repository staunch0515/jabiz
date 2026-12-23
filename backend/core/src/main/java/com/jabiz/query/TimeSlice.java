package com.jabiz.query;

import java.time.Instant;
import java.util.Objects;

/**
 * Point of view of a read of temporal entities (docs/design/04-temporal-append-only.md section 5.1): the versions
 * in effect at {@code asOf}, as recorded until {@code knownAt}.
 *
 * @param asOf        business time; the runtime defaults it to the current time of its clock
 * @param knownAt     recording time; null means everything recorded so far
 * @param commitPoint also leaves out operations not committed at this point, for reads that are archived and made
 *                    again (decision D104); null for every other read. Needs {@code knownAt}
 */
public record TimeSlice(Instant asOf, Instant knownAt, CommitPoint commitPoint) {
    public TimeSlice {
        Objects.requireNonNull(asOf, "asOf must not be null");
        if (commitPoint != null) {
            Objects.requireNonNull(knownAt, "A commit point needs knownAt");
        }
    }

    public TimeSlice(Instant asOf, Instant knownAt) {
        this(asOf, knownAt, null);
    }

    public static TimeSlice asOf(Instant asOf) {
        return new TimeSlice(asOf, null);
    }
}
