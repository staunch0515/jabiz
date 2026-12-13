/*---
id: qb.sponsor.achievement-rule-preview
description: "Q118d-2 (plans/impl/Q118d-2.md §2.4, the rule editor S9): how many people a rule on the answers would reach now, before it is saved: those who have answered the caller's own publications within the rule's scope (answered), those whose answers meet every item given (meeting) and, for an achievement of the caller's, how many of those already hold it (holding). The same counting as achievement.RecordRules#tally (scored, not a survey, not answered for a Sponsor, the caller's own, the graph and the time given); counts only, never who"
entities: [QbSponsor, QbAchievement, QbAchievementAward, QbAchievementAwardRevocation, QbAttempt, QbPublicationCard]
datasets:
  QbSponsor: urn:jabiz:dataset:sponsor:QbSponsor
  QbAchievement: urn:jabiz:dataset:sponsor:QbAchievement
  QbAchievementAward: urn:jabiz:dataset:default:QbAchievementAward
  QbAchievementAwardRevocation: urn:jabiz:dataset:default:QbAchievementAwardRevocation
  QbAttempt: urn:jabiz:dataset:default:QbAttempt
  QbPublicationCard: urn:jabiz:dataset:default:QbPublicationCard
params:
  finished:       { kind: { type: numeric, precision: 6, scale: 0 }, description: "Answers finished, at least" }
  passed:         { kind: { type: numeric, precision: 6, scale: 0 }, description: "Answers passed, at least" }
  perfect:        { kind: { type: numeric, precision: 6, scale: 0 }, description: "Answers with the full score, at least" }
  averagePercent: { kind: { type: numeric, precision: 3, scale: 0 }, description: "The average share of the full score in percent, at least (with averageMin)" }
  averageMin:     { kind: { type: numeric, precision: 6, scale: 0 }, description: "The answers the average needs, at least" }
  kudos:          { kind: { type: numeric, precision: 10, scale: 0 }, description: "Kudos got from the answers, at least" }
  treeId:         { kind: { type: text, maxLength: 36 }, description: "Only the answers to publications of this graph" }
  since:          { kind: { type: temporal, role: EVENT_TIME }, description: "Only the answers submitted from this time" }
  achievementId:  { like: QbAchievement.achievementId, description: "The caller's achievement the rule is for: holding counts those who hold it" }
results:
  answered: { kind: { type: numeric, precision: 9, scale: 0 } }
  meeting:  { kind: { type: numeric, precision: 9, scale: 0 } }
  holding:  { kind: { type: numeric, precision: 9, scale: 0 } }
permissions: [qb.tree.edit, qb.sponsor.me]
---*/
-- The sponsor: view of QbSponsor is the caller's own row only, so the owner is the caller and nobody counts another's
-- answers; the sponsor: view of QbAchievement likewise holds the caller's own achievements, so an achievementId of
-- someone else counts no holder. The items not given do not limit; with no item given every one who answered meets it
-- (the save refuses such a rule: RecordRule#problems). Each percent is rounded to 4 places as RecordRules does (half
-- away from zero here, half even there: only a tie in the fifth place differs) and the average is rounded down.
WITH me AS (
    SELECT s.{{QbSponsor.userId}} AS ownerId
    FROM {{QbSponsor}} s
    LIMIT 1
),
counted AS (
    SELECT a.{{QbAttempt.userId}} AS userId,
           a.{{QbAttempt.passed}} AS passed,
           a.{{QbAttempt.score}} >= a.{{QbAttempt.fullScore}} AS perfect,
           round(a.{{QbAttempt.score}} * 100 / a.{{QbAttempt.fullScore}}, 4) AS percent,
           CASE WHEN a.{{QbAttempt.rewardStatus}} IN ('PAID', 'CASH', 'REDEEM', 'DIGITAL')
                THEN coalesce(a.{{QbAttempt.reward}}, 0) ELSE 0 END AS kudos
    FROM {{QbAttempt}} a
    JOIN me ON me.ownerId = a.{{QbAttempt.publisherId}}
    JOIN {{QbPublicationCard}} c ON c.{{QbPublicationCard.publicationId}} = a.{{QbAttempt.publicationId}}
    WHERE a.{{QbAttempt.submittedAt}} IS NOT NULL
      AND a.{{QbAttempt.onBehalfOf}} IS NULL
      -- Q126: a fail that may still be retaken (it has a round, play.Retakes) is no record until a pass replaces it.
      AND (a.{{QbAttempt.round}} IS NULL OR a.{{QbAttempt.passed}} IS TRUE)
      AND a.{{QbAttempt.score}} IS NOT NULL
      AND a.{{QbAttempt.fullScore}} > 0
      AND c.{{QbPublicationCard.kind}} <> 'SURVEY'
      AND (CAST(:treeId AS text) IS NULL OR c.{{QbPublicationCard.treeId}} = CAST(:treeId AS text))
      AND (CAST(:since AS timestamptz) IS NULL OR a.{{QbAttempt.submittedAt}} >= CAST(:since AS timestamptz))
),
tally AS (
    SELECT userId,
           count(*) AS finished,
           count(*) FILTER (WHERE passed) AS passed,
           count(*) FILTER (WHERE perfect) AS perfect,
           floor(sum(percent) / count(*)) AS average,
           sum(kudos) AS kudos
    FROM counted
    GROUP BY userId
),
meeting AS (
    SELECT t.userId
    FROM tally t
    WHERE (CAST(:finished AS numeric) IS NULL OR t.finished >= CAST(:finished AS numeric))
      AND (CAST(:passed AS numeric) IS NULL OR t.passed >= CAST(:passed AS numeric))
      AND (CAST(:perfect AS numeric) IS NULL OR t.perfect >= CAST(:perfect AS numeric))
      AND (CAST(:averagePercent AS numeric) IS NULL
           OR (t.finished >= coalesce(CAST(:averageMin AS numeric), 1)
               AND t.average >= CAST(:averagePercent AS numeric)))
      AND (CAST(:kudos AS numeric) IS NULL OR t.kudos >= CAST(:kudos AS numeric))
)
SELECT (SELECT count(*) FROM tally) AS answered,
       (SELECT count(*) FROM meeting) AS meeting,
       (SELECT count(DISTINCT m.userId)
        FROM meeting m
        JOIN {{QbAchievementAward}} w ON w.{{QbAchievementAward.subjectKind}} = 'USER'
             AND w.{{QbAchievementAward.subjectId}} = CAST(m.userId AS text)
        JOIN {{QbAchievement}} h ON h.{{QbAchievement.achievementId}} = w.{{QbAchievementAward.achievementId}}
        WHERE h.{{QbAchievement.achievementId}} = CAST(:achievementId AS text)
          AND NOT EXISTS (SELECT 1 FROM {{QbAchievementAwardRevocation}} r
                          WHERE r.{{QbAchievementAwardRevocation.awardId}} = CAST(w.{{QbAchievementAward.awardId}} AS text)))
           AS holding
