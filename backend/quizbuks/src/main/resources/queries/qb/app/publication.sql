/*---
id: qb.app.publication
description: One publication's page for a taker (U-20 – U-23) with the caller's own attempt (Q127, of a video publication their watching); none when they cannot see it (F-S8 blocked; F-S2d, a node's prerequisites not lit)
entities: [QbRegionException, QbBlock, QbPublicationCard, QbPublicationCounter, QbPublicationStartCounter, QbPublicationStats, QbStatsRun, QbWallet, QbCountry, QbSponsor, QbSponsorPage, QbQuizVersion, QbAttempt, QbPublicationOwner, QbInvitation, QbProfileAttribute, QbPublicationCriterion, QbReferral, QbTreeNode, QbTreeLit, QbTreeLitRevocation, QbAchievementAward, QbAchievementAwardRevocation, QbTree, QbTreeNodeDef, QbTreeVersion, QbAchievement, SysParam, SecUser, QbProfile, QbVideoView]
datasets:
  QbProfile: urn:jabiz:dataset:me:QbProfile
  SecUser: urn:jabiz:dataset:me:SecUser
  QbRegionException: urn:jabiz:dataset:public:QbRegionException
  QbBlock: urn:jabiz:dataset:me:QbBlock
  QbPublicationCard: urn:jabiz:dataset:default:QbPublicationCard
  QbPublicationCounter: urn:jabiz:dataset:default:QbPublicationCounter
  QbPublicationStartCounter: urn:jabiz:dataset:default:QbPublicationStartCounter
  QbPublicationStats: urn:jabiz:dataset:default:QbPublicationStats
  QbStatsRun: urn:jabiz:dataset:default:QbStatsRun
  QbWallet: urn:jabiz:dataset:default:QbWallet
  QbCountry: urn:jabiz:dataset:default:QbCountry
  QbSponsor: urn:jabiz:dataset:default:QbSponsor
  QbSponsorPage: urn:jabiz:dataset:public:QbSponsorPage
  QbQuizVersion: urn:jabiz:dataset:default:QbQuizVersion
  QbAttempt: urn:jabiz:dataset:taker:QbAttempt
  QbProfileAttribute: urn:jabiz:dataset:me:QbProfileAttribute
  QbPublicationCriterion: urn:jabiz:dataset:default:QbPublicationCriterion
  QbTreeNode: urn:jabiz:dataset:default:QbTreeNode
  QbTreeLit: urn:jabiz:dataset:me:QbTreeLit
  QbAchievementAward: urn:jabiz:dataset:me:QbAchievementAward
  QbAchievementAwardRevocation: urn:jabiz:dataset:me:QbAchievementAwardRevocation
  QbTreeLitRevocation: urn:jabiz:dataset:me:QbTreeLitRevocation
  QbTree: urn:jabiz:dataset:default:QbTree
  QbTreeNodeDef: urn:jabiz:dataset:default:QbTreeNodeDef
  QbTreeVersion: urn:jabiz:dataset:default:QbTreeVersion
  QbAchievement: urn:jabiz:dataset:default:QbAchievement
  SysParam: urn:jabiz:dataset:now:SysParam
  QbReferral: urn:jabiz:dataset:referee:QbReferral
  QbPublicationOwner: urn:jabiz:dataset:me:QbPublicationOwner
  QbInvitation: urn:jabiz:dataset:me:QbInvitation
  QbVideoView: urn:jabiz:dataset:me:QbVideoView
params:
  publicationId: { like: QbPublicationCard.publicationId, required: true, description: The publication }
  at:            { kind: { type: temporal, role: EVENT_TIME }, required: true, description: The time the page is for (the client's now) }
  country:       { kind: { type: text, maxLength: 2 }, description: "The taker's country (QbCountry.code)" }
  mainlandChina: { kind: { type: bool }, description: "F-S11: whether the caller's address is in mainland China, as GET /api/client/region said; publications with a foreign video and no exception are then not for them" }
  addressCountry: { kind: { type: text, maxLength: 2 }, description: "IP-REGION: the country of the caller's address, as GET /api/client/region said (ZZ: unknown); none: not asked, the start decides" }
  languages:     { kind: { type: text, maxLength: 20 }, description: "No longer read (2026-12-14): it is shown in the caller's interface language when it offers it, else in its own; an attempt in progress in its own. Still accepted from clients that send it" }
results:
  publicationId:  { from: QbPublicationCard.publicationId }
  name:           { from: QbPublicationCard.name }
  quizTitle:      { from: QbPublicationCard.quizTitle }
  introLead:      { from: QbPublicationCard.introLead }
  cover:          { from: QbPublicationCard.cover }
  watchRequired:  { from: QbPublicationCard.watchRequired }
  videoDurationSec: { from: QbPublicationCard.videoDurationSec }
  video:          { from: QbPublicationCard.video }
  videoShared:    { kind: { type: bool } }
  quizId:         { from: QbPublicationCard.quizId }
  videoProviderId: { from: QbPublicationCard.videoProviderId }
  videoProviderName: { from: QbSponsor.company }
  exposed:        { kind: { type: bool } }
  videoVertical:  { from: QbPublicationCard.videoVertical }
  blocks:         { kind: { type: text } }
  blocked:        { kind: { type: bool } }
  kind:           { from: QbPublicationCard.kind }
  language:       { from: QbPublicationCard.language }
  languages:      { from: QbPublicationCard.languages }
  displayLanguage: { kind: { type: text, maxLength: 2 } }
  referralDescription: { kind: { type: text, maxLength: 500 } }
  intro:          { kind: { type: text, maxLength: 5000 } }
  materials:      { kind: { type: text } }
  status:         { from: QbPublicationCard.status }
  startAt:        { from: QbPublicationCard.startAt }
  endAt:          { from: QbPublicationCard.endAt }
  timeLimitSec:   { from: QbPublicationCard.timeLimitSec }
  questionCount:  { from: QbPublicationCard.questionCount }
  pickCount:      { from: QbPublicationCard.pickCount }
  entryFee:       { from: QbPublicationCard.entryFee }
  fullScore:      { from: QbPublicationCard.fullScore }
  passScore:      { from: QbPublicationCard.passScore }
  maxReward:      { from: QbPublicationCard.maxReward }
  rewardMethod:   { from: QbPublicationCard.rewardMethod }
  redeemDescription: { from: QbPublicationCard.redeemDescription }
  prizeName:      { from: QbPublicationCard.prizeName }
  series:         { from: QbPublicationCard.series }
  issueNo:        { from: QbPublicationCard.issueNo }
  digitalDelivery: { from: QbPublicationCard.digitalDelivery }
  digitalDescription: { from: QbPublicationCard.digitalDescription }
  audience:       { from: QbPublicationCard.audience }
  invited:        { kind: { type: bool } }
  sponsorName:    { from: QbSponsor.contactName }
  sponsorCompany: { from: QbSponsor.company }
  fulfillerCompany: { from: QbSponsor.company }
  sponsorIntro:   { from: QbSponsor.intro }
  sponsorAvatar:  { from: QbSponsor.avatar }
  sponsorHandle:  { from: QbSponsorPage.handle }
  sponsorHeadline: { from: QbSponsorPage.headline }
  sponsorCountry: { from: QbPublicationCard.sponsorCountry }
  completions:    { from: QbPublicationCounter.completions }
  passes:         { from: QbPublicationCounter.passes }
  last1h:         { from: QbPublicationStats.last1h }
  last24h:        { from: QbPublicationStats.last24h }
  last7d:         { from: QbPublicationStats.last7d }
  last30d:        { from: QbPublicationStats.last30d }
  statsAt:        { from: QbStatsRun.refreshedAt }
  canStart:       { kind: { type: bool } }
  canView:        { kind: { type: bool } }
  viewedAt:       { from: QbVideoView.viewedAt }
  regionBlocked:  { kind: { type: bool } }
  addressBlocked: { kind: { type: bool } }
  matched:        { kind: { type: bool } }
  treeId:         { from: QbPublicationCard.treeId }
  treeNodeId:     { from: QbPublicationCard.treeNodeId }
  nodeUnlocked:   { kind: { type: bool } }
  nodeName:       { kind: { type: text } }
  nodeLit:        { kind: { type: bool } }
  treeName:       { kind: { type: text } }
  nodesInTree:    { kind: { type: numeric, precision: 9, scale: 0 } }
  litInTree:      { kind: { type: numeric, precision: 9, scale: 0 } }
  treeOwnerKind:  { from: QbTree.ownerKind }
  nodeGates:      { kind: { type: text, maxLength: 400 } }
  achievementId:  { from: QbTreeNodeDef.achievementId }
  achievementName: { kind: { type: text } }
  achievementIssuer: { from: QbSponsor.company }
  achievementIssuerAvatar: { from: QbSponsor.avatar }
  winners:        { from: QbPublicationCounter.winners }
  maxWinners:     { from: QbPublicationCard.maxWinners }
  pointsEach:     { kind: { type: numeric, precision: 9, scale: 0 } }
  shuffleQuestions: { kind: { type: bool } }
  referral:       { from: QbPublicationCard.referral }
  myReferralStatus:    { from: QbReferral.status }
  myReferralExpiresAt: { from: QbReferral.expiresAt }
  myAttemptId:    { from: QbAttempt.attemptId }
  myStatus:       { from: QbAttempt.status }
  myDeadline:     { from: QbAttempt.deadline }
  myRetakeable:   { kind: { type: bool } }
  retakes:        { kind: { type: bool } }
list:
  key: [publicationId]
permissions: [qb.play]
---*/
-- Shown (the conditions QB_VIEW checks too): live, within its time and aimed at a region of the taker's country (for
-- an invited publication, Q25: the caller's account holds an invitation of it, claimed by QB_VIEW or the start), or
-- the caller has an attempt of it (to look at what they answered). canStart adds the feed's other conditions (winners
-- and budget not used up, a sponsor who can pay), no attempt yet (Q126: or a fail it may retake), not the caller's own publication, (Q47) matched: the caller's
-- profile meets the conditions (a shared link still shows the page, so the App can ask for the profile). The
-- introduction and the materials come from the version's snapshot, never its questions (design section 9). The
-- windows' counts and their time are the statistics job's (every ten minutes); the total is the counter's, live.
-- The counters' two sides (Q10a4: starts s, completions n) are read in this one statement, as in qb.app.feed.
-- Q127: a video publication (kind VIDEO) has no version (no introduction, materials or questions: its one line is the
-- card's introLead) and is never started; canView says whether the caller may watch it now: shown, matched, not kept
-- from its foreign video and not blocked, the conditions QB_VIDEO_VIEW_REPORT decides again by a start's definitions
-- (VideoAudienceIT compares). viewedAt: when the caller's watching counted; having watched it, they still see its row.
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
    d.publicationId AS publicationId,
    d.name AS name,
    d.quizTitle AS quizTitle,
    d.introLead AS introLead,
    d.cover AS cover,
    d.watchRequired AS watchRequired,
    d.videoDurationSec AS videoDurationSec,
    d.video AS video,
    d.videoShared AS videoShared,
    d.quizId AS quizId,
    d.videoProviderId AS videoProviderId,
    d.videoProviderName AS videoProviderName,
    d.exposed AS exposed,
    d.videoVertical AS videoVertical,
    d.blocks AS blocks,
    (d.blocks IS NOT NULL) AS blocked,
    d.kind AS kind,
    d.language AS language,
    d.languages AS languages,
    d.displayLanguage AS displayLanguage,
    d.referralDescription AS referralDescription,
    d.intro AS intro,
    d.materials AS materials,
    d.status AS status,
    d.startAt AS startAt,
    d.endAt AS endAt,
    d.timeLimitSec AS timeLimitSec,
    d.questionCount AS questionCount,
    d.pickCount AS pickCount,
    d.entryFee AS entryFee,
    d.fullScore AS fullScore,
    d.passScore AS passScore,
    d.maxReward AS maxReward,
    d.rewardMethod AS rewardMethod,
    d.redeemDescription AS redeemDescription,
    d.prizeName AS prizeName,
    d.series AS series,
    d.issueNo AS issueNo,
    d.digitalDelivery AS digitalDelivery,
    d.digitalDescription AS digitalDescription,
    d.audience AS audience,
    d.invited AS invited,
    d.sponsorName AS sponsorName,
    d.sponsorCompany AS sponsorCompany,
    d.fulfillerCompany AS fulfillerCompany,
    d.sponsorIntro AS sponsorIntro,
    d.sponsorAvatar AS sponsorAvatar,
    d.sponsorHandle AS sponsorHandle,
    d.sponsorHeadline AS sponsorHeadline,
    d.sponsorCountry AS sponsorCountry,
    d.completions AS completions,
    d.passes AS passes,
    d.last1h AS last1h,
    d.last24h AS last24h,
    d.last7d AS last7d,
    d.last30d AS last30d,
    d.statsAt AS statsAt,
    (d.shown AND d.startable AND d.matched AND d.nodeUnlocked AND d.kind <> 'VIDEO'
     AND (d.myAttemptId IS NULL OR d.myRetakeable) AND NOT d.regionBlocked AND NOT d.addressBlocked AND d.blocks IS NULL) AS canStart,
    (d.kind = 'VIDEO' AND d.shown AND d.matched AND NOT d.regionBlocked AND d.blocks IS NULL) AS canView,
    d.viewedAt AS viewedAt,
    d.regionBlocked AS regionBlocked,
    d.addressBlocked AS addressBlocked,
    d.matched AS matched,
    d.treeId AS treeId,
    d.treeNodeId AS treeNodeId,
    d.nodeUnlocked AS nodeUnlocked,
    d.nodeName AS nodeName,
    d.nodeLit AS nodeLit,
    d.treeName AS treeName,
    d.nodesInTree AS nodesInTree,
    d.litInTree AS litInTree,
    d.treeOwnerKind AS treeOwnerKind,
    d.nodeGates AS nodeGates,
    d.achievementId AS achievementId,
    d.achievementName AS achievementName,
    d.achievementIssuer AS achievementIssuer,
    d.achievementIssuerAvatar AS achievementIssuerAvatar,
    d.winners AS winners,
    d.maxWinners AS maxWinners,
    d.pointsEach AS pointsEach,
    d.shuffleQuestions AS shuffleQuestions,
    d.referral AS referral,
    d.myReferralStatus AS myReferralStatus,
    d.myReferralExpiresAt AS myReferralExpiresAt,
    d.myAttemptId AS myAttemptId,
    d.myStatus AS myStatus,
    d.myDeadline AS myDeadline,
    d.myRetakeable AS myRetakeable,
    d.retakes AS retakes
FROM (
SELECT
    c.{{QbPublicationCard.publicationId}}  AS publicationId,
    -- Q73b: the texts in the language shown (the card's translations; the version's for its introduction and
    -- materials, a language without a material of its own showing the base's, which says it is the base's), else
    -- the card's own and the version's base.
    qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'name', dl.lang,
             c.{{QbPublicationCard.name}}) AS name,
    qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'quizTitle', dl.lang,
             c.{{QbPublicationCard.quizTitle}}) AS quizTitle,
    -- Q127: the card's one line (a video publication's lead; a quiz's the beginning of its introduction), as the feed's.
    qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'introLead', dl.lang,
             c.{{QbPublicationCard.introLead}}) AS introLead,
    vw.{{QbVideoView.viewedAt}}            AS viewedAt,
    -- Q98b: the cover of the language shown, else the card's.
    coalesce(CASE dl.lang WHEN 'ja' THEN c.{{QbPublicationCard.coverJa}} WHEN 'zh' THEN c.{{QbPublicationCard.coverZh}}
        WHEN 'en' THEN c.{{QbPublicationCard.coverEn}} END, c.{{QbPublicationCard.cover}}) AS cover,
    -- Q75: whether the card's video must be watched before starting (the App disables the start until then), and
    -- how long it is as the sponsor gave it.
    c.{{QbPublicationCard.watchRequired}}  AS watchRequired,
    CASE WHEN cv.t IS NULL THEN c.{{QbPublicationCard.videoDurationSec}}
         ELSE CAST(cv.t ->> 'videoDurationSec' AS numeric) END AS videoDurationSec,
    -- F-S12: the card's video, which leads the start page when it is the shared video the publication picked (no
    -- material of the version): the page plays what the home's card played.
    coalesce(cv.t ->> 'video', c.{{QbPublicationCard.video}}) AS video,
    -- Whether that video is the shared one (PublicationEditing.cardVideo: a video to watch keeps the card's). Only then
    -- is it no material: else it is a material's, the language shown's own when it has one (cv below, as the home's
    -- card), and the page leads with it once (qb/view/Materials.tsx leadVideo).
    (c.{{QbPublicationCard.sharedVideoId}} IS NOT NULL AND c.{{QbPublicationCard.watchRequired}} IS NOT TRUE)
                                           AS videoShared,
    -- F-S8: what of the card a taker can block, and the caller's blocks covering it (the view holds their own only), as
    -- a JSON array of {blockId, kind}, none when not blocked: the page then says "you blocked this" with a way to
    -- unblock each, and the start is not offered. The condition of qb.app.feed (block.BlockRules.blocks; BlockIT).
    c.{{QbPublicationCard.quizId}}         AS quizId,
    c.{{QbPublicationCard.videoProviderId}} AS videoProviderId,
    (SELECT CASE WHEN vp.{{QbSponsor.companyUntranslated}} IS TRUE THEN vp.{{QbSponsor.company}}
             ELSE qb_text(CAST(vp.{{QbSponsor.companyTranslations}} AS jsonb), 'company', CAST(:__language AS text),
                 vp.{{QbSponsor.company}}) END FROM {{QbSponsor}} vp
     WHERE vp.{{QbSponsor.userId}} = c.{{QbPublicationCard.videoProviderId}}) AS videoProviderName,
    -- F-S13: whether its video is another's shared video: a horizontal one's exposure counts on this page
    -- (exposure.ExposureRules.othersVideo; qb.app.feed the same).
    (c.{{QbPublicationCard.sharedVideoId}} IS NOT NULL AND c.{{QbPublicationCard.videoProviderId}} IS NOT NULL
     AND c.{{QbPublicationCard.videoProviderId}} <> c.{{QbPublicationCard.publisherId}}
     AND c.{{QbPublicationCard.watchRequired}} IS NOT TRUE) AS exposed,
    CASE WHEN cv.t IS NULL THEN c.{{QbPublicationCard.videoVertical}}
         ELSE CAST(cv.t ->> 'videoVertical' AS boolean) END AS videoVertical,
    (SELECT CAST(jsonb_agg(jsonb_build_object('blockId', bl.{{QbBlock.blockId}}, 'kind', bl.{{QbBlock.kind}})
                           ORDER BY array_position(ARRAY['PUBLICATION', 'QUIZ', 'SPONSOR', 'PROVIDER'],
                                                   CAST(bl.{{QbBlock.kind}} AS text))) AS text)
     FROM {{QbBlock}} bl
     WHERE ((bl.{{QbBlock.kind}} = 'PUBLICATION'
             AND bl.{{QbBlock.objectId}} = CAST(c.{{QbPublicationCard.publicationId}} AS text))
         OR (bl.{{QbBlock.kind}} = 'QUIZ' AND bl.{{QbBlock.objectId}} = c.{{QbPublicationCard.quizId}})
         OR (bl.{{QbBlock.kind}} = 'SPONSOR' AND bl.{{QbBlock.objectId}} = c.{{QbPublicationCard.publisherId}})
         OR (bl.{{QbBlock.kind}} = 'PROVIDER'
             AND bl.{{QbBlock.objectId}} = c.{{QbPublicationCard.videoProviderId}}))) AS blocks,
    c.{{QbPublicationCard.kind}}           AS kind,
    c.{{QbPublicationCard.language}}       AS language,
    coalesce(c.{{QbPublicationCard.languages}}, c.{{QbPublicationCard.language}}) AS languages,
    dl.lang                                AS displayLanguage,
    qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'referralDescription', dl.lang, NULL) AS referralDescription,
    coalesce(CAST(v.{{QbQuizVersion.content}} AS jsonb) -> 'translations' -> dl.lang -> 'texts' ->> 'intro',
             CAST(v.{{QbQuizVersion.content}} AS jsonb) ->> 'intro') AS intro,
    (SELECT CAST(coalesce(jsonb_agg(coalesce(
                (SELECT own || jsonb_build_object('language', dl.lang) || CASE WHEN bm ? 'watchToAnswer'
                     THEN jsonb_build_object('watchToAnswer', bm -> 'watchToAnswer') ELSE '{}'::jsonb END
                     -- Q75: the duration is the base's too.
                     || CASE WHEN bm ? 'durationSec' THEN jsonb_build_object('durationSec', bm -> 'durationSec')
                        ELSE '{}'::jsonb END
                 FROM jsonb_array_elements(CAST(v.{{QbQuizVersion.content}} AS jsonb) -> 'translations' -> dl.lang
                                           -> 'materials') own
                 WHERE own -> 'no' = bm -> 'no'), bm) ORDER BY CAST(bm ->> 'no' AS integer)), '[]'::jsonb) AS text)
     FROM jsonb_array_elements(CAST(v.{{QbQuizVersion.content}} AS jsonb) -> 'materials') bm) AS materials,
    c.{{QbPublicationCard.status}}         AS status,
    c.{{QbPublicationCard.startAt}}        AS startAt,
    c.{{QbPublicationCard.endAt}}          AS endAt,
    c.{{QbPublicationCard.timeLimitSec}}   AS timeLimitSec,
    c.{{QbPublicationCard.questionCount}}  AS questionCount,
    c.{{QbPublicationCard.pickCount}}      AS pickCount,
    c.{{QbPublicationCard.entryFee}}       AS entryFee,
    c.{{QbPublicationCard.fullScore}}      AS fullScore,
    c.{{QbPublicationCard.passScore}}      AS passScore,
    c.{{QbPublicationCard.maxReward}}      AS maxReward,
    c.{{QbPublicationCard.rewardMethod}}   AS rewardMethod,
    qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'redeemDescription', dl.lang,
             c.{{QbPublicationCard.redeemDescription}}) AS redeemDescription,
    -- Q123e: the prize's name, in the language shown (none on cards from before it: the page takes the description's).
    qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'prizeName', dl.lang,
             c.{{QbPublicationCard.prizeName}}) AS prizeName,
    -- P25 (board ②): the series and issue under the sponsor's name, "一叶一山 · 第 3 期" (none: the slogan).
    -- In the language shown, else as the Sponsor wrote it (2026-12-16).
    qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'series', dl.lang,
             c.{{QbPublicationCard.series}}) AS series,
    c.{{QbPublicationCard.issueNo}}        AS issueNo,
    c.{{QbPublicationCard.digitalDelivery}} AS digitalDelivery,
    qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'digitalDescription', dl.lang,
             c.{{QbPublicationCard.digitalDescription}}) AS digitalDescription,
    c.{{QbPublicationCard.audience}}       AS audience,
    (inv.{{QbInvitation.invitationId}} IS NOT NULL) AS invited,
    sp.{{QbSponsor.contactName}}           AS sponsorName,
    -- The company's name in the interface language, else as written (three languages, package 2; S33i).
    CASE WHEN sp.{{QbSponsor.companyUntranslated}} IS TRUE THEN sp.{{QbSponsor.company}}
         ELSE qb_text(CAST(sp.{{QbSponsor.companyTranslations}} AS jsonb), 'company', CAST(:__language AS text),
             sp.{{QbSponsor.company}}) END AS sponsorCompany,
    -- Q89b-1: another sponsor's benefit is collected at its provider's place.
    (SELECT CASE WHEN fs.{{QbSponsor.companyUntranslated}} IS TRUE THEN fs.{{QbSponsor.company}}
                 ELSE qb_text(CAST(fs.{{QbSponsor.companyTranslations}} AS jsonb), 'company', CAST(:__language AS text),
                     fs.{{QbSponsor.company}}) END FROM {{QbSponsor}} fs
     WHERE fs.{{QbSponsor.userId}} = c.{{QbPublicationCard.fulfillerId}}) AS fulfillerCompany,
    -- Q73c: the sponsor's introduction in the interface language when translated, else as written (package 3: the
    -- Sponsor's own text, not the card's, so not the card's language shown).
    qb_text(CAST(sp.{{QbSponsor.introTranslations}} AS jsonb), 'intro', CAST(:__language AS text),
        sp.{{QbSponsor.intro}})            AS sponsorIntro,
    sp.{{QbSponsor.avatar}}                AS sponsorAvatar,
    -- Q60a: the sponsor's published page, which the sponsor's name links to; none while it is not published.
    sp_page.{{QbSponsorPage.handle}}       AS sponsorHandle,
    -- 2026-11-28: the page's headline (the sponsor's slogan) under the sponsor's name, in the interface language when
    -- translated, else as written (package 3); none while the page is not published.
    qb_text(CAST(sp_page.{{QbSponsorPage.translations}} AS jsonb), 'headline', CAST(:__language AS text),
        sp_page.{{QbSponsorPage.headline}}) AS sponsorHeadline,
    c.{{QbPublicationCard.sponsorCountry}} AS sponsorCountry,
    n.{{QbPublicationCounter.completions}} AS completions,
    -- 2026-12-15 (one-source audit §2.1): 「N 人合格」 is the Takers who passed it (one attempt each, a retake
    -- replaces the fail), the one number every page shows; completions stay for the places and the budget.
    n.{{QbPublicationCounter.passes}}      AS passes,
    coalesce(st.{{QbPublicationStats.last1h}}, 0)  AS last1h,
    coalesce(st.{{QbPublicationStats.last24h}}, 0) AS last24h,
    coalesce(st.{{QbPublicationStats.last7d}}, 0)  AS last7d,
    coalesce(st.{{QbPublicationStats.last30d}}, 0) AS last30d,
    sr.{{QbStatsRun.refreshedAt}}          AS statsAt,
    (c.{{QbPublicationCard.status}} = 'LIVE'
     AND c.{{QbPublicationCard.startAt}} <= :at AND :at < c.{{QbPublicationCard.endAt}}
     AND CASE WHEN c.{{QbPublicationCard.audience}} = 'INVITED' THEN inv.{{QbInvitation.invitationId}} IS NOT NULL
         ELSE string_to_array(c.{{QbPublicationCard.regions}}, ',') && string_to_array(coalesce(
         (SELECT co.{{QbCountry.regions}} FROM {{QbCountry}} co WHERE co.{{QbCountry.code}} = CAST(:country AS text)),
         'GLOBAL'), ',') END) AS shown,
    (c.{{QbPublicationCard.budgetCap}} IS NULL
     OR n.{{QbPublicationCounter.spent}} + s.{{QbPublicationStartCounter.reservedTotal}}
        - n.{{QbPublicationCounter.released}} + c.{{QbPublicationCard.maxReward}} <= c.{{QbPublicationCard.budgetCap}})
    AND (c.{{QbPublicationCard.maxWinners}} IS NULL
         OR n.{{QbPublicationCounter.winners}} + s.{{QbPublicationStartCounter.starts}}
            - n.{{QbPublicationCounter.completions}} < c.{{QbPublicationCard.maxWinners}})
    AND (c.{{QbPublicationCard.rewardMethod}} <> 'PLATFORM'
         OR (coalesce(w.{{QbWallet.pendingCount}}, 0) = 0
             AND coalesce(w.{{QbWallet.balance}} - w.{{QbWallet.held}}, 0) >= c.{{QbPublicationCard.maxReward}}))
    AND own.{{QbPublicationOwner.publicationId}} IS NULL AS startable,
    -- Q47: an invited publication takes its list; a public one the caller's profile meeting its conditions.
    (c.{{QbPublicationCard.audience}} = 'INVITED' OR NOT EXISTS (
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
                            BETWEEN pc.{{QbPublicationCriterion.minValue}} AND pc.{{QbPublicationCriterion.maxValue}})))))) AS matched,
    -- F-S2b1: bound to a knowledge graph's node, the caller has lit now every node it wants lit before answering, and
    -- the node is in effect (tree.TreeLights and play.TreeGate are the definition; qb.app.feed and
    -- qb.system.audience-count write the same; TreeLightsIT compares). The view holds the caller's own records only.
    c.{{QbPublicationCard.treeId}} AS treeId,
    c.{{QbPublicationCard.treeNodeId}} AS treeNodeId,
    (c.{{QbPublicationCard.treeNodeId}} IS NULL OR EXISTS (
         SELECT 1 FROM {{QbTreeNode}} tn
         WHERE tn.{{QbTreeNode.treeId}} = c.{{QbPublicationCard.treeId}}
           AND tn.{{QbTreeNode.nodeId}} = c.{{QbPublicationCard.treeNodeId}}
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
                                     WHERE ar.{{QbAchievementAwardRevocation.awardId}} = CAST(aw.{{QbAchievementAward.awardId}} AS text)))))) AS nodeUnlocked,
    -- F-S2d: a publication bound to a node whose prerequisites (the nodes to be lit before answering) the caller has
    -- not all lit is as if it did not exist, unless they have an attempt of it (tree.TreeLights#visible; qb.app.feed,
    -- qb.app.publication-tiers and qb.app.inbox write the same; TreeLightsIT compares). In effect or not.
    (c.{{QbPublicationCard.treeNodeId}} IS NULL OR m.{{QbAttempt.attemptId}} IS NOT NULL OR NOT EXISTS (
         SELECT 1 FROM {{QbTreeNode}} tn
         WHERE tn.{{QbTreeNode.treeId}} = c.{{QbPublicationCard.treeId}}
           AND tn.{{QbTreeNode.nodeId}} = c.{{QbPublicationCard.treeNodeId}}
           AND EXISTS (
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
                                     WHERE ar.{{QbAchievementAwardRevocation.awardId}} = CAST(aw.{{QbAchievementAward.awardId}} AS text)))))) AS visible,
    -- F-S2d: the node's name in the version in effect, and whether the caller has lit it (one of the three states the
    -- page shows: a publication they see has its prerequisites lit, so the node is lit or open to be lit).
    -- Package 3: names in the interface language, else as the graph's owner wrote them (ta.lang).
    (SELECT qb_text(CAST(nd.{{QbTreeNodeDef.name}} AS jsonb), CAST(:__language AS text), ta.lang) FROM {{QbTree}} t
     JOIN {{QbTreeNodeDef}} nd ON nd.{{QbTreeNodeDef.versionId}} = t.{{QbTree.currentVersionId}}
     WHERE CAST(t.{{QbTree.treeId}} AS text) = c.{{QbPublicationCard.treeId}}
       AND nd.{{QbTreeNodeDef.nodeId}} = c.{{QbPublicationCard.treeNodeId}}) AS nodeName,
    (c.{{QbPublicationCard.treeNodeId}} IS NOT NULL AND EXISTS (
         SELECT 1 FROM {{QbTreeLit}} tl
         WHERE tl.{{QbTreeLit.treeId}} = c.{{QbPublicationCard.treeId}} AND tl.{{QbTreeLit.nodeId}} = c.{{QbPublicationCard.treeNodeId}}
           AND NOT EXISTS (SELECT 1 FROM {{QbTreeLitRevocation}} tr
                           WHERE tr.{{QbTreeLitRevocation.litId}} = CAST(tl.{{QbTreeLit.litId}} AS text)))) AS nodeLit,
    -- Q121b (board ②): the graph of the bound node in effect, by language, its nodes in effect and how many of them
    -- the caller has lit (a lit record with no revocation, by graph and node: tree.TreeLights).
    (SELECT qb_text(CAST(tv.{{QbTreeVersion.name}} AS jsonb), CAST(:__language AS text), ta.lang) FROM {{QbTree}} t
     JOIN {{QbTreeVersion}} tv ON tv.{{QbTreeVersion.versionId}} = t.{{QbTree.currentVersionId}}
     WHERE CAST(t.{{QbTree.treeId}} AS text) = c.{{QbPublicationCard.treeId}}) AS treeName,
    (SELECT count(*) FROM {{QbTreeNode}} tn
     WHERE tn.{{QbTreeNode.treeId}} = c.{{QbPublicationCard.treeId}} AND tn.{{QbTreeNode.active}}) AS nodesInTree,
    (SELECT count(*) FROM {{QbTreeNode}} tn
     WHERE tn.{{QbTreeNode.treeId}} = c.{{QbPublicationCard.treeId}} AND tn.{{QbTreeNode.active}}
       AND EXISTS (SELECT 1 FROM {{QbTreeLit}} tl
                   WHERE tl.{{QbTreeLit.treeId}} = tn.{{QbTreeNode.treeId}} AND tl.{{QbTreeLit.nodeId}} = tn.{{QbTreeNode.nodeId}}
                     AND NOT EXISTS (SELECT 1 FROM {{QbTreeLitRevocation}} tr
                                     WHERE tr.{{QbTreeLitRevocation.litId}} = CAST(tl.{{QbTreeLit.litId}} AS text)))) AS litInTree,
    -- Q123a (boards ㊹b ㉕b ㊹c ㉕c): who owns the bound node's graph (PLATFORM: the official entry quizzes, open-ended,
    -- no prize), and the qb.tree.gate.* parameters naming the node (what lighting it opens; qb.app.tree's gates).
    (SELECT t.{{QbTree.ownerKind}} FROM {{QbTree}} t
     WHERE CAST(t.{{QbTree.treeId}} AS text) = c.{{QbPublicationCard.treeId}}) AS treeOwnerKind,
    (SELECT string_agg(p.{{SysParam.paramKey}}, ',' ORDER BY p.{{SysParam.paramKey}}) FROM {{SysParam}} p
     WHERE p.{{SysParam.paramKey}} LIKE 'qb.tree.gate.%'
       -- Q124: no longer a node (the gate quiz replaced it); a value left in an installation marks nothing.
       AND p.{{SysParam.paramKey}} <> 'qb.tree.gate.sponsor-apply-node'
       AND CAST(p.{{SysParam.value}} AS text) = c.{{QbPublicationCard.treeId}} || '/' || c.{{QbPublicationCard.treeNodeId}}) AS nodeGates,
    -- Q121b: the achievement lighting the bound node grants (Q118a2), its name by language and who issues it (the
    -- owner's company, an approved onboarding's); the page asks qb.app.achievement-holders how many hold it.
    ach.achievement_id                     AS achievementId,
    qb_text(CAST(ach.name AS jsonb), CAST(:__language AS text), ach.owner_language) AS achievementName,
    (SELECT CASE WHEN ai.{{QbSponsor.companyUntranslated}} IS TRUE THEN ai.{{QbSponsor.company}}
                 ELSE qb_text(CAST(ai.{{QbSponsor.companyTranslations}} AS jsonb), 'company', CAST(:__language AS text),
                     ai.{{QbSponsor.company}}) END FROM {{QbSponsor}} ai
     WHERE ai.{{QbSponsor.userId}} = ach.owner_id
       AND ai.{{QbSponsor.reviewStatus}} = 'APPROVED') AS achievementIssuer,
    -- v277 (㊹b ㊹c): the issuer's picture beside its name, from the same row as the name, the official Sponsor's as any.
    (SELECT ai.{{QbSponsor.avatar}} FROM {{QbSponsor}} ai
     WHERE ai.{{QbSponsor.userId}} = ach.owner_id
       AND ai.{{QbSponsor.reviewStatus}} = 'APPROVED') AS achievementIssuerAvatar,
    -- Q121b: how many won a prize, and the most that may ("12 got it · 38 left"; none without a limit).
    n.{{QbPublicationCounter.winners}}     AS winners,
    c.{{QbPublicationCard.maxWinners}}     AS maxWinners,
    -- Q121b: the points of every question when they are all the same (a scored quiz), else none; whether the
    -- questions come in a shuffled order (a snapshot without "questionOrder":"fixed" is shuffled, a survey never).
    (SELECT CASE WHEN count(DISTINCT q ->> 'points') = 1 THEN min(CAST(q ->> 'points' AS integer)) END
     FROM jsonb_array_elements(CAST(v.{{QbQuizVersion.content}} AS jsonb) -> 'questions') q
     WHERE coalesce(CAST(v.{{QbQuizVersion.content}} AS jsonb) ->> 'kind', '') <> 'SURVEY') AS pointsEach,
    (coalesce(CAST(v.{{QbQuizVersion.content}} AS jsonb) ->> 'questionOrder', '') <> 'fixed'
     AND coalesce(CAST(v.{{QbQuizVersion.content}} AS jsonb) ->> 'kind', '') <> 'SURVEY'
     AND v.{{QbQuizVersion.versionId}} IS NOT NULL) AS shuffleQuestions,
    -- Q70: "referrals welcome" as frozen on the card, and the caller's own referral to it, if a friend referred them
    -- (the view holds the caller's as referee only; the places left come with the referrer's link).
    c.{{QbPublicationCard.referral}}       AS referral,
    mr.{{QbReferral.status}}               AS myReferralStatus,
    mr.{{QbReferral.expiresAt}}            AS myReferralExpiresAt,
    m.{{QbAttempt.attemptId}}              AS myAttemptId,
    m.{{QbAttempt.status}}                 AS myStatus,
    m.{{QbAttempt.deadline}}               AS myDeadline,
    -- Q126: the caller's attempt is a fail that may be retaken (it has a round, play.Retakes): another round may
    -- start ("再挑战"), so the page can start again although an attempt exists.
    coalesce(m.{{QbAttempt.round}} IS NOT NULL AND m.{{QbAttempt.status}} <> 'IN_PROGRESS'
             AND m.{{QbAttempt.passed}} IS NOT TRUE, false) AS myRetakeable,
    -- Q126: whether a fail of the publication may be tried again at all (the page's 机会 row): play.Retakes.retakeable's
    -- rule, one definition (OfficialRetakeIT compares the two): the gate quiz of becoming a Sponsor, or the official
    -- Sponsor's knowledge quiz with no reward of any kind.
    (CAST(c.{{QbPublicationCard.publicationId}} AS text) = (SELECT lower(trim(CAST(bp.{{SysParam.value}} AS text)))
         FROM {{SysParam}} bp WHERE bp.{{SysParam.paramKey}} = 'qb.become-sponsor.publication')
     OR (c.{{QbPublicationCard.publisherKind}} = 'SPONSOR'
         AND lower(c.{{QbPublicationCard.publisherId}}) = (SELECT o.o_owner FROM official o)
         AND c.{{QbPublicationCard.maxReward}} = 0
         AND coalesce(c.{{QbPublicationCard.rewardMethod}}, 'PLATFORM') = 'PLATFORM'
         AND coalesce(c.{{QbPublicationCard.entryFee}}, 0) = 0
         AND coalesce(trim(c.{{QbPublicationCard.referral}}), '') = ''
         AND c.{{QbPublicationCard.kind}} = 'QUIZ'
         AND c.{{QbPublicationCard.forSponsors}} IS NOT TRUE)) IS TRUE AS retakes,
    -- F-S11: from mainland China (the page passes what the platform's clientRegion() said; the start checks the address
    -- itself), a publication whose card has a foreign video, or none recorded yet, is not for the caller unless an exception
    -- of headquarters is in force (the public dataset holds those not revoked; region.RegionRules is the one definition).
    (CAST(:mainlandChina AS boolean) IS TRUE AND coalesce(c.{{QbPublicationCard.foreignVideo}}, true)
         AND NOT EXISTS (
             SELECT 1 FROM {{QbRegionException}} rx
             WHERE (rx.{{QbRegionException.expiresOn}} IS NULL
                    OR rx.{{QbRegionException.expiresOn}} >= CAST(CAST(:at AS timestamptz) AT TIME ZONE 'UTC' AS date))
               AND ((rx.{{QbRegionException.kind}} = 'PUBLICATION'
                     AND rx.{{QbRegionException.publicationId}} = CAST(c.{{QbPublicationCard.publicationId}} AS text))
                    OR (rx.{{QbRegionException.kind}} = 'SPONSOR'
                        AND rx.{{QbRegionException.sponsorId}} = c.{{QbPublicationCard.publisherId}})))) AS regionBlocked,
    -- IP-REGION: a publication limited to some regions, from an address in a country outside its regions or unknown
    -- (region.AddressRegions is the one definition; the start checks the address itself).
    (NOT ('GLOBAL' = ANY (string_to_array(c.{{QbPublicationCard.regions}}, ','))) AND CAST(:addressCountry AS text) IS NOT NULL
         AND NOT EXISTS (SELECT 1 FROM {{QbCountry}} ac
                         WHERE ac.{{QbCountry.code}} = CAST(:addressCountry AS text)
                           AND string_to_array(ac.{{QbCountry.regions}}, ',')
                               && string_to_array(c.{{QbPublicationCard.regions}}, ','))) AS addressBlocked
FROM {{QbPublicationCard}} c
JOIN {{QbPublicationCounter}} n ON n.{{QbPublicationCounter.publicationId}} = c.{{QbPublicationCard.publicationId}}
JOIN {{QbPublicationStartCounter}} s
    ON s.{{QbPublicationStartCounter.publicationId}} = c.{{QbPublicationCard.publicationId}}
-- Q127: a video publication has no version.
LEFT JOIN {{QbQuizVersion}} v ON v.{{QbQuizVersion.versionId}} = c.{{QbPublicationCard.versionId}}
LEFT JOIN {{QbVideoView}} vw ON vw.{{QbVideoView.publicationId}} = CAST(c.{{QbPublicationCard.publicationId}} AS text)
LEFT JOIN {{QbPublicationStats}} st ON st.{{QbPublicationStats.publicationId}} = c.{{QbPublicationCard.publicationId}}
LEFT JOIN {{QbStatsRun}} sr ON sr.{{QbStatsRun.job}} = 'qb.publication-stats'
LEFT JOIN {{QbWallet}} w ON w.{{QbWallet.ownerId}} = c.{{QbPublicationCard.publisherId}}
    AND w.{{QbWallet.kind}} = 'SPONSOR'
LEFT JOIN {{QbSponsor}} sp ON sp.{{QbSponsor.userId}} = c.{{QbPublicationCard.publisherId}}
    AND sp.{{QbSponsor.reviewStatus}} = 'APPROVED'
LEFT JOIN {{QbSponsorPage}} sp_page ON sp_page.{{QbSponsorPage.userId}} = sp.{{QbSponsor.userId}}
LEFT JOIN {{QbAttempt}} m ON m.{{QbAttempt.publicationId}} = c.{{QbPublicationCard.publicationId}}
-- The language shown (2026-12-14, one rule): the caller's attempt's while it is in progress (it is answered in the
-- language it started in), else the caller's interface language (:__language, 17zz61) when the card offers it, else
-- its main language (the one its Sponsor leads with, offered and answerable). :languages is accepted from clients
-- still sending it, and not read.
CROSS JOIN LATERAL (
    SELECT coalesce(CASE WHEN m.{{QbAttempt.status}} = 'IN_PROGRESS' THEN m.{{QbAttempt.language}} END,
        CASE WHEN CAST(:__language AS text)
                    = ANY(string_to_array(coalesce(c.{{QbPublicationCard.languages}}, c.{{QbPublicationCard.language}}), ','))
             THEN CAST(:__language AS text) END,
        c.{{QbPublicationCard.language}},
        CASE WHEN CAST(:languages AS text) IS NULL THEN NULL END) AS lang) dl
-- 2026-12-16: the card's video in the language shown when its translated materials give another
-- (publishing.PublicationLanguages.CARD_VIDEO, frozen with the card), else the card's own: the home's card, the shorts and
-- the start page play the same video in the same language.
CROSS JOIN LATERAL (
    SELECT CASE WHEN CAST(c.{{QbPublicationCard.translations}} AS jsonb) -> dl.lang ? 'video'
                THEN CAST(c.{{QbPublicationCard.translations}} AS jsonb) -> dl.lang END AS t) cv
LEFT JOIN {{QbReferral}} mr ON mr.{{QbReferral.publicationId}} = CAST(c.{{QbPublicationCard.publicationId}} AS text)
LEFT JOIN {{QbPublicationOwner}} own
    ON own.{{QbPublicationOwner.publicationId}} = c.{{QbPublicationCard.publicationId}}
LEFT JOIN {{QbInvitation}} inv ON inv.{{QbInvitation.publicationId}} = c.{{QbPublicationCard.publicationId}}
-- Package 3: the language the bound node's graph is written in: a Sponsor's (their main language, else their page's);
-- the platform's own texts are Chinese (content.QbTexts.PLATFORM_ORIGINAL), as are an operator's copies of them.
LEFT JOIN LATERAL (
    SELECT CASE WHEN tt.{{QbTree.ownerKind}} = 'SPONSOR'
                THEN (SELECT coalesce(ts.{{QbSponsor.language}}, (SELECT tp.{{QbSponsorPage.language}} FROM {{QbSponsorPage}} tp
                                                                   WHERE tp.{{QbSponsorPage.userId}} = ts.{{QbSponsor.userId}}))
                      FROM {{QbSponsor}} ts WHERE ts.{{QbSponsor.userId}} = tt.{{QbTree.ownerId}})
                ELSE 'zh' END AS lang
    FROM {{QbTree}} tt WHERE CAST(tt.{{QbTree.treeId}} AS text) = c.{{QbPublicationCard.treeId}}) ta ON true
-- Q121b: the achievement of the bound node in the version in effect.
LEFT JOIN LATERAL (
    SELECT ad.{{QbTreeNodeDef.achievementId}} AS achievement_id, a.{{QbAchievement.name}} AS name,
           a.{{QbAchievement.ownerId}} AS owner_id,
           -- The language its owner (a Sponsor) writes in: their main one, else their page's (package 3).
           (SELECT coalesce(ao.{{QbSponsor.language}}, (SELECT ap.{{QbSponsorPage.language}} FROM {{QbSponsorPage}} ap
                                                         WHERE ap.{{QbSponsorPage.userId}} = ao.{{QbSponsor.userId}}))
            FROM {{QbSponsor}} ao WHERE ao.{{QbSponsor.userId}} = a.{{QbAchievement.ownerId}}) AS owner_language
    FROM {{QbTree}} at
    JOIN {{QbTreeNodeDef}} ad ON ad.{{QbTreeNodeDef.versionId}} = at.{{QbTree.currentVersionId}}
    JOIN {{QbAchievement}} a ON CAST(a.{{QbAchievement.achievementId}} AS text) = ad.{{QbTreeNodeDef.achievementId}}
    WHERE CAST(at.{{QbTree.treeId}} AS text) = c.{{QbPublicationCard.treeId}}
      AND ad.{{QbTreeNodeDef.nodeId}} = c.{{QbPublicationCard.treeNodeId}}) ach ON true
WHERE c.{{QbPublicationCard.publicationId}} = :publicationId
  -- S0 (D-S0-4): a shop's publication (S2) is not a page of the App.
  AND c.{{QbPublicationCard.publisherKind}} = 'SPONSOR'
  -- F-S4a: a challenge is answered by the operator's Sponsors in the Sponsor app, never by Takers.
  AND NOT c.{{QbPublicationCard.forSponsors}}
  AND (v.{{QbQuizVersion.versionId}} IS NOT NULL OR c.{{QbPublicationCard.kind}} = 'VIDEO')
) d
WHERE (d.shown OR d.myAttemptId IS NOT NULL OR d.viewedAt IS NOT NULL) AND d.visible
