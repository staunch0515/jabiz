/*---
id: qb.sponsor.audience-catalog
description: "The audience conditions a sponsor's page offers and names; whether each may be chosen and what it costs is the quote's (QB_AUDIENCE_FEE_QUOTE)"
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
permissions: [qb.publication.write]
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
