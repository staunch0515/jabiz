-- One way to take a text in the reader's language (the three languages, package 1, 2026-12-14): the translation
-- into the reader's language when there is one, else the text in its author's original language; never a fixed order
-- of languages. Templates give the reader's language as :__language (the request's, 17zz61). Java: content.QbTexts;
-- the apps: qb/text.ts. Change all three together.

-- A text with its translations: a publication's and a Sponsor's (introduction, page) {language: {field: {text, hash}}},
-- a card's {language: {field: text}}; `original` is the field itself, written in the author's language.
CREATE OR REPLACE FUNCTION qb_text(translations jsonb, field text, reader text, original text)
    RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
    SELECT coalesce(
        (SELECT x.t FROM (SELECT CASE WHEN jsonb_typeof(translations -> reader -> field) = 'object'
                                      THEN translations -> reader -> field ->> 'text'
                                      ELSE translations -> reader ->> field END AS t) x
         WHERE btrim(x.t) <> ''),
        original)
$$;

-- A text in several languages ({language: text}, I18nText): the reader's, else the author's (`author`, the language
-- the owner writes in when it is known), else - the author's language unknown - the first written in the order of
-- the languages' codes.
CREATE OR REPLACE FUNCTION qb_text(texts jsonb, reader text, author text)
    RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
    SELECT CASE WHEN jsonb_typeof(texts) = 'object' THEN coalesce(
        CASE WHEN btrim(texts ->> reader) <> '' THEN texts ->> reader END,
        CASE WHEN btrim(texts ->> author) <> '' THEN texts ->> author END,
        (SELECT e.value FROM jsonb_each_text(texts) e WHERE btrim(e.value) <> '' ORDER BY e.key LIMIT 1)) END
$$;
