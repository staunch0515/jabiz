/*---
id: qb.app.prizes
description: "F-F4: the taker's own prizes of all three kinds - to collect at a sponsor's place, owed in cash, digital - newest first, with whether each is still open"
entities: [QbRedemption, QbCashReward, QbDigitalPrize, QbPublicationCard, QbSponsor, QbSponsorPage]
datasets:
  QbRedemption: urn:jabiz:dataset:taker:QbRedemption
  QbCashReward: urn:jabiz:dataset:taker:QbCashReward
  QbDigitalPrize: urn:jabiz:dataset:taker:QbDigitalPrize
  QbPublicationCard: urn:jabiz:dataset:default:QbPublicationCard
  QbSponsor: urn:jabiz:dataset:default:QbSponsor
  QbSponsorPage: urn:jabiz:dataset:public:QbSponsorPage
params:
  open: { kind: { type: bool }, description: "Only prizes that still need something (to collect, to confirm, to settle); without it every prize" }
  q:    { kind: { type: text, maxLength: 100 }, description: "Only prizes whose prize name, quiz name or Sponsor's name contains this text, in any of the three languages (⑨'s search)" }
results:
  kind:            { kind: { type: text, maxLength: 10 } }
  prizeId:         { from: QbRedemption.redemptionId }
  attemptId:       { from: QbRedemption.attemptId }
  sourceKind:      { from: QbRedemption.sourceKind }
  code:            { from: QbRedemption.code }
  publicationId:   { from: QbRedemption.publicationId }
  publicationName: { from: QbPublicationCard.name }
  sponsorCompany:  { from: QbSponsor.company }
  sponsorAvatar:   { from: QbSponsor.avatar }
  sponsorHandle:   { from: QbSponsorPage.handle }
  amount:          { from: QbRedemption.amount }
  description:     { from: QbRedemption.description }
  prizeName:       { from: QbPublicationCard.prizeName }
  status:          { kind: { type: text, maxLength: 20 } }
  dueAt:           { from: QbRedemption.dueAt }
  expiresAt:       { from: QbRedemption.expiresAt }
  confirmBy:       { from: QbRedemption.confirmBy }
  redeemedAt:      { from: QbRedemption.redeemedAt }
  sendBy:          { from: QbDigitalPrize.sendBy }
  kindOrder:       { kind: { type: numeric, precision: 1, scale: 0 } }
list:
  filters: [kind, prizeId, status, dueAt]
  sorts:   [kindOrder, dueAt, amount, status]
  defaultSort: { field: dueAt, asc: false }
  key: [kind, prizeId]
permissions: [qb.me]
---*/
-- Every text in the caller's interface language (:__language, 17zz61), else its author's original (qb_text, V176/V178; the three languages, package 3).
-- The App's "to collect" (F-F4): one list for the "Answered" area's tab, its two badges, the numbers of "Me" and the
-- pass shown at the counter, so that they all say the same. A prize is open by the same conditions as the lists it
-- joins: to collect (qb.app.redemptions: due or claimed), cash (qb.app.cash-rewards: due, marked paid, overdue or
-- disputed), digital (due, delivered, overdue or disputed; a delivered one is confirmed by the task after confirmBy).
-- The prizes a referral earned (sourceKind) are in, as in those lists. Only the caller's own, by the taker datasets.
WITH prizes AS (
    SELECT 'REDEEM' AS kind, r.{{QbRedemption.redemptionId}} AS prizeId, r.{{QbRedemption.attemptId}} AS attemptId,
           r.{{QbRedemption.sourceKind}} AS sourceKind, r.{{QbRedemption.code}} AS code,
           r.{{QbRedemption.publicationId}} AS publicationId,
           r.{{QbRedemption.publisherId}} AS publisherId, r.{{QbRedemption.amount}} AS amount,
           qb_text(CAST(r.{{QbRedemption.descriptionTranslations}} AS jsonb), CAST(NULL AS text), CAST(:__language AS text), CAST(r.{{QbRedemption.description}} AS text)) AS description, CAST(r.{{QbRedemption.status}} AS text) AS status,
           r.{{QbRedemption.dueAt}} AS dueAt, r.{{QbRedemption.expiresAt}} AS expiresAt,
           r.{{QbRedemption.confirmBy}} AS confirmBy, r.{{QbRedemption.redeemedAt}} AS redeemedAt,
           CAST(NULL AS timestamptz) AS sendBy,
           r.{{QbRedemption.status}} IN ('DUE', 'CLAIMED') AS isOpen,
           CAST(r.{{QbRedemption.descriptionTranslations}} AS jsonb) AS descriptionTexts,
           CAST(r.{{QbRedemption.description}} AS text) AS descriptionOriginal
    FROM {{QbRedemption}} r
    UNION ALL
    SELECT 'CASH', c.{{QbCashReward.cashRewardId}}, c.{{QbCashReward.attemptId}}, c.{{QbCashReward.sourceKind}},
           c.{{QbCashReward.code}}, c.{{QbCashReward.publicationId}}, c.{{QbCashReward.publisherId}}, c.{{QbCashReward.amount}},
           CAST(NULL AS text), CAST(c.{{QbCashReward.status}} AS text), c.{{QbCashReward.dueAt}},
           CAST(NULL AS timestamptz), c.{{QbCashReward.confirmBy}}, CAST(NULL AS timestamptz), CAST(NULL AS timestamptz),
           c.{{QbCashReward.status}} IN ('DUE', 'MARKED_PAID', 'OVERDUE', 'DISPUTED'),
           CAST(NULL AS jsonb), CAST(NULL AS text)
    FROM {{QbCashReward}} c
    UNION ALL
    SELECT 'DIGITAL', d.{{QbDigitalPrize.digitalPrizeId}}, d.{{QbDigitalPrize.attemptId}}, d.{{QbDigitalPrize.sourceKind}},
           CAST(NULL AS text), d.{{QbDigitalPrize.publicationId}}, d.{{QbDigitalPrize.publisherId}}, d.{{QbDigitalPrize.amount}},
           qb_text(CAST(d.{{QbDigitalPrize.descriptionTranslations}} AS jsonb), CAST(NULL AS text), CAST(:__language AS text), CAST(d.{{QbDigitalPrize.description}} AS text)), CAST(d.{{QbDigitalPrize.status}} AS text), d.{{QbDigitalPrize.dueAt}},
           CAST(NULL AS timestamptz), d.{{QbDigitalPrize.confirmBy}}, CAST(NULL AS timestamptz), d.{{QbDigitalPrize.sendBy}},
           d.{{QbDigitalPrize.status}} IN ('DUE', 'DELIVERED', 'OVERDUE', 'DISPUTED'),
           CAST(d.{{QbDigitalPrize.descriptionTranslations}} AS jsonb), CAST(d.{{QbDigitalPrize.description}} AS text)
    FROM {{QbDigitalPrize}} d)
SELECT p.kind AS kind, p.prizeId AS prizeId, p.attemptId AS attemptId, p.sourceKind AS sourceKind, p.code AS code,
       p.publicationId AS publicationId, qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'name', CAST(:__language AS text), CAST(c.{{QbPublicationCard.name}} AS text)) AS publicationName,
       CASE WHEN sp.{{QbSponsor.companyUntranslated}} IS TRUE THEN sp.{{QbSponsor.company}}
        ELSE qb_text(CAST(sp.{{QbSponsor.companyTranslations}} AS jsonb), 'company', CAST(:__language AS text),
            sp.{{QbSponsor.company}}) END AS sponsorCompany, sp.{{QbSponsor.avatar}} AS sponsorAvatar,
       sp_page.{{QbSponsorPage.handle}} AS sponsorHandle, p.amount AS amount, p.description AS description,
       p.status AS status, p.dueAt AS dueAt, p.expiresAt AS expiresAt, p.confirmBy AS confirmBy, p.redeemedAt AS redeemedAt,
       p.sendBy AS sendBy,
       -- ⑨ (v226) lists cash first, then the prizes to collect, then the digital ones.
       CASE p.kind WHEN 'CASH' THEN 1 WHEN 'REDEEM' THEN 2 ELSE 3 END AS kindOrder,
       -- Q123e: the prize's name (a referral's prize is the referral's own, described by its description).
       CASE WHEN p.kind <> 'CASH' AND p.sourceKind IS DISTINCT FROM 'REFERRAL'
            THEN qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'prizeName', CAST(:__language AS text), CAST(c.{{QbPublicationCard.prizeName}} AS text)) END AS prizeName
FROM prizes p
JOIN {{QbPublicationCard}} c ON c.{{QbPublicationCard.publicationId}} = p.publicationId
LEFT JOIN {{QbSponsor}} sp ON sp.{{QbSponsor.userId}} = p.publisherId
LEFT JOIN {{QbSponsorPage}} sp_page ON sp_page.{{QbSponsorPage.userId}} = sp.{{QbSponsor.userId}}
WHERE (CAST(:open AS boolean) IS NULL OR CAST(:open AS boolean) = false OR p.isOpen)
  -- ⑨'s search: the text taken literally (strpos, so % and _ are no wildcards), case ignored, in each of the three
  -- languages and the originals, whatever the caller's interface language: the prize's name (a referral's and an
  -- older publication's by its description), the quiz's name and the Sponsor's.
  AND (CAST(:q AS text) IS NULL OR strpos(lower(concat_ws(chr(10),
           c.{{QbPublicationCard.prizeName}}, c.{{QbPublicationCard.name}}, p.descriptionOriginal, sp.{{QbSponsor.company}},
           qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'prizeName', 'zh', NULL),
           qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'prizeName', 'ja', NULL),
           qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'prizeName', 'en', NULL),
           qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'name', 'zh', NULL),
           qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'name', 'ja', NULL),
           qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'name', 'en', NULL),
           qb_text(p.descriptionTexts, CAST(NULL AS text), 'zh', NULL),
           qb_text(p.descriptionTexts, CAST(NULL AS text), 'ja', NULL),
           qb_text(p.descriptionTexts, CAST(NULL AS text), 'en', NULL),
           qb_text(CAST(sp.{{QbSponsor.companyTranslations}} AS jsonb), 'company', 'zh', NULL),
           qb_text(CAST(sp.{{QbSponsor.companyTranslations}} AS jsonb), 'company', 'ja', NULL),
           qb_text(CAST(sp.{{QbSponsor.companyTranslations}} AS jsonb), 'company', 'en', NULL))),
         lower(CAST(:q AS text))) > 0)
