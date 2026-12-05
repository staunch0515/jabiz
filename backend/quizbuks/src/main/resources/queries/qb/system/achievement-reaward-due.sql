/*---
id: qb.system.achievement-reaward-due
description: "Q118d-2: the items of the job qb.achievement-reaward - for every running reaward, the Takers who answered its owner's publications before it was asked for and are not judged by it yet; and, for a reaward with no one left, one item with no person (it is then done)"
entities: [QbAchievementReaward, QbAchievementReawardItem, QbAttempt, Erasure]
datasets:
  QbAchievementReaward: urn:jabiz:dataset:default:QbAchievementReaward
  QbAchievementReawardItem: urn:jabiz:dataset:default:QbAchievementReawardItem
  QbAttempt: urn:jabiz:dataset:default:QbAttempt
  Erasure: urn:jabiz:dataset:platform:Erasure
results:
  itemKey: { kind: { type: text, maxLength: 32 } }
  reawardId: { from: QbAchievementReaward.reawardId }
  subjectId: { from: QbAttempt.userId }
list:
  sorts: [itemKey]
  defaultSort: { field: itemKey, asc: true }
  key: [itemKey]
permissions: [qb.tree.system]
---*/
-- The item's key is an md5 (a job's item keys are at most 36 characters). The people are those who answered before the
-- reaward was asked for, so that a reaward ends: whoever answers later is judged by the minute's job
-- qb.achievement-records as usual. Surveys and answers for a Sponsor never count (RecordRules#counts); the evaluation
-- leaves them out, the template need not. The last item of a reaward comes only once no person is left (another run).
WITH due AS (
    SELECT DISTINCT r.{{QbAchievementReaward.reawardId}} AS reawardId, a.{{QbAttempt.userId}} AS subjectId
    FROM {{QbAchievementReaward}} r
    JOIN {{QbAttempt}} a ON a.{{QbAttempt.publisherId}} = r.{{QbAchievementReaward.ownerId}}
    WHERE r.{{QbAchievementReaward.status}} = 'RUNNING'
      AND a.{{QbAttempt.submittedAt}} IS NOT NULL
      AND a.{{QbAttempt.submittedAt}} <= r.{{QbAchievementReaward.requestedAt}}
      AND a.{{QbAttempt.onBehalfOf}} IS NULL
      AND NOT EXISTS (SELECT 1 FROM {{QbAchievementReawardItem}} i
                      WHERE i.{{QbAchievementReawardItem.reawardId}} = r.{{QbAchievementReaward.reawardId}}
                        AND i.{{QbAchievementReawardItem.subjectId}} = a.{{QbAttempt.userId}})
      AND NOT EXISTS (SELECT 1 FROM {{Erasure}} e WHERE CAST(e.{{Erasure.userId}} AS text) = a.{{QbAttempt.userId}})
)
SELECT md5(d.reawardId || ':' || d.subjectId) AS itemKey, d.reawardId, d.subjectId
FROM due d
UNION ALL
SELECT md5(r.{{QbAchievementReaward.reawardId}}), r.{{QbAchievementReaward.reawardId}}, CAST(NULL AS varchar(128))
FROM {{QbAchievementReaward}} r
WHERE r.{{QbAchievementReaward.status}} = 'RUNNING'
  AND NOT EXISTS (SELECT 1 FROM due d WHERE d.reawardId = r.{{QbAchievementReaward.reawardId}})
