/*---
id: qb.app.achievements
description: "Q123b (board ⑲): the achievements the caller holds now, newest first, each with how it was earned (the graph and node lit), who issues it and the verify key of its certificate once issued. Holding is Q118a2-2's one definition (a lit record carrying it, not revoked); a node of before Q118 that issues a certificate by its names only counts as one too."
entities: [QbTreeLit, QbTreeLitRevocation, QbAchievement, QbSponsor, QbTreeVersion, QbTreeNodeDef, QbTree, QbCertificate]
datasets:
  QbTreeLit: urn:jabiz:dataset:me:QbTreeLit
  QbTreeLitRevocation: urn:jabiz:dataset:me:QbTreeLitRevocation
  QbAchievement: urn:jabiz:dataset:default:QbAchievement
  QbSponsor: urn:jabiz:dataset:default:QbSponsor
  QbTree: urn:jabiz:dataset:default:QbTree
  QbTreeVersion: urn:jabiz:dataset:default:QbTreeVersion
  QbTreeNodeDef: urn:jabiz:dataset:default:QbTreeNodeDef
  QbCertificate: urn:jabiz:dataset:me:QbCertificate
results:
  key:           { kind: { type: text, maxLength: 36 } }
  achievementId: { from: QbTreeLit.achievementId }
  name:          { kind: { type: text } }
  issuerName:    { kind: { type: text, maxLength: 200 } }
  heldAt:        { from: QbTreeLit.litAt }
  treeId:        { from: QbTreeLit.treeId }
  treeName:      { kind: { type: text } }
  nodeId:        { from: QbTreeLit.nodeId }
  nodeName:      { kind: { type: text } }
  verifyKey:     { from: QbCertificate.verifyKey }
list:
  sorts: [heldAt]
  defaultSort: { field: heldAt, asc: false }
  key: [key]
permissions: [qb.play]
---*/
-- One row an achievement (the earliest lit record that earned it, as "has an achievement" reads it: tree.TreeLights#held);
-- a lit record of a node that issues a certificate by its names only (no achievement: V138 backfilled nothing) is a row
-- of its own. A revoked lighting earns nothing. The names of the graph and the node are those of the version in effect,
-- else of the latest version that still had the node. The issuer is the achievement's owner, else the one frozen on the
-- certificate (written after the lighting, so the key may still be missing).
WITH held AS (
    SELECT DISTINCT ON (coalesce(l.{{QbTreeLit.achievementId}}, CAST(l.{{QbTreeLit.litId}} AS text)))
           CAST(l.{{QbTreeLit.litId}} AS text) AS litId,
           coalesce(l.{{QbTreeLit.achievementId}}, CAST(l.{{QbTreeLit.litId}} AS text)) AS key,
           l.{{QbTreeLit.achievementId}} AS achievementId, l.{{QbTreeLit.certificateNames}} AS certificateNames,
           l.{{QbTreeLit.litAt}} AS heldAt, l.{{QbTreeLit.treeId}} AS treeId, l.{{QbTreeLit.nodeId}} AS nodeId
    FROM {{QbTreeLit}} l
    WHERE (l.{{QbTreeLit.achievementId}} IS NOT NULL OR l.{{QbTreeLit.certificateNames}} IS NOT NULL)
      AND NOT EXISTS (SELECT 1 FROM {{QbTreeLitRevocation}} r
                      WHERE r.{{QbTreeLitRevocation.litId}} = CAST(l.{{QbTreeLit.litId}} AS text))
    ORDER BY coalesce(l.{{QbTreeLit.achievementId}}, CAST(l.{{QbTreeLit.litId}} AS text)), l.{{QbTreeLit.litAt}},
             l.{{QbTreeLit.litId}}
)
SELECT h.key AS key, h.achievementId AS achievementId,
       CAST(coalesce(CAST(a.{{QbAchievement.name}} AS jsonb), CAST(h.certificateNames AS jsonb)) AS text) AS name,
       coalesce((SELECT s.{{QbSponsor.company}} FROM {{QbSponsor}} s
                 WHERE s.{{QbSponsor.userId}} = a.{{QbAchievement.ownerId}} LIMIT 1),
                c.{{QbCertificate.issuerName}}) AS issuerName,
       h.heldAt AS heldAt, h.treeId AS treeId,
       (SELECT CAST(v.{{QbTreeVersion.name}} AS text) FROM {{QbTree}} t
        JOIN {{QbTreeVersion}} v ON v.{{QbTreeVersion.versionId}} = t.{{QbTree.currentVersionId}}
        WHERE CAST(t.{{QbTree.treeId}} AS text) = h.treeId) AS treeName,
       h.nodeId AS nodeId,
       (SELECT CAST(d.{{QbTreeNodeDef.name}} AS text) FROM {{QbTreeNodeDef}} d
        JOIN {{QbTreeVersion}} dv ON dv.{{QbTreeVersion.versionId}} = d.{{QbTreeNodeDef.versionId}}
        WHERE CAST(dv.{{QbTreeVersion.treeId}} AS text) = h.treeId AND d.{{QbTreeNodeDef.nodeId}} = h.nodeId
        ORDER BY (dv.{{QbTreeVersion.status}} = 'ACTIVE') DESC, dv.{{QbTreeVersion.versionNo}} DESC LIMIT 1) AS nodeName,
       c.{{QbCertificate.verifyKey}} AS verifyKey
FROM held h
LEFT JOIN {{QbAchievement}} a ON CAST(a.{{QbAchievement.achievementId}} AS text) = h.achievementId
LEFT JOIN {{QbCertificate}} c ON c.{{QbCertificate.litId}} = h.litId
