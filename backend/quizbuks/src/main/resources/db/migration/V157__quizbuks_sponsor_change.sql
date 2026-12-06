-- Q119k (docs/quizbuks/plans/impl/Q119k.md, board S33): an approved Sponsor's change of name, logo and introduction
-- waits for their operator's review beside the approved values, which Takers keep seeing until it is approved. Nullable
-- columns of the temporal table (adding is all an append-only table may take); none while nothing waits.
ALTER TABLE qb_sponsor_version ADD COLUMN change_company varchar(100);
ALTER TABLE qb_sponsor_version ADD COLUMN change_intro varchar(5000);
ALTER TABLE qb_sponsor_version ADD COLUMN change_intro_translations text;
ALTER TABLE qb_sponsor_version ADD COLUMN change_avatar uuid;
ALTER TABLE qb_sponsor_version ADD COLUMN change_status varchar(20);
ALTER TABLE qb_sponsor_version ADD COLUMN change_request_id varchar(64);
ALTER TABLE qb_sponsor_version ADD COLUMN change_submitted_at timestamptz;
ALTER TABLE qb_sponsor_version ADD COLUMN change_reject_reason varchar(500);
ALTER TABLE qb_sponsor_version ADD COLUMN change_rejected_at timestamptz;

-- The page's social accounts ([{kind, handle}], at most one of each kind) and the cover's description.
ALTER TABLE qb_sponsor_page ADD COLUMN socials text;
ALTER TABLE qb_sponsor_page ADD COLUMN cover_alt varchar(120);
