-- The achievements of the publication's own Sponsor the taker holds, not revoked.
SELECT hw.{{QbAchievementAward.subjectId}} AS taker, CAST(hw.{{QbAchievementAward.achievementId}} AS text) AS code,
       hw.{{QbAchievementAward.ownerId}} AS owner
FROM {{QbAchievementAward}} hw
WHERE hw.{{QbAchievementAward.subjectKind}} = 'USER'
  AND hw.{{QbAchievementAward.ownerId}} IN (SELECT q.a_owner FROM asked q WHERE q.a_key = 'hereAchievement')
  AND NOT EXISTS (SELECT 1 FROM {{QbAchievementAwardRevocation}} hwr
                  WHERE hwr.{{QbAchievementAwardRevocation.awardId}} = CAST(hw.{{QbAchievementAward.awardId}} AS text))
