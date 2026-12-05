/*---
id: qb.system.achievement-reaward-counts
description: "Q118d-2: how many people a reaward judged, and how many got the achievement by it (QB_ACHIEVEMENT_REAWARD_ITEM, when it is done)"
entities: [QbAchievementReawardItem]
datasets:
  QbAchievementReawardItem: urn:jabiz:dataset:default:QbAchievementReawardItem
params:
  reawardId: { like: QbAchievementReawardItem.reawardId, required: true, description: The reaward }
results:
  judged:  { kind: { type: numeric, precision: 9, scale: 0 } }
  awarded: { kind: { type: numeric, precision: 9, scale: 0 } }
list:
  sorts: [judged]
  defaultSort: { field: judged, asc: true }
  key: [judged]
permissions: [qb.tree.system]
---*/
SELECT CAST(count(*) AS numeric) AS judged,
       CAST(count(*) FILTER (WHERE i.{{QbAchievementReawardItem.awarded}}) AS numeric) AS awarded
FROM {{QbAchievementReawardItem}} i
WHERE i.{{QbAchievementReawardItem.reawardId}} = :reawardId
