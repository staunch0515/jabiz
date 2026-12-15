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
  options:        { kind: { type: text } }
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
-- Every text in the caller's interface language (:__language, 17zz61), else its author's original (qb_text, V176/V178; the three languages, package 3):
-- the question, the unit and each option's name (options: JSON [{code, name}], the name a text) in the Sponsor's language.
WITH owner AS (
    SELECT coalesce(
        (SELECT pg.{{QbSponsorPage.userId}} FROM {{QbSponsorPage}} pg
         WHERE pg.{{QbSponsorPage.handle}} = lower(CAST(:handle AS text))),
        (SELECT c.{{QbPublicationCard.publisherId}} FROM {{QbPublicationCard}} c
         WHERE c.{{QbPublicationCard.publicationId}} = CAST(:publicationId AS uuid)
           AND c.{{QbPublicationCard.publisherKind}} = 'SPONSOR')) AS id)
SELECT CASE WHEN sp.{{QbSponsor.companyUntranslated}} IS TRUE THEN sp.{{QbSponsor.company}}
            ELSE qb_text(CAST(sp.{{QbSponsor.companyTranslations}} AS jsonb), 'company', CAST(:__language AS text),
                sp.{{QbSponsor.company}}) END AS sponsorCompany,
       sp.{{QbSponsor.avatar}} AS sponsorAvatar,
       (SELECT pg.{{QbSponsorPage.handle}} FROM {{QbSponsorPage}} pg WHERE pg.{{QbSponsorPage.userId}} = o.id)
           AS sponsorHandle,
       i.{{QbSponsorCriterion.criterionKey}} AS criterionKey,
       i.{{QbSponsorCriterion.answerKind}} AS answerKind,
       qb_text(CAST(i.{{QbSponsorCriterion.question}} AS jsonb), CAST(:__language AS text), au.lang) AS question,
       qb_text(CAST(i.{{QbSponsorCriterion.unit}} AS jsonb), CAST(:__language AS text), au.lang) AS unit,
       (SELECT CAST(coalesce(jsonb_agg(CASE WHEN jsonb_typeof(e.value) = 'object'
                                            THEN e.value || jsonb_build_object('name',
                                                qb_text(e.value -> 'name', CAST(:__language AS text), au.lang))
                                            ELSE e.value END ORDER BY e.n), '[]') AS text)
        FROM jsonb_array_elements(CASE WHEN jsonb_typeof(CAST(nullif(btrim(i.{{QbSponsorCriterion.options}}), '') AS jsonb))
                                           = 'array'
                                       THEN CAST(i.{{QbSponsorCriterion.options}} AS jsonb) ELSE '[]' END)
             WITH ORDINALITY AS e(value, n))
           AS options,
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
-- The author's language: the Sponsor's main language, else its page's.
CROSS JOIN LATERAL (
    SELECT coalesce((SELECT CAST(s.{{QbSponsor.language}} AS text) FROM {{QbSponsor}} s
                     WHERE s.{{QbSponsor.userId}} = o.id),
                    (SELECT CAST(pg.{{QbSponsorPage.language}} AS text) FROM {{QbSponsorPage}} pg
                     WHERE pg.{{QbSponsorPage.userId}} = o.id)) AS lang) au
JOIN {{QbSponsorCriterion}} i ON i.{{QbSponsorCriterion.ownerId}} = o.id
LEFT JOIN {{QbSponsor}} sp ON sp.{{QbSponsor.userId}} = o.id AND sp.{{QbSponsor.reviewStatus}} = 'APPROVED'
WHERE i.{{QbSponsorCriterion.status}} = 'ACTIVE'
   OR EXISTS (SELECT 1 FROM {{QbProfileAttribute}} pa
              WHERE pa.{{QbProfileAttribute.criterionKey}} = i.{{QbSponsorCriterion.criterionKey}})
