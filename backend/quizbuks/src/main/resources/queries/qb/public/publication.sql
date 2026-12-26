/*---
id: qb.public.publication
description: >-
  A live publication as its share link shows it to anybody before signing in (Q15): the quiz's title, the sponsor's
  company, the reward, the number of questions and the time limit; none when it is not live
access: public
cacheSeconds: 60
timeoutMs: 2000
entities: [QbRegionException, QbTreeNode, QbPublicationCard, QbSponsor, QbSponsorPage]
datasets:
  QbRegionException: urn:jabiz:dataset:public:QbRegionException
  QbPublicationCard: urn:jabiz:dataset:public:QbPublicationCard
  QbTreeNode: urn:jabiz:dataset:public:QbTreeNode
  QbSponsor: urn:jabiz:dataset:public:QbSponsor
  QbSponsorPage: urn:jabiz:dataset:public:QbSponsorPage
params:
  publicationId: { like: QbPublicationCard.publicationId, required: true, description: The publication }
  mainlandChina: { kind: { type: bool }, description: "F-S11: whether the visitor's address is in mainland China, as GET /api/client/region said" }
  at: { kind: { type: temporal, role: EVENT_TIME }, description: "F-S11: the visitor's now (rounded to the minute), for the exceptions' last day" }
  language: { kind: { type: text, maxLength: 2 }, description: "No longer read (old clients may still send it): the texts and the cover are in the reader's interface language, :__language (the one rule, 2026-12-14)" }
results:
  publicationId:  { from: QbPublicationCard.publicationId }
  name:           { from: QbPublicationCard.name }
  quizTitle:      { from: QbPublicationCard.quizTitle }
  kind:           { from: QbPublicationCard.kind }
  startAt:        { from: QbPublicationCard.startAt }
  endAt:          { from: QbPublicationCard.endAt }
  timeLimitSec:   { from: QbPublicationCard.timeLimitSec }
  questionCount:  { from: QbPublicationCard.questionCount }
  pickCount:      { from: QbPublicationCard.pickCount }
  fullScore:      { from: QbPublicationCard.fullScore }
  passScore:      { from: QbPublicationCard.passScore }
  maxReward:      { from: QbPublicationCard.maxReward }
  rewardMethod:   { from: QbPublicationCard.rewardMethod }
  redeemDescription: { from: QbPublicationCard.redeemDescription }
  prizeName: { from: QbPublicationCard.prizeName }
  digitalDelivery: { from: QbPublicationCard.digitalDelivery }
  digitalDescription: { from: QbPublicationCard.digitalDescription }
  watchRequired:  { from: QbPublicationCard.watchRequired }
  videoDurationSec: { from: QbPublicationCard.videoDurationSec }
  introLead:      { from: QbPublicationCard.introLead }
  video:          { from: QbPublicationCard.video }
  videoVertical:  { from: QbPublicationCard.videoVertical }
  sponsorCompany: { from: QbSponsor.company }
  sponsorHandle:  { from: QbSponsorPage.handle }
  sponsorAvatar:  { from: QbSponsor.avatar }
  cover:          { from: QbPublicationCard.cover }
  regionBlocked:  { kind: { type: bool } }
list:
  key: [publicationId]
---*/
-- The public dataset holds live cards only (its fixed scope), and only approved sponsors' companies: a scheduled,
-- paused or ended publication is no row. Live is the server's state (the minute's job ends it), not the visitor's
-- clock. Who may start it (the regions, the budget, the winners, one attempt per taker) is decided after signing in,
-- by the app's own page and QB_ATTEMPT_START.
-- The three languages, package 3: every text in the reader's interface language (the request's,
-- :__language of 17zz61; a share link's ?lang= no longer picks it, the one rule of 2026-12-14), else as its author wrote it (qb_text, V176).
SELECT
    c.{{QbPublicationCard.publicationId}} AS publicationId,
    qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'name', CAST(:__language AS text),
        CAST(c.{{QbPublicationCard.name}} AS text)) AS name,
    qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'quizTitle', CAST(:__language AS text),
        CAST(c.{{QbPublicationCard.quizTitle}} AS text)) AS quizTitle,
    c.{{QbPublicationCard.kind}}          AS kind,
    c.{{QbPublicationCard.startAt}}       AS startAt,
    c.{{QbPublicationCard.endAt}}         AS endAt,
    c.{{QbPublicationCard.timeLimitSec}}  AS timeLimitSec,
    c.{{QbPublicationCard.questionCount}} AS questionCount,
    c.{{QbPublicationCard.pickCount}}     AS pickCount,
    c.{{QbPublicationCard.fullScore}}     AS fullScore,
    c.{{QbPublicationCard.passScore}}     AS passScore,
    c.{{QbPublicationCard.maxReward}}     AS maxReward,
    c.{{QbPublicationCard.rewardMethod}}  AS rewardMethod,
    -- Q115: the cover of the visitor's language, else the card's (as qb.app.feed picks it for the language shown).
    coalesce(CASE CAST(:__language AS text) WHEN 'ja' THEN c.{{QbPublicationCard.coverJa}}
                 WHEN 'zh' THEN c.{{QbPublicationCard.coverZh}} WHEN 'en' THEN c.{{QbPublicationCard.coverEn}} END,
             c.{{QbPublicationCard.cover}}) AS cover,
    qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'redeemDescription', CAST(:__language AS text),
        CAST(c.{{QbPublicationCard.redeemDescription}} AS text)) AS redeemDescription,
    qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'prizeName', CAST(:__language AS text),
        CAST(c.{{QbPublicationCard.prizeName}} AS text)) AS prizeName,
    c.{{QbPublicationCard.digitalDelivery}} AS digitalDelivery,
    qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'digitalDescription', CAST(:__language AS text),
        CAST(c.{{QbPublicationCard.digitalDescription}} AS text)) AS digitalDescription,
    -- Q75: the video must be watched before answering (shown before signing in), and how long it is.
    c.{{QbPublicationCard.watchRequired}} AS watchRequired,
    c.{{QbPublicationCard.videoDurationSec}} AS videoDurationSec,
    -- Q127 (board ②v): a video publication's share page plays it before signing in (watching there is not counted):
    -- its one line, its video and whether it is vertical. Only of a video publication: a quiz's video and introduction
    -- stay what its start page shows after signing in.
    CASE WHEN c.{{QbPublicationCard.kind}} = 'VIDEO'
         THEN qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'introLead', CAST(:__language AS text),
                  CAST(c.{{QbPublicationCard.introLead}} AS text)) END AS introLead,
    CASE WHEN c.{{QbPublicationCard.kind}} = 'VIDEO' THEN c.{{QbPublicationCard.video}} END AS video,
    CASE WHEN c.{{QbPublicationCard.kind}} = 'VIDEO' THEN c.{{QbPublicationCard.videoVertical}} END AS videoVertical,
    CASE WHEN sp.{{QbSponsor.companyUntranslated}} IS TRUE THEN sp.{{QbSponsor.company}}
         ELSE qb_text(CAST(sp.{{QbSponsor.companyTranslations}} AS jsonb), 'company', CAST(:__language AS text),
             sp.{{QbSponsor.company}}) END AS sponsorCompany,
    -- Q60a: the sponsor's published page, which the sponsor's name links to.
    pg.{{QbSponsorPage.handle}}           AS sponsorHandle,
    -- The sponsor's own round picture (2026-12-16: 「这个发起方有自己的logo，但是这个页面没有用」), as their page shows it.
    sp.{{QbSponsor.avatar}}               AS sponsorAvatar,
    -- F-S11: the visitor's page passes whether its address is in mainland China (GET /api/client/region): the result
    -- depends on the parameters only, never on the address, so the shared cache serves it like any other. A publication with
    -- a foreign video, or none recorded yet, is not for mainland China unless an exception of headquarters is in force on
    -- the day of :at (without :at, only one with no last day counts). The start checks the address itself.
    (CAST(:mainlandChina AS boolean) IS TRUE AND coalesce(c.{{QbPublicationCard.foreignVideo}}, true)
         AND NOT EXISTS (
             SELECT 1 FROM {{QbRegionException}} rx
             WHERE (rx.{{QbRegionException.expiresOn}} IS NULL
                    OR rx.{{QbRegionException.expiresOn}} >= CAST(CAST(:at AS timestamptz) AT TIME ZONE 'UTC' AS date))
               AND ((rx.{{QbRegionException.kind}} = 'PUBLICATION'
                     AND rx.{{QbRegionException.publicationId}} = CAST(c.{{QbPublicationCard.publicationId}} AS text))
                    OR (rx.{{QbRegionException.kind}} = 'SPONSOR'
                        AND rx.{{QbRegionException.sponsorId}} = c.{{QbPublicationCard.publisherId}})))) AS regionBlocked
FROM {{QbPublicationCard}} c
LEFT JOIN {{QbSponsor}} sp ON sp.{{QbSponsor.userId}} = c.{{QbPublicationCard.publisherId}}
LEFT JOIN {{QbSponsorPage}} pg ON pg.{{QbSponsorPage.userId}} = sp.{{QbSponsor.userId}}
WHERE c.{{QbPublicationCard.publicationId}} = :publicationId
  AND (CAST(:language AS text) IS NULL OR CAST(:language AS text) IS NOT NULL)  -- read by old clients only; the reader's language is :__language
  -- F-S2d: nobody is signed in, so a publication bound to a node with prerequisites (nodes to be lit before
  -- answering) is not shown; one bound to a node without them is (tree.TreeLights#visible, for a person).
  AND (c.{{QbPublicationCard.treeNodeId}} IS NULL OR NOT EXISTS (
      SELECT 1 FROM {{QbTreeNode}} tn
      WHERE tn.{{QbTreeNode.treeId}} = c.{{QbPublicationCard.treeId}}
        AND tn.{{QbTreeNode.nodeId}} = c.{{QbPublicationCard.treeNodeId}}
        AND jsonb_array_length(CAST(coalesce(tn.{{QbTreeNode.beforeAnswer}}, '[]') AS jsonb)) > 0))
