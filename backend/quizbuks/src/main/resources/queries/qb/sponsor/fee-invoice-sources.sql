/*---
id: qb.sponsor.fee-invoice-sources
description: "F-M13: what an invoice of the sponsor's own has been paid with, in one row - the gift credit, the prepayment (and the part of it that was gift credit), the cash, the credit notes, and what is still owed - the document's 'payment status' and the page's 'payment details'"
entities: [QbFeeInvoice, QbFeePayment]
datasets:
  QbFeeInvoice: urn:jabiz:dataset:sponsor:QbFeeInvoice
  QbFeePayment: urn:jabiz:dataset:sponsor:QbFeePayment
params:
  invoiceId: { like: QbFeeInvoice.invoiceId, required: true, description: The invoice }
  asOfDay:   { kind: { type: date }, description: "The day the document states the payment status as of (the issue's day in the fiscal zone); none: not stated" }
  unavailableNote: { kind: { type: text, maxLength: 500 }, description: "What the document says, in its language, when the details of how it was paid are not available (none: nothing is said)" }
results:
  asOfNote:            { kind: { type: text, maxLength: 600 } }
  sourceGift:          { kind: { type: monetary, currency: JPY, scale: 0 } }
  sourcePrepayment:    { kind: { type: monetary, currency: JPY, scale: 0 } }
  sourcePrepaymentGift: { kind: { type: monetary, currency: JPY, scale: 0 } }
  sourceCash:          { kind: { type: monetary, currency: JPY, scale: 0 } }
  sourceCreditNote:    { kind: { type: monetary, currency: JPY, scale: 0 } }
  sourceUnpaid:        { kind: { type: monetary, currency: JPY, scale: 0 } }
  giftDeducted:        { kind: { type: monetary, currency: JPY, scale: 0 } }
  netCharged:          { kind: { type: monetary, currency: JPY, scale: 0 } }
  netTax:              { kind: { type: monetary, currency: JPY, scale: 0 } }
permissions: [qb.topup]
---*/
-- THE definition of an invoice's payment sources; qb.admin.fee-invoice-sources is the same statement over the
-- administration's datasets: CHANGE BOTH (InvoiceSourcesTextTest compares what is below the header of each, word for
-- word). One statement, one snapshot: the payment rows, the credit notes' share and the total are read together,
-- so the five add up to the total whatever is being paid just now (gift + prepayment + cash + credit notes + unpaid =
-- total; 'prepayment gift' is the part of the prepayment's rows that came from gift credit and is not added).
-- The payment rows of an invoice: the ones that name it, or the charge it is the own invoice of (a prepaid charge's
-- invoice, a fee paid early); a postpaid month's invoice is paid by rows that name it. A row with a prepayment is the
-- prepayment's; else a gift-credit sub-account's is the gift credit's; else cash.
-- What is owed is the invoice's own figure (total less what was paid less what the credit notes paid, never below 0:
-- QbFees.owed), not the total less the rows: an invoice paid before the rows were kept (F-M1) has none. When the rows
-- do not add up to what the invoice says it was paid, the three ways of paying are NULL (the details are not
-- available) and only the figures the invoice has itself are stated: the document must never print a wrong number, and
-- it is kept for good. Voided: what was paid was given back (the negative rows), so nothing is held or owed.
-- F-M16 (the owner, 2026-12-28: granted credit is a discount): the three figures of the invoice - what it lists (its
-- total), what granted credit took off (giftDeducted: the gift credit's rows, directly or through a prepayment) and
-- what is charged (netCharged = total less that) - and the consumption tax on that net part (netTax: the invoice's tax
-- less the tax the discount rows took out, QbFeePayment.giftTax; rows of credit that is no discount took none). NULL
-- when the rows are not available, as the sources. netTax is NULL too when granted credit that is no discount paid
-- (a lot an operator bears, or one granted before V188): its part keeps its tax in full, so no figure here would be
-- the tax on the net charge, and the document never prints a wrong one.
WITH paid AS (
    SELECT i.{{QbFeeInvoice.invoiceId}} AS invoice_id,
           sum(CASE WHEN p.{{QbFeePayment.prepaymentId}} IS NULL AND p.{{QbFeePayment.subAccount}} = 'FEE_CREDIT'
                    THEN p.{{QbFeePayment.amount}} ELSE 0 END) AS gift,
           sum(CASE WHEN p.{{QbFeePayment.prepaymentId}} IS NOT NULL THEN p.{{QbFeePayment.amount}} ELSE 0 END) AS prepayment,
           sum(CASE WHEN p.{{QbFeePayment.prepaymentId}} IS NOT NULL AND p.{{QbFeePayment.subAccount}} = 'FEE_CREDIT'
                    THEN p.{{QbFeePayment.amount}} ELSE 0 END) AS prepayment_gift,
           sum(CASE WHEN p.{{QbFeePayment.prepaymentId}} IS NULL AND p.{{QbFeePayment.subAccount}} <> 'FEE_CREDIT'
                    THEN p.{{QbFeePayment.amount}} ELSE 0 END) AS cash,
           sum(coalesce(p.{{QbFeePayment.giftTax}}, 0)) AS gift_tax,
           sum(CASE WHEN p.{{QbFeePayment.subAccount}} = 'FEE_CREDIT' AND p.{{QbFeePayment.giftTax}} IS NULL
                    THEN p.{{QbFeePayment.amount}} ELSE 0 END) AS plain_gift
    FROM {{QbFeeInvoice}} i
    JOIN {{QbFeePayment}} p
      ON (p.{{QbFeePayment.targetEntity}} = 'QbFeeInvoice'
          AND p.{{QbFeePayment.targetId}} = CAST(i.{{QbFeeInvoice.invoiceId}} AS text))
      OR (p.{{QbFeePayment.targetEntity}} = 'QbFeeCharge'
          AND i.{{QbFeeInvoice.chargeId}} IS NOT NULL AND p.{{QbFeePayment.targetId}} = i.{{QbFeeInvoice.chargeId}})
    WHERE i.{{QbFeeInvoice.invoiceId}} = :invoiceId
    GROUP BY i.{{QbFeeInvoice.invoiceId}}
),
figures AS (
    SELECT i.{{QbFeeInvoice.status}} AS status, i.{{QbFeeInvoice.total}} AS total,
           i.{{QbFeeInvoice.tax}} AS tax, coalesce(x.gift_tax, 0) AS gift_tax,
           coalesce(x.plain_gift, 0) AS plain_gift,
           i.{{QbFeeInvoice.paidAmount}} AS paid_amount, i.{{QbFeeInvoice.creditApplied}} AS credit_applied,
           coalesce(x.gift, 0) AS gift, coalesce(x.prepayment, 0) AS prepayment,
           coalesce(x.prepayment_gift, 0) AS prepayment_gift, coalesce(x.cash, 0) AS cash
    FROM {{QbFeeInvoice}} i
    LEFT JOIN paid x ON x.invoice_id = i.{{QbFeeInvoice.invoiceId}}
    WHERE i.{{QbFeeInvoice.invoiceId}} = :invoiceId
)
SELECT CAST(coalesce(to_char(CAST(:asOfDay AS date), 'YYYY-MM-DD'), '')
            || CASE WHEN f.status <> 'VOID' AND f.gift + f.prepayment + f.cash <> f.paid_amount
                    THEN ' - ' || coalesce(CAST(:unavailableNote AS text), '') ELSE '' END AS varchar(600)) AS asOfNote,
       CASE WHEN f.status = 'VOID' THEN 0
            WHEN f.gift + f.prepayment + f.cash = f.paid_amount THEN f.gift END AS sourceGift,
       CASE WHEN f.status = 'VOID' THEN 0
            WHEN f.gift + f.prepayment + f.cash = f.paid_amount THEN f.prepayment END AS sourcePrepayment,
       CASE WHEN f.status = 'VOID' THEN 0
            WHEN f.gift + f.prepayment + f.cash = f.paid_amount THEN f.prepayment_gift END AS sourcePrepaymentGift,
       CASE WHEN f.status = 'VOID' THEN 0
            WHEN f.gift + f.prepayment + f.cash = f.paid_amount THEN f.cash END AS sourceCash,
       CASE WHEN f.status = 'VOID' THEN 0 ELSE f.credit_applied END AS sourceCreditNote,
       CASE WHEN f.status = 'VOID' THEN 0
            ELSE greatest(f.total - f.paid_amount - f.credit_applied, 0) END AS sourceUnpaid,
       CASE WHEN f.status = 'VOID' THEN 0
            WHEN f.gift + f.prepayment + f.cash = f.paid_amount THEN f.gift + f.prepayment_gift END AS giftDeducted,
       CASE WHEN f.status = 'VOID' THEN 0
            WHEN f.gift + f.prepayment + f.cash = f.paid_amount
            THEN f.total - f.gift - f.prepayment_gift END AS netCharged,
       CASE WHEN f.status = 'VOID' THEN 0
            WHEN f.gift + f.prepayment + f.cash = f.paid_amount AND f.plain_gift = 0
            THEN f.tax - f.gift_tax END AS netTax
FROM figures f
