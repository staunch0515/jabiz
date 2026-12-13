/*---
id: qb.sponsor.apply-gate
description: >-
  Q124 (boards S5g, S5a, S5b, S5c): whether the gate of becoming a Sponsor (the controlled parameter
  qb.become-sponsor.publication) is set, whether the caller passed its quiz and when, the quiz's publication, and the
  operator that will review the application as QB_SPONSOR_APPLY assigns it (the card "你的运营商", which nobody can
  change): the caller's own if they have one, else the operator of the push code the passing attempt carried (while it
  runs), else the operator of new Sponsors. The platform fee Kudos the pass earned: qb.sponsor.become-sponsor-grant at
  passedAt (frozen at the pass)
entities: [SysParam, QbAttempt, QbBecomeSponsorPass, QbPublicationCard, QbSponsorOperator, QbOperator, QbOperatorPushCode]
datasets:
  SysParam: urn:jabiz:dataset:now:SysParam
  QbAttempt: urn:jabiz:dataset:taker:QbAttempt
  QbBecomeSponsorPass: urn:jabiz:dataset:taker:QbBecomeSponsorPass
  QbPublicationCard: urn:jabiz:dataset:default:QbPublicationCard
  QbSponsorOperator: urn:jabiz:dataset:sponsor:QbSponsorOperator
  QbOperator: urn:jabiz:dataset:default:QbOperator
  QbOperatorPushCode: urn:jabiz:dataset:default:QbOperatorPushCode
params:
  at: { kind: { type: temporal, role: EVENT_TIME }, required: true, description: The time asked for (the page's now) }
results:
  gated:            { kind: { type: bool } }
  open:             { kind: { type: bool } }
  passedAt:         { from: QbAttempt.submittedAt }
  publicationId:    { kind: { type: text, maxLength: 36 } }
  questions:        { kind: { type: numeric, precision: 5, scale: 0 } }
  operatorName:     { from: QbOperator.name }
  operatorIntro:    { from: QbOperator.intro }
  operatorContactName:  { from: QbOperator.contactName }
  operatorContactEmail: { from: QbOperator.contactEmail }
  operatorPlatform: { kind: { type: bool } }
  operatorReason:   { kind: { type: text, maxLength: 20 } }
list:
  key: [gated]
permissions: [qb.sponsor.me]
---*/
-- One row. The rule is SponsorProcesses.operatorOf's and SponsorApplyGuard's (BecomeSponsorIT compares): no parameter,
-- no gate (gated false); with one, open when the caller's first pass is recorded (QbBecomeSponsorPass, of whichever
-- publication the gate named then) or, until it is, their attempt of the publication it names passed (a passed
-- attempt is never replaced). operatorReason: ASSIGNED (the caller has an operator already),
-- PUSH (the push code's operator), FALLBACK (the code's operator no longer runs: the platform's), PLATFORM (no code).
WITH param AS (
    SELECT lower(btrim(max(CAST(p.{{SysParam.value}} AS text)))) AS value
    FROM {{SysParam}} p
    WHERE p.{{SysParam.paramKey}} = 'qb.become-sponsor.publication'
), passed AS (
    SELECT r.{{QbBecomeSponsorPass.passedAt}} AS passed_at, r.{{QbBecomeSponsorPass.pushCode}} AS push_code
    FROM {{QbBecomeSponsorPass}} r, param
    WHERE coalesce(param.value, '') <> ''
    UNION ALL
    SELECT a.{{QbAttempt.submittedAt}}, a.{{QbAttempt.pushCode}}
    FROM {{QbAttempt}} a, param
    WHERE CAST(a.{{QbAttempt.publicationId}} AS text) = param.value AND a.{{QbAttempt.passed}}
      AND NOT EXISTS (SELECT 1 FROM {{QbBecomeSponsorPass}})
    LIMIT 1
), own AS (
    SELECT so.{{QbSponsorOperator.operatorId}} AS operator_id FROM {{QbSponsorOperator}} so LIMIT 1
), coded AS (
    SELECT c.{{QbOperatorPushCode.operatorId}} AS operator_id
    FROM passed JOIN {{QbOperatorPushCode}} c ON c.{{QbOperatorPushCode.code}} = passed.push_code
), coded_running AS (
    SELECT coded.operator_id FROM coded JOIN {{QbOperator}} o
        ON CAST(o.{{QbOperator.operatorId}} AS text) = coded.operator_id
       AND o.{{QbOperator.status}} = 'ACTIVE'
       AND 'SPONSOR' = ANY(string_to_array(o.{{QbOperator.publisherKinds}}, ','))
), platform AS (
    SELECT CAST(o.{{QbOperator.operatorId}} AS text) AS operator_id FROM {{QbOperator}} o
    WHERE o.{{QbOperator.defaultForNew}} LIMIT 1
), chosen AS (
    SELECT CASE WHEN (SELECT operator_id FROM own) IS NOT NULL THEN (SELECT operator_id FROM own)
                WHEN (SELECT operator_id FROM coded_running) IS NOT NULL THEN (SELECT operator_id FROM coded_running)
                ELSE (SELECT operator_id FROM platform) END AS operator_id,
           CASE WHEN (SELECT operator_id FROM own) IS NOT NULL THEN 'ASSIGNED'
                WHEN (SELECT operator_id FROM coded_running) IS NOT NULL THEN 'PUSH'
                WHEN (SELECT operator_id FROM coded) IS NOT NULL THEN 'FALLBACK'
                ELSE 'PLATFORM' END AS reason
)
SELECT
    coalesce(param.value, '') <> '' AS gated,
    EXISTS (SELECT 1 FROM passed) AS open,
    (SELECT passed_at FROM passed) AS passedAt,
    CAST(pc.{{QbPublicationCard.publicationId}} AS varchar(36)) AS publicationId,
    CAST(coalesce(pc.{{QbPublicationCard.pickCount}}, pc.{{QbPublicationCard.questionCount}}) AS numeric(5, 0)) AS questions,
    o.{{QbOperator.name}} AS operatorName,
    o.{{QbOperator.intro}} AS operatorIntro,
    o.{{QbOperator.contactName}} AS operatorContactName,
    o.{{QbOperator.contactEmail}} AS operatorContactEmail,
    coalesce(o.{{QbOperator.defaultForNew}}, false) AS operatorPlatform,
    CAST(chosen.reason AS varchar(20)) AS operatorReason
FROM param
CROSS JOIN chosen
LEFT JOIN {{QbOperator}} o ON CAST(o.{{QbOperator.operatorId}} AS text) = chosen.operator_id
LEFT JOIN {{QbPublicationCard}} pc
    ON CAST(pc.{{QbPublicationCard.publicationId}} AS text) = param.value
   AND pc.{{QbPublicationCard.status}} = 'LIVE'
   AND pc.{{QbPublicationCard.startAt}} <= :at AND :at < pc.{{QbPublicationCard.endAt}}
