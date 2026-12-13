/*---
id: qb.system.achievement-records-due
description: "Q118d: the subjects whose achievements may be due - a Taker whose answer to an owner with a rule settled (submitted or its reward paid) from :from, and a subject with a lit record, not revoked, whose achievement they hold no award of; the items of the jobs qb.achievement-records (the last minutes) and qb.achievement-records-daily (all)"
entities: [QbAttempt, QbAchievement, QbTreeLit, QbTreeLitRevocation, QbAchievementAward, QbAchievementAwardRevocation, Erasure]
datasets:
  QbAttempt: urn:jabiz:dataset:default:QbAttempt
  QbAchievement: urn:jabiz:dataset:default:QbAchievement
  QbTreeLit: urn:jabiz:dataset:default:QbTreeLit
  QbTreeLitRevocation: urn:jabiz:dataset:default:QbTreeLitRevocation
  QbAchievementAward: urn:jabiz:dataset:default:QbAchievementAward
  QbAchievementAwardRevocation: urn:jabiz:dataset:default:QbAchievementAwardRevocation
  Erasure: urn:jabiz:dataset:platform:Erasure
params:
  from: { like: QbAttempt.submittedAt, required: true, description: The earliest settling to look at }
results:
  itemKey: { kind: { type: text, maxLength: 32 } }
  subjectKind: { kind: { type: text, maxLength: 10 } }
  subjectId: { from: QbTreeLit.subjectId }
list:
  sorts: [subjectId]
  defaultSort: { field: subjectId, asc: true }
  key: [itemKey]
permissions: [qb.tree.system]
---*/
-- The item's key is an md5 of the subject (a job's item keys are at most 36 characters). QB_ACHIEVEMENT_EVALUATE reads
-- everything again under the subject's lighting lock and writes only what is due: a subject listed with nothing due
-- costs reads, not writes. "Settled" is the later of the submission and the reward's payment (a reward paid later counts
-- Kudos then), through the expression index qb_attempt_settled_idx (V149). Surveys and answers for a Sponsor never count
-- (achievement.RecordRules#counts); the process leaves them out, the template need not.
SELECT md5(s.subjectKind || ':' || s.subjectId) AS itemKey, s.subjectKind, s.subjectId
FROM (
    SELECT DISTINCT 'USER' AS subjectKind, a.{{QbAttempt.userId}} AS subjectId
    FROM {{QbAttempt}} a
    WHERE greatest(a.{{QbAttempt.submittedAt}}, a.{{QbAttempt.rewardPaidAt}}) >= :from
      AND a.{{QbAttempt.submittedAt}} IS NOT NULL
      AND a.{{QbAttempt.onBehalfOf}} IS NULL
      AND EXISTS (SELECT 1 FROM {{QbAchievement}} r
                  WHERE (r.{{QbAchievement.ownerId}} = a.{{QbAttempt.publisherId}}
                         -- the official Sponsor's rules that count every publisher's answers (RecordRule#allPublishers)
                         OR CAST(r.{{QbAchievement.recordRule}} AS jsonb) ->> 'allPublishers' = 'true')
                    AND r.{{QbAchievement.recordRule}} IS NOT NULL
                    AND r.{{QbAchievement.status}} = 'ACTIVE')
    UNION
    SELECT DISTINCT l.{{QbTreeLit.subjectKind}}, l.{{QbTreeLit.subjectId}}
    FROM {{QbTreeLit}} l
    WHERE l.{{QbTreeLit.achievementId}} IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM {{QbTreeLitRevocation}} v
                      WHERE v.{{QbTreeLitRevocation.litId}} = CAST(l.{{QbTreeLit.litId}} AS text))
      AND NOT EXISTS (SELECT 1 FROM {{QbAchievementAward}} w
                      WHERE w.{{QbAchievementAward.subjectKind}} = l.{{QbTreeLit.subjectKind}}
                        AND w.{{QbAchievementAward.subjectId}} = l.{{QbTreeLit.subjectId}}
                        AND w.{{QbAchievementAward.achievementId}} = l.{{QbTreeLit.achievementId}}
                        AND NOT EXISTS (SELECT 1 FROM {{QbAchievementAwardRevocation}} x
                                        WHERE x.{{QbAchievementAwardRevocation.awardId}}
                                              = CAST(w.{{QbAchievementAward.awardId}} AS text)))
      -- Q118d-2: an achievement revoked by hand is never given again (AchievementBars).
      AND NOT EXISTS (SELECT 1 FROM {{QbAchievementAwardRevocation}} b
                      WHERE b.{{QbAchievementAwardRevocation.subjectKind}} = l.{{QbTreeLit.subjectKind}}
                        AND b.{{QbAchievementAwardRevocation.subjectId}} = l.{{QbTreeLit.subjectId}}
                        AND b.{{QbAchievementAwardRevocation.achievementId}} = l.{{QbTreeLit.achievementId}}
                        AND b.{{QbAchievementAwardRevocation.kind}} = 'MANUAL')
) s
WHERE NOT EXISTS (SELECT 1 FROM {{Erasure}} e WHERE CAST(e.{{Erasure.userId}} AS text) = s.subjectId)
