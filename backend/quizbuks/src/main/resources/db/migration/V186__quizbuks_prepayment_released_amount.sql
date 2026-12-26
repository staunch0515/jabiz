-- Q127 package B: what a prepayment gave back when it was released (an ordinary table: a column added). Its
-- "remaining" is 0 from then on, so without this nothing says how much of it was charged and how much went back: a
-- reviewed video publication's audience fee is charged for the days from its start only, and the rest of what its
-- submission froze goes back at its end. Empty on the rows released before this column: not known.
ALTER TABLE qb_prepayment ADD COLUMN released_amount numeric(19, 0) CHECK (released_amount >= 0);
