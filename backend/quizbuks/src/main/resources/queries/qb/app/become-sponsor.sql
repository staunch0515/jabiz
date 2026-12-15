/*---
id: qb.app.become-sponsor
description: >-
  Q124 (boards ㉕+, ㉕+a–h, ㉖+'s row 成为发起方): the App's page of becoming a Sponsor, one row. The gate quiz (the
  controlled parameter qb.become-sponsor.publication; gated false without it), the caller's attempt of it (none, going
  on, finished and not passed: another round may start (㉕+f), passed: the first pass, final), passed also when the
  first pass is recorded for an earlier publication of the quiz (QbBecomeSponsorPass), the push code the page
  came with (?op=, /r/<code>) and whether it still works (㉕+c), and the operator that will review the application as
  QB_SPONSOR_APPLY assigns it: the caller's own when they have one (an existing Sponsor keeps theirs), else the operator
  of the code the pass carried, else (before a pass) of the code given, while it runs and takes Sponsors, else the
  operator of new Sponsors (the platform's). Never the person's choice. The platform fee Kudos are
  qb.app.become-sponsor-grant at passedAt (else now); the quiz's card is qb.app.publication.
entities: [SysParam, QbAttempt, QbBecomeSponsorPass, QbSponsor, QbSponsorOperator, QbOperator, QbOperatorPushCode]
datasets:
  SysParam: urn:jabiz:dataset:now:SysParam
  QbAttempt: urn:jabiz:dataset:taker:QbAttempt
  QbBecomeSponsorPass: urn:jabiz:dataset:taker:QbBecomeSponsorPass
  QbSponsor: urn:jabiz:dataset:sponsor:QbSponsor
  QbSponsorOperator: urn:jabiz:dataset:sponsor:QbSponsorOperator
  QbOperator: urn:jabiz:dataset:default:QbOperator
  QbOperatorPushCode: urn:jabiz:dataset:default:QbOperatorPushCode
params:
  code: { like: QbOperatorPushCode.code, description: "The push code the page came with (?op=), if any" }
results:
  gated:            { kind: { type: bool } }
  publicationId:    { kind: { type: text, maxLength: 36 } }
  attemptId:        { from: QbAttempt.attemptId }
  attemptStatus:    { from: QbAttempt.status }
  passed:           { kind: { type: bool } }
  round:            { from: QbAttempt.round }
  passedAt:         { from: QbAttempt.submittedAt }
  codeGiven:        { kind: { type: bool } }
  codeActive:       { kind: { type: bool } }
  codeOperatorName: { from: QbOperator.name }
  operatorName:     { from: QbOperator.name }
  operatorIntro:    { from: QbOperator.intro }
  operatorPlatform: { kind: { type: bool } }
  operatorReason:   { kind: { type: text, maxLength: 20 } }
  sponsorStatus:    { from: QbSponsor.reviewStatus }
list:
  key: [gated]
permissions: [qb.play]
---*/
-- One row. operatorReason: ASSIGNED (the caller's own operator), PUSH (the code's: the pass's, else the one given),
-- FALLBACK (the code's operator no longer takes Sponsors: the platform's; the application tells them), PLATFORM (no
-- code). A code is active while not stopped and its operator runs; codeOperatorName is null for a stopped one and for a
-- suspended operator's (㉕+c names nobody). The rule is SponsorProcesses.operatorOf's (BecomeSponsorIT compares).
-- Every text in the caller's interface language (:__language, 17zz61), else its author's original (qb_text, V176/V178; the three languages, package 3):
-- the operators' names; an operator's introduction has no translations and is as written.
WITH param AS (
    SELECT lower(btrim(max(CAST(p.{{SysParam.value}} AS text)))) AS value
    FROM {{SysParam}} p
    WHERE p.{{SysParam.paramKey}} = 'qb.become-sponsor.publication'
), mine AS (
    SELECT a.{{QbAttempt.attemptId}} AS attempt_id, a.{{QbAttempt.status}} AS status, a.{{QbAttempt.passed}} AS passed,
           a.{{QbAttempt.round}} AS round, a.{{QbAttempt.submittedAt}} AS submitted_at,
           a.{{QbAttempt.pushCode}} AS push_code
    FROM {{QbAttempt}} a, param
    WHERE CAST(a.{{QbAttempt.publicationId}} AS text) = param.value
    LIMIT 1
), rec AS (
    -- The recorded first pass (of whichever publication the gate named then): it decides once written.
    SELECT r.{{QbBecomeSponsorPass.passedAt}} AS passed_at, r.{{QbBecomeSponsorPass.pushCode}} AS push_code
    FROM {{QbBecomeSponsorPass}} r LIMIT 1
), first_pass AS (
    SELECT passed_at, push_code FROM rec
    UNION ALL
    SELECT submitted_at, push_code FROM mine WHERE passed AND NOT EXISTS (SELECT 1 FROM rec)
), given AS (
    SELECT c.{{QbOperatorPushCode.operatorId}} AS operator_id,
           c.{{QbOperatorPushCode.stoppedAt}} IS NULL AND o.{{QbOperator.status}} = 'ACTIVE' AS active,
           CASE WHEN c.{{QbOperatorPushCode.stoppedAt}} IS NULL AND o.{{QbOperator.status}} = 'ACTIVE'
                THEN qb_text(CAST(o.{{QbOperator.nameTranslations}} AS jsonb), CAST(NULL AS text),
                             CAST(:__language AS text), o.{{QbOperator.name}}) END AS operator_name
    FROM {{QbOperatorPushCode}} c
    JOIN {{QbOperator}} o ON CAST(o.{{QbOperator.operatorId}} AS text) = c.{{QbOperatorPushCode.operatorId}}
    WHERE CAST(:code AS text) IS NOT NULL AND c.{{QbOperatorPushCode.code}} = upper(btrim(CAST(:code AS text)))
), used AS (
    -- The code that decides: the pass's (permanent, even stopped since); before a pass the one given, else the one
    -- the try that failed was started with (a new round keeps it, AttemptProcesses).
    SELECT c.{{QbOperatorPushCode.operatorId}} AS operator_id
    FROM {{QbOperatorPushCode}} c
    WHERE c.{{QbOperatorPushCode.code}} = CASE WHEN EXISTS (SELECT 1 FROM first_pass)
        THEN (SELECT push_code FROM first_pass)
        ELSE coalesce((SELECT CAST(upper(btrim(CAST(:code AS text))) AS varchar(16)) WHERE (SELECT active FROM given)),
                      (SELECT push_code FROM mine)) END
), used_running AS (
    SELECT used.operator_id FROM used JOIN {{QbOperator}} o
        ON CAST(o.{{QbOperator.operatorId}} AS text) = used.operator_id
       AND o.{{QbOperator.status}} = 'ACTIVE'
       AND 'SPONSOR' = ANY(string_to_array(o.{{QbOperator.publisherKinds}}, ','))
), own AS (
    SELECT so.{{QbSponsorOperator.operatorId}} AS operator_id FROM {{QbSponsorOperator}} so LIMIT 1
), platform AS (
    SELECT CAST(o.{{QbOperator.operatorId}} AS text) AS operator_id FROM {{QbOperator}} o
    WHERE o.{{QbOperator.defaultForNew}} LIMIT 1
), chosen AS (
    SELECT CASE WHEN (SELECT operator_id FROM own) IS NOT NULL THEN (SELECT operator_id FROM own)
                WHEN (SELECT operator_id FROM used_running) IS NOT NULL THEN (SELECT operator_id FROM used_running)
                ELSE (SELECT operator_id FROM platform) END AS operator_id,
           CASE WHEN (SELECT operator_id FROM own) IS NOT NULL THEN 'ASSIGNED'
                WHEN (SELECT operator_id FROM used_running) IS NOT NULL THEN 'PUSH'
                WHEN (SELECT operator_id FROM used) IS NOT NULL THEN 'FALLBACK'
                ELSE 'PLATFORM' END AS reason
)
SELECT
    coalesce(param.value, '') <> '' AS gated,
    CAST(CASE WHEN coalesce(param.value, '') <> '' THEN param.value END AS varchar(36)) AS publicationId,
    (SELECT attempt_id FROM mine) AS attemptId,
    (SELECT status FROM mine) AS attemptStatus,
    EXISTS (SELECT 1 FROM first_pass) AS passed,
    (SELECT round FROM mine) AS round,
    (SELECT passed_at FROM first_pass) AS passedAt,
    CAST(:code AS text) IS NOT NULL AS codeGiven,
    coalesce((SELECT active FROM given), false) AS codeActive,
    (SELECT operator_name FROM given) AS codeOperatorName,
    qb_text(CAST(o.{{QbOperator.nameTranslations}} AS jsonb), CAST(NULL AS text), CAST(:__language AS text),
        o.{{QbOperator.name}}) AS operatorName,
    o.{{QbOperator.intro}} AS operatorIntro,
    coalesce(o.{{QbOperator.defaultForNew}}, false) AS operatorPlatform,
    CAST(chosen.reason AS varchar(20)) AS operatorReason,
    (SELECT s.{{QbSponsor.reviewStatus}} FROM {{QbSponsor}} s LIMIT 1) AS sponsorStatus
FROM (SELECT 1) one
LEFT JOIN param ON true
CROSS JOIN chosen
LEFT JOIN {{QbOperator}} o ON CAST(o.{{QbOperator.operatorId}} AS text) = chosen.operator_id
