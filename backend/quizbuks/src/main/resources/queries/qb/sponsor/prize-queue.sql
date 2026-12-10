/*---
id: qb.sponsor.prize-queue
description: "Q119e (board S15–17): the prizes that wait for the sponsor, in-store claims, cash to pay and digital prizes to send in one list, oldest request first"
entities: [QbRedemption, QbCashReward, QbDigitalPrize, QbPublicationCard, QbProfile, QbAttempt, SysParam]
datasets:
  QbRedemption: urn:jabiz:dataset:sponsor:QbRedemption
  QbCashReward: urn:jabiz:dataset:sponsor:QbCashReward
  QbDigitalPrize: urn:jabiz:dataset:sponsor:QbDigitalPrize
  QbPublicationCard: urn:jabiz:dataset:default:QbPublicationCard
  QbProfile: urn:jabiz:dataset:default:QbProfile
  QbAttempt: urn:jabiz:dataset:default:QbAttempt
  SysParam: urn:jabiz:dataset:now:SysParam
params:
  at: { kind: { type: temporal, role: EVENT_TIME }, required: true, description: "The client's now (minute): a counter claim past its confirmBy no longer waits (S-5)" }
  filter: { kind: { type: text, maxLength: 10 }, description: "STORE, CASH, DIGITAL or DISPUTE: only those (all that wait when not given)" }
results:
  itemId:          { kind: { type: text, maxLength: 36 } }
  kind:            { kind: { type: text, maxLength: 10 } }
  status:          { kind: { type: text, maxLength: 20 } }
  takerName:       { from: QbProfile.displayName }
  description:     { from: QbRedemption.description }
  amount:          { kind: { type: monetary, currency: JPY, scale: 0 } }
  publicationId:   { from: QbPublicationCard.publicationId }
  publicationName: { from: QbPublicationCard.name }
  score:           { from: QbAttempt.score }
  passed:          { from: QbAttempt.passed }
  requestedAt:     { kind: { type: temporal, role: EVENT_TIME } }
  deadline:        { kind: { type: temporal, role: EVENT_TIME } }
  disputed:        { kind: { type: bool } }
  disputeNote:     { from: QbCashReward.disputeNote }
  delivery:        { from: QbDigitalPrize.delivery }
  cashCode:        { from: QbCashReward.code }
  markedPaidAt:    { kind: { type: temporal, role: EVENT_TIME } }
  disputedAt:      { kind: { type: temporal, role: EVENT_TIME } }
  confirmDays:     { kind: { type: numeric, precision: 9, scale: 0 } }
list:
  sorts:   [requestedAt]
  defaultSort: { field: requestedAt, asc: true }
  key: [kind, itemId]
permissions: [qb.publication.write]
---*/
-- The sponsor's own prizes only (the three datasets' scope). What waits for the sponsor:
--   STORE   an in-store claim (CLAIMED): "handed over" or "decline" (Q22b, Q74); the job qb.redemption-lapse takes it
--           back when its confirmBy passed, and one past it (by the client's :at) is left out meanwhile. S-5: every
--           count of claims that wait (qb.sponsor.todo, qb.sponsor.today, prize-queue-counts, publication-prizes)
--           uses this same condition, so 今天, 领奖, the badge and S12 agree;
--   CASH    a cash reward not paid yet or overdue, or disputed by the taker (Q32);
--   DIGITAL a digital prize not delivered yet (DUE, OVERDUE: its pool ran dry) or disputed (Q33; an administrator
--           resolves the dispute, the row says so).
-- description names the prize as board S15 does (「古树普洱试饮装 1 份」): the publication's prize name, the
-- redemption's description only for a publication from before the name (as the digital rows).
-- requestedAt is when the taker asked (the claim) or won (cash, digital); deadline the time the sponsor has until.
-- S15–17b: delivery says a digital prize the sponsor sends (SPONSOR_SENT) or one whose pool ran dry (POOL); cashCode
-- the cash's code (领奖码); markedPaidAt and disputedAt the dispute's line (「你 X 标为已付」「X 提出」); confirmDays
-- qb.reward.cash.confirm-days, the days the taker has to confirm once the sponsor marks it paid or sends it (the
-- forms' 「在 X 前确认」; the processes read the same parameter).
-- Another sponsor's benefit is handed over by its provider (fulfillerId), not here, as in qb.sponsor.redemptions. The
-- counts of the filter chips are qb.sponsor.prize-queue-counts, over the same rows.
SELECT x.*,
       (SELECT CAST(max(p.{{SysParam.value}}) AS numeric) FROM {{SysParam}} p
        WHERE p.{{SysParam.paramKey}} = 'qb.reward.cash.confirm-days' AND p.{{SysParam.value}} ~ '^[0-9]{1,4}$')
           AS confirmDays
FROM (
    SELECT
        CAST(r.{{QbRedemption.redemptionId}} AS varchar(36)) AS itemId,
        CAST('STORE' AS varchar(10))                         AS kind,
        CAST(r.{{QbRedemption.status}} AS varchar(20))       AS status,
        p.{{QbProfile.displayName}}                          AS takerName,
        COALESCE(NULLIF(c.{{QbPublicationCard.prizeName}}, ''), r.{{QbRedemption.description}}) AS description,
        r.{{QbRedemption.amount}}                            AS amount,
        c.{{QbPublicationCard.publicationId}}                AS publicationId,
        c.{{QbPublicationCard.name}}                         AS publicationName,
        a.{{QbAttempt.score}}                                AS score,
        a.{{QbAttempt.passed}}                               AS passed,
        r.{{QbRedemption.claimedAt}}                         AS requestedAt,
        r.{{QbRedemption.confirmBy}}                         AS deadline,
        false                                                AS disputed,
        CAST(NULL AS varchar(1000))                          AS disputeNote,
        CAST(NULL AS varchar(20))                            AS delivery,
        CAST(NULL AS varchar(20))                            AS cashCode,
        CAST(NULL AS timestamptz)                            AS markedPaidAt,
        CAST(NULL AS timestamptz)                            AS disputedAt
    FROM {{QbRedemption}} r
    JOIN {{QbPublicationCard}} c ON c.{{QbPublicationCard.publicationId}} = r.{{QbRedemption.publicationId}}
    LEFT JOIN {{QbProfile}} p ON p.{{QbProfile.userId}} = r.{{QbRedemption.userId}}
    LEFT JOIN {{QbAttempt}} a ON CAST(a.{{QbAttempt.attemptId}} AS text) = r.{{QbRedemption.attemptId}}
    WHERE r.{{QbRedemption.status}} = 'CLAIMED' AND r.{{QbRedemption.fulfillerId}} IS NULL
      AND (r.{{QbRedemption.confirmBy}} IS NULL OR r.{{QbRedemption.confirmBy}} > CAST(:at AS timestamptz))
    UNION ALL
    SELECT
        CAST(k.{{QbCashReward.cashRewardId}} AS varchar(36)),
        CAST('CASH' AS varchar(10)),
        CAST(k.{{QbCashReward.status}} AS varchar(20)),
        p.{{QbProfile.displayName}},
        CAST(NULL AS varchar(1000)),
        k.{{QbCashReward.amount}},
        c.{{QbPublicationCard.publicationId}},
        c.{{QbPublicationCard.name}},
        a.{{QbAttempt.score}},
        a.{{QbAttempt.passed}},
        k.{{QbCashReward.dueAt}},
        k.{{QbCashReward.payBy}},
        k.{{QbCashReward.status}} = 'DISPUTED',
        k.{{QbCashReward.disputeNote}},
        CAST(NULL AS varchar(20)),
        k.{{QbCashReward.code}},
        k.{{QbCashReward.markedPaidAt}},
        k.{{QbCashReward.disputedAt}}
    FROM {{QbCashReward}} k
    JOIN {{QbPublicationCard}} c ON c.{{QbPublicationCard.publicationId}} = k.{{QbCashReward.publicationId}}
    LEFT JOIN {{QbProfile}} p ON p.{{QbProfile.userId}} = k.{{QbCashReward.userId}}
    LEFT JOIN {{QbAttempt}} a ON CAST(a.{{QbAttempt.attemptId}} AS text) = k.{{QbCashReward.attemptId}}
    WHERE k.{{QbCashReward.status}} IN ('DUE', 'OVERDUE', 'DISPUTED')
    UNION ALL
    SELECT
        CAST(g.{{QbDigitalPrize.digitalPrizeId}} AS varchar(36)),
        CAST('DIGITAL' AS varchar(10)),
        CAST(g.{{QbDigitalPrize.status}} AS varchar(20)),
        p.{{QbProfile.displayName}},
        COALESCE(NULLIF(c.{{QbPublicationCard.prizeName}}, ''), g.{{QbDigitalPrize.description}}),
        g.{{QbDigitalPrize.amount}},
        c.{{QbPublicationCard.publicationId}},
        c.{{QbPublicationCard.name}},
        a.{{QbAttempt.score}},
        a.{{QbAttempt.passed}},
        g.{{QbDigitalPrize.dueAt}},
        g.{{QbDigitalPrize.sendBy}},
        g.{{QbDigitalPrize.status}} = 'DISPUTED',
        g.{{QbDigitalPrize.disputeNote}},
        g.{{QbDigitalPrize.delivery}},
        CAST(NULL AS varchar(20)),
        g.{{QbDigitalPrize.deliveredAt}},
        g.{{QbDigitalPrize.disputedAt}}
    FROM {{QbDigitalPrize}} g
    JOIN {{QbPublicationCard}} c ON c.{{QbPublicationCard.publicationId}} = g.{{QbDigitalPrize.publicationId}}
    LEFT JOIN {{QbProfile}} p ON p.{{QbProfile.userId}} = g.{{QbDigitalPrize.userId}}
    LEFT JOIN {{QbAttempt}} a ON CAST(a.{{QbAttempt.attemptId}} AS text) = g.{{QbDigitalPrize.attemptId}}
    WHERE g.{{QbDigitalPrize.status}} IN ('DUE', 'OVERDUE', 'DISPUTED')
) x
WHERE CAST(:filter AS text) IS NULL
   OR CAST(:filter AS text) = 'DISPUTE' AND x.disputed
   OR CAST(:filter AS text) = x.kind AND NOT x.disputed
