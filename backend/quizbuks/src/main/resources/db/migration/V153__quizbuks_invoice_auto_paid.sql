-- Q119f (boards S24, S25): a bill paid by the automatic payment from the platform fee account (QB_FEE_AUTO_PAY) says so
-- ("已付 · 自动", "自动从平台费账户付"). Set when that payment makes the invoice paid; bills paid before this migration
-- read as paid by hand.
ALTER TABLE qb_fee_invoice ADD COLUMN auto_paid boolean NOT NULL DEFAULT false;
