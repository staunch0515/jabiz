-- Q115 (docs/quizbuks/plans/Q114-taker-ui-review.md, section Q115): the card's covers become file fields (policy
-- qb.content.image), so that the public card's whitelist makes a live public publication's cover readable anonymously
-- (platform decision D17). The card is an ordinary table (not append-only); its values were the files' keys as text,
-- written only from file ids (PublicationEditing.cardCover, PublicationCovers.card). No foreign key, as every file field.
ALTER TABLE qb_publication_card
    ALTER COLUMN cover TYPE uuid USING CAST(NULLIF(cover, '') AS uuid),
    ALTER COLUMN cover_ja TYPE uuid USING CAST(NULLIF(cover_ja, '') AS uuid),
    ALTER COLUMN cover_zh TYPE uuid USING CAST(NULLIF(cover_zh, '') AS uuid),
    ALTER COLUMN cover_en TYPE uuid USING CAST(NULLIF(cover_en, '') AS uuid);
-- The platform finds a file's references column by column (deleting files, sweeping orphans, the public decision).
CREATE INDEX qb_publication_card_cover_idx ON qb_publication_card (cover);
CREATE INDEX qb_publication_card_cover_ja_idx ON qb_publication_card (cover_ja);
CREATE INDEX qb_publication_card_cover_zh_idx ON qb_publication_card (cover_zh);
CREATE INDEX qb_publication_card_cover_en_idx ON qb_publication_card (cover_en);
