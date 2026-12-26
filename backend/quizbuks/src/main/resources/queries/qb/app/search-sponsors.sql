/*---
id: qb.app.search-sponsors
description: >-
  Q122a (board ⑫, the tab "Sponsors"): the approved Sponsors whose company matches the words searched (or, for those
  with a published page, its headline or handle), whether or not they published a page, as long as they have one or
  at least one public publication live now (T3: the name on the cards finds them); not those the caller blocked; each
  with how many of its public publications are live now
entities: [QbRegionException, QbBlock, QbPublicationCard, QbSponsorPage, QbSponsor]
datasets:
  QbRegionException: urn:jabiz:dataset:public:QbRegionException
  QbBlock: urn:jabiz:dataset:me:QbBlock
  QbPublicationCard: urn:jabiz:dataset:public:QbPublicationCard
  QbSponsorPage: urn:jabiz:dataset:public:QbSponsorPage
  QbSponsor: urn:jabiz:dataset:public:QbSponsor
params:
  q:  { kind: { type: text, maxLength: 100 }, required: true, description: "The words searched: Sponsors whose company, page headline or handle contains them (any case)" }
  at: { kind: { type: temporal, role: EVENT_TIME }, required: true, description: "The caller's now, for the region exceptions' last day" }
  mainlandChina: { kind: { type: bool }, description: "F-S11: whether the caller's address is in mainland China, as GET /api/client/region said; publications with a foreign video and no exception are then not counted" }
results:
  sponsorId: { from: QbSponsor.userId }
  handle:  { from: QbSponsorPage.handle }
  company: { from: QbSponsor.company }
  avatar:  { from: QbSponsor.avatar }
  open:    { kind: { type: numeric, precision: 9, scale: 0 } }
list:
  key: [sponsorId]
  sorts: [open, company]
  defaultSort: { field: open, asc: false }
permissions: [qb.play]
---*/
-- The public datasets hold published pages, approved Sponsors and live public cards only (their fixed scopes), as
-- the Sponsor's page (qb.public.sponsor-page, qb.public.sponsor-page-publications) shows them. The text is found as
-- written, as qb.app.feed finds it: strpos takes it literally, so % _ and \ match themselves. A Sponsor the caller
-- blocked (F-S8, QbBlock kind SPONSOR) is left out, as the feed leaves out its publications. "open" counts the live
-- public publications under the same region rule as the Sponsor's page; who may start one is decided on its page.
-- T3 (walk 2026-12-07): the Sponsor is the row, its page optional: a Sponsor without a page is found by the company
-- its cards show, when it has a live public publication (the App then searches its quizzes, having no page to open).
-- Every text in the caller's interface language (:__language, 17zz61), else its author's original (qb_text, V176/V178; the three languages, package 3);
-- the words also find the company and the headline as read.
SELECT * FROM (
SELECT
    sp.{{QbSponsor.userId}}    AS sponsorId,
    p.{{QbSponsorPage.handle}} AS handle,
    CASE WHEN sp.{{QbSponsor.companyUntranslated}} IS TRUE THEN sp.{{QbSponsor.company}}
         ELSE qb_text(CAST(sp.{{QbSponsor.companyTranslations}} AS jsonb), 'company', CAST(:__language AS text),
             sp.{{QbSponsor.company}}) END AS company,
    sp.{{QbSponsor.avatar}}    AS avatar,
    (SELECT count(*)
     FROM {{QbPublicationCard}} c
     WHERE c.{{QbPublicationCard.publisherId}} = sp.{{QbSponsor.userId}}
       -- S11q: a link-only publication is not counted as open to whoever searches.
       AND c.{{QbPublicationCard.placement}} = 'FEED'
       -- Q127: a video publication is not counted: the number is the Sponsor's quizzes in progress, as their page's filter (board ㉑b2).
       AND c.{{QbPublicationCard.kind}} <> 'VIDEO'
       AND NOT (CAST(:mainlandChina AS boolean) IS TRUE AND coalesce(c.{{QbPublicationCard.foreignVideo}}, true)
              AND NOT EXISTS (
                  SELECT 1 FROM {{QbRegionException}} rx
                  WHERE (rx.{{QbRegionException.expiresOn}} IS NULL
                         OR rx.{{QbRegionException.expiresOn}} >= CAST(CAST(:at AS timestamptz) AT TIME ZONE 'UTC' AS date))
                    AND ((rx.{{QbRegionException.kind}} = 'PUBLICATION'
                          AND rx.{{QbRegionException.publicationId}} = CAST(c.{{QbPublicationCard.publicationId}} AS text))
                         OR (rx.{{QbRegionException.kind}} = 'SPONSOR'
                             AND rx.{{QbRegionException.sponsorId}} = c.{{QbPublicationCard.publisherId}}))))) AS open
FROM {{QbSponsor}} sp
LEFT JOIN {{QbSponsorPage}} p ON p.{{QbSponsorPage.userId}} = sp.{{QbSponsor.userId}}
WHERE (strpos(lower(coalesce(sp.{{QbSponsor.company}}, '')), lower(CAST(:q AS text))) > 0
       OR strpos(lower(coalesce(qb_text(CAST(sp.{{QbSponsor.companyTranslations}} AS jsonb), 'company',
                                        CAST(:__language AS text), sp.{{QbSponsor.company}}), '')),
                 lower(CAST(:q AS text))) > 0
       OR strpos(lower(coalesce(p.{{QbSponsorPage.headline}}, '')), lower(CAST(:q AS text))) > 0
       OR strpos(lower(coalesce(qb_text(CAST(p.{{QbSponsorPage.translations}} AS jsonb), 'headline',
                                        CAST(:__language AS text), p.{{QbSponsorPage.headline}}), '')),
                 lower(CAST(:q AS text))) > 0
       OR strpos(coalesce(p.{{QbSponsorPage.handle}}, ''), lower(CAST(:q AS text))) > 0)
  AND NOT EXISTS (SELECT 1 FROM {{QbBlock}} bl
                  WHERE bl.{{QbBlock.kind}} = 'SPONSOR' AND bl.{{QbBlock.objectId}} = sp.{{QbSponsor.userId}})
) found
WHERE found.handle IS NOT NULL OR found.open > 0
