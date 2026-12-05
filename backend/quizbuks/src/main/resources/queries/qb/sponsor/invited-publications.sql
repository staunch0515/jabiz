/*---
id: qb.sponsor.invited-publications
description: "Q119e (board S19b): the sponsor's publications open to invited addresses only, each with its list's size, how many answered and passed, and its prizes left; live first"
entities: [QbPublication, QbPublicationCounter, QbInvitation, QbAttempt]
datasets:
  QbPublication: urn:jabiz:dataset:sponsor:QbPublication
  QbPublicationCounter: urn:jabiz:dataset:default:QbPublicationCounter
  QbInvitation: urn:jabiz:dataset:sponsor:QbInvitation
  QbAttempt: urn:jabiz:dataset:default:QbAttempt
results:
  publicationId: { from: QbPublication.publicationId }
  name:          { from: QbPublication.name }
  status:        { from: QbPublication.status }
  startAt:       { from: QbPublication.startAt }
  endAt:         { from: QbPublication.endAt }
  rewardMethod:  { from: QbPublication.rewardMethod }
  prizeName:     { from: QbPublication.prizeName }
  prize:         { from: QbPublication.redeemDescription }
  winners:       { from: QbPublicationCounter.winners }
  maxWinners:    { from: QbPublication.maxWinners }
  listed:        { kind: { type: numeric, precision: 9, scale: 0 } }
  answered:      { kind: { type: numeric, precision: 9, scale: 0 } }
  passed:        { kind: { type: numeric, precision: 9, scale: 0 } }
  rank:          { kind: { type: numeric, precision: 1, scale: 0 } }
list:
  sorts:   [rank, endAt]
  defaultSort: { field: rank, asc: true }
  key: [publicationId]
permissions: [qb.publication.write]
---*/
-- The sponsor's own (the datasets' scope), audience INVITED (Q25). prizeName is what the board names the prize by
-- ("礼盒还剩 16 份", "礼盒已领", Q123e); prize, the in-store or digital prize's description, stands in for it on a
-- publication from before the name (the page takes its first sentence, as the Taker pages do); neither for the other
-- rewards, which the page calls 奖品. rank orders the left column as the board does: live
-- (and paused) first, then scheduled or in review, then drafts, then ended; within a group by end (the page's sort).
SELECT
    p.{{QbPublication.publicationId}} AS publicationId,
    p.{{QbPublication.name}}          AS name,
    p.{{QbPublication.status}}        AS status,
    p.{{QbPublication.startAt}}       AS startAt,
    p.{{QbPublication.endAt}}         AS endAt,
    p.{{QbPublication.rewardMethod}}  AS rewardMethod,
    CASE WHEN p.{{QbPublication.rewardMethod}} IN ('OFFLINE_REDEEM', 'DIGITAL_PRIZE') THEN p.{{QbPublication.prizeName}}
    END                               AS prizeName,
    CASE WHEN p.{{QbPublication.rewardMethod}} = 'OFFLINE_REDEEM' THEN p.{{QbPublication.redeemDescription}}
         WHEN p.{{QbPublication.rewardMethod}} = 'DIGITAL_PRIZE' THEN p.{{QbPublication.digitalDescription}}
    END                               AS prize,
    coalesce(n.{{QbPublicationCounter.winners}}, 0) AS winners,
    p.{{QbPublication.maxWinners}}    AS maxWinners,
    coalesce(l.listed, 0)             AS listed,
    coalesce(l.answered, 0)           AS answered,
    coalesce(l.passed, 0)             AS passed,
    CASE WHEN p.{{QbPublication.status}} IN ('LIVE', 'PAUSED', 'FUNDS_SHORT') THEN 1
         WHEN p.{{QbPublication.status}} IN ('SCHEDULED', 'PENDING_REVIEW') THEN 2
         WHEN p.{{QbPublication.status}} = 'DRAFT' THEN 3
         ELSE 4 END                   AS rank
FROM {{QbPublication}} p
LEFT JOIN {{QbPublicationCounter}} n ON n.{{QbPublicationCounter.publicationId}} = p.{{QbPublication.publicationId}}
LEFT JOIN LATERAL (
    SELECT count(*) AS listed,
           count(*) FILTER (WHERE i.{{QbInvitation.status}} = 'ANSWERED') AS answered,
           count(*) FILTER (WHERE i.{{QbInvitation.status}} = 'ANSWERED' AND a.{{QbAttempt.passed}}) AS passed
    FROM {{QbInvitation}} i
    LEFT JOIN {{QbAttempt}} a ON CAST(a.{{QbAttempt.attemptId}} AS text) = i.{{QbInvitation.attemptId}}
    WHERE i.{{QbInvitation.publicationId}} = p.{{QbPublication.publicationId}}
) l ON true
WHERE p.{{QbPublication.audience}} = 'INVITED'
