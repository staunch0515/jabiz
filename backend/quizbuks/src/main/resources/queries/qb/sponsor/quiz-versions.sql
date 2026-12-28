/*---
id: qb.sponsor.quiz-versions
description: The versions of one of the sponsor's quizzes (M-27), newest first; the content is read by version
entities: [QbQuizVersion, QbQuiz, SysParam]
datasets:
  QbQuizVersion: urn:jabiz:dataset:default:QbQuizVersion
  QbQuiz: urn:jabiz:dataset:sponsor:QbQuiz
  SysParam: urn:jabiz:dataset:now:SysParam
params:
  quizId: { like: QbQuizVersion.quizId, required: true, description: The quiz }
results:
  versionId:     { from: QbQuizVersion.versionId }
  versionNo:     { from: QbQuizVersion.versionNumber }
  label:         { from: QbQuizVersion.label }
  title:         { from: QbQuizVersion.title }
  language:      { from: QbQuizVersion.language }
  languages:     { from: QbQuizVersion.languages }
  kind:          { from: QbQuiz.kind }
  questionCount: { from: QbQuizVersion.questionCount }
  fullScore:     { from: QbQuizVersion.fullScore }
  versionedAt:   { from: QbQuizVersion.versionedAt }
  contentHash:   { from: QbQuizVersion.contentHash }
  videoLinks:    { kind: { type: text } }
  ownVideoLeads: { kind: { type: bool } }
  mainlandSites: { kind: { type: text, maxLength: 200 } }
  topics:        { from: QbQuizVersion.topics }
  customTopics:  { from: QbQuizVersion.customTopics }
  shuffled:      { kind: { type: bool } }
  easyCount:     { kind: { type: numeric, precision: 4, scale: 0 } }
  mediumCount:   { kind: { type: numeric, precision: 4, scale: 0 } }
  hardCount:     { kind: { type: numeric, precision: 4, scale: 0 } }
list:
  filters: [versionNo, versionedAt]
  sorts:   [versionNo, versionedAt]
  defaultSort: { field: versionNo, asc: false }
  key: [versionId]
permissions: [qb.content.write]
---*/
-- Only through the sponsor's own quizzes that are not removed: the versions themselves are read from the default
-- dataset (a version outlives its quiz, and its content holds the correct answers).
SELECT
    v.{{QbQuizVersion.versionId}}     AS versionId,
    v.{{QbQuizVersion.versionNumber}} AS versionNo,
    v.{{QbQuizVersion.label}}         AS label,
    v.{{QbQuizVersion.title}}         AS title,
    v.{{QbQuizVersion.language}}      AS language,
    v.{{QbQuizVersion.languages}}     AS languages,
    z.{{QbQuiz.kind}}                 AS kind,
    v.{{QbQuizVersion.questionCount}} AS questionCount,
    v.{{QbQuizVersion.fullScore}}     AS fullScore,
    v.{{QbQuizVersion.versionedAt}}   AS versionedAt,
    v.{{QbQuizVersion.contentHash}}   AS contentHash,
    -- F-S11: the version's video links, every language's (a JSON list), and the sites mainland China plays (the
    -- controlled parameter; none before it is published: the page takes the setup's value), so that the wizard, the
    -- submit check and the publication's page say "mainland China cannot see this" (only a hint: the card freezes the
    -- server's own answer, content.ForeignVideos, which qb/video.ts follows with the same cases).
    (SELECT CAST(coalesce(jsonb_agg(l.u), '[]'::jsonb) AS text)
     FROM (SELECT jsonb_path_query(CAST(v.{{QbQuizVersion.content}} AS jsonb),
                                   'lax $.materials[*] ? (@.kind == "VIDEO_LINK").url') AS u
           UNION ALL
           SELECT jsonb_path_query(CAST(v.{{QbQuizVersion.content}} AS jsonb),
                                   'lax $.translations.*.materials[*] ? (@.kind == "VIDEO_LINK").url')) l) AS videoLinks,
    -- Whether a video of the version's own leads its publications' cards ("show this video on the home page",
    -- PublicationEditing.ownVideoLeads): the shared video a publication picks is then not shown and no exposures are
    -- bought, which the wizard says instead of asking for a number (a hint: the server decides).
    jsonb_path_exists(CAST(v.{{QbQuizVersion.content}} AS jsonb),
                      'lax $.materials[*] ? (@.kind == "VIDEO_LINK" && @.watchToAnswer == true)') AS ownVideoLeads,
    (SELECT CAST(max(p.{{SysParam.value}}) AS varchar(200)) FROM {{SysParam}} p
     WHERE p.{{SysParam.paramKey}} = 'qb.video.mainland-accessible-sites') AS mainlandSites,
    -- F-S9: the version's topics, which its publications inherit (the wizard adds or removes some).
    v.{{QbQuizVersion.topics}}        AS topics,
    v.{{QbQuizVersion.customTopics}}  AS customTopics,
    -- F-S7: whether its questions are shuffled for each taker (a survey never; a snapshot says "fixed" otherwise), and
    -- how many of its questions are of each difficulty (the wizard's draw by difficulty; the rest have none).
    z.{{QbQuiz.kind}} <> 'SURVEY'
        AND coalesce(CAST(v.{{QbQuizVersion.content}} AS jsonb) ->> 'questionOrder', '') <> 'fixed' AS shuffled,
    (SELECT CAST(count(*) AS numeric(4, 0))
     FROM jsonb_array_elements(CAST(v.{{QbQuizVersion.content}} AS jsonb) -> 'questions') q
     WHERE q.value ->> 'difficulty' = 'EASY') AS easyCount,
    (SELECT CAST(count(*) AS numeric(4, 0))
     FROM jsonb_array_elements(CAST(v.{{QbQuizVersion.content}} AS jsonb) -> 'questions') q
     WHERE q.value ->> 'difficulty' = 'MEDIUM') AS mediumCount,
    (SELECT CAST(count(*) AS numeric(4, 0))
     FROM jsonb_array_elements(CAST(v.{{QbQuizVersion.content}} AS jsonb) -> 'questions') q
     WHERE q.value ->> 'difficulty' = 'HARD') AS hardCount

FROM {{QbQuizVersion}} v
JOIN {{QbQuiz}} z ON z.{{QbQuiz.quizId}} = v.{{QbQuizVersion.quizId}}
WHERE v.{{QbQuizVersion.quizId}} = :quizId
