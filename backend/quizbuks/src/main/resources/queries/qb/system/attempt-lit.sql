/*---
id: qb.system.attempt-lit
description: "Q121c: what a taker's pass of a publication bound to a node lit, for the result page (③): the node's lit record of the caller that is not revoked (its basis names the attempt that lit it, tree.TreeLighting), its name in the version in effect and the achievement the lighting earned; with the node's condition and which nodes it names are lit, so that the result can tell a lighting still to come from none. Only the node itself (the requester, 2026-12-03: the lighting that follows comes later with the ⑱ boards). Run by QB_ATTEMPT_RESULT only."
entities: [QbTree, QbTreeNode, QbTreeNodeDef, QbTreeNodeRef, QbTreeAchievementRef, QbTreeLit, QbTreeLitRevocation, QbAchievementAward, QbAchievementAwardRevocation, QbAchievement, QbSponsor, QbSponsorPage]
datasets:
  QbTree: urn:jabiz:dataset:default:QbTree
  QbTreeNode: urn:jabiz:dataset:default:QbTreeNode
  QbTreeNodeDef: urn:jabiz:dataset:default:QbTreeNodeDef
  QbTreeNodeRef: urn:jabiz:dataset:default:QbTreeNodeRef
  QbTreeAchievementRef: urn:jabiz:dataset:default:QbTreeAchievementRef
  QbTreeLit: urn:jabiz:dataset:me:QbTreeLit
  QbTreeLitRevocation: urn:jabiz:dataset:me:QbTreeLitRevocation
  QbAchievementAward: urn:jabiz:dataset:me:QbAchievementAward
  QbAchievementAwardRevocation: urn:jabiz:dataset:me:QbAchievementAwardRevocation
  QbAchievement: urn:jabiz:dataset:default:QbAchievement
  QbSponsor: urn:jabiz:dataset:default:QbSponsor
  QbSponsorPage: urn:jabiz:dataset:public:QbSponsorPage
params:
  treeId:    { like: QbTreeNode.treeId, required: true, description: The graph of the node the card is bound to }
  nodeId:    { like: QbTreeNode.nodeId, required: true, description: The node the card is bound to }
results:
  nodeId:           { from: QbTreeNode.nodeId }
  nodeName:         { kind: { type: text } }
  active:           { from: QbTreeNode.active }
  condition:        { from: QbTreeNode.condition }
  litRefs:          { kind: { type: text } }
  heldAchievements: { kind: { type: text } }
  litAt:            { from: QbTreeLit.litAt }
  litAttemptId:     { kind: { type: text, maxLength: 36 } }
  achievementId:    { from: QbTreeLit.achievementId }
  achievementName:  { kind: { type: text } }
  original:         { kind: { type: text, maxLength: 10 } }
list:
  key: [nodeId]
permissions: [qb.play.system]
---*/
-- One row for the node (none when the graph or the node is unknown). The lit record is the caller's own (the me: views
-- hold the caller's records only), not revoked; litAttemptId is its basis's attemptId (tree.TreeLighting writes
-- {"attemptId": …} for a node lit by a pass: change both together), null for a node lit otherwise. litRefs are the
-- nodes the condition names that are lit now, as tree.TreeLighting counts them (a reference resolved to a graph).
-- Q118a2-2: heldAchievements are the achievements the condition names (QbTreeAchievementRef) that the caller holds:
-- an award of it with no revocation (tree.TreeLights#held, Q118d).
WITH lit AS (
    SELECT l.{{QbTreeLit.treeId}} AS treeId, l.{{QbTreeLit.nodeId}} AS nodeId, l.{{QbTreeLit.litAt}} AS litAt,
           l.{{QbTreeLit.basis}} AS basis, l.{{QbTreeLit.achievementId}} AS achievementId
    FROM {{QbTreeLit}} l
    WHERE NOT EXISTS (SELECT 1 FROM {{QbTreeLitRevocation}} r
                      WHERE r.{{QbTreeLitRevocation.litId}} = CAST(l.{{QbTreeLit.litId}} AS text))
)
SELECT n.{{QbTreeNode.nodeId}} AS nodeId,
       (SELECT CAST(d.{{QbTreeNodeDef.name}} AS text)
        FROM {{QbTree}} t
        JOIN {{QbTreeNodeDef}} d ON d.{{QbTreeNodeDef.versionId}} = t.{{QbTree.currentVersionId}}
        WHERE CAST(t.{{QbTree.treeId}} AS text) = n.{{QbTreeNode.treeId}}
          AND d.{{QbTreeNodeDef.nodeId}} = n.{{QbTreeNode.nodeId}}) AS nodeName,
       n.{{QbTreeNode.active}} AS active,
       n.{{QbTreeNode.condition}} AS condition,
       (SELECT string_agg(r.{{QbTreeNodeRef.refNodeId}}, ',' ORDER BY r.{{QbTreeNodeRef.refNodeId}})
        FROM {{QbTreeNodeRef}} r
        WHERE r.{{QbTreeNodeRef.treeId}} = n.{{QbTreeNode.treeId}}
          AND r.{{QbTreeNodeRef.nodeId}} = n.{{QbTreeNode.nodeId}}
          AND r.{{QbTreeNodeRef.refTreeId}} IS NOT NULL
          AND EXISTS (SELECT 1 FROM lit
                      WHERE lit.treeId = r.{{QbTreeNodeRef.refTreeId}}
                        AND lit.nodeId = r.{{QbTreeNodeRef.refNodeId}})) AS litRefs,
       (SELECT string_agg(r.{{QbTreeAchievementRef.achievementId}}, ',' ORDER BY r.{{QbTreeAchievementRef.achievementId}})
        FROM {{QbTreeAchievementRef}} r
        WHERE r.{{QbTreeAchievementRef.treeId}} = n.{{QbTreeNode.treeId}}
          AND r.{{QbTreeAchievementRef.nodeId}} = n.{{QbTreeNode.nodeId}}
          AND EXISTS (SELECT 1 FROM {{QbAchievementAward}} w
                      WHERE w.{{QbAchievementAward.achievementId}} = r.{{QbTreeAchievementRef.achievementId}}
                        AND NOT EXISTS (SELECT 1 FROM {{QbAchievementAwardRevocation}} x
                                        WHERE x.{{QbAchievementAwardRevocation.awardId}}
                                              = CAST(w.{{QbAchievementAward.awardId}} AS text))))
           AS heldAchievements,
       me.litAt AS litAt,
       CAST(me.basis AS jsonb) ->> 'attemptId' AS litAttemptId,
       me.achievementId AS achievementId,
       (SELECT CAST(a.{{QbAchievement.name}} AS text)
        FROM {{QbAchievement}} a
        WHERE CAST(a.{{QbAchievement.achievementId}} AS text) = me.achievementId) AS achievementName,
       -- The three languages, package 3: the language the map's owner writes its names in (a Sponsor's main language,
       -- else their page's; the platform's own Chinese, content.QbTexts.PLATFORM_ORIGINAL), the original a page shows
       -- a name in when it has none in the interface language.
       (SELECT CASE WHEN ot.{{QbTree.ownerKind}} = 'SPONSOR'
                    THEN (SELECT coalesce(os.{{QbSponsor.language}}, (SELECT op.{{QbSponsorPage.language}} FROM {{QbSponsorPage}} op
                                                                       WHERE op.{{QbSponsorPage.userId}} = os.{{QbSponsor.userId}}))
                          FROM {{QbSponsor}} os WHERE os.{{QbSponsor.userId}} = ot.{{QbTree.ownerId}})
                    ELSE 'zh' END
        FROM {{QbTree}} ot WHERE CAST(ot.{{QbTree.treeId}} AS text) = n.{{QbTreeNode.treeId}}) AS original
FROM {{QbTreeNode}} n
LEFT JOIN LATERAL (
    SELECT lit.litAt, lit.basis, lit.achievementId
    FROM lit
    WHERE lit.treeId = n.{{QbTreeNode.treeId}} AND lit.nodeId = n.{{QbTreeNode.nodeId}}
    ORDER BY lit.litAt
    LIMIT 1
) me ON true
WHERE n.{{QbTreeNode.treeId}} = CAST(:treeId AS text)
  AND n.{{QbTreeNode.nodeId}} = CAST(:nodeId AS text)
