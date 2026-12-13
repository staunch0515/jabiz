-- Q124: the operator's "招募发起方" page (board O1, qb.operator.recruit) reads the gate quiz's attempts by the push
-- codes they were started with. Only those attempts have a code, so the partial index stays small; built without
-- blocking the answers' writes (${concurrently}, outside a transaction, V172__quizbuks_attempt_push_code_idx.sql.conf,
-- as V127). A build that failed half way leaves an INVALID index that IF NOT EXISTS keeps: drop it by hand
-- (DROP INDEX CONCURRENTLY qb_attempt_push_code_idx), run flyway repair and restart.
CREATE INDEX ${concurrently} IF NOT EXISTS qb_attempt_push_code_idx ON qb_attempt (push_code, submitted_at DESC)
    WHERE push_code IS NOT NULL;
