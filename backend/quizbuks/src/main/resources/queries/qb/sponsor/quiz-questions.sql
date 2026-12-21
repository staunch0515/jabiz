/*---
id: qb.sponsor.quiz-questions
description: >-
  F-S6: the questions of one of the sponsor's own quizzes, a page at a time (docs/quizbuks/plans/impl/F-S6.md §3.1) -
  each with its number in the quiz, text, points, number of options and in how many of the quiz's translation
  languages its text is translated; F-S6d: how many of its options are correct and whether any has an image (the
  list's badges, without the draft's options); searched by text (ignoring case) or by number
entities: [QbQuiz, QbQuestion, QbOption, QbContentTranslation]
datasets:
  QbQuiz: urn:jabiz:dataset:sponsor:QbQuiz
  QbQuestion: urn:jabiz:dataset:sponsor:QbQuestion
  QbOption: urn:jabiz:dataset:sponsor:QbOption
  QbContentTranslation: urn:jabiz:dataset:sponsor:QbContentTranslation
params:
  quizId: { like: QbQuiz.quizId, required: true, description: The quiz }
  q:      { kind: { type: text, maxLength: 100 }, description: Only questions whose text contains this text }
  no:     { kind: { type: numeric, precision: 4, scale: 0 }, description: Only the question with this number }
  difficulty: { kind: { type: text, maxLength: 8 }, description: "F-S7: only the questions of this difficulty (EASY, MEDIUM, HARD), or NONE for those without one" }
  groupId:    { kind: { type: text, maxLength: 36 }, description: "QB2: only the questions of this group, or UNGROUPED for those in none" }
  selection:  { kind: { type: text, maxLength: 10 }, description: "QB2: only the questions of this kind (SINGLE, MULTIPLE)" }
  points:     { kind: { type: numeric, precision: 9, scale: 0 }, description: "QB2: only the questions scoring this" }
  unexplained: { kind: { type: bool }, description: "QB2: if true, only the questions without an explanation" }
  unmarked:   { kind: { type: bool }, description: "QB2: if true, only the questions with no correct option" }
  untranslated: { kind: { type: text, maxLength: 2 }, description: "QB2: only the questions whose text, explanation or an option's is missing or out of date in this language" }
  aiUnconfirmed: { kind: { type: bool }, description: "QB2: if true, only the AI's questions not checked yet" }
results:
  questionId:  { from: QbQuestion.questionId }
  questionNo:  { kind: { type: numeric, precision: 4, scale: 0 } }
  stem:        { from: QbQuestion.stem }
  image:       { from: QbQuestion.image }
  points:      { from: QbQuestion.points }
  selection:   { from: QbQuestion.selection }
  difficulty:  { from: QbQuestion.difficulty }
  explained:   { kind: { type: bool } }
  optionCount: { kind: { type: numeric, precision: 4, scale: 0 } }
  translated:  { kind: { type: numeric, precision: 4, scale: 0 } }
  correctCount: { kind: { type: numeric, precision: 4, scale: 0 } }
  optionImages: { kind: { type: bool } }
  groupId:     { from: QbQuestion.groupId }
  groupName:   { kind: { type: text, maxLength: 40 } }
  aiUnconfirmed: { kind: { type: bool } }
list:
  sorts: [questionNo, stem, selection, difficulty, points, groupName, explained]
  defaultSort: { field: questionNo, asc: true }
  key: [questionId]
permissions: [qb.content.write]
---*/
-- Only a quiz of the caller's own (its datasets hold only theirs). The number is the place in the quiz's order (by
-- place, then key, as the editor and a version number them), counted before the search, so a question found keeps
-- its number. The text is found as written: strpos takes it literally. "translated" counts the languages with a
-- translation of the question's text (its options are counted by the translation page). Q119b: "explained" says
-- whether it has an explanation (the editor marks the ones without).
-- QB2: the text is found in the question's text, an option's or its explanation (board QB6: 「题干、选项或解析含」).
-- A question's group counts only when the quiz still has it (QuizEditing.snapshot reads it so); else it is ungrouped.
-- "untranslated" is QuizLanguages's rule (as quiz-translations): a base text not blank whose translation is missing
-- or was made from another text (its sourceHash).
SELECT
    n.questionId  AS questionId,
    n.questionNo  AS questionNo,
    n.stem        AS stem,
    n.image       AS image,
    n.points      AS points,
    n.selection   AS selection,
    n.difficulty  AS difficulty,
    coalesce(n.explanation ~ '[^[:space:]]', false) AS explained,
    CAST((SELECT count(*) FROM {{QbOption}} o
          WHERE o.{{QbOption.questionId}} = n.questionId) AS numeric(4, 0)) AS optionCount,
    CAST((SELECT count(*) FROM {{QbOption}} o
          WHERE o.{{QbOption.questionId}} = n.questionId AND o.{{QbOption.correct}}) AS numeric(4, 0)) AS correctCount,
    EXISTS (SELECT 1 FROM {{QbOption}} o
            WHERE o.{{QbOption.questionId}} = n.questionId AND o.{{QbOption.image}} IS NOT NULL) AS optionImages,
    CASE WHEN n.groupName IS NULL THEN NULL ELSE n.groupId END AS groupId,
    n.groupName   AS groupName,
    n.aiUnconfirmed AS aiUnconfirmed,
    CAST((SELECT count(DISTINCT t.{{QbContentTranslation.language}}) FROM {{QbContentTranslation}} t
          WHERE t.{{QbContentTranslation.quizId}} = n.quizId
            AND t.{{QbContentTranslation.elementKey}} = 'question:' || CAST(n.questionId AS text) || '.stem'
            AND t.{{QbContentTranslation.text}} IS NOT NULL) AS numeric(4, 0)) AS translated
FROM (SELECT
          q.{{QbQuestion.questionId}} AS questionId,
          q.{{QbQuestion.quizId}}     AS quizId,
          q.{{QbQuestion.stem}}       AS stem,
          q.{{QbQuestion.image}}      AS image,
          q.{{QbQuestion.points}}     AS points,
          q.{{QbQuestion.selection}}  AS selection,
          q.{{QbQuestion.difficulty}} AS difficulty,
          q.{{QbQuestion.explanation}} AS explanation,
          q.{{QbQuestion.groupId}}    AS groupId,
          g.name                      AS groupName,
          coalesce(q.{{QbQuestion.aiUnconfirmed}}, false) AS aiUnconfirmed,
          CAST(row_number() OVER (ORDER BY q.{{QbQuestion.seq}}, CAST(q.{{QbQuestion.questionId}} AS text))
               AS numeric(4, 0))      AS questionNo
      FROM {{QbQuestion}} q
      JOIN {{QbQuiz}} z ON z.{{QbQuiz.quizId}} = q.{{QbQuestion.quizId}}
      LEFT JOIN LATERAL (
          SELECT e ->> 'name' AS name
          FROM jsonb_array_elements(coalesce(CAST(z.{{QbQuiz.questionGroups}} AS jsonb), '[]'::jsonb)) e
          WHERE e ->> 'id' = q.{{QbQuestion.groupId}}
          LIMIT 1) g ON true
      WHERE q.{{QbQuestion.quizId}} = :quizId) n
WHERE (CAST(:q AS text) IS NULL OR strpos(lower(coalesce(n.stem, '')), lower(CAST(:q AS text))) > 0
       OR strpos(lower(coalesce(n.explanation, '')), lower(CAST(:q AS text))) > 0
       OR EXISTS (SELECT 1 FROM {{QbOption}} o
                  WHERE o.{{QbOption.questionId}} = n.questionId
                    AND strpos(lower(coalesce(o.{{QbOption.text}}, '')), lower(CAST(:q AS text))) > 0))
  AND (CAST(:no AS numeric) IS NULL OR n.questionNo = :no)
  AND (CAST(:difficulty AS text) IS NULL OR coalesce(n.difficulty, 'NONE') = CAST(:difficulty AS text))
  AND (CAST(:groupId AS text) IS NULL
       OR (CAST(:groupId AS text) = 'UNGROUPED' AND n.groupName IS NULL)
       OR (n.groupName IS NOT NULL AND n.groupId = CAST(:groupId AS text)))
  AND (CAST(:selection AS text) IS NULL OR n.selection = CAST(:selection AS text))
  AND (CAST(:points AS numeric) IS NULL OR n.points = :points)
  AND (CAST(:unexplained AS boolean) IS NOT TRUE OR coalesce(n.explanation ~ '[^[:space:]]', false) IS FALSE)
  AND (CAST(:unmarked AS boolean) IS NOT TRUE
       OR NOT EXISTS (SELECT 1 FROM {{QbOption}} o
                      WHERE o.{{QbOption.questionId}} = n.questionId AND o.{{QbOption.correct}}))
  AND (CAST(:aiUnconfirmed AS boolean) IS NOT TRUE OR n.aiUnconfirmed)
  AND (CAST(:untranslated AS text) IS NULL OR EXISTS (
          SELECT 1
          FROM (SELECT 'question:' || CAST(n.questionId AS text) || '.stem' AS elementKey, n.stem AS base
                UNION ALL
                SELECT 'question:' || CAST(n.questionId AS text) || '.explanation', n.explanation
                UNION ALL
                SELECT 'option:' || CAST(o.{{QbOption.optionId}} AS text) || '.text', o.{{QbOption.text}}
                FROM {{QbOption}} o WHERE o.{{QbOption.questionId}} = n.questionId) b
          LEFT JOIN {{QbContentTranslation}} t
                 ON t.{{QbContentTranslation.quizId}} = n.quizId
                AND t.{{QbContentTranslation.language}} = CAST(:untranslated AS text)
                AND t.{{QbContentTranslation.elementKey}} = b.elementKey
          WHERE coalesce(b.base ~ '[^[:space:]]', false)
            AND (coalesce(t.{{QbContentTranslation.text}} ~ '[^[:space:]]', false) IS NOT TRUE
                 OR t.{{QbContentTranslation.sourceHash}} IS DISTINCT FROM
                    substr(encode(sha256(convert_to(normalize(b.base, NFC), 'UTF8')), 'hex'), 1, 16))))
