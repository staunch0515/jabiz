/*---
id: qb.sponsor.invitations
description: The invitation list of one of the sponsor's publications (Q25), with each address's mail and answer; searched by address
entities: [QbInvitation, QbAttempt, QbRedemption, QbCashReward, QbDigitalPrize]
datasets:
  QbInvitation: urn:jabiz:dataset:sponsor:QbInvitation
  QbAttempt: urn:jabiz:dataset:default:QbAttempt
  QbRedemption: urn:jabiz:dataset:sponsor:QbRedemption
  QbCashReward: urn:jabiz:dataset:sponsor:QbCashReward
  QbDigitalPrize: urn:jabiz:dataset:sponsor:QbDigitalPrize
params:
  publicationId: { like: QbInvitation.publicationId, required: true, description: The publication }
  status:        { like: QbInvitation.status, description: Only invitations in this state }
  q:             { kind: { type: text, maxLength: 100 }, description: Only addresses containing this text }
  group:         { kind: { type: text, maxLength: 10 }, description: "Q119e (board S19b), the list's filter: UNSENT (added or sending), SENT (sent, not started), STARTED (started or answered) or BOUNCED" }
results:
  invitationId: { from: QbInvitation.invitationId }
  email:        { from: QbInvitation.email }
  status:       { from: QbInvitation.status }
  addedAt:      { from: QbInvitation.addedAt }
  sentCount:    { from: QbInvitation.sentCount }
  lastSentAt:   { from: QbInvitation.lastSentAt }
  startedAt:    { from: QbInvitation.startedAt }
  answeredAt:   { from: QbInvitation.answeredAt }
  score:        { from: QbInvitation.score }
  reward:       { from: QbInvitation.reward }
  passed:       { from: QbAttempt.passed }
  prizeTaken:   { kind: { type: bool } }
  bouncedAt:    { from: QbInvitation.bouncedAt }
  bounceReason: { from: QbInvitation.bounceReason }
list:
  filters: [status, addedAt, answeredAt]
  sorts:   [addedAt, answeredAt, email, score]
  defaultSort: { field: addedAt, asc: false }
  key: [invitationId]
permissions: [qb.publication.write]
---*/
-- The sponsor's own lists only (the dataset's scope). The text is found as written: strpos takes it literally.
-- Q119e (board S19b): an answered row says whether the attempt passed and whether its prize was collected (handed
-- over in store, cash marked paid, digital delivered); a bounced row when and why its mail came back.
SELECT
    i.{{QbInvitation.invitationId}} AS invitationId,
    i.{{QbInvitation.email}}        AS email,
    i.{{QbInvitation.status}}       AS status,
    i.{{QbInvitation.addedAt}}      AS addedAt,
    i.{{QbInvitation.sentCount}}    AS sentCount,
    i.{{QbInvitation.lastSentAt}}   AS lastSentAt,
    i.{{QbInvitation.startedAt}}    AS startedAt,
    i.{{QbInvitation.answeredAt}}   AS answeredAt,
    i.{{QbInvitation.score}}        AS score,
    i.{{QbInvitation.reward}}       AS reward,
    a.{{QbAttempt.passed}}          AS passed,
    (EXISTS (SELECT 1 FROM {{QbRedemption}} r WHERE r.{{QbRedemption.attemptId}} = i.{{QbInvitation.attemptId}}
                AND r.{{QbRedemption.status}} = 'REDEEMED')
     OR EXISTS (SELECT 1 FROM {{QbCashReward}} k WHERE k.{{QbCashReward.attemptId}} = i.{{QbInvitation.attemptId}}
                AND k.{{QbCashReward.status}} IN ('MARKED_PAID', 'CONFIRMED'))
     OR EXISTS (SELECT 1 FROM {{QbDigitalPrize}} g WHERE g.{{QbDigitalPrize.attemptId}} = i.{{QbInvitation.attemptId}}
                AND g.{{QbDigitalPrize.status}} IN ('DELIVERED', 'CONFIRMED'))) AS prizeTaken,
    i.{{QbInvitation.bouncedAt}}    AS bouncedAt,
    i.{{QbInvitation.bounceReason}} AS bounceReason
FROM {{QbInvitation}} i
LEFT JOIN {{QbAttempt}} a ON CAST(a.{{QbAttempt.attemptId}} AS text) = i.{{QbInvitation.attemptId}}
WHERE i.{{QbInvitation.publicationId}} = :publicationId
  AND (CAST(:status AS text) IS NULL OR i.{{QbInvitation.status}} = CAST(:status AS text))
  AND (CAST(:q AS text) IS NULL OR strpos(i.{{QbInvitation.email}}, lower(CAST(:q AS text))) > 0)
  AND (CAST(:group AS text) IS NULL
       OR CAST(:group AS text) = 'UNSENT' AND i.{{QbInvitation.status}} IN ('ADDED', 'QUEUED')
       OR CAST(:group AS text) = 'SENT' AND i.{{QbInvitation.status}} = 'SENT'
       OR CAST(:group AS text) = 'STARTED' AND i.{{QbInvitation.status}} IN ('STARTED', 'ANSWERED')
       OR CAST(:group AS text) = 'BOUNCED' AND i.{{QbInvitation.status}} = 'BOUNCED')
