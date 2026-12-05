-- A row of 400 columns besides its key, owner and version: a few reads of it combined pass PostgreSQL's limit of 1664
-- entries in one select list (ROADMAP 17zz38; see ItWideFixtures).
DO $$
BEGIN
    EXECUTE 'CREATE TABLE it_wide_row (f_id varchar(64) PRIMARY KEY, f_owner varchar(64), '
        || (SELECT string_agg(format('c%s text', lpad(g::text, 3, '0')), ', ' ORDER BY g) FROM generate_series(1, 400) g)
        || ', f_version bigint NOT NULL DEFAULT 1)';
END
$$;
CREATE INDEX it_wide_row_owner_idx ON it_wide_row (f_owner);
