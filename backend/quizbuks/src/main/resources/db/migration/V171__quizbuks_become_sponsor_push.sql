-- Q124 (docs/quizbuks/plans/Q124-become-sponsor-push.md, the requester's decision of 2026-12-13): an operator's push
-- code brings people to the official "become a sponsor" quiz; the first pass decides which operator the new sponsor
-- belongs to, on the server, never by the person's choice.

-- An operator's push code (the QR code and /r/<code>): random, one in use per operator at a time; stopping it and
-- making a new one keeps the old row (stopped_at), so a link printed before says it no longer works.
CREATE TABLE qb_operator_push_code (
    code_id     varchar(36)  PRIMARY KEY,
    code        varchar(16)  NOT NULL,
    operator_id varchar(36)  NOT NULL REFERENCES qb_operator (operator_id),
    created_at  timestamptz  NOT NULL,
    created_by  varchar(128) NOT NULL,
    stopped_at  timestamptz,
    stopped_by  varchar(128),
    version     bigint       NOT NULL,
    CONSTRAINT uk_qb_operator_push_code_code UNIQUE (code)
);
CREATE UNIQUE INDEX qb_operator_push_code_in_use ON qb_operator_push_code (operator_id) WHERE stopped_at IS NULL;

-- The gate quiz's attempts (qb.become-sponsor.publication): the push code and trial key it was started with, and its
-- round. A taker who did not pass tries again: the failed attempt is replaced by the next round's (the publication
-- stays one attempt per taker; every other publication's attempts have no round). The attempt that passed is the
-- first pass: it is never replaced, and its push code decides the new Sponsor's operator.
ALTER TABLE qb_attempt ADD COLUMN push_code varchar(16);
ALTER TABLE qb_attempt ADD COLUMN trial_key varchar(64);
ALTER TABLE qb_attempt ADD COLUMN round numeric(5, 0);

-- What the operator tells the sponsors it looks after (board S5b "你的运营商"), in its own words.
ALTER TABLE qb_operator ADD COLUMN intro varchar(1000);
