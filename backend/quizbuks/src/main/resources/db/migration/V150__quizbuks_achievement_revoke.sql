-- Q118d-2 (docs/quizbuks/plans/impl/Q118d-2.md §2.2, §3): revoking a person's achievement by hand, with a second person.
--
-- A revocation of an award now says why it was written (kind): LIT, the lit record that gave the award was revoked
-- (Q118d, tree.TreeRevocations); MANUAL, another member approved a request to revoke the achievement itself
-- (qb_achievement_revoke_request). A MANUAL revocation bars the person from getting the same achievement again
-- (achievement.AchievementBars), so it also carries the achievement. The columns are added, never filled in: the rows
-- written before this are sealed (platform 21 §2.1), and an empty kind reads as LIT (it was the only kind).

ALTER TABLE qb_achievement_award_revocation_version ADD COLUMN kind varchar(10) CHECK (kind IN ('LIT', 'MANUAL'));
ALTER TABLE qb_achievement_award_revocation_version ADD COLUMN achievement_id varchar(36);
ALTER TABLE qb_achievement_award_revocation_version ADD COLUMN request_id varchar(36);
ALTER TABLE qb_achievement_award_revocation_version ADD CONSTRAINT qb_achievement_award_revocation_manual_ck
    CHECK (kind IS DISTINCT FROM 'MANUAL' OR (achievement_id IS NOT NULL AND request_id IS NOT NULL));
-- The bars of a person (every award reads them with the person's awards).
CREATE INDEX qb_achievement_award_revocation_version_bar_idx
    ON qb_achievement_award_revocation_version (subject_kind, subject_id, achievement_id) WHERE kind = 'MANUAL';

-- A request to revoke one award (an ordinary table: its state changes), as qb_tree_lit_revoke_request (V89).
CREATE TABLE qb_achievement_revoke_request (
    request_id          varchar(36)  PRIMARY KEY,
    award_id            varchar(36)  NOT NULL,
    achievement_id      varchar(36)  NOT NULL,
    owner_id            varchar(128) NOT NULL,
    subject_kind        varchar(10)  NOT NULL CHECK (subject_kind IN ('USER', 'SPONSOR')),
    subject_id          varchar(128) NOT NULL,
    operator_id         varchar(36),
    reason              varchar(500) NOT NULL,
    status              varchar(10)  NOT NULL CHECK (status IN ('REVIEW', 'REVOKED', 'REJECTED')),
    requested_by        varchar(128) NOT NULL,
    requested_at        timestamptz  NOT NULL,
    approval_request_id varchar(36),
    decided_at          timestamptz,
    reject_reason       varchar(500),
    version             bigint       NOT NULL
);
CREATE UNIQUE INDEX uk_qb_achievement_revoke_request_open ON qb_achievement_revoke_request (award_id)
    WHERE status = 'REVIEW';
CREATE INDEX qb_achievement_revoke_request_subject_idx ON qb_achievement_revoke_request (subject_kind, subject_id);
CREATE INDEX qb_achievement_revoke_request_achievement_idx ON qb_achievement_revoke_request (achievement_id);
CREATE INDEX qb_achievement_revoke_request_approval_idx ON qb_achievement_revoke_request (approval_request_id)
    WHERE approval_request_id IS NOT NULL;
