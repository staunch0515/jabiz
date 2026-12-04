/*---
id: qb.app.achievements
description: "Q123b (boards ⑲, ⑲c), in Q118d's shape (plans/impl/Q118d.md §2.4): the caller's achievements, one row each. Held ones (held true, newest first): how each was earned (source NODE: the graph and node lit), who issues it (and the handle of their published page), the quiz whose pass lit it (litPublicationName, an extra of Q123b's for ⑲c) and its certificate. Close ones (held false, 快得到的): a node in effect in one of the caller's graphs (qb.app.trees) grants an achievement the caller does not hold, and some but not all of the outermost items of its condition hold; progress is [{done, need}] for that condition (all: every item of an \"all\"; n of an \"at least n\"; an \"any\" is not listed; an inner group counts as not holding). Holding is Q118a2-2's one definition (a lit record carrying it, not revoked); a node from before Q118 that issues a certificate by its names only counts as one too. Q118d adds source RECORD (recordRule and its progress)."
entities: [QbTree, QbTreeVersion, QbTreeNode, QbTreeNodeDef, QbTreeNodeRef, QbTreeLit, QbTreeLitRevocation, QbAttempt, QbPublicationCard, QbAchievement, QbSponsor, QbSponsorPage, QbCertificate]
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
  QbSponsorPage: urn:jabiz:dataset:public:QbSponsorPage
  QbCertificate: urn:jabiz:dataset:me:QbCertificate
params:
  held: { kind: { type: bool }, description: "true: only the held ones; false: only the close ones; none: both" }
results:
  key:           { kind: { type: text, maxLength: 120 } }
  achievementId: { kind: { type: text, maxLength: 36 } }
  name:          { kind: { type: text } }
  description:   { kind: { type: text } }
  issuerId:      { kind: { type: text, maxLength: 36 } }
  issuerName:    { kind: { type: text, maxLength: 200 } }
  issuerHandle:  { from: QbSponsorPage.handle }
  held:          { kind: { type: bool } }
  heldAt:        { from: QbTreeLit.litAt }
  source:        { kind: { type: text, maxLength: 10 } }
  litTreeId:     { kind: { type: text, maxLength: 36 } }
  litTreeName:   { kind: { type: text } }
  litNodeId:     { kind: { type: text, maxLength: 64 } }
  litNodeName:   { kind: { type: text } }
  recordRule:    { kind: { type: text } }
  progress:      { kind: { type: text } }
  litPublicationName: { from: QbPublicationCard.name }
  ratio:         { kind: { type: numeric, precision: 7, scale: 4 } }
  certificateId: { kind: { type: text, maxLength: 36 } }
list:
  sorts: [heldAt, ratio]
  defaultSort: { field: heldAt, asc: false }
  key: [key]
permissions: [qb.play]
---*/
-- Held ones: One row an achievement (the earliest lit record that earned it, as "has an achievement" reads it: tree.TreeLights#held);
-- a lit record of a node that issues a certificate by its names only (no achievement: V138 backfilled nothing) is a row
-- of its own. A revoked lighting earns nothing. The names of the graph and the node are those of the version in effect,
-- else of the latest version that still had the node. The issuer is the achievement's owner, else the one frozen on the
-- certificate (written after the lighting, so the key may still be missing).
-- Close ones: The graphs are qb.app.trees's (the platform's, and a Sponsor's the caller has lit a node of or answered a publication
-- bound to). Lit and held are tree.TreeLights's (a lit record with no revocation; an achievement held through one); a
-- node item is lit by its graph and node together, the graph as the version in effect resolved it (QbTreeNodeRef). A
-- pass is a passed attempt of a publication bound to the node (no Sponsors' challenge). The condition's JSON is
-- tree.TreeCondition's.
WITH held AS (
    SELECT DISTINCT ON (coalesce(l.{{QbTreeLit.achievementId}}, CAST(l.{{QbTreeLit.litId}} AS text)))
           CAST(l.{{QbTreeLit.litId}} AS text) AS litId,
           coalesce(l.{{QbTreeLit.achievementId}}, CAST(l.{{QbTreeLit.litId}} AS text)) AS key,
           l.{{QbTreeLit.achievementId}} AS achievementId, l.{{QbTreeLit.certificateNames}} AS certificateNames,
           l.{{QbTreeLit.litAt}} AS heldAt, l.{{QbTreeLit.treeId}} AS treeId, l.{{QbTreeLit.nodeId}} AS nodeId,
           l.{{QbTreeLit.basis}} AS basis
    FROM {{QbTreeLit}} l
    WHERE (l.{{QbTreeLit.achievementId}} IS NOT NULL OR l.{{QbTreeLit.certificateNames}} IS NOT NULL)
      AND NOT EXISTS (SELECT 1 FROM {{QbTreeLitRevocation}} r
                      WHERE r.{{QbTreeLitRevocation.litId}} = CAST(l.{{QbTreeLit.litId}} AS text))
    ORDER BY coalesce(l.{{QbTreeLit.achievementId}}, CAST(l.{{QbTreeLit.litId}} AS text)), l.{{QbTreeLit.litAt}},
             l.{{QbTreeLit.litId}}
),
mine AS (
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
SELECT h.key AS key, h.achievementId AS achievementId,
       CAST(coalesce(CAST(a.{{QbAchievement.name}} AS jsonb), CAST(h.certificateNames AS jsonb)) AS text) AS name,
       CAST(a.{{QbAchievement.description}} AS text) AS description,
       a.{{QbAchievement.ownerId}} AS issuerId,
       coalesce((SELECT s.{{QbSponsor.company}} FROM {{QbSponsor}} s
                 WHERE s.{{QbSponsor.userId}} = a.{{QbAchievement.ownerId}} LIMIT 1),
                c.{{QbCertificate.issuerName}}) AS issuerName,
       (SELECT pg.{{QbSponsorPage.handle}} FROM {{QbSponsorPage}} pg
        WHERE pg.{{QbSponsorPage.userId}} = a.{{QbAchievement.ownerId}} LIMIT 1) AS issuerHandle,
       TRUE AS held, h.heldAt AS heldAt, 'NODE' AS source, h.treeId AS litTreeId,
       (SELECT CAST(v.{{QbTreeVersion.name}} AS text) FROM {{QbTree}} t
        JOIN {{QbTreeVersion}} v ON v.{{QbTreeVersion.versionId}} = t.{{QbTree.currentVersionId}}
        WHERE CAST(t.{{QbTree.treeId}} AS text) = h.treeId) AS litTreeName,
       h.nodeId AS litNodeId,
       (SELECT CAST(d.{{QbTreeNodeDef.name}} AS text) FROM {{QbTreeNodeDef}} d
        JOIN {{QbTreeVersion}} dv ON dv.{{QbTreeVersion.versionId}} = d.{{QbTreeNodeDef.versionId}}
        WHERE CAST(dv.{{QbTreeVersion.treeId}} AS text) = h.treeId AND d.{{QbTreeNodeDef.nodeId}} = h.nodeId
        ORDER BY (dv.{{QbTreeVersion.status}} = 'ACTIVE') DESC, dv.{{QbTreeVersion.versionNo}} DESC LIMIT 1)
           AS litNodeName,
       (SELECT pc.{{QbPublicationCard.name}} FROM {{QbAttempt}} at
        JOIN {{QbPublicationCard}} pc ON pc.{{QbPublicationCard.publicationId}} = at.{{QbAttempt.publicationId}}
        WHERE CAST(at.{{QbAttempt.attemptId}} AS text) = CAST(h.basis AS jsonb) ->> 'attemptId') AS litPublicationName,
       CAST(NULL AS text) AS recordRule, CAST(NULL AS text) AS progress, CAST(NULL AS numeric) AS ratio,
       CAST(c.{{QbCertificate.certificateId}} AS text) AS certificateId
FROM held h
LEFT JOIN {{QbAchievement}} a ON CAST(a.{{QbAchievement.achievementId}} AS text) = h.achievementId
LEFT JOIN {{QbCertificate}} c ON c.{{QbCertificate.litId}} = h.litId
WHERE CAST(:held AS boolean) IS NOT FALSE
UNION ALL
SELECT 'near:' || p.treeId || '/' || p.nodeId AS key, p.achievementId AS achievementId,
       CAST(a.{{QbAchievement.name}} AS text) AS name,
       CAST(a.{{QbAchievement.description}} AS text) AS description,
       a.{{QbAchievement.ownerId}} AS issuerId,
       (SELECT s.{{QbSponsor.company}} FROM {{QbSponsor}} s
        WHERE s.{{QbSponsor.userId}} = a.{{QbAchievement.ownerId}} LIMIT 1) AS issuerName,
       CAST(NULL AS text) AS issuerHandle, FALSE AS held, NULL AS heldAt, 'NODE' AS source, p.treeId AS litTreeId,
       (SELECT CAST(v.{{QbTreeVersion.name}} AS text) FROM {{QbTreeVersion}} v
        WHERE v.{{QbTreeVersion.versionId}} = p.versionId) AS litTreeName,
       p.nodeId AS litNodeId, CAST(p.nodeName AS text) AS litNodeName, CAST(NULL AS text) AS litPublicationName,
       CAST(NULL AS text) AS recordRule,
       CAST(jsonb_build_array(jsonb_build_object('done', least(p.done, p.needed), 'need', p.needed)) AS text)
           AS progress,
       round(CAST(least(p.done, p.needed) AS numeric) / p.needed, 4) AS ratio,
       CAST(NULL AS text) AS certificateId
FROM progress p
JOIN {{QbAchievement}} a ON CAST(a.{{QbAchievement.achievementId}} AS text) = p.achievementId
WHERE p.needed > 0 AND p.done > 0 AND least(p.done, p.needed) < p.needed
  AND CAST(:held AS boolean) IS NOT TRUE
