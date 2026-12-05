/*---
id: qb.system.attempt-chain
description: "Q123e (③ \"连锁点亮 N 个 / 往深处走了 N 层\"): the nodes the caller's lighting of a pass went on to light, level by level: level 0 is the node lit by the attempt (its lit record's basis names it, tree.TreeLighting), each next level the nodes whose lighting named a node of the level before (basis.nodes, with the condition's reference to that node in its graph) or the achievement such a node earned (basis.achievements), lit no earlier. Every graph and lighting through achievements count (the requester, 2026-12-04). Each node at its shallowest level; only lit records not revoked. Run by QB_ATTEMPT_RESULT only."
entities: [QbTree, QbTreeNodeDef, QbTreeNodeRef, QbTreeLit, QbTreeLitRevocation]
datasets:
  QbTree: urn:jabiz:dataset:default:QbTree
  QbTreeNodeDef: urn:jabiz:dataset:default:QbTreeNodeDef
  QbTreeNodeRef: urn:jabiz:dataset:default:QbTreeNodeRef
  QbTreeLit: urn:jabiz:dataset:me:QbTreeLit
  QbTreeLitRevocation: urn:jabiz:dataset:me:QbTreeLitRevocation
params:
  attemptId: { kind: { type: text, maxLength: 36 }, required: true, description: The attempt whose pass started the chain }
results:
  treeId:   { from: QbTreeLit.treeId }
  nodeId:   { from: QbTreeLit.nodeId }
  depth:    { kind: { type: numeric, precision: 3, scale: 0 } }
  nodeName: { kind: { type: text } }
  litAt:    { from: QbTreeLit.litAt }
list:
  key: [treeId, nodeId]
permissions: [qb.play.system]
---*/
-- tree.TreeLighting writes {"attemptId": …} for a node lit by a pass and {"nodes": [the nodes just lit, as
-- "<graph>/<node>" (TreeLights.NodeRef#key)], "achievements": [what they earned]} for a node lit because of them:
-- change both together. A bare node id (no graph) counts a parent only when the child's condition names that node of
-- that graph (QbTreeNodeRef.refTreeId, as resolved when the version took effect). The lighting itself stops at qb.tree.max-depth
-- levels; the 64 here only bounds the reading of records that would chain without end.
WITH RECURSIVE lit AS (
    SELECT l.{{QbTreeLit.treeId}} AS treeId, l.{{QbTreeLit.nodeId}} AS nodeId, l.{{QbTreeLit.litAt}} AS litAt,
           CAST(l.{{QbTreeLit.basis}} AS jsonb) AS basis, l.{{QbTreeLit.achievementId}} AS achievementId
    FROM {{QbTreeLit}} l
    WHERE NOT EXISTS (SELECT 1 FROM {{QbTreeLitRevocation}} r
                      WHERE r.{{QbTreeLitRevocation.litId}} = CAST(l.{{QbTreeLit.litId}} AS text))
), chain (treeId, nodeId, litAt, achievementId, depth) AS (
    SELECT lit.treeId, lit.nodeId, lit.litAt, lit.achievementId, 0
    FROM lit
    WHERE lit.basis ->> 'attemptId' = CAST(:attemptId AS text)
    UNION
    SELECT c.treeId, c.nodeId, c.litAt, c.achievementId, p.depth + 1
    FROM chain p
    JOIN lit c ON c.litAt >= p.litAt
              AND NOT (c.treeId = p.treeId AND c.nodeId = p.nodeId)
              AND (c.basis -> 'nodes' @> jsonb_build_array(p.treeId || '/' || p.nodeId)
                   OR (c.basis -> 'nodes' @> jsonb_build_array(p.nodeId)
                    AND EXISTS (SELECT 1 FROM {{QbTreeNodeRef}} r
                                WHERE r.{{QbTreeNodeRef.treeId}} = c.treeId
                                  AND r.{{QbTreeNodeRef.nodeId}} = c.nodeId
                                  AND r.{{QbTreeNodeRef.refTreeId}} = p.treeId
                                  AND r.{{QbTreeNodeRef.refNodeId}} = p.nodeId))
                   OR (p.achievementId IS NOT NULL
                       AND c.basis -> 'achievements' @> jsonb_build_array(p.achievementId)))
    WHERE p.depth < 64
)
SELECT ch.treeId AS treeId, ch.nodeId AS nodeId, CAST(min(ch.depth) AS numeric) AS depth,
       (SELECT CAST(d.{{QbTreeNodeDef.name}} AS text)
        FROM {{QbTree}} t
        JOIN {{QbTreeNodeDef}} d ON d.{{QbTreeNodeDef.versionId}} = t.{{QbTree.currentVersionId}}
        WHERE CAST(t.{{QbTree.treeId}} AS text) = ch.treeId
          AND d.{{QbTreeNodeDef.nodeId}} = ch.nodeId) AS nodeName,
       min(ch.litAt) AS litAt
FROM chain ch
GROUP BY ch.treeId, ch.nodeId
