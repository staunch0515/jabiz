/*---
id: qb.admin.sponsors
description: Sponsor onboarding (P-09) with the sponsor's name and address, newest application first
entities: [QbSponsor, SecUser, QbSponsorRewardMethods, QbSponsorOperator, QbOperator]
datasets:
  QbSponsor: urn:jabiz:dataset:default:QbSponsor
  QbSponsorRewardMethods: urn:jabiz:dataset:default:QbSponsorRewardMethods
  QbSponsorOperator: urn:jabiz:dataset:default:QbSponsorOperator
  QbOperator: urn:jabiz:dataset:default:QbOperator
params:
  userId: { like: QbSponsor.userId, description: "Only this sponsor (the described review page, Q116)" }
  reviewStatus: { like: QbSponsor.reviewStatus, description: "Only sponsors of this review status (the described review queue, Q116)" }
  q:       { kind: { type: text, maxLength: 100 }, description: "Only sponsors whose company or contact contains this text, or whose address or user id is this (the sponsor picker: there may be millions)" }
  waiting: { kind: { type: bool }, description: "Q119k: true: only sponsors waiting for review, their application or a change of their profile (the review queue)" }
results:
  onboardingId:      { from: QbSponsor.onboardingId }
  userId:            { from: QbSponsor.userId }
  company:           { from: QbSponsor.company }
  contactName:       { from: QbSponsor.contactName }
  email:             { from: SecUser.email }
  reviewStatus:      { from: QbSponsor.reviewStatus }
  submittedAt:       { from: QbSponsor.submittedAt }
  approvedAt:        { from: QbSponsor.approvedAt }
  rejectReason:      { from: QbSponsor.rejectReason }
  approvalRequestId: { from: QbSponsor.approvalRequestId }
  # Q116: the approval request while the application waits for a decision, else none.
  pendingApprovalId: { from: QbSponsor.approvalRequestId }
  rewardMethods:     { from: QbSponsorRewardMethods.methods }
  # Q119k: a change of name, logo and introduction waiting for review (PENDING) or sent back; and since when the sponsor
  # waits, the change's submission when one waits, else the application's.
  changeStatus:      { from: QbSponsor.changeStatus }
  waitingSince:      { from: QbSponsor.submittedAt }
  operatorId:        { from: QbSponsorOperator.operatorId }
  operatorName:      { from: QbOperator.name }
personal: [company, contactName, email]
list:
  filters: [reviewStatus, submittedAt, operatorId, changeStatus]
  sorts:   [submittedAt, approvedAt, company, waitingSince]
  defaultSort: { field: submittedAt, asc: false }
  key: [onboardingId]
permissions: [qb.admin.users.read]
---*/
-- Reviewing is the platform's approval panel (/tasks); this is the queue to look things up in.
SELECT
    s.{{QbSponsor.onboardingId}}      AS onboardingId,
    s.{{QbSponsor.userId}}            AS userId,
    s.{{QbSponsor.company}}           AS company,
    s.{{QbSponsor.contactName}}       AS contactName,
    u.{{SecUser.email}}               AS email,
    s.{{QbSponsor.reviewStatus}}      AS reviewStatus,
    s.{{QbSponsor.submittedAt}}       AS submittedAt,
    s.{{QbSponsor.approvedAt}}        AS approvedAt,
    s.{{QbSponsor.rejectReason}}      AS rejectReason,
    s.{{QbSponsor.approvalRequestId}} AS approvalRequestId,
    CASE WHEN s.{{QbSponsor.reviewStatus}} = 'PENDING' THEN s.{{QbSponsor.approvalRequestId}} END AS pendingApprovalId,
    coalesce(rm.{{QbSponsorRewardMethods.methods}}, 'PLATFORM') AS rewardMethods,
    s.{{QbSponsor.changeStatus}}      AS changeStatus,
    CASE WHEN s.{{QbSponsor.changeStatus}} = 'PENDING' THEN s.{{QbSponsor.changeSubmittedAt}}
         ELSE s.{{QbSponsor.submittedAt}} END AS waitingSince,
    a.{{QbSponsorOperator.operatorId}} AS operatorId,
    o.{{QbOperator.name}}             AS operatorName
FROM {{QbSponsor}} s
LEFT JOIN {{SecUser}} u ON CAST(u.{{SecUser.userId}} AS text) = s.{{QbSponsor.userId}}
-- Q22: the reward methods an administrator allowed; PLATFORM alone without a setting.
LEFT JOIN {{QbSponsorRewardMethods}} rm ON rm.{{QbSponsorRewardMethods.userId}} = s.{{QbSponsor.userId}}
-- Q48a, F-S1: the sponsor's operator (every sponsor has one).
LEFT JOIN {{QbSponsorOperator}} a ON a.{{QbSponsorOperator.userId}} = s.{{QbSponsor.userId}}
LEFT JOIN {{QbOperator}} o ON o.{{QbOperator.operatorId}} = a.{{QbSponsorOperator.operatorId}}
WHERE (CAST(:userId AS text) IS NULL OR s.{{QbSponsor.userId}} = CAST(:userId AS text))
  AND (CAST(:reviewStatus AS text) IS NULL OR s.{{QbSponsor.reviewStatus}} = CAST(:reviewStatus AS text))
  AND (CAST(:q AS text) IS NULL OR s.{{QbSponsor.userId}} = CAST(:q AS text)
       OR lower(coalesce(u.{{SecUser.email}}, '')) = lower(CAST(:q AS text))
       OR strpos(lower(coalesce(s.{{QbSponsor.company}}, '')), lower(CAST(:q AS text))) > 0
       OR strpos(lower(coalesce(s.{{QbSponsor.contactName}}, '')), lower(CAST(:q AS text))) > 0)
  AND (CAST(:waiting AS boolean) IS NOT TRUE OR s.{{QbSponsor.reviewStatus}} = 'PENDING'
       OR s.{{QbSponsor.changeStatus}} = 'PENDING')
