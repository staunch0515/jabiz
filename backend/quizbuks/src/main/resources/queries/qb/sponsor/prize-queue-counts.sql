/*---
id: qb.sponsor.prize-queue-counts
description: "Q119e (board S15–17): how many prizes wait for the sponsor, in all and by the filter chips (the rows of qb.sponsor.prize-queue)"
entities: [QbRedemption, QbCashReward, QbDigitalPrize]
datasets:
  QbRedemption: urn:jabiz:dataset:sponsor:QbRedemption
  QbCashReward: urn:jabiz:dataset:sponsor:QbCashReward
  QbDigitalPrize: urn:jabiz:dataset:sponsor:QbDigitalPrize
results:
  waiting:  { kind: { type: numeric, precision: 9, scale: 0 } }
  store:    { kind: { type: numeric, precision: 9, scale: 0 } }
  cash:     { kind: { type: numeric, precision: 9, scale: 0 } }
  digital:  { kind: { type: numeric, precision: 9, scale: 0 } }
  disputes: { kind: { type: numeric, precision: 9, scale: 0 } }
permissions: [qb.publication.write]
---*/
-- The same conditions as qb.sponsor.prize-queue (PrizeQueueIT compares them); a disputed prize is counted under
-- disputes only. waiting is all of them.
WITH s AS (
    SELECT count(*) AS n FROM {{QbRedemption}} r
    WHERE r.{{QbRedemption.status}} = 'CLAIMED' AND r.{{QbRedemption.fulfillerId}} IS NULL),
k AS (
    SELECT count(*) FILTER (WHERE k.{{QbCashReward.status}} IN ('DUE', 'OVERDUE')) AS n,
           count(*) FILTER (WHERE k.{{QbCashReward.status}} = 'DISPUTED') AS d
    FROM {{QbCashReward}} k WHERE k.{{QbCashReward.status}} IN ('DUE', 'OVERDUE', 'DISPUTED')),
g AS (
    SELECT count(*) FILTER (WHERE g.{{QbDigitalPrize.status}} IN ('DUE', 'OVERDUE')) AS n,
           count(*) FILTER (WHERE g.{{QbDigitalPrize.status}} = 'DISPUTED') AS d
    FROM {{QbDigitalPrize}} g WHERE g.{{QbDigitalPrize.status}} IN ('DUE', 'OVERDUE', 'DISPUTED'))
SELECT s.n + k.n + k.d + g.n + g.d AS waiting,
       s.n                         AS store,
       k.n                         AS cash,
       g.n                         AS digital,
       k.d + g.d                   AS disputes
FROM s, k, g
