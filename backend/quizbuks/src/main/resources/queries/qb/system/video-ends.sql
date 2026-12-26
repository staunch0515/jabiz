/*---
id: qb.system.video-ends
description: >-
  Q127: the video publications on (not ended) whose viewers reached the takers planned, the oldest first (the items of
  the job qb.video-ends; QB_PUBLICATION_VIEWS_END reads it again for its publication under its locks)
entities: [QbPublicationCard, QbVideoView]
datasets:
  QbPublicationCard: urn:jabiz:dataset:default:QbPublicationCard
  QbVideoView: urn:jabiz:dataset:default:QbVideoView
params:
  publicationId: { kind: { type: text, maxLength: 36 }, description: "Only this publication (the end's check under the locks); all when not given" }
results:
  publicationId: { from: QbPublicationCard.publicationId }
  wentOnAt:      { from: QbPublicationCard.wentOnAt }
  planned:       { from: QbPublicationCard.viewsPlanned }
  viewers:       { kind: { type: numeric, precision: 12, scale: 0 } }
list:
  sorts: [wentOnAt]
  defaultSort: { field: wentOnAt, asc: true }
  key: [publicationId]
permissions: [qb.publication.system]
---*/
-- Through the partial index on the cards with planned viewers (V185); each card's viewers through the views' unique
-- (publication, user) index: one row a taker, so the count is the takers charged for.
SELECT c.{{QbPublicationCard.publicationId}} AS publicationId, c.{{QbPublicationCard.wentOnAt}} AS wentOnAt,
       c.{{QbPublicationCard.viewsPlanned}} AS planned, v.viewers AS viewers
FROM {{QbPublicationCard}} c
CROSS JOIN LATERAL (
    SELECT count(*) AS viewers FROM {{QbVideoView}} w
    WHERE w.{{QbVideoView.publicationId}} = CAST(c.{{QbPublicationCard.publicationId}} AS text)) v
WHERE c.{{QbPublicationCard.viewsPlanned}} IS NOT NULL
  AND c.{{QbPublicationCard.status}} <> 'ENDED'
  AND v.viewers >= c.{{QbPublicationCard.viewsPlanned}}
  AND (CAST(:publicationId AS text) IS NULL
       OR CAST(c.{{QbPublicationCard.publicationId}} AS text) = CAST(:publicationId AS text))
