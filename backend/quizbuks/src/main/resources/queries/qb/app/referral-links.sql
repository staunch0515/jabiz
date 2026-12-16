/*---
id: qb.app.referral-links
description: "The referrer's own links (Q70): the quiz, its referral reward and the places left, newest first; Q123b (board ⑳): its cover and Sponsor, how many the caller brought passed (their referral rewarded) and what the caller got (the rewards' worth in Kudos)"
entities: [QbReferralLink, QbReferral, QbPublicationCard, QbSponsor]
datasets:
  QbReferralLink: urn:jabiz:dataset:referrer:QbReferralLink
  QbReferral: urn:jabiz:dataset:default:QbReferral
  QbPublicationCard: urn:jabiz:dataset:default:QbPublicationCard
  QbSponsor: urn:jabiz:dataset:default:QbSponsor
params:
  languages: { kind: { type: text, maxLength: 20 }, description: "No longer read (2026-12-14): the cover is that of the caller's interface language when the card offers it, else its own. Still accepted from clients that send it" }
results:
  linkId:          { from: QbReferralLink.linkId }
  linkKey:         { from: QbReferralLink.linkKey }
  publicationId:   { from: QbReferralLink.publicationId }
  publicationName: { from: QbPublicationCard.name }
  referral:        { from: QbPublicationCard.referral }
  referralDescription: { kind: { type: text, maxLength: 500 } }
  status:          { from: QbPublicationCard.status }
  endAt:           { from: QbPublicationCard.endAt }
  createdAt:       { from: QbReferralLink.createdAt }
  placesLeft:      { kind: { type: numeric, precision: 5, scale: 0 } }
  broughtByMe:     { kind: { type: numeric, precision: 5, scale: 0 } }
  passedByMe:      { kind: { type: numeric, precision: 5, scale: 0 } }
  rewardWorth:     { kind: { type: numeric, precision: 12, scale: 0 } }
  cover:           { from: QbPublicationCard.cover }
  sponsorName:     { from: QbSponsor.company }
list:
  sorts:   [createdAt]
  defaultSort: { field: createdAt, asc: false }
  key: [linkId]
permissions: [qb.me]
---*/
-- The places left: the quota less the publication's referrals that hold one (referred, rewarded); how many the caller
-- brought, of every status (the limit of D-Q70-19b counts them all).
SELECT
    l.{{QbReferralLink.linkId}}        AS linkId,
    l.{{QbReferralLink.linkKey}}       AS linkKey,
    l.{{QbReferralLink.publicationId}} AS publicationId,
    -- The names in the interface language, else as written (the one rule; package 3).
    qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'name', CAST(:__language AS text),
        c.{{QbPublicationCard.name}}) AS publicationName,
    c.{{QbPublicationCard.referral}}   AS referral,
    -- The reward's description in the interface language, else as the Sponsor wrote it (2026-12-16).
    qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'referralDescription', CAST(:__language AS text),
        CAST(c.{{QbPublicationCard.referral}} AS jsonb) ->> 'description') AS referralDescription,
    c.{{QbPublicationCard.status}}     AS status,
    c.{{QbPublicationCard.endAt}}      AS endAt,
    l.{{QbReferralLink.createdAt}}     AS createdAt,
    CASE WHEN c.{{QbPublicationCard.referral}} IS NULL THEN 0
         ELSE greatest(0, CAST(CAST(c.{{QbPublicationCard.referral}} AS jsonb) ->> 'quota' AS int)
             - (SELECT count(*) FROM {{QbReferral}} q
                WHERE q.{{QbReferral.publicationId}} = l.{{QbReferralLink.publicationId}}
                  AND q.{{QbReferral.status}} IN ('REFERRED', 'REWARDED'))) END AS placesLeft,
    (SELECT count(*) FROM {{QbReferral}} q
     WHERE q.{{QbReferral.linkId}} = l.{{QbReferralLink.linkId}}) AS broughtByMe,
    -- Q123b: a friend who passed is a referral rewarded (the reward is what passing earns the referrer).
    (SELECT count(*) FROM {{QbReferral}} q
     WHERE q.{{QbReferral.linkId}} = l.{{QbReferralLink.linkId}} AND q.{{QbReferral.status}} = 'REWARDED') AS passedByMe,
    (SELECT coalesce(sum(q.{{QbReferral.amount}}), 0) FROM {{QbReferral}} q
     WHERE q.{{QbReferral.linkId}} = l.{{QbReferralLink.linkId}} AND q.{{QbReferral.status}} = 'REWARDED') AS rewardWorth,
    -- Q123b: the cover of the language shown (as qb.app.feed: the caller's interface language when the card offers it,
    -- 2026-12-14), else the card's. :languages is accepted from clients still sending it, and not read.
    coalesce(CASE (SELECT CAST(:__language AS text)
                   WHERE CAST(:__language AS text) = ANY(string_to_array(coalesce(c.{{QbPublicationCard.languages}},
                                                            c.{{QbPublicationCard.language}}), ','))
                     AND (CAST(:languages AS text) IS NULL OR CAST(:languages AS text) IS NOT NULL))
                  WHEN 'ja' THEN c.{{QbPublicationCard.coverJa}} WHEN 'zh' THEN c.{{QbPublicationCard.coverZh}}
                  WHEN 'en' THEN c.{{QbPublicationCard.coverEn}} END, c.{{QbPublicationCard.cover}}) AS cover,
    (SELECT CASE WHEN s.{{QbSponsor.companyUntranslated}} IS TRUE THEN s.{{QbSponsor.company}}
                 ELSE qb_text(CAST(s.{{QbSponsor.companyTranslations}} AS jsonb), 'company', CAST(:__language AS text),
                     s.{{QbSponsor.company}}) END FROM {{QbSponsor}} s
     WHERE s.{{QbSponsor.userId}} = c.{{QbPublicationCard.publisherId}}
       AND s.{{QbSponsor.reviewStatus}} = 'APPROVED' LIMIT 1) AS sponsorName
FROM {{QbReferralLink}} l
LEFT JOIN {{QbPublicationCard}} c
    ON CAST(c.{{QbPublicationCard.publicationId}} AS text) = l.{{QbReferralLink.publicationId}}
