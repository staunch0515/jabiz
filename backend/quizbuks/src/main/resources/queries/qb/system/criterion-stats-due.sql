/*---
id: qb.system.criterion-stats-due
description: "Q119d: the Sponsors who have custom items (the items of the daily job qb.criterion-stats; QB_CRITERION_STATS_REFRESH counts each Sponsor's under their lock)"
entities: [QbSponsorCriterion]
datasets:
  QbSponsorCriterion: urn:jabiz:dataset:default:QbSponsorCriterion
results:
  ownerId: { from: QbSponsorCriterion.ownerId }
list:
  sorts: [ownerId]
  defaultSort: { field: ownerId, asc: true }
  key: [ownerId]
permissions: [qb.audience.system]
---*/
-- A disabled item is counted too: its figures stay on the Sponsor's page while publications use it.
SELECT DISTINCT i.{{QbSponsorCriterion.ownerId}} AS ownerId
FROM {{QbSponsorCriterion}} i
