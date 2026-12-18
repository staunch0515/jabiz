/*---
id: qb.system.ai-consult-retention-due
description: >-
  The AI consultations past qb.ai.consult.retention-days days since they started (the items of the job
  qb.ai-consult-retention; QB_AI_CONSULT_RETENTION reads its consultation again under its lock)
entities: [QbAiConsult, SysParam]
datasets:
  QbAiConsult: urn:jabiz:dataset:default:QbAiConsult
  SysParam: urn:jabiz:dataset:now:SysParam
params:
  at:        { kind: { type: temporal, role: EVENT_TIME }, required: true, description: The time of the run }
  consultId: { kind: { type: text, maxLength: 36 }, description: "Only this consultation (the item's check under its lock)" }
results:
  consultId: { from: QbAiConsult.consultId }
  createdAt: { from: QbAiConsult.createdAt }
list:
  sorts: [createdAt]
  defaultSort: { field: createdAt, asc: true }
  key: [consultId]
permissions: [qb.ai.system]
---*/
-- The days (not a whole number, or none yet: 365; within 1 to 3650).
WITH params AS (
    SELECT greatest(1, least(3650, coalesce(max(CASE WHEN CAST(p.{{SysParam.value}} AS text) ~ '^[0-9]{1,4}$'
                                                     THEN CAST(CAST(p.{{SysParam.value}} AS text) AS int) END),
                                            365))) AS days
    FROM {{SysParam}} p
    WHERE p.{{SysParam.paramKey}} = 'qb.ai.consult.retention-days')
SELECT c.{{QbAiConsult.consultId}} AS consultId, c.{{QbAiConsult.createdAt}} AS createdAt
FROM {{QbAiConsult}} c
CROSS JOIN params p
WHERE c.{{QbAiConsult.createdAt}} <= CAST(:at AS timestamptz) - p.days * interval '1 day'
  AND (CAST(:consultId AS text) IS NULL OR CAST(c.{{QbAiConsult.consultId}} AS text) = CAST(:consultId AS text))
