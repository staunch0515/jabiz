/*---
id: qb.app.become-sponsor-grant
description: >-
  Q124 (decision 4; boards ㉕+, S5a, S5c): the platform fee Kudos a pass of the gate quiz of becoming a Sponsor earns,
  as the parameters were at the time asked: the pass's time (passedAt of qb.app.become-sponsor or qb.sponsor.apply-gate)
  for a pass, now before it. 0 when the grants are off then. The same rule as fee.GatePassGrants.amountAtPass, which
  grants it once the onboarding is approved (BecomeSponsorIT compares): the page shows the amount granted. The same
  SQL as qb.sponsor.become-sponsor-grant (the Sponsor app's, S5a and S5c): change both.
entities: [SysParam]
datasets:
  SysParam: urn:jabiz:dataset:platform:SysParam
timeSlice: { asOf: at }
params:
  at: { kind: { type: temporal, role: EVENT_TIME }, required: true, description: "The pass's time, else now" }
results:
  grantAmount: { kind: { type: numeric, precision: 19, scale: 0 } }
list:
  key: [grantAmount]
permissions: [qb.play]
---*/
-- One row. The parameters are the slice's (timeSlice above), as in effect at :at.
SELECT CAST(CASE WHEN p.g_on AND p.g_amount ~ '^[0-9]{1,13}$' AND CAST(p.g_amount AS numeric) > 0
                 THEN CAST(p.g_amount AS numeric) ELSE 0 END AS numeric(19, 0)) AS grantAmount
FROM (
    SELECT coalesce(bool_or(p.{{SysParam.paramKey}} = 'qb.fee-credit.grant.enabled'
                            AND CAST(p.{{SysParam.value}} AS text) = 'true'), false) AS g_on,
           max(CASE WHEN p.{{SysParam.paramKey}} = 'qb.fee-credit.grant.basic'
                    THEN btrim(CAST(p.{{SysParam.value}} AS text)) END) AS g_amount
    FROM {{SysParam}} p
    WHERE p.{{SysParam.paramKey}} IN ('qb.fee-credit.grant.enabled', 'qb.fee-credit.grant.basic')
      AND CAST(:at AS timestamptz) IS NOT NULL) p
