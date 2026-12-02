/*---
id: qb.sponsor.achievements
description: "Q118a2: the caller's catalog of achievements (a Sponsor's own, through the sponsor: view), the retired ones too; what the map editor offers and the catalog's page shows"
entities: [QbAchievement]
datasets:
  QbAchievement: urn:jabiz:dataset:sponsor:QbAchievement
results:
  achievementId: { from: QbAchievement.achievementId }
  name:          { kind: { type: text } }
  description:   { kind: { type: text } }
  status:        { from: QbAchievement.status }
  revision:      { from: QbAchievement.revision }
  createdAt:     { from: QbAchievement.createdAt }
list:
  sorts: [createdAt]
  defaultSort: { field: createdAt, asc: true }
  key: [achievementId]
permissions: [qb.sponsor.me]
---*/
-- The view holds the caller's own rows only (its scope: ownerId is the caller).
SELECT a.{{QbAchievement.achievementId}} AS achievementId,
       CAST(a.{{QbAchievement.name}} AS text) AS name,
       CAST(a.{{QbAchievement.description}} AS text) AS description,
       a.{{QbAchievement.status}} AS status,
       a.{{QbAchievement.revision}} AS revision,
       a.{{QbAchievement.createdAt}} AS createdAt
FROM {{QbAchievement}} a
