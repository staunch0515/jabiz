/*---
id: qb.operator.feature-applications
description: >-
  Q125 (board O2 「开通申请」): the Sponsors' applications for reward methods and features, the longest waiting first:
  the review queue (status PENDING) and one application with what the operator decides it by (featureRowId): when the
  Sponsor was approved, whether their company is verified, what is open to them, their publications running and ended,
  the Takers' reports and the last decision on the same item; an operator's session sees its own Sponsors' only
entities: [QbSponsorFeature, QbSponsor, QbSponsorVerification, QbPublicationCard, QbReport, QbSponsorRewardMethods, SysParam]
datasets:
  QbSponsorFeature: urn:jabiz:dataset:default:QbSponsorFeature
  QbSponsor: urn:jabiz:dataset:default:QbSponsor
  QbSponsorVerification: urn:jabiz:dataset:default:QbSponsorVerification
  QbPublicationCard: urn:jabiz:dataset:default:QbPublicationCard
  QbReport: urn:jabiz:dataset:default:QbReport
  QbSponsorRewardMethods: urn:jabiz:dataset:default:QbSponsorRewardMethods
  SysParam: urn:jabiz:dataset:now:SysParam
params:
  firstLaunch:  { kind: { type: bool }, description: "True on a system that proposes the first launch's values (production, staging), as for qb.sponsor.reward-methods: the Kudos switch and the default methods not there mean off and none" }
  featureRowId: { like: QbSponsorFeature.featureRowId, description: One application }
  status:       { like: QbSponsorFeature.status, description: "Only applications of this status (PENDING: the review queue, with the changes of open cash's limit in review, Q125b2)" }
results:
  featureRowId:        { from: QbSponsorFeature.featureRowId }
  userId:              { from: QbSponsorFeature.userId }
  feature:             { from: QbSponsorFeature.feature }
  status:              { from: QbSponsorFeature.status }
  note:                { from: QbSponsorFeature.note }
  appliedAt:           { from: QbSponsorFeature.appliedAt }
  approvalRequestId:   { from: QbSponsorFeature.approvalRequestId }
  cashLimit:           { from: QbSponsorFeature.cashLimit }
  changeStatus:        { from: QbSponsorFeature.changeStatus }
  proposedCashLimit:   { from: QbSponsorFeature.proposedCashLimit }
  requestedCashLimit:  { from: QbSponsorFeature.requestedCashLimit }
  cashLimitSetAt:      { from: QbSponsorFeature.cashLimitSetAt }
  decidedAt:           { from: QbSponsorFeature.decidedAt }
  rejectReason:        { from: QbSponsorFeature.rejectReason }
  company:             { from: QbSponsor.company }
  approvedAt:          { from: QbSponsor.approvedAt }
  verified:            { kind: { type: bool } }
  verifiedDomain:      { kind: { type: text, maxLength: 253 } }
  usable:              { kind: { type: text, maxLength: 200 } }
  runningPublications: { kind: { type: numeric, precision: 9, scale: 0 } }
  endedPublications:   { kind: { type: numeric, precision: 9, scale: 0 } }
  reports:             { kind: { type: numeric, precision: 9, scale: 0 } }
personal: [company, note]
list:
  filters: [status, feature, userId]
  sorts:   [appliedAt, decidedAt, company]
  defaultSort: { field: appliedAt, asc: true }
  key: [featureRowId]
permissions: [qb.review.sponsor]
---*/
-- Every dataset is limited to the operator's Sponsors for an operator's session (Q59c-2). The decision is the
-- platform's approval panel (APPROVAL_DECIDE); the cash limit is QB_SPONSOR_FEATURE_LIMIT_SET before it.
-- "verified" is verification.VerificationRules#verified (a submission APPROVED); "usable" what the Sponsor may use now
-- (below); decidedAt and rejectReason of a PENDING row are the last decision on the item
-- (applying again keeps them: board O2 「上次这一项」). Q125b2: a change of open cash's limit is the row GRANTED with
-- changeStatus PENDING (in the queue) or REJECTED; cashLimit is the limit in force, proposedCashLimit the one the
-- operator set for the change. A carried-over row is listed once it is applied for to change.
WITH params AS (
    SELECT
        max(CASE WHEN p.{{SysParam.paramKey}} = 'qb.reward.default-methods' THEN p.{{SysParam.value}} END) AS p_methods,
        max(CASE WHEN p.{{SysParam.paramKey}} = 'qb.reward.kudos.enabled' THEN p.{{SysParam.value}} END) AS p_kudos
    FROM {{SysParam}} p
    WHERE p.{{SysParam.paramKey}} IN ('qb.reward.default-methods', 'qb.reward.kudos.enabled'))
SELECT
    f.{{QbSponsorFeature.featureRowId}}      AS featureRowId,
    f.{{QbSponsorFeature.userId}}            AS userId,
    f.{{QbSponsorFeature.feature}}           AS feature,
    f.{{QbSponsorFeature.status}}            AS status,
    f.{{QbSponsorFeature.note}}              AS note,
    f.{{QbSponsorFeature.appliedAt}}         AS appliedAt,
    f.{{QbSponsorFeature.approvalRequestId}} AS approvalRequestId,
    f.{{QbSponsorFeature.cashLimit}}         AS cashLimit,
    f.{{QbSponsorFeature.changeStatus}}      AS changeStatus,
    f.{{QbSponsorFeature.proposedCashLimit}} AS proposedCashLimit,
    f.{{QbSponsorFeature.requestedCashLimit}} AS requestedCashLimit,
    f.{{QbSponsorFeature.cashLimitSetAt}}    AS cashLimitSetAt,
    f.{{QbSponsorFeature.decidedAt}}         AS decidedAt,
    f.{{QbSponsorFeature.rejectReason}}      AS rejectReason,
    s.{{QbSponsor.company}}                  AS company,
    s.{{QbSponsor.approvedAt}}               AS approvedAt,
    EXISTS (SELECT 1 FROM {{QbSponsorVerification}} v
            WHERE v.{{QbSponsorVerification.sponsorId}} = f.{{QbSponsorFeature.userId}}
              AND v.{{QbSponsorVerification.status}} = 'APPROVED') AS verified,
    (SELECT v.{{QbSponsorVerification.domain}} FROM {{QbSponsorVerification}} v
      WHERE v.{{QbSponsorVerification.sponsorId}} = f.{{QbSponsorFeature.userId}}
        AND v.{{QbSponsorVerification.status}} = 'APPROVED'
      ORDER BY v.{{QbSponsorVerification.verifiedAt}} DESC NULLS LAST LIMIT 1) AS verifiedDomain,
    -- Everything the Sponsor may use now, in the order of QbSponsorFeatures.FEATURES (board O2 「已开通」, Q125a review):
    -- the four reward methods as qb.sponsor.reward-methods gives them (the default parameter, the Sponsor's own setting,
    -- what the operator opened; PLATFORM not while the Kudos switch is off) and the features the operator opened.
    coalesce((SELECT string_agg(u.m, ',' ORDER BY u.ord) FROM (VALUES
                  ('PLATFORM', 1), ('OFFLINE_REDEEM', 2), ('DIGITAL_PRIZE', 3), ('SPONSOR_CASH', 4),
                  ('BENEFIT_SPONSOR', 5), ('BENEFIT_PROVIDER', 6), ('AI', 7)) AS u(m, ord)
              WHERE (u.m IN (SELECT g.{{QbSponsorFeature.feature}} FROM {{QbSponsorFeature}} g
                             WHERE g.{{QbSponsorFeature.userId}} = f.{{QbSponsorFeature.userId}}
                               AND g.{{QbSponsorFeature.status}} = 'GRANTED')
                     OR (u.ord <= 4 AND (
                         u.m IN (SELECT btrim(x) FROM params, regexp_split_to_table(
                                     CASE WHEN params.p_methods IS NULL
                                          THEN CASE WHEN coalesce(CAST(:firstLaunch AS boolean), false) THEN ''
                                                    ELSE 'PLATFORM' END
                                          ELSE params.p_methods END, ',') AS x)
                         OR u.m IN (SELECT btrim(y) FROM {{QbSponsorRewardMethods}} rm, regexp_split_to_table(
                                     CASE WHEN btrim(coalesce(rm.{{QbSponsorRewardMethods.methods}}, '')) = ''
                                          THEN 'PLATFORM' ELSE rm.{{QbSponsorRewardMethods.methods}} END, ',') AS y
                                    WHERE rm.{{QbSponsorRewardMethods.userId}} = f.{{QbSponsorFeature.userId}}))))
                AND NOT (u.m = 'PLATFORM' AND (coalesce(lower(btrim(params.p_kudos)) = 'false', false)
                         OR (params.p_kudos IS NULL AND coalesce(CAST(:firstLaunch AS boolean), false))))), '')
                                              AS usable,
    (SELECT count(*) FROM {{QbPublicationCard}} c
      WHERE c.{{QbPublicationCard.publisherKind}} = 'SPONSOR'
        AND c.{{QbPublicationCard.publisherId}} = f.{{QbSponsorFeature.userId}}
        AND c.{{QbPublicationCard.status}} IN ('SCHEDULED', 'LIVE', 'FUNDS_SHORT', 'PAUSED')) AS runningPublications,
    (SELECT count(*) FROM {{QbPublicationCard}} c
      WHERE c.{{QbPublicationCard.publisherKind}} = 'SPONSOR'
        AND c.{{QbPublicationCard.publisherId}} = f.{{QbSponsorFeature.userId}}
        AND c.{{QbPublicationCard.status}} = 'ENDED') AS endedPublications,
    (SELECT count(*) FROM {{QbReport}} r
      WHERE r.{{QbReport.publisherKind}} = 'SPONSOR'
        AND r.{{QbReport.publisherId}} = f.{{QbSponsorFeature.userId}}) AS reports
FROM {{QbSponsorFeature}} f
CROSS JOIN params
LEFT JOIN {{QbSponsor}} s ON s.{{QbSponsor.userId}} = f.{{QbSponsorFeature.userId}}
WHERE (f.{{QbSponsorFeature.source}} = 'APPLICATION' OR f.{{QbSponsorFeature.changeStatus}} IS NOT NULL)
  AND (CAST(:featureRowId AS text) IS NULL OR f.{{QbSponsorFeature.featureRowId}} = CAST(:featureRowId AS text))
  AND (CAST(:status AS text) IS NULL OR f.{{QbSponsorFeature.status}} = CAST(:status AS text)
       OR f.{{QbSponsorFeature.changeStatus}} = CAST(:status AS text))
