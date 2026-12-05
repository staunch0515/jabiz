/*---
id: qb.admin.achievement-awards
description: "Q118d-2: the achievements got, by subject or achievement: when and how each was got, whether it was revoked (when, why, and whether by hand: a bar, D12 C), and the request to revoke it that waits for review"
entities: [QbAchievementAward, QbAchievementAwardRevocation, QbAchievementRevokeRequest]
datasets:
  QbAchievementAward: urn:jabiz:dataset:default:QbAchievementAward
  QbAchievementAwardRevocation: urn:jabiz:dataset:default:QbAchievementAwardRevocation
  QbAchievementRevokeRequest: urn:jabiz:dataset:default:QbAchievementRevokeRequest
params:
  subjectId:     { like: QbAchievementAward.subjectId, description: Only this subject's }
  achievementId: { like: QbAchievementAward.achievementId, description: Only this achievement's }
results:
  awardId:           { from: QbAchievementAward.awardId }
  subjectKind:       { from: QbAchievementAward.subjectKind }
  subjectId:         { from: QbAchievementAward.subjectId }
  achievementId:     { from: QbAchievementAward.achievementId }
  ownerId:           { from: QbAchievementAward.ownerId }
  source:            { from: QbAchievementAward.source }
  awardedAt:         { from: QbAchievementAward.awardedAt }
  basis:             { from: QbAchievementAward.basis }
  revokedAt:         { from: QbAchievementAwardRevocation.revokedAt }
  revokeReason:      { from: QbAchievementAwardRevocation.reason }
  revokeKind:        { from: QbAchievementAwardRevocation.kind }
  requestId:         { from: QbAchievementRevokeRequest.requestId }
  requestStatus:     { from: QbAchievementRevokeRequest.status }
  approvalRequestId: { from: QbAchievementRevokeRequest.approvalRequestId }
  requestedBy:       { from: QbAchievementRevokeRequest.requestedBy }
list:
  sorts: [awardedAt]
  defaultSort: { field: awardedAt, asc: false }
  filters: [subjectKind, source]
  key: [awardId]
permissions: [qb.admin.trees.read]
---*/
-- revokeKind: LIT (taken back with the node that gave it; an old revocation without a kind is one too) or MANUAL (by
-- the four-eyes request: it bars the achievement for that subject for good). At least one of the two is given in
-- practice; none lists every record.
SELECT w.{{QbAchievementAward.awardId}} AS awardId, w.{{QbAchievementAward.subjectKind}} AS subjectKind,
       w.{{QbAchievementAward.subjectId}} AS subjectId, w.{{QbAchievementAward.achievementId}} AS achievementId,
       w.{{QbAchievementAward.ownerId}} AS ownerId, w.{{QbAchievementAward.source}} AS source,
       w.{{QbAchievementAward.awardedAt}} AS awardedAt, w.{{QbAchievementAward.basis}} AS basis,
       r.{{QbAchievementAwardRevocation.revokedAt}} AS revokedAt, r.{{QbAchievementAwardRevocation.reason}} AS revokeReason,
       coalesce(r.{{QbAchievementAwardRevocation.kind}},
                CASE WHEN r.{{QbAchievementAwardRevocation.revokedAt}} IS NOT NULL THEN 'LIT' END) AS revokeKind,
       q.{{QbAchievementRevokeRequest.requestId}} AS requestId, q.{{QbAchievementRevokeRequest.status}} AS requestStatus,
       q.{{QbAchievementRevokeRequest.approvalRequestId}} AS approvalRequestId,
       q.{{QbAchievementRevokeRequest.requestedBy}} AS requestedBy
FROM {{QbAchievementAward}} w
LEFT JOIN {{QbAchievementAwardRevocation}} r
    ON r.{{QbAchievementAwardRevocation.awardId}} = CAST(w.{{QbAchievementAward.awardId}} AS text)
LEFT JOIN {{QbAchievementRevokeRequest}} q
    ON q.{{QbAchievementRevokeRequest.awardId}} = CAST(w.{{QbAchievementAward.awardId}} AS text)
    AND q.{{QbAchievementRevokeRequest.status}} = 'REVIEW'
WHERE (CAST(:subjectId AS text) IS NULL OR w.{{QbAchievementAward.subjectId}} = CAST(:subjectId AS text))
  AND (CAST(:achievementId AS text) IS NULL OR w.{{QbAchievementAward.achievementId}} = CAST(:achievementId AS text))
