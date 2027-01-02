-- The language of the account: its mail language, else the application's default (jabiz.i18n.default-locale,
-- AudienceCatalog.FALLBACK_LANGUAGE).
SELECT CAST(au.{{SecUser.userId}} AS text) AS taker,
       lower(split_part(replace(coalesce(nullif(trim(au.{{SecUser.locale}}), ''), 'en'), '_', '-'), '-', 1)) AS code
FROM {{SecUser}} au
