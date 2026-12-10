-- P25 (sponsor boards S7, S10-S12, S18, S19, S33; taker boards ② ⑱): a publication may be an issue of a series,
-- "一叶一山 · 第 3 期". No series table: a series is the publisher's publications with the same series name, each with
-- its issue number (both or neither). Written on the draft, frozen on the card when it goes on. Earlier rows are in no
-- series. Only columns are added to the append-only table (platform D58).
ALTER TABLE qb_publication_version ADD COLUMN series varchar(40);
ALTER TABLE qb_publication_version ADD COLUMN issue_no numeric(3, 0);
ALTER TABLE qb_publication_card ADD COLUMN series varchar(40);
ALTER TABLE qb_publication_card ADD COLUMN issue_no numeric(3, 0);
