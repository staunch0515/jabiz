/*---
id: qb.sponsor.quiz-group-draws
description: >-
  QB4b: the sponsor's publications of one of their quizzes, not ended, that draw by group - one row for each group and
  how many questions each Taker is given from it ("每人从这组抽 5 题"), so the delete dialog can say whether the group
  still holds enough
entities: [QbPublication, QbQuizVersion]
datasets:
  QbPublication: urn:jabiz:dataset:sponsor:QbPublication
  QbQuizVersion: urn:jabiz:dataset:default:QbQuizVersion
params:
  quizId: { like: QbQuizVersion.quizId, required: true, description: The quiz }
results:
  publicationId: { from: QbPublication.publicationId }
  name:          { from: QbPublication.name }
  status:        { from: QbPublication.status }
  groupId:       { kind: { type: text, maxLength: 36 } }
  count:         { kind: { type: numeric, precision: 4, scale: 0 } }
list:
  key: [publicationId, groupId]
permissions: [qb.content.write]
personal: none
---*/
-- Only the caller's own publications (the dataset holds only theirs), of a version of the quiz.
SELECT p.{{QbPublication.publicationId}} AS publicationId,
       p.{{QbPublication.name}}          AS name,
       p.{{QbPublication.status}}        AS status,
       d.key                             AS groupId,
       CAST(CAST(d.value AS text) AS numeric(4, 0)) AS count
FROM {{QbPublication}} p
JOIN {{QbQuizVersion}} v ON v.{{QbQuizVersion.versionId}} = p.{{QbPublication.versionId}}
CROSS JOIN LATERAL jsonb_each(CAST(p.{{QbPublication.pickByGroup}} AS jsonb)) d
WHERE v.{{QbQuizVersion.quizId}} = :quizId
  AND p.{{QbPublication.pickByGroup}} IS NOT NULL
  AND p.{{QbPublication.status}} <> 'ENDED'
