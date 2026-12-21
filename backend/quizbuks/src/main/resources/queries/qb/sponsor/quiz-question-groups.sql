/*---
id: qb.sponsor.quiz-question-groups
description: >-
  QB1, QB2: the groups one of the sponsor's own quizzes sorts its questions into, in their order (seq from 1), each
  with how many questions it holds, and a last row UNGROUPED with how many are in none (docs/quizbuks/plans/impl/
  QB-QUESTION-BANK.md §2.3); none for another's quiz
entities: [QbQuiz, QbQuestion]
datasets:
  QbQuiz: urn:jabiz:dataset:sponsor:QbQuiz
  QbQuestion: urn:jabiz:dataset:sponsor:QbQuestion
params:
  quizId: { like: QbQuiz.quizId, required: true, description: The quiz }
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
-- Only a quiz of the caller's own (its datasets hold only theirs). A question whose group the quiz no longer has counts
-- as ungrouped (QuizEditing.snapshot reads it so). Group names are the Sponsor's own words, never shown to a Taker
-- (QB0 rule 3), so they are not translated.
WITH g AS (
    SELECT e.value ->> 'id' AS groupId, e.value ->> 'name' AS name, e.ordinality AS seq
    FROM {{QbQuiz}} z,
         jsonb_array_elements(coalesce(CAST(z.{{QbQuiz.questionGroups}} AS jsonb), '[]'::jsonb))
             WITH ORDINALITY e(value, ordinality)
    WHERE z.{{QbQuiz.quizId}} = :quizId
),
q AS (
    SELECT coalesce(g.groupId, 'UNGROUPED') AS groupId, count(*) AS n
    FROM {{QbQuestion}} x
    LEFT JOIN g ON g.groupId = x.{{QbQuestion.groupId}}
    WHERE x.{{QbQuestion.quizId}} = :quizId
    GROUP BY 1
)
SELECT g.groupId AS groupId, g.name AS name, CAST(g.seq AS numeric(4, 0)) AS seq,
       CAST(coalesce(q.n, 0) AS numeric(6, 0)) AS questionCount
FROM g LEFT JOIN q ON q.groupId = g.groupId
UNION ALL
SELECT 'UNGROUPED', NULL, CAST((SELECT count(*) + 1 FROM g) AS numeric(4, 0)),
       CAST(coalesce((SELECT q.n FROM q WHERE q.groupId = 'UNGROUPED'), 0) AS numeric(6, 0))
FROM {{QbQuiz}} z
WHERE z.{{QbQuiz.quizId}} = :quizId
