/*---
id: qb.public.push-code
description: >-
  Q124 (boards ㉕+, ㉕+c): an operator's push code, by the code in the link (/r/<code>), before anyone signs in: the
  operator's name ("由 … 推荐") and whether the code still works
access: public
entities: [QbOperatorPushCode, QbOperator]
datasets:
  QbOperatorPushCode: urn:jabiz:dataset:public:QbOperatorPushCode
  QbOperator: urn:jabiz:dataset:public:QbOperator
params:
  code: { like: QbOperatorPushCode.code, required: true, description: The code in the link }
results:
  code:         { from: QbOperatorPushCode.code }
  operatorName: { from: QbOperator.name }
  active:       { kind: { type: bool } }
list:
  key: [code]
---*/
-- A code works while it is not stopped and its operator runs (the public operators are the running ones only). A
-- stopped code, or one of a suspended operator, names nobody: the page says the link no longer works (㉕+c), the
-- same as for a code that was never made. The code is random (50 bits), so none is found by guessing.
SELECT c.{{QbOperatorPushCode.code}} AS code,
       -- The three languages, package 3: in the visitor's language (:__language, 17zz61), else as written (qb_text, V178).
       CASE WHEN c.{{QbOperatorPushCode.stoppedAt}} IS NULL
            THEN qb_text(CAST(o.{{QbOperator.nameTranslations}} AS jsonb), CAST(NULL AS text), CAST(:__language AS text),
                o.{{QbOperator.name}}) END AS operatorName,
       (c.{{QbOperatorPushCode.stoppedAt}} IS NULL AND o.{{QbOperator.operatorId}} IS NOT NULL) AS active
FROM {{QbOperatorPushCode}} c
LEFT JOIN {{QbOperator}} o ON CAST(o.{{QbOperator.operatorId}} AS text) = c.{{QbOperatorPushCode.operatorId}}
WHERE c.{{QbOperatorPushCode.code}} = :code
