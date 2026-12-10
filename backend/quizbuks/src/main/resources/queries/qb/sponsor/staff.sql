/*---
id: qb.sponsor.staff
description: "The sponsor's staff (Q39): the takers they named to hand out prizes at the counter, with the prizes each handed over this month and when they last did (Q119g, board S34); the one who handed over or was added last first (B-5 S34-4)"
entities: [QbSponsorStaff, QbProfile, QbRedemption, QbStatsRun]
datasets:
  QbSponsorStaff: urn:jabiz:dataset:sponsor:QbSponsorStaff
  QbProfile: urn:jabiz:dataset:default:QbProfile
  QbRedemption: urn:jabiz:dataset:sponsor:QbRedemption
  QbStatsRun: urn:jabiz:dataset:default:QbStatsRun
params:
  at: { kind: { type: temporal, role: EVENT_TIME }, required: true, description: "The client's now (the server's clock): this month is its month in the deployment's zone" }
results:
  userId:         { from: QbSponsorStaff.userId }
  displayName:    { from: QbProfile.displayName }
  addedAt:        { from: QbSponsorStaff.addedAt }
  monthCount:     { kind: { type: numeric, precision: 9, scale: 0 } }
  lastRedeemedAt: { kind: { type: temporal, role: EVENT_TIME } }
  month:          { kind: { type: numeric, precision: 2, scale: 0 } }
  activeAt:       { kind: { type: temporal, role: EVENT_TIME } }
list:
  sorts:   [activeAt, addedAt]
  defaultSort: { field: activeAt, asc: false }
  key: [userId]
permissions: [qb.publication.write]
---*/
-- The name the staff member goes by in the App (none if their profile is gone). The counts are the sponsor's own
-- prizes the staff member handed over (qb.sponsor.redemption-handlers' rule: a benefit's provider hands over its own);
-- the month is the deployment's (the analytics' zone); `month` (1–12) names it, for the label.
WITH run AS (
    SELECT coalesce(max(r.{{QbStatsRun.zone}}), 'UTC') AS z
    FROM {{QbStatsRun}} r
    WHERE r.{{QbStatsRun.job}} = 'qb.analytics'),
bounds AS (
    SELECT CAST(extract(month FROM CAST(:at AS timestamptz) AT TIME ZONE run.z) AS integer) AS month,
           date_trunc('month', CAST(:at AS timestamptz) AT TIME ZONE run.z) AT TIME ZONE run.z AS month_start
    FROM run),
handed AS (
    SELECT r.{{QbRedemption.redeemedBy}} AS handler,
           count(*) FILTER (WHERE r.{{QbRedemption.redeemedAt}} >= b.month_start
                              AND r.{{QbRedemption.redeemedAt}} <= CAST(:at AS timestamptz)) AS month_count,
           max(r.{{QbRedemption.redeemedAt}}) AS last_at
    FROM {{QbRedemption}} r
    CROSS JOIN bounds b
    WHERE r.{{QbRedemption.status}} = 'REDEEMED' AND r.{{QbRedemption.redeemedBy}} IS NOT NULL
      AND r.{{QbRedemption.fulfillerId}} IS NULL
    GROUP BY r.{{QbRedemption.redeemedBy}})
SELECT
    s.{{QbSponsorStaff.userId}}    AS userId,
    p.{{QbProfile.displayName}}    AS displayName,
    s.{{QbSponsorStaff.addedAt}}   AS addedAt,
    coalesce(h.month_count, 0)     AS monthCount,
    h.last_at                      AS lastRedeemedAt,
    b.month                        AS month,
    -- Board S34: the last handover, or the adding for one who has not handed anything over yet.
    greatest(h.last_at, s.{{QbSponsorStaff.addedAt}}) AS activeAt
FROM {{QbSponsorStaff}} s
CROSS JOIN bounds b
LEFT JOIN {{QbProfile}} p ON p.{{QbProfile.userId}} = s.{{QbSponsorStaff.userId}}
LEFT JOIN handed h ON h.handler = s.{{QbSponsorStaff.userId}}
