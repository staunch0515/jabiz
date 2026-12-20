-- Where a publication appears (S11q 「在哪里出现」, the requester 2026-12-21; docs/quizbuks/plans/impl/PUB-LINK-ONLY.md):
-- FEED (the home feed, search, the maps and every list, as every publication before) or LINK_ONLY (opened from its QR
-- code or link only, a queue at a shop). The publication's setting is frozen to its card when it goes on.
--
-- The publication's table is append-only and sealed: a column is only added, and the rows before stay as they were
-- (null, read as FEED by publishing.Placement). The card is an ordinary table: every card is FEED until now, and a
-- card written without one (the tests' fixtures) is FEED too; PublicationEditing always writes it.
ALTER TABLE qb_publication_version
    ADD COLUMN placement varchar(10) CHECK (placement IN ('FEED', 'LINK_ONLY'));
ALTER TABLE qb_publication_card
    ADD COLUMN placement varchar(10) NOT NULL DEFAULT 'FEED' CHECK (placement IN ('FEED', 'LINK_ONLY'));
