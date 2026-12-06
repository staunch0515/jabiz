/*---
id: qb.sponsor.quiz-changes
description: >-
  Q119o (S8, S9, S14): what the draft of each of the sponsor's own quizzes changed since its latest version - whether
  its title, the rest of its heading (introduction, cover, time limit) or its materials differ, and which of its
  questions (their numbers in the draft) have no identical question in the version (edited or added), and how many of
  the version's questions the draft no longer has; a quiz without a version gives no row
entities: [QbQuiz, QbQuestion, QbOption, QbMaterial, QbQuizVersion]
datasets:
  QbQuiz: urn:jabiz:dataset:sponsor:QbQuiz
  QbQuestion: urn:jabiz:dataset:sponsor:QbQuestion
  QbOption: urn:jabiz:dataset:sponsor:QbOption
  QbMaterial: urn:jabiz:dataset:sponsor:QbMaterial
  QbQuizVersion: urn:jabiz:dataset:default:QbQuizVersion
params:
  quizIds: { like: QbQuiz.quizId, list: true, required: true, description: "The quizzes (those of a page)" }
results:
  quizId:           { from: QbQuiz.quizId }
  versionLabel:     { from: QbQuizVersion.label }
  versionedAt:      { from: QbQuizVersion.versionedAt }
  titleChanged:     { kind: { type: bool } }
  headingChanged:   { kind: { type: bool } }
  materialsChanged: { kind: { type: bool } }
  changedNos:       { kind: { type: text, maxLength: 2000 } }
  removedCount:     { kind: { type: numeric, precision: 6, scale: 0 } }
permissions: [qb.content.write]
personal: none
---*/
-- Only the caller's own quizzes that are not removed (their datasets hold only theirs). The version is the latest one
-- (the one "第 N 版在用" names), read from the default dataset through the quiz. The snapshot keeps the draft's values
-- as written (QuizEditing.snapshot), so they are compared as text: a question of the draft is unchanged when the
-- version holds one with the same stem, image, points, difficulty, explanation and options (text, image and whether
-- right, in order; a survey's selection too) wherever it is, so moving questions changes none. Removed: the version's
-- questions left over once each unchanged draft question took one.
WITH quiz AS (
    SELECT z.{{QbQuiz.quizId}} AS quizId, z.{{QbQuiz.title}} AS title, z.{{QbQuiz.intro}} AS intro,
           z.{{QbQuiz.cover}} AS cover, z.{{QbQuiz.timeLimitSec}} AS timeLimitSec, z.{{QbQuiz.kind}} AS kind,
           v.{{QbQuizVersion.label}} AS label, v.{{QbQuizVersion.versionedAt}} AS versionedAt,
           CAST(v.{{QbQuizVersion.content}} AS jsonb) AS content
    FROM {{QbQuiz}} z
    JOIN {{QbQuizVersion}} v ON v.{{QbQuizVersion.quizId}} = z.{{QbQuiz.quizId}}
                            AND v.{{QbQuizVersion.versionNumber}} = z.{{QbQuiz.latestVersionNo}}
    WHERE z.{{QbQuiz.quizId}} = ANY(:quizIds)
      AND NOT z.{{QbQuiz.removed}}
),
drafted AS (
    SELECT q.{{QbQuestion.quizId}} AS quizId,
           row_number() OVER (PARTITION BY q.{{QbQuestion.quizId}}
                              ORDER BY q.{{QbQuestion.seq}}, CAST(q.{{QbQuestion.questionId}} AS text)) AS no,
           jsonb_build_array(q.{{QbQuestion.stem}}, CAST(q.{{QbQuestion.image}} AS text),
               CAST(q.{{QbQuestion.points}} AS text), q.{{QbQuestion.difficulty}}, q.{{QbQuestion.explanation}},
               CASE WHEN z.kind = 'SURVEY' THEN q.{{QbQuestion.selection}} END,
               coalesce((SELECT jsonb_agg(jsonb_build_array(o.{{QbOption.text}}, CAST(o.{{QbOption.image}} AS text),
                                                            o.{{QbOption.correct}})
                                          ORDER BY o.{{QbOption.seq}}, CAST(o.{{QbOption.optionId}} AS text))
                         FROM {{QbOption}} o
                         WHERE o.{{QbOption.questionId}} = q.{{QbQuestion.questionId}}), '[]')) AS shape
    FROM {{QbQuestion}} q
    JOIN quiz z ON z.quizId = q.{{QbQuestion.quizId}}
),
versioned AS (
    SELECT z.quizId,
           jsonb_build_array(e ->> 'stem', e ->> 'image', e ->> 'points', e ->> 'difficulty', e ->> 'explanation',
               CASE WHEN z.kind = 'SURVEY' THEN e ->> 'selection' END,
               coalesce((SELECT jsonb_agg(jsonb_build_array(o ->> 'text', o ->> 'image',
                                                            coalesce(CAST(o ->> 'correct' AS boolean), false))
                                          ORDER BY ord)
                         FROM jsonb_array_elements(e -> 'options') WITH ORDINALITY AS x(o, ord)), '[]')) AS shape
    FROM quiz z
    CROSS JOIN jsonb_array_elements(coalesce(z.content -> 'questions', '[]')) AS e
),
-- Each shape's copies on either side: a draft question is unchanged while the version still has a copy of it.
matched AS (
    SELECT d.quizId, d.no,
           row_number() OVER (PARTITION BY d.quizId, d.shape ORDER BY d.no)
               <= (SELECT count(*) FROM versioned v WHERE v.quizId = d.quizId AND v.shape = d.shape) AS same
    FROM drafted d
),
materials AS (
    SELECT m.{{QbMaterial.quizId}} AS quizId,
           jsonb_agg(jsonb_build_array(m.{{QbMaterial.kind}}, m.{{QbMaterial.title}}, m.{{QbMaterial.description}},
                         m.{{QbMaterial.body}}, m.{{QbMaterial.url}}, CAST(m.{{QbMaterial.pdf}} AS text),
                         CAST(m.{{QbMaterial.audio}} AS text), m.{{QbMaterial.watchToAnswer}})
                     ORDER BY m.{{QbMaterial.seq}}, CAST(m.{{QbMaterial.materialId}} AS text)) AS shape
    FROM {{QbMaterial}} m
    JOIN quiz z ON z.quizId = m.{{QbMaterial.quizId}}
    WHERE m.{{QbMaterial.variantOf}} IS NULL
    GROUP BY m.{{QbMaterial.quizId}}
)
SELECT
    z.quizId                                       AS quizId,
    z.label                                        AS versionLabel,
    z.versionedAt                                  AS versionedAt,
    z.title IS DISTINCT FROM z.content ->> 'title' AS titleChanged,
    (z.intro IS DISTINCT FROM z.content ->> 'intro'
     OR CAST(z.cover AS text) IS DISTINCT FROM z.content ->> 'cover'
     OR CAST(z.timeLimitSec AS text) IS DISTINCT FROM z.content ->> 'timeLimitSec') AS headingChanged,
    coalesce(m.shape, '[]') IS DISTINCT FROM
        coalesce((SELECT jsonb_agg(jsonb_build_array(e ->> 'kind', e ->> 'title', e ->> 'description', e ->> 'body',
                                       e ->> 'url', e ->> 'pdf', e ->> 'audio',
                                       coalesce(CAST(e ->> 'watchToAnswer' AS boolean), false)) ORDER BY ord)
                  FROM jsonb_array_elements(coalesce(z.content -> 'materials', '[]')) WITH ORDINALITY AS x(e, ord)),
                 '[]')                             AS materialsChanged,
    (SELECT string_agg(CAST(c.no AS text), ',' ORDER BY c.no)
     FROM matched c WHERE c.quizId = z.quizId AND NOT c.same) AS changedNos,
    CAST(greatest(0, (SELECT count(*) FROM versioned v WHERE v.quizId = z.quizId)
                     - (SELECT count(*) FROM matched c WHERE c.quizId = z.quizId AND c.same))
         AS numeric(6, 0))                         AS removedCount
FROM quiz z
LEFT JOIN materials m ON m.quizId = z.quizId
