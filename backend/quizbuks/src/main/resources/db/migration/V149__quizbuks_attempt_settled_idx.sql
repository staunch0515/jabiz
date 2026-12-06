-- Q118d (docs/quizbuks/plans/impl/Q118d.md §2.2): the minute's job qb.achievement-records evaluates the people whose
-- answers changed since its last run: an attempt submitted, or its reward paid later (a pending reward). This index
-- finds them by the later of the two times. Only an index (no column changed).
--
-- Built without blocking the answering's writes, as V145: CONCURRENTLY through the Flyway placeholder named
-- concurrently (empty in the tests), outside a transaction (V149__quizbuks_attempt_settled_idx.sql.conf), with Flyway's
-- session-level lock. A build that failed half way leaves an INVALID index of this name that IF NOT EXISTS keeps: drop
-- it by hand (DROP INDEX CONCURRENTLY qb_attempt_settled_idx), run flyway repair and restart; the startup check SCHEMA
-- warns of an INVALID index.
CREATE INDEX ${concurrently} IF NOT EXISTS qb_attempt_settled_idx
    ON qb_attempt ((greatest(submitted_at, reward_paid_at))) WHERE submitted_at IS NOT NULL;
