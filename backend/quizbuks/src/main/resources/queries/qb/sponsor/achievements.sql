/*---
id: qb.sponsor.achievements
description: "Q118a2: the caller's catalog of achievements (a Sponsor's own, through the sponsor: view), the retired ones too; what the map editor offers and the catalog's page shows. Q118d-2 (the rule editor, S9): the rule on the answers and its revision, how many hold it, the nodes in effect that grant it and those whose condition names it, and the latest \"judge now\". S13bt: translations, the name's and description's with the hashes of their originals"
entities: [QbAchievement, QbAchievementAward, QbAchievementAwardRevocation, QbAchievementReaward, QbAchievementReawardItem, QbAttempt, Erasure, QbTree, QbTreeVersion, QbTreeNode, QbTreeNodeDef, QbTreeAchievementRef]
datasets:
  QbAchievement: urn:jabiz:dataset:sponsor:QbAchievement
  QbAchievementAward: urn:jabiz:dataset:default:QbAchievementAward
  QbAchievementAwardRevocation: urn:jabiz:dataset:default:QbAchievementAwardRevocation
  QbAchievementReaward: urn:jabiz:dataset:default:QbAchievementReaward
  QbAchievementReawardItem: urn:jabiz:dataset:default:QbAchievementReawardItem
  QbAttempt: urn:jabiz:dataset:default:QbAttempt
  Erasure: urn:jabiz:dataset:platform:Erasure
  QbTree: urn:jabiz:dataset:default:QbTree
  QbTreeVersion: urn:jabiz:dataset:default:QbTreeVersion
  QbTreeNode: urn:jabiz:dataset:default:QbTreeNode
  QbTreeNodeDef: urn:jabiz:dataset:default:QbTreeNodeDef
  QbTreeAchievementRef: urn:jabiz:dataset:default:QbTreeAchievementRef
results:
  achievementId: { from: QbAchievement.achievementId }
  name:          { kind: { type: text } }
  description:   { kind: { type: text } }
  translations:  { from: QbAchievement.translations }
  status:        { from: QbAchievement.status }
  revision:      { from: QbAchievement.revision }
  createdAt:     { from: QbAchievement.createdAt }
  recordRule:    { from: QbAchievement.recordRule }
  ruleRevision:  { from: QbAchievement.ruleRevision }
  holders:       { kind: { type: numeric, precision: 9, scale: 0 } }
  grantedBy:     { kind: { type: text } }
  usedBy:        { kind: { type: text } }
  reaward:       { kind: { type: text } }
list:
  sorts: [createdAt]
  defaultSort: { field: createdAt, asc: true }
  key: [achievementId]
permissions: [qb.sponsor.me]
---*/
-- The view holds the caller's own rows only (its scope: ownerId is the caller); everything else is read for them.
-- holders: the people who hold it now (an award without a revocation, counted once; a count, never who). grantedBy and
-- usedBy: JSON arrays of {tree, treeName, node, nodeName} of the maps in effect (as qb.app.sponsor-achievements's
-- grantedBy and conditionOf). reaward: the latest "judge now" as JSON {reawardId, status, ruleRevision, requestedAt,
-- finishedAt, judged, total, awarded}; judged and awarded are counted as it goes, total is who answered the owner
-- before it was asked for (as qb.system.achievement-reaward-due); none before the first.
WITH nodes AS (
    SELECT n.{{QbTreeNode.treeId}} AS treeId, n.{{QbTreeNode.nodeId}} AS nodeId,
           n.{{QbTreeNode.achievementId}} AS achievementId,
           CAST(v.{{QbTreeVersion.name}} AS text) AS treeName, CAST(d.{{QbTreeNodeDef.name}} AS text) AS nodeName
    FROM {{QbTreeNode}} n
    JOIN {{QbTree}} t ON CAST(t.{{QbTree.treeId}} AS text) = n.{{QbTreeNode.treeId}} AND t.{{QbTree.status}} = 'ACTIVE'
    JOIN {{QbTreeVersion}} v ON v.{{QbTreeVersion.versionId}} = t.{{QbTree.currentVersionId}}
    JOIN {{QbTreeNodeDef}} d ON d.{{QbTreeNodeDef.versionId}} = t.{{QbTree.currentVersionId}}
        AND d.{{QbTreeNodeDef.nodeId}} = n.{{QbTreeNode.nodeId}}
    WHERE n.{{QbTreeNode.active}}
)
SELECT a.{{QbAchievement.achievementId}} AS achievementId,
       CAST(a.{{QbAchievement.name}} AS text) AS name,
       CAST(a.{{QbAchievement.description}} AS text) AS description,
       a.{{QbAchievement.translations}} AS translations,
       a.{{QbAchievement.status}} AS status,
       a.{{QbAchievement.revision}} AS revision,
       a.{{QbAchievement.createdAt}} AS createdAt,
       a.{{QbAchievement.recordRule}} AS recordRule,
       a.{{QbAchievement.ruleRevision}} AS ruleRevision,
       (SELECT CAST(count(DISTINCT (w.{{QbAchievementAward.subjectKind}}, w.{{QbAchievementAward.subjectId}})) AS numeric)
        FROM {{QbAchievementAward}} w
        WHERE w.{{QbAchievementAward.achievementId}} = CAST(a.{{QbAchievement.achievementId}} AS text)
          AND NOT EXISTS (SELECT 1 FROM {{QbAchievementAwardRevocation}} x
                          WHERE x.{{QbAchievementAwardRevocation.awardId}}
                                = CAST(w.{{QbAchievementAward.awardId}} AS text))) AS holders,
       CAST(coalesce((SELECT jsonb_agg(jsonb_build_object('tree', g.treeId, 'treeName', g.treeName, 'node', g.nodeId,
                                                          'nodeName', g.nodeName) ORDER BY g.treeId, g.nodeId)
                      FROM nodes g WHERE g.achievementId = CAST(a.{{QbAchievement.achievementId}} AS text)), '[]'::jsonb)
            AS text) AS grantedBy,
       CAST(coalesce((SELECT jsonb_agg(DISTINCT jsonb_build_object('tree', g.treeId, 'treeName', g.treeName,
                                                                   'node', g.nodeId, 'nodeName', g.nodeName))
                      FROM {{QbTreeAchievementRef}} ar
                      JOIN nodes g ON g.treeId = ar.{{QbTreeAchievementRef.treeId}}
                          AND g.nodeId = ar.{{QbTreeAchievementRef.nodeId}}
                      WHERE ar.{{QbTreeAchievementRef.achievementId}} = CAST(a.{{QbAchievement.achievementId}} AS text)),
                     '[]'::jsonb) AS text) AS usedBy,
       CAST((SELECT jsonb_build_object(
                    'reawardId', r.{{QbAchievementReaward.reawardId}},
                    'status', r.{{QbAchievementReaward.status}},
                    'ruleRevision', r.{{QbAchievementReaward.ruleRevision}},
                    'requestedAt', r.{{QbAchievementReaward.requestedAt}},
                    'finishedAt', r.{{QbAchievementReaward.finishedAt}},
                    'judged', (SELECT count(*) FROM {{QbAchievementReawardItem}} i
                               WHERE i.{{QbAchievementReawardItem.reawardId}} = r.{{QbAchievementReaward.reawardId}}),
                    'awarded', (SELECT count(*) FROM {{QbAchievementReawardItem}} i
                                WHERE i.{{QbAchievementReawardItem.reawardId}} = r.{{QbAchievementReaward.reawardId}}
                                  AND i.{{QbAchievementReawardItem.awarded}}),
                    'total', (SELECT count(DISTINCT t.{{QbAttempt.userId}}) FROM {{QbAttempt}} t
                              WHERE t.{{QbAttempt.publisherId}} = r.{{QbAchievementReaward.ownerId}}
                                AND t.{{QbAttempt.submittedAt}} IS NOT NULL
                                AND t.{{QbAttempt.submittedAt}} <= r.{{QbAchievementReaward.requestedAt}}
                                AND t.{{QbAttempt.onBehalfOf}} IS NULL
                                AND NOT EXISTS (SELECT 1 FROM {{Erasure}} e
                                                WHERE CAST(e.{{Erasure.userId}} AS text) = t.{{QbAttempt.userId}})))
             FROM {{QbAchievementReaward}} r
             WHERE r.{{QbAchievementReaward.achievementId}} = CAST(a.{{QbAchievement.achievementId}} AS text)
             ORDER BY r.{{QbAchievementReaward.requestedAt}} DESC
             LIMIT 1) AS text) AS reaward
FROM {{QbAchievement}} a
