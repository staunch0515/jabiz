-- Q118a2-2 (docs/quizbuks/plans/impl/Q118a2-2.md §1): "holds an achievement" is a lit record of the subject that froze
-- it and has no revocation (tree.TreeLights#held). The templates that read what must be met before answering (feed,
-- publication, inbox, …) ask, for the caller, whether such a record exists; this partial index answers it by subject
-- and achievement. Only an index on the append-only table (no column changed).
--
-- Built without blocking the lighting's writes, as V127, V129 and V132: CONCURRENTLY through the Flyway placeholder
-- named concurrently (empty in the tests), outside a transaction (V145__quizbuks_tree_lit_subject_achievement_idx.sql.conf),
-- with Flyway's session-level lock. A build that failed half way leaves an INVALID index of this name that IF NOT
-- EXISTS keeps: drop it by hand (DROP INDEX CONCURRENTLY qb_tree_lit_version_subject_achievement_idx), run flyway repair and
-- restart; the startup check SCHEMA warns of an INVALID index.
CREATE INDEX ${concurrently} IF NOT EXISTS qb_tree_lit_version_subject_achievement_idx
    ON qb_tree_lit_version (subject_kind, subject_id, achievement_id) WHERE achievement_id IS NOT NULL;
