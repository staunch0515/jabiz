/*---
id: qb.sponsor.apply-gate
description: >-
  Q119h (board S5, step ②): whether the gate of applying to become a Sponsor (the controlled parameter
  qb.tree.gate.sponsor-apply-node) names a node, whether the caller has lit it, the node, and a publication bound to it
  that Takers can start now (the App's page the step links to); for the application page only: QB_SPONSOR_APPLY decides
  Also (step ③, "运营商：…"): the operator that will review the application, as QB_SPONSOR_APPLY assigns it: the
  caller's own if they have one, else the operator of the trial they came by (its key, if the page kept one), else
  the operator of new Sponsors.
entities: [SysParam, QbTree, QbTreeNode, QbTreeNodeDef, QbTreeLit, QbTreeLitRevocation, QbPublicationCard,
  QbSponsorOperator, QbOperator, QbProspect]
datasets:
  SysParam: urn:jabiz:dataset:now:SysParam
  QbTree: urn:jabiz:dataset:default:QbTree
  QbTreeNode: urn:jabiz:dataset:default:QbTreeNode
  QbTreeNodeDef: urn:jabiz:dataset:default:QbTreeNodeDef
  QbTreeLit: urn:jabiz:dataset:me:QbTreeLit
  QbTreeLitRevocation: urn:jabiz:dataset:me:QbTreeLitRevocation
  QbPublicationCard: urn:jabiz:dataset:default:QbPublicationCard
  QbSponsorOperator: urn:jabiz:dataset:sponsor:QbSponsorOperator
  QbOperator: urn:jabiz:dataset:public:QbOperator
  QbProspect: urn:jabiz:dataset:public:QbProspect
params:
  at: { kind: { type: temporal, role: EVENT_TIME }, required: true, description: The time asked for (the page's now) }
  trialKey: { like: QbProspect.trialKey, description: "The trial the page remembers (?src=), if any" }
results:
  gated:         { kind: { type: bool } }
  open:          { kind: { type: bool } }
  treeId:        { kind: { type: text, maxLength: 36 } }
  nodeId:        { kind: { type: text, maxLength: 36 } }
  nodeName:      { from: QbTreeNodeDef.name }
  publicationId: { kind: { type: text, maxLength: 36 } }
  questions:     { kind: { type: numeric, precision: 5, scale: 0 } }
  operatorName:  { from: QbOperator.name }
list:
  key: [gated]
permissions: [qb.sponsor.me]
---*/
-- One row. The rule is tree.TreeGates's, as the apply process reads it (SponsorApplyGateIT compares): no parameter, no
-- gate (gated false, nothing to light); a parameter set names <treeId>/<nodeId> of a node in effect of a platform map
-- Takers light, open when the caller has a lit record of it without a revocation; a malformed one, or a node not in
-- effect, is closed for everyone. The publication is the newest live, public one bound to the node, as the App lists,
-- with the questions a Taker answers there (its pick count, else all; board S5 「答 5 题」).
WITH param AS (
    SELECT max(CAST(p.{{SysParam.value}} AS text)) AS value
    FROM {{SysParam}} p
    WHERE p.{{SysParam.paramKey}} = 'qb.tree.gate.sponsor-apply-node'
), named AS (
    SELECT coalesce(btrim(value), '') <> '' AS gated,
           CASE WHEN value ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                THEN split_part(value, '/', 1) END AS tree_id,
           CASE WHEN value ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                THEN split_part(value, '/', 2) END AS node_id
    FROM param
)
SELECT
    n.gated AS gated,
    (t.{{QbTree.treeId}} IS NOT NULL AND tn.{{QbTreeNode.nodeId}} IS NOT NULL AND EXISTS (
        SELECT 1 FROM {{QbTreeLit}} tl
        WHERE tl.{{QbTreeLit.subjectKind}} = 'USER'
          AND tl.{{QbTreeLit.treeId}} = n.tree_id AND tl.{{QbTreeLit.nodeId}} = n.node_id
          AND NOT EXISTS (SELECT 1 FROM {{QbTreeLitRevocation}} tr
                          WHERE tr.{{QbTreeLitRevocation.litId}} = CAST(tl.{{QbTreeLit.litId}} AS text)))) AS open,
    CAST(CASE WHEN tn.{{QbTreeNode.nodeId}} IS NOT NULL THEN n.tree_id END AS varchar(36)) AS treeId,
    CAST(CASE WHEN tn.{{QbTreeNode.nodeId}} IS NOT NULL THEN n.node_id END AS varchar(36)) AS nodeId,
    nd.{{QbTreeNodeDef.name}} AS nodeName,
    pc.publicationId AS publicationId,
    pc.questions AS questions,
    -- Only a name to show; QB_SPONSOR_APPLY assigns (a trial counts only on a first application, so the caller's own
    -- assignment comes first).
    coalesce(
        (SELECT o.{{QbOperator.name}} FROM {{QbSponsorOperator}} so
         JOIN {{QbOperator}} o ON CAST(o.{{QbOperator.operatorId}} AS text) = so.{{QbSponsorOperator.operatorId}} LIMIT 1),
        (SELECT o.{{QbOperator.name}} FROM {{QbProspect}} p
         JOIN {{QbOperator}} o ON CAST(o.{{QbOperator.operatorId}} AS text) = p.{{QbProspect.owner}}
         WHERE CAST(:trialKey AS text) IS NOT NULL AND p.{{QbProspect.trialKey}} = :trialKey LIMIT 1),
        (SELECT o.{{QbOperator.name}} FROM {{QbOperator}} o WHERE o.{{QbOperator.defaultForNew}} LIMIT 1)) AS operatorName
FROM named n
LEFT JOIN {{QbTree}} t
    ON CAST(t.{{QbTree.treeId}} AS text) = n.tree_id
   AND t.{{QbTree.ownerKind}} = 'PLATFORM' AND t.{{QbTree.subjectKind}} = 'TAKER' AND t.{{QbTree.status}} = 'ACTIVE'
LEFT JOIN {{QbTreeNode}} tn
    ON t.{{QbTree.treeId}} IS NOT NULL
   AND tn.{{QbTreeNode.treeId}} = n.tree_id AND tn.{{QbTreeNode.nodeId}} = n.node_id AND tn.{{QbTreeNode.active}}
LEFT JOIN {{QbTreeNodeDef}} nd
    ON tn.{{QbTreeNode.nodeId}} IS NOT NULL
   AND nd.{{QbTreeNodeDef.versionId}} = t.{{QbTree.currentVersionId}} AND nd.{{QbTreeNodeDef.nodeId}} = n.node_id
LEFT JOIN LATERAL (
    SELECT CAST(c.{{QbPublicationCard.publicationId}} AS varchar(36)) AS publicationId,
           CAST(coalesce(c.{{QbPublicationCard.pickCount}}, c.{{QbPublicationCard.questionCount}}) AS numeric(5, 0)) AS questions
    FROM {{QbPublicationCard}} c
    WHERE tn.{{QbTreeNode.nodeId}} IS NOT NULL
      AND c.{{QbPublicationCard.treeId}} = n.tree_id AND c.{{QbPublicationCard.treeNodeId}} = n.node_id
      AND c.{{QbPublicationCard.status}} = 'LIVE'
      AND c.{{QbPublicationCard.publisherKind}} = 'SPONSOR'
      AND NOT c.{{QbPublicationCard.forSponsors}}
      AND c.{{QbPublicationCard.audience}} = 'PUBLIC'
      AND c.{{QbPublicationCard.startAt}} <= :at AND :at < c.{{QbPublicationCard.endAt}}
    ORDER BY c.{{QbPublicationCard.startAt}} DESC, c.{{QbPublicationCard.publicationId}}
    LIMIT 1) pc ON true
