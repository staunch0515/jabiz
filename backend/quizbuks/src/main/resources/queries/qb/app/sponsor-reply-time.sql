/*---
id: qb.app.sponsor-reply-time
description: "T4 (board ㉑f 一般一天内回复): how soon one Sponsor (by their page's handle) usually answers a 学者 in their conversations: of the last 90 days, the median time from a 学者's message to the Sponsor's next reply, as a bucket (HOUR, DAY, DAYS), and only with at least 5 replies; one row, the bucket null otherwise"
entities: [QbSponsorPage, QbConversationMessage]
datasets:
  QbSponsorPage: urn:jabiz:dataset:public:QbSponsorPage
  QbConversationMessage: urn:jabiz:dataset:default:QbConversationMessage
params:
  handle: { like: QbSponsorPage.handle, required: true, description: "The Sponsor's page (its handle, lowercase)" }
  at:     { kind: { type: temporal, role: EVENT_TIME }, required: true, description: "Now (the page's): the 90 days end here" }
results:
  replies: { kind: { type: numeric, precision: 9, scale: 0 } }
  bucket:  { kind: { type: text, maxLength: 8 } }
permissions: [qb.play]
---*/
-- Only an aggregate leaves the template: no message, no 学者, no single time. A wait starts at the first of the 学者's
-- messages since the Sponsor last wrote in that conversation (several messages in a row are one wait) and ends at the
-- Sponsor's next message; a wait the Sponsor has not answered yet is not counted. Waits that started in the 90 days
-- before :at count. Fewer than 5 answered waits say nothing (bucket null: the page leaves the line out). The bucket
-- is the board's wording: HOUR = within an hour, DAY = within a day, DAYS = within three days; slower says nothing.
WITH sponsor AS (
    SELECT pg.{{QbSponsorPage.userId}} AS userId FROM {{QbSponsorPage}} pg WHERE pg.{{QbSponsorPage.handle}} = :handle
),
messages AS (
    SELECT m.{{QbConversationMessage.conversationId}} AS conversationId, m.{{QbConversationMessage.sender}} AS side,
           m.{{QbConversationMessage.createdAt}} AS createdAt,
           lag(m.{{QbConversationMessage.sender}}) OVER (PARTITION BY m.{{QbConversationMessage.conversationId}}
               ORDER BY m.{{QbConversationMessage.createdAt}}, m.{{QbConversationMessage.messageId}}) AS before
    FROM {{QbConversationMessage}} m
    WHERE m.{{QbConversationMessage.publisherKind}} = 'SPONSOR'
      AND m.{{QbConversationMessage.publisherId}} = (SELECT userId FROM sponsor)
),
waits AS (
    SELECT w.createdAt AS askedAt,
           (SELECT min(r.createdAt) FROM messages r
            WHERE r.conversationId = w.conversationId AND r.side = 'SPONSOR' AND r.createdAt >= w.createdAt) AS repliedAt
    FROM messages w
    WHERE w.side = 'TAKER' AND w.before IS DISTINCT FROM 'TAKER'
      AND w.createdAt > CAST(:at AS timestamptz) - interval '90 days' AND w.createdAt <= CAST(:at AS timestamptz)
),
answered AS (
    SELECT extract(epoch FROM repliedAt - askedAt) AS seconds FROM waits WHERE repliedAt IS NOT NULL
),
summary AS (
    SELECT count(*) AS replies, percentile_cont(0.5) WITHIN GROUP (ORDER BY seconds) AS median FROM answered
)
SELECT CAST(s.replies AS numeric(9, 0)) AS replies,
       CASE WHEN s.replies < 5 THEN NULL
            WHEN s.median <= 3600 THEN 'HOUR'
            WHEN s.median <= 86400 THEN 'DAY'
            WHEN s.median <= 259200 THEN 'DAYS'
       END AS bucket
FROM summary s
