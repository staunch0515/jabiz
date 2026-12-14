/*---
id: qb.operator.recruit
description: >-
  Q124 (board O1): the caller's operator's push code (the one in use; none before the first is made with
  QB_OPERATOR_PUSH_CODE_ISSUE) and what its codes brought over a period: the opens of the page by a code (visitors once
  a day, approximate: the public counter qb.push-code-open), the first passes of the gate quiz by a code, and of the
  Sponsors assigned by a code those who applied and those approved. With no period, every day (board O1: "all"). The
  people of the last days are in qb.operator.recruits (by QB_OPERATOR_RECRUITS: the name only until they apply).
entities: [QbOperatorMember, QbOperatorPushCode, PublicCounterDay, QbAttempt, QbSponsorOperator, QbSponsor]
datasets:
  QbOperatorMember: urn:jabiz:dataset:operator:QbOperatorMember
  QbOperatorPushCode: urn:jabiz:dataset:default:QbOperatorPushCode
  PublicCounterDay: urn:jabiz:dataset:admin:PublicCounterDay
  QbAttempt: urn:jabiz:dataset:default:QbAttempt
  QbSponsorOperator: urn:jabiz:dataset:default:QbSponsorOperator
  QbSponsor: urn:jabiz:dataset:default:QbSponsor
params:
  from: { kind: { type: date }, description: "The first day of the period; with no from and no to, every day (board O1: all)" }
  to:   { kind: { type: date }, description: The last day of the period (given with from) }
  zone: { kind: { type: text, maxLength: 64 }, required: true, description: "The page's time zone (IANA): where a day begins" }
results:
  code:      { from: QbOperatorPushCode.code }
  createdAt: { from: QbOperatorPushCode.createdAt }
  opens:     { kind: { type: numeric, precision: 18, scale: 0 } }
  passes:    { kind: { type: numeric, precision: 18, scale: 0 } }
  applied:   { kind: { type: numeric, precision: 18, scale: 0 } }
  approved:  { kind: { type: numeric, precision: 18, scale: 0 } }
list:
  key: [code]
permissions: [qb.operator.use]
---*/
-- One row while the caller is a member of an operator (the operator dataset holds their own membership). Every code
-- the operator ever had counts (a pass by a code stopped since still came by it). The passes go by the partial index
-- on the attempts' push code (V172); the assignments by push code are written "push:<code>" (QbOperators.BY_PUSH_PREFIX).
WITH me AS (
    SELECT m.{{QbOperatorMember.operatorId}} AS operator_id FROM {{QbOperatorMember}} m
    WHERE m.{{QbOperatorMember.removedAt}} IS NULL LIMIT 1
), codes AS (
    SELECT c.{{QbOperatorPushCode.code}} AS code, c.{{QbOperatorPushCode.createdAt}} AS created_at,
           c.{{QbOperatorPushCode.stoppedAt}} AS stopped_at
    FROM {{QbOperatorPushCode}} c JOIN me ON c.{{QbOperatorPushCode.operatorId}} = me.operator_id
), period AS (
    -- A period of at most 400 days; with neither end given, every day (the board's "all": the codes' whole life).
    SELECT CASE WHEN CAST(:from AS date) IS NULL AND CAST(:to AS date) IS NULL THEN DATE '-infinity'
                ELSE CAST(:from AS date) END AS first_day,
           CASE WHEN CAST(:from AS date) IS NULL AND CAST(:to AS date) IS NULL THEN DATE 'infinity'
                ELSE least(CAST(:to AS date), CAST(:from AS date) + 399) END AS last_day,
           CASE WHEN CAST(:from AS date) IS NULL AND CAST(:to AS date) IS NULL THEN TIMESTAMPTZ '-infinity'
                ELSE CAST(CAST(:from AS date) AS timestamp) AT TIME ZONE CAST(:zone AS text) END AS starts,
           CASE WHEN CAST(:from AS date) IS NULL AND CAST(:to AS date) IS NULL THEN TIMESTAMPTZ 'infinity'
                ELSE CAST(least(CAST(:to AS date), CAST(:from AS date) + 399) + 1 AS timestamp)
                     AT TIME ZONE CAST(:zone AS text) END AS ends
)
SELECT
    (SELECT code FROM codes WHERE stopped_at IS NULL LIMIT 1) AS code,
    (SELECT created_at FROM codes WHERE stopped_at IS NULL LIMIT 1) AS createdAt,
    (SELECT coalesce(sum(d.{{PublicCounterDay.hits}}), 0) FROM {{PublicCounterDay}} d, period
     WHERE d.{{PublicCounterDay.counterName}} = 'qb.push-code-open'
       AND d.{{PublicCounterDay.ownerKey}} = (SELECT operator_id FROM me)
       AND d.{{PublicCounterDay.day}} BETWEEN period.first_day AND period.last_day) AS opens,
    (SELECT count(*) FROM {{QbAttempt}} a, period
     WHERE a.{{QbAttempt.pushCode}} IN (SELECT code FROM codes) AND a.{{QbAttempt.passed}}
       AND a.{{QbAttempt.submittedAt}} >= period.starts AND a.{{QbAttempt.submittedAt}} < period.ends) AS passes,
    (SELECT count(*) FROM {{QbSponsorOperator}} so
     JOIN {{QbSponsor}} s ON s.{{QbSponsor.userId}} = so.{{QbSponsorOperator.userId}}, period
     WHERE so.{{QbSponsorOperator.operatorId}} = (SELECT operator_id FROM me)
       AND so.{{QbSponsorOperator.assignedBy}} LIKE 'push:%'
       AND so.{{QbSponsorOperator.assignedAt}} >= period.starts AND so.{{QbSponsorOperator.assignedAt}} < period.ends)
        AS applied,
    (SELECT count(*) FROM {{QbSponsorOperator}} so
     JOIN {{QbSponsor}} s ON s.{{QbSponsor.userId}} = so.{{QbSponsorOperator.userId}}, period
     WHERE so.{{QbSponsorOperator.operatorId}} = (SELECT operator_id FROM me)
       AND so.{{QbSponsorOperator.assignedBy}} LIKE 'push:%'
       AND s.{{QbSponsor.reviewStatus}} = 'APPROVED'
       AND so.{{QbSponsorOperator.assignedAt}} >= period.starts AND so.{{QbSponsorOperator.assignedAt}} < period.ends)
        AS approved
FROM me
