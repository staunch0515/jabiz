/*---
id: qb.sponsor.platform-achievements
description: "Q119r (board S11, 「有平台的某个成就」): the platform's achievements a publication's condition may name: the official Sponsor's in use (qb.achievement.official-owner; none while it is unset). What the condition's editor offers; QB_PUBLICATION_AUDIENCE_SAVE checks again"
entities: [SysParam, QbAchievement]
datasets:
  SysParam: urn:jabiz:dataset:now:SysParam
  QbAchievement: urn:jabiz:dataset:public:QbAchievement
results:
  achievementId: { from: QbAchievement.achievementId }
  name:          { kind: { type: text } }
list:
  sorts: [achievementId]
  defaultSort: { field: achievementId, asc: true }
  key: [achievementId]
permissions: [qb.publication.write, qb.sponsor.me]
---*/
-- Sponsors only (qb.sponsor.me), as qb.sponsor.condition-achievements: the official Sponsor's achievements are read
-- from the public view, whole. The name is the achievement's names by language (JSON), as there.
WITH official AS (
    SELECT lower(nullif(trim(CAST(p.{{SysParam.value}} AS text)), '')) AS ownerId
    FROM {{SysParam}} p
    WHERE p.{{SysParam.paramKey}} = 'qb.achievement.official-owner'
)
SELECT CAST(a.{{QbAchievement.achievementId}} AS text) AS achievementId,
       CAST(a.{{QbAchievement.name}} AS text) AS name
FROM {{QbAchievement}} a
WHERE a.{{QbAchievement.status}} = 'ACTIVE'
  AND lower(a.{{QbAchievement.ownerId}}) IN (SELECT ownerId FROM official WHERE ownerId IS NOT NULL)
