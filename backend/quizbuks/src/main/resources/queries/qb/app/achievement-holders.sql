/*---
id: qb.app.achievement-holders
description: "Q121b (board ②): how many hold an achievement now (Q118a2: a lit record carrying it, not revoked), the people counted once; the start page's line of the achievement its node grants"
entities: [QbTreeLit, QbTreeLitRevocation]
datasets:
  QbTreeLit: urn:jabiz:dataset:default:QbTreeLit
  QbTreeLitRevocation: urn:jabiz:dataset:default:QbTreeLitRevocation
params:
  achievementId: { like: QbTreeLit.achievementId, required: true, description: The achievement }
results:
  holders: { kind: { type: numeric, precision: 9, scale: 0 } }
permissions: [qb.play]
---*/
-- Only a count: never who. "Has an achievement" is this one definition (CLAUDE.md, Q118a2).
SELECT count(DISTINCT (l.{{QbTreeLit.subjectKind}}, l.{{QbTreeLit.subjectId}})) AS holders
FROM {{QbTreeLit}} l
WHERE l.{{QbTreeLit.achievementId}} = :achievementId
  AND NOT EXISTS (SELECT 1 FROM {{QbTreeLitRevocation}} r
                  WHERE r.{{QbTreeLitRevocation.litId}} = CAST(l.{{QbTreeLit.litId}} AS text))
