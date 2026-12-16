/*---
id: qb.sponsor.ai-skill-jobs
description: >-
  S13t, S13bt: the caller's AI translations of one of their maps or of their achievements (kind SKILL_TEXTS), newest
  first, with the candidates while they wait for the Sponsor to adopt them; not the model that answered
entities: [QbAiJob]
datasets:
  QbAiJob: urn:jabiz:dataset:sponsor:QbAiJob
params:
  subject: { kind: { type: text, maxLength: 64 }, required: true, description: "tree:<map> or achievements" }
results:
  aiJobId:        { from: QbAiJob.aiJobId }
  externalJobId:  { from: QbAiJob.externalJobId }
  kind:           { from: QbAiJob.kind }
  status:         { from: QbAiJob.status }
  params:         { from: QbAiJob.params }
  candidates:     { from: QbAiJob.candidates }
  candidateCount: { from: QbAiJob.candidateCount }
  invalidCount:   { from: QbAiJob.invalidCount }
  acceptedCount:  { from: QbAiJob.acceptedCount }
  failureCode:    { from: QbAiJob.failureCode }
  requestedAt:    { from: QbAiJob.requestedAt }
  finishedAt:     { from: QbAiJob.finishedAt }
  expiresAt:      { from: QbAiJob.expiresAt }
list:
  sorts: [requestedAt]
  defaultSort: { field: requestedAt, asc: false }
  key: [aiJobId]
permissions: [qb.ai.use]
---*/
-- The caller's own rows only (the dataset's scope); a job's subject is in its params (SkillTranslateProcesses).
SELECT
    j.{{QbAiJob.aiJobId}}        AS aiJobId,
    j.{{QbAiJob.externalJobId}}  AS externalJobId,
    j.{{QbAiJob.kind}}           AS kind,
    j.{{QbAiJob.status}}         AS status,
    j.{{QbAiJob.params}}         AS params,
    j.{{QbAiJob.candidates}}     AS candidates,
    j.{{QbAiJob.candidateCount}} AS candidateCount,
    j.{{QbAiJob.invalidCount}}   AS invalidCount,
    j.{{QbAiJob.acceptedCount}}  AS acceptedCount,
    j.{{QbAiJob.failureCode}}    AS failureCode,
    j.{{QbAiJob.requestedAt}}    AS requestedAt,
    j.{{QbAiJob.finishedAt}}     AS finishedAt,
    j.{{QbAiJob.expiresAt}}      AS expiresAt
FROM {{QbAiJob}} j
WHERE j.{{QbAiJob.kind}} = 'SKILL_TEXTS'
  AND CAST(j.{{QbAiJob.params}} AS jsonb) ->> 'subject' = CAST(:subject AS varchar)
