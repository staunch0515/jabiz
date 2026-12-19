/*---
id: qb.sponsor.ai-consults
description: >-
  Board SAI: the Sponsor's own AI consultations, the latest first (the drawer opens the latest; a new round starts
  another)
entities: [QbAiConsult]
datasets:
  QbAiConsult: urn:jabiz:dataset:sponsor:QbAiConsult
results:
  consultId:      { from: QbAiConsult.consultId }
  language:       { from: QbAiConsult.language }
  answers:        { from: QbAiConsult.answers }
  status:         { from: QbAiConsult.status }
  createdAt:      { from: QbAiConsult.createdAt }
  lastActivityAt: { from: QbAiConsult.lastActivityAt }
list:
  sorts: [createdAt, lastActivityAt]
  defaultSort: { field: lastActivityAt, asc: false }
  key: [consultId]
permissions: [qb.ai-consult.use]
---*/
SELECT c.{{QbAiConsult.consultId}} AS consultId,
       c.{{QbAiConsult.language}} AS language,
       c.{{QbAiConsult.answers}} AS answers,
       c.{{QbAiConsult.status}} AS status,
       c.{{QbAiConsult.createdAt}} AS createdAt,
       c.{{QbAiConsult.lastActivityAt}} AS lastActivityAt
FROM {{QbAiConsult}} c
