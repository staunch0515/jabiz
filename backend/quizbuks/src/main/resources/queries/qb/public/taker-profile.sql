/*---
id: qb.public.taker-profile
description: >-
  D-Q77-5b (board ⑮b): the head of a taker's public page as anybody sees it, one row: the name in the profile now, when
  the profile was made (the page shows the month) and how many times they passed; none when the page is off or the
  name unknown. Nothing of the attempts but that count: no failed ones, no scores, no publications.
access: public
cacheSeconds: 60
timeoutMs: 2000
entities: [QbUserSettings, QbProfile, QbAttempt]
datasets:
  QbUserSettings: urn:jabiz:dataset:public:QbUserSettings
  QbProfile: urn:jabiz:dataset:public:QbProfile
  QbAttempt: urn:jabiz:dataset:public-passes:QbAttempt
params:
  handle: { like: QbUserSettings.publicHandle, required: true, description: The page's name (lowercase) }
results:
  handle:      { from: QbUserSettings.publicHandle }
  displayName: { from: QbProfile.displayName }
  joinedAt:    { from: QbProfile.createdAt }
  passed:      { kind: { type: numeric, precision: 9, scale: 0 } }
list:
  sorts: [handle]
  defaultSort: { field: handle, asc: true }
  key: [handle]
---*/
-- The settings dataset holds the pages that are on only (its fixed scope), the attempts dataset the passed ones only;
-- no user id leaves the template. A Sponsor's challenge attempts (onBehalfOf) are the Sponsor app's, as in
-- qb.app.activity, and do not count.
SELECT s.{{QbUserSettings.publicHandle}} AS handle,
       p.{{QbProfile.displayName}}       AS displayName,
       p.{{QbProfile.createdAt}}         AS joinedAt,
       CAST((SELECT count(*) FROM {{QbAttempt}} a
             WHERE a.{{QbAttempt.userId}} = s.{{QbUserSettings.userId}}
               AND a.{{QbAttempt.onBehalfOf}} IS NULL) AS numeric(9, 0)) AS passed
FROM {{QbUserSettings}} s
JOIN {{QbProfile}} p ON p.{{QbProfile.userId}} = s.{{QbUserSettings.userId}}
WHERE s.{{QbUserSettings.publicHandle}} = :handle
