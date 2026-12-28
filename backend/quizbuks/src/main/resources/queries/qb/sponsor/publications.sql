/*---
id: qb.sponsor.publications
description: "The sponsor's own publications (M-34) with their quiz, state, regions and counts; searched by name or the quiz's title. Q119p (S10): the prize's name, the knowledge-graph node it is bound to (graph and node names), P30 the tier levels its audience names (S10 「高级茶客专享」) and, for a node of the caller's own graph, how many have answered and not lit it (the daily count, none under the minimum group)"
entities: [QbPublication, QbQuizVersion, QbPublicationCounter, QbPublicationStartCounter, QbWallet, QbAttempt, QbPublicationCard, QbExposure, SysParam, QbTree, QbTreeVersion, QbTreeNodeDef, QbTreeNodeCount, QbPublicationCriterion, QbRewardTier, QbSponsor, QbSponsorPage, QbVideoView, QbQuiz]
datasets:
  QbAttempt: urn:jabiz:dataset:default:QbAttempt
  QbPublication: urn:jabiz:dataset:sponsor:QbPublication
  QbQuizVersion: urn:jabiz:dataset:default:QbQuizVersion
  QbPublicationCounter: urn:jabiz:dataset:default:QbPublicationCounter
  QbPublicationStartCounter: urn:jabiz:dataset:default:QbPublicationStartCounter
  QbWallet: urn:jabiz:dataset:default:QbWallet
  QbPublicationCard: urn:jabiz:dataset:sponsor:QbPublicationCard
  QbExposure: urn:jabiz:dataset:default:QbExposure
  QbVideoView: urn:jabiz:dataset:default:QbVideoView
  SysParam: urn:jabiz:dataset:now:SysParam
  QbTree: urn:jabiz:dataset:default:QbTree
  QbTreeVersion: urn:jabiz:dataset:default:QbTreeVersion
  QbTreeNodeDef: urn:jabiz:dataset:default:QbTreeNodeDef
  QbTreeNodeCount: urn:jabiz:dataset:default:QbTreeNodeCount
  QbPublicationCriterion: urn:jabiz:dataset:default:QbPublicationCriterion
  QbRewardTier: urn:jabiz:dataset:sponsor:QbRewardTier
  QbSponsor: urn:jabiz:dataset:default:QbSponsor
  QbSponsorPage: urn:jabiz:dataset:public:QbSponsorPage
  QbQuiz: urn:jabiz:dataset:default:QbQuiz
params:
  q: { kind: { type: text, maxLength: 100 }, description: "Only publications whose name or quiz title contains this text" }
  exposureLow: { kind: { type: bool }, description: "When true, only the running publications that bought exposures and have few left (the home's to-do item exposureLow counts the same)" }
results:
  publicationId: { from: QbPublication.publicationId }
  name:          { from: QbPublication.name }
  series:        { from: QbPublication.series }
  issueNo:       { from: QbPublication.issueNo }
  quizTitle:     { from: QbQuizVersion.title }
  cover:         { kind: { type: text, maxLength: 36 } }
  versionLabel:  { from: QbPublication.versionLabel }
  status:        { from: QbPublication.status }
  rewardMethod:  { from: QbPublication.rewardMethod }
  audience:      { from: QbPublication.audience }
  placement:     { kind: { type: text, maxLength: 10 } }
  regions:       { from: QbPublication.regions }
  starts:        { from: QbPublicationStartCounter.starts }
  completions:       { from: QbPublicationCounter.completions }
  passes:            { from: QbPublicationCounter.passes }
  winners:       { from: QbPublicationCounter.winners }
  maxWinners:    { from: QbPublication.maxWinners }
  rewardValue:   { from: QbPublication.maxReward }
  minReward:     { from: QbRewardTier.reward }
  prizeName:     { from: QbPublication.prizeName }
  treeName:      { kind: { type: text } }
  nodeName:      { kind: { type: text } }
  treeOriginal:  { kind: { type: text, maxLength: 10 } }
  waiting:       { kind: { type: numeric, precision: 9, scale: 0 } }
  tiers:         { kind: { type: text } }
  spent:         { from: QbPublicationCounter.spent }
  entryFees:     { kind: { type: monetary, currency: JPY, scale: 0 } }
  fundsShort:        { kind: { type: bool } }
  pendingCount:      { from: QbWallet.pendingCount }
  pendingAmount:     { from: QbWallet.pendingAmount }
  budgetCap:     { from: QbPublication.budgetCap }
  maxSpend:      { from: QbPublication.maxSpend }
  startAt:       { from: QbPublication.startAt }
  endAt:         { from: QbPublication.endAt }
  rejectReason:  { from: QbPublication.rejectReason }
  rejectCode:    { from: QbPublication.rejectCode }
  editedAt:      { from: QbPublication.editedAt }
  submittedAt:   { from: QbPublication.submittedAt }
  kind:          { kind: { type: text, maxLength: 10 } }
  viewsPlanned:  { from: QbPublication.viewsPlanned }
  views:         { kind: { type: numeric, precision: 12, scale: 0 } }
  video:         { from: QbPublication.video }
  videoDurationSec: { from: QbPublication.videoDurationSec }
  videoVertical: { from: QbPublication.videoVertical }
  openEnded:     { kind: { type: bool } }
  endedAt:       { from: QbPublication.endedAt }
list:
  filters: [status, startAt, fundsShort, publicationId, kind]
  sorts:   [editedAt, startAt, endAt, name]
  defaultSort: { field: editedAt, asc: false }
  key: [publicationId]
permissions: [qb.publication.write]
---*/
-- The quiz's title as the version keeps it (a draft may have no version yet); counts are those of a publication that
-- went on, 0 before; the starts from the counters' starts' side and the rest from the completions' side, in this one
-- statement (Q10a4). The text is found as written: strpos takes it literally, so % _ and \ match themselves.
SELECT
    p.{{QbPublication.publicationId}}       AS publicationId,
    p.{{QbPublication.name}}                AS name,
    -- P25 (S10-S12, S33): its series and issue, "… · 第 4 期" (a draft's as saved).
    p.{{QbPublication.series}}              AS series,
    p.{{QbPublication.issueNo}}             AS issueNo,
    v.{{QbQuizVersion.title}}               AS quizTitle,
    -- Q34b: the card of the list shows the quiz's cover as the version's snapshot keeps it (a draft without a version
    -- has none); json, not jsonb: only parsed, never built, for each row read. Q64: the publication's own cover first.
    coalesce(CAST(p.{{QbPublication.cover}} AS text),
        CAST(CAST(v.{{QbQuizVersion.content}} AS json) ->> 'cover' AS text)) AS cover,
    p.{{QbPublication.versionLabel}}        AS versionLabel,
    p.{{QbPublication.status}}              AS status,
    p.{{QbPublication.rewardMethod}}        AS rewardMethod,
    p.{{QbPublication.audience}}            AS audience,
    -- S11q: 「仅扫码/链接」 and the row's QR code button; none (a row from before) is the feed.
    coalesce(p.{{QbPublication.placement}}, 'FEED') AS placement,
    p.{{QbPublication.regions}}             AS regions,
    coalesce(s.{{QbPublicationStartCounter.starts}}, 0) AS starts,
    coalesce(c.{{QbPublicationCounter.completions}}, 0) AS completions,
    coalesce(c.{{QbPublicationCounter.passes}}, 0) AS passes,
    coalesce(c.{{QbPublicationCounter.winners}}, 0) AS winners,
    p.{{QbPublication.maxWinners}}          AS maxWinners,
    -- S1: what one winner's reward is worth ("值 N 学分" on Today's running rows).
    p.{{QbPublication.maxReward}}           AS rewardValue,
    -- P29 (S7-3): the smallest reward a tier pays (tiers paying nothing left out), so that Today writes 「20–40 学分」
    -- when tiers differ, never one figure for everyone.
    tr.minReward                            AS minReward,
    -- Q119p (S10): "试饮装还剩 38 / 50 份", "绑定茶山「遮阴树与生物多样性」", "23 人在等这一场".
    p.{{QbPublication.prizeName}}           AS prizeName,
    node.treeName                           AS treeName,
    node.nodeName                           AS nodeName,
    -- The three languages: the language the bound map's names were written in, what a name is shown in when it has
    -- none in the interface language (a Sponsor's map: their main language, else their page's; the platform's and an
    -- operator's copy: the platform's, content.QbTexts.PLATFORM_ORIGINAL).
    node.treeOriginal                       AS treeOriginal,
    node.waiting                            AS waiting,
    -- P30 (S10 「高级茶客专享」): the levels its 「是我的哪一层」 condition names, as JSON names by language in their
    -- graph's order (as the graph's current version names them); none without such a condition.
    (SELECT CAST(json_agg(CAST(td.{{QbTreeNodeDef.name}} AS json) ORDER BY td.{{QbTreeNodeDef.seq}}) AS text)
     FROM {{QbPublicationCriterion}} tc
     JOIN {{QbTreeNodeDef}} td ON td.{{QbTreeNodeDef.nodeId}} = tc.{{QbPublicationCriterion.valueCode}}
     JOIN {{QbTree}} tt ON tt.{{QbTree.currentVersionId}} = td.{{QbTreeNodeDef.versionId}}
         AND tt.{{QbTree.ownerKind}} = 'SPONSOR'
         AND CAST(tt.{{QbTree.ownerId}} AS text) = CAST(p.{{QbPublication.publisherId}} AS text)
     WHERE tc.{{QbPublicationCriterion.publicationId}} = p.{{QbPublication.publicationId}}
       AND tc.{{QbPublicationCriterion.criterionKey}} = 'hereTier') AS tiers,
    coalesce(c.{{QbPublicationCounter.spent}}, 0)   AS spent,
    coalesce(ef.ef_total, 0)                        AS entryFees,
    (p.{{QbPublication.status}} = 'FUNDS_SHORT'
     OR (p.{{QbPublication.status}} = 'LIVE' AND p.{{QbPublication.rewardMethod}} = 'PLATFORM'
         -- Only Kudos the platform pays come from the wallet (as the feed's startable): a prize, cash or
         -- an offline redemption is never short of the wallet (2026-12-16, a digital prize was marked short).
         AND (coalesce(w.{{QbWallet.pendingCount}}, 0) > 0
         OR coalesce(w.{{QbWallet.balance}} - w.{{QbWallet.held}}, 0) < p.{{QbPublication.maxReward}}))) AS fundsShort,
    coalesce(w.{{QbWallet.pendingCount}}, 0)  AS pendingCount,
    coalesce(w.{{QbWallet.pendingAmount}}, 0) AS pendingAmount,
    p.{{QbPublication.budgetCap}}           AS budgetCap,
    p.{{QbPublication.maxSpend}}            AS maxSpend,
    p.{{QbPublication.startAt}}             AS startAt,
    p.{{QbPublication.endAt}}               AS endAt,
    p.{{QbPublication.rejectReason}}        AS rejectReason,
    p.{{QbPublication.rejectCode}}          AS rejectCode,
    p.{{QbPublication.editedAt}}            AS editedAt,
    -- Q127 (docs/quizbuks/plans/impl/Q127.md §5.2, boards V3): 「M月D日 提交」 on a row in review; what the row is (a
    -- video publication by its form, else its quiz's kind, which never changes: a quiz or a survey); a video
    -- publication's takers planned and those who watched (one row a taker, through the views' unique index: only for
    -- the video rows), its video, length and shape.
    p.{{QbPublication.submittedAt}}         AS submittedAt,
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
    -- A video publication that gave no end date (qb.sponsor.video-publication tells it the same way): a draft
    -- without one, or, once on, the longest run as its end (366 days from its start), which no row shows as a date.
    -- endedAt: when it did end (all had watched, ended by hand), which may be long before the end it planned.
    (p.{{QbPublication.form}} = 'VIDEO'
     AND (p.{{QbPublication.endAt}} IS NULL
          OR p.{{QbPublication.endAt}} = p.{{QbPublication.startAt}} + interval '366 days')) AS openEnded,
    p.{{QbPublication.endedAt}}             AS endedAt
FROM {{QbPublication}} p
LEFT JOIN {{QbQuizVersion}} v ON v.{{QbQuizVersion.versionId}} = p.{{QbPublication.versionId}}
LEFT JOIN {{QbPublicationCounter}} c ON c.{{QbPublicationCounter.publicationId}} = p.{{QbPublication.publicationId}}
LEFT JOIN {{QbPublicationStartCounter}} s
    ON s.{{QbPublicationStartCounter.publicationId}} = p.{{QbPublication.publicationId}}
LEFT JOIN {{QbWallet}} w ON w.{{QbWallet.ownerId}} = p.{{QbPublication.publisherId}} AND w.{{QbWallet.kind}} = 'SPONSOR'
-- Q88b: the entry fees its takers paid (what the attempts record), a total only: per publication listed (the paying
-- attempts' partial index), not all of them.
LEFT JOIN LATERAL (
    SELECT sum(m.{{QbAttempt.entryFee}}) AS ef_total
    FROM {{QbAttempt}} m
    WHERE m.{{QbAttempt.publicationId}} = p.{{QbPublication.publicationId}} AND m.{{QbAttempt.entryFee}} > 0) ef ON true
LEFT JOIN LATERAL (
    SELECT min(r.{{QbRewardTier.reward}}) AS minReward
    FROM {{QbRewardTier}} r
    WHERE r.{{QbRewardTier.publicationId}} = p.{{QbPublication.publicationId}} AND r.{{QbRewardTier.reward}} > 0) tr ON true
-- Q119p: the node it is bound to as the graph's current version names it; the waiting count (the daily job's people
-- who answered and have not lit, qb.sponsor.tree's answeredUnlit) only for the caller's own graph and only at the
-- minimum group or more (stats.MinGroup), so that it never tells one person's progress.
LEFT JOIN LATERAL (
    SELECT CAST(tv.{{QbTreeVersion.name}} AS text) AS treeName, CAST(d.{{QbTreeNodeDef.name}} AS text) AS nodeName,
           CASE WHEN t.{{QbTree.ownerKind}} = 'SPONSOR' THEN
                    coalesce((SELECT os.{{QbSponsor.language}} FROM {{QbSponsor}} os
                              WHERE os.{{QbSponsor.userId}} = t.{{QbTree.ownerId}}
                              ORDER BY (os.{{QbSponsor.reviewStatus}} = 'APPROVED') DESC LIMIT 1),
                             (SELECT op.{{QbSponsorPage.language}} FROM {{QbSponsorPage}} op
                              WHERE op.{{QbSponsorPage.userId}} = t.{{QbTree.ownerId}}))
                ELSE 'zh' END AS treeOriginal,
           CASE WHEN t.{{QbTree.ownerKind}} = 'SPONSOR'
                     AND CAST(t.{{QbTree.ownerId}} AS text) = CAST(p.{{QbPublication.publisherId}} AS text)
                     AND nc.{{QbTreeNodeCount.answeredUnlit}} >= (
                         SELECT greatest(3, coalesce(max(CASE WHEN m.{{SysParam.value}} ~ '^[0-9]{1,9}$'
                                                              THEN CAST(m.{{SysParam.value}} AS int) END), 5))
                         FROM {{SysParam}} m WHERE m.{{SysParam.paramKey}} = 'qb.stats.min-group')
                THEN nc.{{QbTreeNodeCount.answeredUnlit}} END AS waiting
    FROM {{QbTree}} t
    JOIN {{QbTreeVersion}} tv ON tv.{{QbTreeVersion.versionId}} = t.{{QbTree.currentVersionId}}
    JOIN {{QbTreeNodeDef}} d ON d.{{QbTreeNodeDef.versionId}} = t.{{QbTree.currentVersionId}}
        AND d.{{QbTreeNodeDef.nodeId}} = p.{{QbPublication.treeNodeId}}
    LEFT JOIN {{QbTreeNodeCount}} nc ON nc.{{QbTreeNodeCount.treeId}} = CAST(t.{{QbTree.treeId}} AS text)
        AND nc.{{QbTreeNodeCount.nodeId}} = p.{{QbPublication.treeNodeId}}
    WHERE CAST(t.{{QbTree.treeId}} AS text) = CAST(p.{{QbPublication.treeId}} AS text)
    LIMIT 1) node ON true
WHERE (CAST(:q AS text) IS NULL OR strpos(lower(p.{{QbPublication.name}}), lower(CAST(:q AS text))) > 0
       OR strpos(lower(coalesce(CAST(v.{{QbQuizVersion.title}} AS text), '')), lower(CAST(:q AS text))) > 0)
  AND (CAST(:exposureLow AS boolean) IS NOT TRUE OR EXISTS (
    SELECT 1 FROM {{QbPublicationCard}} c
      -- Q127: of a video publication, the takers who watched it.
      CROSS JOIN LATERAL (SELECT count(*) + (SELECT count(*) FROM {{QbVideoView}} w
                                             WHERE w.{{QbVideoView.publicationId}}
                                                   = CAST(c.{{QbPublicationCard.publicationId}} AS text)) AS n
                          FROM {{QbExposure}} e
                          WHERE e.{{QbExposure.publicationId}} = CAST(c.{{QbPublicationCard.publicationId}} AS text)
                            AND e.{{QbExposure.countedAt}} IS NOT NULL) x
      CROSS JOIN LATERAL (SELECT least(CAST(r.{{SysParam.value}} AS numeric), 0.5) AS ratio FROM {{SysParam}} r
                          WHERE r.{{SysParam.paramKey}} = 'qb.exposure.low-ratio'
                            AND r.{{SysParam.value}} ~ '^[0-9]+(\.[0-9]+)?$') q
      WHERE CAST(c.{{QbPublicationCard.publicationId}} AS text) = CAST(p.{{QbPublication.publicationId}} AS text)
        AND c.{{QbPublicationCard.exposurePurchased}} IS NOT NULL
        AND c.{{QbPublicationCard.status}} IN ('SCHEDULED', 'LIVE', 'PAUSED', 'FUNDS_SHORT')
        AND q.ratio > 0
        AND x.n < c.{{QbPublicationCard.exposurePurchased}}
        AND c.{{QbPublicationCard.exposurePurchased}} - x.n <= c.{{QbPublicationCard.exposurePurchased}} * q.ratio))
