/*---
id: qb.sponsor.video-publication
description: >-
  Q127: one of the sponsor's own video publications in figures - the takers planned and the ones who watched, its
  times and its end, and its exposure fee (the amount frozen for each taker, what is set aside, charged and given back)
entities: [QbPublication, QbVideoView, QbPrepayment, QbExposureSettlement]
datasets:
  QbPublication: urn:jabiz:dataset:sponsor:QbPublication
  QbVideoView: urn:jabiz:dataset:default:QbVideoView
  QbPrepayment: urn:jabiz:dataset:sponsor:QbPrepayment
  QbExposureSettlement: urn:jabiz:dataset:sponsor:QbExposureSettlement
params:
  publicationId: { like: QbPublication.publicationId, required: true, description: "The video publication" }
results:
  viewsPlanned:    { from: QbPublication.viewsPlanned }
  views:           { kind: { type: numeric, precision: 12, scale: 0 } }
  billable:        { kind: { type: numeric, precision: 12, scale: 0 } }
  remaining:       { kind: { type: numeric, precision: 12, scale: 0 } }
  endAt:           { from: QbPublication.endAt }
  openEnded:       { kind: { type: bool } }
  status:          { from: QbPublication.status }
  endReason:       { from: QbPublication.endReason }
  endedAt:         { from: QbPublication.endedAt }
  unit:            { from: QbPublication.exposureUnit }
  atFloor:         { kind: { type: bool } }
  frozen:          { kind: { type: monetary, currency: JPY, scale: 0 } }
  charged:         { kind: { type: monetary, currency: JPY, scale: 0 } }
  released:        { kind: { type: monetary, currency: JPY, scale: 0 } }
  releasedAt:      { from: QbPrepayment.releasedAt }
  questionsQuizId: { from: QbPublication.questionsQuizId }
permissions: [qb.sponsor.finance.read]
---*/
-- The publication through the caller's own view: another Sponsor's, or a quiz's, has no row. views: the takers who
-- watched (through the views' (publication, viewed_at) index); billable: the ones the exposure fee counts, no more
-- than were planned. openEnded: it gave no end (a draft without one; on, the longest run, 366 days from its start:
-- publishing.VideoReadiness.endOf). unit: the amount frozen for each taker, none when it pays no exposure fee (the
-- switch off at its submission, or its Sponsor on the free list); atFloor: the amount is the operator's distribution
-- floor, as every video publication's is (kept for the page). frozen: what the submission and the top-ups set aside,
-- with tax; charged: what the settlements charged, with tax; released: what went back after the end.
SELECT p.{{QbPublication.viewsPlanned}} AS viewsPlanned, x.views AS views,
       least(x.views, coalesce(p.{{QbPublication.viewsPlanned}}, 0)) AS billable,
       greatest(coalesce(p.{{QbPublication.viewsPlanned}}, 0) - x.views, 0) AS remaining,
       p.{{QbPublication.endAt}} AS endAt,
       (p.{{QbPublication.endAt}} IS NULL
        OR p.{{QbPublication.endAt}} = p.{{QbPublication.startAt}} + interval '366 days') AS openEnded,
       p.{{QbPublication.status}} AS status, p.{{QbPublication.endReason}} AS endReason,
       p.{{QbPublication.endedAt}} AS endedAt, p.{{QbPublication.exposureUnit}} AS unit,
       CASE WHEN p.{{QbPublication.exposureUnit}} IS NULL THEN NULL ELSE true END AS atFloor,
       coalesce(f.{{QbPrepayment.amount}}, 0) AS frozen, coalesce(s.charged, 0) AS charged,
       CASE WHEN f.{{QbPrepayment.status}} = 'RELEASED'
            THEN greatest(f.{{QbPrepayment.amount}} - coalesce(s.charged, 0), 0) ELSE 0 END AS released,
       f.{{QbPrepayment.releasedAt}} AS releasedAt, p.{{QbPublication.questionsQuizId}} AS questionsQuizId
FROM {{QbPublication}} p
CROSS JOIN LATERAL (SELECT count(*) AS views FROM {{QbVideoView}} v
                    WHERE v.{{QbVideoView.publicationId}} = CAST(p.{{QbPublication.publicationId}} AS text)) x
-- One prepayment: each submission makes its own (one sent back or withdrawn from review was released), so the one
-- that counts is the open one, else the newest.
LEFT JOIN LATERAL (SELECT a.{{QbPrepayment.amount}}, a.{{QbPrepayment.status}}, a.{{QbPrepayment.releasedAt}}
                   FROM {{QbPrepayment}} a
                   WHERE a.{{QbPrepayment.publicationId}} = CAST(p.{{QbPublication.publicationId}} AS text)
                     AND a.{{QbPrepayment.purpose}} = 'EXPOSURE'
                   ORDER BY (a.{{QbPrepayment.status}} = 'OPEN') DESC, a.{{QbPrepayment.frozenAt}} DESC
                   LIMIT 1) f ON true
LEFT JOIN LATERAL (SELECT sum(d.{{QbExposureSettlement.total}}) AS charged
                   FROM {{QbExposureSettlement}} d
                   WHERE d.{{QbExposureSettlement.publicationId}} = CAST(p.{{QbPublication.publicationId}} AS text)) s
    ON true
WHERE p.{{QbPublication.publicationId}} = :publicationId
  AND p.{{QbPublication.form}} = 'VIDEO'
