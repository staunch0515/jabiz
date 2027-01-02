-- The platform's achievements the taker holds, not revoked: the official Sponsor's (the parameter
-- qb.achievement.official-owner names them).
SELECT oa.{{QbAchievementAward.subjectId}} AS taker, CAST(oa.{{QbAchievementAward.achievementId}} AS text) AS code
FROM {{QbAchievementAward}} oa
JOIN {{SysParam}} op ON op.{{SysParam.paramKey}} = 'qb.achievement.official-owner'
    AND lower(nullif(trim(CAST(op.{{SysParam.value}} AS text)), '')) = lower(oa.{{QbAchievementAward.ownerId}})
WHERE oa.{{QbAchievementAward.subjectKind}} = 'USER'
  AND NOT EXISTS (SELECT 1 FROM {{QbAchievementAwardRevocation}} orv
                  WHERE orv.{{QbAchievementAwardRevocation.awardId}} = CAST(oa.{{QbAchievementAward.awardId}} AS text))
