/*---
id: qb.sponsor.money-ledger
description: >-
  Q119f (S24): everything that went into and out of the Sponsor's three accounts in a period, newest first - the
  Kudos wallet, the platform fee account (its cash, its granted credit and what publications set aside of it) and the
  AI credit - one row per posting and account, each with the balance after it; a publication's rewards of the same
  hour in one row
entities: [LedgerEntry, LedgerAccount, LedgerTransaction, QbPublication, QbAttempt, QbProfile, QbTopUp, QbFeeCharge, QbFeeInvoice, QbRewardTier]
datasets:
  LedgerEntry: urn:jabiz:dataset:sponsor:LedgerEntry
  QbPublication: urn:jabiz:dataset:sponsor:QbPublication
  QbAttempt: urn:jabiz:dataset:default:QbAttempt
  QbProfile: urn:jabiz:dataset:default:QbProfile
  QbTopUp: urn:jabiz:dataset:sponsor:QbTopUp
  QbFeeCharge: urn:jabiz:dataset:sponsor:QbFeeCharge
  QbFeeInvoice: urn:jabiz:dataset:sponsor:QbFeeInvoice
  QbRewardTier: urn:jabiz:dataset:sponsor:QbRewardTier
params:
  from:          { kind: { type: temporal, role: EVENT_TIME }, required: true, description: The period's start (the month's first moment) }
  to:            { kind: { type: temporal, role: EVENT_TIME }, required: true, description: The period's end (excluded) }
  account:       { kind: { type: text, maxLength: 10 }, description: "Only WALLET, FEE (with what is set aside: RESERVED) or AI" }
  publicationId: { like: QbPublication.publicationId, description: Only the rows of this publication }
  userKey:       { kind: { type: text, maxLength: 32 }, description: "Only the rewards of the taker with this key (the rows' userKey; each reward a row of its own)" }
results:
  rowKey:          { kind: { type: text, maxLength: 120 } }
  kind:            { kind: { type: text, maxLength: 20 } }
  account:         { kind: { type: text, maxLength: 10 } }
  occurredAt:      { kind: { type: temporal, role: EVENT_TIME } }
  amount:          { kind: { type: monetary, currency: JPY, scale: 0 } }
  balance:         { kind: { type: monetary, currency: JPY, scale: 0 } }
  entries:         { kind: { type: numeric, precision: 9, scale: 0 } }
  takers:          { kind: { type: numeric, precision: 9, scale: 0 } }
  publicationId:   { from: QbPublication.publicationId }
  publicationName: { from: QbPublication.name }
  userKey:         { kind: { type: text, maxLength: 32 } }
  userName:        { from: QbProfile.displayName }
  score:           { from: QbAttempt.score }
  fullScore:       { from: QbAttempt.fullScore }
  tierFrom:        { from: QbRewardTier.fromScore }
  topUpId:         { from: QbTopUp.topUpId }
  topUpMethod:     { from: QbTopUp.method }
  topUpStatus:     { from: QbTopUp.status }
  feeKind:         { from: QbFeeCharge.kind }
  feePeriod:       { kind: { type: text, maxLength: 20 } }
  invoiceId:       { from: QbFeeInvoice.invoiceId }
  invoiceAutoPaid: { from: QbFeeInvoice.autoPaid }
list:
  sorts:   [occurredAt]
  defaultSort: { field: occurredAt, asc: false }
  key: [rowKey]
permissions: [qb.sponsor.finance.read]
---*/
-- The Sponsor's own ledger lines only (the dataset's scope: the party, dimension1, is the caller). The four
-- "accounts" are the ledger's: WALLET = 2110; FEE = 2160 (cash) + 2190 (granted credit), the fee account as the
-- Sponsor's "Today" shows it (available, wallet/api.ts feeAccountAvailable); RESERVED = 2180 set aside for a
-- publication's fees (shown with the fee account); AI = 2180 bought as AI credit (the purpose, dimension3, AI). A
-- posting's lines on one account are one movement (a fee paid from the credit and the cash at once: one row); its
-- lines on two (Kudos bought with cash) are two rows, each with its own account's balance. The balance after a row is
-- the account's balance before the period (one sum) plus the period's movements up to it, in booking order.
-- What a movement is (kind) follows the posting's source and its sign, as qb.admin.monthly classifies the same
-- postings (Q119f; MoneyLedgerKindsTest lists every source that posts to these accounts). The block between the two
-- markers is the same in qb.sponsor.money-ledger-summary (MoneyLedgerKindsTest compares them).
-- Rewards (and referral rewards) of one publication in one clock hour are one row (the board's "学分奖励 · 5 笔"):
-- its amount their sum, its balance the one after the last of them; the taker, score and key only when it is one.
-- Asked for one taker (userKey, md5(sponsor : user) as qb.sponsor.transactions), each reward is a row of its own.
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
, grouped AS (
    SELECT CASE WHEN k.kind IN ('REWARD', 'REFERRAL') AND CAST(:userKey AS text) IS NULL
                THEN k.kind || ':' || coalesce(k.pub, '') || ':' || to_char(date_trunc('hour', k.at), 'YYYYMMDDHH24')
                ELSE CAST(k.tx AS text) || ':' || k.bucket END AS row_key,
           k.*,
           a.{{QbAttempt.userId}} AS taker_id
    FROM kinds k
    LEFT JOIN {{QbAttempt}} a ON k.src = 'QbAttempt' AND CAST(a.{{QbAttempt.attemptId}} AS text) = k.sid),
shown AS (
    SELECT g.row_key,
           min(g.kind)                                             AS kind,
           min(g.bucket)                                           AS bucket,
           max(g.at)                                               AS occurred_at,
           sum(g.net)                                              AS amount,
           (array_agg(g.balance ORDER BY g.at DESC, g.tx DESC))[1] AS balance,
           count(*)                                                AS entries,
           count(DISTINCT g.taker_id)                              AS takers,
           min(g.pub)                                              AS pub,
           min(g.src)                                              AS src,
           CASE WHEN count(*) = 1 THEN min(g.sid) END              AS sid
    FROM grouped g
    GROUP BY g.row_key)
SELECT
    CAST(x.row_key AS varchar(120))                AS rowKey,
    CAST(x.kind AS varchar(20))                    AS kind,
    CAST(x.bucket AS varchar(10))                  AS account,
    x.occurred_at                                  AS occurredAt,
    x.amount                                       AS amount,
    x.balance                                      AS balance,
    CAST(x.entries AS numeric(9, 0))               AS entries,
    CAST(x.takers AS numeric(9, 0))                AS takers,
    p.{{QbPublication.publicationId}}              AS publicationId,
    p.{{QbPublication.name}}                       AS publicationName,
    CAST(CASE WHEN m.{{QbAttempt.userId}} IS NOT NULL
              THEN md5(p.{{QbPublication.publisherId}} || ':' || m.{{QbAttempt.userId}}) END AS varchar(32)) AS userKey,
    u.{{QbProfile.displayName}}                    AS userName,
    m.{{QbAttempt.score}}                          AS score,
    m.{{QbAttempt.fullScore}}                      AS fullScore,
    rt.{{QbRewardTier.fromScore}}                  AS tierFrom,
    tu.{{QbTopUp.topUpId}}                         AS topUpId,
    tu.{{QbTopUp.method}}                          AS topUpMethod,
    tu.{{QbTopUp.status}}                          AS topUpStatus,
    fc.{{QbFeeCharge.kind}}                        AS feeKind,
    CAST(coalesce(fc.{{QbFeeCharge.period}}, fi.{{QbFeeInvoice.period}}, fci.{{QbFeeInvoice.period}}) AS varchar(20))
                                                   AS feePeriod,
    coalesce(fi.{{QbFeeInvoice.invoiceId}}, fci.{{QbFeeInvoice.invoiceId}}) AS invoiceId,
    coalesce(fi.{{QbFeeInvoice.autoPaid}}, fci.{{QbFeeInvoice.autoPaid}}) AS invoiceAutoPaid
FROM shown x
LEFT JOIN {{QbPublication}} p ON CAST(p.{{QbPublication.publicationId}} AS text) = x.pub
LEFT JOIN {{QbAttempt}} m ON x.src = 'QbAttempt' AND CAST(m.{{QbAttempt.attemptId}} AS text) = x.sid
LEFT JOIN {{QbProfile}} u ON u.{{QbProfile.userId}} = m.{{QbAttempt.userId}}
LEFT JOIN {{QbRewardTier}} rt ON CAST(rt.{{QbRewardTier.tierId}} AS text) = m.{{QbAttempt.tierId}}
LEFT JOIN {{QbTopUp}} tu ON x.src = 'QbTopUp' AND CAST(tu.{{QbTopUp.topUpId}} AS text) = x.sid
LEFT JOIN {{QbFeeCharge}} fc ON x.src = 'QbFeeCharge' AND CAST(fc.{{QbFeeCharge.chargeId}} AS text) = x.sid
LEFT JOIN {{QbFeeInvoice}} fi ON x.src = 'QbFeeInvoice' AND CAST(fi.{{QbFeeInvoice.invoiceId}} AS text) = x.sid
LEFT JOIN {{QbFeeInvoice}} fci ON x.src = 'QbFeeCharge' AND fci.{{QbFeeInvoice.chargeId}} = x.sid
WHERE (CAST(:account AS text) IS NULL OR x.bucket = CAST(:account AS text)
       OR (CAST(:account AS text) = 'FEE' AND x.bucket = 'RESERVED'))
  AND (CAST(:publicationId AS uuid) IS NULL OR x.pub = CAST(CAST(:publicationId AS uuid) AS text))
  AND (CAST(:userKey AS text) IS NULL
       OR md5(p.{{QbPublication.publisherId}} || ':' || m.{{QbAttempt.userId}}) = CAST(:userKey AS text))
