-- The quizzes of the publication's own Sponsor the taker passed.
-- Their own submitted attempts (none on their behalf); a fail that may still be retaken (it has a round) is not counted
-- until a pass replaces it (Q126).
SELECT DISTINCT ha.{{QbAttempt.userId}} AS taker, CAST(hc.{{QbPublicationCard.quizId}} AS text) AS code,
       ha.{{QbAttempt.publisherId}} AS owner
FROM {{QbAttempt}} ha
JOIN {{QbPublicationCard}} hc ON hc.{{QbPublicationCard.publicationId}} = ha.{{QbAttempt.publicationId}}
WHERE ha.{{QbAttempt.status}} = 'SUBMITTED' AND ha.{{QbAttempt.onBehalfOf}} IS NULL
  AND (ha.{{QbAttempt.round}} IS NULL OR ha.{{QbAttempt.passed}} IS TRUE)
  AND ha.{{QbAttempt.passed}} IS TRUE
  AND ha.{{QbAttempt.publisherId}} IN (SELECT q.a_owner FROM asked q WHERE q.a_key = 'herePassed')
  AND hc.{{QbPublicationCard.quizId}} IS NOT NULL
