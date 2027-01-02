-- How many publications the taker passed on the whole platform (their own attempts, none on their behalf), 1000 at most
-- (the range's top, so that "at least N" keeps holding); 0 for a taker who passed none.
SELECT mp.{{QbProfile.userId}} AS taker, least(coalesce(p.passed, 0), 1000) AS number
FROM {{QbProfile}} mp
LEFT JOIN (SELECT pt.{{QbAttempt.userId}} AS passed_by, count(DISTINCT pt.{{QbAttempt.publicationId}}) AS passed
           FROM {{QbAttempt}} pt
           WHERE pt.{{QbAttempt.passed}} IS TRUE AND pt.{{QbAttempt.onBehalfOf}} IS NULL
           GROUP BY pt.{{QbAttempt.userId}}) p ON p.passed_by = mp.{{QbProfile.userId}}
