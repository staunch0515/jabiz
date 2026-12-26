/*---
id: qb.app.sponsor-past-publications
description: "T4 (board ㉑b 已结束): one Sponsor's public publications that have ended (by their page's handle), the last to end first: the name, the cover, the reward, what passing lit and granted, and whether the caller passed it"
entities: [QbSponsorPage, QbSponsor, QbPublicationCard, QbTreeNode, QbAttempt, QbVideoView]
datasets:
  QbSponsorPage: urn:jabiz:dataset:public:QbSponsorPage
  QbSponsor: urn:jabiz:dataset:default:QbSponsor
  QbPublicationCard: urn:jabiz:dataset:default:QbPublicationCard
  QbTreeNode: urn:jabiz:dataset:default:QbTreeNode
  QbAttempt: urn:jabiz:dataset:taker:QbAttempt
  QbVideoView: urn:jabiz:dataset:me:QbVideoView
params:
  handle:   { like: QbSponsorPage.handle, required: true, description: "The Sponsor's page (its handle, lowercase)" }
  at:       { kind: { type: temporal, role: EVENT_TIME }, required: true, description: "Now (the page's): a live card whose end has passed counts as ended" }
  language: { kind: { type: text, maxLength: 2 }, description: "No longer read (2026-12-14): every text is in the caller's language (:__language, 17zz61), else its original; still accepted from clients that send it" }
results:
  publicationId:     { from: QbPublicationCard.publicationId }
  name:              { from: QbPublicationCard.name }
  cover:             { from: QbPublicationCard.cover }
  kind:              { from: QbPublicationCard.kind }
  endAt:             { from: QbPublicationCard.endAt }
  maxReward:         { from: QbPublicationCard.maxReward }
  rewardMethod:      { from: QbPublicationCard.rewardMethod }
  prizeName:         { from: QbPublicationCard.prizeName }
  redeemDescription: { from: QbPublicationCard.redeemDescription }
  gainNodes:         { kind: { type: numeric, precision: 3, scale: 0 } }
  gainAchievement:   { kind: { type: text, maxLength: 200 } }
  myPassed:          { kind: { type: bool } }
  answered:          { kind: { type: bool } }
  videoDurationSec:  { from: QbPublicationCard.videoDurationSec }
  video:             { from: QbPublicationCard.video }
  viewedAt:          { from: QbVideoView.viewedAt }
list:
  filters: [kind]
  sorts: [endAt]
  defaultSort: { field: endAt, asc: false }
  key: [publicationId]
permissions: [qb.play]
---*/
-- The same cards the App lists (qb.app.feed's: a SPONSOR's, PUBLIC, never a challenge for Sponsors), ended (or live past
-- their end, before the task closes them), while the Sponsor is approved. What passing gives is said whatever the caller
-- lit since (the history of the publication, ㉑b), unlike the feed's (what is still to gain): the bound node and the
-- certificate name its lighting gives, each in the caller's language, else its original (qb_text, V176). The
-- caller's state: whether any of their own attempts
-- (not on behalf of a Sponsor) finished and passed, and whether they finished one at all.
WITH sponsor AS (
    SELECT pg.{{QbSponsorPage.userId}} AS userId, pg.{{QbSponsorPage.language}} AS language FROM {{QbSponsorPage}} pg
    JOIN {{QbSponsor}} sp ON sp.{{QbSponsor.userId}} = pg.{{QbSponsorPage.userId}}
        AND sp.{{QbSponsor.reviewStatus}} = 'APPROVED'
    WHERE pg.{{QbSponsorPage.handle}} = :handle
)
SELECT
    c.{{QbPublicationCard.publicationId}} AS publicationId,
    qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'name', :__language,
            c.{{QbPublicationCard.name}}) AS name,
    c.{{QbPublicationCard.cover}}         AS cover,
    c.{{QbPublicationCard.kind}}          AS kind,
    -- When it ended: the day it was ended when that came before its planned end (ended by its Sponsor, its views or
    -- its budget used up: a video publication's planned end is the longest run, a year on), else its planned end.
    LEAST(c.{{QbPublicationCard.endAt}}, COALESCE(c.{{QbPublicationCard.endedAt}}, c.{{QbPublicationCard.endAt}}))
        AS endAt,
    c.{{QbPublicationCard.maxReward}}     AS maxReward,
    c.{{QbPublicationCard.rewardMethod}}  AS rewardMethod,
    qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'prizeName', :__language,
            c.{{QbPublicationCard.prizeName}}) AS prizeName,
    CASE WHEN c.{{QbPublicationCard.rewardMethod}} = 'OFFLINE_REDEEM'
         THEN qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'redeemDescription', :__language,
                      c.{{QbPublicationCard.redeemDescription}})
         END AS redeemDescription,
    CAST(CASE WHEN g.{{QbTreeNode.nodeId}} IS NOT NULL THEN 1 END AS numeric(3, 0)) AS gainNodes,
    qb_text(CAST(g.{{QbTreeNode.certificateNames}} AS jsonb), :__language, (SELECT language FROM sponsor))
        AS gainAchievement,
    EXISTS (SELECT 1 FROM {{QbAttempt}} m
            WHERE m.{{QbAttempt.publicationId}} = c.{{QbPublicationCard.publicationId}}
              AND m.{{QbAttempt.onBehalfOf}} IS NULL AND m.{{QbAttempt.passed}}) AS myPassed,
    EXISTS (SELECT 1 FROM {{QbAttempt}} m
            WHERE m.{{QbAttempt.publicationId}} = c.{{QbPublicationCard.publicationId}}
              AND m.{{QbAttempt.onBehalfOf}} IS NULL AND m.{{QbAttempt.status}} <> 'IN_PROGRESS'
              -- Q126: a fail that may be retaken is not answered (play.Retakes).
              AND (m.{{QbAttempt.round}} IS NULL OR m.{{QbAttempt.passed}} IS TRUE)) AS answered,
    -- Q127 (board ㉑b2): an ended video publication's row says its length, and "watched" when the caller's watching
    -- counted (the view holds their own rows only); the page's filter "Videos" reads kind in (VIDEO).
    c.{{QbPublicationCard.videoDurationSec}} AS videoDurationSec,
    CASE WHEN c.{{QbPublicationCard.kind}} = 'VIDEO' THEN c.{{QbPublicationCard.video}} END AS video,
    (SELECT vw.{{QbVideoView.viewedAt}} FROM {{QbVideoView}} vw
     WHERE vw.{{QbVideoView.publicationId}} = CAST(c.{{QbPublicationCard.publicationId}} AS text)) AS viewedAt
FROM {{QbPublicationCard}} c
LEFT JOIN {{QbTreeNode}} g ON g.{{QbTreeNode.treeId}} = c.{{QbPublicationCard.treeId}}
    AND g.{{QbTreeNode.nodeId}} = c.{{QbPublicationCard.treeNodeId}}
WHERE c.{{QbPublicationCard.publisherKind}} = 'SPONSOR'
  AND c.{{QbPublicationCard.publisherId}} = (SELECT userId FROM sponsor)
  AND NOT c.{{QbPublicationCard.forSponsors}}
  -- 2026-12-14: :language is accepted from clients still sending it, and no longer read.
  AND (CAST(:language AS text) IS NULL OR CAST(:language AS text) IS NOT NULL)
  AND c.{{QbPublicationCard.audience}} = 'PUBLIC'
  -- S11q: a link-only publication is opened from its QR code or link only, never listed.
  AND c.{{QbPublicationCard.placement}} = 'FEED'
  AND (c.{{QbPublicationCard.status}} = 'ENDED'
       OR (c.{{QbPublicationCard.status}} = 'LIVE' AND c.{{QbPublicationCard.endAt}} <= :at))
