/*---
id: qb.app.history
description: The taker's own record (U-40 – U-42), newest first; their attempts with their results and rewards, and (Q127) the video publications they watched
entities: [QbAttempt, QbPublicationCard, QbCashReward, QbRedemption, QbDigitalPrize, QbSponsor, QbTree, QbVideoView]
datasets:
  QbAttempt: urn:jabiz:dataset:taker:QbAttempt
  QbPublicationCard: urn:jabiz:dataset:default:QbPublicationCard
  QbCashReward: urn:jabiz:dataset:taker:QbCashReward
  QbRedemption: urn:jabiz:dataset:taker:QbRedemption
  QbDigitalPrize: urn:jabiz:dataset:taker:QbDigitalPrize
  QbSponsor: urn:jabiz:dataset:default:QbSponsor
  QbTree: urn:jabiz:dataset:default:QbTree
  QbVideoView: urn:jabiz:dataset:me:QbVideoView
params:
  at: { kind: { type: temporal, role: EVENT_TIME }, description: "The client's now: an attempt in progress past its deadline is waiting to be finished" }
  q:  { kind: { type: text, maxLength: 100 }, description: Only attempts whose publication's name or quiz title contains this text }
results:
  entry:        { kind: { type: text, maxLength: 10 } }
  rowId:        { kind: { type: text, maxLength: 36 } }
  at:           { kind: { type: temporal, role: EVENT_TIME } }
  attemptId:    { from: QbAttempt.attemptId }
  publicationId: { from: QbAttempt.publicationId }
  name:         { from: QbPublicationCard.name }
  quizTitle:    { from: QbPublicationCard.quizTitle }
  cover:        { from: QbPublicationCard.cover }
  kind:         { from: QbPublicationCard.kind }
  video:        { from: QbPublicationCard.video }
  videoDurationSec: { from: QbPublicationCard.videoDurationSec }
  videoVertical: { from: QbPublicationCard.videoVertical }
  sponsorName:    { from: QbSponsor.contactName }
  sponsorCompany: { from: QbSponsor.company }
  sponsorAvatar:  { from: QbSponsor.avatar }
  treeOwnerKind:  { from: QbTree.ownerKind }
  status:       { from: QbAttempt.status }
  category:     { kind: { type: text, maxLength: 20 } }
  passed:       { from: QbAttempt.passed }
  score:        { from: QbAttempt.score }
  fullScore:    { from: QbPublicationCard.fullScore }
  reward:       { from: QbAttempt.reward }
  rewardStatus: { from: QbAttempt.rewardStatus }
  rewardMethod: { from: QbPublicationCard.rewardMethod }
  cashRewardId: { from: QbCashReward.cashRewardId }
  cashStatus:   { from: QbCashReward.status }
  cashCode:     { from: QbCashReward.code }
  cashConfirmBy: { from: QbCashReward.confirmBy }
  cashNote:     { from: QbCashReward.markedPaidNote }
  redemptionId: { from: QbRedemption.redemptionId }
  redeemStatus: { from: QbRedemption.status }
  redeemExpiresAt: { from: QbRedemption.expiresAt }
  redeemedAt:   { from: QbRedemption.redeemedAt }
  digitalPrizeId: { from: QbDigitalPrize.digitalPrizeId }
  digitalStatus: { from: QbDigitalPrize.status }
  digitalSendBy: { from: QbDigitalPrize.sendBy }
  digitalNote:  { from: QbDigitalPrize.sendNote }
  redeemDescription:  { from: QbRedemption.description }
  digitalDescription: { from: QbDigitalPrize.description }
  maxReward:          { from: QbPublicationCard.maxReward }
  offerRedeem:        { from: QbPublicationCard.redeemDescription }
  offerDigital:       { from: QbPublicationCard.digitalDescription }
  prizeName:          { from: QbPublicationCard.prizeName }
  answeredCount:      { kind: { type: numeric, precision: 5, scale: 0 } }
  questionTotal:      { kind: { type: numeric, precision: 5, scale: 0 } }
  startedAt:    { from: QbAttempt.startedAt }
  submittedAt:  { from: QbAttempt.submittedAt }
  deadline:     { from: QbAttempt.deadline }
list:
  filters: [entry, kind, status, category, rewardStatus, rewardMethod, cashStatus, at, startedAt, submittedAt, reward, passed]
  sorts:   [at, startedAt, submittedAt, reward]
  defaultSort: { field: at, asc: false }
  key: [rowId]
permissions: [qb.me]
---*/
-- Every text in the caller's interface language (:__language, 17zz61), else its author's original (qb_text, V176/V178; the three languages, package 3).
-- The categories of the history (D-Q5-11): PASSED and FAILED once finished, IN_PROGRESS while it can still be
-- continued, TIMED_OUT once its deadline passed and it waits to be finished with its saved answers. The text is found
-- as written: strpos takes it literally, so % _ and \ match themselves. A cash reward or a prize (Q22) is the
-- taker's own record of the attempt's reward, one each at most.
-- Q127 (rule 4, board ⑥v): two kinds of rows in one list by their time: an attempt (entry ATTEMPT, at = its start) and
-- a video publication watched (entry VIEW, at = when the watching counted; category and status VIEWED, no attempt, no
-- reward). rowId is the row's key: the attempt's or the view's id. Both views hold the caller's own rows only.
WITH r AS (
    SELECT CAST('ATTEMPT' AS varchar(10)) AS entry, CAST(ra.{{QbAttempt.attemptId}} AS text) AS row_id,
           ra.{{QbAttempt.publicationId}} AS publication_id, ra.{{QbAttempt.startedAt}} AS at
    FROM {{QbAttempt}} ra
    -- F-S4a: a Sponsor's challenge attempts are the Sponsor app's, not the Taker's history.
    WHERE ra.{{QbAttempt.onBehalfOf}} IS NULL
      -- Q126: a fail that may still be retaken (it has a round, play.Retakes) is no record until a pass replaces it.
      AND (ra.{{QbAttempt.round}} IS NULL OR ra.{{QbAttempt.status}} = 'IN_PROGRESS' OR ra.{{QbAttempt.passed}} IS TRUE)
    UNION ALL
    SELECT CAST('VIEW' AS varchar(10)), CAST(rv.{{QbVideoView.viewId}} AS text),
           CAST(rv.{{QbVideoView.publicationId}} AS uuid), rv.{{QbVideoView.viewedAt}}
    FROM {{QbVideoView}} rv
)
SELECT
    r.entry                                AS entry,
    CAST(r.row_id AS varchar(36))          AS rowId,
    r.at                                   AS at,
    m.{{QbAttempt.attemptId}}              AS attemptId,
    c.{{QbPublicationCard.publicationId}}  AS publicationId,
    -- The names in the language shown (2026-12, one rule: the interface's when the card offers it, as the feed's;
    -- not the one the attempt was answered in), else the card's own.
    qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'name', dl.lang,
        c.{{QbPublicationCard.name}})      AS name,
    qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'quizTitle', dl.lang,
        c.{{QbPublicationCard.quizTitle}}) AS quizTitle,
    -- Q98b: the cover of the language shown, else the card's.
    coalesce(CASE dl.lang WHEN 'ja' THEN c.{{QbPublicationCard.coverJa}} WHEN 'zh' THEN c.{{QbPublicationCard.coverZh}}
        WHEN 'en' THEN c.{{QbPublicationCard.coverEn}} END, c.{{QbPublicationCard.cover}}) AS cover,
    c.{{QbPublicationCard.kind}}           AS kind,
    -- Q127 (⑥v): a watched row plays again from the record (rewatching is not counted): its video and length.
    c.{{QbPublicationCard.video}}          AS video,
    c.{{QbPublicationCard.videoDurationSec}} AS videoDurationSec,
    c.{{QbPublicationCard.videoVertical}}  AS videoVertical,
    -- Q113d-1: the row shows who published it, as the home's posts do.
    sp.{{QbSponsor.contactName}}           AS sponsorName,
    CASE WHEN sp.{{QbSponsor.companyUntranslated}} IS TRUE THEN sp.{{QbSponsor.company}}
         ELSE qb_text(CAST(sp.{{QbSponsor.companyTranslations}} AS jsonb), 'company', CAST(:__language AS text),
             sp.{{QbSponsor.company}}) END AS sponsorCompany,
    sp.{{QbSponsor.avatar}}                AS sponsorAvatar,
    -- T3: the platform's own quizzes go by the brand's name, as on their start and result pages.
    (SELECT t.{{QbTree.ownerKind}} FROM {{QbTree}} t
     WHERE CAST(t.{{QbTree.treeId}} AS text) = c.{{QbPublicationCard.treeId}}) AS treeOwnerKind,
    CASE WHEN r.entry = 'VIEW' THEN 'VIEWED' ELSE m.{{QbAttempt.status}} END AS status,
    CAST(CASE
        WHEN r.entry = 'VIEW' THEN 'VIEWED'
        WHEN m.{{QbAttempt.status}} <> 'IN_PROGRESS' AND m.{{QbAttempt.passed}} THEN 'PASSED'
        WHEN m.{{QbAttempt.status}} <> 'IN_PROGRESS' THEN 'FAILED'
        WHEN CAST(:at AS timestamptz) IS NOT NULL AND m.{{QbAttempt.deadline}} < CAST(:at AS timestamptz)
            THEN 'TIMED_OUT'
        ELSE 'IN_PROGRESS' END AS varchar(20)) AS category,
    m.{{QbAttempt.passed}}                 AS passed,
    m.{{QbAttempt.score}}                  AS score,
    c.{{QbPublicationCard.fullScore}}      AS fullScore,
    m.{{QbAttempt.reward}}                 AS reward,
    m.{{QbAttempt.rewardStatus}}           AS rewardStatus,
    c.{{QbPublicationCard.rewardMethod}}   AS rewardMethod,
    cr.{{QbCashReward.cashRewardId}}       AS cashRewardId,
    cr.{{QbCashReward.status}}             AS cashStatus,
    cr.{{QbCashReward.code}}               AS cashCode,
    cr.{{QbCashReward.confirmBy}}          AS cashConfirmBy,
    -- Q33b (taker canvas v250): what the sponsor wrote them when marking it paid or sending it (发起方附注).
    cr.{{QbCashReward.markedPaidNote}}     AS cashNote,
    rd.{{QbRedemption.redemptionId}}       AS redemptionId,
    rd.{{QbRedemption.status}}             AS redeemStatus,
    rd.{{QbRedemption.expiresAt}}          AS redeemExpiresAt,
    rd.{{QbRedemption.redeemedAt}}         AS redeemedAt,
    dg.{{QbDigitalPrize.digitalPrizeId}}   AS digitalPrizeId,
    dg.{{QbDigitalPrize.status}}           AS digitalStatus,
    dg.{{QbDigitalPrize.sendBy}}           AS digitalSendBy,
    dg.{{QbDigitalPrize.sendNote}}         AS digitalNote,
    -- Q121d (⑥): the prize won, by its name; while it is still being answered, the publication's top reward or prize.
    qb_text(CAST(rd.{{QbRedemption.descriptionTranslations}} AS jsonb), CAST(NULL AS text), CAST(:__language AS text), CAST(rd.{{QbRedemption.description}} AS text)) AS redeemDescription,
    qb_text(CAST(dg.{{QbDigitalPrize.descriptionTranslations}} AS jsonb), CAST(NULL AS text), CAST(:__language AS text), CAST(dg.{{QbDigitalPrize.description}} AS text)) AS digitalDescription,
    c.{{QbPublicationCard.maxReward}}      AS maxReward,
    qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'redeemDescription', dl.lang,
        c.{{QbPublicationCard.redeemDescription}}) AS offerRedeem,
    qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'digitalDescription', dl.lang,
        c.{{QbPublicationCard.digitalDescription}}) AS offerDigital,
    -- Q123e: the prize's name, in the language shown (none on cards from before it: the page takes the description's).
    qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'prizeName', dl.lang,
        c.{{QbPublicationCard.prizeName}}) AS prizeName,
    -- Q121d (⑥ "4/10 题"): how many questions have an answer saved (a count only, never the answers), of how many.
    CAST(CASE WHEN r.entry = 'ATTEMPT' THEN (SELECT count(*) FROM jsonb_array_elements(CAST(m.{{QbAttempt.answers}} AS jsonb)) AS a(chosen)
          WHERE jsonb_typeof(a.chosen) = 'array' AND jsonb_array_length(a.chosen) > 0) END AS numeric(5, 0)) AS answeredCount,
    CAST(coalesce(c.{{QbPublicationCard.pickCount}}, c.{{QbPublicationCard.questionCount}}) AS numeric(5, 0)) AS questionTotal,
    m.{{QbAttempt.startedAt}}              AS startedAt,
    m.{{QbAttempt.submittedAt}}            AS submittedAt,
    m.{{QbAttempt.deadline}}               AS deadline
FROM r
JOIN {{QbPublicationCard}} c ON c.{{QbPublicationCard.publicationId}} = r.publication_id
LEFT JOIN {{QbAttempt}} m ON r.entry = 'ATTEMPT' AND CAST(m.{{QbAttempt.attemptId}} AS text) = r.row_id
-- The language shown, as the feed's: the caller's interface language (:__language, 17zz61) when the card offers it,
-- else its main language.
CROSS JOIN LATERAL (
    SELECT CASE WHEN CAST(:__language AS text)
                    = ANY(string_to_array(coalesce(c.{{QbPublicationCard.languages}}, c.{{QbPublicationCard.language}}), ','))
                THEN CAST(:__language AS text) ELSE c.{{QbPublicationCard.language}} END AS lang) dl
LEFT JOIN {{QbSponsor}} sp ON sp.{{QbSponsor.userId}} = c.{{QbPublicationCard.publisherId}}
LEFT JOIN {{QbCashReward}} cr ON cr.{{QbCashReward.attemptId}} = m.{{QbAttempt.attemptId}}
LEFT JOIN {{QbRedemption}} rd ON rd.{{QbRedemption.attemptId}} = m.{{QbAttempt.attemptId}}
LEFT JOIN {{QbDigitalPrize}} dg ON dg.{{QbDigitalPrize.attemptId}} = m.{{QbAttempt.attemptId}}
-- The App's own cards only (a shop's publication is no row of a taker's record), as before for attempts by their rows.
WHERE (r.entry = 'ATTEMPT' OR (c.{{QbPublicationCard.publisherKind}} = 'SPONSOR' AND NOT c.{{QbPublicationCard.forSponsors}}))
  AND (CAST(:q AS text) IS NULL
       OR strpos(lower(c.{{QbPublicationCard.name}}), lower(CAST(:q AS text))) > 0
       OR strpos(lower(c.{{QbPublicationCard.quizTitle}}), lower(CAST(:q AS text))) > 0
       OR strpos(lower(coalesce(qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'name',
           m.{{QbAttempt.language}}, NULL), '')), lower(CAST(:q AS text))) > 0
       OR strpos(lower(coalesce(qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'name', dl.lang, NULL),
           '')), lower(CAST(:q AS text))) > 0)
