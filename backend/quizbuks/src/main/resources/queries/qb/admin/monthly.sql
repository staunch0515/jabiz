/*---
id: qb.admin.monthly
description: >-
  The month's transactions by kind (F-08): how many and how much, and what they moved on each account (debit less
  credit); from the ledger alone, by booking time, as recorded up to a time (if given). Its months are UTC months
  (from, to); the journal export to the accounting system (qb.admin.journal-exports, Q9d) is by Japanese months, nine
  hours earlier, and takes late postings in its next export: the two differ by the postings near a month's edge
entities: [LedgerAccount, LedgerTransaction, LedgerEntry]
params:
  from:    { like: LedgerTransaction.bookingTime, required: true, description: "The month's first instant: transactions booked at or after it count" }
  to:      { like: LedgerTransaction.bookingTime, required: true, description: "The next month's first instant: transactions booked before it count" }
  knownAt: { like: LedgerTransaction.bookingTime, description: "if given, the ledger (accounts included) as recorded at this time" }
results:
  seq:              { kind: { type: numeric, precision: 3, scale: 0 } }
  category:         { kind: { type: text, maxLength: 30 } }
  transactionCount: { kind: { type: numeric, precision: 12, scale: 0 } }
  amount:           { kind: { type: monetary, currency: JPY, scale: 0 } }
  stripeBalance:    { kind: { type: monetary, currency: JPY, scale: 0 } }
  bank:             { kind: { type: monetary, currency: JPY, scale: 0 } }
  sponsorWallets:   { kind: { type: monetary, currency: JPY, scale: 0 } }
  takerWallets:     { kind: { type: monetary, currency: JPY, scale: 0 } }
  inTransit:        { kind: { type: monetary, currency: JPY, scale: 0 } }
  revenue:          { kind: { type: monetary, currency: JPY, scale: 0 } }
  paymentFees:      { kind: { type: monetary, currency: JPY, scale: 0 } }
  promotion:        { kind: { type: monetary, currency: JPY, scale: 0 } }
  operatorPayable:  { kind: { type: monetary, currency: JPY, scale: 0 } }
  operatorShares:   { kind: { type: monetary, currency: JPY, scale: 0 } }
  sponsorCash:      { kind: { type: monetary, currency: JPY, scale: 0 } }
  feesReceivable:   { kind: { type: monetary, currency: JPY, scale: 0 } }
  feeRevenue:       { kind: { type: monetary, currency: JPY, scale: 0 } }
  taxPayable:       { kind: { type: monetary, currency: JPY, scale: 0 } }
  entryFeesUnsettled: { kind: { type: monetary, currency: JPY, scale: 0 } }
  feeCredit:        { kind: { type: monetary, currency: JPY, scale: 0 } }
  feeCreditPromotion: { kind: { type: monetary, currency: JPY, scale: 0 } }
  feePrepayments:   { kind: { type: monetary, currency: JPY, scale: 0 } }
  feeCreditAllowance: { kind: { type: monetary, currency: JPY, scale: 0 } }
  feeGiftDiscount:  { kind: { type: monetary, currency: JPY, scale: 0 } }
list:
  filters: [category]
  sorts:   [seq]
  defaultSort: { field: seq, asc: true }
  key: [category]
permissions: [qb.admin.finance.read]
# As the platform's ledger reports (docs/design/19-reports.md section 2.2): knownAt reads the ledger as recorded then,
# the month is a condition on the booking time only.
timeSlice: { knownAt: knownAt }
report:
  period: { from: from, to: to }
  landscape: true
---*/
-- Every kind is a row, in a fixed order, also when the month has none of it. A transaction is of a kind only when
-- everything about it matches: where it was posted from (its source document), whether it reverses another, the exact
-- set of accounts it moved and the direction of each (QbLedger and the wallet processes post each kind from one place;
-- AdminFinanceIT checks every kind). Anything else is OTHER: the development credit, a posting of no source, and any
-- new kind of posting until it is added here. A refund and a lost dispute move the same accounts; they differ in their
-- reference, the Stripe object they were posted for (a charge ch_ / py_, a dispute dp_ / du_: StripeIds); so do a bank
-- top-up and money received outside the system credited by hand (Q18b), whose reference is mn_ and its code. An
-- operator's settled share (with the prospecting cost it recovers, Q48d) and its payment (Q48b) are posted from the
-- settlement. A reversal
-- keeps its original's source and reference: a transfer's is the failed sending, a payout's the failed payout.
-- amount is what the transactions moved (the sum of their debits); the account columns are each account's debit less
-- credit, as in jabiz.ledger.account_balances (an asset grows positive, a liability or revenue negative), so that a
-- row adds up to 0 and a column to the account's movement in the month (qb.admin.balances: debit less credit).
-- The month is by booking time: a reward counts when it was posted, not when its attempt was submitted.
WITH tx AS (
    SELECT t.{{LedgerTransaction.transactionId}}         AS tx_key,
           t.{{LedgerTransaction.sourceEntity}}          AS src,
           left(coalesce(t.{{LedgerTransaction.reference}}, ''), 3) AS ref_kind,
           coalesce(t.{{LedgerTransaction.reference}}, '') AS ref,
           t.{{LedgerTransaction.reversesTransactionId}} IS NOT NULL AS reversal
    FROM {{LedgerTransaction}} t
    WHERE t.{{LedgerTransaction.bookingTime}} >= :from
      AND t.{{LedgerTransaction.bookingTime}} < :to
      AND (CAST(:knownAt AS timestamptz) IS NULL OR t.{{LedgerTransaction.createdTime}} <= :knownAt)
),
moves AS (
    SELECT tx.tx_key, tx.src, tx.ref_kind, tx.ref, tx.reversal,
           a.{{LedgerAccount.accountCode}} AS code,
           CASE WHEN e.{{LedgerEntry.direction}} = 'DEBIT' THEN e.{{LedgerEntry.amount}}
                ELSE -e.{{LedgerEntry.amount}} END AS net,
           CASE WHEN e.{{LedgerEntry.direction}} = 'DEBIT' THEN e.{{LedgerEntry.amount}} ELSE 0 END AS debit
    FROM tx
    JOIN {{LedgerEntry}} e ON e.{{LedgerEntry.transactionId}} = tx.tx_key
    JOIN {{LedgerAccount}} a ON a.{{LedgerAccount.accountId}} = e.{{LedgerEntry.accountId}}
),
per_tx AS (
    SELECT tx_key, src, ref_kind, ref, reversal,
           sum(debit) AS gross,
           string_agg(DISTINCT code, ',' ORDER BY code) AS accts,
           coalesce(sum(net) FILTER (WHERE code = '1110'), 0) AS a1110,
           coalesce(sum(net) FILTER (WHERE code = '1120'), 0) AS a1120,
           coalesce(sum(net) FILTER (WHERE code = '2110'), 0) AS a2110,
           coalesce(sum(net) FILTER (WHERE code = '2120'), 0) AS a2120,
           coalesce(sum(net) FILTER (WHERE code = '2130'), 0) AS a2130,
           coalesce(sum(net) FILTER (WHERE code = '4110'), 0) AS a4110,
           coalesce(sum(net) FILTER (WHERE code = '5110'), 0) AS a5110,
           coalesce(sum(net) FILTER (WHERE code = '5120'), 0) AS a5120,
           coalesce(sum(net) FILTER (WHERE code = '2140'), 0) AS a2140,
           coalesce(sum(net) FILTER (WHERE code = '5130'), 0) AS a5130,
           coalesce(sum(net) FILTER (WHERE code = '2160'), 0) AS a2160,
           coalesce(sum(net) FILTER (WHERE code = '1130'), 0) AS a1130,
           coalesce(sum(net) FILTER (WHERE code = '4120'), 0) AS a4120,
           coalesce(sum(net) FILTER (WHERE code = '2150'), 0) AS a2150,
           coalesce(sum(net) FILTER (WHERE code = '2170'), 0) AS a2170,
           coalesce(sum(net) FILTER (WHERE code = '2190'), 0) AS a2190,
           coalesce(sum(net) FILTER (WHERE code = '5140'), 0) AS a5140,
           coalesce(sum(net) FILTER (WHERE code = '2180'), 0) AS a2180,
           coalesce(sum(net) FILTER (WHERE code = '2195'), 0) AS a2195,
           coalesce(sum(net) FILTER (WHERE code = '4125'), 0) AS a4125
    FROM moves
    GROUP BY tx_key, src, ref_kind, ref, reversal
),
kinds AS (
    SELECT p.*,
           CASE
               WHEN p.src = 'QbTopUp' AND NOT p.reversal AND p.accts = '1110,2110'
                    AND p.a1110 > 0 AND p.a2110 < 0 THEN 'TOPUP'
               WHEN p.src = 'QbTopUp' AND NOT p.reversal AND p.accts = '1110,2110'
                    AND p.a1110 < 0 AND p.a2110 > 0 AND p.ref_kind IN ('ch_', 'py_') THEN 'REFUND'
               WHEN p.src = 'QbTopUp' AND NOT p.reversal AND p.accts = '1110,2110'
                    AND p.a1110 < 0 AND p.a2110 > 0 AND p.ref_kind IN ('dp_', 'du_') THEN 'DISPUTE'
               WHEN p.src = 'QbTopUp' AND NOT p.reversal AND p.accts = '1120,2110'
                    AND p.a1120 > 0 AND p.a2110 < 0 AND p.ref_kind = 'mn_' THEN 'MANUAL_TOPUP'
               WHEN p.src = 'QbTopUp' AND NOT p.reversal AND p.accts = '1120,2110'
                    AND p.a1120 > 0 AND p.a2110 < 0 AND p.ref_kind <> 'mn_' THEN 'BANK_TOPUP'
               WHEN p.src = 'QbTopUp' AND NOT p.reversal AND p.accts = '2110,5120'
                    AND p.a5120 > 0 AND p.a2110 < 0 AND p.ref_kind = 'mn_' THEN 'GRANT'
               WHEN p.src = 'QbTopUp' AND NOT p.reversal AND p.accts = '1110,5110'
                    AND p.a1110 < 0 AND p.a5110 > 0 THEN 'STRIPE_FEE'
               WHEN p.src = 'QbAttempt' AND NOT p.reversal AND p.accts IN ('2110,2120', '2110,2120,4110', '2110,4110')
                    AND p.a2110 > 0 AND p.a2120 <= 0 AND p.a4110 <= 0 THEN 'REWARD'
               -- Q70 (D-Q70-18): a referral reward paid from the sponsor's wallet, whole (no commission for now).
               WHEN p.src = 'QbReferral' AND NOT p.reversal AND p.accts = '2110,2120'
                    AND p.a2110 > 0 AND p.a2120 < 0 THEN 'REFERRAL_REWARD'
               WHEN p.src = 'QbTransfer' AND NOT p.reversal AND p.accts IN ('2120,2130', '2120,2130,4110')
                    AND p.a2120 > 0 AND p.a2130 < 0 AND p.a4110 <= 0 THEN 'TRANSFER_SENT'
               WHEN p.src = 'QbTransfer' AND NOT p.reversal AND p.accts = '1110,2130'
                    AND p.a1110 < 0 AND p.a2130 > 0 THEN 'TRANSFER_SETTLED'
               WHEN p.src = 'QbTransfer' AND NOT p.reversal AND p.accts = '1120,2130'
                    AND p.a1120 < 0 AND p.a2130 > 0 THEN 'WITHDRAWAL_PAID'
               WHEN p.src = 'QbTransfer' AND p.reversal AND p.accts IN ('2120,2130', '2120,2130,4110')
                    AND p.a2120 < 0 AND p.a2130 > 0 AND p.a4110 >= 0 THEN 'TRANSFER_FAILED'
               WHEN p.src = 'QbTransfer' AND NOT p.reversal AND p.accts = '1110,2120'
                    AND p.a1110 > 0 AND p.a2120 < 0 THEN 'TRANSFER_REVERSED'
               WHEN p.src = 'QbStripePayout' AND NOT p.reversal AND p.accts = '1110,1120'
                    AND p.a1120 > 0 AND p.a1110 < 0 THEN 'PAYOUT'
               WHEN p.src = 'QbStripePayout' AND p.reversal AND p.accts = '1110,1120'
                    AND p.a1120 < 0 AND p.a1110 > 0 THEN 'PAYOUT_FAILED'
               -- F-M12: the share posting (reference op_): debit 5130 the share, credit 2140 what is payable, and 4110 what it
               -- recovers (credit) or returns (debit); without a share, 2140 against 4110 alone.
               WHEN p.src = 'QbOperatorSettlement' AND NOT p.reversal
                    AND p.accts IN ('2140,5130', '2140,4110,5130', '4110,5130')
                    AND p.a5130 > 0 AND p.a2140 <= 0 THEN 'OPERATOR_SHARE'
               WHEN p.src = 'QbOperatorSettlement' AND NOT p.reversal
                    AND p.accts = '2140,4110' AND p.a2140 < 0 AND p.a4110 > 0 THEN 'OPERATOR_SHARE'
               -- F-M12: the take-back of granted credit (reference opg_): 2140 against 5140; when given back, 4110 too
               -- (what pays the cost carried), either way the row's 5140 column is the sign of it.
               WHEN p.src = 'QbOperatorSettlement' AND NOT p.reversal
                    AND p.accts IN ('2140,5140', '2140,4110,5140', '4110,5140') AND p.a5140 <> 0
                    THEN 'FEE_CREDIT_RECOVERED'
               WHEN p.src IN ('QbOperatorSettlement', 'QbOperatorWithdrawal') AND NOT p.reversal
                    AND p.accts = '1120,2140' AND p.a2140 > 0 AND p.a1120 < 0 THEN 'OPERATOR_PAID'
               -- Q87a: top-ups into the cash account (2160 in place of 2110), as the Kudos ones.
               WHEN p.src = 'QbTopUp' AND NOT p.reversal AND p.accts = '1110,2160'
                    AND p.a1110 > 0 AND p.a2160 < 0 THEN 'CASH_TOPUP'
               WHEN p.src = 'QbTopUp' AND NOT p.reversal AND p.accts = '1120,2160'
                    AND p.a1120 > 0 AND p.a2160 < 0 AND p.ref_kind <> 'mn_' THEN 'CASH_BANK_TOPUP'
               WHEN p.src = 'QbTopUp' AND NOT p.reversal AND p.accts = '1110,2160'
                    AND p.a1110 < 0 AND p.a2160 > 0 AND p.ref_kind IN ('ch_', 'py_') THEN 'CASH_REFUND'
               WHEN p.src = 'QbTopUp' AND NOT p.reversal AND p.accts = '1110,2160'
                    AND p.a1110 < 0 AND p.a2160 > 0 AND p.ref_kind IN ('dp_', 'du_') THEN 'CASH_DISPUTE'
               -- Q87a: cash turned into Kudos, and Kudos back into cash.
               WHEN p.src = 'QbKudosExchange' AND NOT p.reversal AND p.accts = '2110,2160'
                    AND p.a2160 > 0 AND p.a2110 < 0 THEN 'KUDOS_BOUGHT'
               WHEN p.src = 'QbKudosExchange' AND NOT p.reversal AND p.accts = '2110,2160'
                    AND p.a2110 > 0 AND p.a2160 < 0 THEN 'KUDOS_SOLD'
               -- F-M6: the distribution fee charged (a fee of its kind: the reference fee_distribution_<month>).
               WHEN p.src = 'QbFeeCharge' AND NOT p.reversal AND p.accts IN ('1130,4120', '1130,2150,4120')
                    AND p.a1130 > 0 AND p.a4120 < 0 AND p.a2150 <= 0 AND left(p.ref, 17) = 'fee_distribution_'
                    THEN 'DISTRIBUTION_CHARGED'
               -- F-M8: the exposure fee charged (the reference fee_exposure_<month>).
               WHEN p.src = 'QbFeeCharge' AND NOT p.reversal AND p.accts IN ('1130,4120', '1130,2150,4120')
                    AND p.a1130 > 0 AND p.a4120 < 0 AND p.a2150 <= 0 AND left(p.ref, 13) = 'fee_exposure_'
                    THEN 'EXPOSURE_CHARGED'
               -- F-M9: the AI fee charged (the reference fee_ai_<month>).
               WHEN p.src = 'QbFeeCharge' AND NOT p.reversal AND p.accts IN ('1130,4120', '1130,2150,4120')
                    AND p.a1130 > 0 AND p.a4120 < 0 AND p.a2150 <= 0 AND left(p.ref, 7) = 'fee_ai_'
                    THEN 'AI_CHARGED'
               -- F-M7 / F-M14 question 5: the audience fee charged (the reference fee_audience_<period>).
               WHEN p.src = 'QbFeeCharge' AND NOT p.reversal AND p.accts IN ('1130,4120', '1130,2150,4120')
                    AND p.a1130 > 0 AND p.a4120 < 0 AND p.a2150 <= 0 AND left(p.ref, 13) = 'fee_audience_'
                    THEN 'AUDIENCE_CHARGED'
               -- Q87b: a platform fee charged (1130 against 4120 and the tax), paid from the cash account, voided.
               WHEN p.src = 'QbFeeCharge' AND NOT p.reversal AND p.accts IN ('1130,4120', '1130,2150,4120')
                    AND p.a1130 > 0 AND p.a4120 < 0 AND p.a2150 <= 0 THEN 'FEE_CHARGED'
               -- F-M1: paid from the fee credit (2190) and the cash (2160), either or both: the row's two columns
               -- (feeCredit, sponsorCash) are what each paid.
               WHEN p.src IN ('QbFeeCharge', 'QbFeeInvoice') AND NOT p.reversal
                    AND p.accts IN ('1130,2160', '1130,2190', '1130,2160,2190')
                    AND p.a2160 >= 0 AND p.a2190 >= 0 AND p.a1130 < 0 THEN 'FEE_PAID'
               -- F-M5: a fee paid from its prepayment (1130 / 2180) reversed with its invoice is voided as well.
               WHEN p.src IN ('QbFeeCharge', 'QbFeeInvoice') AND p.reversal
                    AND p.accts IN ('1130,4120', '1130,2150,4120', '1130,2160', '1130,2190', '1130,2160,2190',
                                    '1130,2180', '2195,4125', '2150,2195,4125', '2150,2195')
                    THEN 'FEE_VOIDED'
               -- Q88b: an entry fee paid at a start (the taker's 2120 to 2170 for the sponsor), and a day's fees
               -- settled into the sponsor's cash account (2170 to 2160; the source is the cash wallet row).
               WHEN p.src = 'QbAttempt' AND NOT p.reversal AND p.accts = '2120,2170'
                    AND p.a2120 > 0 AND p.a2170 < 0 THEN 'ENTRY_FEE'
               WHEN p.src = 'QbWallet' AND NOT p.reversal AND p.accts = '2160,2170'
                    AND p.a2170 > 0 AND p.a2160 < 0 THEN 'ENTRY_FEE_SETTLED'
               -- F-M2: platform fee Kudos granted (the promotion expenses 5140 against 2190, the source the lot) and
               -- what expired of them unused, voided back.
               -- F-M16: a lot that is a discount is granted and voided against the allowance (2195), no expense.
               WHEN p.src = 'QbFeeCreditGrant' AND NOT p.reversal AND p.accts IN ('2190,5140', '2190,2195')
                    AND p.a5140 >= 0 AND p.a2195 >= 0 AND p.a2190 < 0 THEN 'FEE_CREDIT_GRANTED'
               WHEN p.src = 'QbFeeCreditGrant' AND NOT p.reversal AND p.accts IN ('2190,5140', '2190,2195')
                    AND p.a5140 <= 0 AND p.a2195 <= 0 AND p.a2190 > 0 THEN 'FEE_CREDIT_VOIDED'
               -- F-M16: the part of a fee that granted credit (a discount) paid, taken out of the revenue (4125) and
               -- the tax against the allowance; given back by a credit note: the same row, the other way (a voided
               -- invoice's reversal is FEE_VOIDED). The source is the fee, the invoice or the note.
               WHEN p.src IN ('QbFeeCharge', 'QbFeeInvoice', 'QbFeeCreditNote') AND NOT p.reversal
                    AND p.accts IN ('2195,4125', '2150,2195,4125', '2150,2195', '2150,4125') THEN 'FEE_GIFT_DEDUCTED'
               -- F-M4: an operator's account (2140) moved to its direct Sponsor's cash (2160), the source the transfer.
               WHEN p.src = 'QbOperatorTransfer' AND NOT p.reversal AND p.accts = '2140,2160'
                    AND p.a2140 > 0 AND p.a2160 < 0 THEN 'OPERATOR_TRANSFER_TO_DIRECT'
               -- F-M6: the distribution fee's deposit set aside and given back (the reference prepay_distribution).
               WHEN p.src = 'QbPrepayment' AND NOT p.reversal AND p.ref = 'prepay_distribution'
                    AND p.accts IN ('2160,2180', '2180,2190', '2160,2180,2190')
                    AND p.a2180 < 0 AND p.a2160 >= 0 AND p.a2190 >= 0 THEN 'DISTRIBUTION_DEPOSIT'
               WHEN p.src = 'QbPrepayment' AND NOT p.reversal AND p.ref = 'prepay_distribution'
                    AND p.accts IN ('2160,2180', '2180,2190', '2160,2180,2190')
                    AND p.a2180 > 0 AND p.a2160 <= 0 AND p.a2190 <= 0 THEN 'DISTRIBUTION_RELEASED'
               -- F-M8: the exposure fee's deposit set aside (also by a top-up) and given back (prepay_exposure).
               WHEN p.src = 'QbPrepayment' AND NOT p.reversal AND p.ref = 'prepay_exposure'
                    AND p.accts IN ('2160,2180', '2180,2190', '2160,2180,2190')
                    AND p.a2180 < 0 AND p.a2160 >= 0 AND p.a2190 >= 0 THEN 'EXPOSURE_DEPOSIT'
               WHEN p.src = 'QbPrepayment' AND NOT p.reversal AND p.ref = 'prepay_exposure'
                    AND p.accts IN ('2160,2180', '2180,2190', '2160,2180,2190')
                    AND p.a2180 > 0 AND p.a2160 <= 0 AND p.a2190 <= 0 THEN 'EXPOSURE_RELEASED'
               -- F-M9: the AI credit bought (prepay_ai), given back (the same reference, out of 2180), and its expired
               -- fee credit taken out of it (prepay_ai_expired: back to 2190, voided there at once as FEE_CREDIT_VOIDED,
               -- the source the grant).
               WHEN p.src = 'QbPrepayment' AND NOT p.reversal AND p.ref = 'prepay_ai'
                    AND p.accts IN ('2160,2180', '2180,2190', '2160,2180,2190')
                    AND p.a2180 < 0 AND p.a2160 >= 0 AND p.a2190 >= 0 THEN 'AI_CREDIT_BOUGHT'
               WHEN p.src = 'QbPrepayment' AND NOT p.reversal AND p.ref = 'prepay_ai'
                    AND p.accts IN ('2160,2180', '2180,2190', '2160,2180,2190')
                    AND p.a2180 > 0 AND p.a2160 <= 0 AND p.a2190 <= 0 THEN 'AI_CREDIT_RETURNED'
               WHEN p.src = 'QbPrepayment' AND NOT p.reversal AND p.ref = 'prepay_ai_expired'
                    AND p.accts = '2180,2190' AND p.a2180 > 0 AND p.a2190 < 0 THEN 'AI_CREDIT_VOIDED'
               -- F-M5: what a publication's submission set aside of the fee credit and the cash (2190, 2160 to 2180,
               -- the source the prepayment), what was given back (2180 to them), and a fee paid from it (2180 to 1130).
               WHEN p.src = 'QbPrepayment' AND NOT p.reversal
                    AND p.accts IN ('2160,2180', '2180,2190', '2160,2180,2190')
                    AND p.a2180 < 0 AND p.a2160 >= 0 AND p.a2190 >= 0 THEN 'PREPAYMENT_FROZEN'
               WHEN p.src = 'QbPrepayment' AND NOT p.reversal
                    AND p.accts IN ('2160,2180', '2180,2190', '2160,2180,2190')
                    AND p.a2180 > 0 AND p.a2160 <= 0 AND p.a2190 <= 0 THEN 'PREPAYMENT_RELEASED'
               -- F-M9: an AI fee paid from the AI credit (its reference the fee's, fee_ai_<month>).
               WHEN p.src = 'QbFeeCharge' AND NOT p.reversal AND p.accts = '1130,2180'
                    AND p.a2180 > 0 AND p.a1130 < 0 AND left(p.ref, 7) = 'fee_ai_' THEN 'AI_CREDIT_USED'
               WHEN p.src = 'QbFeeCharge' AND NOT p.reversal AND p.accts = '1130,2180'
                    AND p.a2180 > 0 AND p.a1130 < 0 THEN 'PREPAYMENT_USED'
               -- F-M7: a credit note (4120 and the tax against 1130, the source the note), and what it gives back of a
               -- prepaid fee (1130 to the cash, the fee credit and the prepayments it was paid from): FEE_PAID taken
               -- back, as a voided invoice's reversal; out of 2180 to the account is PREPAYMENT_RELEASED (its source
               -- the prepayment).
               WHEN p.src = 'QbFeeCreditNote' AND NOT p.reversal AND p.accts IN ('1130,4120', '1130,2150,4120')
                    AND p.a1130 < 0 AND p.a4120 > 0 AND p.a2150 >= 0 THEN 'FEE_CREDIT_NOTE'
               WHEN p.src = 'QbFeeCreditNote' AND NOT p.reversal
                    AND p.accts IN ('1130,2160', '1130,2190', '1130,2160,2190', '1130,2180', '1130,2160,2180',
                                    '1130,2180,2190', '1130,2160,2180,2190')
                    AND p.a1130 > 0 AND p.a2160 <= 0 AND p.a2190 <= 0 AND p.a2180 <= 0 THEN 'FEE_PAID'
               ELSE 'OTHER'
           END AS kind
    FROM per_tx p
)
SELECT
    c.seq                       AS seq,
    CAST(c.kind AS varchar(30)) AS category,
    count(k.tx_key)             AS transactionCount,
    coalesce(sum(k.gross), 0)   AS amount,
    coalesce(sum(k.a1110), 0)   AS stripeBalance,
    coalesce(sum(k.a1120), 0)   AS bank,
    coalesce(sum(k.a2110), 0)   AS sponsorWallets,
    coalesce(sum(k.a2120), 0)   AS takerWallets,
    coalesce(sum(k.a2130), 0)   AS inTransit,
    coalesce(sum(k.a4110), 0)   AS revenue,
    coalesce(sum(k.a5110), 0)   AS paymentFees,
    coalesce(sum(k.a5120), 0)   AS promotion,
    coalesce(sum(k.a2140), 0)   AS operatorPayable,
    coalesce(sum(k.a5130), 0)   AS operatorShares,
    coalesce(sum(k.a2160), 0)   AS sponsorCash,
    coalesce(sum(k.a1130), 0)   AS feesReceivable,
    coalesce(sum(k.a4120), 0)   AS feeRevenue,
    coalesce(sum(k.a2150), 0)   AS taxPayable,
    coalesce(sum(k.a2170), 0)   AS entryFeesUnsettled,
    coalesce(sum(k.a2190), 0)   AS feeCredit,
    coalesce(sum(k.a5140), 0)   AS feeCreditPromotion,
    coalesce(sum(k.a2180), 0)   AS feePrepayments,
    coalesce(sum(k.a2195), 0)   AS feeCreditAllowance,
    coalesce(sum(k.a4125), 0)   AS feeGiftDiscount
FROM (VALUES (1, 'TOPUP'), (2, 'BANK_TOPUP'), (3, 'MANUAL_TOPUP'), (4, 'GRANT'), (5, 'REFUND'), (6, 'DISPUTE'),
             (7, 'STRIPE_FEE'), (8, 'REWARD'), (9, 'TRANSFER_SENT'), (10, 'TRANSFER_SETTLED'), (11, 'WITHDRAWAL_PAID'),
             (12, 'TRANSFER_FAILED'), (13, 'TRANSFER_REVERSED'), (14, 'PAYOUT'), (15, 'PAYOUT_FAILED'),
             (16, 'OPERATOR_SHARE'), (17, 'OPERATOR_PAID'), (18, 'REFERRAL_REWARD'), (19, 'CASH_TOPUP'),
             (20, 'CASH_BANK_TOPUP'), (21, 'CASH_REFUND'), (22, 'CASH_DISPUTE'), (23, 'KUDOS_BOUGHT'),
             (24, 'KUDOS_SOLD'), (25, 'FEE_CHARGED'), (26, 'FEE_PAID'), (27, 'FEE_VOIDED'), (28, 'ENTRY_FEE'),
             (29, 'ENTRY_FEE_SETTLED'), (30, 'FEE_CREDIT_GRANTED'), (31, 'FEE_CREDIT_VOIDED'),
             (32, 'OPERATOR_TRANSFER_TO_DIRECT'), (33, 'PREPAYMENT_FROZEN'), (34, 'PREPAYMENT_USED'),
             (35, 'PREPAYMENT_RELEASED'), (36, 'DISTRIBUTION_CHARGED'), (37, 'DISTRIBUTION_DEPOSIT'),
             (38, 'DISTRIBUTION_RELEASED'), (39, 'FEE_CREDIT_NOTE'), (40, 'FEE_CREDIT_RECOVERED'),
             (41, 'EXPOSURE_CHARGED'), (42, 'EXPOSURE_DEPOSIT'), (43, 'EXPOSURE_RELEASED'), (44, 'AI_CHARGED'),
             (45, 'AI_CREDIT_BOUGHT'), (46, 'AI_CREDIT_USED'), (47, 'AI_CREDIT_RETURNED'), (48, 'AI_CREDIT_VOIDED'),
             (49, 'AUDIENCE_CHARGED'), (50, 'FEE_GIFT_DEDUCTED'),
             (51, 'OTHER'))
         AS c (seq, kind)
LEFT JOIN kinds k ON k.kind = c.kind
GROUP BY c.seq, c.kind
