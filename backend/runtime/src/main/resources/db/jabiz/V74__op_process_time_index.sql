-- The operations of the day before a report was issued (decision D103): issuing and verifying look for the ones that
-- were not committed then. Built without blocking writes; see V66__ledger_account_dimension_index.sql for the
-- placeholder, the lock and what the DO block repairs after a failed build.
DO $$
DECLARE
    builder integer;
BEGIN
    IF EXISTS (SELECT 1 FROM pg_index x
               JOIN pg_class i ON i.oid = x.indexrelid
               WHERE i.relname = 'op_process_op_time_idx'
                 AND i.relnamespace = current_schema()::regnamespace
                 AND NOT x.indisvalid) THEN
        SELECT l.pid INTO builder
        FROM pg_locks l
        JOIN pg_stat_activity a ON a.pid = l.pid
        WHERE l.locktype = 'relation'
          AND l.database = (SELECT oid FROM pg_database WHERE datname = current_database())
          AND l.relation = (current_schema() || '.op_process')::regclass
          AND l.mode = 'ShareUpdateExclusiveLock' AND l.granted
          AND l.pid <> pg_backend_pid()
          AND a.backend_type = 'client backend'
        LIMIT 1;
        IF builder IS NOT NULL THEN
            RAISE EXCEPTION 'The INVALID index op_process_op_time_idx is still being built by '
                'another session, or a session is running VACUUM on the table or building another index (pid %): '
                'wait for it to finish (see pg_stat_activity), or cancel it with '
                'pg_cancel_backend(%), then run flyway repair on jabiz_schema_history and restart '
                '(docs/guide/platform-operations.md section 6)', builder, builder;
        END IF;
        PERFORM set_config('lock_timeout', '${drop_lock_timeout}', true);
        DROP INDEX op_process_op_time_idx;
    END IF;
END
$$;
CREATE INDEX ${concurrently} IF NOT EXISTS op_process_op_time_idx ON op_process (op_time);
