/*---
id: qb.sponsor.publication-prizes
description: "Q119s (board S12): of one publication's prizes collected at the counter, how many were handed over and how many claims wait for the sponsor's confirmation (「9 份已领 · 3 份等你确认」)"
entities: [QbRedemption]
datasets:
  QbRedemption: urn:jabiz:dataset:sponsor:QbRedemption
params:
  publicationId: { like: QbRedemption.publicationId, required: true }
  at: { kind: { type: temporal, role: EVENT_TIME }, required: true, description: "The client's now (minute): a counter claim past its confirmBy no longer waits (S-5)" }
results:
  collected: { kind: { type: numeric, precision: 9, scale: 0 } }
  waiting:   { kind: { type: numeric, precision: 9, scale: 0 } }
permissions: [qb.publication.write]
---*/
-- Only the prizes a pass won (the tile counts the winners; a referral reward is the sharing's). Waiting is the same
-- condition as the 领奖 queue's in-store rows (qb.sponsor.prize-queue): a claim another sponsor hands over is not the
-- sponsor's to confirm, and one past its confirmBy waits no more (S-5). Another sponsor's publication reads 0 / 0 (the dataset's scope).
SELECT
    count(*) FILTER (WHERE r.{{QbRedemption.status}} = 'REDEEMED') AS collected,
    count(*) FILTER (WHERE r.{{QbRedemption.status}} = 'CLAIMED'
                       AND r.{{QbRedemption.fulfillerId}} IS NULL
                       AND (r.{{QbRedemption.confirmBy}} IS NULL
                            OR r.{{QbRedemption.confirmBy}} > CAST(:at AS timestamptz))) AS waiting
FROM {{QbRedemption}} r
WHERE r.{{QbRedemption.publicationId}} = :publicationId
  AND coalesce(r.{{QbRedemption.sourceKind}}, 'ATTEMPT') = 'ATTEMPT'
