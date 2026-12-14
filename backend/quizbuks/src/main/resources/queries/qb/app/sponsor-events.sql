/*---
id: qb.app.sponsor-events
description: "T4 (board ㉑ 往来): what happened between the caller and one Sponsor (by their page's handle), newest first: the Sponsor's messages to the caller, the caller's finished attempts, the prizes they won and collected, and the Sponsor's achievements they got"
entities: [QbSponsorPage, QbConversation, QbConversationMessage, QbPublicationCard, QbAttempt, QbRedemption, QbDigitalPrize, QbAchievement, QbAchievementAward, QbAchievementAwardRevocation]
datasets:
  QbSponsorPage: urn:jabiz:dataset:public:QbSponsorPage
  QbConversation: urn:jabiz:dataset:taker:QbConversation
  QbConversationMessage: urn:jabiz:dataset:default:QbConversationMessage
  QbPublicationCard: urn:jabiz:dataset:default:QbPublicationCard
  QbAttempt: urn:jabiz:dataset:taker:QbAttempt
  QbRedemption: urn:jabiz:dataset:taker:QbRedemption
  QbDigitalPrize: urn:jabiz:dataset:taker:QbDigitalPrize
  QbAchievement: urn:jabiz:dataset:default:QbAchievement
  QbAchievementAward: urn:jabiz:dataset:me:QbAchievementAward
  QbAchievementAwardRevocation: urn:jabiz:dataset:me:QbAchievementAwardRevocation
params:
  handle: { like: QbSponsorPage.handle, required: true, description: "The Sponsor's page (its handle, lowercase)" }
results:
  kind:      { kind: { type: text, maxLength: 12 } }
  ref:       { kind: { type: text, maxLength: 64 } }
  at:        { kind: { type: temporal, role: EVENT_TIME } }
  title:     { kind: { type: text } }
  body:      { from: QbConversationMessage.body }
  passed:    { kind: { type: bool } }
  score:     { kind: { type: numeric, precision: 7, scale: 0 } }
  fullScore: { kind: { type: numeric, precision: 7, scale: 0 } }
  amount:    { kind: { type: monetary, currency: JPY, scale: 0 } }
list:
  sorts: [at]
  defaultSort: { field: at, asc: false }
  key: [kind, ref]
permissions: [qb.play]
---*/
-- Only the caller's own rows (taker and me datasets); the Sponsor's userId never leaves the statement. One row per event:
--   MESSAGE      a Sponsor's message in one of the caller's conversations about the Sponsor's quizzes (ref: the
--                conversation; body: the text, null when erased), never the caller's own (they wrote them);
--   RESULT       a finished attempt (ref: the attempt; title: the publication's name; passed, score, fullScore);
--   PRIZE        a prize won, to collect at the counter or digital (ref: REDEEM:<id> / DIGITAL:<id>; title: the prize's
--                name, else its description; amount: the Kudos it is worth), unless voided;
--   COLLECTED    a prize handed over at the counter (ref: the redemption; title, amount as PRIZE);
--   ACHIEVEMENT  one of the Sponsor's achievements awarded and not revoked (ref: the award; title: its name).
-- Every title is in the caller's language (:__language, 17zz61) when it has a translation into it, else in the
-- author's original (qb_text, V176): the card's fields, the achievement's in the Sponsor page's language.
-- A Sponsor's challenge attempts (onBehalfOf) are the Sponsor app's.
WITH sponsor AS (
    SELECT pg.{{QbSponsorPage.userId}} AS userId, pg.{{QbSponsorPage.language}} AS language
    FROM {{QbSponsorPage}} pg WHERE pg.{{QbSponsorPage.handle}} = :handle
),
events AS (
    SELECT 'MESSAGE' AS kind, CAST(c.{{QbConversation.conversationId}} AS text) || ':'
               || CAST(m.{{QbConversationMessage.messageId}} AS text) AS ref,
           m.{{QbConversationMessage.createdAt}} AS at, CAST(NULL AS text) AS title,
           CAST(m.{{QbConversationMessage.body}} AS text) AS body,
           CAST(NULL AS boolean) AS passed, CAST(NULL AS numeric) AS score, CAST(NULL AS numeric) AS fullScore,
           CAST(NULL AS numeric) AS amount
    FROM {{QbConversation}} c
    JOIN {{QbPublicationCard}} k ON k.{{QbPublicationCard.publicationId}} = c.{{QbConversation.publicationId}}
    JOIN {{QbConversationMessage}} m
        ON m.{{QbConversationMessage.conversationId}} = c.{{QbConversation.conversationId}}
    WHERE k.{{QbPublicationCard.publisherKind}} = 'SPONSOR'
      AND k.{{QbPublicationCard.publisherId}} = (SELECT userId FROM sponsor)
      AND m.{{QbConversationMessage.sender}} = 'SPONSOR'
    UNION ALL
    SELECT 'RESULT', CAST(a.{{QbAttempt.attemptId}} AS text), a.{{QbAttempt.submittedAt}},
           qb_text(CAST(k.{{QbPublicationCard.translations}} AS jsonb), 'name', :__language,
               CAST(k.{{QbPublicationCard.name}} AS text)), CAST(NULL AS text),
           a.{{QbAttempt.passed}}, a.{{QbAttempt.score}}, a.{{QbAttempt.fullScore}}, CAST(NULL AS numeric)
    FROM {{QbAttempt}} a
    JOIN {{QbPublicationCard}} k ON k.{{QbPublicationCard.publicationId}} = a.{{QbAttempt.publicationId}}
    WHERE a.{{QbAttempt.onBehalfOf}} IS NULL AND a.{{QbAttempt.publisherKind}} = 'SPONSOR'
      AND a.{{QbAttempt.publisherId}} = (SELECT userId FROM sponsor)
      AND a.{{QbAttempt.status}} <> 'IN_PROGRESS' AND a.{{QbAttempt.submittedAt}} IS NOT NULL
      -- Q126: a fail that may be retaken is not a record (play.Retakes); only the passing round is.
      AND (a.{{QbAttempt.round}} IS NULL OR a.{{QbAttempt.passed}} IS TRUE)
    UNION ALL
    SELECT 'PRIZE', 'REDEEM:' || CAST(r.{{QbRedemption.redemptionId}} AS text), r.{{QbRedemption.dueAt}},
           coalesce(qb_text(CAST(k.{{QbPublicationCard.translations}} AS jsonb), 'prizeName', :__language,
                            CAST(k.{{QbPublicationCard.prizeName}} AS text)),
                    qb_text(CAST(k.{{QbPublicationCard.translations}} AS jsonb), 'redeemDescription', :__language,
                            CAST(r.{{QbRedemption.description}} AS text))), CAST(NULL AS text),
           CAST(NULL AS boolean), CAST(NULL AS numeric), CAST(NULL AS numeric), r.{{QbRedemption.amount}}
    FROM {{QbRedemption}} r
    JOIN {{QbPublicationCard}} k ON k.{{QbPublicationCard.publicationId}} = r.{{QbRedemption.publicationId}}
    WHERE r.{{QbRedemption.publisherId}} = (SELECT userId FROM sponsor) AND r.{{QbRedemption.status}} <> 'VOID'
    UNION ALL
    SELECT 'COLLECTED', CAST(r.{{QbRedemption.redemptionId}} AS text), r.{{QbRedemption.redeemedAt}},
           coalesce(qb_text(CAST(k.{{QbPublicationCard.translations}} AS jsonb), 'prizeName', :__language,
                            CAST(k.{{QbPublicationCard.prizeName}} AS text)),
                    qb_text(CAST(k.{{QbPublicationCard.translations}} AS jsonb), 'redeemDescription', :__language,
                            CAST(r.{{QbRedemption.description}} AS text))), CAST(NULL AS text),
           CAST(NULL AS boolean), CAST(NULL AS numeric), CAST(NULL AS numeric), r.{{QbRedemption.amount}}
    FROM {{QbRedemption}} r
    JOIN {{QbPublicationCard}} k ON k.{{QbPublicationCard.publicationId}} = r.{{QbRedemption.publicationId}}
    WHERE r.{{QbRedemption.publisherId}} = (SELECT userId FROM sponsor) AND r.{{QbRedemption.status}} = 'REDEEMED'
      AND r.{{QbRedemption.redeemedAt}} IS NOT NULL
    UNION ALL
    SELECT 'PRIZE', 'DIGITAL:' || CAST(d.{{QbDigitalPrize.digitalPrizeId}} AS text), d.{{QbDigitalPrize.dueAt}},
           coalesce(qb_text(CAST(k.{{QbPublicationCard.translations}} AS jsonb), 'prizeName', :__language,
                            CAST(k.{{QbPublicationCard.prizeName}} AS text)),
                    qb_text(CAST(k.{{QbPublicationCard.translations}} AS jsonb), 'digitalDescription', :__language,
                            CAST(d.{{QbDigitalPrize.description}} AS text))),
           CAST(NULL AS text), CAST(NULL AS boolean), CAST(NULL AS numeric), CAST(NULL AS numeric),
           d.{{QbDigitalPrize.amount}}
    FROM {{QbDigitalPrize}} d
    JOIN {{QbPublicationCard}} k ON k.{{QbPublicationCard.publicationId}} = d.{{QbDigitalPrize.publicationId}}
    WHERE d.{{QbDigitalPrize.publisherId}} = (SELECT userId FROM sponsor) AND d.{{QbDigitalPrize.status}} <> 'VOID'
    UNION ALL
    SELECT 'ACHIEVEMENT', CAST(w.{{QbAchievementAward.awardId}} AS text), w.{{QbAchievementAward.awardedAt}},
           qb_text(CAST(a.{{QbAchievement.name}} AS jsonb), :__language, (SELECT language FROM sponsor)),
           CAST(NULL AS text),
           CAST(NULL AS boolean), CAST(NULL AS numeric), CAST(NULL AS numeric), CAST(NULL AS numeric)
    FROM {{QbAchievementAward}} w
    JOIN {{QbAchievement}} a ON CAST(a.{{QbAchievement.achievementId}} AS text) = w.{{QbAchievementAward.achievementId}}
    WHERE w.{{QbAchievementAward.ownerId}} = (SELECT userId FROM sponsor)
      AND NOT EXISTS (SELECT 1 FROM {{QbAchievementAwardRevocation}} rv
                      WHERE rv.{{QbAchievementAwardRevocation.awardId}} = CAST(w.{{QbAchievementAward.awardId}} AS text))
)
SELECT e.kind AS kind, e.ref AS ref, e.at AS at, e.title AS title, e.body AS body, e.passed AS passed,
       CAST(e.score AS numeric(7, 0)) AS score, CAST(e.fullScore AS numeric(7, 0)) AS fullScore,
       CAST(e.amount AS numeric(19, 0)) AS amount
FROM events e
