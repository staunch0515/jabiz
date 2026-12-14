/*---
id: qb.app.sponsor-record
description: "T4 (board ㉑ 学历): the caller's record with one Sponsor (by their page's handle), one row: when they first answered there, how many attempts they finished and passed, the Kudos their rewards were worth, the prizes they got and still have to collect, and the Sponsor's achievements they hold"
entities: [QbSponsorPage, QbConversation, QbPublicationCard, QbAttempt, QbRedemption, QbDigitalPrize, QbAchievementAward, QbAchievementAwardRevocation]
datasets:
  QbSponsorPage: urn:jabiz:dataset:public:QbSponsorPage
  QbConversation: urn:jabiz:dataset:taker:QbConversation
  QbPublicationCard: urn:jabiz:dataset:default:QbPublicationCard
  QbAttempt: urn:jabiz:dataset:taker:QbAttempt
  QbRedemption: urn:jabiz:dataset:taker:QbRedemption
  QbDigitalPrize: urn:jabiz:dataset:taker:QbDigitalPrize
  QbAchievementAward: urn:jabiz:dataset:me:QbAchievementAward
  QbAchievementAwardRevocation: urn:jabiz:dataset:me:QbAchievementAwardRevocation
params:
  handle: { like: QbSponsorPage.handle, required: true, description: "The Sponsor's page (its handle, lowercase)" }
results:
  firstAt:      { kind: { type: temporal, role: EVENT_TIME } }
  answered:     { kind: { type: numeric, precision: 9, scale: 0 } }
  passed:       { kind: { type: numeric, precision: 9, scale: 0 } }
  kudos:        { kind: { type: monetary, currency: JPY, scale: 0 } }
  prizesGot:    { kind: { type: numeric, precision: 9, scale: 0 } }
  prizesOpen:   { kind: { type: numeric, precision: 9, scale: 0 } }
  achievements: { kind: { type: numeric, precision: 9, scale: 0 } }
  conversationId: { kind: { type: text, maxLength: 64 } }
permissions: [qb.play]
---*/
-- Only the caller's own rows (the taker and me datasets). A Sponsor's challenge attempts (onBehalfOf) are the Sponsor
-- app's, as in qb.app.activity. Finished = no longer in progress with a time of finishing; firstAt is the first
-- attempt's start (㉑ "你 M月D日第一次在这里答题"), whether finished or not. Kudos: what the passed attempts' rewards were
-- worth, whatever the method, unless there was none (NONE): the Kudos of ⑯ are a statistic (1 Kudos = ¥1). Prizes are
-- the goods (to collect at the counter, digital), not cash: got = handed over or delivered, open = still to collect
-- or still to be sent. Achievements: the caller's awards of the Sponsor not revoked,
-- each achievement once. conversationId: the caller's conversation about one of the Sponsor's quizzes with the latest
-- message (㉑f 发消息), null without one. Without a published page (or the handle unknown) every number is 0.
WITH sponsor AS (
    SELECT pg.{{QbSponsorPage.userId}} AS userId FROM {{QbSponsorPage}} pg WHERE pg.{{QbSponsorPage.handle}} = :handle
),
mine AS (
    SELECT m.{{QbAttempt.startedAt}} AS startedAt, m.{{QbAttempt.passed}} AS passed, m.{{QbAttempt.reward}} AS worth,
           m.{{QbAttempt.rewardStatus}} AS rewardStatus,
           m.{{QbAttempt.status}} <> 'IN_PROGRESS' AND m.{{QbAttempt.submittedAt}} IS NOT NULL AS finished
    FROM {{QbAttempt}} m
    WHERE m.{{QbAttempt.onBehalfOf}} IS NULL AND m.{{QbAttempt.publisherKind}} = 'SPONSOR'
      AND m.{{QbAttempt.publisherId}} = (SELECT userId FROM sponsor)
      -- Q126: a fail that may still be retaken (it has a round, play.Retakes) is no record until a pass replaces it.
      AND (m.{{QbAttempt.round}} IS NULL OR m.{{QbAttempt.status}} = 'IN_PROGRESS' OR m.{{QbAttempt.passed}} IS TRUE)
),
prizes AS (
    SELECT r.{{QbRedemption.status}} IN ('REDEEMED') AS got, r.{{QbRedemption.status}} IN ('DUE', 'CLAIMED') AS open
    FROM {{QbRedemption}} r WHERE r.{{QbRedemption.publisherId}} = (SELECT userId FROM sponsor)
    UNION ALL
    SELECT d.{{QbDigitalPrize.status}} IN ('DELIVERED', 'CONFIRMED'),
           d.{{QbDigitalPrize.status}} IN ('DUE', 'OVERDUE', 'DISPUTED')
    FROM {{QbDigitalPrize}} d WHERE d.{{QbDigitalPrize.publisherId}} = (SELECT userId FROM sponsor)
)
SELECT
    (SELECT min(startedAt) FROM mine)                                                    AS firstAt,
    CAST((SELECT count(*) FROM mine WHERE finished) AS numeric(9, 0))                    AS answered,
    CAST((SELECT count(*) FROM mine WHERE finished AND passed) AS numeric(9, 0))         AS passed,
    CAST(coalesce((SELECT sum(worth) FROM mine
                   WHERE finished AND passed AND rewardStatus IS DISTINCT FROM 'NONE'), 0) AS numeric(19, 0)) AS kudos,
    CAST((SELECT count(*) FROM prizes WHERE got) AS numeric(9, 0))                       AS prizesGot,
    CAST((SELECT count(*) FROM prizes WHERE open) AS numeric(9, 0))                      AS prizesOpen,
    CAST((SELECT count(DISTINCT w.{{QbAchievementAward.achievementId}}) FROM {{QbAchievementAward}} w
          WHERE w.{{QbAchievementAward.ownerId}} = (SELECT userId FROM sponsor)
            AND NOT EXISTS (SELECT 1 FROM {{QbAchievementAwardRevocation}} r
                            WHERE r.{{QbAchievementAwardRevocation.awardId}} = CAST(w.{{QbAchievementAward.awardId}} AS text)))
         AS numeric(9, 0))                                                               AS achievements,
    (SELECT CAST(c.{{QbConversation.conversationId}} AS text) FROM {{QbConversation}} c
     JOIN {{QbPublicationCard}} k ON k.{{QbPublicationCard.publicationId}} = c.{{QbConversation.publicationId}}
     WHERE k.{{QbPublicationCard.publisherKind}} = 'SPONSOR'
       AND k.{{QbPublicationCard.publisherId}} = (SELECT userId FROM sponsor)
     ORDER BY c.{{QbConversation.lastMessageAt}} DESC NULLS LAST, c.{{QbConversation.openedAt}} DESC
     LIMIT 1)                                                                            AS conversationId
