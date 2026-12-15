/*---
id: qb.public.sponsor-page-tree
description: >-
  F-S3c: the knowledge graph in effect of the Sponsor whose published page has the handle, node by node (what the
  page shows to anybody): the names, descriptions and conditions only, nothing of anybody's lighting; none when the
  page is not published or the Sponsor has no graph in effect
access: public
cacheSeconds: 60
timeoutMs: 2000
entities: [QbSponsorPage, QbSponsor, QbTree, QbTreeVersion, QbTreeNode, QbTreeNodeDef, QbTreeNodeRef, QbTreeAchievementRef, QbAchievement]
datasets:
  QbSponsorPage: urn:jabiz:dataset:public:QbSponsorPage
  QbSponsor: urn:jabiz:dataset:public:QbSponsor
  QbTree: urn:jabiz:dataset:public:QbTree
  QbTreeVersion: urn:jabiz:dataset:public:QbTreeVersion
  QbTreeNode: urn:jabiz:dataset:public:QbTreeNode
  QbTreeNodeDef: urn:jabiz:dataset:public:QbTreeNodeDef
  QbTreeNodeRef: urn:jabiz:dataset:public:QbTreeNodeRef
  QbTreeAchievementRef: urn:jabiz:dataset:public:QbTreeAchievementRef
  QbAchievement: urn:jabiz:dataset:public:QbAchievement
params:
  handle: { like: QbSponsorPage.handle, required: true, description: The page's handle (lowercase) }
results:
  treeId:      { from: QbTree.treeId }
  ownerKind:   { from: QbTree.ownerKind }
  treeName:    { kind: { type: text } }
  treeDescription: { kind: { type: text } }
  nodeId:      { from: QbTreeNodeDef.nodeId }
  name:        { kind: { type: text } }
  description: { kind: { type: text } }
  condition:   { kind: { type: text } }
  seq:         { from: QbTreeNodeDef.seq }
  refs:        { kind: { type: text } }
  achievements: { kind: { type: text } }
list:
  sorts: [seq]
  defaultSort: { field: seq, asc: true }
  key: [treeId, nodeId]
---*/
-- The public views hold the graphs Takers light that are in effect and their versions in effect only (fixed scope);
-- the page shows only while its Sponsor is approved, as qb.public.sponsor-page does. refs are the nodes the condition
-- names as the version in effect resolved them, each {node, tree, name, lit}, never lit: nobody is signed in (the
-- signed-in page reads qb.app.tree instead). Q118a2-2: achievements are those the condition names, each {achievement,
-- name, issuerId, held}, never held (decision E: the names, nothing of anybody's).
-- The three languages, package 3: every name in the visitor's language (:__language, 17zz61), else as its owner wrote
-- it (qb_text, V176): a Sponsor's main language, else their page's; the platform's maps' in Chinese
-- (content.QbTexts.PLATFORM_ORIGINAL).
SELECT CAST(t.{{QbTree.treeId}} AS text) AS treeId, t.{{QbTree.ownerKind}} AS ownerKind,
       qb_text(CAST(v.{{QbTreeVersion.name}} AS jsonb), CAST(:__language AS text), coalesce(sp.{{QbSponsor.language}}, p.{{QbSponsorPage.language}})) AS treeName,
       qb_text(CAST(v.{{QbTreeVersion.description}} AS jsonb), CAST(:__language AS text), coalesce(sp.{{QbSponsor.language}}, p.{{QbSponsorPage.language}})) AS treeDescription,
       d.{{QbTreeNodeDef.nodeId}} AS nodeId,
       qb_text(CAST(d.{{QbTreeNodeDef.name}} AS jsonb), CAST(:__language AS text), coalesce(sp.{{QbSponsor.language}}, p.{{QbSponsorPage.language}})) AS name,
       qb_text(CAST(d.{{QbTreeNodeDef.description}} AS jsonb), CAST(:__language AS text), coalesce(sp.{{QbSponsor.language}}, p.{{QbSponsorPage.language}})) AS description,
       d.{{QbTreeNodeDef.condition}} AS condition,
       d.{{QbTreeNodeDef.seq}} AS seq,
       CAST((SELECT coalesce(jsonb_agg(jsonb_build_object(
                     'node', r.{{QbTreeNodeRef.refNodeId}}, 'tree', r.{{QbTreeNodeRef.refTreeId}},
                     'name', (SELECT qb_text(CAST(rd.{{QbTreeNodeDef.name}} AS jsonb), CAST(:__language AS text),
                                     CASE WHEN rt.{{QbTree.ownerKind}} = 'SPONSOR' THEN (SELECT coalesce(os.{{QbSponsor.language}}, (SELECT op.{{QbSponsorPage.language}} FROM {{QbSponsorPage}} op
                                  WHERE op.{{QbSponsorPage.userId}} = os.{{QbSponsor.userId}}))
                         FROM {{QbSponsor}} os WHERE os.{{QbSponsor.userId}} = rt.{{QbTree.ownerId}})
                                          ELSE 'zh' END)
                              FROM {{QbTree}} rt
                              JOIN {{QbTreeNodeDef}} rd ON rd.{{QbTreeNodeDef.versionId}} = rt.{{QbTree.currentVersionId}}
                              WHERE CAST(rt.{{QbTree.treeId}} AS text) = r.{{QbTreeNodeRef.refTreeId}}
                                AND rd.{{QbTreeNodeDef.nodeId}} = r.{{QbTreeNodeRef.refNodeId}}),
                     'lit', false)
                     ORDER BY r.{{QbTreeNodeRef.refNodeId}}), '[]'::jsonb)
             FROM {{QbTreeNodeRef}} r
             WHERE r.{{QbTreeNodeRef.treeId}} = CAST(t.{{QbTree.treeId}} AS text)
               AND r.{{QbTreeNodeRef.nodeId}} = d.{{QbTreeNodeDef.nodeId}}) AS text) AS refs,
       CAST((SELECT coalesce(jsonb_agg(jsonb_build_object(
                     'achievement', ar.{{QbTreeAchievementRef.achievementId}},
                     'name', qb_text(CAST(a.{{QbAchievement.name}} AS jsonb), CAST(:__language AS text), (SELECT coalesce(os.{{QbSponsor.language}}, (SELECT op.{{QbSponsorPage.language}} FROM {{QbSponsorPage}} op
                                  WHERE op.{{QbSponsorPage.userId}} = os.{{QbSponsor.userId}}))
                         FROM {{QbSponsor}} os WHERE os.{{QbSponsor.userId}} = a.{{QbAchievement.ownerId}})),
                     'issuerId', a.{{QbAchievement.ownerId}},
                     'held', false)
                     ORDER BY ar.{{QbTreeAchievementRef.achievementId}}), '[]'::jsonb)
             FROM {{QbTreeAchievementRef}} ar
             LEFT JOIN {{QbAchievement}} a ON CAST(a.{{QbAchievement.achievementId}} AS text) = ar.{{QbTreeAchievementRef.achievementId}}
             WHERE ar.{{QbTreeAchievementRef.treeId}} = CAST(t.{{QbTree.treeId}} AS text)
               AND ar.{{QbTreeAchievementRef.nodeId}} = d.{{QbTreeNodeDef.nodeId}}) AS text) AS achievements
FROM {{QbSponsorPage}} p
JOIN {{QbSponsor}} sp ON sp.{{QbSponsor.userId}} = p.{{QbSponsorPage.userId}}
JOIN {{QbTree}} t ON t.{{QbTree.ownerKind}} = 'SPONSOR' AND t.{{QbTree.ownerId}} = p.{{QbSponsorPage.userId}}
JOIN {{QbTreeVersion}} v ON v.{{QbTreeVersion.versionId}} = t.{{QbTree.currentVersionId}}
JOIN {{QbTreeNodeDef}} d ON d.{{QbTreeNodeDef.versionId}} = v.{{QbTreeVersion.versionId}}
JOIN {{QbTreeNode}} n ON n.{{QbTreeNode.treeId}} = CAST(t.{{QbTree.treeId}} AS text)
    AND n.{{QbTreeNode.nodeId}} = d.{{QbTreeNodeDef.nodeId}} AND n.{{QbTreeNode.active}}
WHERE p.{{QbSponsorPage.handle}} = :handle
