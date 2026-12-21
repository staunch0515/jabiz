/*---
id: qb.sponsor.quiz-question-summary
description: >-
  F-S6d: the summary line over the questions of one of the sponsor's own quizzes (docs/quizbuks/plans/impl/F-S6.md
  §3.5c), counted by the server so the editor needs no question of its own - how many questions, the full score, how
  many are single and how many multiple choice (by their correct options, as QuizSnapshot.Question.choice), how many
  have no correct option, and the first of those (its key and number) to go to; Q119o (S9): the fewest and most points
  of a question ("每题 5 分" when equal) and how many have no explanation ("2 题还没写解析"); QB1: how many groups the
  quiz has, how many questions are in none (a group the quiz no longer has counts as none) and how many the AI wrote
  that are not checked (QB0 rule 8: they keep the draft from being saved as a version)
entities: [QbQuiz, QbQuestion, QbOption]
datasets:
  QbQuiz: urn:jabiz:dataset:sponsor:QbQuiz
  QbQuestion: urn:jabiz:dataset:sponsor:QbQuestion
  QbOption: urn:jabiz:dataset:sponsor:QbOption
params:
  quizId: { like: QbQuiz.quizId, required: true, description: The quiz }
results:
  quizId:          { from: QbQuiz.quizId }
  questionCount:   { kind: { type: numeric, precision: 6, scale: 0 } }
  fullScore:       { kind: { type: numeric, precision: 9, scale: 0 } }
  singleCount:     { kind: { type: numeric, precision: 6, scale: 0 } }
  multipleCount:   { kind: { type: numeric, precision: 6, scale: 0 } }
  unmarkedCount:   { kind: { type: numeric, precision: 6, scale: 0 } }
  firstUnmarkedId: { from: QbQuestion.questionId }
  firstUnmarkedNo: { kind: { type: numeric, precision: 4, scale: 0 } }
  minPoints:       { kind: { type: numeric, precision: 9, scale: 0 } }
  maxPoints:       { kind: { type: numeric, precision: 9, scale: 0 } }
  unexplainedCount: { kind: { type: numeric, precision: 6, scale: 0 } }
  groupCount:      { kind: { type: numeric, precision: 4, scale: 0 } }
  ungroupedCount:  { kind: { type: numeric, precision: 6, scale: 0 } }
  aiUnconfirmedCount: { kind: { type: numeric, precision: 6, scale: 0 } }
permissions: [qb.content.write]
personal: none
---*/
-- Only a quiz of the caller's own (its datasets hold only theirs): no row for another's. The numbers are the places in
-- the quiz's order (by place, then key, as quiz-questions numbers them). A question with no correct option counts as
-- unmarked whatever its kind; the page shows it for a scored quiz only.
-- The quiz's questions and its correct options are each read once (by the quiz, materialized) and joined afterwards:
-- right after a bank's import the tables' statistics are old, and a plan joining them per question exceeded the time
-- limit (Q119o).
WITH questions AS MATERIALIZED (
    SELECT q.{{QbQuestion.questionId}} AS questionId,
           q.{{QbQuestion.points}}     AS points,
           coalesce(q.{{QbQuestion.explanation}} ~ '[^[:space:]]', false) AS explained,
           q.{{QbQuestion.groupId}}    AS groupId,
           coalesce(q.{{QbQuestion.aiUnconfirmed}}, false) AS aiUnconfirmed,
           row_number() OVER (ORDER BY q.{{QbQuestion.seq}}, CAST(q.{{QbQuestion.questionId}} AS text)) AS questionNo
    FROM {{QbQuestion}} q
    WHERE q.{{QbQuestion.quizId}} = :quizId
),
correct AS MATERIALIZED (
    SELECT o.{{QbOption.questionId}} AS questionId, count(*) AS correct
    FROM {{QbOption}} o
    WHERE o.{{QbOption.quizId}} = :quizId AND o.{{QbOption.correct}}
    GROUP BY o.{{QbOption.questionId}}
),
groups AS (
    SELECT e ->> 'id' AS groupId
    FROM {{QbQuiz}} gz, jsonb_array_elements(coalesce(CAST(gz.{{QbQuiz.questionGroups}} AS jsonb), '[]'::jsonb)) e
    WHERE gz.{{QbQuiz.quizId}} = :quizId
),
n AS (
    SELECT q.questionId, q.points, q.explained, q.questionNo, coalesce(c.correct, 0) AS correct,
           q.aiUnconfirmed, q.groupId IN (SELECT groupId FROM groups) AS grouped
    FROM questions q
    LEFT JOIN correct c ON c.questionId = q.questionId
)
SELECT
    z.{{QbQuiz.quizId}} AS quizId,
    CAST(count(n.questionId) AS numeric(6, 0))                              AS questionCount,
    CAST(coalesce(sum(n.points), 0) AS numeric(9, 0))                       AS fullScore,
    CAST(count(*) FILTER (WHERE n.correct = 1) AS numeric(6, 0))            AS singleCount,
    CAST(count(*) FILTER (WHERE n.correct > 1) AS numeric(6, 0))            AS multipleCount,
    CAST(count(*) FILTER (WHERE n.questionId IS NOT NULL AND n.correct = 0) AS numeric(6, 0)) AS unmarkedCount,
    (array_agg(n.questionId ORDER BY n.questionNo) FILTER (WHERE n.correct = 0))[1] AS firstUnmarkedId,
    CAST(min(n.questionNo) FILTER (WHERE n.correct = 0) AS numeric(4, 0))   AS firstUnmarkedNo,
    CAST(min(n.points) AS numeric(9, 0))                                    AS minPoints,
    CAST(max(n.points) AS numeric(9, 0))                                    AS maxPoints,
    CAST(count(*) FILTER (WHERE n.questionId IS NOT NULL AND n.explained IS FALSE) AS numeric(6, 0)) AS unexplainedCount,
    CAST((SELECT count(*) FROM groups) AS numeric(4, 0))                    AS groupCount,
    CAST(count(*) FILTER (WHERE n.questionId IS NOT NULL AND n.grouped IS NOT TRUE) AS numeric(6, 0)) AS ungroupedCount,
    CAST(count(*) FILTER (WHERE n.aiUnconfirmed) AS numeric(6, 0))          AS aiUnconfirmedCount
FROM {{QbQuiz}} z
LEFT JOIN n ON true
WHERE z.{{QbQuiz.quizId}} = :quizId
GROUP BY z.{{QbQuiz.quizId}}
