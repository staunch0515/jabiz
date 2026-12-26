/*---
id: qb.app.criterion-sponsors
description: "Q119d: the Sponsors whose custom items the caller has answered (the profile's 'Answers for Sponsors'): each with how many of their active items are answered (a Sponsor whose answered items are all disabled is listed too, with none), and the way to their page of questions (their page's handle, else one of their publications); never the Sponsor's id"
entities: [QbProfileAttribute, QbSponsorCriterion, QbSponsor, QbSponsorPage, QbPublicationCard]
datasets:
  QbProfileAttribute: urn:jabiz:dataset:me:QbProfileAttribute
  QbSponsorCriterion: urn:jabiz:dataset:default:QbSponsorCriterion
  QbSponsor: urn:jabiz:dataset:default:QbSponsor
  QbSponsorPage: urn:jabiz:dataset:public:QbSponsorPage
  QbPublicationCard: urn:jabiz:dataset:default:QbPublicationCard
results:
  sponsorCompany: { from: QbSponsor.company }
  sponsorAvatar:  { from: QbSponsor.avatar }
  sponsorHandle:  { from: QbSponsorPage.handle }
  publicationId:  { from: QbPublicationCard.publicationId }
  answered:       { kind: { type: numeric, precision: 4, scale: 0 } }
  active:         { kind: { type: numeric, precision: 4, scale: 0 } }
list:
  sorts: [sponsorCompany]
  defaultSort: { field: sponsorCompany, asc: true }
  key: [sponsorCompany, sponsorHandle, publicationId]
permissions: [qb.me]
---*/
-- Every text in the caller's interface language (:__language, 17zz61), else its author's original (qb_text, V176/V178; the three languages, package 3).
-- The caller's answers (the view holds their own rows only) by the item's owner, a disabled item's too (they still
-- decide the publications that froze it, and can be cleared). A Sponsor without a published page is reached through
-- their latest publication's card; with neither, no way (the row still says what was answered).
WITH mine AS (
    SELECT i.{{QbSponsorCriterion.ownerId}} AS owner_id,
           count(DISTINCT CASE WHEN i.{{QbSponsorCriterion.status}} = 'ACTIVE'
                               THEN pa.{{QbProfileAttribute.criterionKey}} END) AS answered
    FROM {{QbProfileAttribute}} pa
    JOIN {{QbSponsorCriterion}} i ON i.{{QbSponsorCriterion.criterionKey}} = pa.{{QbProfileAttribute.criterionKey}}
    GROUP BY i.{{QbSponsorCriterion.ownerId}})
SELECT CASE WHEN sp.{{QbSponsor.companyUntranslated}} IS TRUE THEN sp.{{QbSponsor.company}}
            ELSE qb_text(CAST(sp.{{QbSponsor.companyTranslations}} AS jsonb), 'company', CAST(:__language AS text),
                sp.{{QbSponsor.company}}) END AS sponsorCompany,
       sp.{{QbSponsor.avatar}} AS sponsorAvatar,
       (SELECT pg.{{QbSponsorPage.handle}} FROM {{QbSponsorPage}} pg WHERE pg.{{QbSponsorPage.userId}} = m.owner_id)
           AS sponsorHandle,
       (SELECT c.{{QbPublicationCard.publicationId}} FROM {{QbPublicationCard}} c
        WHERE c.{{QbPublicationCard.publisherId}} = m.owner_id AND c.{{QbPublicationCard.publisherKind}} = 'SPONSOR'
          -- S11q: never a link-only one (it is reached from its QR code or link only).
          AND c.{{QbPublicationCard.placement}} = 'FEED'
          -- Q127: a video publication is in no list yet (its own lists come with the takers' pages, package C).
          AND c.{{QbPublicationCard.kind}} <> 'VIDEO'
        ORDER BY c.{{QbPublicationCard.startAt}} DESC, c.{{QbPublicationCard.publicationId}} LIMIT 1) AS publicationId,
       m.answered AS answered,
       (SELECT count(*) FROM {{QbSponsorCriterion}} a
        WHERE a.{{QbSponsorCriterion.ownerId}} = m.owner_id AND a.{{QbSponsorCriterion.status}} = 'ACTIVE') AS active
FROM mine m
JOIN {{QbSponsor}} sp ON sp.{{QbSponsor.userId}} = m.owner_id AND sp.{{QbSponsor.reviewStatus}} = 'APPROVED'
