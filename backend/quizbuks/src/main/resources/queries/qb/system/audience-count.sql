/*---
id: qb.system.audience-count
description: How many takers a publication's regions, matching conditions (Q47) and knowledge graph node (F-S2b1) reach now, exactly; run by QB_AUDIENCE_COUNT only, which rounds it
entities: [SecUser, QbProfile, QbCountry, QbUserBan, QbProfileAttribute, QbPublicationCriterion, QbTreeNode, QbTreeLit, QbTreeLitRevocation, QbAchievementAward, QbAchievementAwardRevocation]
datasets:
  QbProfile: urn:jabiz:dataset:default:QbProfile
  QbCountry: urn:jabiz:dataset:default:QbCountry
  QbUserBan: urn:jabiz:dataset:default:QbUserBan
  QbProfileAttribute: urn:jabiz:dataset:default:QbProfileAttribute
  QbPublicationCriterion: urn:jabiz:dataset:default:QbPublicationCriterion
  QbTreeNode: urn:jabiz:dataset:default:QbTreeNode
  QbTreeLit: urn:jabiz:dataset:default:QbTreeLit
  QbAchievementAward: urn:jabiz:dataset:default:QbAchievementAward
  QbAchievementAwardRevocation: urn:jabiz:dataset:default:QbAchievementAwardRevocation
  QbTreeLitRevocation: urn:jabiz:dataset:default:QbTreeLitRevocation
params:
  publicationId: { like: QbPublicationCriterion.publicationId, required: true, description: The publication whose conditions count }
  regions:       { kind: { type: text, maxLength: 64 }, description: "The publication's regions (comma separated); none is GLOBAL" }
  publisherId:   { kind: { type: text, maxLength: 128 }, description: "The publisher, never counted (their own publication is not theirs to answer)" }
  treeId:        { like: QbTreeNode.treeId, description: "F-S2b1: the knowledge graph of the node the publication is bound to (with treeNodeId)" }
  treeNodeId:    { like: QbTreeNode.nodeId, description: "F-S2b1: the node the publication is bound to; none: no node" }
  at:            { kind: { type: temporal, role: EVENT_TIME }, required: true, description: "The time counted for (an age is the years since the birth year in UTC)" }
  order:         { kind: { type: text, maxLength: 2000 }, description: "Q119d: the conditions' keys in the order the page shows them, comma separated: steps then counts the takers meeting the first one, the first two, and so on" }
results:
  takers: { kind: { type: numeric, precision: 9, scale: 0 } }
  steps:  { kind: { type: text } }
  reached: { kind: { type: numeric, precision: 9, scale: 0 } }
permissions: [qb.audience.system]
---*/
-- The takers who can answer (an enabled account with a verified address, as every QuizBuks write needs) with a
-- complete profile (a country) in a region aimed at, not banned, whose attributes meet every
-- criterion the publication has a condition on: within one criterion any option or range is enough, a criterion
-- the taker did not answer is not met (audience.AudienceMatch, the one definition; qb.app.feed, qb.app.publication
-- and AttemptProcesses apply the same; AudienceIT compares them). Never given to a sponsor as is.
-- Q119d: each taker's first condition not met, by its place in :order (a condition the order does not name comes after
-- every named one; none when every condition is met): the total is those with none, and step i those whose first unmet
-- condition comes after the i-th, so that each step adds one condition to the ones before it.
WITH ord AS (
    SELECT u.k AS k, u.i AS i
    FROM unnest(string_to_array(coalesce(CAST(:order AS text), ''), ',')) WITH ORDINALITY AS u(k, i)
    WHERE u.k <> ''),
reach AS (
SELECT (SELECT min(coalesce(o.i, 100000))
        FROM (SELECT pc.{{QbPublicationCriterion.criterionKey}} AS k,
                     bool_or(EXISTS (
          SELECT 1 FROM {{QbProfileAttribute}} pa
          WHERE pa.{{QbProfileAttribute.userId}} = p.{{QbProfile.userId}}
            AND pa.{{QbProfileAttribute.criterionKey}} = pc.{{QbPublicationCriterion.criterionKey}}
            AND (pa.{{QbProfileAttribute.valueCode}} = pc.{{QbPublicationCriterion.valueCode}}
                 OR (pc.{{QbPublicationCriterion.minValue}} IS NOT NULL
                     AND CASE pc.{{QbPublicationCriterion.measure}}
                             WHEN 'YEARS_SINCE' THEN EXTRACT(YEAR FROM CAST(:at AS timestamptz) AT TIME ZONE 'UTC')
                                 - pa.{{QbProfileAttribute.valueNumber}}
                             ELSE pa.{{QbProfileAttribute.valueNumber}} END
                         BETWEEN pc.{{QbPublicationCriterion.minValue}} AND pc.{{QbPublicationCriterion.maxValue}})))) AS met
              FROM {{QbPublicationCriterion}} pc
              WHERE pc.{{QbPublicationCriterion.publicationId}} = CAST(:publicationId AS uuid)
              GROUP BY pc.{{QbPublicationCriterion.criterionKey}}) g
        LEFT JOIN ord o ON o.k = g.k
        WHERE NOT g.met) AS ff
FROM {{QbProfile}} p
JOIN {{QbCountry}} co ON co.{{QbCountry.code}} = p.{{QbProfile.countryCode}}
JOIN {{SecUser}} u ON CAST(u.{{SecUser.userId}} AS text) = p.{{QbProfile.userId}}
    AND u.{{SecUser.enabled}}
    AND lower(u.{{SecUser.verifiedEmail}}) = lower(u.{{SecUser.email}})
WHERE string_to_array(coalesce(CAST(:regions AS text), 'GLOBAL'), ',') && string_to_array(co.{{QbCountry.regions}}, ',')
  AND (CAST(:publisherId AS text) IS NULL OR p.{{QbProfile.userId}} <> CAST(:publisherId AS text))
  AND NOT EXISTS (SELECT 1 FROM {{QbUserBan}} b
                  WHERE CAST(b.{{QbUserBan.userId}} AS text) = p.{{QbProfile.userId}} AND b.{{QbUserBan.banned}})
  -- F-S2b1: a publication bound to a knowledge graph's node is for whoever has lit, now, every node it wants lit before
  -- answering, while the node is in effect (tree.TreeLights and play.TreeGate are the definition; TreeLightsIT compares).
  AND (CAST(:treeNodeId AS text) IS NULL OR EXISTS (
      SELECT 1 FROM {{QbTreeNode}} tn
      WHERE tn.{{QbTreeNode.treeId}} = CAST(:treeId AS text) AND tn.{{QbTreeNode.nodeId}} = CAST(:treeNodeId AS text)
        AND tn.{{QbTreeNode.active}}
        AND NOT EXISTS (
            SELECT 1 FROM jsonb_array_elements_text(CAST(coalesce(tn.{{QbTreeNode.beforeAnswer}}, '[]') AS jsonb)) AS ba(node)
            WHERE NOT EXISTS (
                SELECT 1 FROM {{QbTreeLit}} tl
                WHERE tl.{{QbTreeLit.treeId}} = split_part(ba.node, '/', 1) AND tl.{{QbTreeLit.nodeId}} = split_part(ba.node, '/', 2)
                  AND tl.{{QbTreeLit.subjectKind}} = 'USER' AND tl.{{QbTreeLit.subjectId}} = p.{{QbProfile.userId}}
                  AND NOT EXISTS (SELECT 1 FROM {{QbTreeLitRevocation}} tr
                                  WHERE tr.{{QbTreeLitRevocation.litId}} = CAST(tl.{{QbTreeLit.litId}} AS text))
                UNION ALL
                -- Q118d: an achievement is held through its award (tree.TreeLights#held).
                SELECT 1 FROM {{QbAchievementAward}} aw
                WHERE left(ba.node, 2) = 'a:' AND aw.{{QbAchievementAward.achievementId}} = substr(ba.node, 3)
                  AND aw.{{QbAchievementAward.subjectKind}} = 'USER' AND aw.{{QbAchievementAward.subjectId}} = p.{{QbProfile.userId}}
                  AND NOT EXISTS (SELECT 1 FROM {{QbAchievementAwardRevocation}} ar
                                  WHERE ar.{{QbAchievementAwardRevocation.awardId}} = CAST(aw.{{QbAchievementAward.awardId}} AS text)))))))
SELECT count(*) FILTER (WHERE r.ff IS NULL) AS takers,
       (SELECT string_agg(CAST((SELECT count(*) FROM reach r2 WHERE r2.ff IS NULL OR r2.ff > o.i) AS text), ','
                          ORDER BY o.i)
        FROM ord o) AS steps,
       -- Q119p: everybody the regions and the node reach, before any condition (the regions' row's "N left").
       count(*) AS reached
FROM reach r
