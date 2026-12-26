/*---
id: qb.sponsor.quizzes
description: >-
  The sponsor's own quizzes, not removed (M-20), and whether published, with how many of their publications run and
  how many Takers completed them (Q119a); searched by title, by the names (in any language) of their topics of the word
  list, by their custom words and, Q119o (S8), by their questions' stems, ignoring case (F-S6); Q119o: each of their
  publications, drafts too, as the list's "used" column says them
entities: [QbQuiz, QbPublication, QbPublicationCounter, QbTopic, QbQuestion, QbTree, QbTreeNode, QbTreeNodeDef, QbSponsor, QbSponsorPage]
datasets:
  QbQuiz: urn:jabiz:dataset:sponsor:QbQuiz
  QbPublication: urn:jabiz:dataset:sponsor:QbPublication
  QbPublicationCounter: urn:jabiz:dataset:default:QbPublicationCounter
  QbTopic: urn:jabiz:dataset:default:QbTopic
  QbQuestion: urn:jabiz:dataset:sponsor:QbQuestion
  QbTree: urn:jabiz:dataset:default:QbTree
  QbTreeNode: urn:jabiz:dataset:default:QbTreeNode
  QbTreeNodeDef: urn:jabiz:dataset:default:QbTreeNodeDef
  QbSponsor: urn:jabiz:dataset:default:QbSponsor
  QbSponsorPage: urn:jabiz:dataset:public:QbSponsorPage
params:
  q: { kind: { type: text, maxLength: 100 }, description: "Only quizzes whose title, a topic name, a custom word or a question's stem contains this text" }
results:
  quizId:              { from: QbQuiz.quizId }
  title:               { from: QbQuiz.title }
  kind:                { from: QbQuiz.kind }
  cover:               { from: QbQuiz.cover }
  versionLabel:        { from: QbQuiz.versionLabel }
  latestVersionNo:     { from: QbQuiz.latestVersionNo }
  questionCount:       { from: QbQuiz.questionCount }
  materialCount:       { from: QbQuiz.materialCount }
  status:              { from: QbQuiz.status }
  changedSinceVersion: { from: QbQuiz.changedSinceVersion }
  aiGenerated:         { from: QbQuiz.aiGenerated }
  timeLimitSec:        { from: QbQuiz.timeLimitSec }
  editedAt:            { from: QbQuiz.editedAt }
  publicationCount:    { kind: { type: numeric, precision: 9, scale: 0 } }
  published:           { kind: { type: bool } }
  livePublications:    { kind: { type: numeric, precision: 9, scale: 0 } }
  answered:            { kind: { type: numeric, precision: 12, scale: 0 } }
  passed:              { kind: { type: numeric, precision: 12, scale: 0 } }
  publications:        { kind: { type: text } }
list:
  filters: [status, aiGenerated, editedAt, published, changedSinceVersion, latestVersionNo, kind]
  sorts:   [editedAt, title, questionCount]
  defaultSort: { field: editedAt, asc: false }
  key: [quizId]
permissions: [qb.content.write]
personal: none
---*/
-- The text is found as written: strpos takes it literally, so % _ and \ match themselves. F-S6: also in the names of
-- the quiz's topics (a word list's word, by its code in the comma-separated column; any of its languages) and in its
-- custom words (a JSON array). A quiz is published once a
-- publication of it was submitted (any state but a draft; Q4, M-20). Q119a: its running publications and the completions
-- of all its publications (the counters the publications' list shows, summed; a draft has none). passed (2026-12-15,
-- one-source audit §2.1): the Takers who passed them, the same counter summed over its publications (「N 人合格」).
SELECT
    z.{{QbQuiz.quizId}}              AS quizId,
    z.{{QbQuiz.title}}               AS title,
    z.{{QbQuiz.kind}}                AS kind,
    z.{{QbQuiz.cover}}               AS cover,
    z.{{QbQuiz.versionLabel}}        AS versionLabel,
    z.{{QbQuiz.latestVersionNo}}     AS latestVersionNo,
    z.{{QbQuiz.questionCount}}       AS questionCount,
    z.{{QbQuiz.materialCount}}       AS materialCount,
    z.{{QbQuiz.status}}              AS status,
    z.{{QbQuiz.changedSinceVersion}} AS changedSinceVersion,
    z.{{QbQuiz.aiGenerated}}         AS aiGenerated,
    z.{{QbQuiz.timeLimitSec}}        AS timeLimitSec,
    z.{{QbQuiz.editedAt}}            AS editedAt,
    CAST(coalesce(n.submitted, 0) AS numeric(9, 0)) AS publicationCount,
    coalesce(n.submitted, 0) > 0     AS published,
    CAST(coalesce(n.live, 0) AS numeric(9, 0)) AS livePublications,
    CAST(coalesce(n.answered, 0) AS numeric(12, 0)) AS answered,
    CAST(coalesce(n.passed, 0) AS numeric(12, 0))   AS passed,
    -- Q119o (S8): every publication of the quiz, drafts too, in the order they were made (their keys are UUIDv7, so
    -- "第 N 期" is the Nth made from it): its state, when it starts and ends, and the name (in each language) of the node
    -- passing it lights. The board's 「专享」 tag waits for the tier condition (deferred; Q119o PR). The three languages:
    -- original is the language the node's map was written in, what its name is shown in when it has none in the
    -- interface language (a Sponsor's map: their main language, else their page's; the platform's and an operator's
    -- copy: the platform's, content.QbTexts.PLATFORM_ORIGINAL).
    CAST((SELECT jsonb_agg(jsonb_build_object(
                     'no', pp.no, 'status', pp.status, 'startAt', pp.startAt, 'endAt', pp.endAt,
                     'node', (SELECT CAST(nd.{{QbTreeNodeDef.name}} AS jsonb) FROM {{QbTree}} t
                              JOIN {{QbTreeNodeDef}} nd ON nd.{{QbTreeNodeDef.versionId}} = t.{{QbTree.currentVersionId}}
                              WHERE CAST(t.{{QbTree.treeId}} AS text) = pp.treeId AND nd.{{QbTreeNodeDef.nodeId}} = pp.nodeId),
                     'original', (SELECT CASE WHEN t.{{QbTree.ownerKind}} = 'SPONSOR' THEN
                                      coalesce((SELECT os.{{QbSponsor.language}} FROM {{QbSponsor}} os
                                                WHERE os.{{QbSponsor.userId}} = t.{{QbTree.ownerId}}
                                                ORDER BY (os.{{QbSponsor.reviewStatus}} = 'APPROVED') DESC LIMIT 1),
                                               (SELECT op.{{QbSponsorPage.language}} FROM {{QbSponsorPage}} op
                                                WHERE op.{{QbSponsorPage.userId}} = t.{{QbTree.ownerId}}))
                                      ELSE 'zh' END
                                  FROM {{QbTree}} t WHERE CAST(t.{{QbTree.treeId}} AS text) = pp.treeId))
                 ORDER BY pp.no)
          FROM (SELECT row_number() OVER (ORDER BY CAST(p.{{QbPublication.publicationId}} AS text)) AS no,
                       p.{{QbPublication.status}} AS status, p.{{QbPublication.startAt}} AS startAt,
                       p.{{QbPublication.endAt}} AS endAt, p.{{QbPublication.treeId}} AS treeId,
                       p.{{QbPublication.treeNodeId}} AS nodeId
                FROM {{QbPublication}} p
                WHERE p.{{QbPublication.quizId}} = z.{{QbQuiz.quizId}}) pp) AS text) AS publications
FROM {{QbQuiz}} z
LEFT JOIN (SELECT p.{{QbPublication.quizId}} AS of_quiz,
                  count(*) AS submitted,
                  count(*) FILTER (WHERE p.{{QbPublication.status}} = 'LIVE') AS live,
                  sum(coalesce(c.{{QbPublicationCounter.completions}}, 0)) AS answered,
                  sum(coalesce(c.{{QbPublicationCounter.passes}}, 0)) AS passed
           FROM {{QbPublication}} p
           LEFT JOIN {{QbPublicationCounter}} c
                  ON c.{{QbPublicationCounter.publicationId}} = p.{{QbPublication.publicationId}}
           WHERE p.{{QbPublication.status}} <> 'DRAFT'
           GROUP BY p.{{QbPublication.quizId}}) n ON n.of_quiz = z.{{QbQuiz.quizId}}
WHERE (CAST(:q AS text) IS NULL
       OR strpos(lower(z.{{QbQuiz.title}}), lower(CAST(:q AS text))) > 0
       OR EXISTS (SELECT 1
                  FROM unnest(string_to_array(z.{{QbQuiz.topics}}, ',')) AS zt(code)
                  JOIN {{QbTopic}} t ON t.{{QbTopic.topicId}} = zt.code
                  CROSS JOIN jsonb_each_text(CAST(t.{{QbTopic.name}} AS jsonb)) AS n(language, name)
                  WHERE strpos(lower(n.name), lower(CAST(:q AS text))) > 0)
       OR EXISTS (SELECT 1
                  FROM jsonb_array_elements_text(CAST(coalesce(z.{{QbQuiz.customTopics}}, '[]') AS jsonb)) AS w(word)
                  WHERE strpos(lower(w.word), lower(CAST(:q AS text))) > 0)
       OR EXISTS (SELECT 1 FROM {{QbQuestion}} qq
                  WHERE qq.{{QbQuestion.quizId}} = z.{{QbQuiz.quizId}}
                    AND strpos(lower(qq.{{QbQuestion.stem}}), lower(CAST(:q AS text))) > 0))
