/*---
id: qb.sponsor.condition-achievements
description: "Q118a2-2: the achievements the conditions of the caller's own graph may name: the caller's own in use and the official Sponsor's in use (qb.achievement.official-owner; none while it is unset). What the editor offers; the draft save's rules (tree.TreeProcesses) check again. No rows for a graph not the caller's"
entities: [SysParam, QbTree, QbAchievement]
datasets:
  SysParam: urn:jabiz:dataset:now:SysParam
  QbTree: urn:jabiz:dataset:sponsor:QbTree
  QbAchievement: urn:jabiz:dataset:public:QbAchievement
params:
  treeId: { like: QbTree.treeId, required: true, description: The caller's graph }
results:
  achievementId: { from: QbAchievement.achievementId }
  ownerId:       { from: QbAchievement.ownerId }
  name:          { kind: { type: text } }
  official:      { kind: { type: bool } }
list:
  sorts: [achievementId]
  defaultSort: { field: achievementId, asc: true }
  key: [achievementId]
permissions: [qb.tree.edit, qb.sponsor.me]
---*/
-- Sponsors only (qb.sponsor.me): the official Sponsor's achievements are read from the public view, whole, which
-- the operators' entry scope (D64) does not limit; an operator's graphs are never a Sponsor's, so they need none of it.
-- The sponsor: view holds the caller's own graphs only, so a graph of someone else gives no rows. The owners are the
-- graph's (its owner: the caller) and the official Sponsor named by the parameter, the same as TreeProcesses'
-- achievementOwners for a Sponsor's graph; only achievements in use are offered (a condition keeps a retired one it
-- had, which the editor shows from the draft).
WITH g AS (
    SELECT t.{{QbTree.ownerId}} AS ownerId
    FROM {{QbTree}} t
    WHERE CAST(t.{{QbTree.treeId}} AS text) = CAST(:treeId AS text)
      AND t.{{QbTree.ownerKind}} = 'SPONSOR' AND t.{{QbTree.status}} = 'ACTIVE'
),
official AS (
    SELECT lower(nullif(trim(CAST(p.{{SysParam.value}} AS text)), '')) AS ownerId
    FROM {{SysParam}} p
    WHERE p.{{SysParam.paramKey}} = 'qb.achievement.official-owner'
)
SELECT CAST(a.{{QbAchievement.achievementId}} AS text) AS achievementId,
       a.{{QbAchievement.ownerId}} AS ownerId,
       CAST(a.{{QbAchievement.name}} AS text) AS name,
       EXISTS (SELECT 1 FROM official o WHERE o.ownerId = lower(a.{{QbAchievement.ownerId}})) AS official
FROM {{QbAchievement}} a
WHERE a.{{QbAchievement.status}} = 'ACTIVE'
  AND EXISTS (SELECT 1 FROM g)
  AND (a.{{QbAchievement.ownerId}} IN (SELECT ownerId FROM g)
       OR lower(a.{{QbAchievement.ownerId}}) IN (SELECT ownerId FROM official WHERE ownerId IS NOT NULL))
