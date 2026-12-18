/*---
id: qb.admin.ai-consult-week
description: >-
  Board B12: the AI consultations started in a period (the page's week): how many, by visitors and by Sponsors, the
  industry and the difficulty the AI noted most often, and how many visitors consulted and became a Sponsor (the
  visitors, each counted once). Counts only, never a person.
entities: [QbAiConsult]
datasets:
  QbAiConsult: urn:jabiz:dataset:admin:QbAiConsult
params:
  from: { kind: { type: temporal, role: EVENT_TIME }, required: true, description: The period's start (included) }
  to:   { kind: { type: temporal, role: EVENT_TIME }, required: true, description: The period's end (not included) }
results:
  total:         { kind: { type: numeric, precision: 9, scale: 0 } }
  visitors:      { kind: { type: numeric, precision: 9, scale: 0 } }
  sponsors:      { kind: { type: numeric, precision: 9, scale: 0 } }
  industry:      { from: QbAiConsult.industry }
  industryCount: { kind: { type: numeric, precision: 9, scale: 0 } }
  pain:          { from: QbAiConsult.pain }
  painCount:     { kind: { type: numeric, precision: 9, scale: 0 } }
  becameSponsor: { kind: { type: numeric, precision: 9, scale: 0 } }
permissions: [qb.ai-consult.read]
---*/
WITH period AS (
    SELECT c.*
    FROM {{QbAiConsult}} c
    WHERE c.{{QbAiConsult.createdAt}} >= CAST(:from AS timestamptz)
      AND c.{{QbAiConsult.createdAt}} < CAST(:to AS timestamptz)),
industries AS (
    SELECT p.{{QbAiConsult.industry}} AS industry, count(*) AS n
    FROM period p
    WHERE p.{{QbAiConsult.industry}} IS NOT NULL
    GROUP BY p.{{QbAiConsult.industry}}
    ORDER BY count(*) DESC, p.{{QbAiConsult.industry}}
    LIMIT 1),
pains AS (
    SELECT p.{{QbAiConsult.pain}} AS pain, count(*) AS n
    FROM period p
    WHERE p.{{QbAiConsult.pain}} IS NOT NULL
    GROUP BY p.{{QbAiConsult.pain}}
    ORDER BY count(*) DESC, p.{{QbAiConsult.pain}}
    LIMIT 1)
SELECT (SELECT count(*) FROM period) AS total,
       (SELECT count(*) FROM period p WHERE p.{{QbAiConsult.channel}} = 'VISITOR') AS visitors,
       (SELECT count(*) FROM period p WHERE p.{{QbAiConsult.channel}} = 'SPONSOR') AS sponsors,
       (SELECT i.industry FROM industries i) AS industry,
       coalesce((SELECT i.n FROM industries i), 0) AS industryCount,
       (SELECT x.pain FROM pains x) AS pain,
       coalesce((SELECT x.n FROM pains x), 0) AS painCount,
       (SELECT count(DISTINCT p.{{QbAiConsult.visitorKey}}) FROM period p
        WHERE p.{{QbAiConsult.channel}} = 'VISITOR' AND p.{{QbAiConsult.becameSponsor}}) AS becameSponsor
