/*---
id: qb.app.platform-gates
description: >-
  Q123a (boards ㊹ ㊹d ㊹e): the gate of the platform map Takers light that becoming a scholar goes through, one row:
  scholar (qb.tree.gate.scholar-node, "正式身份": answering Sponsors' quizzes). Q124: becoming a Sponsor is no longer a
  node (qb.app.become-sponsor). Whether the gate's parameter is set, whether it is
  open to the caller and since when, the node and its map, and the publication bound to the node that takes new
  attempts now (where "开始挑战" leads; none: nothing to answer yet).
entities: [SysParam, QbTree, QbTreeVersion, QbTreeNode, QbTreeNodeDef, QbTreeLit, QbTreeLitRevocation, QbPublicationCard]
datasets:
  SysParam: urn:jabiz:dataset:now:SysParam
  QbTree: urn:jabiz:dataset:default:QbTree
  QbTreeVersion: urn:jabiz:dataset:default:QbTreeVersion
  QbTreeNode: urn:jabiz:dataset:default:QbTreeNode
  QbTreeNodeDef: urn:jabiz:dataset:default:QbTreeNodeDef
  QbTreeLit: urn:jabiz:dataset:me:QbTreeLit
  QbTreeLitRevocation: urn:jabiz:dataset:me:QbTreeLitRevocation
  QbPublicationCard: urn:jabiz:dataset:default:QbPublicationCard
params:
  at: { kind: { type: temporal, role: EVENT_TIME }, required: true, description: The time the page is for (the client's now) }
results:
  gate:          { kind: { type: text, maxLength: 20 } }
  enabled:       { kind: { type: bool } }
  gateOpen:      { kind: { type: bool } }
  litAt:         { from: QbTreeLit.litAt }
  treeId:        { kind: { type: text, maxLength: 36 } }
  nodeId:        { kind: { type: text, maxLength: 36 } }
  treeName:      { kind: { type: text } }
  nodeName:      { kind: { type: text } }
  publicationId: { from: QbPublicationCard.publicationId }
list:
  key: [gate]
permissions: [qb.play]
---*/
-- The gate's rule is tree.TreeGates's, as qb.app.referrer-gate reads it: the parameter names <treeId>/<nodeId> of a
-- node in effect of a platform map Takers light, and the caller has a lit record of it without a revocation; a
-- malformed parameter names nothing (closed). enabled is whether the parameter is there at all: the scholar gate is
-- off (everyone a scholar) while it is not (Q123a, the requester's decision of 2026-12-05; play.ScholarGate), unlike
-- the other gates, which are closed then. The publication: live, within its time, the App's (a Sponsor's, not a
-- challenge), open to everyone; the earliest started if there are more.
-- Every text in the caller's interface language (:__language, 17zz61), else its author's original (qb_text, V176/V178;
-- the three languages, package 3): the map is the platform's, whose own texts are Chinese
-- (content.QbTexts.PLATFORM_ORIGINAL).
WITH keys(gate, param_key) AS (
    VALUES ('scholar', 'qb.tree.gate.scholar-node')
),
named AS (
    SELECT k.gate,
           (p.{{SysParam.paramKey}} IS NOT NULL AND coalesce(CAST(p.{{SysParam.value}} AS text), '') <> '') AS enabled,
           CASE WHEN CAST(p.{{SysParam.value}} AS text) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                THEN split_part(CAST(p.{{SysParam.value}} AS text), '/', 1) END AS tree_id,
           CASE WHEN CAST(p.{{SysParam.value}} AS text) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                THEN split_part(CAST(p.{{SysParam.value}} AS text), '/', 2) END AS node_id
    FROM keys k
    LEFT JOIN {{SysParam}} p ON p.{{SysParam.paramKey}} = k.param_key
)
SELECT
    n.gate AS gate,
    n.enabled AS enabled,
    (tn.{{QbTreeNode.nodeId}} IS NOT NULL AND lit.litAt IS NOT NULL) AS gateOpen,
    CASE WHEN tn.{{QbTreeNode.nodeId}} IS NOT NULL THEN lit.litAt END AS litAt,
    CASE WHEN tn.{{QbTreeNode.nodeId}} IS NOT NULL THEN n.tree_id END AS treeId,
    CASE WHEN tn.{{QbTreeNode.nodeId}} IS NOT NULL THEN n.node_id END AS nodeId,
    CASE WHEN tn.{{QbTreeNode.nodeId}} IS NOT NULL
         THEN qb_text(CAST(tv.{{QbTreeVersion.name}} AS jsonb), CAST(:__language AS text), 'zh') END AS treeName,
    qb_text(CAST(nd.{{QbTreeNodeDef.name}} AS jsonb), CAST(:__language AS text), 'zh') AS nodeName,
    (SELECT c.{{QbPublicationCard.publicationId}} FROM {{QbPublicationCard}} c
     WHERE tn.{{QbTreeNode.nodeId}} IS NOT NULL
       AND c.{{QbPublicationCard.treeId}} = n.tree_id AND c.{{QbPublicationCard.treeNodeId}} = n.node_id
       AND c.{{QbPublicationCard.publisherKind}} = 'SPONSOR' AND NOT c.{{QbPublicationCard.forSponsors}}
       AND c.{{QbPublicationCard.audience}} = 'PUBLIC'
       -- S11q: a link-only publication is opened from its QR code or link only, never listed.
       AND c.{{QbPublicationCard.placement}} = 'FEED'
       -- Q127: a video publication is in no list yet (its own lists come with the takers' pages, package C).
       AND c.{{QbPublicationCard.kind}} <> 'VIDEO'
       AND c.{{QbPublicationCard.status}} = 'LIVE'
       AND c.{{QbPublicationCard.startAt}} <= :at AND :at < c.{{QbPublicationCard.endAt}}
     ORDER BY c.{{QbPublicationCard.startAt}}, c.{{QbPublicationCard.publicationId}}
     LIMIT 1) AS publicationId
FROM named n
LEFT JOIN {{QbTree}} t
    ON n.tree_id IS NOT NULL AND CAST(t.{{QbTree.treeId}} AS text) = n.tree_id
   AND t.{{QbTree.ownerKind}} = 'PLATFORM' AND t.{{QbTree.subjectKind}} = 'TAKER' AND t.{{QbTree.status}} = 'ACTIVE'
LEFT JOIN {{QbTreeVersion}} tv
    ON t.{{QbTree.treeId}} IS NOT NULL AND tv.{{QbTreeVersion.versionId}} = t.{{QbTree.currentVersionId}}
LEFT JOIN {{QbTreeNode}} tn
    ON t.{{QbTree.treeId}} IS NOT NULL
   AND tn.{{QbTreeNode.treeId}} = n.tree_id AND tn.{{QbTreeNode.nodeId}} = n.node_id AND tn.{{QbTreeNode.active}}
LEFT JOIN {{QbTreeNodeDef}} nd
    ON tn.{{QbTreeNode.nodeId}} IS NOT NULL
   AND nd.{{QbTreeNodeDef.versionId}} = t.{{QbTree.currentVersionId}} AND nd.{{QbTreeNodeDef.nodeId}} = n.node_id
LEFT JOIN LATERAL (
    SELECT min(tl.{{QbTreeLit.litAt}}) AS litAt FROM {{QbTreeLit}} tl
    WHERE tl.{{QbTreeLit.subjectKind}} = 'USER'
      AND tl.{{QbTreeLit.treeId}} = n.tree_id AND tl.{{QbTreeLit.nodeId}} = n.node_id
      AND NOT EXISTS (SELECT 1 FROM {{QbTreeLitRevocation}} tr
                      WHERE tr.{{QbTreeLitRevocation.litId}} = CAST(tl.{{QbTreeLit.litId}} AS text))) lit ON true
