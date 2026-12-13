/*---
id: qb.admin.feature-applications
description: >-
  Q125 (board O2 「开通申请」), the platform's read-only view across operators (F-S1b): the rows of
  qb.operator.feature-applications with the Sponsor's operator now, filtered by the operator chosen. The Sponsors'
  applications for reward methods and features, the longest waiting first:
  the review queue (status PENDING) and one application with what the operator decides it by (featureRowId): when the
  Sponsor was approved, whether their company is verified, what is open to them, their publications running and ended,
  the Takers' reports and the last decision on the same item. Deciding is the operators'
entities: [QbSponsorFeature, QbSponsor, QbSponsorVerification, QbPublicationCard, QbReport, QbSponsorOperator, QbOperator]
datasets:
  QbSponsorFeature: urn:jabiz:dataset:default:QbSponsorFeature
  QbSponsor: urn:jabiz:dataset:default:QbSponsor
  QbSponsorVerification: urn:jabiz:dataset:default:QbSponsorVerification
  QbPublicationCard: urn:jabiz:dataset:default:QbPublicationCard
  QbReport: urn:jabiz:dataset:default:QbReport
  QbSponsorOperator: urn:jabiz:dataset:default:QbSponsorOperator
  QbOperator: urn:jabiz:dataset:default:QbOperator
params:
  featureRowId: { like: QbSponsorFeature.featureRowId, description: One application }
  status:       { like: QbSponsorFeature.status, description: "Only applications of this status (PENDING: the review queue)" }
results:
  featureRowId:        { from: QbSponsorFeature.featureRowId }
  userId:              { from: QbSponsorFeature.userId }
  feature:             { from: QbSponsorFeature.feature }
  status:              { from: QbSponsorFeature.status }
  note:                { from: QbSponsorFeature.note }
  appliedAt:           { from: QbSponsorFeature.appliedAt }
  approvalRequestId:   { from: QbSponsorFeature.approvalRequestId }
  cashLimit:           { from: QbSponsorFeature.cashLimit }
  decidedAt:           { from: QbSponsorFeature.decidedAt }
  rejectReason:        { from: QbSponsorFeature.rejectReason }
  company:             { from: QbSponsor.company }
  approvedAt:          { from: QbSponsor.approvedAt }
  verified:            { kind: { type: bool } }
  verifiedDomain:      { kind: { type: text, maxLength: 253 } }
  granted:             { kind: { type: text, maxLength: 200 } }
  runningPublications: { kind: { type: numeric, precision: 9, scale: 0 } }
  endedPublications:   { kind: { type: numeric, precision: 9, scale: 0 } }
  reports:             { kind: { type: numeric, precision: 9, scale: 0 } }
  # F-S1b: the Sponsor's operator now (every Sponsor has one), for the platform's filter by operator.
  operatorId:          { from: QbSponsorOperator.operatorId }
  operatorName:        { from: QbOperator.name }
personal: [company, note]
list:
  filters: [status, feature, userId, operatorId]
  sorts:   [appliedAt, decidedAt, company]
  defaultSort: { field: appliedAt, asc: true }
  key: [featureRowId]
permissions: [qb.admin.users.read]
---*/
-- The platform reads; the Sponsor's operator decides (through qb.operator.feature-applications, whose columns these
-- repeat).
-- "verified" is verification.VerificationRules#verified (a submission APPROVED); "granted" the items open now, in the
-- order of QbSponsorFeatures.FEATURES; decidedAt and rejectReason of a PENDING row are the last decision on the item
-- (applying again keeps them: board O2 「上次这一项」).
SELECT
    f.{{QbSponsorFeature.featureRowId}}      AS featureRowId,
    f.{{QbSponsorFeature.userId}}            AS userId,
    f.{{QbSponsorFeature.feature}}           AS feature,
    f.{{QbSponsorFeature.status}}            AS status,
    f.{{QbSponsorFeature.note}}              AS note,
    f.{{QbSponsorFeature.appliedAt}}         AS appliedAt,
    f.{{QbSponsorFeature.approvalRequestId}} AS approvalRequestId,
    f.{{QbSponsorFeature.cashLimit}}         AS cashLimit,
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
    coalesce((SELECT string_agg(g.{{QbSponsorFeature.feature}}, ',' ORDER BY array_position(
                  ARRAY['PLATFORM', 'OFFLINE_REDEEM', 'DIGITAL_PRIZE', 'SPONSOR_CASH', 'BENEFIT_SPONSOR',
                        'BENEFIT_PROVIDER', 'AI'], CAST(g.{{QbSponsorFeature.feature}} AS text)))
              FROM {{QbSponsorFeature}} g
              WHERE g.{{QbSponsorFeature.userId}} = f.{{QbSponsorFeature.userId}}
                AND g.{{QbSponsorFeature.status}} = 'GRANTED'), '') AS granted,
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
        AND r.{{QbReport.publisherId}} = f.{{QbSponsorFeature.userId}}) AS reports,
    qso.{{QbSponsorOperator.operatorId}}     AS operatorId,
    qop.{{QbOperator.name}}                  AS operatorName
FROM {{QbSponsorFeature}} f
LEFT JOIN {{QbSponsor}} s ON s.{{QbSponsor.userId}} = f.{{QbSponsorFeature.userId}}
LEFT JOIN {{QbSponsorOperator}} qso ON qso.{{QbSponsorOperator.userId}} = f.{{QbSponsorFeature.userId}}
LEFT JOIN {{QbOperator}} qop ON qop.{{QbOperator.operatorId}} = qso.{{QbSponsorOperator.operatorId}}
WHERE f.{{QbSponsorFeature.source}} = 'APPLICATION'
  AND (CAST(:featureRowId AS text) IS NULL OR f.{{QbSponsorFeature.featureRowId}} = CAST(:featureRowId AS text))
  AND (CAST(:status AS text) IS NULL OR f.{{QbSponsorFeature.status}} = CAST(:status AS text))
