/*---
id: qb.public.sponsor-page
description: >-
  A sponsor's published page as its link (/s/<handle>) shows it to anybody (Q60a): the headline, the cover, the website
  and the language, with the company, the logo (avatar) and the story (introduction) of the approved onboarding (Q65b);
  none when it is not published
access: public
cacheSeconds: 60
timeoutMs: 2000
entities: [QbSponsorPage, QbSponsor, QbSponsorVerification]
datasets:
  QbSponsorPage: urn:jabiz:dataset:public:QbSponsorPage
  QbSponsor: urn:jabiz:dataset:public:QbSponsor
  QbSponsorVerification: urn:jabiz:dataset:public:QbSponsorVerification
params:
  handle: { like: QbSponsorPage.handle, required: true, description: The page's handle (lowercase) }
  languages: { kind: { type: text, maxLength: 20 }, description: "No longer read (old clients may still send it): the texts and the cover are in the reader's interface language, :__language (the one rule, 2026-12-14)" }
results:
  handle:   { from: QbSponsorPage.handle }
  language: { from: QbSponsorPage.language }
  headline: { from: QbSponsorPage.headline }
  story:    { from: QbSponsor.intro }
  logo:     { from: QbSponsor.avatar }
  cover:    { from: QbSponsorPage.cover }
  website:  { from: QbSponsorPage.website }
  company:  { from: QbSponsor.company }
  languages:       { from: QbSponsorPage.languages }
  displayLanguage: { from: QbSponsorPage.language }
  verifiedDomain:  { from: QbSponsorVerification.domain }
list:
  key: [handle]
---*/
-- The public dataset holds published pages only (its fixed scope), and the join keeps only approved sponsors'. The
-- logo and the story are the onboarding's avatar and introduction (Q65b), under the names of Q60a so that the app's
-- page reads them as before. The handle is stored lowercase: the caller lowercases what was typed.
-- Q73c / package 3: the headline, the introduction and the company in the reader's interface language (dl.lang, the request's :__language) when translated,
-- else as written; displayLanguage is the language shown when the page offers it, else its own.
-- F-M3: verifiedDomain is the domain of the company's verification in effect (the public dataset holds approved ones
-- only, one per Sponsor); none when the company is not verified.
SELECT
    p.{{QbSponsorPage.handle}}   AS handle,
    p.{{QbSponsorPage.language}} AS language,
    qb_text(CAST(p.{{QbSponsorPage.translations}} AS jsonb), 'headline', dl.lang, p.{{QbSponsorPage.headline}}) AS headline,
    qb_text(CAST(sp.{{QbSponsor.introTranslations}} AS jsonb), 'intro', dl.lang, sp.{{QbSponsor.intro}}) AS story,
    sp.{{QbSponsor.avatar}}      AS logo,
    p.{{QbSponsorPage.cover}}    AS cover,
    p.{{QbSponsorPage.website}}  AS website,
    -- The company's name in the visitor's language, else as written (package 2; S33i).
    CASE WHEN sp.{{QbSponsor.companyUntranslated}} IS TRUE THEN sp.{{QbSponsor.company}}
         ELSE qb_text(CAST(sp.{{QbSponsor.companyTranslations}} AS jsonb), 'company', dl.lang,
             sp.{{QbSponsor.company}}) END AS company,
    coalesce(p.{{QbSponsorPage.languages}}, p.{{QbSponsorPage.language}}) AS languages,
    CASE WHEN dl.lang = ANY(string_to_array(coalesce(p.{{QbSponsorPage.languages}}, p.{{QbSponsorPage.language}}), ','))
         THEN dl.lang ELSE p.{{QbSponsorPage.language}} END AS displayLanguage,
    v.{{QbSponsorVerification.domain}} AS verifiedDomain
FROM {{QbSponsorPage}} p
JOIN {{QbSponsor}} sp ON sp.{{QbSponsor.userId}} = p.{{QbSponsorPage.userId}}
LEFT JOIN {{QbSponsorVerification}} v ON v.{{QbSponsorVerification.sponsorId}} = p.{{QbSponsorPage.userId}}
-- The visitor's language (the three languages, package 3): the first asked (a shared link's ?lang=, else the
-- interface's), else the request's (:__language, 17zz61); a link's ?lang= is the interface language of such a request.
CROSS JOIN LATERAL (
    SELECT CAST(:__language AS text) AS lang) dl
WHERE p.{{QbSponsorPage.handle}} = :handle
  AND (CAST(:languages AS text) IS NULL OR CAST(:languages AS text) IS NOT NULL)  -- read by old clients only; the reader's language is :__language
