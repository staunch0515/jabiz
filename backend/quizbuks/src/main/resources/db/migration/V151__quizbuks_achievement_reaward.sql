-- Q118d-2 (docs/quizbuks/plans/impl/Q118d-2.md §2.1, §3): judging now, by an achievement's current rule, everyone who
-- answered its owner's publications ("现在就判断"). The daily job qb.achievement-records-daily does the same within a day;
-- a reaward is the owner asking for it at once. One row a request (RUNNING until no one is left, then DONE); one item a
-- person judged, so that the minute's job qb.achievement-reaward never judges a person twice and picks up where it left.

CREATE TABLE qb_achievement_reaward (
    reaward_id     varchar(36)   PRIMARY KEY,
    achievement_id varchar(36)   NOT NULL REFERENCES qb_achievement (achievement_id),
    owner_id       varchar(128)  NOT NULL,
    rule_revision  numeric(9, 0) NOT NULL,
    status         varchar(10)   NOT NULL CHECK (status IN ('RUNNING', 'DONE')),
    requested_by   varchar(128)  NOT NULL,
    requested_at   timestamptz   NOT NULL,
    finished_at    timestamptz,
    judged         integer,
    awarded        integer,
    version        bigint        NOT NULL,
    CHECK ((status = 'DONE') = (finished_at IS NOT NULL))
);
-- One running reaward an achievement.
CREATE UNIQUE INDEX uk_qb_achievement_reaward_running ON qb_achievement_reaward (achievement_id)
    WHERE status = 'RUNNING';
CREATE INDEX qb_achievement_reaward_achievement_idx ON qb_achievement_reaward (achievement_id, requested_at DESC);
CREATE INDEX qb_achievement_reaward_running_idx ON qb_achievement_reaward (requested_at) WHERE status = 'RUNNING';

CREATE TABLE qb_achievement_reaward_item (
    item_id     varchar(36)  PRIMARY KEY,
    reaward_id  varchar(36)  NOT NULL REFERENCES qb_achievement_reaward (reaward_id),
    subject_id  varchar(128) NOT NULL,
    awarded     boolean      NOT NULL,
    judged_at   timestamptz  NOT NULL,
    version     bigint       NOT NULL,
    CONSTRAINT uk_qb_achievement_reaward_item UNIQUE (reaward_id, subject_id)
);
-- An erased person's items are deleted with their tallies (identity.TakerErasure).
CREATE INDEX qb_achievement_reaward_item_subject_idx ON qb_achievement_reaward_item (subject_id);
