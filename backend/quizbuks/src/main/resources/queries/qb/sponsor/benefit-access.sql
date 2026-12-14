/*---
id: qb.sponsor.benefit-access
description: >-
  Whether each of the two benefit roles is open to the caller (Q125, the requester 2026-12-13: their operator opened it
  on application in the Sponsor profile), and where their application stands, for the pages that need one
entities: [QbSponsorFeature]
datasets:
  QbSponsorFeature: urn:jabiz:dataset:me:QbSponsorFeature
results:
  certification: { kind: { type: text, maxLength: 40 } }
  open:          { kind: { type: bool } }
  status:        { kind: { type: text, maxLength: 16 } }
  treeId:        { kind: { type: text, maxLength: 36 } }
  nodeId:        { kind: { type: text, maxLength: 36 } }
  nodeName:      { kind: { type: text, maxLength: 200 } }
list:
  key: [certification]
  sorts: [certification]
  defaultSort: { field: certification, asc: true }
permissions: [qb.benefit.use]
---*/
-- One row per benefit role. The rule is reward.SponsorFeatureGrants's (the processes decide with it; this only tells
-- the pages what to show): the caller's row of the role is GRANTED. "status" is that row's (PENDING, GRANTED, REJECTED;
-- none: never applied for). No node opens a role any more: treeId, nodeId and nodeName are always empty (kept until
-- the pages stop reading them).
WITH roles(role) AS (
    VALUES ('BENEFIT_PROVIDER'), ('BENEFIT_SPONSOR')
)
SELECT
    r.role AS certification,
    coalesce(f.{{QbSponsorFeature.status}} = 'GRANTED', false) AS open,
    CAST(f.{{QbSponsorFeature.status}} AS varchar(16)) AS status,
    CAST(NULL AS varchar(36)) AS treeId,
    CAST(NULL AS varchar(36)) AS nodeId,
    CAST(NULL AS varchar(200)) AS nodeName
FROM roles r
LEFT JOIN {{QbSponsorFeature}} f ON f.{{QbSponsorFeature.feature}} = r.role
