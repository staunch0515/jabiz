/*---
id: qb.app.staff-of
description: "The sponsor whose staff the taker is on (Q39): none, or one row"
entities: [QbSponsorStaff, QbSponsor, QbSponsorPage]
datasets:
  QbSponsorStaff: urn:jabiz:dataset:taker:QbSponsorStaff
  QbSponsor: urn:jabiz:dataset:default:QbSponsor
  QbSponsorPage: urn:jabiz:dataset:public:QbSponsorPage
results:
  sponsorId:      { from: QbSponsorStaff.sponsorId }
  sponsorCompany: { from: QbSponsor.company }
  sponsorAvatar:  { from: QbSponsor.avatar }
  sponsorHandle:  { from: QbSponsorPage.handle }
  addedAt:        { from: QbSponsorStaff.addedAt }
list:
  key: [sponsorId]
permissions: [qb.me]
---*/
-- Every text in the caller's interface language (:__language, 17zz61), else its author's original (qb_text, V176/V178; the three languages, package 3).
SELECT
    s.{{QbSponsorStaff.sponsorId}} AS sponsorId,
    CASE WHEN sp.{{QbSponsor.companyUntranslated}} IS TRUE THEN sp.{{QbSponsor.company}}
         ELSE qb_text(CAST(sp.{{QbSponsor.companyTranslations}} AS jsonb), 'company', CAST(:__language AS text),
             sp.{{QbSponsor.company}}) END AS sponsorCompany,
    sp.{{QbSponsor.avatar}}        AS sponsorAvatar,
    sp_page.{{QbSponsorPage.handle}} AS sponsorHandle,
    s.{{QbSponsorStaff.addedAt}}   AS addedAt
FROM {{QbSponsorStaff}} s
LEFT JOIN {{QbSponsor}} sp ON sp.{{QbSponsor.userId}} = s.{{QbSponsorStaff.sponsorId}}
LEFT JOIN {{QbSponsorPage}} sp_page ON sp_page.{{QbSponsorPage.userId}} = sp.{{QbSponsor.userId}}
