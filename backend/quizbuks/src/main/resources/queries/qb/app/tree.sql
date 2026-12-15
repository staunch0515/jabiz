/*---
id: qb.app.tree
description: "F-S3: one knowledge graph in effect as the caller sees it, node by node with the facts its state needs (tree.TreeNodeStates): lit, the prerequisites not lit, the condition and which of the nodes it names are lit, and the platform features it opens. Whether the caller can start a publication bound to a node comes from qb.app.feed with its tree parameter. Only graphs Takers light (the platform's and the Sponsors'), in effect; none for another graph."
entities: [SysParam, QbTree, QbTreeVersion, QbTreeNode, QbTreeNodeDef, QbTreeNodeRef, QbTreeAchievementRef, QbAchievement, QbSponsor, QbSponsorPage, QbTreeLit, QbTreeLitRevocation, QbAchievementAward, QbAchievementAwardRevocation]
datasets:
  SysParam: urn:jabiz:dataset:now:SysParam
  QbTree: urn:jabiz:dataset:default:QbTree
  QbTreeVersion: urn:jabiz:dataset:default:QbTreeVersion
  QbTreeNode: urn:jabiz:dataset:default:QbTreeNode
  QbTreeNodeDef: urn:jabiz:dataset:default:QbTreeNodeDef
  QbTreeNodeRef: urn:jabiz:dataset:default:QbTreeNodeRef
  QbTreeAchievementRef: urn:jabiz:dataset:default:QbTreeAchievementRef
  QbAchievement: urn:jabiz:dataset:default:QbAchievement
  QbSponsor: urn:jabiz:dataset:default:QbSponsor
  QbSponsorPage: urn:jabiz:dataset:public:QbSponsorPage
  QbTreeLit: urn:jabiz:dataset:me:QbTreeLit
  QbTreeLitRevocation: urn:jabiz:dataset:me:QbTreeLitRevocation
  QbAchievementAward: urn:jabiz:dataset:me:QbAchievementAward
  QbAchievementAwardRevocation: urn:jabiz:dataset:me:QbAchievementAwardRevocation
params:
  treeId: { like: QbTree.treeId, required: true, description: The graph }
results:
  treeId:      { from: QbTree.treeId }
  ownerKind:   { from: QbTree.ownerKind }
  ownerId:     { from: QbTree.ownerId }
  treeName:    { kind: { type: text } }
  treeDescription: { kind: { type: text } }
  versionNo:   { from: QbTreeVersion.versionNo }
  kind:        { from: QbTreeVersion.kind }
  nodeId:      { from: QbTreeNodeDef.nodeId }
  name:        { kind: { type: text } }
  description: { kind: { type: text } }
  condition:   { kind: { type: text } }
  seq:         { from: QbTreeNodeDef.seq }
  lit:         { kind: { type: bool } }
  litAt:       { from: QbTreeLit.litAt }
  unmet:       { kind: { type: text } }
  refs:        { kind: { type: text } }
  gates:       { kind: { type: text, maxLength: 400 } }
  achievementId: { from: QbTreeNode.achievementId }
  achievementName: { kind: { type: text } }
  achievements: { kind: { type: text } }
list:
  sorts: [seq]
  defaultSort: { field: seq, asc: true }
  key: [nodeId]
permissions: [qb.play]
---*/
-- What is lit now is tree.TreeLights: a lit record of the graph and node with no revocation (the views hold the
-- caller's own records only). A node is named by its graph and its id together. unmet is the node row's beforeAnswer
-- entries (<graph>/<node>) not lit, the same SQL as qb.app.publication's nodeUnlocked; refs are the nodes the condition
-- names as the version in effect resolved them (QbTreeNodeRef), each {node, tree, name, lit}; a reference resolved to
-- no graph is never lit. gates are the keys of the qb.tree.gate.* parameters that name the node (tree.TreeGates): the
-- page says what lighting it opens. achievementId is the achievement the node in effect grants (Q118a2) and
-- achievementName its name (Q122d: the map's gold ring, "得到成就「…」", and how close a joining node's
-- achievement is).
-- Q118a2-2: a beforeAnswer entry a:<achievement> is met when the caller holds the achievement: Q118d: an award of it
-- with no revocation (tree.TreeLights#held, the one definition). achievements are those the node's condition names
-- (QbTreeAchievementRef), each {achievement, name, issuerId, issuerName, held, heldAt, beforeAnswer, grantedBy}, where
-- grantedBy are the nodes in effect that grant it, each {tree, treeName, node, nodeName, lit}.
-- Every text in the caller's interface language (:__language, 17zz61), else its author's original (qb_text, V176/V178;
-- the three languages, package 3): a map's texts as its owner wrote them (a Sponsor's main language, else their page's;
-- the platform's own texts are Chinese, content.QbTexts.PLATFORM_ORIGINAL; an operator's copy is never a Takers' map
-- here and reads as the platform's), an achievement's as its Sponsor's, the issuer's company as feed's.
WITH g AS (
    SELECT t.{{QbTree.treeId}} AS treeId, t.{{QbTree.ownerKind}} AS ownerKind, t.{{QbTree.ownerId}} AS ownerId,
           t.{{QbTree.currentVersionId}} AS versionId,
           CASE WHEN t.{{QbTree.ownerKind}} = 'SPONSOR'
                THEN coalesce((SELECT s.{{QbSponsor.language}} FROM {{QbSponsor}} s
                           WHERE s.{{QbSponsor.userId}} = t.{{QbTree.ownerId}}
                           ORDER BY (s.{{QbSponsor.reviewStatus}} = 'APPROVED') DESC LIMIT 1),
                          (SELECT sg.{{QbSponsorPage.language}} FROM {{QbSponsorPage}} sg
                           WHERE sg.{{QbSponsorPage.userId}} = t.{{QbTree.ownerId}}))
                ELSE 'zh' END AS author
    FROM {{QbTree}} t
    WHERE CAST(t.{{QbTree.treeId}} AS text) = CAST(:treeId AS text)
      AND t.{{QbTree.status}} = 'ACTIVE' AND t.{{QbTree.subjectKind}} = 'TAKER'
      AND t.{{QbTree.ownerKind}} IN ('PLATFORM', 'SPONSOR') AND t.{{QbTree.currentVersionId}} IS NOT NULL
),
lit AS (
    SELECT l.{{QbTreeLit.treeId}} AS treeId, l.{{QbTreeLit.nodeId}} AS nodeId, min(l.{{QbTreeLit.litAt}}) AS litAt
    FROM {{QbTreeLit}} l
    WHERE NOT EXISTS (SELECT 1 FROM {{QbTreeLitRevocation}} r
                      WHERE r.{{QbTreeLitRevocation.litId}} = CAST(l.{{QbTreeLit.litId}} AS text))
    GROUP BY l.{{QbTreeLit.treeId}}, l.{{QbTreeLit.nodeId}}
),
held AS (
    SELECT w.{{QbAchievementAward.achievementId}} AS achievementId, min(w.{{QbAchievementAward.awardedAt}}) AS heldAt
    FROM {{QbAchievementAward}} w
    WHERE NOT EXISTS (SELECT 1 FROM {{QbAchievementAwardRevocation}} r
                      WHERE r.{{QbAchievementAwardRevocation.awardId}} = CAST(w.{{QbAchievementAward.awardId}} AS text))
    GROUP BY w.{{QbAchievementAward.achievementId}}
),
gate AS (
    SELECT CAST(p.{{SysParam.value}} AS text) AS target,
           string_agg(p.{{SysParam.paramKey}}, ',' ORDER BY p.{{SysParam.paramKey}}) AS gates
    FROM {{SysParam}} p
    WHERE p.{{SysParam.paramKey}} LIKE 'qb.tree.gate.%'
      -- Q124: no longer a node (the gate quiz replaced it); a value left in an installation marks nothing.
      AND p.{{SysParam.paramKey}} <> 'qb.tree.gate.sponsor-apply-node'
    GROUP BY CAST(p.{{SysParam.value}} AS text)
)
SELECT CAST(g.treeId AS text) AS treeId, g.ownerKind AS ownerKind, g.ownerId AS ownerId,
       qb_text(CAST(v.{{QbTreeVersion.name}} AS jsonb), CAST(:__language AS text), g.author) AS treeName,
       qb_text(CAST(v.{{QbTreeVersion.description}} AS jsonb), CAST(:__language AS text), g.author) AS treeDescription,
       v.{{QbTreeVersion.versionNo}} AS versionNo,
       v.{{QbTreeVersion.kind}} AS kind,
       d.{{QbTreeNodeDef.nodeId}} AS nodeId,
       qb_text(CAST(d.{{QbTreeNodeDef.name}} AS jsonb), CAST(:__language AS text), g.author) AS name,
       qb_text(CAST(d.{{QbTreeNodeDef.description}} AS jsonb), CAST(:__language AS text), g.author) AS description,
       d.{{QbTreeNodeDef.condition}} AS condition,
       d.{{QbTreeNodeDef.seq}} AS seq,
       (me.nodeId IS NOT NULL) AS lit,
       me.litAt AS litAt,
       CAST((SELECT coalesce(jsonb_agg(ba.node ORDER BY ba.ord), '[]'::jsonb)
             FROM jsonb_array_elements_text(CAST(coalesce(n.{{QbTreeNode.beforeAnswer}}, '[]') AS jsonb))
                  WITH ORDINALITY AS ba(node, ord)
             WHERE NOT EXISTS (SELECT 1 FROM lit
                               WHERE lit.treeId = split_part(ba.node, '/', 1)
                                 AND lit.nodeId = split_part(ba.node, '/', 2))
               AND NOT EXISTS (SELECT 1 FROM held
                               WHERE left(ba.node, 2) = 'a:' AND held.achievementId = substr(ba.node, 3))) AS text) AS unmet,
       CAST((SELECT coalesce(jsonb_agg(jsonb_build_object(
                     'node', r.{{QbTreeNodeRef.refNodeId}}, 'tree', r.{{QbTreeNodeRef.refTreeId}},
                     'name', (SELECT qb_text(CAST(rd.{{QbTreeNodeDef.name}} AS jsonb), CAST(:__language AS text),
                                         CASE WHEN rt.{{QbTree.ownerKind}} = 'SPONSOR'
                                              THEN coalesce((SELECT s.{{QbSponsor.language}} FROM {{QbSponsor}} s
                                                         WHERE s.{{QbSponsor.userId}} = rt.{{QbTree.ownerId}}
                                                         ORDER BY (s.{{QbSponsor.reviewStatus}} = 'APPROVED') DESC LIMIT 1),
                                                        (SELECT sg.{{QbSponsorPage.language}} FROM {{QbSponsorPage}} sg
                                                         WHERE sg.{{QbSponsorPage.userId}} = rt.{{QbTree.ownerId}}))
                                              ELSE 'zh' END)
                              FROM {{QbTree}} rt
                              JOIN {{QbTreeNodeDef}} rd ON rd.{{QbTreeNodeDef.versionId}} = rt.{{QbTree.currentVersionId}}
                              WHERE CAST(rt.{{QbTree.treeId}} AS text) = r.{{QbTreeNodeRef.refTreeId}}
                                AND rd.{{QbTreeNodeDef.nodeId}} = r.{{QbTreeNodeRef.refNodeId}}),
                     'lit', EXISTS (SELECT 1 FROM lit
                                    WHERE lit.treeId = r.{{QbTreeNodeRef.refTreeId}}
                                      AND lit.nodeId = r.{{QbTreeNodeRef.refNodeId}}))
                     ORDER BY r.{{QbTreeNodeRef.refNodeId}}), '[]'::jsonb)
             FROM {{QbTreeNodeRef}} r
             WHERE r.{{QbTreeNodeRef.treeId}} = CAST(g.treeId AS text)
               AND r.{{QbTreeNodeRef.nodeId}} = d.{{QbTreeNodeDef.nodeId}}) AS text) AS refs,
       gate.gates AS gates,
       n.{{QbTreeNode.achievementId}} AS achievementId,
       (SELECT qb_text(CAST(a.{{QbAchievement.name}} AS jsonb), CAST(:__language AS text),
                       coalesce((SELECT s.{{QbSponsor.language}} FROM {{QbSponsor}} s
                                  WHERE s.{{QbSponsor.userId}} = a.{{QbAchievement.ownerId}}
                                  ORDER BY (s.{{QbSponsor.reviewStatus}} = 'APPROVED') DESC LIMIT 1),
                                 (SELECT sg.{{QbSponsorPage.language}} FROM {{QbSponsorPage}} sg
                                  WHERE sg.{{QbSponsorPage.userId}} = a.{{QbAchievement.ownerId}})))
        FROM {{QbAchievement}} a
        WHERE CAST(a.{{QbAchievement.achievementId}} AS text) = n.{{QbTreeNode.achievementId}}) AS achievementName,
       CAST((SELECT coalesce(jsonb_agg(jsonb_build_object(
                     'achievement', ar.{{QbTreeAchievementRef.achievementId}},
                     'name', qb_text(CAST(a.{{QbAchievement.name}} AS jsonb), CAST(:__language AS text),
                                     coalesce((SELECT s.{{QbSponsor.language}} FROM {{QbSponsor}} s
                                                WHERE s.{{QbSponsor.userId}} = a.{{QbAchievement.ownerId}}
                                                ORDER BY (s.{{QbSponsor.reviewStatus}} = 'APPROVED') DESC LIMIT 1),
                                               (SELECT sg.{{QbSponsorPage.language}} FROM {{QbSponsorPage}} sg
                                                WHERE sg.{{QbSponsorPage.userId}} = a.{{QbAchievement.ownerId}}))),
                     'issuerId', a.{{QbAchievement.ownerId}},
                     'issuerName', (SELECT CASE WHEN s.{{QbSponsor.companyUntranslated}} IS TRUE THEN s.{{QbSponsor.company}}
                                                ELSE qb_text(CAST(s.{{QbSponsor.companyTranslations}} AS jsonb), 'company',
                                                    CAST(:__language AS text), s.{{QbSponsor.company}}) END
                                    FROM {{QbSponsor}} s
                                    WHERE s.{{QbSponsor.userId}} = a.{{QbAchievement.ownerId}} LIMIT 1),
                     'held', h.achievementId IS NOT NULL,
                     'heldAt', h.heldAt,
                     'beforeAnswer', EXISTS (SELECT 1 FROM jsonb_array_elements_text(
                                                 CAST(coalesce(n.{{QbTreeNode.beforeAnswer}}, '[]') AS jsonb)) AS be(entry)
                                             WHERE be.entry = 'a:' || ar.{{QbTreeAchievementRef.achievementId}}),
                     'grantedBy', (SELECT coalesce(jsonb_agg(jsonb_build_object(
                                          'tree', gn.{{QbTreeNode.treeId}},
                                          'treeName', qb_text(CAST(gv.{{QbTreeVersion.name}} AS jsonb),
                                                              CAST(:__language AS text), gl.lang),
                                          'node', gn.{{QbTreeNode.nodeId}},
                                          'nodeName', qb_text(CAST(gd.{{QbTreeNodeDef.name}} AS jsonb),
                                                              CAST(:__language AS text), gl.lang),
                                          'lit', EXISTS (SELECT 1 FROM lit
                                                         WHERE lit.treeId = gn.{{QbTreeNode.treeId}}
                                                           AND lit.nodeId = gn.{{QbTreeNode.nodeId}}))
                                          ORDER BY gn.{{QbTreeNode.treeId}}, gn.{{QbTreeNode.nodeId}}), '[]'::jsonb)
                                   FROM {{QbTreeNode}} gn
                                   JOIN {{QbTree}} gt ON CAST(gt.{{QbTree.treeId}} AS text) = gn.{{QbTreeNode.treeId}}
                                       AND gt.{{QbTree.status}} = 'ACTIVE'
                                   JOIN {{QbTreeVersion}} gv ON gv.{{QbTreeVersion.versionId}} = gt.{{QbTree.currentVersionId}}
                                   JOIN {{QbTreeNodeDef}} gd ON gd.{{QbTreeNodeDef.versionId}} = gt.{{QbTree.currentVersionId}}
                                       AND gd.{{QbTreeNodeDef.nodeId}} = gn.{{QbTreeNode.nodeId}}
                                   CROSS JOIN LATERAL (SELECT CASE WHEN gt.{{QbTree.ownerKind}} = 'SPONSOR'
                                                            THEN coalesce((SELECT s.{{QbSponsor.language}} FROM {{QbSponsor}} s
                                                                       WHERE s.{{QbSponsor.userId}} = gt.{{QbTree.ownerId}}
                                                                       ORDER BY (s.{{QbSponsor.reviewStatus}} = 'APPROVED') DESC LIMIT 1),
                                                                      (SELECT sg.{{QbSponsorPage.language}} FROM {{QbSponsorPage}} sg
                                                                       WHERE sg.{{QbSponsorPage.userId}} = gt.{{QbTree.ownerId}}))
                                                            ELSE 'zh' END AS lang) gl
                                   WHERE gn.{{QbTreeNode.achievementId}} = ar.{{QbTreeAchievementRef.achievementId}}
                                     AND gn.{{QbTreeNode.active}}))
                     ORDER BY ar.{{QbTreeAchievementRef.achievementId}}), '[]'::jsonb)
             FROM {{QbTreeAchievementRef}} ar
             LEFT JOIN {{QbAchievement}} a ON CAST(a.{{QbAchievement.achievementId}} AS text) = ar.{{QbTreeAchievementRef.achievementId}}
             LEFT JOIN held h ON h.achievementId = ar.{{QbTreeAchievementRef.achievementId}}
             WHERE ar.{{QbTreeAchievementRef.treeId}} = CAST(g.treeId AS text)
               AND ar.{{QbTreeAchievementRef.nodeId}} = d.{{QbTreeNodeDef.nodeId}}) AS text) AS achievements
FROM g
JOIN {{QbTreeVersion}} v ON v.{{QbTreeVersion.versionId}} = g.versionId
JOIN {{QbTreeNodeDef}} d ON d.{{QbTreeNodeDef.versionId}} = g.versionId
JOIN {{QbTreeNode}} n ON n.{{QbTreeNode.treeId}} = CAST(g.treeId AS text)
    AND n.{{QbTreeNode.nodeId}} = d.{{QbTreeNodeDef.nodeId}} AND n.{{QbTreeNode.active}}
LEFT JOIN lit me ON me.treeId = CAST(g.treeId AS text) AND me.nodeId = d.{{QbTreeNodeDef.nodeId}}
LEFT JOIN gate ON gate.target = CAST(g.treeId AS text) || '/' || d.{{QbTreeNodeDef.nodeId}}
