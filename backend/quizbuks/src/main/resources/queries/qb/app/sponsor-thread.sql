/*---
id: qb.app.sponsor-thread
description: "T4c (board ㉒): one thread with a Sponsor on the taker's side, the messages of all the caller's conversations with the publisher of the one given (one a quiz, Q82), newest first, each with the quiz it is about; older ones before a message"
entities: [QbConversation, QbConversationMessage, QbPublicationCard]
datasets:
  QbConversation: urn:jabiz:dataset:taker:QbConversation
  QbConversationMessage: urn:jabiz:dataset:default:QbConversationMessage
  QbPublicationCard: urn:jabiz:dataset:default:QbPublicationCard
params:
  conversationId: { kind: { type: text, maxLength: 36 }, required: true, description: "One of the caller's conversations with the Sponsor" }
  before:         { like: QbConversationMessage.createdAt, description: "Only messages older than this one (its time)" }
  beforeId:       { kind: { type: text, maxLength: 36 }, description: "The message of before, for messages written at the same time" }
results:
  messageId:       { from: QbConversationMessage.messageId }
  conversationId:  { from: QbConversation.conversationId }
  publicationId:   { from: QbConversation.publicationId }
  publicationName: { from: QbPublicationCard.name }
  cover:           { from: QbPublicationCard.cover }
  sender:          { from: QbConversationMessage.sender }
  body:            { from: QbConversationMessage.body }
  createdAt:       { from: QbConversationMessage.createdAt }
list:
  sorts: [createdAt]
  defaultSort: { field: createdAt, asc: false }
  key: [messageId]
permissions: [qb.conversation.use]
---*/
-- Every text in the caller's interface language (:__language, 17zz61), else its author's original (qb_text, V176/V178; the three languages, package 3).
-- The data stays one conversation a quiz (Q82); only the taker's page shows them as one thread a Sponsor. The view
-- holds the caller's conversations as taker only, so the anchor and the thread are both the caller's; the sender's
-- user is never returned (D-Q82-8). Paged by time (before, beforeId) rather than by offset, so new messages do not
-- shift the older pages.
WITH anchor AS (
    SELECT a.{{QbConversation.publisherKind}} AS kindOf, a.{{QbConversation.publisherId}} AS whom
    FROM {{QbConversation}} a
    WHERE a.{{QbConversation.conversationId}} = CAST(:conversationId AS text)
)
SELECT
    m.{{QbConversationMessage.messageId}} AS messageId,
    c.{{QbConversation.conversationId}}   AS conversationId,
    c.{{QbConversation.publicationId}}    AS publicationId,
    qb_text(CAST(p.{{QbPublicationCard.translations}} AS jsonb), 'name', CAST(:__language AS text), CAST(p.{{QbPublicationCard.name}} AS text)) AS publicationName,
    p.{{QbPublicationCard.cover}}         AS cover,
    m.{{QbConversationMessage.sender}}    AS sender,
    m.{{QbConversationMessage.body}}      AS body,
    m.{{QbConversationMessage.createdAt}} AS createdAt
FROM anchor
JOIN {{QbConversation}} c
    ON c.{{QbConversation.publisherKind}} = anchor.kindOf AND c.{{QbConversation.publisherId}} = anchor.whom
JOIN {{QbConversationMessage}} m
    ON m.{{QbConversationMessage.conversationId}} = c.{{QbConversation.conversationId}}
LEFT JOIN {{QbPublicationCard}} p ON p.{{QbPublicationCard.publicationId}} = c.{{QbConversation.publicationId}}
WHERE CAST(:before AS timestamptz) IS NULL
   OR m.{{QbConversationMessage.createdAt}} < CAST(:before AS timestamptz)
   OR (m.{{QbConversationMessage.createdAt}} = CAST(:before AS timestamptz)
       AND CAST(m.{{QbConversationMessage.messageId}} AS text) < CAST(:beforeId AS text))
