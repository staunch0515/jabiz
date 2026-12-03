/*---
id: qb.app.sponsor-criteria
description: "Q119d: a Sponsor's custom items the caller may answer (the active ones) or has answered (a disabled one too, shown read-only so the answer can be cleared), named by the Sponsor's page or one of their publications, with the caller's own answers (what the page 'Answer the Sponsor's questions' shows); never the Sponsor's id"
entities: [QbSponsorPage, QbPublicationCard, QbSponsor, QbSponsorCriterion, QbProfileAttribute]
datasets:
  QbSponsorPage: urn:jabiz:dataset:public:QbSponsorPage
  QbPublicationCard: urn:jabiz:dataset:default:QbPublicationCard
  QbSponsor: urn:jabiz:dataset:default:QbSponsor
  QbSponsorCriterion: urn:jabiz:dataset:default:QbSponsorCriterion
  QbProfileAttribute: urn:jabiz:dataset:me:QbProfileAttribute
params:
  handle:        { kind: { type: text, maxLength: 40 }, description: "The Sponsor's page (as in /s/<handle>)" }
  publicationId: { like: QbPublicationCard.publicationId, description: "Or one of the Sponsor's publications" }
results:
  sponsorCompany: { from: QbSponsor.company }
  sponsorAvatar:  { from: QbSponsor.avatar }
  sponsorHandle:  { from: QbSponsorPage.handle }
  criterionKey:   { from: QbSponsorCriterion.criterionKey }
  answerKind:     { from: QbSponsorCriterion.answerKind }
  question:       { kind: { type: text } }
  unit:           { kind: { type: text } }
  options:        { from: QbSponsorCriterion.options }
  minValue:       { from: QbSponsorCriterion.minValue }
  maxValue:       { from: QbSponsorCriterion.maxValue }
  sortOrder:      { from: QbSponsorCriterion.sortOrder }
  status:         { from: QbSponsorCriterion.status }
  myOptions:      { kind: { type: text } }
  myNumber:       { kind: { type: numeric, precision: 6, scale: 0 } }
list:
  sorts: [sortOrder]
  defaultSort: { field: sortOrder, asc: true }
  key: [criterionKey]
permissions: [qb.me]
---*/
-- The Sponsor: the published page of the handle, else the publisher of the publication (a Sponsor's). Their name is
-- an approved onboarding's only (as on the cards). myOptions are the caller's options' codes, comma separated (the
-- view holds the caller's own rows only).
WITH owner AS (
    SELECT coalesce(
        (SELECT pg.{{QbSponsorPage.userId}} FROM {{QbSponsorPage}} pg
         WHERE pg.{{QbSponsorPage.handle}} = lower(CAST(:handle AS text))),
        (SELECT c.{{QbPublicationCard.publisherId}} FROM {{QbPublicationCard}} c
         WHERE c.{{QbPublicationCard.publicationId}} = CAST(:publicationId AS uuid)
           AND c.{{QbPublicationCard.publisherKind}} = 'SPONSOR')) AS id)
SELECT sp.{{QbSponsor.company}} AS sponsorCompany,
       sp.{{QbSponsor.avatar}} AS sponsorAvatar,
       (SELECT pg.{{QbSponsorPage.handle}} FROM {{QbSponsorPage}} pg WHERE pg.{{QbSponsorPage.userId}} = o.id)
           AS sponsorHandle,
       i.{{QbSponsorCriterion.criterionKey}} AS criterionKey,
       i.{{QbSponsorCriterion.answerKind}} AS answerKind,
       CAST(i.{{QbSponsorCriterion.question}} AS text) AS question,
       CAST(i.{{QbSponsorCriterion.unit}} AS text) AS unit,
       i.{{QbSponsorCriterion.options}} AS options,
       i.{{QbSponsorCriterion.minValue}} AS minValue,
       i.{{QbSponsorCriterion.maxValue}} AS maxValue,
       i.{{QbSponsorCriterion.sortOrder}} AS sortOrder,
       i.{{QbSponsorCriterion.status}} AS status,
       (SELECT string_agg(pa.{{QbProfileAttribute.valueCode}}, ',' ORDER BY pa.{{QbProfileAttribute.valueCode}})
        FROM {{QbProfileAttribute}} pa
        WHERE pa.{{QbProfileAttribute.criterionKey}} = i.{{QbSponsorCriterion.criterionKey}}
          AND pa.{{QbProfileAttribute.valueCode}} IS NOT NULL) AS myOptions,
       (SELECT max(pa.{{QbProfileAttribute.valueNumber}})
        FROM {{QbProfileAttribute}} pa
        WHERE pa.{{QbProfileAttribute.criterionKey}} = i.{{QbSponsorCriterion.criterionKey}}) AS myNumber
FROM owner o
JOIN {{QbSponsorCriterion}} i ON i.{{QbSponsorCriterion.ownerId}} = o.id
LEFT JOIN {{QbSponsor}} sp ON sp.{{QbSponsor.userId}} = o.id AND sp.{{QbSponsor.reviewStatus}} = 'APPROVED'
WHERE i.{{QbSponsorCriterion.status}} = 'ACTIVE'
   OR EXISTS (SELECT 1 FROM {{QbProfileAttribute}} pa
              WHERE pa.{{QbProfileAttribute.criterionKey}} = i.{{QbSponsorCriterion.criterionKey}})
