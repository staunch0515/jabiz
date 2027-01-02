/*---
id: qb.app.audience-questions
description: "What the caller's profile asks for matching: each condition kept as data that is offered, that a publication under way uses, or that the caller answered (to change or clear it)"
entities: [QbAudienceRule, QbPublicationCriterion, QbPublicationCard, QbProfileAttribute]
datasets:
  QbAudienceRule: urn:jabiz:dataset:default:QbAudienceRule
  QbPublicationCriterion: urn:jabiz:dataset:default:QbPublicationCriterion
  QbPublicationCard: urn:jabiz:dataset:default:QbPublicationCard
  QbProfileAttribute: urn:jabiz:dataset:me:QbProfileAttribute
params:
  at: { kind: { type: temporal, role: EVENT_TIME }, required: true, description: The time the page is for }
results:
  ruleKey:    { from: QbAudienceRule.ruleKey }
  definition: { kind: { type: text } }
  sortOrder:  { from: QbAudienceRule.sortOrder }
list:
  sorts: [sortOrder, ruleKey]
  defaultSort: { field: sortOrder, asc: true }
  key: [ruleKey]
permissions: [qb.me]
---*/
WITH
-- @audience:catalog
SELECT
    c.k          AS ruleKey,
    c.definition AS definition,
    c.place      AS sortOrder
FROM catalog c
WHERE CAST(c.definition AS jsonb) ->> 'source' = 'ANSWER'
  AND (c.enabled
       OR EXISTS (SELECT 1 FROM {{QbProfileAttribute}} pa WHERE pa.{{QbProfileAttribute.criterionKey}} = c.k)
       OR EXISTS (SELECT 1 FROM {{QbPublicationCriterion}} pc
                  JOIN {{QbPublicationCard}} pd ON pd.{{QbPublicationCard.publicationId}} = pc.{{QbPublicationCriterion.publicationId}}
                  WHERE pc.{{QbPublicationCriterion.criterionKey}} = c.k AND pd.{{QbPublicationCard.status}} = 'LIVE'
                    AND CAST(:at AS timestamptz) < pd.{{QbPublicationCard.endAt}}))
