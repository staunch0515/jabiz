/*---
id: qb.system.mail-waiting-due
description: "Q119v (ruling R2): Sponsors whose mail of a prize claim or a conversation waiting for them was deferred within the hour and whose last such mail went before the given time, oldest first (the items of the job qb.mail-waiting-due)"
entities: [QbMailNotice]
datasets:
  QbMailNotice: urn:jabiz:dataset:default:QbMailNotice
params:
  before: { like: QbMailNotice.lastSentAt, required: true, description: "The run's time less the hour (the last mail went by then)" }
results:
  noticeId:   { from: QbMailNotice.noticeId }
  sponsorId:  { from: QbMailNotice.recipientId }
  kind:       { from: QbMailNotice.kind }
  lastSentAt: { from: QbMailNotice.lastSentAt }
list:
  sorts: [lastSentAt]
  defaultSort: { field: lastSentAt, asc: true }
  key: [noticeId]
permissions: [qb.messaging.system]
---*/
-- Through the partial index on the pending rows (V13). QB_MAIL_WAITING_DUE reads the row again under the Sponsor's
-- notices' lock and mails only while something still waits for them.
SELECT n.{{QbMailNotice.noticeId}} AS noticeId, n.{{QbMailNotice.recipientId}} AS sponsorId,
       n.{{QbMailNotice.kind}} AS kind, n.{{QbMailNotice.lastSentAt}} AS lastSentAt
FROM {{QbMailNotice}} n
WHERE n.{{QbMailNotice.pending}} AND n.{{QbMailNotice.kind}} IN ('PRIZE_CLAIM', 'CONVERSATION')
  AND n.{{QbMailNotice.lastSentAt}} <= :before
