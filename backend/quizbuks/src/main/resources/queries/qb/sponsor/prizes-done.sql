/*---
id: qb.sponsor.prizes-done
description: "Q119e (board S15–17): the prizes handed over, paid or sent since a time, newest first, with how each was done; searched by taker or publication"
entities: [QbRedemption, QbCashReward, QbDigitalPrize, QbPublicationCard, QbProfile]
datasets:
  QbRedemption: urn:jabiz:dataset:sponsor:QbRedemption
  QbCashReward: urn:jabiz:dataset:sponsor:QbCashReward
  QbDigitalPrize: urn:jabiz:dataset:sponsor:QbDigitalPrize
  QbPublicationCard: urn:jabiz:dataset:default:QbPublicationCard
  QbProfile: urn:jabiz:dataset:default:QbProfile
params:
  since: { kind: { type: temporal, role: EVENT_TIME }, description: "Only those done at or after this time (the page's today: the start of the Sponsor's day)" }
  q:     { kind: { type: text, maxLength: 100 }, description: "Only those whose taker's name or publication's name contains this text" }
  handledBy: { kind: { type: text, maxLength: 128 }, description: "Only prizes handed over in store by this staff member (one of qb.sponsor.redemption-handlers' handlerId), or SELF for those the sponsor confirmed (Q119g S34 看交付记录)" }
results:
  itemId:          { kind: { type: text, maxLength: 36 } }
  kind:            { kind: { type: text, maxLength: 10 } }
  how:             { kind: { type: text, maxLength: 10 } }
  handlerName:     { from: QbProfile.displayName }
  takerName:       { from: QbProfile.displayName }
  description:     { from: QbRedemption.description }
  amount:          { kind: { type: monetary, currency: JPY, scale: 0 } }
  publicationId:   { from: QbPublicationCard.publicationId }
  publicationName: { from: QbPublicationCard.name }
  doneAt:          { kind: { type: temporal, role: EVENT_TIME } }
  confirmed:       { kind: { type: bool } }
  confirmBy:       { kind: { type: temporal, role: EVENT_TIME } }
  hint:            { from: QbDigitalPrize.hint }
list:
  sorts:   [doneAt]
  defaultSort: { field: doneAt, asc: false }
  key: [kind, itemId]
permissions: [qb.publication.write]
---*/
-- The sponsor's own only (the datasets' scope). how says how it was done, as the page writes it:
--   STAFF    one of the sponsor's staff handed it over (handlerName, Q39): confirmed a claim, or the taker scanned
--            the code on the staff member's phone (a rotating code records who issued it as redeemedBy);
--   SCANNED  the taker scanned the counter's rotating code, the sponsor's own (nobody confirmed);
--   SELF     the sponsor confirmed a claim;
--   PAID     a cash reward marked paid (Q32);  SENT  a digital prize delivered (Q33).
-- S15–17b: confirmed says the taker confirmed a paid or sent prize, else confirmBy is when they have until; hint is a
-- sent prize's last characters (「已发送 …7Q2M」), never its content.
-- Another sponsor's benefit is handed over by its provider, not here (fulfillerId), as in qb.sponsor.redemptions.
-- description names the prize by its name as the queue does (the redemption's description stands in for a publication from
-- before the name). The text is found as written: strpos takes it literally. handledBy keeps the store rows a person handed over, as how
-- says it (SELF the sponsor, a staff member's user id STAFF; a scanned one nobody handed over); cash and digital ones
-- are nobody's at the counter, so none of them.
SELECT x.*
FROM (
    SELECT
        CAST(r.{{QbRedemption.redemptionId}} AS varchar(36)) AS itemId,
        CAST('STORE' AS varchar(10))                         AS kind,
        CAST(CASE WHEN r.{{QbRedemption.redeemedBy}} <> r.{{QbRedemption.publisherId}} THEN 'STAFF'
                  WHEN r.{{QbRedemption.claimKind}} = 'ROTATING' THEN 'SCANNED'
                  ELSE 'SELF' END AS varchar(10))            AS how,
        b.{{QbProfile.displayName}}                          AS handlerName,
        p.{{QbProfile.displayName}}                          AS takerName,
        COALESCE(NULLIF(c.{{QbPublicationCard.prizeName}}, ''), r.{{QbRedemption.description}}) AS description,
        r.{{QbRedemption.amount}}                            AS amount,
        c.{{QbPublicationCard.publicationId}}                AS publicationId,
        c.{{QbPublicationCard.name}}                         AS publicationName,
        r.{{QbRedemption.redeemedAt}}                        AS doneAt,
        true                                                 AS confirmed,
        CAST(NULL AS timestamptz)                            AS confirmBy,
        CAST(NULL AS varchar(5))                             AS hint
    FROM {{QbRedemption}} r
    JOIN {{QbPublicationCard}} c ON c.{{QbPublicationCard.publicationId}} = r.{{QbRedemption.publicationId}}
    LEFT JOIN {{QbProfile}} p ON p.{{QbProfile.userId}} = r.{{QbRedemption.userId}}
    LEFT JOIN {{QbProfile}} b ON b.{{QbProfile.userId}} = r.{{QbRedemption.redeemedBy}}
                             AND r.{{QbRedemption.redeemedBy}} <> r.{{QbRedemption.publisherId}}
    WHERE r.{{QbRedemption.status}} = 'REDEEMED' AND r.{{QbRedemption.fulfillerId}} IS NULL
      AND (CAST(:handledBy AS text) IS NULL
           OR CAST(:handledBy AS text) = 'SELF' AND r.{{QbRedemption.redeemedBy}} = r.{{QbRedemption.publisherId}}
              AND r.{{QbRedemption.claimKind}} IS DISTINCT FROM 'ROTATING'
           OR r.{{QbRedemption.redeemedBy}} <> r.{{QbRedemption.publisherId}}
              AND r.{{QbRedemption.redeemedBy}} = CAST(:handledBy AS text))
    UNION ALL
    SELECT
        CAST(k.{{QbCashReward.cashRewardId}} AS varchar(36)),
        CAST('CASH' AS varchar(10)),
        CAST('PAID' AS varchar(10)),
        CAST(NULL AS varchar(200)),
        p.{{QbProfile.displayName}},
        CAST(NULL AS varchar(1000)),
        k.{{QbCashReward.amount}},
        c.{{QbPublicationCard.publicationId}},
        c.{{QbPublicationCard.name}},
        k.{{QbCashReward.markedPaidAt}},
        k.{{QbCashReward.status}} = 'CONFIRMED',
        k.{{QbCashReward.confirmBy}},
        CAST(NULL AS varchar(5))
    FROM {{QbCashReward}} k
    JOIN {{QbPublicationCard}} c ON c.{{QbPublicationCard.publicationId}} = k.{{QbCashReward.publicationId}}
    LEFT JOIN {{QbProfile}} p ON p.{{QbProfile.userId}} = k.{{QbCashReward.userId}}
    WHERE k.{{QbCashReward.status}} IN ('MARKED_PAID', 'CONFIRMED') AND k.{{QbCashReward.markedPaidAt}} IS NOT NULL
      AND CAST(:handledBy AS text) IS NULL
    UNION ALL
    SELECT
        CAST(g.{{QbDigitalPrize.digitalPrizeId}} AS varchar(36)),
        CAST('DIGITAL' AS varchar(10)),
        CAST('SENT' AS varchar(10)),
        CAST(NULL AS varchar(200)),
        p.{{QbProfile.displayName}},
        COALESCE(NULLIF(c.{{QbPublicationCard.prizeName}}, ''), g.{{QbDigitalPrize.description}}),
        g.{{QbDigitalPrize.amount}},
        c.{{QbPublicationCard.publicationId}},
        c.{{QbPublicationCard.name}},
        g.{{QbDigitalPrize.deliveredAt}},
        g.{{QbDigitalPrize.status}} = 'CONFIRMED',
        g.{{QbDigitalPrize.confirmBy}},
        g.{{QbDigitalPrize.hint}}
    FROM {{QbDigitalPrize}} g
    JOIN {{QbPublicationCard}} c ON c.{{QbPublicationCard.publicationId}} = g.{{QbDigitalPrize.publicationId}}
    LEFT JOIN {{QbProfile}} p ON p.{{QbProfile.userId}} = g.{{QbDigitalPrize.userId}}
    WHERE g.{{QbDigitalPrize.status}} IN ('DELIVERED', 'CONFIRMED') AND g.{{QbDigitalPrize.deliveredAt}} IS NOT NULL
      AND CAST(:handledBy AS text) IS NULL
) x
WHERE (CAST(:since AS timestamptz) IS NULL OR x.doneAt >= :since)
  AND (CAST(:q AS text) IS NULL
       OR strpos(lower(coalesce(x.takerName, '')), lower(CAST(:q AS text))) > 0
       OR strpos(lower(coalesce(CAST(x.publicationName AS text), '')), lower(CAST(:q AS text))) > 0)
