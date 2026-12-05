/*---
id: qb.sponsor.tree-node-gap
description: "Q119j (S13, the skill page's panel): how many people have lit a node of the caller's own graph and do not hold an achievement (\"59 位中级茶客还差成就「茶园半熟人」\"); a count only, none under the minimum group, none for another's graph"
entities: [SysParam, QbTree, QbTreeLit, QbTreeLitRevocation, QbAchievementAward, QbAchievementAwardRevocation]
datasets:
  SysParam: urn:jabiz:dataset:now:SysParam
  QbTree: urn:jabiz:dataset:sponsor:QbTree
  QbTreeLit: urn:jabiz:dataset:default:QbTreeLit
  QbTreeLitRevocation: urn:jabiz:dataset:default:QbTreeLitRevocation
  QbAchievementAward: urn:jabiz:dataset:default:QbAchievementAward
  QbAchievementAwardRevocation: urn:jabiz:dataset:default:QbAchievementAwardRevocation
params:
  treeId:        { kind: { type: text, maxLength: 36 }, required: true, description: "One of the caller's own graphs (none for another's)" }
  litNode:       { kind: { type: text, maxLength: 36 }, required: true, description: "The node of that graph the people have lit" }
  achievementId: { kind: { type: text, maxLength: 36 }, required: true, description: "The achievement they lack" }
results:
  missing: { kind: { type: numeric, precision: 9, scale: 0 } }
permissions: [qb.sponsor.me]
---*/
-- The sponsor: view of QbTree holds the caller's own graphs only, so another's graph gives no row. Lit: a lit record
-- with no revocation (tree.TreeLights); holding: an award with no revocation (the same as qb.sponsor.achievements'
-- holders). Counted by person; under the minimum group k (stats.MinGroup, as qb.sponsor.tree) the count is not given,
-- so that it never tells one person's progress.
WITH t AS (
    SELECT CAST(t.{{QbTree.treeId}} AS text) AS treeId
    FROM {{QbTree}} t
    WHERE CAST(t.{{QbTree.treeId}} AS text) = CAST(:treeId AS text)
),
k AS (
    SELECT greatest(3, coalesce(max(CASE WHEN p.{{SysParam.value}} ~ '^[0-9]{1,9}$'
                                         THEN CAST(p.{{SysParam.value}} AS int) END), 5)) AS k
    FROM {{SysParam}} p
    WHERE p.{{SysParam.paramKey}} = 'qb.stats.min-group'
),
gap AS (
    SELECT count(DISTINCT (l.{{QbTreeLit.subjectKind}}, l.{{QbTreeLit.subjectId}})) AS n
    FROM {{QbTreeLit}} l
    JOIN t ON l.{{QbTreeLit.treeId}} = t.treeId
    WHERE l.{{QbTreeLit.nodeId}} = CAST(:litNode AS text)
      AND NOT EXISTS (SELECT 1 FROM {{QbTreeLitRevocation}} r
                      WHERE r.{{QbTreeLitRevocation.litId}} = CAST(l.{{QbTreeLit.litId}} AS text))
      AND NOT EXISTS (SELECT 1 FROM {{QbAchievementAward}} w
                      WHERE w.{{QbAchievementAward.achievementId}} = CAST(:achievementId AS text)
                        AND w.{{QbAchievementAward.subjectKind}} = l.{{QbTreeLit.subjectKind}}
                        AND w.{{QbAchievementAward.subjectId}} = l.{{QbTreeLit.subjectId}}
                        AND NOT EXISTS (SELECT 1 FROM {{QbAchievementAwardRevocation}} x
                                        WHERE x.{{QbAchievementAwardRevocation.awardId}}
                                              = CAST(w.{{QbAchievementAward.awardId}} AS text)))
)
SELECT CASE WHEN gap.n >= k.k THEN gap.n END AS missing
FROM t
CROSS JOIN k
CROSS JOIN gap
