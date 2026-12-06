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
SELECT
    s.{{QbSponsorStaff.sponsorId}} AS sponsorId,
    sp.{{QbSponsor.company}}       AS sponsorCompany,
    sp.{{QbSponsor.avatar}}        AS sponsorAvatar,
    sp_page.{{QbSponsorPage.handle}} AS sponsorHandle,
    s.{{QbSponsorStaff.addedAt}}   AS addedAt
FROM {{QbSponsorStaff}} s
LEFT JOIN {{QbSponsor}} sp ON sp.{{QbSponsor.userId}} = s.{{QbSponsorStaff.sponsorId}}
LEFT JOIN {{QbSponsorPage}} sp_page ON sp_page.{{QbSponsorPage.userId}} = sp.{{QbSponsor.userId}}
