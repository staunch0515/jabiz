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
params:
  firstLaunch: { kind: { type: bool }, description: "True on a system that proposes the first launch's values (production, staging): the default methods not there then give none, as QB_SPONSOR_FEATURE_APPLY reads them (F-F10a)" }
results:
  feature:      { kind: { type: text, maxLength: 24 } }
  status:       { kind: { type: text, maxLength: 16 } }
  source:       { from: QbSponsorFeature.source }
  byDefault:    { kind: { type: bool } }
  note:         { from: QbSponsorFeature.note }
  appliedAt:    { from: QbSponsorFeature.appliedAt }
  decidedAt:    { from: QbSponsorFeature.decidedAt }
  rejectReason: { from: QbSponsorFeature.rejectReason }
  changeStatus: { from: QbSponsorFeature.changeStatus }
  requestedCashLimit: { from: QbSponsorFeature.requestedCashLimit }
  cashLimitSetAt: { from: QbSponsorFeature.cashLimitSetAt }
  cashLimit:    { from: QbSponsorFeature.cashLimit }
list:
  key: [feature]
  sorts: [feature]
  defaultSort: { field: feature, asc: true }
permissions: [qb.sponsor.me]
---*/
-- One row per item (the page shows them in the order of QbSponsorFeatures.FEATURES).
-- "status" is the caller's row's (none: never applied for). "byDefault": the method is in qb.reward.default-methods
-- (read as the processes read it: missing gives PLATFORM, or none on a first launch's system), so it is usable
-- without an application; the page says so instead of offering one, and the application refuses one (Q125b). The
-- operator's reason is shown with REJECTED only (or a change of open cash's limit sent back: changeStatus REJECTED,
-- Q125b2; cash then stays open with cashLimit, the limit in force, which a change in review does not replace); "source" tells an application's opening (dated on the page) from the
-- carry-over's.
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
    f.{{QbSponsorFeature.source}}                 AS source,
    i.feature IN (SELECT btrim(x) FROM params, regexp_split_to_table(coalesce(params.p_methods,
        CASE WHEN coalesce(CAST(:firstLaunch AS boolean), false) THEN '' ELSE 'PLATFORM' END), ',') AS x)
                                                  AS byDefault,
    f.{{QbSponsorFeature.note}}                   AS note,
    f.{{QbSponsorFeature.appliedAt}}              AS appliedAt,
    f.{{QbSponsorFeature.decidedAt}}              AS decidedAt,
    f.{{QbSponsorFeature.changeStatus}}           AS changeStatus,
    f.{{QbSponsorFeature.requestedCashLimit}}     AS requestedCashLimit,
    f.{{QbSponsorFeature.cashLimitSetAt}}         AS cashLimitSetAt,
    CASE WHEN f.{{QbSponsorFeature.status}} = 'REJECTED' OR f.{{QbSponsorFeature.changeStatus}} = 'REJECTED'
         THEN f.{{QbSponsorFeature.rejectReason}} END AS rejectReason,
    f.{{QbSponsorFeature.cashLimit}}              AS cashLimit
FROM items i
LEFT JOIN {{QbSponsorFeature}} f ON f.{{QbSponsorFeature.feature}} = i.feature
