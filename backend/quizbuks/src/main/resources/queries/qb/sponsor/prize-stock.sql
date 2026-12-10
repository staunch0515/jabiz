/*---
id: qb.sponsor.prize-stock
description: "Q119e (board S15–17): the prizes still to be won of the sponsor's live publications that hand out a prize (in store or digital): what the prize is and how many of the most winners are taken"
entities: [QbPublicationCard, QbPublicationCounter]
datasets:
  QbPublicationCard: urn:jabiz:dataset:sponsor:QbPublicationCard
  QbPublicationCounter: urn:jabiz:dataset:default:QbPublicationCounter
results:
  publicationId:   { from: QbPublicationCard.publicationId }
  publicationName: { from: QbPublicationCard.name }
  rewardMethod:    { from: QbPublicationCard.rewardMethod }
  prizeName:       { from: QbPublicationCard.prizeName }
  prize:           { from: QbPublicationCard.redeemDescription }
  winners:         { from: QbPublicationCounter.winners }
  maxWinners:      { from: QbPublicationCard.maxWinners }
list:
  sorts:   [publicationName]
  defaultSort: { field: publicationName, asc: true }
  key: [publicationId]
permissions: [qb.publication.write]
---*/
-- The sponsor's own live publications (the card's scope) whose reward is a prize in store or a digital one, and only
-- those with a most winners (a prize without one has no "left"); another sponsor's benefit handed over by its
-- provider is the sponsor's too (it is their publication). Left = maxWinners - winners, as the page writes "X / Y".
-- prizeName is what the board names the prize by ("古树普洱试饮装 38 / 50 份", Q123e); prize, the description, stands in
-- for it on a publication from before the name (the page takes its first sentence, as the invitations page does).
SELECT
    c.{{QbPublicationCard.publicationId}}  AS publicationId,
    c.{{QbPublicationCard.name}}           AS publicationName,
    c.{{QbPublicationCard.rewardMethod}}   AS rewardMethod,
    NULLIF(c.{{QbPublicationCard.prizeName}}, '') AS prizeName,
    CASE WHEN c.{{QbPublicationCard.rewardMethod}} = 'OFFLINE_REDEEM' THEN c.{{QbPublicationCard.redeemDescription}}
         ELSE c.{{QbPublicationCard.digitalDescription}} END AS prize,
    coalesce(n.{{QbPublicationCounter.winners}}, 0) AS winners,
    c.{{QbPublicationCard.maxWinners}}     AS maxWinners
FROM {{QbPublicationCard}} c
LEFT JOIN {{QbPublicationCounter}} n ON n.{{QbPublicationCounter.publicationId}} = c.{{QbPublicationCard.publicationId}}
WHERE c.{{QbPublicationCard.status}} = 'LIVE'
  AND c.{{QbPublicationCard.rewardMethod}} IN ('OFFLINE_REDEEM', 'DIGITAL_PRIZE')
  AND c.{{QbPublicationCard.maxWinners}} IS NOT NULL
