/*---
id: qb.admin.publications
description: Every sponsor's publications with their quiz, state, review and counts, for review and support
entities: [QbPublication, QbQuizVersion, QbPublicationCounter, QbPublicationStartCounter, QbSponsorOperator, QbOperator, QbQuiz, QbVideoView, QbSponsor]
datasets:
  QbPublication: urn:jabiz:dataset:default:QbPublication
  QbQuizVersion: urn:jabiz:dataset:default:QbQuizVersion
  QbPublicationCounter: urn:jabiz:dataset:default:QbPublicationCounter
  QbPublicationStartCounter: urn:jabiz:dataset:default:QbPublicationStartCounter
  QbSponsorOperator: urn:jabiz:dataset:default:QbSponsorOperator
  QbOperator: urn:jabiz:dataset:default:QbOperator
  QbQuiz: urn:jabiz:dataset:default:QbQuiz
  QbVideoView: urn:jabiz:dataset:default:QbVideoView
  QbSponsor: urn:jabiz:dataset:default:QbSponsor
params:
  q: { kind: { type: text, maxLength: 100 }, description: Only publications whose name contains this text }
  inReview: { kind: { type: bool }, description: "Only those waiting for a review, of the publication or of a switch of its version (Q51)" }
  publicationId: { like: QbPublication.publicationId, description: "Only this publication (the described review page, Q116)" }
results:
  publicationId:     { from: QbPublication.publicationId }
  publisherKind:     { from: QbPublication.publisherKind }
  publisherId:       { from: QbPublication.publisherId }
  quizId:            { from: QbPublication.quizId }
  name:              { from: QbPublication.name }
  quizTitle:         { from: QbQuizVersion.title }
  versionLabel:      { from: QbPublication.versionLabel }
  status:            { from: QbPublication.status }
  audience:          { from: QbPublication.audience }
  regions:           { from: QbPublication.regions }
  starts:            { from: QbPublicationStartCounter.starts }
  completions:       { from: QbPublicationCounter.completions }
  passes:            { from: QbPublicationCounter.passes }
  winners:           { from: QbPublicationCounter.winners }
  maxWinners:        { from: QbPublication.maxWinners }
  spent:             { from: QbPublicationCounter.spent }
  budgetCap:         { from: QbPublication.budgetCap }
  maxSpend:          { from: QbPublication.maxSpend }
  startAt:           { from: QbPublication.startAt }
  endAt:             { from: QbPublication.endAt }
  approvalRequestId: { from: QbPublication.approvalRequestId }
  submittedAt:       { from: QbPublication.submittedAt }
  rejectReason:      { from: QbPublication.rejectReason }
  rejectCode:        { from: QbPublication.rejectCode }
  editedAt:          { from: QbPublication.editedAt }
  pendingVersionId:    { from: QbPublication.pendingVersionId }
  pendingVersionLabel: { from: QbPublication.pendingVersionLabel }
  pendingRequestId:    { from: QbPublication.pendingRequestId }
  pendingSince:        { from: QbPublication.pendingSince }
  waitingSince:        { from: QbPublication.submittedAt }
  # F-S1b: the sponsor's operator now (every sponsor has one), for the platform's filter by operator.
  operatorId:   { from: QbSponsorOperator.operatorId }
  operatorName: { from: QbOperator.name }
  # Q127: which of the three kinds (QUIZ, SURVEY, VIDEO), and of an exposure video the takers planned, those who
  # watched, its video, length and shape, and the line under its title.
  kind:             { kind: { type: text, maxLength: 10 } }
  viewsPlanned:     { from: QbPublication.viewsPlanned }
  views:            { kind: { type: numeric, precision: 12, scale: 0 } }
  video:            { from: QbPublication.video }
  videoDurationSec: { from: QbPublication.videoDurationSec }
  videoVertical:    { from: QbPublication.videoVertical }
  lead:             { from: QbPublication.lead }
  # A video that gave no end date (its stored end is the longest run, which no page shows as a date).
  openEnded:        { kind: { type: bool } }
  # The Sponsor as Takers and the Sponsor itself read it: the company's name (in the reader's language, else as
  # written), never the contact person's.
  sponsorCompany:   { from: QbSponsor.company }
personal: [sponsorCompany]
list:
  filters: [publicationId, publisherKind, publisherId, quizId, status, startAt, submittedAt, operatorId, kind]
  sorts:   [editedAt, submittedAt, pendingSince, waitingSince, startAt, name, status]
  defaultSort: { field: editedAt, asc: false }
  key: [publicationId]
permissions: [qb.admin.publication.read]
---*/
-- As qb.sponsor.publications, for every sponsor, without the sponsor's funds: those are the finance administrators'
-- (qb.admin.publication-funds), and the content administrators who review read this one. Both sides of the
-- counters in this one statement (Q10a4).
SELECT
    p.{{QbPublication.publicationId}}       AS publicationId,
    p.{{QbPublication.publisherKind}}         AS publisherKind,
    p.{{QbPublication.publisherId}}           AS publisherId,
    p.{{QbPublication.quizId}}              AS quizId,
    p.{{QbPublication.name}}                AS name,
    v.{{QbQuizVersion.title}}               AS quizTitle,
    p.{{QbPublication.versionLabel}}        AS versionLabel,
    p.{{QbPublication.status}}              AS status,
    p.{{QbPublication.audience}}            AS audience,
    p.{{QbPublication.regions}}             AS regions,
    coalesce(s.{{QbPublicationStartCounter.starts}}, 0) AS starts,
    coalesce(c.{{QbPublicationCounter.completions}}, 0) AS completions,
    coalesce(c.{{QbPublicationCounter.passes}}, 0) AS passes,
    coalesce(c.{{QbPublicationCounter.winners}}, 0) AS winners,
    p.{{QbPublication.maxWinners}}          AS maxWinners,
    coalesce(c.{{QbPublicationCounter.spent}}, 0)   AS spent,
    p.{{QbPublication.budgetCap}}           AS budgetCap,
    p.{{QbPublication.maxSpend}}            AS maxSpend,
    p.{{QbPublication.startAt}}             AS startAt,
    p.{{QbPublication.endAt}}               AS endAt,
    p.{{QbPublication.approvalRequestId}}   AS approvalRequestId,
    p.{{QbPublication.submittedAt}}         AS submittedAt,
    p.{{QbPublication.rejectReason}}        AS rejectReason,
    p.{{QbPublication.rejectCode}}          AS rejectCode,
    p.{{QbPublication.editedAt}}            AS editedAt,
    p.{{QbPublication.pendingVersionId}}    AS pendingVersionId,
    p.{{QbPublication.pendingVersionLabel}} AS pendingVersionLabel,
    p.{{QbPublication.pendingRequestId}}    AS pendingRequestId,
    p.{{QbPublication.pendingSince}}        AS pendingSince,
    -- Since when it waits for a review (Q51): a switch's request, else the submission.
    coalesce(p.{{QbPublication.pendingSince}}, p.{{QbPublication.submittedAt}}) AS waitingSince,
    qso.{{QbSponsorOperator.operatorId}} AS operatorId,
    qop.{{QbOperator.name}}               AS operatorName,
    -- Q127 (docs/quizbuks/plans/impl/Q127.md §2), as qb.sponsor.publications tells them: an exposure video by its
    -- form, else its quiz's kind (a quiz or a survey; a draft without a quiz reads as a quiz). The takers who watched
    -- are counted for the video rows only, through the views' unique index.
    CAST(CASE WHEN p.{{QbPublication.form}} = 'VIDEO' THEN 'VIDEO'
              ELSE coalesce((SELECT CAST(qz.{{QbQuiz.kind}} AS text) FROM {{QbQuiz}} qz
                             WHERE qz.{{QbQuiz.quizId}} = p.{{QbPublication.quizId}}), 'QUIZ') END AS varchar(10)) AS kind,
    p.{{QbPublication.viewsPlanned}}        AS viewsPlanned,
    CASE WHEN p.{{QbPublication.form}} = 'VIDEO' THEN
        CAST((SELECT count(*) FROM {{QbVideoView}} vw
              WHERE vw.{{QbVideoView.publicationId}} = CAST(p.{{QbPublication.publicationId}} AS text))
             AS numeric(12, 0)) END         AS views,
    p.{{QbPublication.video}}               AS video,
    p.{{QbPublication.videoDurationSec}}    AS videoDurationSec,
    p.{{QbPublication.videoVertical}}       AS videoVertical,
    p.{{QbPublication.lead}}                AS lead,
    (p.{{QbPublication.form}} = 'VIDEO'
     AND (p.{{QbPublication.endAt}} IS NULL
          OR p.{{QbPublication.endAt}} = p.{{QbPublication.startAt}} + interval '366 days')) AS openEnded,
    CASE WHEN sp.{{QbSponsor.companyUntranslated}} IS TRUE THEN sp.{{QbSponsor.company}}
         ELSE qb_text(CAST(sp.{{QbSponsor.companyTranslations}} AS jsonb), 'company', CAST(:__language AS text),
             sp.{{QbSponsor.company}}) END AS sponsorCompany
FROM {{QbPublication}} p
LEFT JOIN {{QbSponsor}} sp ON sp.{{QbSponsor.userId}} = p.{{QbPublication.publisherId}}
    AND p.{{QbPublication.publisherKind}} = 'SPONSOR'
LEFT JOIN {{QbQuizVersion}} v ON v.{{QbQuizVersion.versionId}} = p.{{QbPublication.versionId}}
LEFT JOIN {{QbPublicationCounter}} c ON c.{{QbPublicationCounter.publicationId}} = p.{{QbPublication.publicationId}}
LEFT JOIN {{QbPublicationStartCounter}} s
    ON s.{{QbPublicationStartCounter.publicationId}} = p.{{QbPublication.publicationId}}
LEFT JOIN {{QbSponsorOperator}} qso ON qso.{{QbSponsorOperator.userId}} = p.{{QbPublication.publisherId}}
LEFT JOIN {{QbOperator}} qop ON qop.{{QbOperator.operatorId}} = qso.{{QbSponsorOperator.operatorId}}
WHERE (CAST(:q AS text) IS NULL OR strpos(lower(p.{{QbPublication.name}}), lower(CAST(:q AS text))) > 0)
  AND (CAST(:inReview AS boolean) IS NOT TRUE OR p.{{QbPublication.status}} = 'PENDING_REVIEW'
       OR p.{{QbPublication.pendingRequestId}} IS NOT NULL)
  AND (CAST(:publicationId AS uuid) IS NULL OR p.{{QbPublication.publicationId}} = CAST(:publicationId AS uuid))
