/*---
id: qb.sponsor.today
description: >-
  S1: what the Sponsor's "Today" page says beyond the to-do counts (qb.sponsor.todo) - the claims waiting at the
  counter (since when and for which publications), how long the Kudos wallet lasts at the last seven days' pace and
  whether to warn, and how many of the sponsor's publications are in each state (the line under the running ones, and
  whether the sponsor ever submitted one: the first publication's three steps)
entities: [QbRedemption, QbPublicationCard, QbPublication, QbPublicationCounter, QbAnalyticsHour, QbWallet, SysParam]
datasets:
  QbRedemption: urn:jabiz:dataset:sponsor:QbRedemption
  QbPublicationCard: urn:jabiz:dataset:sponsor:QbPublicationCard
  QbPublication: urn:jabiz:dataset:sponsor:QbPublication
  QbPublicationCounter: urn:jabiz:dataset:default:QbPublicationCounter
  QbAnalyticsHour: urn:jabiz:dataset:default:QbAnalyticsHour
  QbWallet: urn:jabiz:dataset:sponsor:QbWallet
  SysParam: urn:jabiz:dataset:now:SysParam
params:
  at: { kind: { type: temporal, role: EVENT_TIME }, required: true, description: "The client's now (minute): the last seven days end here" }
results:
  claimsOldestAt:        { kind: { type: temporal, role: EVENT_TIME } }
  claimsPublications:    { kind: { type: numeric, precision: 9, scale: 0 } }
  claimsPublicationName: { from: QbPublicationCard.name }
  walletAvailable:       { kind: { type: monetary, currency: JPY, scale: 0 } }
  walletMaxOutstanding:  { kind: { type: monetary, currency: JPY, scale: 0 } }
  walletDailySpend:      { kind: { type: monetary, currency: JPY, scale: 0 } }
  walletRunwayDays:      { kind: { type: numeric, precision: 9, scale: 0 } }
  walletRunway:          { kind: { type: numeric, precision: 1, scale: 0 } }
  inReview:              { kind: { type: numeric, precision: 9, scale: 0 } }
  scheduled:             { kind: { type: numeric, precision: 9, scale: 0 } }
  drafts:                { kind: { type: numeric, precision: 9, scale: 0 } }
  ended:                 { kind: { type: numeric, precision: 9, scale: 0 } }
  everSubmitted:         { kind: { type: numeric, precision: 1, scale: 0 } }
permissions: [qb.publication.write]
---*/
-- One row, every sponsor dataset the caller's own. The claims are those qb.sponsor.todo counts as claimsToConfirm
-- (the sponsor's own prizes; a benefit's are its provider's), the name only when they are all for one publication.
-- The wallet (only the PLATFORM method pays from it, RewardMethod): what is available (balance less held, as
-- qb.sponsor.dashboard); the most the running and scheduled ones may still pay, each its budget cap (or its maximum
-- spend) less what it spent, never below 0 (Q119 section 3.4); the daily pace is the analytics' hourly buckets of the
-- last seven days over 7 (the job's lag of up to an hour is left out: a warning, not an account). The days it lasts are
-- what is available over the pace, rounded down; none without spending. The warning (walletRunway) is 1 while
-- something is running and the wallet lasts at most qb.sponsor.wallet-runway-notice-days (none or malformed: never on
-- that ground) or the most still to pay is more than is available.
WITH claims AS (
    SELECT min(r.{{QbRedemption.claimedAt}}) AS oldest,
           count(DISTINCT r.{{QbRedemption.publicationId}}) AS pubs,
           CASE WHEN count(DISTINCT r.{{QbRedemption.publicationId}}) = 1
                THEN min(c.{{QbPublicationCard.name}}) END AS pub_name
    FROM {{QbRedemption}} r
    JOIN {{QbPublicationCard}} c ON c.{{QbPublicationCard.publicationId}} = r.{{QbRedemption.publicationId}}
    WHERE r.{{QbRedemption.status}} = 'CLAIMED' AND r.{{QbRedemption.fulfillerId}} IS NULL
      AND (r.{{QbRedemption.confirmBy}} IS NULL OR r.{{QbRedemption.confirmBy}} > CAST(:at AS timestamptz))),
mine AS (
    SELECT p.{{QbPublication.publicationId}} AS pid, p.{{QbPublication.status}} AS v_status,
           p.{{QbPublication.rewardMethod}} AS method,
           coalesce(p.{{QbPublication.budgetCap}}, p.{{QbPublication.maxSpend}}) AS ceiling
    FROM {{QbPublication}} p),
outstanding AS (
    SELECT coalesce(sum(greatest(m.ceiling - coalesce(n.{{QbPublicationCounter.spent}}, 0), 0)), 0) AS v_max,
           count(*) AS running
    FROM mine m
    LEFT JOIN {{QbPublicationCounter}} n ON n.{{QbPublicationCounter.publicationId}} = m.pid
    WHERE m.method = 'PLATFORM' AND m.v_status IN ('SCHEDULED', 'LIVE', 'PAUSED', 'FUNDS_SHORT')),
pace AS (
    SELECT round(coalesce(sum(h.{{QbAnalyticsHour.spent}}), 0) / 7) AS daily
    FROM {{QbAnalyticsHour}} h
    WHERE h.{{QbAnalyticsHour.publicationId}} IN (SELECT m.pid FROM mine m WHERE m.method = 'PLATFORM')
      AND h.{{QbAnalyticsHour.hourStart}} > CAST(:at AS timestamptz) - interval '7 days'
      AND h.{{QbAnalyticsHour.hourStart}} <= CAST(:at AS timestamptz)),
wallet AS (
    SELECT coalesce(max(w.{{QbWallet.balance}} - w.{{QbWallet.held}}), 0) AS available
    FROM {{QbWallet}} w
    WHERE w.{{QbWallet.kind}} = 'SPONSOR'),
notice AS (
    SELECT max(CAST(n.{{SysParam.value}} AS int)) AS days
    FROM {{SysParam}} n
    WHERE n.{{SysParam.paramKey}} = 'qb.sponsor.wallet-runway-notice-days'
      AND n.{{SysParam.value}} ~ '^[0-9]{1,6}$'),
states AS (
    SELECT count(*) FILTER (WHERE m.v_status = 'PENDING_REVIEW') AS in_review,
           count(*) FILTER (WHERE m.v_status = 'SCHEDULED')      AS scheduled,
           count(*) FILTER (WHERE m.v_status = 'DRAFT')          AS drafts,
           count(*) FILTER (WHERE m.v_status = 'ENDED')          AS ended,
           count(*) FILTER (WHERE m.v_status <> 'DRAFT')         AS submitted
    FROM mine m),
runway AS (
    SELECT CASE WHEN p.daily > 0 THEN floor(greatest(w.available, 0) / p.daily) END AS days
    FROM pace p CROSS JOIN wallet w)
SELECT
    c.oldest                                           AS claimsOldestAt,
    CAST(c.pubs AS numeric(9, 0))                      AS claimsPublications,
    c.pub_name                                         AS claimsPublicationName,
    w.available                                        AS walletAvailable,
    o.v_max                                            AS walletMaxOutstanding,
    p.daily                                            AS walletDailySpend,
    CAST(r.days AS numeric(9, 0))                      AS walletRunwayDays,
    CAST(CASE WHEN o.running > 0
                   AND (o.v_max > w.available OR (r.days IS NOT NULL AND r.days <= n.days))
              THEN 1 ELSE 0 END AS numeric(1, 0))     AS walletRunway,
    CAST(s.in_review AS numeric(9, 0))                 AS inReview,
    CAST(s.scheduled AS numeric(9, 0))                 AS scheduled,
    CAST(s.drafts AS numeric(9, 0))                    AS drafts,
    CAST(s.ended AS numeric(9, 0))                     AS ended,
    CAST(CASE WHEN s.submitted > 0 THEN 1 ELSE 0 END AS numeric(1, 0)) AS everSubmitted
FROM claims c
CROSS JOIN outstanding o
CROSS JOIN pace p
CROSS JOIN wallet w
CROSS JOIN notice n
CROSS JOIN states s
CROSS JOIN runway r
