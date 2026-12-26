/*---
id: qb.sponsor.publication-prepayments
description: "What a Sponsor's publication set aside of their account for its fees (F-M5): each fee's prepayment, what it still holds, and when it was charged from or given back"
entities: [QbPrepayment]
datasets:
  QbPrepayment: urn:jabiz:dataset:sponsor:QbPrepayment
params:
  publicationId: { like: QbPrepayment.publicationId, required: true, description: The publication }
results:
  prepaymentId:  { from: QbPrepayment.prepaymentId }
  purpose:       { from: QbPrepayment.purpose }
  mode:          { from: QbPrepayment.mode }
  amount:        { from: QbPrepayment.amount }
  remaining:     { from: QbPrepayment.remaining }
  charged:       { kind: { type: monetary, currency: JPY, scale: 0 } }
  released:      { from: QbPrepayment.releasedAmount }
  status:        { from: QbPrepayment.status }
  frozenAt:      { from: QbPrepayment.frozenAt }
  chargedAt:     { from: QbPrepayment.chargedAt }
  releasedAt:    { from: QbPrepayment.releasedAt }
  releaseReason: { from: QbPrepayment.releaseReason }
list:
  sorts: [frozenAt]
  defaultSort: { field: frozenAt, asc: false }
  key: [prepaymentId]
permissions: [qb.sponsor.finance.read]
---*/
-- The dataset is the caller's own: another Sponsor's publication has no rows. Every submission's, newest first (a
-- publication withdrawn and submitted again has one given back and one held). charged: what was taken from it for
-- its fee (Q127): while it holds, what it no longer holds; once given back, what it did not give back - "remaining"
-- is 0 then, so it is not the difference. Empty for one given back before the amount was kept (V186): not known.
SELECT p.{{QbPrepayment.prepaymentId}} AS prepaymentId, p.{{QbPrepayment.purpose}} AS purpose,
       p.{{QbPrepayment.mode}} AS mode, p.{{QbPrepayment.amount}} AS amount,
       p.{{QbPrepayment.remaining}} AS remaining,
       CASE WHEN p.{{QbPrepayment.status}} = 'OPEN' THEN p.{{QbPrepayment.amount}} - p.{{QbPrepayment.remaining}}
            WHEN p.{{QbPrepayment.releasedAmount}} IS NOT NULL
            THEN p.{{QbPrepayment.amount}} - p.{{QbPrepayment.releasedAmount}} END AS charged,
       p.{{QbPrepayment.releasedAmount}} AS released, p.{{QbPrepayment.status}} AS status,
       p.{{QbPrepayment.frozenAt}} AS frozenAt, p.{{QbPrepayment.chargedAt}} AS chargedAt,
       p.{{QbPrepayment.releasedAt}} AS releasedAt, p.{{QbPrepayment.releaseReason}} AS releaseReason
FROM {{QbPrepayment}} p
WHERE p.{{QbPrepayment.publicationId}} = :publicationId
