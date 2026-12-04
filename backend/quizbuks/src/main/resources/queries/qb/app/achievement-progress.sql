/*---
id: qb.app.achievement-progress
description: "Q118d (board ⑲ \"快得到的\"): the achievements with a rule on the answers that the caller does not hold and has started on - an owner whose publications they answered (the counts QbAchievementTally keeps, written by QB_ACHIEVEMENT_EVALUATE) - with each item of the rule as done / need. The nodes' conditions' progress is the page's, from qb.app.tree."
entities: [QbAchievement, QbAchievementTally, QbAchievementAward, QbAchievementAwardRevocation, QbSponsor]
datasets:
  QbAchievement: urn:jabiz:dataset:default:QbAchievement
  QbAchievementTally: urn:jabiz:dataset:me:QbAchievementTally
  QbAchievementAward: urn:jabiz:dataset:me:QbAchievementAward
  QbAchievementAwardRevocation: urn:jabiz:dataset:me:QbAchievementAwardRevocation
  QbSponsor: urn:jabiz:dataset:default:QbSponsor
results:
  achievementId: { from: QbAchievement.achievementId }
  name:          { kind: { type: text } }
  description:   { kind: { type: text } }
  issuerId:      { from: QbAchievement.ownerId }
  issuerName:    { from: QbSponsor.company }
  recordRule:    { from: QbAchievement.recordRule }
  progress:      { kind: { type: text } }
  countedAt:     { from: QbAchievementTally.countedAt }
list:
  sorts: [countedAt]
  defaultSort: { field: countedAt, asc: false }
  key: [achievementId]
permissions: [qb.play]
---*/
-- progress is a JSON array of {item, done, need} in the order of achievement.RecordRules#progress (the one definition;
-- AchievementRecordsIT compares): finished, passed, perfect, averageMin and averagePercent, kudos. The counts are those of
-- the rule's scope (RecordRule#scopeKey: '' for all, 'tree:<map>' and 'since:<time>' joined by '|'), as last counted
-- (at most a minute behind the answers).
SELECT CAST(a.{{QbAchievement.achievementId}} AS text) AS achievementId,
       CAST(a.{{QbAchievement.name}} AS text) AS name, CAST(a.{{QbAchievement.description}} AS text) AS description,
       a.{{QbAchievement.ownerId}} AS issuerId, sp.{{QbSponsor.company}} AS issuerName,
       a.{{QbAchievement.recordRule}} AS recordRule,
       CAST((SELECT jsonb_agg(jsonb_build_object('item', i.item, 'done', i.done, 'need', i.need) ORDER BY i.ord)
             FROM (VALUES
                 (1, 'finished', t.{{QbAchievementTally.finished}}, CAST(r.rule ->> 'finished' AS numeric)),
                 (2, 'passed', t.{{QbAchievementTally.passed}}, CAST(r.rule ->> 'passed' AS numeric)),
                 (3, 'perfect', t.{{QbAchievementTally.perfect}}, CAST(r.rule ->> 'perfect' AS numeric)),
                 (4, 'averageMin', t.{{QbAchievementTally.finished}}, CAST(r.rule ->> 'averageMin' AS numeric)),
                 (5, 'averagePercent', CASE WHEN t.{{QbAchievementTally.finished}} = 0 THEN 0
                     ELSE floor(t.{{QbAchievementTally.percentSum}} / t.{{QbAchievementTally.finished}}) END,
                     CAST(r.rule ->> 'averagePercent' AS numeric)),
                 (6, 'kudos', floor(t.{{QbAchievementTally.kudos}}), CAST(r.rule ->> 'kudos' AS numeric))
             ) AS i(ord, item, done, need)
             WHERE i.need IS NOT NULL) AS text) AS progress,
       t.{{QbAchievementTally.countedAt}} AS countedAt
FROM {{QbAchievement}} a
CROSS JOIN LATERAL (SELECT CAST(a.{{QbAchievement.recordRule}} AS jsonb) AS rule) r
JOIN {{QbAchievementTally}} t
    ON t.{{QbAchievementTally.ownerId}} = a.{{QbAchievement.ownerId}}
   AND t.{{QbAchievementTally.scopeKey}} = concat_ws('|', 'tree:' || (r.rule ->> 'treeId'), 'since:' || (r.rule ->> 'since'))
LEFT JOIN {{QbSponsor}} sp ON sp.{{QbSponsor.userId}} = a.{{QbAchievement.ownerId}}
WHERE a.{{QbAchievement.recordRule}} IS NOT NULL
  AND a.{{QbAchievement.status}} = 'ACTIVE'
  AND t.{{QbAchievementTally.finished}} > 0
  AND NOT EXISTS (SELECT 1 FROM {{QbAchievementAward}} w
                  WHERE w.{{QbAchievementAward.achievementId}} = CAST(a.{{QbAchievement.achievementId}} AS text)
                    AND NOT EXISTS (SELECT 1 FROM {{QbAchievementAwardRevocation}} x
                                    WHERE x.{{QbAchievementAwardRevocation.awardId}}
                                          = CAST(w.{{QbAchievementAward.awardId}} AS text)))
