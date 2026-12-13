/*---
id: qb.sponsor.features
description: >-
  Q125 (boards S30–32 「奖励方式与功能」): the caller's row of each reward method and feature one applies for - open,
  in review, not approved with the operator's reason, or never applied for - and whether the default parameter gives
  the method already (no application needed)
entities: [QbSponsorFeature, SysParam]
datasets:
  QbSponsorFeature: urn:jabiz:dataset:me:QbSponsorFeature
  SysParam: urn:jabiz:dataset:now:SysParam
results:
  feature:      { kind: { type: text, maxLength: 24 } }
  status:       { kind: { type: text, maxLength: 16 } }
  byDefault:    { kind: { type: bool } }
  note:         { from: QbSponsorFeature.note }
  appliedAt:    { from: QbSponsorFeature.appliedAt }
  decidedAt:    { from: QbSponsorFeature.decidedAt }
  rejectReason: { from: QbSponsorFeature.rejectReason }
  cashLimit:    { from: QbSponsorFeature.cashLimit }
list:
  key: [feature]
  sorts: [feature]
  defaultSort: { field: feature, asc: true }
permissions: [qb.sponsor.me]
---*/
-- One row per item (the page shows them in the order of QbSponsorFeatures.FEATURES).
-- "status" is the caller's row's (none: never applied for). "byDefault": the method is in qb.reward.default-methods
-- (read as the processes outside a first launch: missing gives PLATFORM), so it is usable without an application; the
-- page says so instead of offering one. The operator's reason is shown with REJECTED only.
WITH params AS (
    SELECT max(p.{{SysParam.value}}) AS p_methods
    FROM {{SysParam}} p
    WHERE p.{{SysParam.paramKey}} = 'qb.reward.default-methods'),
items(feature) AS (
    VALUES ('PLATFORM'), ('OFFLINE_REDEEM'), ('DIGITAL_PRIZE'), ('SPONSOR_CASH'), ('BENEFIT_SPONSOR'),
           ('BENEFIT_PROVIDER'), ('AI'))
SELECT
    CAST(i.feature AS varchar(24))                AS feature,
    CAST(f.{{QbSponsorFeature.status}} AS varchar(16)) AS status,
    i.feature IN (SELECT btrim(x) FROM params, regexp_split_to_table(coalesce(params.p_methods, 'PLATFORM'), ',') AS x)
                                                  AS byDefault,
    f.{{QbSponsorFeature.note}}                   AS note,
    f.{{QbSponsorFeature.appliedAt}}              AS appliedAt,
    f.{{QbSponsorFeature.decidedAt}}              AS decidedAt,
    CASE WHEN f.{{QbSponsorFeature.status}} = 'REJECTED' THEN f.{{QbSponsorFeature.rejectReason}} END AS rejectReason,
    f.{{QbSponsorFeature.cashLimit}}              AS cashLimit
FROM items i
LEFT JOIN {{QbSponsorFeature}} f ON f.{{QbSponsorFeature.feature}} = i.feature
