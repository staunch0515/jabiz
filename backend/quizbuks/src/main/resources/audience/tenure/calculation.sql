-- The months since the taker became a scholar, 120 at most (the range's top, so that "at least N" keeps holding): since
-- they first lit, not revoked, the node the parameter qb.tree.gate.scholar-node names ("graph/node"), else since their
-- profile was made. By the calendar's months, in UTC.
SELECT s.taker AS taker,
       least(EXTRACT(YEAR FROM CAST(:at AS timestamptz) AT TIME ZONE 'UTC') * 12
             + EXTRACT(MONTH FROM CAST(:at AS timestamptz) AT TIME ZONE 'UTC')
             - EXTRACT(YEAR FROM s.since AT TIME ZONE 'UTC') * 12 - EXTRACT(MONTH FROM s.since AT TIME ZONE 'UTC'), 120) AS number
FROM (SELECT mp.{{QbProfile.userId}} AS taker, coalesce(g.lit_at, mp.{{QbProfile.createdAt}}) AS since
      FROM {{QbProfile}} mp
      LEFT JOIN (SELECT gl.{{QbTreeLit.subjectId}} AS lit_by, min(gl.{{QbTreeLit.litAt}}) AS lit_at
                 FROM {{QbTreeLit}} gl
                 JOIN {{SysParam}} gp ON gp.{{SysParam.paramKey}} = 'qb.tree.gate.scholar-node'
                     AND gp.{{SysParam.value}} = gl.{{QbTreeLit.treeId}} || '/' || gl.{{QbTreeLit.nodeId}}
                 WHERE gl.{{QbTreeLit.subjectKind}} = 'USER'
                   AND NOT EXISTS (SELECT 1 FROM {{QbTreeLitRevocation}} gr
                                   WHERE gr.{{QbTreeLitRevocation.litId}} = CAST(gl.{{QbTreeLit.litId}} AS text))
                 GROUP BY gl.{{QbTreeLit.subjectId}}) g ON g.lit_by = mp.{{QbProfile.userId}}) s
