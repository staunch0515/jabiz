-- Q123e (docs/quizbuks/plans/impl/Q123e.md §1): the prize's name, what the Taker pages show of a prize collected at the
-- Sponsor's place or a digital one ("奖品名 · 值 N 学分"). Written on the draft (a save that leaves it blank takes the
-- first sentence of the prize's description), frozen on the card at going live. Earlier rows have none: the pages fall
-- back to the description's first sentence, as they did before.
ALTER TABLE qb_publication_version ADD COLUMN prize_name varchar(40);
ALTER TABLE qb_publication_card ADD COLUMN prize_name varchar(40);
