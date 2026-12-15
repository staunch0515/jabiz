/*---
id: qb.app.redemptions
description: "The taker's own prizes to collect at a sponsor's place (Q22b), newest first"
entities: [QbRedemption, QbPublicationCard, QbSponsor]
datasets:
  QbRedemption: urn:jabiz:dataset:taker:QbRedemption
  QbPublicationCard: urn:jabiz:dataset:default:QbPublicationCard
  QbSponsor: urn:jabiz:dataset:default:QbSponsor
params:
  open: { kind: { type: bool }, description: Only prizes not collected yet (due or claimed) }
results:
  redemptionId:    { from: QbRedemption.redemptionId }
  attemptId:       { from: QbRedemption.attemptId }
  sourceKind:      { from: QbRedemption.sourceKind }
  code:            { from: QbRedemption.code }
  publicationId:   { from: QbRedemption.publicationId }
  publicationName: { from: QbPublicationCard.name }
  sponsorCompany:  { from: QbSponsor.company }
  amount:          { from: QbRedemption.amount }
  description:     { from: QbRedemption.description }
  prizeName:       { from: QbPublicationCard.prizeName }
  status:          { from: QbRedemption.status }
  dueAt:           { from: QbRedemption.dueAt }
  expiresAt:       { from: QbRedemption.expiresAt }
  claimedAt:       { from: QbRedemption.claimedAt }
  confirmBy:       { from: QbRedemption.confirmBy }
  redeemedAt:      { from: QbRedemption.redeemedAt }
list:
  filters: [status, dueAt]
  sorts:   [dueAt, expiresAt, amount, status]
  defaultSort: { field: dueAt, asc: false }
  key: [redemptionId]
permissions: [qb.me]
---*/
-- Every text in the caller's interface language (:__language, 17zz61), else its author's original (qb_text, V176/V178; the three languages, package 3).
SELECT
    r.{{QbRedemption.redemptionId}}  AS redemptionId,
    r.{{QbRedemption.attemptId}}     AS attemptId,
    r.{{QbRedemption.sourceKind}}     AS sourceKind,
    r.{{QbRedemption.code}}          AS code,
    r.{{QbRedemption.publicationId}} AS publicationId,
    qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'name', CAST(:__language AS text), CAST(c.{{QbPublicationCard.name}} AS text)) AS publicationName,
    CASE WHEN sp.{{QbSponsor.companyUntranslated}} IS TRUE THEN sp.{{QbSponsor.company}}
         ELSE qb_text(CAST(sp.{{QbSponsor.companyTranslations}} AS jsonb), 'company', CAST(:__language AS text),
             sp.{{QbSponsor.company}}) END AS sponsorCompany,
    r.{{QbRedemption.amount}}        AS amount,
    qb_text(CAST(r.{{QbRedemption.descriptionTranslations}} AS jsonb), CAST(NULL AS text), CAST(:__language AS text), CAST(r.{{QbRedemption.description}} AS text)) AS description,
    -- Q123e: the prize's name (a referral's prize is described by the referral).
    CASE WHEN r.{{QbRedemption.sourceKind}} IS DISTINCT FROM 'REFERRAL' THEN qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'prizeName', CAST(:__language AS text), CAST(c.{{QbPublicationCard.prizeName}} AS text)) END AS prizeName,
    r.{{QbRedemption.status}}        AS status,
    r.{{QbRedemption.dueAt}}         AS dueAt,
    r.{{QbRedemption.expiresAt}}     AS expiresAt,
    r.{{QbRedemption.claimedAt}}     AS claimedAt,
    r.{{QbRedemption.confirmBy}}     AS confirmBy,
    r.{{QbRedemption.redeemedAt}}    AS redeemedAt
FROM {{QbRedemption}} r
JOIN {{QbPublicationCard}} c ON c.{{QbPublicationCard.publicationId}} = r.{{QbRedemption.publicationId}}
LEFT JOIN {{QbSponsor}} sp ON sp.{{QbSponsor.userId}} = r.{{QbRedemption.publisherId}}
WHERE (CAST(:open AS boolean) IS NULL OR CAST(:open AS boolean) = false
       OR r.{{QbRedemption.status}} IN ('DUE', 'CLAIMED'))
