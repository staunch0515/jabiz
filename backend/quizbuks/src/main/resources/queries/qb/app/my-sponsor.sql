/*---
id: qb.app.my-sponsor
description: >-
  The caller's own sponsor account as the app shows it (Q68): the company, the picture and where the onboarding
  stands; no row for a taker who is not a sponsor
entities: [QbSponsor, SecUserRole, SecRole]
datasets:
  QbSponsor: urn:jabiz:dataset:sponsor:QbSponsor
results:
  company:      { from: QbSponsor.company }
  contactName:  { from: QbSponsor.contactName }
  avatar:       { from: QbSponsor.avatar }
  reviewStatus: { from: QbSponsor.reviewStatus }
  approvedAt:   { from: QbSponsor.approvedAt }
  joined:       { kind: { type: bool } }
permissions: [qb.sponsor.app]
---*/
-- Every text in the caller's interface language (:__language, 17zz61), else its author's original (qb_text, V176/V178; the three languages, package 3).
-- The sponsor's dataset is the caller's own onboarding only (its scope: the operator's id), so nobody reads another's.
SELECT
    CASE WHEN s.{{QbSponsor.companyUntranslated}} IS TRUE THEN s.{{QbSponsor.company}}
         ELSE qb_text(CAST(s.{{QbSponsor.companyTranslations}} AS jsonb), 'company', CAST(:__language AS text),
             s.{{QbSponsor.company}}) END AS company,
    s.{{QbSponsor.contactName}}  AS contactName,
    s.{{QbSponsor.avatar}}       AS avatar,
    s.{{QbSponsor.reviewStatus}} AS reviewStatus,
    s.{{QbSponsor.approvedAt}}   AS approvedAt,
    -- joined: whether the account holds QB_SPONSOR, the Sponsor entry's registration role, so that it can sign in at
    -- the Sponsor app. An operator's own sponsor and the first launch's are approved without it and join themselves
    -- (the platform's join; the app's page offers it while this is false).
    EXISTS (SELECT 1 FROM {{SecUserRole}} ur JOIN {{SecRole}} r ON r.{{SecRole.roleId}} = ur.{{SecUserRole.roleId}}
             WHERE ur.{{SecUserRole.userId}}::text = s.{{QbSponsor.userId}}
               AND r.{{SecRole.roleCode}} = 'QB_SPONSOR' AND r.{{SecRole.enabled}}) AS joined
FROM {{QbSponsor}} s
