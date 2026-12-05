/*---
id: qb.sponsor.money-outstanding
description: >-
  Q119f (S24): the Sponsor's running and scheduled publications that pay rewards from the Kudos wallet, each with the
  most it may still pay - the parts of qb.sponsor.today's walletMaxOutstanding - and those without a ceiling
entities: [QbPublication, QbPublicationCounter]
datasets:
  QbPublication: urn:jabiz:dataset:sponsor:QbPublication
  QbPublicationCounter: urn:jabiz:dataset:default:QbPublicationCounter
results:
  publicationId:   { from: QbPublication.publicationId }
  publicationName: { from: QbPublication.name }
  status:          { from: QbPublication.status }
  ceiling:         { kind: { type: monetary, currency: JPY, scale: 0 } }
  spent:           { kind: { type: monetary, currency: JPY, scale: 0 } }
  outstanding:     { kind: { type: monetary, currency: JPY, scale: 0 } }
  unbounded:       { kind: { type: numeric, precision: 1, scale: 0 } }
list:
  sorts: [outstanding]
  defaultSort: { field: outstanding, asc: false }
  key: [publicationId]
permissions: [qb.sponsor.finance.read]
---*/
-- The caller's own publications (the dataset's scope). The same rule as qb.sponsor.today's "outstanding" (Q119
-- section 3.4; MoneyOutstandingIT checks the sum against it): PLATFORM publications scheduled, live, paused or short of
-- funds, each its budget cap (or its maximum spend) less what it spent, never below 0. One with neither has no
-- ceiling (unbounded = 1, outstanding 0): the page leaves it out of the figure and says so in a sentence.
SELECT p.{{QbPublication.publicationId}}                                             AS publicationId,
       p.{{QbPublication.name}}                                                      AS publicationName,
       p.{{QbPublication.status}}                                                    AS status,
       coalesce(p.{{QbPublication.budgetCap}}, p.{{QbPublication.maxSpend}})          AS ceiling,
       coalesce(n.{{QbPublicationCounter.spent}}, 0)                                 AS spent,
       coalesce(greatest(coalesce(p.{{QbPublication.budgetCap}}, p.{{QbPublication.maxSpend}})
                         - coalesce(n.{{QbPublicationCounter.spent}}, 0), 0), 0)     AS outstanding,
       CAST(CASE WHEN p.{{QbPublication.budgetCap}} IS NULL AND p.{{QbPublication.maxSpend}} IS NULL
                 THEN 1 ELSE 0 END AS numeric(1, 0))                                 AS unbounded
FROM {{QbPublication}} p
LEFT JOIN {{QbPublicationCounter}} n ON n.{{QbPublicationCounter.publicationId}} = p.{{QbPublication.publicationId}}
WHERE p.{{QbPublication.rewardMethod}} = 'PLATFORM'
  AND p.{{QbPublication.status}} IN ('SCHEDULED', 'LIVE', 'PAUSED', 'FUNDS_SHORT')
