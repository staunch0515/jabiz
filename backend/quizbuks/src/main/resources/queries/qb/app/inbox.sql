/*---
id: qb.app.inbox
description: >-
  The taker's inbox (U-60 - U-63; Q7c D-Q7-9), newest first - their own messages and the announcements and sponsors'
  notices that match them now, with what they read; filtered by kind, unread, text and time, or one item
entities: [SysParam, QbSponsorPage, QbRedemption, QbCashReward, QbDigitalPrize, QbMessage, QbBroadcastFeed, QbBroadcastTarget, QbBroadcastReceipt, QbInboxState, QbProfile, QbCountry, QbSponsor, QbPublicationCard, QbPublicationOwner, QbBlock, QbAttempt, QbTreeNode, QbTreeLit, QbTreeLitRevocation, QbAchievementAward, QbAchievementAwardRevocation, QbInvitation]
datasets:
  SysParam: urn:jabiz:dataset:now:SysParam
  QbMessage: urn:jabiz:dataset:me:QbMessage
  QbRedemption: urn:jabiz:dataset:taker:QbRedemption
  QbCashReward: urn:jabiz:dataset:taker:QbCashReward
  QbDigitalPrize: urn:jabiz:dataset:taker:QbDigitalPrize
  QbBroadcastFeed: urn:jabiz:dataset:default:QbBroadcastFeed
  QbBroadcastTarget: urn:jabiz:dataset:me:QbBroadcastTarget
  QbBroadcastReceipt: urn:jabiz:dataset:me:QbBroadcastReceipt
  QbInboxState: urn:jabiz:dataset:me:QbInboxState
  QbProfile: urn:jabiz:dataset:me:QbProfile
  QbCountry: urn:jabiz:dataset:default:QbCountry
  QbSponsor: urn:jabiz:dataset:default:QbSponsor
  QbSponsorPage: urn:jabiz:dataset:public:QbSponsorPage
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
  category: { kind: { type: text, maxLength: 10 }, description: "Only SYSTEM (system messages, announcements and notices), PROMO, REWARD, REMINDER or SPONSOR (a sponsor's own messages, Q68)" }
  unread:   { kind: { type: bool }, description: Only the unread ones }
  q:        { kind: { type: text, maxLength: 100 }, description: "Only those whose title or text, as the caller reads it (their interface language, else the first written) or in English, contains this" }
  lang:     { kind: { type: text, maxLength: 5 }, description: "No longer read (2026-12-14: the request's language); still accepted from clients that send it" }
  from:     { kind: { type: temporal, role: EVENT_TIME }, description: Only those that came at or after this time }
  to:       { kind: { type: temporal, role: EVENT_TIME }, description: Only those that came before this time }
  itemKind: { kind: { type: text, maxLength: 10 }, description: "One item: MESSAGE or BROADCAST" }
  itemId:   { kind: { type: text, maxLength: 36 }, description: "One item: its id" }
  enabled:  { kind: { type: bool }, description: "false: nothing (the mark process runs one inbox of the two)" }
  languages: { kind: { type: text, maxLength: 20 }, description: "Given (any value): only the sponsors' notices about publications offering the caller's interface language (Q59b; the requester, 2026-12-15), the value itself no longer read; all when not given" }
results:
  itemKind:      { kind: { type: text, maxLength: 10 } }
  itemId:        { kind: { type: text, maxLength: 36 } }
  type:          { kind: { type: text, maxLength: 10 } }
  category:      { kind: { type: text, maxLength: 10 } }
  kind:          { kind: { type: text, maxLength: 30 } }
  sender:        { kind: { type: text, maxLength: 10 } }
  original:      { kind: { type: text, maxLength: 5 } }
  sponsorName:   { from: QbSponsor.company }
  sponsorAvatar: { from: QbSponsor.avatar }
  sponsorHandle: { from: QbSponsorPage.handle }
  title:         { from: QbMessage.title }
  body:          { from: QbMessage.body }
  markdown:      { kind: { type: bool } }
  publicationId: { from: QbMessage.publicationId }
  action:        { kind: { type: text, maxLength: 20 } }
  actionId:      { kind: { type: text, maxLength: 36 } }
  at:            { kind: { type: temporal, role: EVENT_TIME } }
  expiresAt:     { kind: { type: temporal, role: EVENT_TIME } }
  readAt:        { kind: { type: temporal, role: EVENT_TIME } }
  clickedAt:     { kind: { type: temporal, role: EVENT_TIME } }
  unread:        { kind: { type: bool } }
  prizeKind:     { kind: { type: text, maxLength: 10 } }
  prizeStatus:   { kind: { type: text, maxLength: 20 } }
  prizeExpiresAt: { from: QbRedemption.expiresAt }
  prizeSendBy:   { from: QbDigitalPrize.sendBy }
list:
  sorts: [at]
  defaultSort: { field: at, asc: false }
  key: [itemKind, itemId]
permissions: [qb.me]
---*/
-- Every text in the caller's interface language (:__language, 17zz61), else its author's original (qb_text, V176/V178; the three languages, package 3).
-- The matching of D-Q7-9 (Q7-9), written here, in qb.app.inbox-unread and in qb.system.broadcast-audience (the same
-- conditions; the case table of the test InboxMatchIT checks all three): an announcement sent to the app and live (not
-- withdrawn, not expired: the minute's job qb.broadcast-expire switches those off, so the partial index of the live
-- rows holds only the current ones and no time comes from the client, review H1 and L1), aimed at everyone, at a region of the caller's country (every country is in GLOBAL; no
-- country: GLOBAL only) or at the caller by name; a promotion only to someone registered (their profile made) when it
-- was sent and who did not turn promotions off (Q7-11). A sponsor's notice only while its publication is scheduled
-- or live (hidden while paused or short of funds, review M1; switched off when it ends), to takers in the
-- publication's regions, never to the sponsor themselves. A personal message is plain text (review H2: its values,
-- such as a publication's name, are the sponsor's words). The caller's own
-- rows only (the me datasets: messages, receipts, names, state, profile), the country from their profile, never from
-- a parameter. Unread: neither opened nor before "all read". The text is found as written in the interface's language
-- or English: strpos takes it literally, so % _ and \ match themselves.
WITH me AS (
    SELECT
        (SELECT p.{{QbProfile.createdAt}} FROM {{QbProfile}} p LIMIT 1) AS registered_at,
        coalesce((SELECT co.{{QbCountry.regions}} FROM {{QbProfile}} p
                  JOIN {{QbCountry}} co ON co.{{QbCountry.code}} = p.{{QbProfile.countryCode}} LIMIT 1),
                 'GLOBAL') AS me_regions,
        (SELECT s.{{QbInboxState.readAllBefore}} FROM {{QbInboxState}} s LIMIT 1) AS all_read_before,
        coalesce((SELECT s.{{QbInboxState.promoOff}} FROM {{QbInboxState}} s LIMIT 1), false) AS no_promo
),
items AS (
    SELECT
        CAST('MESSAGE' AS varchar(10))            AS item_kind,
        CAST(m.{{QbMessage.messageId}} AS varchar(36)) AS item_id,
        CAST(m.{{QbMessage.type}} AS varchar(10)) AS type,
        -- Q68: a sponsor's own messages (a cash reward, a claim, a digital prize: those leading to the sponsor
        -- console) are the sponsor's category, whatever their type.
        CAST(CASE WHEN m.{{QbMessage.action}} IN ('CASH', 'REDEEM', 'DIGITAL') THEN 'SPONSOR'
                  ELSE m.{{QbMessage.type}} END AS varchar(10)) AS category,
        CAST(m.{{QbMessage.kind}} AS varchar(30)) AS kind,
        CAST(NULL AS varchar(10))                 AS sender,
        -- original: the language the title and text were written in (2026-12-16), for the app's pickText: the system's
        -- messages and the platform's announcements in zh (QbTexts.PLATFORM_ORIGINAL), a Sponsor's notice in the Sponsor's.
        CAST('zh' AS varchar(5))                  AS original,
        CAST(NULL AS varchar(200))                AS sponsor_name,
        -- Q113d-1: the notification's picture (a sponsor's notice only).
        CAST(NULL AS uuid)                        AS sponsor_avatar,
        -- v277 ⑪e: whose mini site the row leads into (the sender's, the official Sponsor's as any).
        CAST(NULL AS varchar(128))                AS sponsor_user,
        m.{{QbMessage.title}}                     AS title,
        m.{{QbMessage.body}}                      AS body,
        false                                     AS markdown,
        m.{{QbMessage.publicationId}}             AS pub_id,
        CAST(m.{{QbMessage.action}} AS varchar(20)) AS action,
        CAST(m.{{QbMessage.actionId}} AS varchar(36)) AS act_id,
        m.{{QbMessage.createdAt}}                 AS at,
        CAST(NULL AS timestamptz)                 AS expires_time,
        m.{{QbMessage.readAt}}                    AS read_time,
        m.{{QbMessage.clickedAt}}                 AS clicked_time,
        (m.{{QbMessage.readAt}} IS NULL
         AND (me.all_read_before IS NULL OR m.{{QbMessage.createdAt}} > me.all_read_before)) AS unread
    FROM {{QbMessage}} m CROSS JOIN me
    UNION ALL
    SELECT
        CAST('BROADCAST' AS varchar(10)),
        CAST(f.{{QbBroadcastFeed.broadcastId}} AS varchar(36)),
        CAST(f.{{QbBroadcastFeed.type}} AS varchar(10)),
        CAST(CASE WHEN f.{{QbBroadcastFeed.type}} = 'PROMO' THEN 'PROMO' ELSE 'SYSTEM' END AS varchar(10)),
        CAST(NULL AS varchar(30)),
        CAST(f.{{QbBroadcastFeed.senderKind}} AS varchar(10)),
        CAST(CASE WHEN f.{{QbBroadcastFeed.senderKind}} = 'SPONSOR' THEN coalesce(sp.{{QbSponsor.language}}, 'zh')
             ELSE 'zh' END AS varchar(5)),
        CAST(CASE WHEN sp.{{QbSponsor.companyUntranslated}} IS TRUE THEN sp.{{QbSponsor.company}}
             ELSE qb_text(CAST(sp.{{QbSponsor.companyTranslations}} AS jsonb), 'company', CAST(:__language AS text),
                 sp.{{QbSponsor.company}}) END AS varchar(200)),
        sp.{{QbSponsor.avatar}},
        CAST(sp.{{QbSponsor.userId}} AS varchar(128)),
        f.{{QbBroadcastFeed.title}},
        f.{{QbBroadcastFeed.body}},
        f.{{QbBroadcastFeed.senderKind}} = 'PLATFORM',
        f.{{QbBroadcastFeed.publicationId}},
        CAST(NULL AS varchar(20)),
        CAST(NULL AS varchar(36)),
        f.{{QbBroadcastFeed.sentAt}},
        f.{{QbBroadcastFeed.expiresAt}},
        r.{{QbBroadcastReceipt.readAt}},
        r.{{QbBroadcastReceipt.clickedAt}},
        (r.{{QbBroadcastReceipt.readAt}} IS NULL
         AND (me.all_read_before IS NULL OR f.{{QbBroadcastFeed.sentAt}} > me.all_read_before))
    FROM {{QbBroadcastFeed}} f
    CROSS JOIN me
    LEFT JOIN {{QbBroadcastReceipt}} r ON r.{{QbBroadcastReceipt.broadcastId}} = f.{{QbBroadcastFeed.broadcastId}}
    -- A Sponsor's notice comes from that Sponsor; the platform's announcements from the official Sponsor
    -- (qb.achievement.official-owner, compared as everywhere: OfficialSponsor), named and drawn as any Sponsor (the
    -- requester, 2026-12-15: 「官方就是一个普通的发起方」, board v277 ⑪e); none while it is unset.
    LEFT JOIN {{QbSponsor}} sp ON (f.{{QbBroadcastFeed.senderKind}} = 'SPONSOR'
            AND sp.{{QbSponsor.userId}} = f.{{QbBroadcastFeed.senderId}})
        OR (f.{{QbBroadcastFeed.senderKind}} = 'PLATFORM' AND lower(sp.{{QbSponsor.userId}}) = (
            SELECT lower(nullif(trim(CAST(op.{{SysParam.value}} AS text)), '')) FROM {{SysParam}} op
            WHERE op.{{SysParam.paramKey}} = 'qb.achievement.official-owner'))
    LEFT JOIN {{QbPublicationCard}} c ON c.{{QbPublicationCard.publicationId}} = f.{{QbBroadcastFeed.publicationId}}
    WHERE f.{{QbBroadcastFeed.live}} AND f.{{QbBroadcastFeed.audience}} = 'APP'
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
              -- Q59b: a sponsor's notice is about a publication: only those offering the taker's interface language (2026-12-15).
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
      -- F-S2d: a sponsor's notice or a promotion about a publication bound to a node whose prerequisites the taker has
      -- not all lit is left out, unless they have an attempt of it (tree.TreeLights#visible; qb.app.publication writes
      -- the same); a system announcement naming one stays, as for blocks (F-S8).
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
    i.item_kind      AS itemKind,
    i.item_id        AS itemId,
    i.type           AS type,
    i.category       AS category,
    i.kind           AS kind,
    i.sender         AS sender,
    i.original       AS original,
    -- Q121d (⑪): a message about a Sponsor's prize or a Sponsor's reply comes from that Sponsor, as the board draws it
    -- (the publication's Sponsor, whom the quiz already shows: nobody else's data).
    CASE WHEN i.item_kind = 'MESSAGE' AND msp.{{QbSponsor.userId}} IS NOT NULL
              AND (i.action = 'CONVERSATION' OR rd.{{QbRedemption.redemptionId}} IS NOT NULL
                   OR cr.{{QbCashReward.cashRewardId}} IS NOT NULL OR dg.{{QbDigitalPrize.digitalPrizeId}} IS NOT NULL)
         THEN CASE WHEN msp.{{QbSponsor.companyUntranslated}} IS TRUE THEN msp.{{QbSponsor.company}}
              ELSE qb_text(CAST(msp.{{QbSponsor.companyTranslations}} AS jsonb), 'company', CAST(:__language AS text),
                  msp.{{QbSponsor.company}}) END
         ELSE i.sponsor_name END AS sponsorName,
    CASE WHEN i.item_kind = 'MESSAGE' AND msp.{{QbSponsor.userId}} IS NOT NULL
              AND (i.action = 'CONVERSATION' OR rd.{{QbRedemption.redemptionId}} IS NOT NULL
                   OR cr.{{QbCashReward.cashRewardId}} IS NOT NULL OR dg.{{QbDigitalPrize.digitalPrizeId}} IS NOT NULL)
         THEN msp.{{QbSponsor.avatar}} ELSE i.sponsor_avatar END AS sponsorAvatar,
    -- v277 ⑪e: the same Sponsor's mini site, from the same row as the name (none for the system's own messages).
    pg.{{QbSponsorPage.handle}} AS sponsorHandle,
    i.title          AS title,
    i.body           AS body,
    i.markdown       AS markdown,
    i.pub_id AS publicationId,
    i.action         AS action,
    i.act_id      AS actionId,
    i.at             AS at,
    i.expires_time     AS expiresAt,
    i.read_time        AS readAt,
    i.clicked_time     AS clickedAt,
    i.unread         AS unread,
    -- Q121d (⑪ ⑪c): a reward message's prize as it stands now (to collect, in cash, digital), for the row's note
    -- ("还剩 29 天", "待收"); the taker's own prizes only (the taker datasets), one each at most per attempt (or, for a
    -- prize a referral earned, per referral: its id is the message's actionId, as the prize's attemptId).
    CAST(CASE WHEN rd.{{QbRedemption.redemptionId}} IS NOT NULL THEN 'REDEEM'
              WHEN cr.{{QbCashReward.cashRewardId}} IS NOT NULL THEN 'CASH'
              WHEN dg.{{QbDigitalPrize.digitalPrizeId}} IS NOT NULL THEN 'DIGITAL' END AS varchar(10)) AS prizeKind,
    CAST(coalesce(CAST(rd.{{QbRedemption.status}} AS text), CAST(cr.{{QbCashReward.status}} AS text),
        CAST(dg.{{QbDigitalPrize.status}} AS text)) AS varchar(20)) AS prizeStatus,
    rd.{{QbRedemption.expiresAt}}   AS prizeExpiresAt,
    dg.{{QbDigitalPrize.sendBy}}    AS prizeSendBy
FROM items i
LEFT JOIN {{QbRedemption}} rd ON i.item_kind = 'MESSAGE' AND i.type = 'REWARD'
    AND i.action IN ('RESULT', 'REFERRALS') AND rd.{{QbRedemption.attemptId}} = i.act_id
LEFT JOIN {{QbCashReward}} cr ON i.item_kind = 'MESSAGE' AND i.type = 'REWARD'
    AND i.action IN ('RESULT', 'REFERRALS') AND cr.{{QbCashReward.attemptId}} = i.act_id
LEFT JOIN {{QbDigitalPrize}} dg ON i.item_kind = 'MESSAGE' AND i.type = 'REWARD'
    AND i.action IN ('RESULT', 'REFERRALS') AND dg.{{QbDigitalPrize.attemptId}} = i.act_id
LEFT JOIN {{QbPublicationCard}} mc ON i.item_kind = 'MESSAGE' AND mc.{{QbPublicationCard.publicationId}} = i.pub_id
LEFT JOIN {{QbSponsor}} msp ON msp.{{QbSponsor.userId}} = mc.{{QbPublicationCard.publisherId}}
LEFT JOIN {{QbSponsorPage}} pg ON pg.{{QbSponsorPage.userId}} = CASE WHEN i.item_kind = 'MESSAGE' AND msp.{{QbSponsor.userId}} IS NOT NULL
              AND (i.action = 'CONVERSATION' OR rd.{{QbRedemption.redemptionId}} IS NOT NULL
                   OR cr.{{QbCashReward.cashRewardId}} IS NOT NULL OR dg.{{QbDigitalPrize.digitalPrizeId}} IS NOT NULL)
         THEN msp.{{QbSponsor.userId}} ELSE i.sponsor_user END
WHERE coalesce(CAST(:enabled AS boolean), true)
  AND (CAST(:category AS text) IS NULL OR i.category = CAST(:category AS text))
  AND (CAST(:unread AS boolean) IS NULL OR NOT CAST(:unread AS boolean) OR i.unread)
  AND (CAST(:from AS timestamptz) IS NULL OR i.at >= CAST(:from AS timestamptz))
  AND (CAST(:to AS timestamptz) IS NULL OR i.at < CAST(:to AS timestamptz))
  AND (CAST(:itemKind AS text) IS NULL OR i.item_kind = CAST(:itemKind AS text))
  AND (CAST(:itemId AS text) IS NULL OR i.item_id = CAST(:itemId AS text))
  -- 2026-12-14: the search is in the texts as the caller reads them (qb_text, as the app's pickText: their interface
  -- language, :__language of 17zz61, else the author's original) and, as before, in English. :lang is accepted from
  -- clients still sending it, and not read.
  AND (CAST(:lang AS text) IS NULL OR CAST(:lang AS text) IS NOT NULL)
  AND (CAST(:q AS text) IS NULL
       OR strpos(lower(coalesce(qb_text(i.title, :__language, i.original), '')), lower(CAST(:q AS text))) > 0
       OR strpos(lower(coalesce(qb_text(i.body, :__language, i.original), '')), lower(CAST(:q AS text))) > 0
       OR strpos(lower(coalesce(i.title ->> 'en', '')), lower(CAST(:q AS text))) > 0
       OR strpos(lower(coalesce(i.body ->> 'en', '')), lower(CAST(:q AS text))) > 0)
