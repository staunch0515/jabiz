/*---
id: qb.app.search-sponsors
description: >-
  Q122a (board ⑫, the tab "Sponsors"): the Sponsors whose published page matches the words searched, by the company,
  the page's headline or its handle; not those the caller blocked; each with how many of its public publications are
  live now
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
  handle:  { from: QbSponsorPage.handle }
  company: { from: QbSponsor.company }
  avatar:  { from: QbSponsor.avatar }
  open:    { kind: { type: numeric, precision: 9, scale: 0 } }
list:
  key: [handle]
  sorts: [open, company]
  defaultSort: { field: open, asc: false }
permissions: [qb.play]
---*/
-- The public datasets hold published pages, approved Sponsors and live public cards only (their fixed scopes), as
-- the Sponsor's page (qb.public.sponsor-page, qb.public.sponsor-page-publications) shows them. The text is found as
-- written, as qb.app.feed finds it: strpos takes it literally, so % _ and \ match themselves. A Sponsor the caller
-- blocked (F-S8, QbBlock kind SPONSOR) is left out, as the feed leaves out its publications. "open" counts the live
-- public publications under the same region rule as the Sponsor's page; who may start one is decided on its page.
SELECT
    p.{{QbSponsorPage.handle}} AS handle,
    sp.{{QbSponsor.company}}   AS company,
    sp.{{QbSponsor.avatar}}    AS avatar,
    (SELECT count(*)
     FROM {{QbPublicationCard}} c
     WHERE c.{{QbPublicationCard.publisherId}} = p.{{QbSponsorPage.userId}}
       AND NOT (CAST(:mainlandChina AS boolean) IS TRUE AND coalesce(c.{{QbPublicationCard.foreignVideo}}, true)
              AND NOT EXISTS (
                  SELECT 1 FROM {{QbRegionException}} rx
                  WHERE (rx.{{QbRegionException.expiresOn}} IS NULL
                         OR rx.{{QbRegionException.expiresOn}} >= CAST(CAST(:at AS timestamptz) AT TIME ZONE 'UTC' AS date))
                    AND ((rx.{{QbRegionException.kind}} = 'PUBLICATION'
                          AND rx.{{QbRegionException.publicationId}} = CAST(c.{{QbPublicationCard.publicationId}} AS text))
                         OR (rx.{{QbRegionException.kind}} = 'SPONSOR'
                             AND rx.{{QbRegionException.sponsorId}} = c.{{QbPublicationCard.publisherId}}))))) AS open
FROM {{QbSponsorPage}} p
JOIN {{QbSponsor}} sp ON sp.{{QbSponsor.userId}} = p.{{QbSponsorPage.userId}}
WHERE (strpos(lower(coalesce(sp.{{QbSponsor.company}}, '')), lower(CAST(:q AS text))) > 0
       OR strpos(lower(coalesce(p.{{QbSponsorPage.headline}}, '')), lower(CAST(:q AS text))) > 0
       OR strpos(p.{{QbSponsorPage.handle}}, lower(CAST(:q AS text))) > 0)
  AND NOT EXISTS (SELECT 1 FROM {{QbBlock}} bl
                  WHERE bl.{{QbBlock.kind}} = 'SPONSOR' AND bl.{{QbBlock.objectId}} = p.{{QbSponsorPage.userId}})
