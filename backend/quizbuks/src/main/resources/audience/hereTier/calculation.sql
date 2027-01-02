-- The nodes of the publication's own Sponsor's graphs the taker has lit, not revoked.
SELECT ht.{{QbTreeLit.subjectId}} AS taker, ht.{{QbTreeLit.nodeId}} AS code, tt.{{QbTree.ownerId}} AS owner
FROM {{QbTreeLit}} ht
JOIN {{QbTree}} tt ON CAST(tt.{{QbTree.treeId}} AS text) = ht.{{QbTreeLit.treeId}} AND tt.{{QbTree.ownerKind}} = 'SPONSOR'
    AND tt.{{QbTree.ownerId}} IN (SELECT q.a_owner FROM asked q WHERE q.a_key = 'hereTier')
WHERE ht.{{QbTreeLit.subjectKind}} = 'USER'
  AND NOT EXISTS (SELECT 1 FROM {{QbTreeLitRevocation}} hr
                  WHERE hr.{{QbTreeLitRevocation.litId}} = CAST(ht.{{QbTreeLit.litId}} AS text))
