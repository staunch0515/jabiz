/*---
id: qb.sponsor.quiz-question-rates
description: >-
  Q119o (S9, "学者答对的只有 18%"): the share of Takers who answered each question of one of the sponsor's own quizzes
  right, in its latest version, over every publication that ran that version - only the figures the analytics job
  shows (qb.sponsor.analytics.questions), summed, and only over at least the minimum group of completions
entities: [QbQuiz, QbPublicationCard, QbPublicationPastVersion, QbQuizVersion, QbQuestionStat, SysParam]
datasets:
  QbQuiz: urn:jabiz:dataset:sponsor:QbQuiz
  QbPublicationCard: urn:jabiz:dataset:sponsor:QbPublicationCard
  QbPublicationPastVersion: urn:jabiz:dataset:default:QbPublicationPastVersion
  QbQuizVersion: urn:jabiz:dataset:default:QbQuizVersion
  QbQuestionStat: urn:jabiz:dataset:default:QbQuestionStat
  SysParam: urn:jabiz:dataset:now:SysParam
params:
  quizId: { like: QbQuiz.quizId, required: true, description: The quiz }
results:
  questionNo:  { kind: { type: numeric, precision: 4, scale: 0 } }
  completions: { kind: { type: numeric, precision: 12, scale: 0 } }
  correctRate: { kind: { type: numeric, precision: 5, scale: 4 } }
list:
  sorts: [questionNo]
  defaultSort: { field: questionNo, asc: true }
  key: [questionNo]
permissions: [qb.stats.read]
personal: none
---*/
-- Only a quiz of the caller's own and its publications (the sponsor's datasets). The version is the quiz's latest; its
-- publications are those whose card runs it or that ran it before switching (Q51b). Each publication's figures are the
-- shown ones (they move only after k new completions of the version, stats.MinGroup), so their sum never tells one
-- person's answers; a question is given only once the sum reaches k (qb.stats.min-group, as every analytics template:
-- a whole number, else 5, never below 3). The numbers are the version's places: the editor shows a draft question's
-- figure at the same place.
WITH params AS (
    SELECT greatest(3, coalesce(max(CASE WHEN p.{{SysParam.value}} ~ '^[0-9]{1,9}$'
                                         THEN CAST(p.{{SysParam.value}} AS int) END), 5)) AS k
    FROM {{SysParam}} p
    WHERE p.{{SysParam.paramKey}} = 'qb.stats.min-group'),
version AS (
    SELECT v.{{QbQuizVersion.versionId}} AS vid
    FROM {{QbQuiz}} z
    JOIN {{QbQuizVersion}} v ON v.{{QbQuizVersion.quizId}} = z.{{QbQuiz.quizId}}
                            AND v.{{QbQuizVersion.versionNumber}} = z.{{QbQuiz.latestVersionNo}}
    WHERE z.{{QbQuiz.quizId}} = :quizId),
pubs AS (
    SELECT c.{{QbPublicationCard.publicationId}} AS pid
    FROM {{QbPublicationCard}} c JOIN version v ON c.{{QbPublicationCard.versionId}} = v.vid
    UNION
    SELECT c.{{QbPublicationCard.publicationId}}
    FROM {{QbPublicationCard}} c
    JOIN {{QbPublicationPastVersion}} x ON x.{{QbPublicationPastVersion.publicationId}} = c.{{QbPublicationCard.publicationId}}
    JOIN version v ON x.{{QbPublicationPastVersion.versionId}} = v.vid),
shown AS (
    SELECT s.{{QbQuestionStat.questionNo}} AS no, s.{{QbQuestionStat.completions}} AS completions,
           s.{{QbQuestionStat.correct}} AS correct, m.k
    FROM {{QbQuestionStat}} s
    JOIN pubs p ON s.{{QbQuestionStat.publicationId}} = p.pid
    JOIN version v ON s.{{QbQuestionStat.versionId}} = v.vid
    CROSS JOIN params m
    WHERE coalesce(s.{{QbQuestionStat.basedOn}}, 0) >= m.k AND s.{{QbQuestionStat.completions}} >= m.k)
SELECT
    CAST(no AS numeric(4, 0))               AS questionNo,
    CAST(sum(completions) AS numeric(12, 0)) AS completions,
    round(CAST(sum(correct) AS numeric) / sum(completions), 4) AS correctRate
FROM shown
GROUP BY no, k
HAVING sum(completions) >= k
