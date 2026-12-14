-- Q125b2: a Sponsor whose cash is open applies to change its most per attempt (the operator's board O2: "set when
-- opened; to change it later, the Sponsor applies again"). The change is reviewed on the same row while cash stays open
-- with the limit in force: change_status is PENDING while the review runs and REJECTED (with the operator's reason)
-- when sent back; proposed_cash_limit is the limit the operator sets for the change, which replaces cash_limit only
-- when the change is approved. requested_cash_limit is what the Sponsor would like (optional, for the operator's
-- reference; board S32b 「想改成每次最多」); the operator decides the limit.
ALTER TABLE qb_sponsor_feature ADD COLUMN change_status varchar(16);
ALTER TABLE qb_sponsor_feature ADD COLUMN proposed_cash_limit numeric(18, 0);
ALTER TABLE qb_sponsor_feature ADD COLUMN requested_cash_limit numeric(18, 0);
-- When the limit in force was set: cash opened with it, or its last change approved (boards S32b, O2b name the day).
-- Rows opened before this migration have none; the pages then name no day.
ALTER TABLE qb_sponsor_feature ADD COLUMN cash_limit_set_at timestamptz;

-- The operators' queue reads the changes in review beside the applications.
CREATE INDEX ix_qb_sponsor_feature_change ON qb_sponsor_feature (change_status, applied_at)
    WHERE change_status IS NOT NULL;
