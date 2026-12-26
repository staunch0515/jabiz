/*---
id: qb.app.tree-upcoming
description: "P25 (board ⑱): the next issues of a series bound to the nodes of a knowledge graph Takers light, approved and not started yet (SCHEDULED), for a node waiting for one: \"等「一叶一山」第 4 期\". Only public publications of Sponsors in a series; a draft, one in review or an invited one is never told."
entities: [QbTree, QbPublicationCard]
datasets:
  QbTree: urn:jabiz:dataset:default:QbTree
  QbPublicationCard: urn:jabiz:dataset:default:QbPublicationCard
params:
  treeId: { like: QbTree.treeId, required: true, description: The graph }
results:
  nodeId:  { from: QbPublicationCard.treeNodeId }
  series:  { kind: { type: text, maxLength: 40 } }
  issueNo: { from: QbPublicationCard.issueNo }
  startAt: { from: QbPublicationCard.startAt }
list:
  sorts: [nodeId]
  defaultSort: { field: nodeId, asc: true }
  key: [nodeId]
permissions: [qb.play]
---*/
-- The same graphs as qb.app.tree (in effect, Takers light them). One row a node: its earliest scheduled issue. A
-- card exists only once a publication is approved (PublicationEditing.goingOn), so nothing in review shows here.
SELECT DISTINCT ON (c.{{QbPublicationCard.treeNodeId}})
    c.{{QbPublicationCard.treeNodeId}} AS nodeId,
    -- The series in the reader's interface language, else as the Sponsor wrote it (2026-12-16).
    CAST(qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'series', CAST(:__language AS text),
        c.{{QbPublicationCard.series}}) AS varchar(40)) AS series,
    c.{{QbPublicationCard.issueNo}}    AS issueNo,
    c.{{QbPublicationCard.startAt}}    AS startAt
FROM {{QbPublicationCard}} c
JOIN {{QbTree}} t ON CAST(t.{{QbTree.treeId}} AS text) = c.{{QbPublicationCard.treeId}}
WHERE CAST(t.{{QbTree.treeId}} AS text) = CAST(:treeId AS text)
  AND t.{{QbTree.status}} = 'ACTIVE' AND t.{{QbTree.subjectKind}} = 'TAKER'
  AND c.{{QbPublicationCard.status}} = 'SCHEDULED'
  AND c.{{QbPublicationCard.audience}} = 'PUBLIC'
  -- S11q: a link-only publication is opened from its QR code or link only, never listed.
  AND c.{{QbPublicationCard.placement}} = 'FEED'
  -- Q127: a video publication is in no list yet (its own lists come with the takers' pages, package C).
  AND c.{{QbPublicationCard.kind}} <> 'VIDEO'
  AND c.{{QbPublicationCard.publisherKind}} = 'SPONSOR'
  AND c.{{QbPublicationCard.series}} IS NOT NULL
  AND c.{{QbPublicationCard.treeNodeId}} IS NOT NULL
ORDER BY c.{{QbPublicationCard.treeNodeId}}, c.{{QbPublicationCard.startAt}}, c.{{QbPublicationCard.issueNo}}
