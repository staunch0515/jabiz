/*---
id: qb.public.prospect-trial
description: >-
  A trial quiz a prospecting mail sent (Q48c), by the random key of its link; Q119h (board S4): with the site it was
  made from and the operator that prepared it (the default operator's trial names the platform instead). Q124 (decision
  3): the operator's push code in use, which the page's sign-up link carries (/r/<code>?src=<key>): whoever passes the
  gate quiz by it becomes that operator's Sponsor; none when the operator has none in use (the link has no code)
access: public
entities: [QbProspect, QbOperator, QbOperatorPushCode]
datasets:
  QbProspect: urn:jabiz:dataset:public:QbProspect
  QbOperator: urn:jabiz:dataset:public:QbOperator
  QbOperatorPushCode: urn:jabiz:dataset:public:QbOperatorPushCode
params:
  key: { like: QbProspect.trialKey, required: true, description: The key in the mail's link }
results:
  trialKey:        { from: QbProspect.trialKey }
  company:         { from: QbProspect.company }
  language:        { from: QbProspect.language }
  trial:           { from: QbProspect.trial }
  domain:          { from: QbProspect.domain }
  operatorName:    { from: QbOperator.name }
  operatorDefault: { kind: { type: bool } }
  pushCode:        { from: QbOperatorPushCode.code }
list:
  key: [trialKey]
---*/
-- Only what went out (the public dataset's scope); the key is random (24 bytes), so no other business's trial is
-- found by guessing. The operator is the prospect's owner (F-S1: always an operator); only its name is shown, and
-- whether it is the operator of new sponsors (the platform's own, which the page names by the brand).
SELECT p.{{QbProspect.trialKey}} AS trialKey, p.{{QbProspect.company}} AS company,
       p.{{QbProspect.language}} AS language, p.{{QbProspect.trial}} AS trial, p.{{QbProspect.domain}} AS domain,
       -- The three languages, package 3: the operator's name in the visitor's language, else as written (V178).
       qb_text(CAST(o.{{QbOperator.nameTranslations}} AS jsonb), CAST(NULL AS text), CAST(:__language AS text),
           o.{{QbOperator.name}}) AS operatorName, coalesce(o.{{QbOperator.defaultForNew}}, false) AS operatorDefault,
       (SELECT c.{{QbOperatorPushCode.code}} FROM {{QbOperatorPushCode}} c
        WHERE o.{{QbOperator.operatorId}} IS NOT NULL
          AND c.{{QbOperatorPushCode.operatorId}} = p.{{QbProspect.owner}}
          AND c.{{QbOperatorPushCode.stoppedAt}} IS NULL LIMIT 1) AS pushCode
FROM {{QbProspect}} p
LEFT JOIN {{QbOperator}} o ON CAST(o.{{QbOperator.operatorId}} AS text) = p.{{QbProspect.owner}}
WHERE p.{{QbProspect.trialKey}} = :key
