/*---
id: qb.admin.audience-rules
description: "The audience conditions (Q47c), every one: what it is, whether sponsors may use it and whether it is charged for"
entities: [QbAudienceRule]
datasets:
  QbAudienceRule: urn:jabiz:dataset:default:QbAudienceRule
results:
  ruleKey:    { from: QbAudienceRule.ruleKey }
  definition: { kind: { type: text } }
  enabled:    { from: QbAudienceRule.enabled }
  billable:   { from: QbAudienceRule.billable }
  sortOrder:  { from: QbAudienceRule.sortOrder }
  updatedAt:  { from: QbAudienceRule.updatedAt }
  updatedBy:  { from: QbAudienceRule.updatedBy }
list:
  sorts: [sortOrder, ruleKey]
  defaultSort: { field: sortOrder, asc: true }
  key: [ruleKey]
permissions: [qb.audience.rules.write]
---*/
-- definition: the condition as JSON (audience/README.md), a plugin's or one kept as data, the same for every page.
WITH
-- @audience:catalog
SELECT
    c.k          AS ruleKey,
    c.definition AS definition,
    c.enabled    AS enabled,
    c.billable   AS billable,
    c.place      AS sortOrder,
    c.changed_at AS updatedAt,
    c.changed_by AS updatedBy
FROM catalog c
