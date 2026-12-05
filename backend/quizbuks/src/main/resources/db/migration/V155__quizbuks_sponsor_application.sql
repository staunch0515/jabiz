-- Q119h (docs/quizbuks/plans/impl/Q119h.md, board S5): the Sponsor application's website and main language, reviewed
-- with the rest of the onboarding (two nullable columns of the temporal table: adding is all an append-only table may
-- take), and the application's draft ("先保存"), one row per person in an ordinary table.
ALTER TABLE qb_sponsor_version ADD COLUMN website varchar(300);
ALTER TABLE qb_sponsor_version ADD COLUMN language varchar(5);

-- The draft: written only by QB_SPONSOR_APPLICATION_DRAFT_SAVE, deleted by QB_SPONSOR_APPLY and with the account
-- (SponsorErasure). None of it is required: a draft may be half done.
CREATE TABLE qb_sponsor_application_draft (
    user_id      varchar(128)  PRIMARY KEY,
    contact_name varchar(100),
    company      varchar(100),
    website      varchar(300),
    language     varchar(5),
    intro        text,
    avatar       uuid,
    saved_at     timestamptz   NOT NULL,
    version      bigint        NOT NULL DEFAULT 0
);
