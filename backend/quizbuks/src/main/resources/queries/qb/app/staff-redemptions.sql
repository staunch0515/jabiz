/*---
id: qb.app.staff-redemptions
description: "At the counter of the sponsor whose staff the taker is on (Q39), newest first: the claims to answer and the prizes the taker handed over"
entities: [QbSponsorStaff, QbRedemption, QbPublicationCard, QbProfile]
datasets:
  QbSponsorStaff: urn:jabiz:dataset:taker:QbSponsorStaff
  QbRedemption: urn:jabiz:dataset:default:QbRedemption
  QbPublicationCard: urn:jabiz:dataset:default:QbPublicationCard
  QbProfile: urn:jabiz:dataset:default:QbProfile
params:
  since: { like: QbRedemption.dueAt, description: "Only prizes claimed or collected at or after this time (the day's list)" }
results:
  redemptionId:    { from: QbRedemption.redemptionId }
  code:            { from: QbRedemption.code }
  publicationName: { from: QbPublicationCard.name }
  sourceKind:      { from: QbRedemption.sourceKind }
  takerName:       { from: QbProfile.displayName }
  description:     { from: QbRedemption.description }
  prizeName:       { from: QbPublicationCard.prizeName }
  status:          { from: QbRedemption.status }
  claimedAt:       { from: QbRedemption.claimedAt }
  confirmBy:       { from: QbRedemption.confirmBy }
  redeemedAt:      { from: QbRedemption.redeemedAt }
list:
  filters: [status, claimedAt, redeemedAt]
  sorts:   [claimedAt, redeemedAt]
  defaultSort: { field: claimedAt, asc: false }
  key: [redemptionId]
permissions: [qb.me]
---*/
-- Every text in the caller's interface language (:__language, 17zz61), else its author's original (qb_text, V176/V178; the three languages, package 3).
-- Q89b-1: a sponsor's counter hands over its own prizes and the other sponsors' benefits it provides (fulfillerId).
-- The staff dataset is the caller's own place (none: no rows, and s.userId is the caller); the sponsor's prizes are read
-- through it. A staff member sees what the counter needs (D-Q39-3): the claims waiting for an answer, and the prizes they
-- handed over themselves; not the sponsor's history, nor what others handed over.
SELECT
    r.{{QbRedemption.sourceKind}}     AS sourceKind,
    r.{{QbRedemption.redemptionId}}  AS redemptionId,
    r.{{QbRedemption.code}}          AS code,
    qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'name', CAST(:__language AS text), CAST(c.{{QbPublicationCard.name}} AS text)) AS publicationName,
    -- Q121e (the requester 2026-12-03): a staff member sees the taker's name as its first character and "**".
    left(p.{{QbProfile.displayName}}, 1) || '**' AS takerName,
    qb_text(CAST(r.{{QbRedemption.descriptionTranslations}} AS jsonb), CAST(NULL AS text), CAST(:__language AS text), CAST(r.{{QbRedemption.description}} AS text)) AS description,
    -- Q123e: the prize's name (a referral's prize is described by the referral).
    CASE WHEN r.{{QbRedemption.sourceKind}} IS DISTINCT FROM 'REFERRAL' THEN qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'prizeName', CAST(:__language AS text), CAST(c.{{QbPublicationCard.prizeName}} AS text)) END AS prizeName,
    r.{{QbRedemption.status}}        AS status,
    r.{{QbRedemption.claimedAt}}     AS claimedAt,
    r.{{QbRedemption.confirmBy}}     AS confirmBy,
    r.{{QbRedemption.redeemedAt}}    AS redeemedAt
FROM {{QbSponsorStaff}} s
JOIN {{QbRedemption}} r ON r.{{QbRedemption.publisherKind}} = 'SPONSOR'
                       AND coalesce(r.{{QbRedemption.fulfillerId}}, r.{{QbRedemption.publisherId}}) = s.{{QbSponsorStaff.sponsorId}}
JOIN {{QbPublicationCard}} c ON c.{{QbPublicationCard.publicationId}} = r.{{QbRedemption.publicationId}}
LEFT JOIN {{QbProfile}} p ON p.{{QbProfile.userId}} = r.{{QbRedemption.userId}}
WHERE (r.{{QbRedemption.status}} = 'CLAIMED' OR r.{{QbRedemption.redeemedBy}} = s.{{QbSponsorStaff.userId}})
  AND (CAST(:since AS timestamptz) IS NULL
       OR r.{{QbRedemption.claimedAt}} >= :since OR r.{{QbRedemption.redeemedAt}} >= :since)
