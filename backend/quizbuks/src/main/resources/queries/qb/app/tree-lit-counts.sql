/*---
id: qb.app.tree-lit-counts
description: "Q122d: how many people have lit each node of a knowledge graph in effect that Takers light (the map's \"已有 N 人点亮\"), counted by person; a count under the minimum group k is not given (stats.MinGroup), so that it never tells one person's progress. Only graphs qb.app.tree shows; none for another graph."
entities: [SysParam, QbTree, QbTreeNode, QbTreeLit, QbTreeLitRevocation]
datasets:
  SysParam: urn:jabiz:dataset:now:SysParam
  QbTree: urn:jabiz:dataset:default:QbTree
  QbTreeNode: urn:jabiz:dataset:default:QbTreeNode
  QbTreeLit: urn:jabiz:dataset:default:QbTreeLit
  QbTreeLitRevocation: urn:jabiz:dataset:default:QbTreeLitRevocation
params:
  treeId: { like: QbTree.treeId, required: true, description: The graph }
results:
  nodeId:   { from: QbTreeNode.nodeId }
  litCount: { kind: { type: numeric, precision: 9, scale: 0 } }
list:
  sorts: [nodeId]
  defaultSort: { field: nodeId, asc: true }
  key: [nodeId]
permissions: [qb.play]
---*/
-- The same graphs as qb.app.tree (in effect, Takers light them, the platform's or a Sponsor's) and the same count as
-- qb.sponsor.tree's litCount: a lit record with no revocation (tree.TreeLights), by person, the nodes in effect only,
-- k = greatest(3, qb.stats.min-group or 5). Nodes under k have no row.
WITH g AS (
    SELECT CAST(t.{{QbTree.treeId}} AS text) AS treeId
    FROM {{QbTree}} t
    WHERE CAST(t.{{QbTree.treeId}} AS text) = CAST(:treeId AS text)
      AND t.{{QbTree.status}} = 'ACTIVE' AND t.{{QbTree.subjectKind}} = 'TAKER'
      AND t.{{QbTree.ownerKind}} IN ('PLATFORM', 'SPONSOR') AND t.{{QbTree.currentVersionId}} IS NOT NULL
),
k AS (
    SELECT greatest(3, coalesce(max(CASE WHEN p.{{SysParam.value}} ~ '^[0-9]{1,9}$'
                                         THEN CAST(p.{{SysParam.value}} AS int) END), 5)) AS k
    FROM {{SysParam}} p
    WHERE p.{{SysParam.paramKey}} = 'qb.stats.min-group'
),
lit AS (
    SELECT l.{{QbTreeLit.nodeId}} AS nodeId, count(DISTINCT l.{{QbTreeLit.subjectId}}) AS n
    FROM {{QbTreeLit}} l
    JOIN g ON l.{{QbTreeLit.treeId}} = g.treeId
    WHERE NOT EXISTS (SELECT 1 FROM {{QbTreeLitRevocation}} r
                      WHERE r.{{QbTreeLitRevocation.litId}} = CAST(l.{{QbTreeLit.litId}} AS text))
    GROUP BY l.{{QbTreeLit.nodeId}}
)
SELECT n.{{QbTreeNode.nodeId}} AS nodeId, lit.n AS litCount
FROM g
CROSS JOIN k
JOIN {{QbTreeNode}} n ON n.{{QbTreeNode.treeId}} = g.treeId AND n.{{QbTreeNode.active}}
JOIN lit ON lit.nodeId = n.{{QbTreeNode.nodeId}}
WHERE lit.n >= k.k
