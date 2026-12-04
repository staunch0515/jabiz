-- Q118d (docs/quizbuks/plans/impl/Q118d.md): achievements got from the answers, and one record of every achievement got.
--
-- An achievement may carry a rule on the answers (record_rule, JSON; none for none), versioned by rule_revision: a
-- person whose answers to the owner's publications meet it gets the achievement. Whatever way it is got (a node lit
-- that grants it, or the rule met), it is written once in qb_achievement_award_version (append-only); "holds an
-- achievement" is an award without a revocation (tree.TreeLights#held, and the same fragment in the templates).
-- A revocation of an award carries the subject again, as the lit records' do, so that a start reads both at once.
-- qb_achievement_tally keeps what the rule last counted of a person's answers to an owner (an ordinary table, written
-- again from the answers on every evaluation: what the pages read for "6 / 20").
--
-- No backfill here: an append-only row needs its registry entry and its operation, which only a process writes. The
-- awards of the lit records that froze an achievement before this are written by QB_ACHIEVEMENT_EVALUATE, which the
-- minute's job qb.achievement-records runs for every subject that has such a lit record and no award for it.

ALTER TABLE qb_achievement ADD COLUMN record_rule text;
ALTER TABLE qb_achievement ADD COLUMN rule_revision numeric(9, 0) NOT NULL DEFAULT 0;
-- The owners whose rules the minute's job evaluates.
CREATE INDEX qb_achievement_ruled_idx ON qb_achievement (owner_id) WHERE record_rule IS NOT NULL AND status = 'ACTIVE';

CREATE FUNCTION quizbuks_create_temporal_table(p_table text, p_key text, p_columns text) RETURNS void
    LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE format('CREATE TABLE %I (
        row_id            bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        %I                uuid        NOT NULL REFERENCES entity_registry (entity_id),
        version_no        integer     NOT NULL,
        effect_start_time timestamptz NOT NULL,
        created_time      timestamptz NOT NULL,
        process_seq_id    bigint      NOT NULL REFERENCES op_process (process_seq_id),
        is_deleted        boolean     NOT NULL DEFAULT false,
        %s,
        CONSTRAINT %I UNIQUE (%I, version_no))',
        p_table, p_key, p_columns, p_table || '_uk', p_key);
    EXECUTE format('CREATE INDEX %I ON %I (%I, effect_start_time DESC, version_no DESC)',
        p_table || '_current_idx', p_table, p_key);
    EXECUTE format('CREATE INDEX %I ON %I (process_seq_id)', p_table || '_process_idx', p_table);
    PERFORM jabiz_protect_append_only(p_table::regclass);
END $$;

SELECT quizbuks_create_temporal_table('qb_achievement_award_version', 'award_id', '
    subject_kind   varchar(10)   NOT NULL CHECK (subject_kind IN (''USER'', ''SPONSOR'')),
    subject_id     varchar(128)  NOT NULL,
    achievement_id varchar(36)   NOT NULL,
    owner_id       varchar(128)  NOT NULL,
    awarded_at     timestamptz   NOT NULL,
    source         varchar(10)   NOT NULL CHECK (source IN (''NODE'', ''RECORD'')),
    lit_id         varchar(36),
    rule_revision  numeric(9, 0),
    basis          text,
    CHECK ((source = ''NODE'') = (lit_id IS NOT NULL)),
    CHECK ((source = ''RECORD'') = (rule_revision IS NOT NULL))');
-- Written once (platform D29, writeOnce).
CREATE UNIQUE INDEX qb_achievement_award_version_once_idx ON qb_achievement_award_version (award_id);
-- A person's awards (the start, the feed, the lighting); who holds an achievement; the award of a lit record.
CREATE INDEX qb_achievement_award_version_subject_idx
    ON qb_achievement_award_version (subject_kind, subject_id, achievement_id);
CREATE INDEX qb_achievement_award_version_achievement_idx ON qb_achievement_award_version (achievement_id);
CREATE INDEX qb_achievement_award_version_lit_idx ON qb_achievement_award_version (lit_id) WHERE lit_id IS NOT NULL;

SELECT quizbuks_create_temporal_table('qb_achievement_award_revocation_version', 'revocation_id', '
    award_id       varchar(36)  NOT NULL,
    subject_kind   varchar(10)  NOT NULL CHECK (subject_kind IN (''USER'', ''SPONSOR'')),
    subject_id     varchar(128) NOT NULL,
    lit_id         varchar(36),
    reason         varchar(500) NOT NULL,
    revoked_at     timestamptz  NOT NULL');
CREATE UNIQUE INDEX qb_achievement_award_revocation_version_once_idx
    ON qb_achievement_award_revocation_version (revocation_id);
-- An award is revoked at most once.
CREATE UNIQUE INDEX qb_achievement_award_revocation_version_award_idx
    ON qb_achievement_award_revocation_version (award_id);
CREATE INDEX qb_achievement_award_revocation_version_subject_idx
    ON qb_achievement_award_revocation_version (subject_kind, subject_id);

DROP FUNCTION quizbuks_create_temporal_table(text, text, text);

CREATE TABLE qb_achievement_tally (
    tally_id      varchar(36)    PRIMARY KEY,
    user_id       varchar(128)   NOT NULL,
    owner_id      varchar(128)   NOT NULL,
    -- '' for all the owner's publications; a rule limited to a map or a time has its own row.
    scope_key     varchar(200)   NOT NULL,
    finished      integer        NOT NULL,
    passed        integer        NOT NULL,
    perfect       integer        NOT NULL,
    percent_sum   numeric(14, 4) NOT NULL,
    kudos         numeric(14, 0) NOT NULL,
    counted_at    timestamptz    NOT NULL,
    version       bigint         NOT NULL,
    CONSTRAINT uk_qb_achievement_tally UNIQUE (user_id, owner_id, scope_key)
);
CREATE INDEX qb_achievement_tally_owner_idx ON qb_achievement_tally (owner_id);
