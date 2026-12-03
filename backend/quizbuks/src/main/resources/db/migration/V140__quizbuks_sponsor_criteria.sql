-- Q119d (docs/quizbuks/plans/Q119-sponsor-pages.md §3.1, plans/impl/Q119d.md): a Sponsor's own questions ("custom
-- items"), which takers answer once for that Sponsor and which serve matching only (who sees and who answers a
-- publication). An item has a key of its own (c- and 32 random hex digits), so that the takers' answers and the publications'
-- conditions keep their rows as they are: the key names the criterion, and audience.AudienceMatch and the three
-- templates that match (qb.app.feed, qb.app.publication, qb.system.audience-count) read any key alike.

-- A key is now up to 40 characters (an item's is 34). Widening a varchar rewrites neither the table nor its indexes.
ALTER TABLE qb_profile_attribute ALTER COLUMN criterion_key TYPE varchar(40);
ALTER TABLE qb_publication_criterion ALTER COLUMN criterion_key TYPE varchar(40);

-- One item of a Sponsor's: the question, how it is answered (one option, several, or a number with a unit and
-- bounds), its options as a JSON list (each a short code o1, o2… never reused, and its name by language: options are
-- only added, never removed, once somebody answered), the breaks its numbers are counted by (a JSON list of
-- numbers), and whether it is offered to new publications. An ordinary table written by the QB_SPONSOR_CRITERION_* processes only.
CREATE TABLE qb_sponsor_criterion (
    item_id       varchar(36)   PRIMARY KEY,
    owner_id      varchar(128)  NOT NULL,
    criterion_key varchar(40)   NOT NULL,
    answer_kind   varchar(8)    NOT NULL,
    question      jsonb         NOT NULL,
    unit          jsonb,
    options       text          NOT NULL,
    min_value     numeric(6, 0),
    max_value     numeric(6, 0),
    breaks        text,
    status        varchar(10)   NOT NULL,
    sort_order    numeric(4, 0) NOT NULL,
    created_at    timestamptz   NOT NULL,
    changed_at    timestamptz   NOT NULL,
    revision      numeric(9, 0) NOT NULL,
    version       bigint        NOT NULL,
    CONSTRAINT uk_qb_sponsor_criterion_key UNIQUE (criterion_key),
    CONSTRAINT qb_sponsor_criterion_kind_check CHECK (answer_kind IN ('SINGLE', 'MULTI', 'NUMBER')),
    CONSTRAINT qb_sponsor_criterion_status_check CHECK (status IN ('ACTIVE', 'DISABLED')),
    CONSTRAINT qb_sponsor_criterion_bounds_check CHECK ((answer_kind = 'NUMBER')
        = (min_value IS NOT NULL AND max_value IS NOT NULL)),
    CHECK (min_value IS NULL OR min_value <= max_value)
);
-- The owner's items, in their order (the processes and the Sponsor's template read them by owner).
CREATE INDEX qb_sponsor_criterion_owner_idx ON qb_sponsor_criterion (owner_id, sort_order);

-- What a Sponsor is shown of an item's answers: the takers who answered it, by option or by range of its breaks,
-- counted once a day (job qb.criterion-stats) so that two reads a moment apart never tell one person's answer; a
-- number under five is not kept (null). Replaced by each count; an ordinary table.
CREATE TABLE qb_sponsor_criterion_stat (
    stat_id    varchar(36)   PRIMARY KEY,
    owner_id   varchar(128)  NOT NULL,
    item_id    varchar(36)   NOT NULL,
    bucket     varchar(16)   NOT NULL,
    takers     numeric(9, 0),
    counted_at timestamptz   NOT NULL,
    version    bigint        NOT NULL,
    CONSTRAINT uk_qb_sponsor_criterion_stat UNIQUE (item_id, bucket)
);
CREATE INDEX qb_sponsor_criterion_stat_owner_idx ON qb_sponsor_criterion_stat (owner_id);
