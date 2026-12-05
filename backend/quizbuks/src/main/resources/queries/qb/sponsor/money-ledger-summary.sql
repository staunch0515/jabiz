/*---
id: qb.sponsor.money-ledger-summary
description: >-
  Q119f (S24): the totals over the rows of qb.sponsor.money-ledger in a period - what came in, the rewards paid, the
  platform fees and the AI credit used - and each account's balance at the period's start and end
entities: [LedgerEntry, LedgerAccount, LedgerTransaction]
datasets:
  LedgerEntry: urn:jabiz:dataset:sponsor:LedgerEntry
params:
  from: { kind: { type: temporal, role: EVENT_TIME }, required: true, description: The period's start }
  to:   { kind: { type: temporal, role: EVENT_TIME }, required: true, description: The period's end (excluded) }
results:
  incoming:       { kind: { type: monetary, currency: JPY, scale: 0 } }
  incomingYen:    { kind: { type: monetary, currency: JPY, scale: 0 } }
  rewards:        { kind: { type: monetary, currency: JPY, scale: 0 } }
  platformFees:   { kind: { type: monetary, currency: JPY, scale: 0 } }
  aiUsage:        { kind: { type: monetary, currency: JPY, scale: 0 } }
  walletOpening:  { kind: { type: monetary, currency: JPY, scale: 0 } }
  walletClosing:  { kind: { type: monetary, currency: JPY, scale: 0 } }
  feeOpening:     { kind: { type: monetary, currency: JPY, scale: 0 } }
  feeClosing:     { kind: { type: monetary, currency: JPY, scale: 0 } }
  aiOpening:      { kind: { type: monetary, currency: JPY, scale: 0 } }
  aiClosing:      { kind: { type: monetary, currency: JPY, scale: 0 } }
permissions: [qb.sponsor.finance.read]
---*/
-- One row. The block between the markers is qb.sponsor.money-ledger's, word for word (MoneyLedgerKindsTest): the
-- totals are sums of its kinds, so the page's figures and its rows agree. Came in: top-ups (less those refunded or
-- taken back), what the operator moved in, settled entry fees, granted credit and anything else that came in, in two
-- sums by unit (Q119n, S24): `incoming` into the Kudos accounts, `incomingYen` into the platform fee account (its cash
-- and granted credit, written in yen since 2026-12-05), so a yen top-up is never shown as Kudos; moves
-- between the Sponsor's own accounts (Kudos bought or sold, set aside, AI credit bought) are not income or spending.
-- Rewards: the rewards and referral rewards paid less those that came back. Platform fees: paid from any account, less
-- those given back. AI used: the AI fees taken from the AI credit, less those given back. The fee account's balances
-- are its cash and granted credit (FEE), as the cards show; what is set aside (RESERVED) is a line of its own on them.
-- money-ledger:begin
WITH lines AS (
    SELECT e.{{LedgerEntry.transactionId}}            AS tx,
           t.{{LedgerTransaction.bookingTime}}        AS at,
           coalesce(t.{{LedgerTransaction.sourceEntity}}, '') AS src,
           t.{{LedgerTransaction.sourceId}}           AS sid,
           coalesce(t.{{LedgerTransaction.reference}}, '') AS ref,
           CASE WHEN a.{{LedgerAccount.accountCode}} = '2110' THEN 'WALLET'
                WHEN a.{{LedgerAccount.accountCode}} IN ('2160', '2190') THEN 'FEE'
                WHEN e.{{LedgerEntry.dimension3}} = 'AI' THEN 'AI'
                ELSE 'RESERVED' END                   AS bucket,
           e.{{LedgerEntry.dimension2}}               AS pub,
           CASE WHEN e.{{LedgerEntry.direction}} = 'CREDIT' THEN e.{{LedgerEntry.amount}}
                ELSE -e.{{LedgerEntry.amount}} END    AS net
    FROM {{LedgerEntry}} e
    JOIN {{LedgerAccount}} a ON a.{{LedgerAccount.accountId}} = e.{{LedgerEntry.accountId}}
    JOIN {{LedgerTransaction}} t ON t.{{LedgerTransaction.transactionId}} = e.{{LedgerEntry.transactionId}}
    WHERE a.{{LedgerAccount.accountCode}} IN ('2110', '2160', '2190', '2180')
      AND t.{{LedgerTransaction.bookingTime}} < CAST(:to AS timestamptz)),
opening AS (
    SELECT l.bucket, sum(l.net) AS v_open
    FROM lines l
    WHERE l.at < CAST(:from AS timestamptz)
    GROUP BY l.bucket),
moves AS (
    SELECT l.tx, l.bucket, l.at, l.src, l.sid, l.ref, max(l.pub) AS pub, sum(l.net) AS net
    FROM lines l
    WHERE l.at >= CAST(:from AS timestamptz)
    GROUP BY l.tx, l.bucket, l.at, l.src, l.sid, l.ref
    HAVING sum(l.net) <> 0),
running AS (
    SELECT m.*,
           coalesce(o.v_open, 0) + sum(m.net) OVER (PARTITION BY m.bucket ORDER BY m.at, m.tx
                                                     ROWS UNBOUNDED PRECEDING) AS balance,
           bool_or(m.bucket = 'AI') OVER (PARTITION BY m.tx) AS ai_tx
    FROM moves m
    LEFT JOIN opening o ON o.bucket = m.bucket),
kinds AS (
    SELECT r.*,
           CASE
               WHEN r.bucket = 'WALLET' AND r.src = 'QbAttempt' AND r.net < 0 THEN 'REWARD'
               WHEN r.bucket = 'WALLET' AND r.src = 'QbReferral' AND r.net < 0 THEN 'REFERRAL'
               WHEN r.bucket = 'WALLET' AND r.src IN ('QbAttempt', 'QbReferral') THEN 'REWARD_BACK'
               WHEN r.bucket IN ('WALLET', 'FEE') AND r.src = 'QbTopUp' AND r.net > 0 THEN 'TOP_UP'
               WHEN r.bucket IN ('WALLET', 'FEE') AND r.src = 'QbTopUp' THEN 'TOP_UP_BACK'
               WHEN r.src = 'QbKudosExchange' AND (r.bucket = 'WALLET') = (r.net > 0) THEN 'KUDOS_BUY'
               WHEN r.src = 'QbKudosExchange' THEN 'KUDOS_SELL'
               WHEN r.bucket = 'AI' AND r.src = 'QbPrepayment' AND r.net > 0 THEN 'AI_BUY'
               WHEN r.bucket = 'AI' AND r.src = 'QbPrepayment' THEN 'AI_BACK'
               WHEN r.bucket = 'AI' AND r.src IN ('QbFeeCharge', 'QbFeeInvoice') AND r.net < 0 THEN 'AI_USE'
               WHEN r.bucket = 'AI' AND r.src IN ('QbFeeCharge', 'QbFeeInvoice', 'QbFeeCreditNote') THEN 'AI_USE_BACK'
               WHEN r.bucket = 'FEE' AND r.src = 'QbPrepayment' AND r.ai_tx AND r.net < 0 THEN 'AI_BUY'
               WHEN r.bucket = 'FEE' AND r.src = 'QbPrepayment' AND r.ai_tx THEN 'AI_BACK'
               WHEN r.bucket IN ('FEE', 'RESERVED') AND r.src = 'QbPrepayment' AND (r.bucket = 'RESERVED') = (r.net > 0)
                    THEN 'RESERVE'
               WHEN r.bucket IN ('FEE', 'RESERVED') AND r.src = 'QbPrepayment' THEN 'RELEASE'
               WHEN r.bucket IN ('FEE', 'RESERVED') AND r.src IN ('QbFeeCharge', 'QbFeeInvoice') AND r.net < 0
                    THEN 'FEE_PAID'
               WHEN r.bucket IN ('FEE', 'RESERVED') AND r.src IN ('QbFeeCharge', 'QbFeeInvoice', 'QbFeeCreditNote')
                    THEN 'FEE_BACK'
               WHEN r.bucket = 'FEE' AND r.src = 'QbFeeCreditGrant' AND r.net > 0 THEN 'CREDIT_GRANTED'
               WHEN r.bucket = 'FEE' AND r.src = 'QbFeeCreditGrant' THEN 'CREDIT_EXPIRED'
               WHEN r.bucket = 'FEE' AND r.src = 'QbWallet' AND r.net > 0 THEN 'ENTRY_FEES'
               WHEN r.bucket = 'FEE' AND r.src = 'QbOperatorTransfer' AND r.net > 0 THEN 'OPERATOR_IN'
               WHEN r.net > 0 THEN 'OTHER_IN'
               ELSE 'OTHER_OUT'
           END AS kind
    FROM running r)
-- money-ledger:end
SELECT
    coalesce(sum(CASE WHEN k.kind IN ('TOP_UP', 'TOP_UP_BACK', 'OPERATOR_IN', 'ENTRY_FEES', 'CREDIT_GRANTED', 'OTHER_IN')
                       AND k.bucket <> 'FEE' THEN k.net END), 0)            AS incoming,
    coalesce(sum(CASE WHEN k.kind IN ('TOP_UP', 'TOP_UP_BACK', 'OPERATOR_IN', 'ENTRY_FEES', 'CREDIT_GRANTED', 'OTHER_IN')
                       AND k.bucket = 'FEE' THEN k.net END), 0)             AS incomingYen,
    coalesce(-sum(CASE WHEN k.kind IN ('REWARD', 'REFERRAL', 'REWARD_BACK') THEN k.net END), 0) AS rewards,
    coalesce(-sum(CASE WHEN k.kind IN ('FEE_PAID', 'FEE_BACK') THEN k.net END), 0)               AS platformFees,
    coalesce(-sum(CASE WHEN k.kind IN ('AI_USE', 'AI_USE_BACK') THEN k.net END), 0)              AS aiUsage,
    (SELECT coalesce(sum(o.v_open), 0) FROM opening o WHERE o.bucket = 'WALLET')                 AS walletOpening,
    (SELECT coalesce(sum(o.v_open), 0) FROM opening o WHERE o.bucket = 'WALLET')
        + coalesce(sum(CASE WHEN k.bucket = 'WALLET' THEN k.net END), 0)                         AS walletClosing,
    (SELECT coalesce(sum(o.v_open), 0) FROM opening o WHERE o.bucket = 'FEE')                    AS feeOpening,
    (SELECT coalesce(sum(o.v_open), 0) FROM opening o WHERE o.bucket = 'FEE')
        + coalesce(sum(CASE WHEN k.bucket = 'FEE' THEN k.net END), 0)                            AS feeClosing,
    (SELECT coalesce(sum(o.v_open), 0) FROM opening o WHERE o.bucket = 'AI')                     AS aiOpening,
    (SELECT coalesce(sum(o.v_open), 0) FROM opening o WHERE o.bucket = 'AI')
        + coalesce(sum(CASE WHEN k.bucket = 'AI' THEN k.net END), 0)                             AS aiClosing
FROM kinds k
