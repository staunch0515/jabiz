/*---
id: qb.sponsor.ai-consult-messages
description: >-
  Board SAI: the messages of one of the Sponsor's own AI consultations, in order: the AI's (its question with the
  options, or its plan, as a JSON document) and the Sponsor's answers, with the answer's state (being answered, answered,
  not answered) and the AI job that answered it (its usage is on the AI credit page)
entities: [QbAiConsultMessage, QbAiJob]
datasets:
  QbAiConsultMessage: urn:jabiz:dataset:sponsor:QbAiConsultMessage
  QbAiJob: urn:jabiz:dataset:sponsor:QbAiJob
params:
  consultId: { like: QbAiConsultMessage.consultId, required: true, description: The consultation }
results:
  messageId:    { from: QbAiConsultMessage.messageId }
  seq:          { from: QbAiConsultMessage.seq }
  role:         { from: QbAiConsultMessage.role }
  body:         { from: QbAiConsultMessage.body }
  jobStatus:    { from: QbAiConsultMessage.jobStatus }
  aiJobId:      { from: QbAiConsultMessage.aiJobId }
  inputTokens:  { from: QbAiJob.inputTokens }
  outputTokens: { from: QbAiJob.outputTokens }
  feeYen:       { from: QbAiJob.feeYen }
  reservedYen:  { from: QbAiJob.reservedYen }
  createdAt:    { from: QbAiConsultMessage.createdAt }
list:
  sorts: [seq]
  defaultSort: { field: seq, asc: true }
  key: [messageId]
permissions: [qb.ai-consult.use]
---*/
-- The job is the Sponsor's own (the job dataset's scope): what the answer cost, or holds while it runs.
SELECT m.{{QbAiConsultMessage.messageId}} AS messageId,
       m.{{QbAiConsultMessage.seq}} AS seq,
       m.{{QbAiConsultMessage.role}} AS role,
       m.{{QbAiConsultMessage.body}} AS body,
       m.{{QbAiConsultMessage.jobStatus}} AS jobStatus,
       m.{{QbAiConsultMessage.aiJobId}} AS aiJobId,
       j.{{QbAiJob.inputTokens}} AS inputTokens,
       j.{{QbAiJob.outputTokens}} AS outputTokens,
       j.{{QbAiJob.feeYen}} AS feeYen,
       j.{{QbAiJob.reservedYen}} AS reservedYen,
       m.{{QbAiConsultMessage.createdAt}} AS createdAt
FROM {{QbAiConsultMessage}} m
LEFT JOIN {{QbAiJob}} j ON CAST(j.{{QbAiJob.aiJobId}} AS text) = m.{{QbAiConsultMessage.aiJobId}}
WHERE m.{{QbAiConsultMessage.consultId}} = :consultId
