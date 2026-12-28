-- F-M16 (the owner, 2026-12-28): credit the platform gives a sponsor is a discount on its fees, not revenue.
--
-- qb_fee_credit_grant.treatment: who bears the lot, recorded when it is granted (the controlled parameter
-- qb.operator.gift.treatment.<source> then). PLATFORM: a discount - granting and expiring it is no expense and no
-- revenue (2190 against the allowance 2195), and the part of a fee it pays is taken out of the revenue and the tax
-- (4125, 2150). OPERATOR, or none (the lots granted before this column): as before F-M16 (the promotion expenses
-- 5140, the fee revenue in full). An ordinary table: a column added.
ALTER TABLE qb_fee_credit_grant ADD COLUMN treatment varchar(10)
    CHECK (treatment IN ('PLATFORM', 'OPERATOR'));

-- qb_fee_payment_version.gift_tax: on a part paid from a lot that is a discount, the consumption tax in it, which the
-- discount takes out of the tax payable (negative on a part given back); the part less this is what it takes out of
-- the revenue. Empty on every other part (cash, a lot that is no discount, what a prepayment sets aside). An
-- append-only table: a column added, nothing changed.
ALTER TABLE qb_fee_payment_version ADD COLUMN gift_tax numeric(19, 0);
