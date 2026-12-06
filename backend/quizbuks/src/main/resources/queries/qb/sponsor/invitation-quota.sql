/*---
id: qb.sponsor.invitation-quota
description: "Q119e (board S19b): how many invitation mails the sponsor queued on a day (the daily quota's count), for the page's \"今天还能发 N 封\""
entities: [QbInvitationQuota]
datasets:
  QbInvitationQuota: urn:jabiz:dataset:sponsor:QbInvitationQuota
params:
  day: { like: QbInvitationQuota.day, required: true, description: "The day, YYYY-MM-DD in the zone the quota counts in (jabiz.fiscal-year-zone, the page's index value fiscal-zone)" }
results:
  day:  { kind: { type: text, maxLength: 10 } }
  sent: { kind: { type: numeric, precision: 9, scale: 0 } }
permissions: [qb.publication.write]
---*/
-- One row, 0 before the sponsor's first send of the day (their own quota only, the dataset's scope). What is left is
-- quizbuks.invitations.sends-per-day (the page's index value invitation-sends-per-day) less this; the send itself checks
-- the quota under its lock (QB_INVITATION_SEND, _RESEND).
SELECT CAST(:day AS varchar(10)) AS day,
       coalesce((SELECT q.{{QbInvitationQuota.sent}} FROM {{QbInvitationQuota}} q
                 WHERE q.{{QbInvitationQuota.day}} = CAST(:day AS text) LIMIT 1), 0) AS sent
