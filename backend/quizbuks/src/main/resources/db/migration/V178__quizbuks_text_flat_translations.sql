-- The three languages, package 3 (2026-12-15): qb_text (V176) also reads a short text's translations kept without
-- their original, {language: text} beside the text's own column (package 2's names: an operator's, a benefit's, and the
-- copies a prize keeps of its card's translations, content.NameTranslations). The field is then null: the reader's
-- translation, else the original. The other shapes read as before. Java: content.QbTexts; the apps: qb/text.ts.
CREATE OR REPLACE FUNCTION qb_text(translations jsonb, field text, reader text, original text)
    RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
    SELECT coalesce(
        (SELECT x.t FROM (SELECT CASE WHEN field IS NULL
                                           THEN CASE WHEN jsonb_typeof(translations -> reader) = 'string'
                                                     THEN translations ->> reader END
                                      WHEN jsonb_typeof(translations -> reader -> field) = 'object'
                                      THEN translations -> reader -> field ->> 'text'
                                      ELSE translations -> reader ->> field END AS t) x
         WHERE btrim(x.t) <> ''),
        original)
$$;
