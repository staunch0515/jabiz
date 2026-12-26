/*---
id: qb.app.sponsor-tier-locked
description: "T4b (board ㉑d 体系): for each node of one Sponsor's map (by their page's handle), how many of the Sponsor's publications in progress for the caller's region ask for it lit before answering (bound to a node whose prerequisites name it), and the highest reward among them; only these two numbers, never a publication, so that a level the 学者 has not reached says '高级茶客专享 2 个进行中，最高值 800 学分' without showing what it hides, and a level lit says '初级茶客以上能答 · 2 个进行中'"
entities: [QbSponsorPage, QbPublicationCard, QbPublicationCounter, QbPublicationStartCounter, QbWallet, QbCountry, QbTreeNode]
datasets:
  QbSponsorPage: urn:jabiz:dataset:public:QbSponsorPage
  QbPublicationCard: urn:jabiz:dataset:default:QbPublicationCard
  QbPublicationCounter: urn:jabiz:dataset:default:QbPublicationCounter
  QbPublicationStartCounter: urn:jabiz:dataset:default:QbPublicationStartCounter
  QbWallet: urn:jabiz:dataset:default:QbWallet
  QbCountry: urn:jabiz:dataset:default:QbCountry
  QbTreeNode: urn:jabiz:dataset:default:QbTreeNode
params:
  handle:  { like: QbSponsorPage.handle, required: true, description: "The Sponsor's page (its handle, lowercase)" }
  treeId:  { kind: { type: text, maxLength: 36 }, required: true, description: "The Sponsor's map (QbPublicationCard.treeId)" }
  at:      { kind: { type: temporal, role: EVENT_TIME }, required: true, description: "Now (the page's)" }
  country: { kind: { type: text, maxLength: 2 }, description: "The taker's country (QbCountry.code); without one only publications aimed at GLOBAL" }
results:
  nodeId:    { kind: { type: text, maxLength: 36 } }
  going:     { kind: { type: numeric, precision: 9, scale: 0 } }
  topReward: { kind: { type: monetary, currency: JPY, scale: 0 } }
list:
  sorts: [nodeId]
  defaultSort: { field: nodeId, asc: true }
  key: [nodeId]
permissions: [qb.play]
---*/
-- A level's quizzes are those it opens: bound to a node that wants the level lit before answering (its node row's
-- beforeAnswer names '<map>/<level>'), hidden from whoever has not lit it (tree.TreeLights#visible). Only the count and
-- the highest reward of each level leave the template: no publication id, name or anything else of a publication the
-- caller may not be able to see. In progress as qb.app.feed says it for anybody: the Sponsor's, live, public (not
-- invited, not a challenge for Sponsors), within its time, aimed at the caller's region, with winners and budget left
-- and, paid by the platform, a balance that pays the highest reward. The caller's own profile conditions are not
-- applied: the line says what the level opens, not what this 学者 would match.
SELECT
    split_part(ba.node, '/', 2)                                   AS nodeId,
    CAST(count(*) AS numeric(9, 0))                               AS going,
    max(c.{{QbPublicationCard.maxReward}})                        AS topReward
FROM {{QbPublicationCard}} c
JOIN {{QbPublicationCounter}} n ON n.{{QbPublicationCounter.publicationId}} = c.{{QbPublicationCard.publicationId}}
JOIN {{QbPublicationStartCounter}} s
    ON s.{{QbPublicationStartCounter.publicationId}} = c.{{QbPublicationCard.publicationId}}
JOIN {{QbTreeNode}} tn ON tn.{{QbTreeNode.treeId}} = c.{{QbPublicationCard.treeId}}
    AND tn.{{QbTreeNode.nodeId}} = c.{{QbPublicationCard.treeNodeId}} AND tn.{{QbTreeNode.active}}
CROSS JOIN LATERAL jsonb_array_elements_text(CAST(coalesce(tn.{{QbTreeNode.beforeAnswer}}, '[]') AS jsonb)) AS ba(node)
LEFT JOIN {{QbWallet}} w ON w.{{QbWallet.ownerId}} = c.{{QbPublicationCard.publisherId}}
    AND w.{{QbWallet.kind}} = 'SPONSOR'
WHERE c.{{QbPublicationCard.status}} = 'LIVE'
  AND c.{{QbPublicationCard.publisherKind}} = 'SPONSOR'
  AND c.{{QbPublicationCard.publisherId}} = (SELECT pg.{{QbSponsorPage.userId}} FROM {{QbSponsorPage}} pg
                                             WHERE pg.{{QbSponsorPage.handle}} = :handle)
  AND CAST(c.{{QbPublicationCard.treeId}} AS text) = :treeId
  AND split_part(ba.node, '/', 1) = :treeId
  AND NOT c.{{QbPublicationCard.forSponsors}}
  AND c.{{QbPublicationCard.audience}} = 'PUBLIC'
  -- S11q: a link-only publication is opened from its QR code or link only, never listed.
  AND c.{{QbPublicationCard.placement}} = 'FEED'
  -- Q127: a video publication is in no list yet (its own lists come with the takers' pages, package C).
  AND c.{{QbPublicationCard.kind}} <> 'VIDEO'
  AND c.{{QbPublicationCard.startAt}} <= :at AND :at < c.{{QbPublicationCard.endAt}}
  AND string_to_array(c.{{QbPublicationCard.regions}}, ',') && string_to_array(coalesce(
      (SELECT co.{{QbCountry.regions}} FROM {{QbCountry}} co WHERE co.{{QbCountry.code}} = CAST(:country AS text)),
      'GLOBAL'), ',')
  AND (c.{{QbPublicationCard.budgetCap}} IS NULL
       OR n.{{QbPublicationCounter.spent}} + s.{{QbPublicationStartCounter.reservedTotal}}
          - n.{{QbPublicationCounter.released}} + c.{{QbPublicationCard.maxReward}} <= c.{{QbPublicationCard.budgetCap}})
  AND (c.{{QbPublicationCard.maxWinners}} IS NULL
       OR n.{{QbPublicationCounter.winners}} + s.{{QbPublicationStartCounter.starts}}
          - n.{{QbPublicationCounter.completions}} < c.{{QbPublicationCard.maxWinners}})
  AND (c.{{QbPublicationCard.rewardMethod}} <> 'PLATFORM'
       OR (coalesce(w.{{QbWallet.pendingCount}}, 0) = 0
           AND coalesce(w.{{QbWallet.balance}} - w.{{QbWallet.held}}, 0) >= c.{{QbPublicationCard.maxReward}}))
GROUP BY split_part(ba.node, '/', 2)
