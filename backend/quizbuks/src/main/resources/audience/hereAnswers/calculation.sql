-- How many attempts the taker submitted at the publication's own Sponsor's publications, 1000 at most (the range's top,
-- so that "at least N" keeps holding). As hereAnswered: their own, a fail that may still be retaken not counted.
SELECT ha.{{QbAttempt.userId}} AS taker, least(count(*), 1000) AS number, ha.{{QbAttempt.publisherId}} AS owner
FROM {{QbAttempt}} ha
WHERE ha.{{QbAttempt.status}} = 'SUBMITTED' AND ha.{{QbAttempt.onBehalfOf}} IS NULL
  AND (ha.{{QbAttempt.round}} IS NULL OR ha.{{QbAttempt.passed}} IS TRUE)
  AND ha.{{QbAttempt.publisherId}} IN (SELECT q.a_owner FROM asked q WHERE q.a_key = 'hereAnswers')
GROUP BY ha.{{QbAttempt.userId}}, ha.{{QbAttempt.publisherId}}
