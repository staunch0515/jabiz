/*---
id: qb.app.feed
description: The publications a taker can answer or (Q127, a video publication) watch now (U-10 – U-14), newest first; searched by name and title
entities: [SysParam, QbRegionException, QbUserSettings, QbTopic, QbBlock, QbExposure, QbPublicationCard, QbPublicationCounter, QbPublicationStartCounter, QbWallet, QbCountry, QbSponsor, QbSponsorPage, QbPublicationOwner, QbAttempt, QbProfileAttribute, QbPublicationCriterion, QbSponsorCriterion, QbTreeNode, QbTreeLit, QbTreeLitRevocation, QbAchievementAward, QbAchievementAwardRevocation, SecUser, QbProfile, QbTree, QbVideoView]
datasets:
  QbProfile: urn:jabiz:dataset:me:QbProfile
  SecUser: urn:jabiz:dataset:me:SecUser
  SysParam: urn:jabiz:dataset:now:SysParam
  QbRegionException: urn:jabiz:dataset:public:QbRegionException
  QbUserSettings: urn:jabiz:dataset:me:QbUserSettings
  QbTopic: urn:jabiz:dataset:default:QbTopic
  QbBlock: urn:jabiz:dataset:me:QbBlock
  QbExposure: urn:jabiz:dataset:me:QbExposure
  QbPublicationCard: urn:jabiz:dataset:default:QbPublicationCard
  QbPublicationCounter: urn:jabiz:dataset:default:QbPublicationCounter
  QbPublicationStartCounter: urn:jabiz:dataset:default:QbPublicationStartCounter
  QbWallet: urn:jabiz:dataset:default:QbWallet
  QbCountry: urn:jabiz:dataset:default:QbCountry
  QbSponsor: urn:jabiz:dataset:default:QbSponsor
  QbSponsorPage: urn:jabiz:dataset:public:QbSponsorPage
  QbPublicationOwner: urn:jabiz:dataset:me:QbPublicationOwner
  QbAttempt: urn:jabiz:dataset:taker:QbAttempt
  QbProfileAttribute: urn:jabiz:dataset:me:QbProfileAttribute
  QbPublicationCriterion: urn:jabiz:dataset:default:QbPublicationCriterion
  QbSponsorCriterion: urn:jabiz:dataset:default:QbSponsorCriterion
  QbTreeNode: urn:jabiz:dataset:default:QbTreeNode
  QbTreeLit: urn:jabiz:dataset:me:QbTreeLit
  QbAchievementAward: urn:jabiz:dataset:me:QbAchievementAward
  QbAchievementAwardRevocation: urn:jabiz:dataset:me:QbAchievementAwardRevocation
  QbTreeLitRevocation: urn:jabiz:dataset:me:QbTreeLitRevocation
  QbTree: urn:jabiz:dataset:default:QbTree
  QbVideoView: urn:jabiz:dataset:me:QbVideoView
params:
  at:      { kind: { type: temporal, role: EVENT_TIME }, required: true, description: The time the feed is for (the client's now) }
  country: { kind: { type: text, maxLength: 2 }, description: "The taker's country (QbCountry.code); without one only publications aimed at GLOBAL" }
  q:       { kind: { type: text, maxLength: 100 }, description: "Only publications whose name, quiz title, a topic's name (any language) or a custom word contains this text" }
  includeAnswered: { kind: { type: bool }, description: "If true, also the publications the caller has answered (Q34) and the video publications they watched (Q127); by default those are left out" }
  method:  { like: QbPublicationCard.rewardMethod, description: "Only publications whose reward comes this way (Q22, Q33): PLATFORM, SPONSOR_CASH, OFFLINE_REDEEM or DIGITAL_PRIZE" }
  mainlandChina: { kind: { type: bool }, description: "F-S11: whether the caller's address is in mainland China, as GET /api/client/region said; publications with a foreign video and no exception are then not for them" }
  shorts:  { kind: { type: bool }, description: "F-S10: if true, only the publications whose video is vertical (QbPublicationCard.videoVertical), for the home's shelf of shorts and its full-screen vertical mode; the same conditions as the feed otherwise" }
  push:    { kind: { type: bool }, description: "F-S13: if true, only the pushes of the vertical mode: publications whose vertical video is another's shared video (its provider is not its publisher) that the caller never opened; the same conditions as the feed otherwise (blocks, strict mode, region)" }
  tree:    { kind: { type: text, maxLength: 36 }, description: "F-S3: only publications bound to a node of this knowledge graph (QbPublicationCard.treeId): what the caller can start now to light its nodes, under every other condition of the feed" }
  prompts: { kind: { type: bool }, description: "Q119d: if true, instead the publications the caller misses only for not having answered a Sponsor's custom items (every condition they do not meet is such an item), under every other condition of the feed; promptKeys names those items (the home's line 'Answer N questions of …')" }
  customKeys: { kind: { type: bool }, description: "Q119d: if true, customKeys names the Sponsors' custom items among each publication's conditions (the page of a Sponsor's questions counts the quizzes its answers open, and those clearing them would hide)" }
  sameSponsorAs: { kind: { type: text, maxLength: 36 }, description: "Q121c: only the other publications of the Sponsor who published this one (a publication id; the result page's 'this Sponsor has N more in progress'), under every other condition of the feed; the Sponsor's id is never sent to the page" }
  sponsor: { like: QbSponsorPage.handle, description: "T4 (board ㉑b): only the publications of the Sponsor whose page has this handle (lowercase), under every other condition of the feed" }
  languages: { kind: { type: text, maxLength: 20 }, description: "Given (any value): only publications offering the caller's interface language (Q59a; the requester, 2026-12-15), the value itself no longer read; all when not given. Each is shown in the caller's interface language when it offers it, else in its main one (2026-12-14)" }
results:
  publicationId:  { from: QbPublicationCard.publicationId }
  name:           { from: QbPublicationCard.name }
  quizTitle:      { from: QbPublicationCard.quizTitle }
  introLead:      { from: QbPublicationCard.introLead }
  cover:          { from: QbPublicationCard.cover }
  video:          { from: QbPublicationCard.video }
  watchRequired:  { from: QbPublicationCard.watchRequired }
  videoDurationSec: { from: QbPublicationCard.videoDurationSec }
  videoVertical:  { from: QbPublicationCard.videoVertical }
  quizId:         { from: QbPublicationCard.quizId }
  videoProviderId: { from: QbPublicationCard.videoProviderId }
  videoProviderName: { from: QbSponsor.company }
  exposed:        { kind: { type: bool } }
  pushTurn:       { kind: { type: numeric, precision: 9, scale: 0 } }
  pushRank:       { kind: { type: numeric, precision: 9, scale: 0 } }
  shortsPositions: { kind: { type: text, maxLength: 200 } }
  shortsPerShelf: { kind: { type: text, maxLength: 20 } }
  kind:           { from: QbPublicationCard.kind }
  language:       { from: QbPublicationCard.language }
  languages:      { from: QbPublicationCard.languages }
  displayLanguage: { kind: { type: text, maxLength: 2 } }
  referralDescription: { kind: { type: text, maxLength: 500 } }
  maxReward:      { from: QbPublicationCard.maxReward }
  videoLast:      { kind: { type: numeric, precision: 1, scale: 0 } }
  promptKeys:     { kind: { type: text } }
  customKeys:     { kind: { type: text } }
  rewardMethod:   { from: QbPublicationCard.rewardMethod }
  digitalDelivery: { from: QbPublicationCard.digitalDelivery }
  digitalDescription: { from: QbPublicationCard.digitalDescription }
  redeemDescription: { from: QbPublicationCard.redeemDescription }
  prizeName: { from: QbPublicationCard.prizeName }
  gainNodes:      { kind: { type: numeric, precision: 3, scale: 0 } }
  gainAchievement: { kind: { type: text, maxLength: 200 } }
  referral:       { from: QbPublicationCard.referral }
  completions:    { from: QbPublicationCounter.completions }
  passes:         { from: QbPublicationCounter.passes }
  sponsorName:    { from: QbSponsor.contactName }
  sponsorCompany: { from: QbSponsor.company }
  sponsorAvatar:  { from: QbSponsor.avatar }
  sponsorHandle:  { from: QbSponsorPage.handle }
  sponsorCountry: { from: QbPublicationCard.sponsorCountry }
  startAt:        { from: QbPublicationCard.startAt }
  endAt:          { from: QbPublicationCard.endAt }
  timeLimitSec:   { from: QbPublicationCard.timeLimitSec }
  questionCount:  { from: QbPublicationCard.questionCount }
  pickCount:      { from: QbPublicationCard.pickCount }
  entryFee:       { from: QbPublicationCard.entryFee }
  fullScore:      { from: QbPublicationCard.fullScore }
  treeId:         { from: QbPublicationCard.treeId }
  treeNodeId:     { from: QbPublicationCard.treeNodeId }
  myAttemptId:    { from: QbAttempt.attemptId }
  myStatus:       { from: QbAttempt.status }
  myDeadline:     { from: QbAttempt.deadline }
  myScore:        { from: QbAttempt.score }
  myPassed:       { from: QbAttempt.passed }
  myReward:       { from: QbAttempt.reward }
  viewedAt:       { from: QbVideoView.viewedAt }
list:
  filters: [kind, sponsorCountry, sponsorName, sponsorCompany, maxReward, rewardMethod, completions, passes, startAt]
  sorts:   [startAt, maxReward, completions, passes, pushTurn, pushRank, endAt, videoLast]
  defaultSort: { field: startAt, asc: false }
  key: [publicationId]
permissions: [qb.play]
---*/
-- The conditions of play.AttemptRules.startRefusal (D-Q5-6), which QB_ATTEMPT_START checks again by the server's
-- clock: live and within its time; aimed at a region of the taker's country (every country is in GLOBAL); budget and
-- winners not used up, attempts in progress counting with the highest reward and a winner's place each; a sponsor
-- with nothing pending and a balance that pays the highest reward (no wallet row is a balance of 0; only for rewards
-- paid from the wallet, Q22: cash and prizes are the sponsor's own affair); not the caller's
-- own (QbPublicationOwner: the cards of the caller's publications). Only ordinary
-- tables but the countries and the sponsors, both small. The sponsor's name and avatar are an approved onboarding's
-- only (Q2 review). The text is found as written: strpos takes it literally, so % _ and \ match themselves.
-- The counters are two rows (Q10a4): the starts' side s and the completions' side n, read here in one statement, so
-- that they come from one snapshot (never fewer starts than completions): in progress s.starts - n.completions,
-- reserved s.reservedTotal - n.released.
-- Q119r: the rows matching reads: what takers told (and their city), and the derived criteria worked out from their
-- account and what they did (audience.AudienceDerived is the one definition; AudienceIT compares): the account's
-- language (else the application's default, AudienceCriteria.FALLBACK_LANGUAGE), the month they became a scholar (the
-- first lighting not revoked of the node qb.tree.gate.scholar-node names, else their profile's creation; year * 12 +
-- month - 1 in UTC), the publications they passed (their own attempts, at most 1000) and the official Sponsor's
-- achievements they hold. Stored rows of those keys are never written; they are left out all the same.
WITH official AS (
    SELECT lower(nullif(trim(CAST(op.{{SysParam.value}} AS text)), '')) AS o_owner
    FROM {{SysParam}} op
    WHERE op.{{SysParam.paramKey}} = 'qb.achievement.official-owner'
), scholar_gate AS (
    SELECT split_part(gp.{{SysParam.value}}, '/', 1) AS g_tree, split_part(gp.{{SysParam.value}}, '/', 2) AS g_node
    FROM {{SysParam}} gp
    WHERE gp.{{SysParam.paramKey}} = 'qb.tree.gate.scholar-node'
      AND gp.{{SysParam.value}} ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
), mr0 AS (
    SELECT pa.{{QbProfileAttribute.criterionKey}} AS m_key, pa.{{QbProfileAttribute.valueCode}} AS m_code,
           pa.{{QbProfileAttribute.valueNumber}} AS m_number
    FROM {{QbProfileAttribute}} pa
    WHERE pa.{{QbProfileAttribute.criterionKey}} NOT IN ('language', 'tenure', 'passes', 'platformAchievement', 'hereAnswered', 'herePassed',
                                                 'hereAnswers', 'hereTier', 'hereAchievement')
    UNION ALL
    SELECT 'language', lower(split_part(replace(coalesce(nullif(trim(au.{{SecUser.locale}}), ''), 'en'), '_', '-'), '-', 1)),
           NULL
    FROM {{SecUser}} au
    UNION ALL
    SELECT 'tenure', NULL,
           CAST(EXTRACT(YEAR FROM s.since AT TIME ZONE 'UTC') * 12 + EXTRACT(MONTH FROM s.since AT TIME ZONE 'UTC') - 1
                AS numeric)
    FROM (SELECT coalesce((SELECT min(gl.{{QbTreeLit.litAt}})
                           FROM {{QbTreeLit}} gl
                           JOIN scholar_gate sg ON gl.{{QbTreeLit.treeId}} = sg.g_tree AND gl.{{QbTreeLit.nodeId}} = sg.g_node
                           WHERE gl.{{QbTreeLit.subjectKind}} = 'USER'
                             AND NOT EXISTS (SELECT 1 FROM {{QbTreeLitRevocation}} gr
                                             WHERE gr.{{QbTreeLitRevocation.litId}} = CAST(gl.{{QbTreeLit.litId}} AS text))),
                          mp.{{QbProfile.createdAt}}) AS since
          FROM {{QbProfile}} mp) s
    UNION ALL
    SELECT 'passes', NULL, CAST(least(count(DISTINCT pt.{{QbAttempt.publicationId}}), 1000) AS numeric)
    FROM {{QbAttempt}} pt
    WHERE pt.{{QbAttempt.passed}} IS TRUE AND pt.{{QbAttempt.onBehalfOf}} IS NULL
    UNION ALL
    SELECT 'platformAchievement', CAST(oa.{{QbAchievementAward.achievementId}} AS text), NULL
    FROM {{QbAchievementAward}} oa
    JOIN official o ON o.o_owner = lower(oa.{{QbAchievementAward.ownerId}})
    WHERE oa.{{QbAchievementAward.subjectKind}} = 'USER'
      AND NOT EXISTS (SELECT 1 FROM {{QbAchievementAwardRevocation}} orv
                      WHERE orv.{{QbAchievementAwardRevocation.awardId}} = CAST(oa.{{QbAchievementAward.awardId}} AS text))
), mr AS (
    SELECT m_key, m_code, m_number, CAST(NULL AS text) AS m_owner FROM mr0
    UNION ALL
    -- Q126: a fail that may still be retaken (it has a round) is not counted until a pass replaces it.
    -- P30 (「在我这里」, audience.AudienceDerived.Here): the caller's own submitted attempts at a publisher's
    -- publications (the quizzes answered, passed, and how many), the nodes of a Sponsor's graphs they lit and the
    -- achievements they hold, each with its publisher in m_owner (a condition reads only its publication's publisher's).
    SELECT 'hereAnswered', CAST(hc.{{QbPublicationCard.quizId}} AS text), NULL, ha.{{QbAttempt.publisherId}}
    FROM {{QbAttempt}} ha
    JOIN {{QbPublicationCard}} hc ON hc.{{QbPublicationCard.publicationId}} = ha.{{QbAttempt.publicationId}}
    WHERE ha.{{QbAttempt.status}} = 'SUBMITTED' AND ha.{{QbAttempt.onBehalfOf}} IS NULL
      AND (ha.{{QbAttempt.round}} IS NULL OR ha.{{QbAttempt.passed}} IS TRUE)
      AND hc.{{QbPublicationCard.quizId}} IS NOT NULL
    UNION ALL
    SELECT 'herePassed', CAST(hc.{{QbPublicationCard.quizId}} AS text), NULL, ha.{{QbAttempt.publisherId}}
    FROM {{QbAttempt}} ha
    JOIN {{QbPublicationCard}} hc ON hc.{{QbPublicationCard.publicationId}} = ha.{{QbAttempt.publicationId}}
    WHERE ha.{{QbAttempt.status}} = 'SUBMITTED' AND ha.{{QbAttempt.onBehalfOf}} IS NULL
      AND (ha.{{QbAttempt.round}} IS NULL OR ha.{{QbAttempt.passed}} IS TRUE)
      AND ha.{{QbAttempt.passed}} IS TRUE AND hc.{{QbPublicationCard.quizId}} IS NOT NULL
    UNION ALL
    SELECT 'hereAnswers', NULL, CAST(least(count(*), 1000) AS numeric), ha.{{QbAttempt.publisherId}}
    FROM {{QbAttempt}} ha
    WHERE ha.{{QbAttempt.status}} = 'SUBMITTED' AND ha.{{QbAttempt.onBehalfOf}} IS NULL
      AND (ha.{{QbAttempt.round}} IS NULL OR ha.{{QbAttempt.passed}} IS TRUE)
    GROUP BY ha.{{QbAttempt.publisherId}}
    UNION ALL
    SELECT 'hereTier', ht.{{QbTreeLit.nodeId}}, NULL, tt.{{QbTree.ownerId}}
    FROM {{QbTreeLit}} ht
    JOIN {{QbTree}} tt ON CAST(tt.{{QbTree.treeId}} AS text) = ht.{{QbTreeLit.treeId}} AND tt.{{QbTree.ownerKind}} = 'SPONSOR'
    WHERE ht.{{QbTreeLit.subjectKind}} = 'USER'
      AND NOT EXISTS (SELECT 1 FROM {{QbTreeLitRevocation}} hr
                      WHERE hr.{{QbTreeLitRevocation.litId}} = CAST(ht.{{QbTreeLit.litId}} AS text))
    UNION ALL
    SELECT 'hereAchievement', CAST(hw.{{QbAchievementAward.achievementId}} AS text), NULL, hw.{{QbAchievementAward.ownerId}}
    FROM {{QbAchievementAward}} hw
    WHERE hw.{{QbAchievementAward.subjectKind}} = 'USER'
      AND NOT EXISTS (SELECT 1 FROM {{QbAchievementAwardRevocation}} hwr
                      WHERE hwr.{{QbAchievementAwardRevocation.awardId}} = CAST(hw.{{QbAchievementAward.awardId}} AS text))
)
SELECT
    c.{{QbPublicationCard.publicationId}}  AS publicationId,
    -- Q73b: the texts in the language shown (the card's translations), else the card's own.
    qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'name', dl.lang,
             c.{{QbPublicationCard.name}}) AS name,
    qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'quizTitle', dl.lang,
             c.{{QbPublicationCard.quizTitle}}) AS quizTitle,
    -- Q113b-1: the beginning of the introduction (publishing.IntroLeads), for the home's post.
    qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'introLead', dl.lang,
             c.{{QbPublicationCard.introLead}}) AS introLead,
    -- Q98b: the cover of the language shown, else the card's.
    coalesce(CASE dl.lang WHEN 'ja' THEN c.{{QbPublicationCard.coverJa}} WHEN 'zh' THEN c.{{QbPublicationCard.coverZh}}
        WHEN 'en' THEN c.{{QbPublicationCard.coverEn}} END, c.{{QbPublicationCard.cover}}) AS cover,
    coalesce(cv.t ->> 'video', c.{{QbPublicationCard.video}}) AS video,
    -- Q75: whether that video must be watched before starting, and how long it is.
    c.{{QbPublicationCard.watchRequired}}  AS watchRequired,
    CASE WHEN cv.t IS NULL THEN c.{{QbPublicationCard.videoDurationSec}}
         ELSE CAST(cv.t ->> 'videoDurationSec' AS numeric) END AS videoDurationSec,
    -- F-S3: the knowledge graph's node the publication is bound to (the graph page links "can answer" to it).
    c.{{QbPublicationCard.treeId}}         AS treeId,
    c.{{QbPublicationCard.treeNodeId}}     AS treeNodeId,
    -- F-S10: whether that video is vertical, and where the home puts its shelves of shorts and how many each shows
    -- (the uncontrolled parameters qb.feed.shorts.positions and .per-shelf; none before the setup made them: the App
    -- then takes the setup's values).
    CASE WHEN cv.t IS NULL THEN c.{{QbPublicationCard.videoVertical}}
         ELSE CAST(cv.t ->> 'videoVertical' AS boolean) END AS videoVertical,
    -- F-S8: what of the card a taker can block besides the publication and its sponsor: its quiz and its shared video's
    -- provider (none without a shared video), with the provider's company to name it.
    c.{{QbPublicationCard.quizId}}         AS quizId,
    c.{{QbPublicationCard.videoProviderId}} AS videoProviderId,
    -- In the interface language, else as written (the one rule; package 3).
    CASE WHEN vp.{{QbSponsor.companyUntranslated}} IS TRUE THEN vp.{{QbSponsor.company}}
         ELSE qb_text(CAST(vp.{{QbSponsor.companyTranslations}} AS jsonb), 'company', CAST(:__language AS text),
             vp.{{QbSponsor.company}}) END AS videoProviderName,
    -- F-S13: whether its video is another's shared video (the provider is not the publisher): its exposures count, in
    -- the vertical mode when vertical, on the start page otherwise (exposure.ExposureRules.othersVideo).
    -- Not when a video of the version's own leads the card (watchRequired): the shared one is then not shown.
    (c.{{QbPublicationCard.sharedVideoId}} IS NOT NULL AND c.{{QbPublicationCard.videoProviderId}} IS NOT NULL
     AND c.{{QbPublicationCard.videoProviderId}} <> c.{{QbPublicationCard.publisherId}}
     AND c.{{QbPublicationCard.watchRequired}} IS NOT TRUE) AS exposed,
    -- F-S13: the pushes take turns among their publishers (by id, which never leaves the server): the publisher's n-th
    -- push (newest first), and the publisher's place in a turn, an order of the publishers that changes every day (a
    -- hash of the id and the day: who comes first rotates); sorting by the two gives every publisher's first, then every
    -- publisher's second... The App gets the two numbers only. Only with push (none otherwise).
    CASE WHEN CAST(:push AS boolean) IS TRUE
         THEN row_number() OVER (PARTITION BY c.{{QbPublicationCard.publisherId}}
                                 ORDER BY c.{{QbPublicationCard.startAt}} DESC, c.{{QbPublicationCard.publicationId}}) END
        AS pushTurn,
    CASE WHEN CAST(:push AS boolean) IS TRUE
         THEN dense_rank() OVER (ORDER BY md5(c.{{QbPublicationCard.publisherId}}
                                       || CAST(CAST(CAST(:at AS timestamptz) AT TIME ZONE 'UTC' AS date) AS text)),
                                 c.{{QbPublicationCard.publisherId}}) END AS pushRank,
    CAST(shp.positions AS varchar(200))    AS shortsPositions,
    CAST(shp.perShelf AS varchar(20))      AS shortsPerShelf,
    c.{{QbPublicationCard.kind}}           AS kind,
    c.{{QbPublicationCard.language}}       AS language,
    c.{{QbPublicationCard.languages}}      AS languages,
    dl.lang                                AS displayLanguage,
    qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'referralDescription', dl.lang, NULL) AS referralDescription,
    c.{{QbPublicationCard.maxReward}}      AS maxReward,
    -- Q127 H (board ①s): a video publication has no reward and nobody passes it; the orders by reward and by passes
    -- put it after the quizzes of the same value with this (settings.FeedSorts; the App's FEED_SORTS names the columns).
    CAST(CASE WHEN c.{{QbPublicationCard.kind}} = 'VIDEO' THEN 1 ELSE 0 END AS numeric(1, 0)) AS videoLast,
    -- Q119d: with prompts, the custom items of the publication's conditions the caller has not answered.
    CASE WHEN CAST(:prompts AS boolean) IS TRUE
         THEN (SELECT string_agg(DISTINCT pc.{{QbPublicationCriterion.criterionKey}}, ',')
               FROM {{QbPublicationCriterion}} pc
               WHERE pc.{{QbPublicationCriterion.publicationId}} = c.{{QbPublicationCard.publicationId}}
                 AND pc.{{QbPublicationCriterion.criterionKey}} LIKE 'c-%'
                 AND NOT EXISTS (SELECT 1 FROM mr pa
                                 WHERE pa.m_key = pc.{{QbPublicationCriterion.criterionKey}}
            AND (pa.m_owner IS NULL OR pa.m_owner = pc.{{QbPublicationCriterion.publisherId}}))
                 AND EXISTS (SELECT 1 FROM {{QbSponsorCriterion}} si
                             WHERE si.{{QbSponsorCriterion.criterionKey}} = pc.{{QbPublicationCriterion.criterionKey}}
                               AND si.{{QbSponsorCriterion.status}} = 'ACTIVE'))
         END AS promptKeys,
    -- Q119d: with customKeys, every custom item among the publication's conditions (answered or not).
    CASE WHEN CAST(:customKeys AS boolean) IS TRUE
         THEN (SELECT string_agg(DISTINCT pc.{{QbPublicationCriterion.criterionKey}}, ',')
               FROM {{QbPublicationCriterion}} pc
               WHERE pc.{{QbPublicationCriterion.publicationId}} = c.{{QbPublicationCard.publicationId}}
                 AND pc.{{QbPublicationCriterion.criterionKey}} LIKE 'c-%')
         END AS customKeys,
    c.{{QbPublicationCard.rewardMethod}}   AS rewardMethod,
    c.{{QbPublicationCard.digitalDelivery}} AS digitalDelivery,
    qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'digitalDescription', dl.lang,
             c.{{QbPublicationCard.digitalDescription}}) AS digitalDescription,
    -- Q121a (①): a prize to collect, in the language shown; the card names it by its first sentence.
    CASE WHEN c.{{QbPublicationCard.rewardMethod}} = 'OFFLINE_REDEEM'
         THEN qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'redeemDescription', dl.lang,
                       c.{{QbPublicationCard.redeemDescription}}) END AS redeemDescription,
    -- Q123e: the prize's name, in the language shown (none on cards from before it: the page takes the description's).
    qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'prizeName', dl.lang,
             c.{{QbPublicationCard.prizeName}}) AS prizeName,
    -- Q121a (①, the requester 2026-12-03): what passing lights: the node the publication is bound to, while the caller
    -- has not lit it (the lighting that follows on its own is the graph's to say, ⑱), and the achievement or certificate
    -- lighting it gives, in the language shown.
    gn.nodes                               AS gainNodes,
    gn.achievement                         AS gainAchievement,
    c.{{QbPublicationCard.referral}}       AS referral,
    n.{{QbPublicationCounter.completions}} AS completions,
    -- 2026-12-15 (one-source audit §2.1): 「N 人合格」 is the Takers who passed it (one attempt each, a retake
    -- replaces the fail), the one number every page shows; completions stay for the places and the budget.
    n.{{QbPublicationCounter.passes}}      AS passes,
    sp.{{QbSponsor.contactName}}           AS sponsorName,
    -- The company's name in the interface language, else as written (three languages, package 2; S33i).
    CASE WHEN sp.{{QbSponsor.companyUntranslated}} IS TRUE THEN sp.{{QbSponsor.company}}
         ELSE qb_text(CAST(sp.{{QbSponsor.companyTranslations}} AS jsonb), 'company', CAST(:__language AS text),
             sp.{{QbSponsor.company}}) END AS sponsorCompany,
    sp.{{QbSponsor.avatar}}                AS sponsorAvatar,
    -- Q64: the sponsor's published page (the public view holds published ones only), which the card links to.
    sp_page.{{QbSponsorPage.handle}}       AS sponsorHandle,
    c.{{QbPublicationCard.sponsorCountry}} AS sponsorCountry,
    c.{{QbPublicationCard.startAt}}        AS startAt,
    c.{{QbPublicationCard.endAt}}          AS endAt,
    c.{{QbPublicationCard.timeLimitSec}}   AS timeLimitSec,
    c.{{QbPublicationCard.questionCount}}  AS questionCount,
    c.{{QbPublicationCard.pickCount}}      AS pickCount,
    c.{{QbPublicationCard.entryFee}}       AS entryFee,
    c.{{QbPublicationCard.fullScore}}      AS fullScore,
    -- Q64: the caller's own attempt (the view holds theirs only, one a publication), for the card's start to say
    -- whether it starts, resumes or shows the result.
    m.{{QbAttempt.attemptId}}              AS myAttemptId,
    m.{{QbAttempt.status}}                 AS myStatus,
    m.{{QbAttempt.deadline}}               AS myDeadline,
    -- Q120d: the video mode's "Passed 45/50" and "You got 45 Kudos" on an answered card: the score, the verdict and
    -- the reward once answered, never while in progress.
    CASE WHEN m.{{QbAttempt.status}} <> 'IN_PROGRESS' THEN m.{{QbAttempt.score}} END  AS myScore,
    CASE WHEN m.{{QbAttempt.status}} <> 'IN_PROGRESS' THEN m.{{QbAttempt.passed}} END AS myPassed,
    CASE WHEN m.{{QbAttempt.status}} <> 'IN_PROGRESS' THEN m.{{QbAttempt.reward}} END AS myReward,
    -- Q127: when the caller's watching of a video publication counted (the view holds their own rows only, one a
    -- publication); none while not watched, and on a quiz or a survey.
    vw.{{QbVideoView.viewedAt}}            AS viewedAt
FROM {{QbPublicationCard}} c
-- The language the card is shown in (2026-12-14, one rule): the caller's interface language (:__language, 17zz61)
-- when the card offers it, else its main language (the one its Sponsor leads with, offered and answerable); a text not
-- translated into it is the card's own (its base). :languages only asks for the filter by
-- the interface language (below).
CROSS JOIN LATERAL (
    SELECT CASE WHEN CAST(:__language AS text)
                    = ANY(string_to_array(coalesce(c.{{QbPublicationCard.languages}}, c.{{QbPublicationCard.language}}), ','))
                THEN CAST(:__language AS text) ELSE c.{{QbPublicationCard.language}} END AS lang) dl
-- 2026-12-16: the card's video in the language shown when its translated materials give another
-- (publishing.PublicationLanguages.CARD_VIDEO, frozen with the card), else the card's own: the home's card, the shorts and
-- the start page play the same video in the same language.
CROSS JOIN LATERAL (
    SELECT CASE WHEN CAST(c.{{QbPublicationCard.translations}} AS jsonb) -> dl.lang ? 'video'
                THEN CAST(c.{{QbPublicationCard.translations}} AS jsonb) -> dl.lang END AS t) cv
CROSS JOIN (
    SELECT max(CASE WHEN p.{{SysParam.paramKey}} = 'qb.feed.shorts.positions' THEN CAST(p.{{SysParam.value}} AS text) END)
               AS positions,
           max(CASE WHEN p.{{SysParam.paramKey}} = 'qb.feed.shorts.per-shelf' THEN CAST(p.{{SysParam.value}} AS text) END)
               AS perShelf
    FROM {{SysParam}} p
    WHERE p.{{SysParam.paramKey}} IN ('qb.feed.shorts.positions', 'qb.feed.shorts.per-shelf')) shp
JOIN {{QbPublicationCounter}} n ON n.{{QbPublicationCounter.publicationId}} = c.{{QbPublicationCard.publicationId}}
JOIN {{QbPublicationStartCounter}} s
    ON s.{{QbPublicationStartCounter.publicationId}} = c.{{QbPublicationCard.publicationId}}
LEFT JOIN {{QbWallet}} w ON w.{{QbWallet.ownerId}} = c.{{QbPublicationCard.publisherId}}
    AND w.{{QbWallet.kind}} = 'SPONSOR'
LEFT JOIN {{QbSponsor}} sp ON sp.{{QbSponsor.userId}} = c.{{QbPublicationCard.publisherId}}
    AND sp.{{QbSponsor.reviewStatus}} = 'APPROVED'
LEFT JOIN {{QbSponsorPage}} sp_page ON sp_page.{{QbSponsorPage.userId}} = sp.{{QbSponsor.userId}}
LEFT JOIN {{QbSponsor}} vp ON vp.{{QbSponsor.userId}} = c.{{QbPublicationCard.videoProviderId}}
LEFT JOIN {{QbAttempt}} m ON m.{{QbAttempt.publicationId}} = c.{{QbPublicationCard.publicationId}}
LEFT JOIN {{QbVideoView}} vw ON vw.{{QbVideoView.publicationId}} = CAST(c.{{QbPublicationCard.publicationId}} AS text)
LEFT JOIN LATERAL (
    -- The node row's certificate is what lighting freezes: a Sponsor's map's names it after the achievement granted.
    -- Package 3: in the interface language, else as the map's owner wrote it (a Sponsor's main language, else their
    -- page's; the platform's own texts are Chinese, content.QbTexts.PLATFORM_ORIGINAL), no longer en, ja, zh in turn.
    SELECT 1 AS nodes,
           qb_text(CAST(g.{{QbTreeNode.certificateNames}} AS jsonb), CAST(:__language AS text),
               (SELECT CASE WHEN gt.{{QbTree.ownerKind}} = 'SPONSOR'
                            THEN coalesce(sp.{{QbSponsor.language}}, sp_page.{{QbSponsorPage.language}}) ELSE 'zh' END
                FROM {{QbTree}} gt WHERE CAST(gt.{{QbTree.treeId}} AS text) = g.{{QbTreeNode.treeId}})) AS achievement
    FROM {{QbTreeNode}} g
    WHERE g.{{QbTreeNode.treeId}} = c.{{QbPublicationCard.treeId}}
      AND g.{{QbTreeNode.nodeId}} = c.{{QbPublicationCard.treeNodeId}}
      AND g.{{QbTreeNode.active}}
      AND NOT EXISTS (
          SELECT 1 FROM {{QbTreeLit}} gl
          WHERE gl.{{QbTreeLit.treeId}} = g.{{QbTreeNode.treeId}} AND gl.{{QbTreeLit.nodeId}} = g.{{QbTreeNode.nodeId}}
            AND NOT EXISTS (SELECT 1 FROM {{QbTreeLitRevocation}} gr
                            WHERE gr.{{QbTreeLitRevocation.litId}} = CAST(gl.{{QbTreeLit.litId}} AS text)))) gn ON true
WHERE c.{{QbPublicationCard.status}} = 'LIVE'
  -- S0 (D-S0-4): the App lists the sponsors' publications; a shop's (S2) are answered in its storefront.
  AND c.{{QbPublicationCard.publisherKind}} = 'SPONSOR'
  -- F-S4a: a challenge is answered by the operator's Sponsors in the Sponsor app, never by Takers.
  AND NOT c.{{QbPublicationCard.forSponsors}}
  -- Q124: the gate quiz to become a Sponsor opens from its own page (/become-sponsor), never in the feed, the search or
  -- the video feed.
  AND NOT EXISTS (SELECT 1 FROM {{SysParam}} bs
                  WHERE bs.{{SysParam.paramKey}} = 'qb.become-sponsor.publication'
                    AND lower(trim(CAST(bs.{{SysParam.value}} AS text))) = CAST(c.{{QbPublicationCard.publicationId}} AS text))
  -- Q25: an invited publication is reached from its mail only, never listed.
  AND c.{{QbPublicationCard.audience}} = 'PUBLIC'
  -- S11q: a link-only publication is opened from its QR code or link only, never listed.
  AND c.{{QbPublicationCard.placement}} = 'FEED'
  -- Q127 (rule 4): a video publication the caller watched is done, as a quiz answered: off the home and the video mode
  -- (it is in their record), listed again with includeAnswered. A video publication is listed under every condition
  -- of a quiz's (it has no budget, winners or reward to run out, no node and no topics); who may see it is this
  -- template's one definition, which QB_VIDEO_VIEW_REPORT decides again by a start's (VideoAudienceIT compares).
  AND (CAST(:includeAnswered AS boolean) IS TRUE OR vw.{{QbVideoView.viewId}} IS NULL)
  AND c.{{QbPublicationCard.startAt}} <= :at AND :at < c.{{QbPublicationCard.endAt}}
  AND string_to_array(c.{{QbPublicationCard.regions}}, ',') && string_to_array(coalesce(
      (SELECT co.{{QbCountry.regions}} FROM {{QbCountry}} co WHERE co.{{QbCountry.code}} = CAST(:country AS text)),
      'GLOBAL'), ',')
  AND (c.{{QbPublicationCard.budgetCap}} IS NULL
       OR n.{{QbPublicationCounter.spent}} + s.{{QbPublicationStartCounter.reservedTotal}}
          - n.{{QbPublicationCounter.released}} + c.{{QbPublicationCard.maxReward}} <= c.{{QbPublicationCard.budgetCap}})
  AND (c.{{QbPublicationCard.maxWinners}} IS NULL
       OR n.{{QbPublicationCounter.winners}} + s.{{QbPublicationStartCounter.starts}}
          - n.{{QbPublicationCounter.completions}} < c.{{QbPublicationCard.maxWinners}})
  AND (c.{{QbPublicationCard.rewardMethod}} <> 'PLATFORM'
       OR (coalesce(w.{{QbWallet.pendingCount}}, 0) = 0
           AND coalesce(w.{{QbWallet.balance}} - w.{{QbWallet.held}}, 0) >= c.{{QbPublicationCard.maxReward}}))
  -- F-S10: the shelf of shorts asks for the vertical ones only, under every other condition of the feed.
  AND (CAST(:shorts AS boolean) IS NOT TRUE
       OR CASE WHEN cv.t IS NULL THEN c.{{QbPublicationCard.videoVertical}}
               ELSE CAST(cv.t ->> 'videoVertical' AS boolean) END)
  -- F-S13: the vertical mode's pushes: another's vertical shared video, never opened by the caller (the view holds their
  -- own rows only), under every other condition of the feed (exposure.ExposureRules.pushable is the one definition;
  -- BlockIT and ExposureIT compare).
  AND (CAST(:push AS boolean) IS NOT TRUE
       OR (c.{{QbPublicationCard.videoVertical}}
           AND c.{{QbPublicationCard.sharedVideoId}} IS NOT NULL AND c.{{QbPublicationCard.videoProviderId}} IS NOT NULL
           AND c.{{QbPublicationCard.videoProviderId}} <> c.{{QbPublicationCard.publisherId}}
           AND c.{{QbPublicationCard.watchRequired}} IS NOT TRUE
           AND NOT EXISTS (SELECT 1 FROM {{QbExposure}} ex
                           WHERE ex.{{QbExposure.publicationId}} = CAST(c.{{QbPublicationCard.publicationId}} AS text)
                             AND ex.{{QbExposure.openedAt}} IS NOT NULL)))
  AND (CAST(:method AS text) IS NULL OR c.{{QbPublicationCard.rewardMethod}} = CAST(:method AS text))
  -- F-S3: the graph page asks for the publications bound to one graph's nodes, under every other condition of the feed
  -- (tree.TreeNodeStates: a node with a row here is CAN_ANSWER for the caller).
  AND (CAST(:tree AS text) IS NULL OR c.{{QbPublicationCard.treeId}} = CAST(:tree AS text))
  -- Q121c: the result page's other publications of the same Sponsor (by a publication of theirs, not by their id).
  AND (CAST(:sameSponsorAs AS text) IS NULL
       OR (CAST(c.{{QbPublicationCard.publicationId}} AS text) <> CAST(:sameSponsorAs AS text)
           AND EXISTS (SELECT 1 FROM {{QbPublicationCard}} same
                       WHERE CAST(same.{{QbPublicationCard.publicationId}} AS text) = CAST(:sameSponsorAs AS text)
                         AND same.{{QbPublicationCard.publisherKind}} = c.{{QbPublicationCard.publisherKind}}
                         AND same.{{QbPublicationCard.publisherId}} = c.{{QbPublicationCard.publisherId}})))
  -- T4 (㉑b): one Sponsor's site lists what that Sponsor has in progress, by their page's handle.
  AND (CAST(:sponsor AS text) IS NULL
       OR (c.{{QbPublicationCard.publisherKind}} = 'SPONSOR'
           AND c.{{QbPublicationCard.publisherId}} = (SELECT pg.{{QbSponsorPage.userId}} FROM {{QbSponsorPage}} pg
                                                      WHERE pg.{{QbSponsorPage.handle}} = CAST(:sponsor AS text))))
  -- Q59a: publications of different languages are not listed together. The requester, 2026-12-15 ("保持不显示"): the
  -- feed lists only those offering the taker's interface language (:__language, the one they are shown in); a quiz in
  -- Chinese only is not listed to an English or Japanese interface. The page still asks for the filter by sending
  -- :languages, whose value (the old content-language switches) is no longer read.
  AND (CAST(:languages AS text) IS NULL
       OR CAST(:__language AS text)
          = ANY(string_to_array(coalesce(c.{{QbPublicationCard.languages}}, c.{{QbPublicationCard.language}}), ',')))
  -- Q34: what the caller answered is done, and so is an attempt whose time ran out before the expiry job closed it;
  -- one still in progress stays, so that it can be resumed from here. The view holds the caller's own attempts only
  -- (taker), found by qb_attempt_once (user_id, publication_id).
  -- Q126: a fail that may be retaken (it has a round) is not done: the publication stays, to be tried again.
  AND (CAST(:includeAnswered AS boolean) IS TRUE
       OR NOT EXISTS (SELECT 1 FROM {{QbAttempt}} a
                      WHERE a.{{QbAttempt.publicationId}} = c.{{QbPublicationCard.publicationId}}
                        AND (a.{{QbAttempt.status}} <> 'IN_PROGRESS' OR a.{{QbAttempt.deadline}} <= :at)
                        AND NOT (a.{{QbAttempt.round}} IS NOT NULL AND a.{{QbAttempt.status}} <> 'IN_PROGRESS'
                                 AND a.{{QbAttempt.passed}} IS NOT TRUE)))
  -- Q47: the caller's profile meets every condition of the publication (qb.system.audience-count, the same; the
  -- view holds the caller's own attributes only). Q119d: with prompts, instead at least one is not met and every one
  -- not met is a custom item the caller has not answered at all.
  AND (CASE WHEN CAST(:prompts AS boolean) IS TRUE
       THEN EXISTS (
          SELECT 1 FROM {{QbPublicationCriterion}} pc
          WHERE pc.{{QbPublicationCriterion.publicationId}} = c.{{QbPublicationCard.publicationId}}
          GROUP BY pc.{{QbPublicationCriterion.criterionKey}}
          HAVING NOT bool_or(EXISTS (
          SELECT 1 FROM mr pa
          WHERE pa.m_key = pc.{{QbPublicationCriterion.criterionKey}}
            AND (pa.m_owner IS NULL OR pa.m_owner = pc.{{QbPublicationCriterion.publisherId}})
            AND (pa.m_code = pc.{{QbPublicationCriterion.valueCode}}
                 OR (pc.{{QbPublicationCriterion.minValue}} IS NOT NULL
                     AND CASE pc.{{QbPublicationCriterion.measure}}
                             WHEN 'YEARS_SINCE' THEN EXTRACT(YEAR FROM CAST(:at AS timestamptz) AT TIME ZONE 'UTC')
                                 - pa.m_number
                             WHEN 'MONTHS_SINCE' THEN LEAST(EXTRACT(YEAR FROM CAST(:at AS timestamptz) AT TIME ZONE 'UTC') * 12
                                 + EXTRACT(MONTH FROM CAST(:at AS timestamptz) AT TIME ZONE 'UTC') - 1 - pa.m_number, 120)
                             ELSE pa.m_number END
                         BETWEEN pc.{{QbPublicationCriterion.minValue}} AND pc.{{QbPublicationCriterion.maxValue}})))))
        AND NOT EXISTS (
          SELECT 1 FROM {{QbPublicationCriterion}} pc
          WHERE pc.{{QbPublicationCriterion.publicationId}} = c.{{QbPublicationCard.publicationId}}
          GROUP BY pc.{{QbPublicationCriterion.criterionKey}}
          HAVING NOT bool_or(EXISTS (
          SELECT 1 FROM mr pa
          WHERE pa.m_key = pc.{{QbPublicationCriterion.criterionKey}}
            AND (pa.m_owner IS NULL OR pa.m_owner = pc.{{QbPublicationCriterion.publisherId}})
            AND (pa.m_code = pc.{{QbPublicationCriterion.valueCode}}
                 OR (pc.{{QbPublicationCriterion.minValue}} IS NOT NULL
                     AND CASE pc.{{QbPublicationCriterion.measure}}
                             WHEN 'YEARS_SINCE' THEN EXTRACT(YEAR FROM CAST(:at AS timestamptz) AT TIME ZONE 'UTC')
                                 - pa.m_number
                             WHEN 'MONTHS_SINCE' THEN LEAST(EXTRACT(YEAR FROM CAST(:at AS timestamptz) AT TIME ZONE 'UTC') * 12
                                 + EXTRACT(MONTH FROM CAST(:at AS timestamptz) AT TIME ZONE 'UTC') - 1 - pa.m_number, 120)
                             ELSE pa.m_number END
                         BETWEEN pc.{{QbPublicationCriterion.minValue}} AND pc.{{QbPublicationCriterion.maxValue}}))))
                 AND NOT (pc.{{QbPublicationCriterion.criterionKey}} LIKE 'c-%'
                          AND NOT EXISTS (SELECT 1 FROM mr pa
                                          WHERE pa.m_key
                                                = pc.{{QbPublicationCriterion.criterionKey}})
                          -- Only an item the caller can still answer (a disabled one cannot be, Q119d §3.1).
                          AND EXISTS (SELECT 1 FROM {{QbSponsorCriterion}} si
                                      WHERE si.{{QbSponsorCriterion.criterionKey}}
                                            = pc.{{QbPublicationCriterion.criterionKey}}
                                        AND si.{{QbSponsorCriterion.status}} = 'ACTIVE')))
       ELSE NOT EXISTS (
          SELECT 1 FROM {{QbPublicationCriterion}} pc
          WHERE pc.{{QbPublicationCriterion.publicationId}} = c.{{QbPublicationCard.publicationId}}
          GROUP BY pc.{{QbPublicationCriterion.criterionKey}}
          HAVING NOT bool_or(EXISTS (
          SELECT 1 FROM mr pa
          WHERE pa.m_key = pc.{{QbPublicationCriterion.criterionKey}}
            AND (pa.m_owner IS NULL OR pa.m_owner = pc.{{QbPublicationCriterion.publisherId}})
            AND (pa.m_code = pc.{{QbPublicationCriterion.valueCode}}
                 OR (pc.{{QbPublicationCriterion.minValue}} IS NOT NULL
                     AND CASE pc.{{QbPublicationCriterion.measure}}
                             WHEN 'YEARS_SINCE' THEN EXTRACT(YEAR FROM CAST(:at AS timestamptz) AT TIME ZONE 'UTC')
                                 - pa.m_number
                             WHEN 'MONTHS_SINCE' THEN LEAST(EXTRACT(YEAR FROM CAST(:at AS timestamptz) AT TIME ZONE 'UTC') * 12
                                 + EXTRACT(MONTH FROM CAST(:at AS timestamptz) AT TIME ZONE 'UTC') - 1 - pa.m_number, 120)
                             ELSE pa.m_number END
                         BETWEEN pc.{{QbPublicationCriterion.minValue}} AND pc.{{QbPublicationCriterion.maxValue}})))))
       END)
  -- F-S2b1: a publication bound to a knowledge graph's node is for whoever has lit, now, every node it wants lit before
  -- answering, while the node is in effect (tree.TreeLights and play.TreeGate are the definition; TreeLightsIT compares).
  AND (c.{{QbPublicationCard.treeNodeId}} IS NULL OR EXISTS (
      SELECT 1 FROM {{QbTreeNode}} tn
      WHERE tn.{{QbTreeNode.treeId}} = c.{{QbPublicationCard.treeId}} AND tn.{{QbTreeNode.nodeId}} = c.{{QbPublicationCard.treeNodeId}}
        AND tn.{{QbTreeNode.active}}
        AND NOT EXISTS (
            SELECT 1 FROM jsonb_array_elements_text(CAST(coalesce(tn.{{QbTreeNode.beforeAnswer}}, '[]') AS jsonb)) AS ba(node)
            WHERE NOT EXISTS (
                SELECT 1 FROM {{QbTreeLit}} tl
                WHERE tl.{{QbTreeLit.treeId}} = split_part(ba.node, '/', 1) AND tl.{{QbTreeLit.nodeId}} = split_part(ba.node, '/', 2)
                  AND NOT EXISTS (SELECT 1 FROM {{QbTreeLitRevocation}} tr
                                  WHERE tr.{{QbTreeLitRevocation.litId}} = CAST(tl.{{QbTreeLit.litId}} AS text))
                UNION ALL
                -- Q118d: an achievement is held through its award (tree.TreeLights#held).
                SELECT 1 FROM {{QbAchievementAward}} aw
                WHERE left(ba.node, 2) = 'a:' AND aw.{{QbAchievementAward.achievementId}} = substr(ba.node, 3)
                  AND NOT EXISTS (SELECT 1 FROM {{QbAchievementAwardRevocation}} ar
                                  WHERE ar.{{QbAchievementAwardRevocation.awardId}} = CAST(aw.{{QbAchievementAward.awardId}} AS text))))))
  -- F-S11: from mainland China (the page passes what the platform's clientRegion() said; the start checks the address
  -- itself), a publication whose card has a foreign video, or none recorded yet, is not for the caller unless an exception
  -- of headquarters is in force (the public dataset holds those not revoked; region.RegionRules is the one definition).
  AND NOT (CAST(:mainlandChina AS boolean) IS TRUE AND coalesce(c.{{QbPublicationCard.foreignVideo}}, true)
         AND NOT EXISTS (
             SELECT 1 FROM {{QbRegionException}} rx
             WHERE (rx.{{QbRegionException.expiresOn}} IS NULL
                    OR rx.{{QbRegionException.expiresOn}} >= CAST(CAST(:at AS timestamptz) AT TIME ZONE 'UTC' AS date))
               AND ((rx.{{QbRegionException.kind}} = 'PUBLICATION'
                     AND rx.{{QbRegionException.publicationId}} = CAST(c.{{QbPublicationCard.publicationId}} AS text))
                    OR (rx.{{QbRegionException.kind}} = 'SPONSOR'
                        AND rx.{{QbRegionException.sponsorId}} = c.{{QbPublicationCard.publisherId}}))))
  -- F-S9: with the caller's strict mode on (their own settings: the view holds their row only), only a publication
  -- sharing a word of the word list with the topics they like; each word counts as the one it was merged into, a
  -- custom word never (its own column), a card without words never. topic.TopicRules.strictAllows is the one
  -- definition (TopicIT compares the two); F-S13's push (the parameter push) is this template, so it applies it too.
  AND (NOT coalesce((SELECT us.{{QbUserSettings.strictTopics}} FROM {{QbUserSettings}} us), false)
       OR EXISTS (
           SELECT 1
           FROM unnest(string_to_array(c.{{QbPublicationCard.topics}}, ',')) AS ct(code)
           JOIN {{QbTopic}} t ON t.{{QbTopic.topicId}} = ct.code
           JOIN (SELECT coalesce(lt.{{QbTopic.mergedInto}}, lt.{{QbTopic.topicId}}) AS code
                 FROM {{QbUserSettings}} lus
                 CROSS JOIN unnest(string_to_array(lus.{{QbUserSettings.likedTopics}}, ',')) AS l(code)
                 JOIN {{QbTopic}} lt ON lt.{{QbTopic.topicId}} = l.code) liked
               ON liked.code = coalesce(t.{{QbTopic.mergedInto}}, t.{{QbTopic.topicId}})))
  -- F-S8: not blocked by the caller (the view holds their own blocks only): neither the publication, nor the quiz its card
  -- froze (its later publications too), nor its sponsor, nor its shared video's provider. A hard block: nothing the
  -- card pays or promotes gets past it. block.BlockRules.blocks is the one definition; qb.app.publication,
  -- qb.app.inbox, qb.app.inbox-unread and the start (block.BlockStart) write the same (BlockIT compares them); F-S6's
  -- search applies it too, and F-S13's push (the parameter push) is this template.
  AND NOT EXISTS (
      SELECT 1 FROM {{QbBlock}} bl
      WHERE ((bl.{{QbBlock.kind}} = 'PUBLICATION'
              AND bl.{{QbBlock.objectId}} = CAST(c.{{QbPublicationCard.publicationId}} AS text))
          OR (bl.{{QbBlock.kind}} = 'QUIZ' AND bl.{{QbBlock.objectId}} = c.{{QbPublicationCard.quizId}})
          OR (bl.{{QbBlock.kind}} = 'SPONSOR' AND bl.{{QbBlock.objectId}} = c.{{QbPublicationCard.publisherId}})
          OR (bl.{{QbBlock.kind}} = 'PROVIDER'
              AND bl.{{QbBlock.objectId}} = c.{{QbPublicationCard.videoProviderId}})))
  AND NOT EXISTS (SELECT 1 FROM {{QbPublicationOwner}} own

                  WHERE own.{{QbPublicationOwner.publicationId}} = c.{{QbPublicationCard.publicationId}})
  AND (CAST(:q AS text) IS NULL
       OR strpos(lower(c.{{QbPublicationCard.name}}), lower(CAST(:q AS text))) > 0
       OR strpos(lower(c.{{QbPublicationCard.quizTitle}}), lower(CAST(:q AS text))) > 0
       -- Q122a: also by the Sponsor's company (the search's hint: "by name, Sponsor or topic").
       OR strpos(lower(coalesce(sp.{{QbSponsor.company}}, '')), lower(CAST(:q AS text))) > 0
       OR EXISTS (SELECT 1
                  FROM unnest(string_to_array(c.{{QbPublicationCard.topics}}, ',')) AS qt(code)
                  JOIN {{QbTopic}} qw ON qw.{{QbTopic.topicId}} = qt.code
                  CROSS JOIN jsonb_each_text(CAST(qw.{{QbTopic.name}} AS jsonb)) AS qn(language, name)
                  WHERE strpos(lower(qn.name), lower(CAST(:q AS text))) > 0)
       OR EXISTS (SELECT 1
                  FROM jsonb_array_elements_text(CAST(coalesce(c.{{QbPublicationCard.customTopics}}, '[]') AS jsonb))
                       AS qc(word)
                  WHERE strpos(lower(qc.word), lower(CAST(:q AS text))) > 0))
