-- What an issued report or document could see (docs/design/04-temporal-append-only.md section 5.1; decision D104).
-- op_time is when an operation started; its records become visible when it commits. tx_id tells, with the snapshot
-- archived with a run, which operations were committed when it was issued.
--
-- Two statements on purpose: ADD COLUMN with this (volatile) default would rewrite the table and give every existing
-- row the migration's own transaction id. Existing rows keep NULL, which counts as committed long ago.
ALTER TABLE op_process ADD COLUMN tx_id xid8;
ALTER TABLE op_process ALTER COLUMN tx_id SET DEFAULT pg_current_xact_id();

-- Null in runs issued before: they are verified by known_at alone.
ALTER TABLE sys_report_run ADD COLUMN known_snapshot text, ADD COLUMN known_floor bigint;
ALTER TABLE sys_document_run ADD COLUMN known_snapshot text, ADD COLUMN known_floor bigint;
