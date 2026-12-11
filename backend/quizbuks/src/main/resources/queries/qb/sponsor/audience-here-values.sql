/*---
id: qb.sponsor.audience-here-values
description: "P30 (board S11, 「在我这里」): what the caller's own conditions may name: their quizzes with a version (答过 / 合格过某个知识问答), the levels of their tier graphs in effect (是我的哪一层) and their achievements in use (有我的某个成就). What the conditions' editors offer and name; QB_PUBLICATION_AUDIENCE_SAVE runs it again to check"
entities: [QbSponsor, QbQuiz, QbTree, QbTreeVersion, QbTreeNode, QbTreeNodeDef, QbAchievement]
datasets:
  QbSponsor: urn:jabiz:dataset:sponsor:QbSponsor
  QbQuiz: urn:jabiz:dataset:sponsor:QbQuiz
  QbTree: urn:jabiz:dataset:default:QbTree
  QbTreeVersion: urn:jabiz:dataset:default:QbTreeVersion
  QbTreeNode: urn:jabiz:dataset:default:QbTreeNode
  QbTreeNodeDef: urn:jabiz:dataset:default:QbTreeNodeDef
  QbAchievement: urn:jabiz:dataset:sponsor:QbAchievement
results:
  kind:     { kind: { type: text } }
  valueId:  { kind: { type: text } }
  name:     { kind: { type: text } }
  treeId:   { kind: { type: text } }
  treeName: { kind: { type: text } }
  seq:      { kind: { type: numeric, precision: 9, scale: 0 } }
list:
  sorts: [kind, seq]
  defaultSort: { field: seq, asc: true }
  key: [kind, valueId]
permissions: [qb.publication.write, qb.sponsor.me]
---*/
-- The caller is the sponsor: view's only row (as qb.sponsor.tree-bindable-nodes); the quizzes and achievements are read
-- through the views that hold the caller's own rows only. kind: QUIZ (a knowledge quiz with a version: a draft never
-- published has no answers; name is its title), TIER (a node in effect of a tier graph in effect, its version's kind
-- TIERS: name is the node's names by language (JSON), treeName the graph's) or ACHIEVEMENT (in use: name is its names
-- by language, JSON). seq orders within a kind: the graph, then its nodes in its order.
WITH me AS (
    SELECT s.{{QbSponsor.userId}} AS userId FROM {{QbSponsor}} s
)
SELECT 'QUIZ' AS kind, CAST(q.{{QbQuiz.quizId}} AS text) AS valueId, q.{{QbQuiz.title}} AS name,
       CAST(NULL AS text) AS treeId, CAST(NULL AS text) AS treeName,
       CAST(row_number() OVER (ORDER BY q.{{QbQuiz.title}}, q.{{QbQuiz.quizId}}) AS numeric) AS seq
FROM {{QbQuiz}} q
WHERE q.{{QbQuiz.kind}} = 'QUIZ' AND q.{{QbQuiz.status}} = 'VERSIONED'
UNION ALL
SELECT 'TIER', d.{{QbTreeNodeDef.nodeId}}, CAST(d.{{QbTreeNodeDef.name}} AS text),
       CAST(t.{{QbTree.treeId}} AS text), CAST(v.{{QbTreeVersion.name}} AS text),
       CAST(row_number() OVER (ORDER BY t.{{QbTree.createdAt}}, t.{{QbTree.treeId}}, d.{{QbTreeNodeDef.seq}}) AS numeric)
FROM {{QbTree}} t
JOIN {{QbTreeVersion}} v ON v.{{QbTreeVersion.versionId}} = t.{{QbTree.currentVersionId}}
JOIN {{QbTreeNodeDef}} d ON d.{{QbTreeNodeDef.versionId}} = t.{{QbTree.currentVersionId}}
JOIN {{QbTreeNode}} n ON n.{{QbTreeNode.treeId}} = CAST(t.{{QbTree.treeId}} AS text)
    AND n.{{QbTreeNode.nodeId}} = d.{{QbTreeNodeDef.nodeId}}
WHERE t.{{QbTree.status}} = 'ACTIVE' AND t.{{QbTree.ownerKind}} = 'SPONSOR'
  AND t.{{QbTree.ownerId}} IN (SELECT userId FROM me)
  AND v.{{QbTreeVersion.kind}} = 'TIERS' AND n.{{QbTreeNode.active}}
UNION ALL
SELECT 'ACHIEVEMENT', CAST(a.{{QbAchievement.achievementId}} AS text), CAST(a.{{QbAchievement.name}} AS text),
       NULL, NULL,
       CAST(row_number() OVER (ORDER BY a.{{QbAchievement.createdAt}}, a.{{QbAchievement.achievementId}}) AS numeric)
FROM {{QbAchievement}} a
WHERE a.{{QbAchievement.status}} = 'ACTIVE'
