/*---
id: qb.app.inbox-unread
description: >-
  How many messages and announcements of the taker's inbox are unread (the navigation's badge, U-61), each counted to
  at most 99
entities: [QbMessage, QbBroadcastFeed, QbBroadcastTarget, QbBroadcastReceipt, QbInboxState, QbProfile, QbCountry, QbPublicationCard, QbPublicationOwner, QbBlock, QbAttempt, QbTreeNode, QbTreeLit, QbTreeLitRevocation, QbAchievementAward, QbAchievementAwardRevocation, QbInvitation]
datasets:
  QbMessage: urn:jabiz:dataset:me:QbMessage
  QbBroadcastFeed: urn:jabiz:dataset:default:QbBroadcastFeed
  QbBroadcastTarget: urn:jabiz:dataset:me:QbBroadcastTarget
  QbBroadcastReceipt: urn:jabiz:dataset:me:QbBroadcastReceipt
  QbInboxState: urn:jabiz:dataset:me:QbInboxState
  QbProfile: urn:jabiz:dataset:me:QbProfile
  QbCountry: urn:jabiz:dataset:default:QbCountry
  QbInvitation: urn:jabiz:dataset:me:QbInvitation
  QbPublicationCard: urn:jabiz:dataset:default:QbPublicationCard
  QbPublicationOwner: urn:jabiz:dataset:me:QbPublicationOwner
  QbBlock: urn:jabiz:dataset:me:QbBlock
  QbAttempt: urn:jabiz:dataset:taker:QbAttempt
  QbTreeNode: urn:jabiz:dataset:default:QbTreeNode
  QbTreeLit: urn:jabiz:dataset:me:QbTreeLit
  QbAchievementAward: urn:jabiz:dataset:me:QbAchievementAward
  QbAchievementAwardRevocation: urn:jabiz:dataset:me:QbAchievementAwardRevocation
  QbTreeLitRevocation: urn:jabiz:dataset:me:QbTreeLitRevocation
params:
  withOldest: { kind: { type: bool }, description: "Also when the oldest unread broadcast was sent (QB_MESSAGE_MARK's read-through mark)" }
  languages: { kind: { type: text, maxLength: 20 }, description: "Given (any value): only the sponsors' notices about publications offering the caller's interface language (Q59b; the requester, 2026-12-15), the value itself no longer read; all when not given" }
results:
  messages:     { kind: { type: numeric, precision: 3, scale: 0 } }
  broadcasts:   { kind: { type: numeric, precision: 3, scale: 0 } }
  oldestUnread: { kind: { type: temporal, role: EVENT_TIME } }
permissions: [qb.me]
---*/
-- The conditions of qb.app.inbox (D-Q7-9; checked against it by InboxMatchIT), counting the unread only: the pages ask on entering,
-- when the app comes back to the front and every five minutes, so each count stops at 99 (the badge shows "99+"). The
-- unread messages are found through their partial index (V17). The broadcasts are the live ones only (the expiry job)
-- and of those only the ones sent at or after the reader's read-through mark: the ones before it were all read one by
-- one, so a reader who read everything costs no lookup per broadcast (review H1; QB_MESSAGE_MARK keeps the mark with
-- oldestUnread, which only it asks for). A broadcast that becomes visible later with an earlier time (a resumed
-- publication's notice, a promotion turned back on, a new country) is in the inbox as unread but not in the badge.
WITH me AS (
    SELECT
        (SELECT p.{{QbProfile.createdAt}} FROM {{QbProfile}} p LIMIT 1) AS registered_at,
        coalesce((SELECT co.{{QbCountry.regions}} FROM {{QbProfile}} p
                  JOIN {{QbCountry}} co ON co.{{QbCountry.code}} = p.{{QbProfile.countryCode}} LIMIT 1),
                 'GLOBAL') AS me_regions,
        (SELECT s.{{QbInboxState.readAllBefore}} FROM {{QbInboxState}} s LIMIT 1) AS all_read_before,
        (SELECT s.{{QbInboxState.readThrough}} FROM {{QbInboxState}} s LIMIT 1) AS through_mark,
        coalesce((SELECT s.{{QbInboxState.promoOff}} FROM {{QbInboxState}} s LIMIT 1), false) AS no_promo
),
unread_feed AS NOT MATERIALIZED (
        SELECT f.{{QbBroadcastFeed.sentAt}} AS sent
        FROM {{QbBroadcastFeed}} f
        CROSS JOIN me
        LEFT JOIN {{QbBroadcastReceipt}} r ON r.{{QbBroadcastReceipt.broadcastId}} = f.{{QbBroadcastFeed.broadcastId}}
        LEFT JOIN {{QbPublicationCard}} c ON c.{{QbPublicationCard.publicationId}} = f.{{QbBroadcastFeed.publicationId}}
        WHERE f.{{QbBroadcastFeed.live}} AND f.{{QbBroadcastFeed.audience}} = 'APP'
          AND (me.through_mark IS NULL OR f.{{QbBroadcastFeed.sentAt}} >= me.through_mark)
          AND r.{{QbBroadcastReceipt.readAt}} IS NULL
          AND (me.all_read_before IS NULL OR f.{{QbBroadcastFeed.sentAt}} > me.all_read_before)
          AND (f.{{QbBroadcastFeed.targetMode}} = 'ALL'
               OR f.{{QbBroadcastFeed.targetMode}} = 'REGIONS'
                  AND string_to_array(f.{{QbBroadcastFeed.regions}}, ',') && string_to_array(me.me_regions, ',')
               OR f.{{QbBroadcastFeed.targetMode}} = 'USERS'
                  AND EXISTS (SELECT 1 FROM {{QbBroadcastTarget}} t
                              WHERE t.{{QbBroadcastTarget.broadcastId}} = f.{{QbBroadcastFeed.broadcastId}}))
          AND (f.{{QbBroadcastFeed.type}} <> 'PROMO'
               OR NOT me.no_promo AND me.registered_at IS NOT NULL
                  AND me.registered_at <= f.{{QbBroadcastFeed.sentAt}})
          AND (f.{{QbBroadcastFeed.senderKind}} <> 'SPONSOR'
               OR c.{{QbPublicationCard.status}} IN ('SCHEDULED', 'LIVE') AND NOT c.{{QbPublicationCard.forSponsors}}
                  -- Q119e §3 B2 (S19, refines D-Q25-8): a notice about an invited publication reaches only the invitees who
                  -- opened their invitation with an account (the caller's claimed rows), never everybody in its card's GLOBAL.
                  AND (c.{{QbPublicationCard.audience}} = 'PUBLIC'
                       AND string_to_array(c.{{QbPublicationCard.regions}}, ',') && string_to_array(me.me_regions, ',')
                       OR c.{{QbPublicationCard.audience}} = 'INVITED'
                          AND EXISTS (SELECT 1 FROM {{QbInvitation}} inv
                                      WHERE inv.{{QbInvitation.publicationId}} = c.{{QbPublicationCard.publicationId}}))
                  -- Q59b: as the inbox's list.
                  AND (CAST(:languages AS text) IS NULL
                       OR CAST(:__language AS text)
                          = ANY(string_to_array(coalesce(c.{{QbPublicationCard.languages}}, c.{{QbPublicationCard.language}}), ',')))
                  AND NOT EXISTS (SELECT 1 FROM {{QbPublicationOwner}} own
                                  WHERE own.{{QbPublicationOwner.publicationId}} = f.{{QbBroadcastFeed.publicationId}}))
          -- F-S8: a sponsor's notice or a promotion about a publication the caller blocked (its publication, quiz, sponsor or
          -- video's provider) is left out; a system announcement naming one stays. The condition of qb.app.feed
          -- (block.BlockRules.blocks; BlockIT); the view holds the caller's own blocks only.
          AND (c.{{QbPublicationCard.publicationId}} IS NULL
               OR (f.{{QbBroadcastFeed.senderKind}} <> 'SPONSOR' AND f.{{QbBroadcastFeed.type}} <> 'PROMO')
               OR NOT EXISTS (
                   SELECT 1 FROM {{QbBlock}} bl
                   WHERE ((bl.{{QbBlock.kind}} = 'PUBLICATION'
                           AND bl.{{QbBlock.objectId}} = CAST(c.{{QbPublicationCard.publicationId}} AS text))
                       OR (bl.{{QbBlock.kind}} = 'QUIZ' AND bl.{{QbBlock.objectId}} = c.{{QbPublicationCard.quizId}})
                       OR (bl.{{QbBlock.kind}} = 'SPONSOR' AND bl.{{QbBlock.objectId}} = c.{{QbPublicationCard.publisherId}})
                       OR (bl.{{QbBlock.kind}} = 'PROVIDER'
                           AND bl.{{QbBlock.objectId}} = c.{{QbPublicationCard.videoProviderId}}))))
          -- F-S2d: a sponsor's notice or a promotion about a publication bound to a node whose prerequisites the taker
          -- has not all lit is not counted, unless they have an attempt of it (tree.TreeLights#visible; qb.app.inbox
          -- writes the same); a system announcement naming one is, as for blocks (F-S8).
          AND (c.{{QbPublicationCard.publicationId}} IS NULL
               OR (f.{{QbBroadcastFeed.senderKind}} <> 'SPONSOR' AND f.{{QbBroadcastFeed.type}} <> 'PROMO')
               OR c.{{QbPublicationCard.treeNodeId}} IS NULL
               OR EXISTS (SELECT 1 FROM {{QbAttempt}} ma WHERE ma.{{QbAttempt.publicationId}} = c.{{QbPublicationCard.publicationId}})
               OR NOT EXISTS (
                   SELECT 1 FROM {{QbTreeNode}} tn
                   WHERE tn.{{QbTreeNode.treeId}} = c.{{QbPublicationCard.treeId}}
                     AND tn.{{QbTreeNode.nodeId}} = c.{{QbPublicationCard.treeNodeId}}
                     AND EXISTS (
                         SELECT 1 FROM jsonb_array_elements_text(CAST(coalesce(tn.{{QbTreeNode.beforeAnswer}}, '[]') AS jsonb)) AS ba(node)
                         WHERE NOT EXISTS (
                             SELECT 1 FROM {{QbTreeLit}} tl
                             WHERE tl.{{QbTreeLit.treeId}} = split_part(ba.node, '/', 1) AND tl.{{QbTreeLit.nodeId}} = split_part(ba.node, '/', 2)
                               AND NOT EXISTS (SELECT 1 FROM {{QbTreeLitRevocation}} tr
                                               WHERE tr.{{QbTreeLitRevocation.litId}} = CAST(tl.{{QbTreeLit.litId}} AS text))
                             UNION ALL
                             -- Q118d: an achievement is held through its award (tree.TreeLights#held).
                             SELECT 1 FROM {{QbAchievementAward}} aw
                             WHERE left(ba.node, 2) = 'a:' AND aw.{{QbAchievementAward.achievementId}} = substr(ba.node, 3)
                               AND NOT EXISTS (SELECT 1 FROM {{QbAchievementAwardRevocation}} ar
                                               WHERE ar.{{QbAchievementAwardRevocation.awardId}} = CAST(aw.{{QbAchievementAward.awardId}} AS text))))))
)
SELECT
    (SELECT count(*) FROM (
        SELECT 1 FROM {{QbMessage}} m CROSS JOIN me
        WHERE m.{{QbMessage.readAt}} IS NULL
          AND (me.all_read_before IS NULL OR m.{{QbMessage.createdAt}} > me.all_read_before)
        LIMIT 99) x) AS messages,
    (SELECT count(*) FROM (SELECT 1 FROM unread_feed LIMIT 99) y) AS broadcasts,
    CASE WHEN coalesce(CAST(:withOldest AS boolean), false) THEN (SELECT min(u.sent) FROM unread_feed u) END
        AS oldestUnread
