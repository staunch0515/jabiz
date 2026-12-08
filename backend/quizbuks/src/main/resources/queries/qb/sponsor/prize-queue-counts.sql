/*---
id: qb.sponsor.prize-queue-counts
description: "Q119e (board S15–17): how many prizes wait for the sponsor, in all and by the filter chips (the rows of qb.sponsor.prize-queue)"
entities: [QbRedemption, QbCashReward, QbDigitalPrize]
datasets:
  QbRedemption: urn:jabiz:dataset:sponsor:QbRedemption
  QbCashReward: urn:jabiz:dataset:sponsor:QbCashReward
  QbDigitalPrize: urn:jabiz:dataset:sponsor:QbDigitalPrize
params:
  at: { kind: { type: temporal, role: EVENT_TIME }, required: true, description: "The client's now (minute): a counter claim past its confirmBy no longer waits (S-5)" }
results:
  waiting:  { kind: { type: numeric, precision: 9, scale: 0 } }
  store:    { kind: { type: numeric, precision: 9, scale: 0 } }
  cash:     { kind: { type: numeric, precision: 9, scale: 0 } }
  digital:  { kind: { type: numeric, precision: 9, scale: 0 } }
  disputes: { kind: { type: numeric, precision: 9, scale: 0 } }
  lapsed:   { kind: { type: numeric, precision: 9, scale: 0 } }
permissions: [qb.publication.write]
---*/
-- The same conditions as qb.sponsor.prize-queue (PrizeQueueIT compares them); a disputed prize is counted under
-- disputes only. waiting is all of them. lapsed is not waiting: counter claims past their confirmBy that the
-- qb.redemption-lapse job has not handed back yet (it runs every 10 minutes); S15's grey line says they went back.
WITH s AS (
    SELECT count(*) FILTER (WHERE r.{{QbRedemption.confirmBy}} IS NULL
                              OR r.{{QbRedemption.confirmBy}} > CAST(:at AS timestamptz)) AS n,
           count(*) FILTER (WHERE r.{{QbRedemption.confirmBy}} <= CAST(:at AS timestamptz)) AS l
    FROM {{QbRedemption}} r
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
       k.d + g.d                   AS disputes,
       s.l                         AS lapsed
FROM s, k, g
