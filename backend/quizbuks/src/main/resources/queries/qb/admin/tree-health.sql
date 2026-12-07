/*---
id: qb.admin.tree-health
description: "F-S2b2: what is wrong with the knowledge maps' lighting and review, one row a kind of problem: passes of bound publications that lit nothing (the daily recheck evaluates them), lit records naming no node, versions waiting for review past the reminder, gate parameters naming no node to light (F-S2c), nodes in effect naming a node no single graph has (F-S2d), lit records whose certificate was not written (F-S5a), nodes in effect naming an achievement no catalog has (Q118a2-2), lit records of a node's achievement with no award held for it (Q118d), reawards running for more than a day (Q118d-2); empty when all is well"
entities: [QbAttempt, QbPublicationCard, QbTree, QbTreeNode, QbTreeNodeRef, QbTreeAchievementRef, QbAchievement, QbTreeLit, QbTreeLitRevocation, QbTreeVersion, QbCertificate, QbAchievementAward, QbAchievementAwardRevocation, QbAchievementReaward, Erasure, SysParam]
datasets:
  QbAttempt: urn:jabiz:dataset:default:QbAttempt
  QbPublicationCard: urn:jabiz:dataset:default:QbPublicationCard
  QbTree: urn:jabiz:dataset:default:QbTree
  QbTreeNode: urn:jabiz:dataset:default:QbTreeNode
  QbTreeNodeRef: urn:jabiz:dataset:default:QbTreeNodeRef
  QbTreeAchievementRef: urn:jabiz:dataset:default:QbTreeAchievementRef
  QbAchievement: urn:jabiz:dataset:default:QbAchievement
  QbTreeLit: urn:jabiz:dataset:default:QbTreeLit
  QbTreeLitRevocation: urn:jabiz:dataset:default:QbTreeLitRevocation
  QbTreeVersion: urn:jabiz:dataset:default:QbTreeVersion
  QbCertificate: urn:jabiz:dataset:default:QbCertificate
  QbAchievementAward: urn:jabiz:dataset:default:QbAchievementAward
  QbAchievementAwardRevocation: urn:jabiz:dataset:default:QbAchievementAwardRevocation
  QbAchievementReaward: urn:jabiz:dataset:default:QbAchievementReaward
  Erasure: urn:jabiz:dataset:platform:Erasure
  SysParam: urn:jabiz:dataset:now:SysParam
params:
  at: { kind: { type: temporal, role: EVENT_TIME }, required: true, description: The time checked for }
results:
  checkCode: { kind: { type: text, maxLength: 30 } }
  found:     { kind: { type: numeric, precision: 9, scale: 0 } }
list:
  sorts: [checkCode]
  defaultSort: { field: checkCode, asc: true }
  key: [checkCode]
permissions: [qb.admin.trees.read]
---*/
-- One statement, one snapshot. The daily job QB_TREE_CHECK_RUN asks the platform with a task when it returns anything.
-- UNLIT_PASS: as qb.system.tree-recheck-due (the same conditions), counted.
SELECT CAST('UNLIT_PASS' AS varchar(30)) AS checkCode, CAST(count(*) AS numeric) AS found
FROM (
    SELECT DISTINCT a.{{QbAttempt.userId}}, c.{{QbPublicationCard.treeId}}, c.{{QbPublicationCard.treeNodeId}}
    FROM {{QbPublicationCard}} c
    JOIN {{QbTreeNode}} tn ON tn.{{QbTreeNode.treeId}} = c.{{QbPublicationCard.treeId}}
        AND tn.{{QbTreeNode.nodeId}} = c.{{QbPublicationCard.treeNodeId}} AND tn.{{QbTreeNode.active}}
    JOIN {{QbAttempt}} a ON a.{{QbAttempt.publicationId}} = c.{{QbPublicationCard.publicationId}}
        AND a.{{QbAttempt.passed}} AND a.{{QbAttempt.status}} <> 'IN_PROGRESS'
    WHERE c.{{QbPublicationCard.treeNodeId}} IS NOT NULL
      AND NOT EXISTS (
          SELECT 1 FROM {{QbTreeLit}} l
          WHERE l.{{QbTreeLit.subjectKind}} = CASE WHEN a.{{QbAttempt.onBehalfOf}} IS NULL THEN 'USER' ELSE 'SPONSOR' END
            AND l.{{QbTreeLit.subjectId}} = a.{{QbAttempt.userId}}
            AND l.{{QbTreeLit.treeId}} = c.{{QbPublicationCard.treeId}}
            AND l.{{QbTreeLit.nodeId}} = c.{{QbPublicationCard.treeNodeId}}
            AND NOT EXISTS (SELECT 1 FROM {{QbTreeLitRevocation}} r
                            WHERE r.{{QbTreeLitRevocation.litId}} = CAST(l.{{QbTreeLit.litId}} AS text)))
      AND a.{{QbAttempt.submittedAt}} > coalesce((
          SELECT max(r.{{QbTreeLitRevocation.revokedAt}})
          FROM {{QbTreeLitRevocation}} r
          JOIN {{QbTreeLit}} l ON CAST(l.{{QbTreeLit.litId}} AS text) = r.{{QbTreeLitRevocation.litId}}
          WHERE l.{{QbTreeLit.subjectKind}} = CASE WHEN a.{{QbAttempt.onBehalfOf}} IS NULL THEN 'USER' ELSE 'SPONSOR' END
            AND l.{{QbTreeLit.subjectId}} = a.{{QbAttempt.userId}}
            AND l.{{QbTreeLit.treeId}} = c.{{QbPublicationCard.treeId}}
            AND l.{{QbTreeLit.nodeId}} = c.{{QbPublicationCard.treeNodeId}}), '-infinity')
) missing
HAVING count(*) > 0
UNION ALL
-- ORPHAN_LIT: a lit record whose graph has no such node (the rows are never deleted: data written around the processes).
SELECT CAST('ORPHAN_LIT' AS varchar(30)), CAST(count(*) AS numeric)
FROM {{QbTreeLit}} l
WHERE NOT EXISTS (SELECT 1 FROM {{QbTreeNode}} tn
                  WHERE tn.{{QbTreeNode.treeId}} = l.{{QbTreeLit.treeId}} AND tn.{{QbTreeNode.nodeId}} = l.{{QbTreeLit.nodeId}})
HAVING count(*) > 0
UNION ALL
-- REVIEW_OVERDUE: versions waiting for their review longer than qb.tree.review.remind-after days (the backlog).
SELECT CAST('REVIEW_OVERDUE' AS varchar(30)), CAST(count(*) AS numeric)
FROM {{QbTreeVersion}} v
WHERE v.{{QbTreeVersion.status}} = 'REVIEW'
  AND v.{{QbTreeVersion.submittedAt}} <= CAST(:at AS timestamptz) - make_interval(days => (
      SELECT CAST(max(p.{{SysParam.value}}) AS int) FROM {{SysParam}} p
      WHERE p.{{SysParam.paramKey}} = 'qb.tree.review.remind-after' AND p.{{SysParam.value}} ~ '^[0-9]{1,4}$'))
HAVING count(*) > 0
UNION ALL
-- GATE_INVALID (F-S2c): a gate parameter that names no node to light (tree.TreeGates.names: a node in effect of a
-- platform map Takers light, as <treeId>/<nodeId>; F-S4b: for the reward methods' gates, TreeGates.namesForSponsors:
-- of a platform template Sponsors light): the feature it opens is closed to everyone.
SELECT CAST('GATE_INVALID' AS varchar(30)), CAST(count(*) AS numeric)
FROM {{SysParam}} p
WHERE p.{{SysParam.paramKey}} IN ('qb.tree.gate.sponsor-apply-node', 'qb.tree.gate.referrer-node',
                                  'qb.tree.gate.benefit-provider-node', 'qb.tree.gate.benefit-sponsor-node',
                                  'qb.tree.gate.digital-prize-node', 'qb.tree.gate.offline-redeem-node',
                                  'qb.tree.gate.platform-kudos-node', 'qb.tree.gate.cash-node',
                                  'qb.tree.gate.ai-node', 'qb.tree.gate.scholar-node')
  -- Q119v: a blank one of the gates an unset parameter leaves open is unset, not invalid.
  AND NOT (p.{{SysParam.paramKey}} IN ('qb.tree.gate.platform-kudos-node', 'qb.tree.gate.cash-node',
                                      'qb.tree.gate.ai-node')
           AND btrim(coalesce(CAST(p.{{SysParam.value}} AS text), '')) = '')
  AND NOT EXISTS (
      SELECT 1 FROM {{QbTree}} t
      JOIN {{QbTreeNode}} tn ON tn.{{QbTreeNode.treeId}} = CAST(t.{{QbTree.treeId}} AS text)
      WHERE p.{{SysParam.value}} ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        AND CAST(t.{{QbTree.treeId}} AS text) = split_part(p.{{SysParam.value}}, '/', 1)
        AND tn.{{QbTreeNode.nodeId}} = split_part(p.{{SysParam.value}}, '/', 2)
        AND t.{{QbTree.ownerKind}} = 'PLATFORM'
        AND t.{{QbTree.subjectKind}} = CASE WHEN p.{{SysParam.paramKey}} IN ('qb.tree.gate.digital-prize-node',
                                            'qb.tree.gate.offline-redeem-node', 'qb.tree.gate.platform-kudos-node',
                                            'qb.tree.gate.cash-node', 'qb.tree.gate.ai-node')
                                       THEN 'SPONSOR' ELSE 'TAKER' END
        AND t.{{QbTree.status}} = 'ACTIVE' AND tn.{{QbTreeNode.active}})
HAVING count(*) > 0
UNION ALL
-- BEFORE_ANSWER_UNRESOLVED (F-S2d): a node in effect whose condition names a node that no single graph it may name has
-- (tree.TreeRules#resolve when its version went into effect, or the migration that wrote the graphs in): that node is
-- never counted as lit, so the condition cannot hold and a publication needing it before answering is hidden.
SELECT CAST('BEFORE_ANSWER_UNRESOLVED' AS varchar(30)), CAST(count(*) AS numeric)
FROM {{QbTreeNode}} tn
WHERE tn.{{QbTreeNode.active}}
  AND (EXISTS (SELECT 1 FROM {{QbTreeNodeRef}} r
               WHERE r.{{QbTreeNodeRef.treeId}} = tn.{{QbTreeNode.treeId}} AND r.{{QbTreeNodeRef.nodeId}} = tn.{{QbTreeNode.nodeId}}
                 AND r.{{QbTreeNodeRef.refTreeId}} IS NULL)
       OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(CAST(coalesce(tn.{{QbTreeNode.beforeAnswer}}, '[]') AS jsonb)) AS ba(node)
                  WHERE strpos(ba.node, '/') = 0 AND left(ba.node, 2) <> 'a:'))
HAVING count(*) > 0
UNION ALL
-- ACHIEVEMENT_MISSING (Q118a2-2): a node in effect whose condition names an achievement that is not in any catalog
-- (written around the processes: they only take known ones): the achievement can never be held, so the condition
-- cannot hold through it. Not repaired automatically.
SELECT CAST('ACHIEVEMENT_MISSING' AS varchar(30)), CAST(count(*) AS numeric)
FROM {{QbTreeAchievementRef}} ar
JOIN {{QbTreeNode}} tn ON tn.{{QbTreeNode.treeId}} = ar.{{QbTreeAchievementRef.treeId}}
    AND tn.{{QbTreeNode.nodeId}} = ar.{{QbTreeAchievementRef.nodeId}} AND tn.{{QbTreeNode.active}}
WHERE NOT EXISTS (SELECT 1 FROM {{QbAchievement}} a
                  WHERE CAST(a.{{QbAchievement.achievementId}} AS text) = ar.{{QbTreeAchievementRef.achievementId}})
HAVING count(*) > 0
UNION ALL
-- CERTIFICATE_MISSING (F-S5a): a lit record that froze the names of a certificate, was not revoked and has none written
-- (qb.system.tree-certificates-due, the same conditions, counted; an erased account's lit records need none). The daily job qb.tree-certificate-retry runs before this
-- check (03:41 against 19:23 UTC), so a record found here has failed to get its certificate.
SELECT CAST('CERTIFICATE_MISSING' AS varchar(30)), CAST(count(*) AS numeric)
FROM {{QbTreeLit}} l
WHERE l.{{QbTreeLit.certificateNames}} IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM {{QbTreeLitRevocation}} r
                  WHERE r.{{QbTreeLitRevocation.litId}} = CAST(l.{{QbTreeLit.litId}} AS text))
  AND NOT EXISTS (SELECT 1 FROM {{QbCertificate}} c
                  WHERE c.{{QbCertificate.litId}} = CAST(l.{{QbTreeLit.litId}} AS text))
  AND NOT EXISTS (SELECT 1 FROM {{Erasure}} e WHERE CAST(e.{{Erasure.userId}} AS text) = l.{{QbTreeLit.subjectId}})
HAVING count(*) > 0
UNION ALL
-- CERTIFICATE_OF_ERASED: a node's certificate of an erased account (written by a settlement that read before the erasure
-- committed); the daily job qb.tree-certificate-retry removes it, so one found here has not been removed yet.
SELECT CAST('CERTIFICATE_OF_ERASED' AS varchar(30)), CAST(count(*) AS numeric)
FROM {{QbCertificate}} c
WHERE c.{{QbCertificate.source}} = 'NODE'
  AND EXISTS (SELECT 1 FROM {{Erasure}} e WHERE CAST(e.{{Erasure.userId}} AS text) = c.{{QbCertificate.userId}})
HAVING count(*) > 0
UNION ALL
-- AWARD_MISSING: a lit record not revoked whose node gave an achievement, with no award of it to its subject that is not
-- revoked (Q118d): QB_ACHIEVEMENT_EVALUATE writes it within minutes (the jobs qb.achievement-records and its daily run);
-- one found here the jobs have not written.
SELECT CAST('AWARD_MISSING' AS varchar(30)), CAST(count(*) AS numeric)
FROM {{QbTreeLit}} l
WHERE l.{{QbTreeLit.achievementId}} IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM {{QbTreeLitRevocation}} r WHERE r.{{QbTreeLitRevocation.litId}} = CAST(l.{{QbTreeLit.litId}} AS text))
  AND NOT EXISTS (SELECT 1 FROM {{QbAchievementAward}} w
                  WHERE w.{{QbAchievementAward.subjectKind}} = l.{{QbTreeLit.subjectKind}}
                    AND w.{{QbAchievementAward.subjectId}} = l.{{QbTreeLit.subjectId}}
                    AND w.{{QbAchievementAward.achievementId}} = l.{{QbTreeLit.achievementId}}
                    AND NOT EXISTS (SELECT 1 FROM {{QbAchievementAwardRevocation}} v
                                    WHERE v.{{QbAchievementAwardRevocation.awardId}} = CAST(w.{{QbAchievementAward.awardId}} AS text)))
  -- Q118d-2: not when the achievement was revoked by hand (a bar, AchievementBars): it is never given again.
  AND NOT EXISTS (SELECT 1 FROM {{QbAchievementAwardRevocation}} b
                  WHERE b.{{QbAchievementAwardRevocation.subjectKind}} = l.{{QbTreeLit.subjectKind}}
                    AND b.{{QbAchievementAwardRevocation.subjectId}} = l.{{QbTreeLit.subjectId}}
                    AND b.{{QbAchievementAwardRevocation.achievementId}} = l.{{QbTreeLit.achievementId}}
                    AND b.{{QbAchievementAwardRevocation.kind}} = 'MANUAL')
  AND NOT EXISTS (SELECT 1 FROM {{Erasure}} e WHERE CAST(e.{{Erasure.userId}} AS text) = l.{{QbTreeLit.subjectId}})
HAVING count(*) > 0
UNION ALL
-- REAWARD_STUCK (Q118d-2): a reaward still running a day after it was asked for; the minute's job qb.achievement-reaward
-- judges a few thousand people a minute, so one running that long is stuck (operations.md, the job's failures).
SELECT CAST('REAWARD_STUCK' AS varchar(30)), CAST(count(*) AS numeric)
FROM {{QbAchievementReaward}} r
WHERE r.{{QbAchievementReaward.status}} = 'RUNNING'
  AND r.{{QbAchievementReaward.requestedAt}} < CAST(:at AS timestamptz) - interval '1 day'
HAVING count(*) > 0
