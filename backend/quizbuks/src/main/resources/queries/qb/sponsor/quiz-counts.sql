/*---
id: qb.sponsor.quiz-counts
description: >-
  Q119o (S8): how many of the sponsor's own quizzes each chip of the list holds - all of them, those whose draft
  changed since their version, and those never published - by the same conditions as qb.sponsor.quizzes' filters
entities: [QbQuiz, QbPublication]
datasets:
  QbQuiz: urn:jabiz:dataset:sponsor:QbQuiz
  QbPublication: urn:jabiz:dataset:sponsor:QbPublication
results:
  allCount:       { kind: { type: numeric, precision: 9, scale: 0 } }
  changedCount:   { kind: { type: numeric, precision: 9, scale: 0 } }
  unpublishedCount: { kind: { type: numeric, precision: 9, scale: 0 } }
permissions: [qb.content.write]
personal: none
---*/
-- "Changed": a quiz with a version whose draft changed since (the page's chip filters changedSinceVersion = true and
-- latestVersionNo >= 1: a draft never versioned carries the flag too, from its first edit); "never
-- published" is published = false: no publication of it was submitted (any state but a draft, as qb.sponsor.quizzes).
SELECT
    CAST(count(*) AS numeric(9, 0)) AS allCount,
    CAST(count(*) FILTER (WHERE z.{{QbQuiz.changedSinceVersion}}
                                     AND z.{{QbQuiz.latestVersionNo}} >= 1) AS numeric(9, 0)) AS changedCount,
    CAST(count(*) FILTER (WHERE NOT EXISTS (
        SELECT 1 FROM {{QbPublication}} p
        WHERE p.{{QbPublication.quizId}} = z.{{QbQuiz.quizId}}
          AND p.{{QbPublication.status}} <> 'DRAFT')) AS numeric(9, 0)) AS unpublishedCount
FROM {{QbQuiz}} z
