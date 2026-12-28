/*---
id: qb.admin.video-publication-fee
description: >-
  Q127 F: the exposure fee of one exposure video in amounts, for finance - what its submission and top-ups set aside
  (with tax), what the settlements charged (with tax), and what went back after its end
entities: [QbPublication, QbPrepayment, QbExposureSettlement]
datasets:
  QbPublication: urn:jabiz:dataset:default:QbPublication
  QbPrepayment: urn:jabiz:dataset:default:QbPrepayment
  QbExposureSettlement: urn:jabiz:dataset:default:QbExposureSettlement
params:
  publicationId: { like: QbPublication.publicationId, required: true, description: "The video publication" }
results:
  publicationId: { from: QbPublication.publicationId }
  frozen:        { kind: { type: monetary, currency: JPY, scale: 0 } }
  charged:       { kind: { type: monetary, currency: JPY, scale: 0 } }
  released:      { kind: { type: monetary, currency: JPY, scale: 0 } }
  releasedAt:    { from: QbPrepayment.releasedAt }
personal: none
list:
  key: [publicationId]
permissions: [qb.admin.finance.read]
---*/
-- The same three amounts the Sponsor's own page shows (qb.sponsor.video-publication), read through the
-- administrators' views. One prepayment: each submission makes its own (one sent back or withdrawn from review was
-- released), so the one that counts is the open one, else the newest.
SELECT p.{{QbPublication.publicationId}} AS publicationId,
       coalesce(f.{{QbPrepayment.amount}}, 0) AS frozen, coalesce(s.charged, 0) AS charged,
       CASE WHEN f.{{QbPrepayment.status}} = 'RELEASED'
            THEN greatest(f.{{QbPrepayment.amount}} - coalesce(s.charged, 0), 0) ELSE 0 END AS released,
       f.{{QbPrepayment.releasedAt}} AS releasedAt
FROM {{QbPublication}} p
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
