/*---
id: qb.sponsor.benefit-catalog
description: >-
  Q89a (D-Q89-3): the benefits sponsors list, for a Sponsor to whom a benefit role is open (Q125: their operator opened it; none otherwise),
  newest first; with the provider's company and the caller's conversation about each
entities: [QbBenefitOffer, QbBenefitConversation, QbSponsor, QbSponsorFeature]
datasets:
  QbBenefitOffer: urn:jabiz:dataset:default:QbBenefitOffer
  QbBenefitConversation: urn:jabiz:dataset:sponsor:QbBenefitConversation
  QbSponsor: urn:jabiz:dataset:default:QbSponsor
  QbSponsorFeature: urn:jabiz:dataset:me:QbSponsorFeature
params:
  kind:    { kind: { type: text, maxLength: 10 }, description: "Only benefits of this kind" }
  q:       { kind: { type: text, maxLength: 100 }, description: "Only benefits whose name or provider contains this text" }
  offerId: { kind: { type: text, maxLength: 36 }, description: "Only this benefit (its page)" }
results:
  offerId:         { from: QbBenefitOffer.offerId }
  providerCompany: { from: QbSponsor.company }
  kind:            { from: QbBenefitOffer.kind }
  name:            { from: QbBenefitOffer.name }
  description:     { from: QbBenefitOffer.description }
  image1:          { from: QbBenefitOffer.image1 }
  image2:          { from: QbBenefitOffer.image2 }
  image3:          { from: QbBenefitOffer.image3 }
  image4:          { from: QbBenefitOffer.image4 }
  unitValue:       { from: QbBenefitOffer.unitValue }
  pickupAddress:   { from: QbBenefitOffer.pickupAddress }
  pickupHours:     { from: QbBenefitOffer.pickupHours }
  terms:           { from: QbBenefitOffer.terms }
  editedAt:        { from: QbBenefitOffer.editedAt }
  conversationId:  { from: QbBenefitConversation.conversationId }
list:
  filters: [kind]
  sorts:   [editedAt, name, unitValue]
  defaultSort: { field: editedAt, asc: false }
  key: [offerId]
permissions: [qb.benefit.use]
---*/
-- Only the listed benefits (the caller's own too: buying one's own is refused by the processes), and only while either
-- benefit role is open to the caller.
-- A provider whose onboarding is gone (an erased account) is not shown. The text is found as written: strpos takes
-- it literally.
WITH held AS (
    -- Q125: either benefit role open to the caller (reward.SponsorFeatureGrants's rule, as qb.sponsor.benefit-access).
    SELECT 1 AS yes
    FROM {{QbSponsorFeature}} f
    WHERE f.{{QbSponsorFeature.feature}} IN ('BENEFIT_PROVIDER', 'BENEFIT_SPONSOR')
      AND f.{{QbSponsorFeature.status}} = 'GRANTED'
    LIMIT 1
)
SELECT
    o.{{QbBenefitOffer.offerId}}       AS offerId,
    sp.{{QbSponsor.company}}           AS providerCompany,
    o.{{QbBenefitOffer.kind}}          AS kind,
    o.{{QbBenefitOffer.name}}          AS name,
    o.{{QbBenefitOffer.description}}   AS description,
    o.{{QbBenefitOffer.image1}}        AS image1,
    o.{{QbBenefitOffer.image2}}        AS image2,
    o.{{QbBenefitOffer.image3}}        AS image3,
    o.{{QbBenefitOffer.image4}}        AS image4,
    o.{{QbBenefitOffer.unitValue}}     AS unitValue,
    o.{{QbBenefitOffer.pickupAddress}} AS pickupAddress,
    o.{{QbBenefitOffer.pickupHours}}   AS pickupHours,
    o.{{QbBenefitOffer.terms}}         AS terms,
    o.{{QbBenefitOffer.editedAt}}      AS editedAt,
    c.{{QbBenefitConversation.conversationId}} AS conversationId
FROM {{QbBenefitOffer}} o
JOIN held ON true
JOIN {{QbSponsor}} sp ON sp.{{QbSponsor.userId}} = o.{{QbBenefitOffer.providerId}}
LEFT JOIN {{QbBenefitConversation}} c ON c.{{QbBenefitConversation.offerId}} = o.{{QbBenefitOffer.offerId}}
WHERE o.{{QbBenefitOffer.status}} = 'LISTED'
  AND (CAST(:kind AS text) IS NULL OR o.{{QbBenefitOffer.kind}} = CAST(:kind AS text))
  AND (CAST(:offerId AS text) IS NULL OR o.{{QbBenefitOffer.offerId}} = CAST(:offerId AS text))
  AND (CAST(:q AS text) IS NULL OR strpos(lower(o.{{QbBenefitOffer.name}}), lower(CAST(:q AS text))) > 0
       OR strpos(lower(coalesce(sp.{{QbSponsor.company}}, '')), lower(CAST(:q AS text))) > 0)
