-- Who runs the site, as the legal texts show it (messaging.SiteOwner; the requester, 2026-12-31): one record, edited in
-- the administration. The published texts keep their blanks (【運営者名】…); their readers get them filled.
CREATE TABLE qb_site_owner_version (
    row_id            bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    owner_id          uuid        NOT NULL REFERENCES entity_registry (entity_id),
    version_no        integer     NOT NULL,
    effect_start_time timestamptz NOT NULL,
    created_time      timestamptz NOT NULL,
    process_seq_id    bigint      NOT NULL REFERENCES op_process (process_seq_id),
    is_deleted        boolean     NOT NULL DEFAULT false,
    owner_key         varchar(20) NOT NULL,
    name              jsonb,
    representative    jsonb,
    address           jsonb,
    phone             varchar(40),
    registration_no   varchar(20),
    CONSTRAINT qb_site_owner_version_uk UNIQUE (owner_id, version_no));
CREATE INDEX qb_site_owner_version_current_idx
    ON qb_site_owner_version (owner_id, effect_start_time DESC, version_no DESC);
CREATE INDEX qb_site_owner_version_process_idx ON qb_site_owner_version (process_seq_id);
SELECT jabiz_protect_append_only('qb_site_owner_version');
CREATE INDEX qb_site_owner_version_key_idx ON qb_site_owner_version (owner_key);

-- A legal text ({language: text}) with the details filled in, each in the text's language or else in Japanese or the
-- first there is. One not given: the name is the product's, a list line that still has a blank is left out.
-- Java: messaging.SiteOwner.fill. Change both together.
CREATE FUNCTION qb_legal_text(body jsonb, name jsonb, representative jsonb, address jsonb, phone text,
    registration_no text)
    RETURNS jsonb LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
    SELECT CASE WHEN jsonb_typeof(body) = 'object' THEN
        (SELECT jsonb_object_agg(e.key, regexp_replace(
            replace(replace(replace(replace(replace(e.value,
                '【運営者名】', coalesce(qb_text(name, e.key, 'ja'), 'QuizBuks')),
                '【代表者名】', coalesce(qb_text(representative, e.key, 'ja'), '【代表者名】')),
                '【住所】', coalesce(qb_text(address, e.key, 'ja'), '【住所】')),
                '【電話番号】', coalesce(NULLIF(btrim(phone), ''), '【電話番号】')),
                '【適格請求書発行事業者登録番号】',
                coalesce(NULLIF(btrim(registration_no), ''), '【適格請求書発行事業者登録番号】')),
            '(^|\n)- [^\n]*【[^】\n]{1,40}】[^\n]*', '', 'g'))
         FROM jsonb_each_text(body) e)
        ELSE body END
$$;
