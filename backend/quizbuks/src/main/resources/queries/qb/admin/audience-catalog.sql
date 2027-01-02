/*---
id: qb.admin.audience-catalog
description: "The audience conditions headquarters price for an operator"
entities: [QbAudienceRule]
datasets:
  QbAudienceRule: urn:jabiz:dataset:default:QbAudienceRule
results:
  ruleKey:    { from: QbAudienceRule.ruleKey }
  definition: { kind: { type: text } }
  enabled:    { from: QbAudienceRule.enabled }
  billable:   { from: QbAudienceRule.billable }
  sortOrder:  { from: QbAudienceRule.sortOrder }
list:
  sorts: [sortOrder, ruleKey]
  defaultSort: { field: sortOrder, asc: true }
  key: [ruleKey]
permissions: [qb.audience.prices.write]
---*/
-- definition: the condition as JSON (audience/README.md), a plugin's or one kept as data, the same for every page.
WITH
-- @audience:catalog
SELECT
    c.k          AS ruleKey,
    c.definition AS definition,
    c.enabled    AS enabled,
    c.billable   AS billable,
    c.place      AS sortOrder
FROM catalog c
