/*---
id: qb.sponsor.conversations
description: "The sponsor's conversations with takers (Q82): the taker's name, the quiz, the last message and whether the taker wrote since the sponsor last read; those waiting for a reply first, then newest"
entities: [QbConversation, QbConversationMessage, QbPublicationCard, QbProfile, QbAttempt, QbTree, QbTreeVersion, QbTreeNodeDef, QbTreeLit, QbTreeLitRevocation]
datasets:
  QbConversation: urn:jabiz:dataset:sponsor:QbConversation
  QbConversationMessage: urn:jabiz:dataset:default:QbConversationMessage
  QbPublicationCard: urn:jabiz:dataset:default:QbPublicationCard
  QbProfile: urn:jabiz:dataset:default:QbProfile
  QbAttempt: urn:jabiz:dataset:default:QbAttempt
  QbTree: urn:jabiz:dataset:default:QbTree
  QbTreeVersion: urn:jabiz:dataset:default:QbTreeVersion
  QbTreeNodeDef: urn:jabiz:dataset:default:QbTreeNodeDef
  QbTreeLit: urn:jabiz:dataset:default:QbTreeLit
  QbTreeLitRevocation: urn:jabiz:dataset:default:QbTreeLitRevocation
params:
  conversationId: { kind: { type: text, maxLength: 36 }, description: "Only this conversation (the conversation page's heading)" }
  waiting:        { kind: { type: bool }, description: "Only open conversations whose last message is the taker's (true)" }
results:
  conversationId:  { from: QbConversation.conversationId }
  publicationId:   { from: QbConversation.publicationId }
  publicationName: { from: QbPublicationCard.name }
  series:          { from: QbPublicationCard.series }
  issueNo:         { from: QbPublicationCard.issueNo }
  takerName:       { from: QbProfile.displayName }
  status:          { from: QbConversation.status }
  closedBy:        { from: QbConversation.closedBy }
  openedAt:        { from: QbConversation.openedAt }
  lastMessageAt:   { from: QbConversation.lastMessageAt }
  lastSender:      { from: QbConversation.lastSender }
  lastBody:        { from: QbConversationMessage.body }
  unread:          { kind: { type: bool } }
  waitingReply:    { kind: { type: bool } }
  score:           { from: QbAttempt.score }
  passed:          { from: QbAttempt.passed }
  tierName:        { kind: { type: text } }
list:
  filters: [status, publicationId, lastMessageAt]
  sorts:   [waitingReply, lastMessageAt, openedAt]
  defaultSort: { field: lastMessageAt, asc: false }
  key: [conversationId]
permissions: [qb.publication.write]
---*/
-- The view holds the sponsor's own conversations (theirs as publisher). The taker shows by their profile's name, never
-- their address or id (D-Q82-8); unread is ConversationRules.unread for the sponsor's side; waitingReply an open one
-- the taker wrote last in (the page puts them first, D-Q82 risk "unanswered"). Q119e (board S18): the heading says
-- the score of the attempt the taker asked from, and the taker's tier with this sponsor: the lit node (not revoked)
-- of the highest seq on the sponsor's tier graphs in effect (kind TIERS), its name as the graph's JSON {lang: text};
-- none when the sponsor has no tier graph or the taker lit none. One taker's own tier, shown to the sponsor they
-- wrote to, as the taker's public profile shows it (⑮); never a count.
SELECT
    c.{{QbConversation.conversationId}} AS conversationId,
    c.{{QbConversation.publicationId}}  AS publicationId,
    p.{{QbPublicationCard.name}}        AS publicationName,
    -- P25 (S18): "答「发布」第 3 期时问的"; none when the publication is in no series.
    p.{{QbPublicationCard.series}}      AS series,
    p.{{QbPublicationCard.issueNo}}     AS issueNo,
    t.{{QbProfile.displayName}}         AS takerName,
    c.{{QbConversation.status}}         AS status,
    c.{{QbConversation.closedBy}}       AS closedBy,
    c.{{QbConversation.openedAt}}       AS openedAt,
    c.{{QbConversation.lastMessageAt}}  AS lastMessageAt,
    c.{{QbConversation.lastSender}}     AS lastSender,
    m.last_body                         AS lastBody,
    (c.{{QbConversation.lastSender}} <> 'SPONSOR'
     AND (c.{{QbConversation.sponsorReadAt}} IS NULL
          OR c.{{QbConversation.sponsorReadAt}} < c.{{QbConversation.lastMessageAt}})) AS unread,
    (c.{{QbConversation.status}} = 'OPEN' AND c.{{QbConversation.lastSender}} = 'TAKER') AS waitingReply,
    a.{{QbAttempt.score}}               AS score,
    a.{{QbAttempt.passed}}              AS passed,
    tier.tier_label                      AS tierName
FROM {{QbConversation}} c
LEFT JOIN {{QbPublicationCard}} p ON p.{{QbPublicationCard.publicationId}} = c.{{QbConversation.publicationId}}
LEFT JOIN {{QbProfile}} t ON t.{{QbProfile.userId}} = c.{{QbConversation.takerId}}
LEFT JOIN LATERAL (
    SELECT x.{{QbConversationMessage.body}} AS last_body
    FROM {{QbConversationMessage}} x
    WHERE x.{{QbConversationMessage.conversationId}} = c.{{QbConversation.conversationId}}
    ORDER BY x.{{QbConversationMessage.createdAt}} DESC
    LIMIT 1
) m ON true
LEFT JOIN {{QbAttempt}} a ON CAST(a.{{QbAttempt.attemptId}} AS text) = c.{{QbConversation.attemptId}}
LEFT JOIN LATERAL (
    SELECT CAST(d.{{QbTreeNodeDef.name}} AS text) AS tier_label
    FROM {{QbTree}} t
    JOIN {{QbTreeVersion}} v ON v.{{QbTreeVersion.versionId}} = t.{{QbTree.currentVersionId}}
    JOIN {{QbTreeNodeDef}} d ON d.{{QbTreeNodeDef.versionId}} = t.{{QbTree.currentVersionId}}
    JOIN {{QbTreeLit}} l ON l.{{QbTreeLit.treeId}} = CAST(t.{{QbTree.treeId}} AS text)
                        AND l.{{QbTreeLit.nodeId}} = d.{{QbTreeNodeDef.nodeId}}
                        AND l.{{QbTreeLit.subjectId}} = c.{{QbConversation.takerId}}
    WHERE t.{{QbTree.ownerKind}} = 'SPONSOR' AND t.{{QbTree.ownerId}} = c.{{QbConversation.publisherId}}
      AND t.{{QbTree.retiredAt}} IS NULL AND v.{{QbTreeVersion.kind}} = 'TIERS'
      AND NOT EXISTS (SELECT 1 FROM {{QbTreeLitRevocation}} r
                      WHERE r.{{QbTreeLitRevocation.litId}} = CAST(l.{{QbTreeLit.litId}} AS text))
    ORDER BY d.{{QbTreeNodeDef.seq}} DESC
    LIMIT 1
) tier ON true
WHERE (CAST(:conversationId AS text) IS NULL OR c.{{QbConversation.conversationId}} = CAST(:conversationId AS text))
  AND (CAST(:waiting AS boolean) IS NULL OR CAST(:waiting AS boolean) = false
       OR c.{{QbConversation.status}} = 'OPEN' AND c.{{QbConversation.lastSender}} = 'TAKER')
