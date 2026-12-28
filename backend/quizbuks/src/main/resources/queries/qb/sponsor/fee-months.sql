/*---
id: qb.sponsor.fee-months
description: >-
  S-3 (board S28 「账单」): the Sponsor's platform fees, one row per month before the given one - the month's total and
  its sums by kind, whether it is paid (automatically or by hand) or still owed, and the month's statement if issued
entities: [QbFeeCharge, QbFeeInvoice, QbFeePayment, QbFeeStatement]
datasets:
  QbFeeCharge: urn:jabiz:dataset:sponsor:QbFeeCharge
  QbFeeInvoice: urn:jabiz:dataset:sponsor:QbFeeInvoice
  QbFeePayment: urn:jabiz:dataset:sponsor:QbFeePayment
  QbFeeStatement: urn:jabiz:dataset:sponsor:QbFeeStatement
params:
  before: { kind: { type: text, maxLength: 7 }, required: true, description: The first month not shown (YYYY-MM) }
results:
  period:        { from: QbFeeCharge.period }
  total:         { kind: { type: monetary, currency: JPY, scale: 0 } }
  kinds:         { kind: { type: text } }
  state:         { kind: { type: text, maxLength: 10 } }
  owed:          { kind: { type: monetary, currency: JPY, scale: 0 } }
  giftDeducted:  { kind: { type: monetary, currency: JPY, scale: 0 } }
  openInvoices:  { kind: { type: numeric, precision: 9, scale: 0 } }
  documentRunId: { from: QbFeeStatement.documentRunId }
  documentNo:    { from: QbFeeStatement.documentNo }
list:
  sorts: [period]
  defaultSort: { field: period, asc: false }
  key: [period]
permissions: [qb.sponsor.finance.read]
---*/
-- A charge's invoice is found as qb.sponsor.fee-charges finds it (change both): a prepaid charge's own, a fee paid early
-- its own, else a postpaid month's. Charges of a voided invoice are left out (voiding reversed them). kinds is a JSON
-- array of {kind, total}, largest first. The state: UNPAID while an invoice of the month is owed, or a postpaid fee of it
-- waits for its invoice (owed = what is left of those); else PAID when an invoice was paid by the Sponsor's own action
-- (QB_FEE_INVOICE_PAY: a payment whose target is the invoice, not marked autoPaid; QB_FEE_PAY_EARLY: a postpaid
-- invoice of one charge); else PAID_AUTO - taken from the account when charged (its payments target the charge), paid
-- by the credit notes' credit when issued, or by QB_FEE_AUTO_PAY (autoPaid).
-- F-M16: giftDeducted is the granted credit that paid the month's fees (the parts from the gift credit whose target is
-- a fee of the month or an invoice of it); the page shows the total, this deduction and the rest (the net).
WITH c AS (
    SELECT ch.{{QbFeeCharge.period}}   AS period,
           ch.{{QbFeeCharge.kind}}     AS kind,
           ch.{{QbFeeCharge.total}}    AS total,
           (SELECT coalesce(sum(p.{{QbFeePayment.amount}}), 0) FROM {{QbFeePayment}} p
            WHERE p.{{QbFeePayment.targetEntity}} = 'QbFeeCharge'
              AND p.{{QbFeePayment.targetId}} = CAST(ch.{{QbFeeCharge.chargeId}} AS text)
              AND p.{{QbFeePayment.subAccount}} = 'FEE_CREDIT') AS gift,
           i.{{QbFeeInvoice.invoiceId}} AS invoice_id
    FROM {{QbFeeCharge}} ch
    LEFT JOIN {{QbFeeInvoice}} i
           ON (i.{{QbFeeInvoice.chargeId}} = CAST(ch.{{QbFeeCharge.chargeId}} AS text))
           OR (i.{{QbFeeInvoice.chargeId}} IS NULL AND ch.{{QbFeeCharge.billingMode}} = 'POSTPAID'
               AND i.{{QbFeeInvoice.period}} = ch.{{QbFeeCharge.period}}
               AND NOT EXISTS (SELECT 1 FROM {{QbFeeInvoice}} o
                               WHERE o.{{QbFeeInvoice.chargeId}} = CAST(ch.{{QbFeeCharge.chargeId}} AS text)))
    WHERE ch.{{QbFeeCharge.period}} < :before
      AND (i.{{QbFeeInvoice.status}} IS NULL OR i.{{QbFeeInvoice.status}} <> 'VOID')),
inv AS (
    SELECT i.{{QbFeeInvoice.period}} AS period,
           i.{{QbFeeInvoice.status}} IN ('OPEN', 'PARTIAL', 'OVERDUE') AS open,
           greatest(i.{{QbFeeInvoice.total}} - i.{{QbFeeInvoice.creditApplied}} - i.{{QbFeeInvoice.paidAmount}}, 0) AS owed,
           i.{{QbFeeInvoice.status}} = 'PAID'
               AND NOT coalesce(i.{{QbFeeInvoice.autoPaid}}, false)
               AND ((i.{{QbFeeInvoice.billingMode}} = 'POSTPAID' AND i.{{QbFeeInvoice.chargeId}} IS NOT NULL)
                    OR EXISTS (SELECT 1 FROM {{QbFeePayment}} p
                               WHERE p.{{QbFeePayment.targetEntity}} = 'QbFeeInvoice'
                                 AND p.{{QbFeePayment.targetId}} = CAST(i.{{QbFeeInvoice.invoiceId}} AS text)
                                 AND p.{{QbFeePayment.amount}} > 0))
               AS by_hand,
           (SELECT coalesce(sum(p.{{QbFeePayment.amount}}), 0) FROM {{QbFeePayment}} p
            WHERE p.{{QbFeePayment.targetEntity}} = 'QbFeeInvoice'
              AND p.{{QbFeePayment.targetId}} = CAST(i.{{QbFeeInvoice.invoiceId}} AS text)
              AND p.{{QbFeePayment.subAccount}} = 'FEE_CREDIT') AS gift
    FROM {{QbFeeInvoice}} i
    WHERE i.{{QbFeeInvoice.invoiceId}} IN (SELECT c.invoice_id FROM c)),
months AS (
    SELECT c.period,
           sum(c.total) AS total,
           sum(c.gift) AS gift,
           bool_or(c.invoice_id IS NULL) AS waiting,
           sum(CASE WHEN c.invoice_id IS NULL THEN c.total ELSE 0 END) AS waiting_total
    FROM c
    GROUP BY c.period)
SELECT m.period AS period,
       m.total AS total,
       CAST((SELECT jsonb_agg(jsonb_build_object('kind', k.kind, 'total', k.total) ORDER BY k.total DESC, k.kind)
             FROM (SELECT c.kind, sum(c.total) AS total FROM c WHERE c.period = m.period GROUP BY c.kind) k)
            AS text) AS kinds,
       CAST(CASE WHEN m.waiting OR EXISTS (SELECT 1 FROM inv WHERE inv.period = m.period AND inv.open) THEN 'UNPAID'
                 WHEN EXISTS (SELECT 1 FROM inv WHERE inv.period = m.period AND inv.by_hand) THEN 'PAID'
                 ELSE 'PAID_AUTO' END AS varchar(10)) AS state,
       m.waiting_total + coalesce((SELECT sum(inv.owed) FROM inv WHERE inv.period = m.period AND inv.open), 0) AS owed,
       CAST((SELECT count(*) FROM inv WHERE inv.period = m.period AND inv.open) AS numeric(9, 0)) AS openInvoices,
       m.gift + coalesce((SELECT sum(inv.gift) FROM inv WHERE inv.period = m.period), 0) AS giftDeducted,
       s.{{QbFeeStatement.documentRunId}} AS documentRunId,
       s.{{QbFeeStatement.documentNo}} AS documentNo
FROM months m
LEFT JOIN {{QbFeeStatement}} s ON s.{{QbFeeStatement.period}} = m.period
