/*---
id: qb.sponsor.fee-statement-doc
description: >-
  S-3 (board S28): one month of the Sponsor's own platform fees as its statement shows it (the document
  qb.fee_statement): who, the month, the totals, what is paid and still owed as of the issue's day, the month's invoices
entities: [QbFeeCharge, QbFeeInvoice, QbFeePayment, QbSponsor]
datasets:
  QbFeeCharge: urn:jabiz:dataset:sponsor:QbFeeCharge
  QbFeeInvoice: urn:jabiz:dataset:sponsor:QbFeeInvoice
  QbFeePayment: urn:jabiz:dataset:sponsor:QbFeePayment
  QbSponsor: urn:jabiz:dataset:sponsor:QbSponsor
params:
  period:  { kind: { type: text, maxLength: 7 }, required: true, description: The month (YYYY-MM) }
  asOfDay: { kind: { type: date }, required: true, description: "The issue's day in the fiscal zone: what is paid is stated as of it" }
results:
  statementNo: { kind: { type: text, maxLength: 20 } }
  company:     { from: QbSponsor.company }
  contactName: { from: QbSponsor.contactName }
  period:      { kind: { type: text, maxLength: 7 } }
  issuedOn:    { kind: { type: date } }
  invoices:    { kind: { type: text, maxLength: 4000 } }
  amount:      { kind: { type: monetary, currency: JPY, scale: 0 } }
  tax:         { kind: { type: monetary, currency: JPY, scale: 0 } }
  total:       { kind: { type: monetary, currency: JPY, scale: 0 } }
  paid:        { kind: { type: monetary, currency: JPY, scale: 0 } }
  owed:        { kind: { type: monetary, currency: JPY, scale: 0 } }
  giftDeducted: { kind: { type: monetary, currency: JPY, scale: 0 } }
  netCharged:  { kind: { type: monetary, currency: JPY, scale: 0 } }
  netTax:      { kind: { type: monetary, currency: JPY, scale: 0 } }
permissions: [qb.topup]
---*/
-- Through the Sponsor's own datasets: another Sponsor's month yields nothing. The charges and their invoices are found
-- as qb.sponsor.fee-months finds them (change both); charges of a voided invoice are left out. Owed: what is left of the
-- month's open invoices, and the postpaid fees still waiting for the month's invoice; paid: the total less that.
-- F-M16: giftDeducted is the granted credit that paid the month's fees (as qb.sponsor.fee-months counts it), netCharged
-- the total less it, netTax the tax on that net part (the tax less what the discount rows took out, giftTax).
-- netTax is NULL when granted credit that is no discount paid (as qb.sponsor.fee-invoice-sources: its part keeps its
-- tax in full, so no figure would be the tax on the net charge).
WITH c AS (
    SELECT ch.{{QbFeeCharge.amount}} AS amount,
           ch.{{QbFeeCharge.tax}}    AS tax,
           ch.{{QbFeeCharge.total}}  AS total,
           (SELECT coalesce(sum(p.{{QbFeePayment.amount}}), 0) FROM {{QbFeePayment}} p
            WHERE p.{{QbFeePayment.targetEntity}} = 'QbFeeCharge'
              AND p.{{QbFeePayment.targetId}} = CAST(ch.{{QbFeeCharge.chargeId}} AS text)
              AND p.{{QbFeePayment.subAccount}} = 'FEE_CREDIT') AS gift,
           (SELECT coalesce(sum(coalesce(p.{{QbFeePayment.giftTax}}, 0)), 0) FROM {{QbFeePayment}} p
            WHERE p.{{QbFeePayment.targetEntity}} = 'QbFeeCharge'
              AND p.{{QbFeePayment.targetId}} = CAST(ch.{{QbFeeCharge.chargeId}} AS text)
              AND p.{{QbFeePayment.subAccount}} = 'FEE_CREDIT') AS gift_tax,
           (SELECT coalesce(sum(p.{{QbFeePayment.amount}}), 0) FROM {{QbFeePayment}} p
            WHERE p.{{QbFeePayment.targetEntity}} = 'QbFeeCharge'
              AND p.{{QbFeePayment.targetId}} = CAST(ch.{{QbFeeCharge.chargeId}} AS text)
              AND p.{{QbFeePayment.subAccount}} = 'FEE_CREDIT'
              AND p.{{QbFeePayment.giftTax}} IS NULL) AS plain_gift,
           i.{{QbFeeInvoice.invoiceId}} AS invoice_id
    FROM {{QbFeeCharge}} ch
    LEFT JOIN {{QbFeeInvoice}} i
           ON (i.{{QbFeeInvoice.chargeId}} = CAST(ch.{{QbFeeCharge.chargeId}} AS text))
           OR (i.{{QbFeeInvoice.chargeId}} IS NULL AND ch.{{QbFeeCharge.billingMode}} = 'POSTPAID'
               AND i.{{QbFeeInvoice.period}} = ch.{{QbFeeCharge.period}}
               AND NOT EXISTS (SELECT 1 FROM {{QbFeeInvoice}} o
                               WHERE o.{{QbFeeInvoice.chargeId}} = CAST(ch.{{QbFeeCharge.chargeId}} AS text)))
    WHERE ch.{{QbFeeCharge.period}} = :period
      AND (i.{{QbFeeInvoice.status}} IS NULL OR i.{{QbFeeInvoice.status}} <> 'VOID')),
inv AS (
    SELECT i.{{QbFeeInvoice.invoiceNo}} AS invoice_no,
           CASE WHEN i.{{QbFeeInvoice.status}} IN ('OPEN', 'PARTIAL', 'OVERDUE')
                THEN greatest(i.{{QbFeeInvoice.total}} - i.{{QbFeeInvoice.creditApplied}}
                              - i.{{QbFeeInvoice.paidAmount}}, 0) ELSE 0 END AS owed,
           (SELECT coalesce(sum(p.{{QbFeePayment.amount}}), 0) FROM {{QbFeePayment}} p
            WHERE p.{{QbFeePayment.targetEntity}} = 'QbFeeInvoice'
              AND p.{{QbFeePayment.targetId}} = CAST(i.{{QbFeeInvoice.invoiceId}} AS text)
              AND p.{{QbFeePayment.subAccount}} = 'FEE_CREDIT') AS gift,
           (SELECT coalesce(sum(coalesce(p.{{QbFeePayment.giftTax}}, 0)), 0) FROM {{QbFeePayment}} p
            WHERE p.{{QbFeePayment.targetEntity}} = 'QbFeeInvoice'
              AND p.{{QbFeePayment.targetId}} = CAST(i.{{QbFeeInvoice.invoiceId}} AS text)
              AND p.{{QbFeePayment.subAccount}} = 'FEE_CREDIT') AS gift_tax,
           (SELECT coalesce(sum(p.{{QbFeePayment.amount}}), 0) FROM {{QbFeePayment}} p
            WHERE p.{{QbFeePayment.targetEntity}} = 'QbFeeInvoice'
              AND p.{{QbFeePayment.targetId}} = CAST(i.{{QbFeeInvoice.invoiceId}} AS text)
              AND p.{{QbFeePayment.subAccount}} = 'FEE_CREDIT'
              AND p.{{QbFeePayment.giftTax}} IS NULL) AS plain_gift
    FROM {{QbFeeInvoice}} i
    WHERE i.{{QbFeeInvoice.invoiceId}} IN (SELECT c.invoice_id FROM c)),
t AS (
    SELECT sum(c.amount) AS amount, sum(c.tax) AS tax, sum(c.total) AS total,
           sum(c.gift) AS gift, sum(c.gift_tax) AS gift_tax, sum(c.plain_gift) AS plain_gift,
           sum(CASE WHEN c.invoice_id IS NULL THEN c.total ELSE 0 END) AS waiting
    FROM c
    HAVING count(*) > 0)
SELECT CAST('QBS-' || replace(:period, '-', '') AS varchar(20)) AS statementNo,
       s.{{QbSponsor.company}}     AS company,
       s.{{QbSponsor.contactName}} AS contactName,
       CAST(:period AS varchar(7)) AS period,
       CAST(:asOfDay AS date)      AS issuedOn,
       CAST((SELECT string_agg(inv.invoice_no, ', ' ORDER BY inv.invoice_no) FROM inv) AS varchar(4000)) AS invoices,
       t.amount AS amount,
       t.tax    AS tax,
       t.total  AS total,
       t.total - t.waiting - coalesce((SELECT sum(inv.owed) FROM inv), 0) AS paid,
       t.waiting + coalesce((SELECT sum(inv.owed) FROM inv), 0) AS owed,
       t.gift + coalesce((SELECT sum(inv.gift) FROM inv), 0) AS giftDeducted,
       t.total - t.gift - coalesce((SELECT sum(inv.gift) FROM inv), 0) AS netCharged,
       CASE WHEN t.plain_gift + coalesce((SELECT sum(inv.plain_gift) FROM inv), 0) = 0
            THEN t.tax - t.gift_tax - coalesce((SELECT sum(inv.gift_tax) FROM inv), 0) END AS netTax
FROM t
LEFT JOIN {{QbSponsor}} s ON true
