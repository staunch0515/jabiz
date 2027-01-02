-- The takers who, in the topic a condition names and over its last N days, passed at least so many publications with at
-- least such an average score (of 100, over every attempt counted, passed or not). Their own submitted attempts; a fail that
-- may still be retaken is not counted. A topic merged into another counts as that one.
SELECT ha.{{QbAttempt.userId}} AS taker, q.a_id AS condition
FROM asked q
JOIN {{QbAttempt}} ha ON ha.{{QbAttempt.status}} = 'SUBMITTED' AND ha.{{QbAttempt.onBehalfOf}} IS NULL
  AND (ha.{{QbAttempt.round}} IS NULL OR ha.{{QbAttempt.passed}} IS TRUE)
  AND ha.{{QbAttempt.fullScore}} > 0
  AND ha.{{QbAttempt.submittedAt}} >= CAST(:at AS timestamptz)
      - CAST(CAST(q.a_params AS jsonb) ->> 'days' AS integer) * interval '1 day'
JOIN {{QbPublicationCard}} hc ON hc.{{QbPublicationCard.publicationId}} = ha.{{QbAttempt.publicationId}}
WHERE q.a_key = 'topicLevel'
  AND EXISTS (SELECT 1 FROM {{QbTopic}} tp
              WHERE tp.{{QbTopic.topicId}} = ANY (string_to_array(hc.{{QbPublicationCard.topics}}, ','))
                AND coalesce(tp.{{QbTopic.mergedInto}}, tp.{{QbTopic.topicId}})
                    = (SELECT coalesce(tq.{{QbTopic.mergedInto}}, tq.{{QbTopic.topicId}}) FROM {{QbTopic}} tq
                       WHERE tq.{{QbTopic.topicId}} = CAST(q.a_params AS jsonb) ->> 'topic'))
GROUP BY ha.{{QbAttempt.userId}}, q.a_id, q.a_params
HAVING count(DISTINCT ha.{{QbAttempt.publicationId}}) FILTER (WHERE ha.{{QbAttempt.passed}} IS TRUE)
           >= CAST(CAST(q.a_params AS jsonb) ->> 'passed' AS integer)
   AND avg(100.0 * ha.{{QbAttempt.score}} / ha.{{QbAttempt.fullScore}})
           >= CAST(CAST(q.a_params AS jsonb) ->> 'average' AS integer)
