/*---
id: qb.app.platform-reward-states
description: "Where each of the taker's rewards paid by the platform stands (T1, board ⑯c): held back, free to transfer, or transferred"
entities: [LedgerEntry, LedgerAccount, LedgerTransaction, QbAttempt, QbPublicationCard, QbTopUp, SysParam]
datasets:
  LedgerEntry: urn:jabiz:dataset:taker:LedgerEntry
  QbAttempt: urn:jabiz:dataset:taker:QbAttempt
  QbPublicationCard: urn:jabiz:dataset:default:QbPublicationCard
  QbTopUp: urn:jabiz:dataset:default:QbTopUp
  SysParam: urn:jabiz:dataset:now:SysParam
params:
  at:       { kind: { type: temporal, role: EVENT_TIME }, required: true, description: Now }
  attempts: { kind: { type: text, maxLength: 36 }, list: true, required: true, description: The attempts asked for (the rows on the page) }
results:
  attemptId: { from: QbAttempt.attemptId }
  amount:    { kind: { type: monetary, currency: JPY, scale: 0 } }
  state:     { kind: { type: text, maxLength: 20 } }
  freeFrom:  { kind: { type: temporal, role: EVENT_TIME } }
permissions: [qb.me]
---*/
-- One row for each attempt asked for whose reward the platform paid into the caller's wallet: the amount that came in
-- (the reward less the commission, as qb.app.ledger shows it) and its state, by the rule of qb.app.wallet and
-- wallet.RewardHolds told reward by reward:
--   HELD          the reward is held back from transfers: posted within qb.transfer.hold-days before `at` (freeFrom is
--                 when it is free), or of a sponsor with an open dispute posted from the disputed payment on (no date:
--                 the taker is not told which sponsor);
--   TRANSFERRED   the money that left the wallet (transfers and entry fees, less what came back) took it: what left
--                 takes the free credits oldest first, so a reward is gone once all that left covers the free credits
--                 booked up to it;
--   TRANSFERABLE  otherwise (also a reward partly taken: what is left of it is still here).
-- What left is the credits that did not come back from a transfer less the balance (= the debits less the returns).
-- Without the parameter nothing is held by age, as qb.app.wallet says nothing then.
WITH hold AS (
    SELECT CAST(max(p.{{SysParam.value}}) AS int) AS days
    FROM {{SysParam}} p
    WHERE p.{{SysParam.paramKey}} = 'qb.transfer.hold-days' AND p.{{SysParam.value}} ~ '^[0-9]{1,3}$'),
disputed AS (
    SELECT u.{{QbTopUp.sponsorId}} AS sponsor, min(u.{{QbTopUp.paidAt}}) AS since
    FROM {{QbTopUp}} u
    WHERE u.{{QbTopUp.disputeStatus}} = 'OPEN'
    GROUP BY u.{{QbTopUp.sponsorId}}),
lines AS (
    SELECT e.{{LedgerEntry.direction}} AS l_direction, e.{{LedgerEntry.amount}} AS l_amount,
           e.{{LedgerEntry.dimension2}} AS publication, t.{{LedgerTransaction.bookingTime}} AS booked,
           t.{{LedgerTransaction.sourceEntity}} AS source
    FROM {{LedgerEntry}} e
    JOIN {{LedgerAccount}} a ON a.{{LedgerAccount.accountId}} = e.{{LedgerEntry.accountId}}
    JOIN {{LedgerTransaction}} t ON t.{{LedgerTransaction.transactionId}} = e.{{LedgerEntry.transactionId}}
    WHERE a.{{LedgerAccount.accountCode}} = '2120'),
credits AS (
    SELECT l.l_amount, l.booked,
           (l.source IN ('QbAttempt', 'QbReferral') AND d.since IS NOT NULL AND l.booked >= d.since)
               OR (l.source IN ('QbAttempt', 'QbReferral') AND h.days IS NOT NULL
                   AND l.booked > CAST(:at AS timestamptz) - make_interval(days => h.days)) AS held
    FROM lines l
    CROSS JOIN hold h
    LEFT JOIN {{QbPublicationCard}} c
        ON l.source IN ('QbAttempt', 'QbReferral')
       AND c.{{QbPublicationCard.publicationId}} = CASE WHEN l.publication ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                                                        THEN CAST(l.publication AS uuid) END
    LEFT JOIN disputed d ON d.sponsor = c.{{QbPublicationCard.publisherId}}
    WHERE l.l_direction = 'CREDIT' AND l.source IS DISTINCT FROM 'QbTransfer'),
gone AS (
    SELECT coalesce((SELECT sum(c.l_amount) FROM credits c), 0)
               - coalesce(sum(CASE WHEN l.l_direction = 'CREDIT' THEN l.l_amount ELSE -l.l_amount END), 0) AS l_gone
    FROM lines l),
rewards AS (
    SELECT m.{{QbAttempt.attemptId}} AS attempt_id,
           m.{{QbAttempt.reward}} - coalesce(m.{{QbAttempt.fee}}, 0) AS amount,
           m.{{QbAttempt.rewardPaidAt}} AS paid_at,
           d.since IS NOT NULL AND m.{{QbAttempt.rewardPaidAt}} >= d.since AS disputed,
           CASE WHEN h.days IS NOT NULL THEN m.{{QbAttempt.rewardPaidAt}} + make_interval(days => h.days) END AS free_from
    FROM {{QbAttempt}} m
    CROSS JOIN hold h
    JOIN {{QbPublicationCard}} c ON c.{{QbPublicationCard.publicationId}} = m.{{QbAttempt.publicationId}}
    LEFT JOIN disputed d ON d.sponsor = c.{{QbPublicationCard.publisherId}}
    WHERE m.{{QbAttempt.rewardStatus}} = 'PAID' AND m.{{QbAttempt.rewardPaidAt}} IS NOT NULL
      AND CAST(m.{{QbAttempt.attemptId}} AS text) = ANY(:attempts))
SELECT
    r.attempt_id AS attemptId,
    r.amount     AS amount,
    CAST(CASE
        WHEN r.disputed OR r.free_from > CAST(:at AS timestamptz) THEN 'HELD'
        WHEN (SELECT coalesce(sum(c.l_amount), 0) FROM credits c WHERE NOT c.held AND c.booked <= r.paid_at)
             <= g.l_gone THEN 'TRANSFERRED'
        ELSE 'TRANSFERABLE' END AS varchar(20)) AS state,
    CASE WHEN NOT r.disputed AND r.free_from > CAST(:at AS timestamptz) THEN r.free_from END AS freeFrom
FROM rewards r
CROSS JOIN gone g
