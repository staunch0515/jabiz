/*---
id: qb.system.ai-consult-visitor-today
description: >-
  B11: how many answers the business site's visitors gave the AI consultation since the start of the day, the
  platform's daily total that qb.ai.consult.visitor-daily caps (read by QB_AI_CONSULT_VISITOR_ASK). A visitor's answer is
  a message of the person with no Sponsor; a retry is the same message again, not counted twice.
entities: [QbAiConsultMessage]
datasets:
  QbAiConsultMessage: urn:jabiz:dataset:default:QbAiConsultMessage
params:
  since: { kind: { type: temporal, role: EVENT_TIME }, required: true, description: The start of the day in the deployment's zone }
results:
  answers: { kind: { type: numeric, precision: 9, scale: 0 } }
permissions: [qb.ai.system]
---*/
-- Through the index on created_at (qb_ai_consult_message_created_idx).
SELECT CAST(count(*) AS numeric(9, 0)) AS answers
FROM {{QbAiConsultMessage}} m
WHERE m.{{QbAiConsultMessage.createdAt}} >= :since
  AND m.{{QbAiConsultMessage.sponsorId}} IS NULL
  AND m.{{QbAiConsultMessage.role}} = 'PERSON'
