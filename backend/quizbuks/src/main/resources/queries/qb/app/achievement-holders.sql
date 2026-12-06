/*---
id: qb.app.achievement-holders
description: "Q121b (board ②): how many hold an achievement now (Q118d: an award of it, not revoked), the people counted once; the start page's line of the achievement its node grants"
entities: [QbAchievementAward, QbAchievementAwardRevocation]
datasets:
  QbAchievementAward: urn:jabiz:dataset:default:QbAchievementAward
  QbAchievementAwardRevocation: urn:jabiz:dataset:default:QbAchievementAwardRevocation
params:
  achievementId: { like: QbAchievementAward.achievementId, required: true, description: The achievement }
results:
  holders: { kind: { type: numeric, precision: 9, scale: 0 } }
permissions: [qb.play]
---*/
-- Only a count: never who. "Has an achievement" is this one definition (CLAUDE.md, Q118d: tree.TreeLights#held).
SELECT count(DISTINCT (w.{{QbAchievementAward.subjectKind}}, w.{{QbAchievementAward.subjectId}})) AS holders
FROM {{QbAchievementAward}} w
WHERE w.{{QbAchievementAward.achievementId}} = :achievementId
  AND NOT EXISTS (SELECT 1 FROM {{QbAchievementAwardRevocation}} r
                  WHERE r.{{QbAchievementAwardRevocation.awardId}} = CAST(w.{{QbAchievementAward.awardId}} AS text))
