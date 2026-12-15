/*---
id: qb.system.audience-count
description: How many takers a publication's regions, matching conditions (Q47) and knowledge graph node (F-S2b1) reach now, exactly; run by QB_AUDIENCE_COUNT only, which rounds it
entities: [SecUser, QbProfile, QbCountry, QbUserBan, QbProfileAttribute, QbPublicationCriterion, QbTreeNode, QbTreeLit, QbTreeLitRevocation, QbAchievementAward, QbAchievementAwardRevocation, SysParam, QbAttempt, QbPublicationCard, QbTree]
datasets:
  QbAttempt: urn:jabiz:dataset:default:QbAttempt
  QbPublicationCard: urn:jabiz:dataset:default:QbPublicationCard
  QbTree: urn:jabiz:dataset:default:QbTree
  SysParam: urn:jabiz:dataset:now:SysParam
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
-- Q119r: the rows matching reads: what takers told (and their city), and the derived criteria worked out from their
-- account and what they did (audience.AudienceDerived is the one definition; AudienceIT compares): the account's
-- language (else the application's default, AudienceCriteria.FALLBACK_LANGUAGE), the month they became a scholar (the
-- first lighting not revoked of the node qb.tree.gate.scholar-node names, else their profile's creation; year * 12 +
-- month - 1 in UTC), the publications they passed (their own attempts, at most 1000) and the official Sponsor's
-- achievements they hold. Stored rows of those keys are never written; they are left out all the same.
WITH official AS (
    SELECT lower(nullif(trim(CAST(op.{{SysParam.value}} AS text)), '')) AS o_owner
    FROM {{SysParam}} op
    WHERE op.{{SysParam.paramKey}} = 'qb.achievement.official-owner'
), scholar_gate AS (
    SELECT split_part(gp.{{SysParam.value}}, '/', 1) AS g_tree, split_part(gp.{{SysParam.value}}, '/', 2) AS g_node
    FROM {{SysParam}} gp
    WHERE gp.{{SysParam.paramKey}} = 'qb.tree.gate.scholar-node'
      AND gp.{{SysParam.value}} ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
), mr0 AS (
    SELECT pa.{{QbProfileAttribute.userId}} AS m_user, pa.{{QbProfileAttribute.criterionKey}} AS m_key,
           pa.{{QbProfileAttribute.valueCode}} AS m_code, pa.{{QbProfileAttribute.valueNumber}} AS m_number
    FROM {{QbProfileAttribute}} pa
    WHERE pa.{{QbProfileAttribute.criterionKey}} NOT IN ('language', 'tenure', 'passes', 'platformAchievement', 'hereAnswered', 'herePassed',
                                                 'hereAnswers', 'hereTier', 'hereAchievement')
    UNION ALL
    SELECT CAST(au.{{SecUser.userId}} AS text), 'language',
           lower(split_part(replace(coalesce(nullif(trim(au.{{SecUser.locale}}), ''), 'en'), '_', '-'), '-', 1)), NULL
    FROM {{SecUser}} au
    UNION ALL
    SELECT s.m_user, 'tenure', NULL,
           CAST(EXTRACT(YEAR FROM s.since AT TIME ZONE 'UTC') * 12 + EXTRACT(MONTH FROM s.since AT TIME ZONE 'UTC') - 1
                AS numeric)
    FROM (SELECT mp.{{QbProfile.userId}} AS m_user,
                 coalesce((SELECT min(gl.{{QbTreeLit.litAt}})
                           FROM {{QbTreeLit}} gl
                           JOIN scholar_gate sg ON gl.{{QbTreeLit.treeId}} = sg.g_tree AND gl.{{QbTreeLit.nodeId}} = sg.g_node
                           WHERE gl.{{QbTreeLit.subjectKind}} = 'USER' AND gl.{{QbTreeLit.subjectId}} = mp.{{QbProfile.userId}}
                             AND NOT EXISTS (SELECT 1 FROM {{QbTreeLitRevocation}} gr
                                             WHERE gr.{{QbTreeLitRevocation.litId}} = CAST(gl.{{QbTreeLit.litId}} AS text))),
                          mp.{{QbProfile.createdAt}}) AS since
          FROM {{QbProfile}} mp) s
    UNION ALL
    SELECT mp.{{QbProfile.userId}}, 'passes', NULL,
           CAST(least((SELECT count(DISTINCT pt.{{QbAttempt.publicationId}}) FROM {{QbAttempt}} pt
                       WHERE pt.{{QbAttempt.userId}} = mp.{{QbProfile.userId}} AND pt.{{QbAttempt.passed}} IS TRUE
                         AND pt.{{QbAttempt.onBehalfOf}} IS NULL), 1000) AS numeric)
    FROM {{QbProfile}} mp
    UNION ALL
    SELECT oa.{{QbAchievementAward.subjectId}}, 'platformAchievement', CAST(oa.{{QbAchievementAward.achievementId}} AS text), NULL
    FROM {{QbAchievementAward}} oa
    JOIN official o ON o.o_owner = lower(oa.{{QbAchievementAward.ownerId}})
    WHERE oa.{{QbAchievementAward.subjectKind}} = 'USER'
      AND NOT EXISTS (SELECT 1 FROM {{QbAchievementAwardRevocation}} orv
                      WHERE orv.{{QbAchievementAwardRevocation.awardId}} = CAST(oa.{{QbAchievementAward.awardId}} AS text))
), mr AS (
    SELECT m_user, m_key, m_code, m_number, CAST(NULL AS text) AS m_owner FROM mr0
    UNION ALL
    -- Q126: a fail that may still be retaken (it has a round) is not counted until a pass replaces it.
    -- P30 (「在我这里」, audience.AudienceDerived.Here): each taker's own submitted attempts at a publisher's
    -- publications (the quizzes answered, passed, and how many), the nodes of a Sponsor's graphs they lit and the
    -- achievements they hold, each with its publisher in m_owner (a condition reads only its publication's publisher's).
    SELECT ha.{{QbAttempt.userId}}, 'hereAnswered', CAST(hc.{{QbPublicationCard.quizId}} AS text), NULL, ha.{{QbAttempt.publisherId}}
    FROM {{QbAttempt}} ha
    JOIN {{QbPublicationCard}} hc ON hc.{{QbPublicationCard.publicationId}} = ha.{{QbAttempt.publicationId}}
    WHERE ha.{{QbAttempt.status}} = 'SUBMITTED' AND ha.{{QbAttempt.onBehalfOf}} IS NULL
      AND (ha.{{QbAttempt.round}} IS NULL OR ha.{{QbAttempt.passed}} IS TRUE)
      AND ha.{{QbAttempt.publisherId}} = CAST(:publisherId AS text)
      AND hc.{{QbPublicationCard.quizId}} IS NOT NULL
    UNION ALL
    SELECT ha.{{QbAttempt.userId}}, 'herePassed', CAST(hc.{{QbPublicationCard.quizId}} AS text), NULL, ha.{{QbAttempt.publisherId}}
    FROM {{QbAttempt}} ha
    JOIN {{QbPublicationCard}} hc ON hc.{{QbPublicationCard.publicationId}} = ha.{{QbAttempt.publicationId}}
    WHERE ha.{{QbAttempt.status}} = 'SUBMITTED' AND ha.{{QbAttempt.onBehalfOf}} IS NULL
      AND (ha.{{QbAttempt.round}} IS NULL OR ha.{{QbAttempt.passed}} IS TRUE)
      AND ha.{{QbAttempt.publisherId}} = CAST(:publisherId AS text)
      AND ha.{{QbAttempt.passed}} IS TRUE AND hc.{{QbPublicationCard.quizId}} IS NOT NULL
    UNION ALL
    SELECT ha.{{QbAttempt.userId}}, 'hereAnswers', NULL, CAST(least(count(*), 1000) AS numeric), ha.{{QbAttempt.publisherId}}
    FROM {{QbAttempt}} ha
    WHERE ha.{{QbAttempt.status}} = 'SUBMITTED' AND ha.{{QbAttempt.onBehalfOf}} IS NULL
      AND (ha.{{QbAttempt.round}} IS NULL OR ha.{{QbAttempt.passed}} IS TRUE)
      AND ha.{{QbAttempt.publisherId}} = CAST(:publisherId AS text)
    GROUP BY ha.{{QbAttempt.userId}}, ha.{{QbAttempt.publisherId}}
    UNION ALL
    SELECT ht.{{QbTreeLit.subjectId}}, 'hereTier', ht.{{QbTreeLit.nodeId}}, NULL, tt.{{QbTree.ownerId}}
    FROM {{QbTreeLit}} ht
    JOIN {{QbTree}} tt ON CAST(tt.{{QbTree.treeId}} AS text) = ht.{{QbTreeLit.treeId}} AND tt.{{QbTree.ownerKind}} = 'SPONSOR'
        AND tt.{{QbTree.ownerId}} = CAST(:publisherId AS text)
    WHERE ht.{{QbTreeLit.subjectKind}} = 'USER'
      AND NOT EXISTS (SELECT 1 FROM {{QbTreeLitRevocation}} hr
                      WHERE hr.{{QbTreeLitRevocation.litId}} = CAST(ht.{{QbTreeLit.litId}} AS text))
    UNION ALL
    SELECT hw.{{QbAchievementAward.subjectId}}, 'hereAchievement', CAST(hw.{{QbAchievementAward.achievementId}} AS text), NULL,
           hw.{{QbAchievementAward.ownerId}}
    FROM {{QbAchievementAward}} hw
    WHERE hw.{{QbAchievementAward.subjectKind}} = 'USER' AND hw.{{QbAchievementAward.ownerId}} = CAST(:publisherId AS text)
      AND NOT EXISTS (SELECT 1 FROM {{QbAchievementAwardRevocation}} hwr
                      WHERE hwr.{{QbAchievementAwardRevocation.awardId}} = CAST(hw.{{QbAchievementAward.awardId}} AS text))
)
, ord AS (
    SELECT u.k AS k, u.i AS i
    FROM unnest(string_to_array(coalesce(CAST(:order AS text), ''), ',')) WITH ORDINALITY AS u(k, i)
    WHERE u.k <> ''),
-- P31: the conditions met are worked out once for all takers (a join, not a lookup per taker and condition, which
-- grew with the takers squared), then each taker's first one not met is the least place among the conditions without
-- a row for them.
crit AS (
    SELECT pc.{{QbPublicationCriterion.criterionKey}} AS k, pc.{{QbPublicationCriterion.valueCode}} AS c_code,
           pc.{{QbPublicationCriterion.minValue}} AS c_min, pc.{{QbPublicationCriterion.maxValue}} AS c_max,
           pc.{{QbPublicationCriterion.measure}} AS c_measure,
           pc.{{QbPublicationCriterion.publisherId}} AS c_owner
    FROM {{QbPublicationCriterion}} pc
    WHERE pc.{{QbPublicationCriterion.publicationId}} = CAST(:publicationId AS uuid)),
met AS MATERIALIZED (
    SELECT DISTINCT pa.m_user AS u, c.k AS k
    FROM crit c
    JOIN mr pa ON pa.m_key = c.k
    WHERE (pa.m_owner IS NULL OR pa.m_owner = c.c_owner)
      AND (pa.m_code = c.c_code
       OR (c.c_min IS NOT NULL
           AND CASE c.c_measure
                   WHEN 'YEARS_SINCE' THEN EXTRACT(YEAR FROM CAST(:at AS timestamptz) AT TIME ZONE 'UTC') - pa.m_number
                   WHEN 'MONTHS_SINCE' THEN LEAST(EXTRACT(YEAR FROM CAST(:at AS timestamptz) AT TIME ZONE 'UTC') * 12
                       + EXTRACT(MONTH FROM CAST(:at AS timestamptz) AT TIME ZONE 'UTC') - 1 - pa.m_number, 120)
                   ELSE pa.m_number END
               BETWEEN c.c_min AND c.c_max))),
reach AS (
SELECT min(CASE WHEN g.k IS NOT NULL AND m.u IS NULL THEN coalesce(o.i, 100000) END) AS ff
FROM {{QbProfile}} p
JOIN {{QbCountry}} co ON co.{{QbCountry.code}} = p.{{QbProfile.countryCode}}
JOIN {{SecUser}} u ON CAST(u.{{SecUser.userId}} AS text) = p.{{QbProfile.userId}}
    AND u.{{SecUser.enabled}}
    AND lower(u.{{SecUser.verifiedEmail}}) = lower(u.{{SecUser.email}})
LEFT JOIN (SELECT DISTINCT c.k FROM crit c) g ON true
LEFT JOIN met m ON m.u = p.{{QbProfile.userId}} AND m.k = g.k
LEFT JOIN ord o ON o.k = g.k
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
                                  WHERE ar.{{QbAchievementAwardRevocation.awardId}} = CAST(aw.{{QbAchievementAward.awardId}} AS text))))))
GROUP BY p.{{QbProfile.profileId}})
SELECT count(*) FILTER (WHERE r.ff IS NULL) AS takers,
       (SELECT string_agg(CAST((SELECT count(*) FROM reach r2 WHERE r2.ff IS NULL OR r2.ff > o.i) AS text), ','
                          ORDER BY o.i)
        FROM ord o) AS steps,
       -- Q119p: everybody the regions and the node reach, before any condition (the regions' row's "N left").
       count(*) AS reached
FROM reach r
