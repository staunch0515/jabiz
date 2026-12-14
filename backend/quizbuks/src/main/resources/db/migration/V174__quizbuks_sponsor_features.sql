-- Q125 (the requester 2026-12-13): a Sponsor's reward methods and features are opened by an application their operator
-- reviews, no longer by lighting a node. One row per Sponsor and item, written by the QB_SPONSOR_FEATURE_* processes
-- only (the history is the platform's audit): PENDING while the review runs, GRANTED, or REJECTED with the operator's
-- reason (applying again turns the same row PENDING). CARRIED rows are what a Sponsor could use when this went in.
CREATE TABLE qb_sponsor_feature (
    feature_row_id      varchar(36)   PRIMARY KEY,
    user_id             varchar(128)  NOT NULL,
    feature             varchar(24)   NOT NULL,
    status              varchar(16)   NOT NULL,
    source              varchar(16)   NOT NULL,
    note                text,
    rules_read_at       timestamptz,
    applied_at          timestamptz,
    approval_request_id varchar(64),
    cash_limit          numeric(18, 0),
    decided_at          timestamptz,
    reject_reason       text,
    revision            numeric(9, 0) NOT NULL,
    version             bigint        NOT NULL,
    CONSTRAINT uk_qb_sponsor_feature_user UNIQUE (user_id, feature)
);

-- The operators' queue: the pending applications, the longest waiting first.
CREATE INDEX ix_qb_sponsor_feature_status ON qb_sponsor_feature (status, applied_at);

-- The Sponsors whose features are carried over from the gates (decision 3 of 2026-12-13): every Sponsor there is now,
-- once. The daily and minutely job qb.sponsor-feature-carry writes what each could use at that moment as GRANTED rows
-- (source CARRIED) and marks the row DONE with how many it wrote; Sponsors who come later apply.
CREATE TABLE qb_sponsor_feature_carry (
    user_id  varchar(128) PRIMARY KEY,
    status   varchar(8)   NOT NULL,
    carried  numeric(9, 0),
    done_at  timestamptz,
    version  bigint       NOT NULL
);

INSERT INTO qb_sponsor_feature_carry (user_id, status, version)
SELECT DISTINCT s.user_id, 'PENDING', 1
FROM qb_sponsor_version s;
