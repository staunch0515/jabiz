/*---
id: qb.system.audience-match
description: Whether the caller meets every matching condition of a publication (Q47); run by the start of an attempt and by what counts a view, an exposure or a referral, when the publication has conditions
entities: [QbPublicationCriterion]
datasets:
  QbPublicationCriterion: urn:jabiz:dataset:default:QbPublicationCriterion
params:
  publicationId: { like: QbPublicationCriterion.publicationId, required: true, description: The publication whose conditions are asked about }
  at:            { kind: { type: temporal, role: EVENT_TIME }, required: true, description: The time decided for }
results:
  matched: { kind: { type: bool } }
permissions: [qb.audience.system]
---*/
-- The caller's own rows only (their views), by the one definition of audience/README.md the feed, the publication's page
-- and the count are built from too.
WITH asked AS (
-- @audience:columns
    FROM {{QbPublicationCriterion}} pc
    WHERE pc.{{QbPublicationCriterion.publicationId}} = CAST(:publicationId AS uuid)
),
-- @audience:rows caller
,
-- @audience:unmet
SELECT NOT EXISTS (SELECT 1 FROM unmet) AS matched
