-- Q126 (the requester's decisions of 2026-12-13, operations.md §7.67): the official Sponsor's knowledge quizzes that
-- give nothing may be tried again after a fail, like the gate quiz of becoming a Sponsor (Q124, V171): their attempts
-- carry a round too (qb_attempt.round, play.Retakes). A fail that may be retaken tells the Taker only how many
-- questions were right, so it keeps that count and no result (the result names the correct options and the Taker's
-- own dataset returns it). Every finished attempt keeps the count from now on; earlier ones have none.
ALTER TABLE qb_attempt ADD COLUMN right_count numeric(4, 0);
