/*---
id: qb.app.achievements-near
description: "Q123b (board ⑲ 快得到的): achievements the caller is closest to, at most three: the nodes in effect that grant an achievement the caller does not hold, in the graphs of the caller's \"my graphs\" (qb.app.trees), with how many of the outermost items of the node's condition hold (done) of how many it needs (all: every item of an \"all\", n of an \"at least n\"; an \"any\" is not listed). An inner group counts as not holding. Only some and not all done; the page asks for the first three by ratio."
entities: [QbTree, QbTreeVersion, QbTreeNode, QbTreeNodeDef, QbTreeNodeRef, QbTreeLit, QbTreeLitRevocation, QbAttempt, QbPublicationCard, QbAchievement, QbSponsor]
datasets:
  QbTree: urn:jabiz:dataset:default:QbTree
  QbTreeVersion: urn:jabiz:dataset:default:QbTreeVersion
  QbTreeNode: urn:jabiz:dataset:default:QbTreeNode
  QbTreeNodeDef: urn:jabiz:dataset:default:QbTreeNodeDef
  QbTreeNodeRef: urn:jabiz:dataset:default:QbTreeNodeRef
  QbTreeLit: urn:jabiz:dataset:me:QbTreeLit
  QbTreeLitRevocation: urn:jabiz:dataset:me:QbTreeLitRevocation
  QbAttempt: urn:jabiz:dataset:taker:QbAttempt
  QbPublicationCard: urn:jabiz:dataset:default:QbPublicationCard
  QbAchievement: urn:jabiz:dataset:default:QbAchievement
  QbSponsor: urn:jabiz:dataset:default:QbSponsor
results:
  achievementId: { from: QbTreeNode.achievementId }
  name:          { kind: { type: text } }
  description:   { kind: { type: text } }
  issuerName:    { kind: { type: text, maxLength: 200 } }
  treeId:        { from: QbTreeNode.treeId }
  treeName:      { kind: { type: text } }
  nodeId:        { from: QbTreeNode.nodeId }
  nodeName:      { kind: { type: text } }
  done:          { kind: { type: numeric, precision: 5, scale: 0 } }
  needed:        { kind: { type: numeric, precision: 5, scale: 0 } }
  ratio:         { kind: { type: numeric, precision: 7, scale: 4 } }
list:
  sorts: [ratio]
  defaultSort: { field: ratio, asc: false }
  key: [treeId, nodeId]
permissions: [qb.play]
---*/
-- The graphs are qb.app.trees's (the platform's, and a Sponsor's the caller has lit a node of or answered a publication
-- bound to). Lit and held are tree.TreeLights's (a lit record with no revocation; an achievement held through one); a
-- node item is lit by its graph and node together, the graph as the version in effect resolved it (QbTreeNodeRef). A
-- pass is a passed attempt of a publication bound to the node (no Sponsors' challenge). The condition's JSON is
-- tree.TreeCondition's.
WITH mine AS (
    SELECT l.{{QbTreeLit.treeId}} AS treeId FROM {{QbTreeLit}} l
    UNION
    SELECT c.{{QbPublicationCard.treeId}} FROM {{QbAttempt}} a
    JOIN {{QbPublicationCard}} c ON c.{{QbPublicationCard.publicationId}} = a.{{QbAttempt.publicationId}}
    WHERE c.{{QbPublicationCard.treeId}} IS NOT NULL
),
lit AS (
    SELECT l.{{QbTreeLit.treeId}} AS treeId, l.{{QbTreeLit.nodeId}} AS nodeId, l.{{QbTreeLit.achievementId}} AS achievementId
    FROM {{QbTreeLit}} l
    WHERE NOT EXISTS (SELECT 1 FROM {{QbTreeLitRevocation}} r
                      WHERE r.{{QbTreeLitRevocation.litId}} = CAST(l.{{QbTreeLit.litId}} AS text))
),
nodes AS (
    SELECT CAST(t.{{QbTree.treeId}} AS text) AS treeId, n.{{QbTreeNode.nodeId}} AS nodeId,
           n.{{QbTreeNode.achievementId}} AS achievementId, t.{{QbTree.currentVersionId}} AS versionId,
           CAST(d.{{QbTreeNodeDef.condition}} AS jsonb) AS condition, d.{{QbTreeNodeDef.name}} AS nodeName
    FROM {{QbTree}} t
    JOIN {{QbTreeNode}} n ON n.{{QbTreeNode.treeId}} = CAST(t.{{QbTree.treeId}} AS text) AND n.{{QbTreeNode.active}}
    JOIN {{QbTreeNodeDef}} d ON d.{{QbTreeNodeDef.versionId}} = t.{{QbTree.currentVersionId}}
        AND d.{{QbTreeNodeDef.nodeId}} = n.{{QbTreeNode.nodeId}}
    WHERE t.{{QbTree.status}} = 'ACTIVE' AND t.{{QbTree.subjectKind}} = 'TAKER'
      AND t.{{QbTree.currentVersionId}} IS NOT NULL
      AND (t.{{QbTree.ownerKind}} = 'PLATFORM'
           OR (t.{{QbTree.ownerKind}} = 'SPONSOR'
               AND EXISTS (SELECT 1 FROM mine WHERE mine.treeId = CAST(t.{{QbTree.treeId}} AS text))))
      AND n.{{QbTreeNode.achievementId}} IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM lit WHERE lit.achievementId = n.{{QbTreeNode.achievementId}})
      AND NOT EXISTS (SELECT 1 FROM lit WHERE lit.treeId = n.{{QbTreeNode.treeId}}
                                            AND lit.nodeId = n.{{QbTreeNode.nodeId}})
),
progress AS (
    SELECT x.*,
           CASE x.condition ->> 'op'
               WHEN 'ALL' THEN jsonb_array_length(x.condition -> 'items')
               WHEN 'AT_LEAST' THEN CAST(x.condition ->> 'n' AS integer)
           END AS needed,
           (SELECT count(*) FROM jsonb_array_elements(x.condition -> 'items') AS i(item)
            WHERE (i.item ? 'node' AND EXISTS (
                       SELECT 1 FROM lit
                       WHERE lit.nodeId = i.item ->> 'node'
                         AND lit.treeId = coalesce((SELECT r.{{QbTreeNodeRef.refTreeId}} FROM {{QbTreeNodeRef}} r
                                                    WHERE r.{{QbTreeNodeRef.treeId}} = x.treeId
                                                      AND r.{{QbTreeNodeRef.nodeId}} = x.nodeId
                                                      AND r.{{QbTreeNodeRef.refNodeId}} = i.item ->> 'node'),
                                                   x.treeId)))
               OR (i.item ? 'achievement' AND EXISTS (
                       SELECT 1 FROM lit WHERE lit.achievementId = i.item ->> 'achievement'))
               OR (i.item ? 'passed' AND EXISTS (
                       SELECT 1 FROM {{QbAttempt}} a
                       JOIN {{QbPublicationCard}} c ON c.{{QbPublicationCard.publicationId}} = a.{{QbAttempt.publicationId}}
                       WHERE c.{{QbPublicationCard.treeId}} = x.treeId AND c.{{QbPublicationCard.treeNodeId}} = x.nodeId
                         AND NOT c.{{QbPublicationCard.forSponsors}} AND a.{{QbAttempt.passed}}))) AS done
    FROM nodes x
    WHERE x.condition ->> 'op' IN ('ALL', 'AT_LEAST')
)
SELECT p.achievementId AS achievementId,
       CAST(a.{{QbAchievement.name}} AS text) AS name,
       CAST(a.{{QbAchievement.description}} AS text) AS description,
       (SELECT s.{{QbSponsor.company}} FROM {{QbSponsor}} s
        WHERE s.{{QbSponsor.userId}} = a.{{QbAchievement.ownerId}} LIMIT 1) AS issuerName,
       p.treeId AS treeId,
       (SELECT CAST(v.{{QbTreeVersion.name}} AS text) FROM {{QbTreeVersion}} v
        WHERE v.{{QbTreeVersion.versionId}} = p.versionId) AS treeName,
       p.nodeId AS nodeId, CAST(p.nodeName AS text) AS nodeName,
       least(p.done, p.needed) AS done, p.needed AS needed,
       round(CAST(least(p.done, p.needed) AS numeric) / p.needed, 4) AS ratio
FROM progress p
JOIN {{QbAchievement}} a ON CAST(a.{{QbAchievement.achievementId}} AS text) = p.achievementId
WHERE p.needed > 0 AND p.done > 0 AND least(p.done, p.needed) < p.needed
