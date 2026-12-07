/*---
id: qb.system.broadcast-notify-due
description: "Board ㉚: the takers to tell, by push and mail, of a Sponsor's notice or the platform's announcement or promotion sent in the last day and not told yet (the items of the job qb.broadcast-notify)"
entities: [QbBroadcastFeed, QbBroadcastTarget, QbBroadcastNotified, QbInboxState, QbProfile, QbCountry, QbPublicationCard, QbInvitation, QbBlock, QbAttempt, QbTreeNode]
datasets:
  QbBroadcastFeed: urn:jabiz:dataset:default:QbBroadcastFeed
  QbBroadcastTarget: urn:jabiz:dataset:default:QbBroadcastTarget
  QbBroadcastNotified: urn:jabiz:dataset:default:QbBroadcastNotified
  QbInboxState: urn:jabiz:dataset:default:QbInboxState
  QbProfile: urn:jabiz:dataset:default:QbProfile
  QbCountry: urn:jabiz:dataset:default:QbCountry
  QbPublicationCard: urn:jabiz:dataset:default:QbPublicationCard
  QbInvitation: urn:jabiz:dataset:default:QbInvitation
  QbBlock: urn:jabiz:dataset:default:QbBlock
  QbAttempt: urn:jabiz:dataset:default:QbAttempt
  QbTreeNode: urn:jabiz:dataset:default:QbTreeNode
params:
  at: { like: QbBroadcastFeed.sentAt, required: true, description: The scheduled time of the run }
results:
  itemKey:     { kind: { type: text, maxLength: 36 } }
  broadcastId: { from: QbBroadcastFeed.broadcastId }
  userId:      { from: QbProfile.userId }
  kind:        { kind: { type: text, maxLength: 10 } }
  sentAt:      { from: QbBroadcastFeed.sentAt }
list:
  sorts: [itemKey]
  defaultSort: { field: itemKey, asc: true }
  key: [itemKey]
permissions: [qb.messaging.system]
---*/
-- Whom a live notice to the app reaches, as qb.app.inbox matches it (InboxMatchIT), narrowed for the notification:
-- a Sponsor's notice (SPONSOR) only to the takers who submitted an attempt of one of that Sponsor's publications
-- ("答过的发起方"); the platform's announcement or promotion (PLATFORM), never a system message. Only the notices sent
-- in the day before the run (a run missed for longer tells nobody late), and only the pairs not yet recorded in
-- qb_broadcast_notified. The tree condition is stricter than the inbox's (a node with prerequisites asks for an attempt
-- of the publication itself): a notification is never sent for what the inbox might not show. Whether the taker turned
-- the notification on is decided by the platform at delivery (decision D90). The item's key is an md5 of the pair
-- (36 characters at most); QB_BROADCAST_NOTIFY reads the notice and the record again.
WITH recent AS (
    SELECT f.{{QbBroadcastFeed.broadcastId}} AS n_notice, f.{{QbBroadcastFeed.senderKind}} AS n_sender_kind,
           f.{{QbBroadcastFeed.senderId}} AS n_sender, f.{{QbBroadcastFeed.type}} AS n_type,
           f.{{QbBroadcastFeed.targetMode}} AS n_mode, f.{{QbBroadcastFeed.regions}} AS n_regions,
           f.{{QbBroadcastFeed.publicationId}} AS n_publication, f.{{QbBroadcastFeed.sentAt}} AS n_sent
    FROM {{QbBroadcastFeed}} f
    WHERE f.{{QbBroadcastFeed.live}} AND f.{{QbBroadcastFeed.audience}} = 'APP'
      AND f.{{QbBroadcastFeed.sentAt}} <= :at
      AND f.{{QbBroadcastFeed.sentAt}} > CAST(:at AS timestamptz) - interval '1 day'
      AND (f.{{QbBroadcastFeed.senderKind}} = 'SPONSOR' OR f.{{QbBroadcastFeed.type}} IN ('NOTICE', 'PROMO'))
),
people AS (
    SELECT p.{{QbProfile.userId}} AS p_user, p.{{QbProfile.createdAt}} AS registered_at,
           coalesce(co.{{QbCountry.regions}}, 'GLOBAL') AS p_regions,
           coalesce(st.{{QbInboxState.promoOff}}, false) AS no_promo
    FROM {{QbProfile}} p
    LEFT JOIN {{QbCountry}} co ON co.{{QbCountry.code}} = p.{{QbProfile.countryCode}}
    LEFT JOIN {{QbInboxState}} st ON st.{{QbInboxState.userId}} = p.{{QbProfile.userId}}
),
sponsor_pairs AS (
    SELECT r.n_notice AS pair_notice, pe.p_user AS pair_user, r.n_sent AS pair_sent
    FROM recent r
    JOIN {{QbPublicationCard}} c ON c.{{QbPublicationCard.publicationId}} = r.n_publication
    JOIN people pe ON pe.p_user <> r.n_sender AND pe.p_user <> c.{{QbPublicationCard.publisherId}}
    WHERE r.n_sender_kind = 'SPONSOR'
      AND (r.n_mode = 'ALL'
           OR r.n_mode = 'REGIONS' AND string_to_array(r.n_regions, ',') && string_to_array(pe.p_regions, ','))
      AND c.{{QbPublicationCard.status}} IN ('SCHEDULED', 'LIVE') AND NOT c.{{QbPublicationCard.forSponsors}}
      AND (c.{{QbPublicationCard.audience}} = 'PUBLIC'
           AND string_to_array(c.{{QbPublicationCard.regions}}, ',') && string_to_array(pe.p_regions, ',')
           OR c.{{QbPublicationCard.audience}} = 'INVITED'
              AND EXISTS (SELECT 1 FROM {{QbInvitation}} inv
                          WHERE inv.{{QbInvitation.publicationId}} = c.{{QbPublicationCard.publicationId}}
                            AND inv.{{QbInvitation.userId}} = pe.p_user))
      -- "答过的发起方": a submitted attempt of any of this Sponsor's publications.
      AND EXISTS (SELECT 1 FROM {{QbAttempt}} a
                  JOIN {{QbPublicationCard}} ac ON ac.{{QbPublicationCard.publicationId}} = a.{{QbAttempt.publicationId}}
                  WHERE a.{{QbAttempt.userId}} = pe.p_user AND a.{{QbAttempt.submittedAt}} IS NOT NULL
                    AND ac.{{QbPublicationCard.publisherId}} = r.n_sender)
      AND NOT EXISTS (
          SELECT 1 FROM {{QbBlock}} bl
          WHERE bl.{{QbBlock.userId}} = pe.p_user
            AND ((bl.{{QbBlock.kind}} = 'PUBLICATION'
                  AND bl.{{QbBlock.objectId}} = CAST(c.{{QbPublicationCard.publicationId}} AS text))
              OR (bl.{{QbBlock.kind}} = 'QUIZ' AND bl.{{QbBlock.objectId}} = c.{{QbPublicationCard.quizId}})
              OR (bl.{{QbBlock.kind}} = 'SPONSOR' AND bl.{{QbBlock.objectId}} = c.{{QbPublicationCard.publisherId}})
              OR (bl.{{QbBlock.kind}} = 'PROVIDER'
                  AND bl.{{QbBlock.objectId}} = c.{{QbPublicationCard.videoProviderId}})))
      AND (c.{{QbPublicationCard.treeNodeId}} IS NULL
           OR EXISTS (SELECT 1 FROM {{QbAttempt}} ma
                      WHERE ma.{{QbAttempt.userId}} = pe.p_user
                        AND ma.{{QbAttempt.publicationId}} = c.{{QbPublicationCard.publicationId}})
           OR NOT EXISTS (
               SELECT 1 FROM {{QbTreeNode}} tn
               WHERE tn.{{QbTreeNode.treeId}} = c.{{QbPublicationCard.treeId}}
                 AND tn.{{QbTreeNode.nodeId}} = c.{{QbPublicationCard.treeNodeId}}
                 AND jsonb_array_length(CAST(coalesce(tn.{{QbTreeNode.beforeAnswer}}, '[]') AS jsonb)) > 0))
),
platform_pairs AS (
    SELECT r.n_notice AS pair_notice, pe.p_user AS pair_user, r.n_sent AS pair_sent
    FROM recent r
    JOIN people pe ON r.n_mode = 'ALL'
        OR r.n_mode = 'REGIONS' AND string_to_array(r.n_regions, ',') && string_to_array(pe.p_regions, ',')
        OR r.n_mode = 'USERS'
           AND EXISTS (SELECT 1 FROM {{QbBroadcastTarget}} t
                       WHERE t.{{QbBroadcastTarget.broadcastId}} = r.n_notice
                         AND t.{{QbBroadcastTarget.userId}} = pe.p_user)
    WHERE r.n_sender_kind = 'PLATFORM'
      AND (r.n_type <> 'PROMO' OR NOT pe.no_promo AND pe.registered_at <= r.n_sent)
),
pairs AS (
    SELECT pair_notice, pair_user, pair_sent, CAST('SPONSOR' AS varchar(10)) AS pair_kind FROM sponsor_pairs
    UNION ALL
    SELECT pair_notice, pair_user, pair_sent, CAST('PLATFORM' AS varchar(10)) FROM platform_pairs
)
SELECT CAST(md5(CAST(x.pair_notice AS text) || ':' || x.pair_user) AS varchar(36)) AS itemKey,
       x.pair_notice AS broadcastId,
       x.pair_user      AS userId,
       x.pair_kind         AS kind,
       x.pair_sent      AS sentAt
FROM pairs x
WHERE NOT EXISTS (SELECT 1 FROM {{QbBroadcastNotified}} n
                  WHERE n.{{QbBroadcastNotified.broadcastId}} = x.pair_notice
                    AND n.{{QbBroadcastNotified.userId}} = x.pair_user)
