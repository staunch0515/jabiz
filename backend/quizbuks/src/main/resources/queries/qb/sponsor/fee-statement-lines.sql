/*---
id: qb.sponsor.fee-statement-lines
description: "S-3 (board S28): the lines of a month's statement of the Sponsor's own platform fees, one per kind of fee"
entities: [QbFeeCharge, QbFeeInvoice]
datasets:
  QbFeeCharge: urn:jabiz:dataset:sponsor:QbFeeCharge
  QbFeeInvoice: urn:jabiz:dataset:sponsor:QbFeeInvoice
params:
  period: { kind: { type: text, maxLength: 7 }, required: true, description: The month (YYYY-MM) }
results:
  kind:   { from: QbFeeCharge.kind }
  count:  { kind: { type: numeric, precision: 9, scale: 0 } }
  amount: { kind: { type: monetary, currency: JPY, scale: 0 } }
  tax:    { kind: { type: monetary, currency: JPY, scale: 0 } }
  total:  { kind: { type: monetary, currency: JPY, scale: 0 } }
list:
  sorts: [kind]
  defaultSort: { field: kind, asc: true }
  key: [kind]
permissions: [qb.topup]
---*/
-- The month's charges as qb.sponsor.fee-months counts them (change both): those of a voided invoice left out.
SELECT ch.{{QbFeeCharge.kind}} AS kind,
       CAST(count(*) AS numeric(9, 0)) AS count,
       sum(ch.{{QbFeeCharge.amount}}) AS amount,
       sum(ch.{{QbFeeCharge.tax}})    AS tax,
       sum(ch.{{QbFeeCharge.total}})  AS total
FROM {{QbFeeCharge}} ch
WHERE ch.{{QbFeeCharge.period}} = :period
  AND NOT EXISTS (
      SELECT 1 FROM {{QbFeeInvoice}} i
      WHERE i.{{QbFeeInvoice.status}} = 'VOID'
        AND ((i.{{QbFeeInvoice.chargeId}} = CAST(ch.{{QbFeeCharge.chargeId}} AS text))
             OR (i.{{QbFeeInvoice.chargeId}} IS NULL AND ch.{{QbFeeCharge.billingMode}} = 'POSTPAID'
                 AND i.{{QbFeeInvoice.period}} = ch.{{QbFeeCharge.period}}
                 AND NOT EXISTS (SELECT 1 FROM {{QbFeeInvoice}} o
                                 WHERE o.{{QbFeeInvoice.chargeId}} = CAST(ch.{{QbFeeCharge.chargeId}} AS text)))))
GROUP BY ch.{{QbFeeCharge.kind}}
