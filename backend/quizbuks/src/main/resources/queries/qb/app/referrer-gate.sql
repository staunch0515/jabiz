/*---
id: qb.app.referrer-gate
description: >-
  Q121b (board ②, the share card): whether the caller may make a referral link to a publication, and why not: the
  node that unlocks referring (F-S2c, the controlled parameter qb.tree.gate.referrer-node; none: closed) with its map's
  and its own names, whether the caller has lit it, and whether the caller has answered and passed the publication
entities: [SysParam, QbTree, QbTreeVersion, QbTreeNode, QbTreeNodeDef, QbTreeLit, QbTreeLitRevocation, QbAttempt]
datasets:
  SysParam: urn:jabiz:dataset:now:SysParam
  QbTree: urn:jabiz:dataset:default:QbTree
  QbTreeVersion: urn:jabiz:dataset:default:QbTreeVersion
  QbTreeNode: urn:jabiz:dataset:default:QbTreeNode
  QbTreeNodeDef: urn:jabiz:dataset:default:QbTreeNodeDef
  QbTreeLit: urn:jabiz:dataset:me:QbTreeLit
  QbTreeLitRevocation: urn:jabiz:dataset:me:QbTreeLitRevocation
  QbAttempt: urn:jabiz:dataset:taker:QbAttempt
params:
  publicationId: { like: QbAttempt.publicationId, required: true, description: The publication }
results:
  gateOpen:  { kind: { type: bool } }
  treeName:  { kind: { type: text } }
  nodeName:  { kind: { type: text } }
  answered:  { kind: { type: bool } }
  passed:    { kind: { type: bool } }
permissions: [qb.play]
---*/
-- One row. The gate is tree.TreeGates's rule, as qb.sponsor.benefit-access reads it (the parameter names
-- <treeId>/<nodeId> of a node in effect of a platform map Takers light, and the caller has a lit record of it without a
-- revocation; a malformed parameter names nothing); answered and passed are referral.ReferralRules's (a submitted
-- attempt, and its pass). The link's process decides with the same rules; this only tells the page what to show.
-- Every text in the caller's interface language (:__language, 17zz61), else its author's original (qb_text, V176/V178;
-- the three languages, package 3): the map is the platform's, whose own texts are Chinese
-- (content.QbTexts.PLATFORM_ORIGINAL).
WITH named AS (
    SELECT split_part(p.{{SysParam.value}}, '/', 1) AS tree_id, split_part(p.{{SysParam.value}}, '/', 2) AS node_id
    FROM (SELECT 1) one
    LEFT JOIN {{SysParam}} p
        ON p.{{SysParam.paramKey}} = 'qb.tree.gate.referrer-node'
       AND p.{{SysParam.value}} ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
)
SELECT
    (tn.{{QbTreeNode.nodeId}} IS NOT NULL AND EXISTS (
        SELECT 1 FROM {{QbTreeLit}} tl
        WHERE tl.{{QbTreeLit.subjectKind}} = 'USER'
          AND tl.{{QbTreeLit.treeId}} = n.tree_id AND tl.{{QbTreeLit.nodeId}} = n.node_id
          AND NOT EXISTS (SELECT 1 FROM {{QbTreeLitRevocation}} tr
                          WHERE tr.{{QbTreeLitRevocation.litId}} = CAST(tl.{{QbTreeLit.litId}} AS text)))) AS gateOpen,
    CASE WHEN tn.{{QbTreeNode.nodeId}} IS NOT NULL
         THEN qb_text(CAST(tv.{{QbTreeVersion.name}} AS jsonb), CAST(:__language AS text), 'zh') END AS treeName,
    qb_text(CAST(nd.{{QbTreeNodeDef.name}} AS jsonb), CAST(:__language AS text), 'zh') AS nodeName,
    EXISTS (SELECT 1 FROM {{QbAttempt}} a
            WHERE a.{{QbAttempt.publicationId}} = :publicationId
              AND a.{{QbAttempt.submittedAt}} IS NOT NULL) AS answered,
    EXISTS (SELECT 1 FROM {{QbAttempt}} a
            WHERE a.{{QbAttempt.publicationId}} = :publicationId
              AND a.{{QbAttempt.submittedAt}} IS NOT NULL AND a.{{QbAttempt.passed}} IS TRUE) AS passed
FROM named n
LEFT JOIN {{QbTree}} t
    ON CAST(t.{{QbTree.treeId}} AS text) = n.tree_id
   AND t.{{QbTree.ownerKind}} = 'PLATFORM' AND t.{{QbTree.subjectKind}} = 'TAKER' AND t.{{QbTree.status}} = 'ACTIVE'
LEFT JOIN {{QbTreeVersion}} tv
    ON t.{{QbTree.treeId}} IS NOT NULL AND tv.{{QbTreeVersion.versionId}} = t.{{QbTree.currentVersionId}}
LEFT JOIN {{QbTreeNode}} tn
    ON t.{{QbTree.treeId}} IS NOT NULL
   AND tn.{{QbTreeNode.treeId}} = n.tree_id AND tn.{{QbTreeNode.nodeId}} = n.node_id AND tn.{{QbTreeNode.active}}
LEFT JOIN {{QbTreeNodeDef}} nd
    ON tn.{{QbTreeNode.nodeId}} IS NOT NULL
   AND nd.{{QbTreeNodeDef.versionId}} = t.{{QbTree.currentVersionId}} AND nd.{{QbTreeNodeDef.nodeId}} = n.node_id
