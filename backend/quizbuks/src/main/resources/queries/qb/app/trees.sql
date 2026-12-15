/*---
id: qb.app.trees
description: "F-S3: the knowledge graphs in effect the caller's \"my graphs\" lists: the platform's graphs Takers light, and each Sponsor's graph the caller has lit a node of or answered a publication bound to, with how many of its nodes the caller has lit"
entities: [SysParam, QbTree, QbTreeVersion, QbTreeNode, QbTreeNodeDef, QbTreeLit, QbTreeLitRevocation, QbAttempt, QbPublicationCard, QbSponsor, QbSponsorPage]
datasets:
  SysParam: urn:jabiz:dataset:now:SysParam
  QbTree: urn:jabiz:dataset:default:QbTree
  QbTreeVersion: urn:jabiz:dataset:default:QbTreeVersion
  QbTreeNode: urn:jabiz:dataset:default:QbTreeNode
  QbTreeNodeDef: urn:jabiz:dataset:default:QbTreeNodeDef
  QbTreeLit: urn:jabiz:dataset:me:QbTreeLit
  QbTreeLitRevocation: urn:jabiz:dataset:me:QbTreeLitRevocation
  QbAttempt: urn:jabiz:dataset:taker:QbAttempt
  QbPublicationCard: urn:jabiz:dataset:default:QbPublicationCard
  QbSponsor: urn:jabiz:dataset:default:QbSponsor
  QbSponsorPage: urn:jabiz:dataset:public:QbSponsorPage
params:
  treeId: { like: QbTree.treeId, description: "Q122d: instead, the one graph Takers light with this id, in effect, whether or not the caller has touched it (the skills page opened at a map from a link)" }
  handle: { like: QbSponsorPage.handle, description: "F-S3c: instead, the graphs in effect of the Sponsor whose published page has this handle (the Sponsor's page shows them to everyone signed in)" }
results:
  treeId:      { from: QbTree.treeId }
  ownerKind:   { from: QbTree.ownerKind }
  ownerId:     { from: QbTree.ownerId }
  sponsorCompany: { from: QbSponsor.company }
  sponsorAvatar: { from: QbSponsor.avatar }
  sponsorHandle: { from: QbSponsorPage.handle }
  officialOwner: { kind: { type: bool } }
  name:        { kind: { type: text } }
  description: { kind: { type: text } }
  kind:        { from: QbTreeVersion.kind }
  nodes:       { kind: { type: numeric, precision: 9, scale: 0 } }
  litNodes:    { kind: { type: numeric, precision: 9, scale: 0 } }
  lastLitName: { kind: { type: text } }
  lastLitAt:   { kind: { type: temporal, role: EVENT_TIME } }
list:
  sorts: [ownerKind]
  defaultSort: { field: ownerKind, asc: true }
  key: [treeId]
permissions: [qb.play]
---*/
-- Graphs in effect that Takers light: the platform's (every Taker sees them) and a Sponsor's that the caller has a lit
-- record in or an attempt of a publication bound to (the views hold the caller's own records only). Lit: a lit record
-- with no revocation, by graph and node (tree.TreeLights); only the nodes in effect count. The Sponsor's name is an
-- approved onboarding's only, as the feed's; so are its avatar and its published page's handle (Q122d: the maps' page
-- shows who drew the map and leads to their page). T1 (⑮): the node in effect the caller lit last, by its name in
-- the version in effect ({language: text} as JSON), and when.
WITH mine AS (
    SELECT l.{{QbTreeLit.treeId}} AS treeId FROM {{QbTreeLit}} l
    UNION
    SELECT c.{{QbPublicationCard.treeId}} FROM {{QbAttempt}} a
    JOIN {{QbPublicationCard}} c ON c.{{QbPublicationCard.publicationId}} = a.{{QbAttempt.publicationId}}
    WHERE c.{{QbPublicationCard.treeId}} IS NOT NULL
),
lit AS (
    SELECT l.{{QbTreeLit.treeId}} AS treeId, l.{{QbTreeLit.nodeId}} AS nodeId, max(l.{{QbTreeLit.litAt}}) AS litAt
    FROM {{QbTreeLit}} l
    WHERE NOT EXISTS (SELECT 1 FROM {{QbTreeLitRevocation}} r
                      WHERE r.{{QbTreeLitRevocation.litId}} = CAST(l.{{QbTreeLit.litId}} AS text))
    GROUP BY l.{{QbTreeLit.treeId}}, l.{{QbTreeLit.nodeId}}
)
SELECT CAST(t.{{QbTree.treeId}} AS text) AS treeId, t.{{QbTree.ownerKind}} AS ownerKind, t.{{QbTree.ownerId}} AS ownerId,
       (SELECT s.{{QbSponsor.company}} FROM {{QbSponsor}} s
        WHERE s.{{QbSponsor.userId}} = t.{{QbTree.ownerId}} AND s.{{QbSponsor.reviewStatus}} = 'APPROVED') AS sponsorCompany,
       (SELECT s.{{QbSponsor.avatar}} FROM {{QbSponsor}} s
        WHERE s.{{QbSponsor.userId}} = t.{{QbTree.ownerId}} AND s.{{QbSponsor.reviewStatus}} = 'APPROVED') AS sponsorAvatar,
       (SELECT pg.{{QbSponsorPage.handle}} FROM {{QbSponsorPage}} pg
        WHERE pg.{{QbSponsorPage.userId}} = t.{{QbTree.ownerId}}) AS sponsorHandle,
       -- Q126: the official Sponsor's map (qb.achievement.official-owner), drawn by the platform's mark as its quizzes.
       (t.{{QbTree.ownerKind}} = 'SPONSOR' AND lower(t.{{QbTree.ownerId}}) = (
            SELECT lower(nullif(trim(CAST(op.{{SysParam.value}} AS text)), '')) FROM {{SysParam}} op
            WHERE op.{{SysParam.paramKey}} = 'qb.achievement.official-owner')) IS TRUE AS officialOwner,
       CAST(v.{{QbTreeVersion.name}} AS text) AS name, CAST(v.{{QbTreeVersion.description}} AS text) AS description,
       v.{{QbTreeVersion.kind}} AS kind,
       (SELECT count(*) FROM {{QbTreeNode}} n
        WHERE n.{{QbTreeNode.treeId}} = CAST(t.{{QbTree.treeId}} AS text) AND n.{{QbTreeNode.active}}) AS nodes,
       (SELECT count(*) FROM {{QbTreeNode}} n
        JOIN lit ON lit.treeId = n.{{QbTreeNode.treeId}} AND lit.nodeId = n.{{QbTreeNode.nodeId}}
        WHERE n.{{QbTreeNode.treeId}} = CAST(t.{{QbTree.treeId}} AS text) AND n.{{QbTreeNode.active}}) AS litNodes,
       ll.name AS lastLitName, ll.litAt AS lastLitAt
FROM {{QbTree}} t
JOIN {{QbTreeVersion}} v ON v.{{QbTreeVersion.versionId}} = t.{{QbTree.currentVersionId}}
LEFT JOIN LATERAL (
    SELECT CAST(d.{{QbTreeNodeDef.name}} AS text) AS name, lit.litAt
    FROM lit
    JOIN {{QbTreeNode}} n ON n.{{QbTreeNode.treeId}} = lit.treeId AND n.{{QbTreeNode.nodeId}} = lit.nodeId
                         AND n.{{QbTreeNode.active}}
    JOIN {{QbTreeNodeDef}} d ON d.{{QbTreeNodeDef.versionId}} = CAST(v.{{QbTreeVersion.versionId}} AS text)
                            AND d.{{QbTreeNodeDef.nodeId}} = lit.nodeId
    WHERE lit.treeId = CAST(t.{{QbTree.treeId}} AS text)
    ORDER BY lit.litAt DESC
    LIMIT 1) ll ON TRUE
WHERE t.{{QbTree.status}} = 'ACTIVE' AND t.{{QbTree.subjectKind}} = 'TAKER'
  AND (CASE WHEN CAST(:treeId AS text) IS NOT NULL
            -- Q122d: one graph by its id (a graph Takers light is everybody's to see, as on a Sponsor's page).
            THEN CAST(t.{{QbTree.treeId}} AS text) = CAST(:treeId AS text)
              AND t.{{QbTree.ownerKind}} IN ('PLATFORM', 'SPONSOR')
            WHEN CAST(:handle AS text) IS NOT NULL
            -- F-S3c: the Sponsor's page asks for that Sponsor's graphs (a graph Takers light is everybody's to see).
            THEN t.{{QbTree.ownerKind}} = 'SPONSOR' AND t.{{QbTree.ownerId}} IN (
                     SELECT pg.{{QbSponsorPage.userId}} FROM {{QbSponsorPage}} pg
                     WHERE pg.{{QbSponsorPage.handle}} = CAST(:handle AS text))
            ELSE t.{{QbTree.ownerKind}} = 'PLATFORM'
                 OR (t.{{QbTree.ownerKind}} = 'SPONSOR'
                     AND EXISTS (SELECT 1 FROM mine WHERE mine.treeId = CAST(t.{{QbTree.treeId}} AS text))) END)
