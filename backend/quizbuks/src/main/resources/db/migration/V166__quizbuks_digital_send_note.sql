-- Board S15–17b (QB_DIGITAL_PRIZE_SEND, plan Q33 D-Q33-6): what the sponsor wrote for the taker when they sent a
-- digital prize by hand (附注, at most 200 characters, not a secret). An append-only table gains a column only (D58).
ALTER TABLE qb_digital_prize_version ADD COLUMN send_note varchar(200);
