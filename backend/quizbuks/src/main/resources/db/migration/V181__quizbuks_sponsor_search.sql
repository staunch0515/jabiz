-- The administrators' search for a Sponsor by what is typed (q of qb.admin.sponsors, the sponsor picker;
-- identity.SponsorSearch). The onboarding is temporal: a condition on its mutable company reads every version however
-- it is indexed (docs/design/04 §5.3, decision D29 第 5 条), so the search has an ordinary table of its own, one row per
-- onboarding, written by the onboarding's processes in the same transaction and deleted with the account.
CREATE TABLE qb_sponsor_search (
    user_id       varchar(128) PRIMARY KEY,
    onboarding_id uuid         NOT NULL,
    company       varchar(100) NOT NULL,
    contact_name  varchar(100) NOT NULL,
    review_status varchar(20)  NOT NULL,
    version       bigint       NOT NULL DEFAULT 0
);

-- The rows of the onboardings there are now (their current versions, tombstones left out).
INSERT INTO qb_sponsor_search (user_id, onboarding_id, company, contact_name, review_status, version)
SELECT s.user_id, s.onboarding_id, s.company, s.contact_name, s.review_status, 0
FROM (SELECT DISTINCT ON (onboarding_id) * FROM qb_sponsor_version
      ORDER BY onboarding_id, effect_start_time DESC, version_no DESC) s
WHERE NOT s.is_deleted;

-- "Contains" answered by trigrams. pg_trgm is a trusted extension (PostgreSQL 13+): the database's owner, the
-- application's login, may create it. It goes into public, which every schema can name: an extension is one per
-- database, and the tests each migrate a schema of their own (a schema-local extension would be dropped with the first
-- test's schema). The lock keeps two migrations running at once from both creating it.
SELECT pg_advisory_xact_lock(hashtext('quizbuks.pg_trgm'));
CREATE EXTENSION IF NOT EXISTS pg_trgm SCHEMA public;

-- The table is new and holds one row per Sponsor: built in the migration's transaction (no ${concurrently} needed).
CREATE INDEX qb_sponsor_search_company_trgm_idx ON qb_sponsor_search USING gin (lower(company) public.gin_trgm_ops);
CREATE INDEX qb_sponsor_search_contact_trgm_idx ON qb_sponsor_search
    USING gin (lower(contact_name) public.gin_trgm_ops);