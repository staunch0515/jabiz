-- Q121e (board ㉝ SetStaff): the short code a taker gives a Sponsor to be named to their staff (ST-8K2F-4Q), in place
-- of their user id. One per person, made the first time they ask for it (QB_STAFF_CODE_GET); an ordinary table
-- written by that process only, deleted with the account.

CREATE TABLE qb_staff_code (
    staff_code_id varchar(36)  PRIMARY KEY,
    user_id       varchar(128) NOT NULL,
    code          varchar(6)   NOT NULL,
    created_at    timestamptz  NOT NULL,
    version       bigint       NOT NULL,
    CONSTRAINT uk_qb_staff_code_user UNIQUE (user_id),
    CONSTRAINT uk_qb_staff_code_code UNIQUE (code)
);
