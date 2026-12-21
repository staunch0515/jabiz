/*---
id: qb.sponsor.publication-version-groups
description: >-
  QB5: the groups of one version of one of the sponsor's quizzes, in the version's order (seq from 1), each with how
  many of the version's questions it holds ("这组有 240 题"), and a last row UNGROUPED when some question is in none;
  none once the quiz is removed
entities: [QbQuizVersion, QbQuiz]
datasets:
  QbQuizVersion: urn:jabiz:dataset:default:QbQuizVersion
  QbQuiz: urn:jabiz:dataset:sponsor:QbQuiz
params:
  versionId: { like: QbQuizVersion.versionId, required: true, description: The version }
results:
  groupId:       { kind: { type: text, maxLength: 36 } }
  name:          { kind: { type: text, maxLength: 40 } }
  seq:           { kind: { type: numeric, precision: 4, scale: 0 } }
  questionCount: { kind: { type: numeric, precision: 6, scale: 0 } }
list:
  sorts: [seq]
  defaultSort: { field: seq, asc: true }
  key: [groupId]
permissions: [qb.content.write]
personal: none
---*/
-- Only through the sponsor's own quizzes that are not removed, as qb.sponsor.quiz-version. The version's snapshot
-- (QuizSnapshots) lists its groups under "groups" and each question's under "group"; a question naming a group the
-- version has not is ungrouped (PublicationReadiness.groupCounts counts the same).
WITH s AS (
    SELECT CAST(v.{{QbQuizVersion.content}} AS jsonb) AS doc
    FROM {{QbQuizVersion}} v
    JOIN {{QbQuiz}} z ON z.{{QbQuiz.quizId}} = v.{{QbQuizVersion.quizId}}
    WHERE v.{{QbQuizVersion.versionId}} = :versionId
),
g AS (
    SELECT e.value ->> 'id' AS groupId, e.value ->> 'name' AS name, e.ordinality AS seq
    FROM s, jsonb_array_elements(coalesce(s.doc -> 'groups', '[]'::jsonb)) WITH ORDINALITY e(value, ordinality)
),
q AS (
    SELECT coalesce(g.groupId, 'UNGROUPED') AS groupId, count(*) AS n
    FROM s
    CROSS JOIN LATERAL jsonb_array_elements(coalesce(s.doc -> 'questions', '[]'::jsonb)) x(value)
    LEFT JOIN g ON g.groupId = x.value ->> 'group'
    GROUP BY 1
)
SELECT g.groupId AS groupId, g.name AS name, CAST(g.seq AS numeric(4, 0)) AS seq,
       CAST(coalesce(q.n, 0) AS numeric(6, 0)) AS questionCount
FROM g LEFT JOIN q ON q.groupId = g.groupId
UNION ALL
SELECT 'UNGROUPED', NULL, CAST((SELECT count(*) + 1 FROM g) AS numeric(4, 0)), CAST(q.n AS numeric(6, 0))
FROM q WHERE q.groupId = 'UNGROUPED'
