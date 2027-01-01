-- IP-REGION (the requester 2027-01-02; docs/quizbuks/plans/impl/IP-REGION.md): whether a publication also wants the
-- request's address in its regions, not only the profile's country, to start and to open its digital prize. Frozen to
-- its card when it goes on.
--
-- The publication's table is append-only and sealed: a column is only added, and the rows before stay as they were (null,
-- read as false). The card is an ordinary table: every card until now does not look at the address.
ALTER TABLE qb_publication_version
    ADD COLUMN regions_by_address boolean;
ALTER TABLE qb_publication_card
    ADD COLUMN regions_by_address boolean NOT NULL DEFAULT false;
