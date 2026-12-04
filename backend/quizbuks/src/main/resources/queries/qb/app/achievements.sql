/*---
id: qb.app.achievements
description: "Q118d (board ⑲): the achievements the caller holds now, newest first - each award not revoked (tree.TreeLights#held, the one definition), how it was got (NODE: the map and node lit; RECORD: the rule on the answers), its issuer and its certificate; and the certificates of nodes lit before achievements existed (names only, no achievement). The achievements still to get by the answers are qb.app.achievement-progress."
entities: [QbAchievementAward, QbAchievementAwardRevocation, QbAchievement, QbTreeLit, QbTreeLitRevocation, QbTree, QbTreeVersion, QbTreeNodeDef, QbSponsor, QbCertificate]
datasets:
  QbAchievementAward: urn:jabiz:dataset:me:QbAchievementAward
  QbAchievementAwardRevocation: urn:jabiz:dataset:me:QbAchievementAwardRevocation
  QbAchievement: urn:jabiz:dataset:default:QbAchievement
  QbTreeLit: urn:jabiz:dataset:me:QbTreeLit
  QbTreeLitRevocation: urn:jabiz:dataset:me:QbTreeLitRevocation
  QbTree: urn:jabiz:dataset:default:QbTree
  QbTreeVersion: urn:jabiz:dataset:default:QbTreeVersion
  QbTreeNodeDef: urn:jabiz:dataset:default:QbTreeNodeDef
  QbSponsor: urn:jabiz:dataset:default:QbSponsor
  QbCertificate: urn:jabiz:dataset:me:QbCertificate
results:
  rowKey:        { kind: { type: text, maxLength: 36 } }
  achievementId: { from: QbAchievementAward.achievementId }
  name:          { kind: { type: text } }
  description:   { kind: { type: text } }
  issuerId:      { from: QbAchievementAward.ownerId }
  issuerName:    { kind: { type: text, maxLength: 200 } }
  heldAt:        { from: QbAchievementAward.awardedAt }
  source:        { from: QbAchievementAward.source }
  treeId:        { from: QbTreeLit.treeId }
  treeName:      { kind: { type: text } }
  nodeId:        { from: QbTreeLit.nodeId }
  nodeName:      { kind: { type: text } }
  recordRule:    { from: QbAchievement.recordRule }
  basis:         { from: QbAchievementAward.basis }
  certificateId: { kind: { type: text, maxLength: 36 } }
  verifyKey:     { from: QbCertificate.verifyKey }
list:
  sorts: [heldAt]
  defaultSort: { field: heldAt, asc: false }
  key: [rowKey]
permissions: [qb.play]
---*/
-- The views hold the caller's own records only (as a Taker). Names are by language (JSON text); the map's and the node's
-- are those of the map's version in effect (none once the map is retired). The issuer is the one frozen on the
-- certificate when there is one, else the owner's company (the official Sponsor's achievements name the platform on
-- their certificate). recordRule is the rule now (the page writes "how" from it); basis is what the rule counted when
-- the achievement was got (RECORD).
WITH held AS (
    SELECT CAST(w.{{QbAchievementAward.awardId}} AS text) AS awardId, w.{{QbAchievementAward.achievementId}} AS achievementId,
           w.{{QbAchievementAward.ownerId}} AS ownerId, w.{{QbAchievementAward.awardedAt}} AS awardedAt,
           w.{{QbAchievementAward.source}} AS source, w.{{QbAchievementAward.litId}} AS litId,
           w.{{QbAchievementAward.basis}} AS basis
    FROM {{QbAchievementAward}} w
    WHERE NOT EXISTS (SELECT 1 FROM {{QbAchievementAwardRevocation}} r
                      WHERE r.{{QbAchievementAwardRevocation.awardId}} = CAST(w.{{QbAchievementAward.awardId}} AS text))
),
rows AS (
    SELECT h.awardId AS rowKey, h.achievementId, CAST(a.{{QbAchievement.name}} AS text) AS name,
           CAST(a.{{QbAchievement.description}} AS text) AS description, h.ownerId AS issuerId, h.awardedAt AS heldAt,
           h.source, l.{{QbTreeLit.treeId}} AS treeId, l.{{QbTreeLit.nodeId}} AS nodeId,
           a.{{QbAchievement.recordRule}} AS recordRule, h.basis, h.awardId, h.litId
    FROM held h
    JOIN {{QbAchievement}} a ON CAST(a.{{QbAchievement.achievementId}} AS text) = h.achievementId
    LEFT JOIN {{QbTreeLit}} l ON CAST(l.{{QbTreeLit.litId}} AS text) = h.litId
    UNION ALL
    -- A node lit before achievements (F-S5a): its certificate's names, no achievement.
    SELECT CAST(l.{{QbTreeLit.litId}} AS text), NULL, CAST(l.{{QbTreeLit.certificateNames}} AS text), NULL, NULL,
           l.{{QbTreeLit.litAt}}, 'NODE', l.{{QbTreeLit.treeId}}, l.{{QbTreeLit.nodeId}}, NULL, NULL, NULL,
           CAST(l.{{QbTreeLit.litId}} AS text)
    FROM {{QbTreeLit}} l
    WHERE l.{{QbTreeLit.achievementId}} IS NULL AND l.{{QbTreeLit.certificateNames}} IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM {{QbTreeLitRevocation}} v
                      WHERE v.{{QbTreeLitRevocation.litId}} = CAST(l.{{QbTreeLit.litId}} AS text))
)
SELECT x.rowKey, x.achievementId, x.name, x.description, x.issuerId,
       CAST(coalesce(c.issuerName, sp.{{QbSponsor.company}}) AS varchar(200)) AS issuerName,
       x.heldAt, x.source, x.treeId,
       (SELECT CAST(v.{{QbTreeVersion.name}} AS text)
        FROM {{QbTree}} t JOIN {{QbTreeVersion}} v ON v.{{QbTreeVersion.versionId}} = t.{{QbTree.currentVersionId}}
        WHERE CAST(t.{{QbTree.treeId}} AS text) = x.treeId AND t.{{QbTree.status}} = 'ACTIVE') AS treeName,
       x.nodeId,
       (SELECT CAST(d.{{QbTreeNodeDef.name}} AS text)
        FROM {{QbTree}} t JOIN {{QbTreeNodeDef}} d ON d.{{QbTreeNodeDef.versionId}} = t.{{QbTree.currentVersionId}}
        WHERE CAST(t.{{QbTree.treeId}} AS text) = x.treeId AND t.{{QbTree.status}} = 'ACTIVE'
          AND d.{{QbTreeNodeDef.nodeId}} = x.nodeId) AS nodeName,
       x.recordRule, x.basis,
       CAST(c.certificateId AS varchar(36)) AS certificateId, c.verifyKey
FROM rows x
LEFT JOIN {{QbSponsor}} sp ON sp.{{QbSponsor.userId}} = x.issuerId
LEFT JOIN LATERAL (
    SELECT CAST(cc.{{QbCertificate.certificateId}} AS text) AS certificateId, cc.{{QbCertificate.verifyKey}} AS verifyKey,
           cc.{{QbCertificate.issuerName}} AS issuerName
    FROM {{QbCertificate}} cc
    WHERE cc.{{QbCertificate.awardId}} = x.awardId OR cc.{{QbCertificate.litId}} = x.litId
    ORDER BY cc.{{QbCertificate.issuedAt}}
    LIMIT 1
) c ON true
