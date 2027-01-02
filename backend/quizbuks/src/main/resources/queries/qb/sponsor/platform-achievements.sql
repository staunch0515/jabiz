/*---
id: qb.sponsor.platform-achievements
description: "Q119r (board S11, 「有平台的某个成就」): the platform's achievements a publication's condition may name: the official Sponsor's in use (qb.achievement.official-owner; none while it is unset). What the condition's editor offers; QB_PUBLICATION_AUDIENCE_SAVE checks again"
entities: [SysParam, QbAchievement, QbSponsor, QbSponsorPage]
datasets:
  SysParam: urn:jabiz:dataset:now:SysParam
  QbAchievement: urn:jabiz:dataset:public:QbAchievement
  QbSponsor: urn:jabiz:dataset:default:QbSponsor
  QbSponsorPage: urn:jabiz:dataset:public:QbSponsorPage
results:
  kind:          { kind: { type: text } }
  valueId:       { kind: { type: text } }
  name:          { kind: { type: text } }
  original:      { kind: { type: text, maxLength: 10 } }
list:
  sorts: [valueId]
  defaultSort: { field: valueId, asc: true }
  key: [valueId]
permissions: [qb.publication.write, qb.sponsor.me]
---*/
-- Sponsors only (qb.sponsor.me), as qb.sponsor.condition-achievements: the official Sponsor's achievements are read
-- from the public view, whole. The name is the achievement's names by language (JSON), as there; original the language
-- the official Sponsor wrote it in (the three languages: their main language, else their page's, else the platform's,
-- content.QbTexts.PLATFORM_ORIGINAL), the one the editor shows a name in when it has none in the interface language.
WITH official AS (
    SELECT lower(nullif(trim(CAST(p.{{SysParam.value}} AS text)), '')) AS ownerId
    FROM {{SysParam}} p
    WHERE p.{{SysParam.paramKey}} = 'qb.achievement.official-owner'
)
SELECT 'PLATFORM_ACHIEVEMENT' AS kind, CAST(a.{{QbAchievement.achievementId}} AS text) AS valueId,
       CAST(a.{{QbAchievement.name}} AS text) AS name,
       coalesce((SELECT s.{{QbSponsor.language}} FROM {{QbSponsor}} s
                 WHERE s.{{QbSponsor.userId}} = a.{{QbAchievement.ownerId}}
                 ORDER BY (s.{{QbSponsor.reviewStatus}} = 'APPROVED') DESC LIMIT 1),
                (SELECT pg.{{QbSponsorPage.language}} FROM {{QbSponsorPage}} pg
                 WHERE pg.{{QbSponsorPage.userId}} = a.{{QbAchievement.ownerId}}),
                'zh') AS original
FROM {{QbAchievement}} a
WHERE a.{{QbAchievement.status}} = 'ACTIVE'
  AND lower(a.{{QbAchievement.ownerId}}) IN (SELECT ownerId FROM official WHERE ownerId IS NOT NULL)
