/*---
id: qb.admin.digital-prizes
description: "Every digital prize (Q33) with its sponsor and taker, newest first; disputes are decided from here"
entities: [QbDigitalPrize, QbPublicationCard, QbSponsor, QbProfile, QbSponsorOperator, QbOperator]
datasets:
  QbDigitalPrize: urn:jabiz:dataset:default:QbDigitalPrize
  QbPublicationCard: urn:jabiz:dataset:default:QbPublicationCard
  QbSponsor: urn:jabiz:dataset:default:QbSponsor
  QbProfile: urn:jabiz:dataset:default:QbProfile
  QbSponsorOperator: urn:jabiz:dataset:default:QbSponsorOperator
  QbOperator: urn:jabiz:dataset:default:QbOperator
params:
  q: { kind: { type: text, maxLength: 100 }, description: "Only prizes whose sponsor's company, the taker's name or the publication contains this text" }
results:
  digitalPrizeId:  { from: QbDigitalPrize.digitalPrizeId }
  attemptId:       { from: QbDigitalPrize.attemptId }
  sourceKind:      { from: QbDigitalPrize.sourceKind }
  publicationId:   { from: QbDigitalPrize.publicationId }
  publicationName: { from: QbPublicationCard.name }
  publisherKind:   { from: QbDigitalPrize.publisherKind }
  publisherId:     { from: QbDigitalPrize.publisherId }
  sponsorCompany:  { from: QbSponsor.company }
  userId:          { from: QbDigitalPrize.userId }
  takerName:       { from: QbProfile.displayName }
  amount:          { from: QbDigitalPrize.amount }
  description:     { from: QbDigitalPrize.description }
  delivery:        { from: QbDigitalPrize.delivery }
  hint:            { from: QbDigitalPrize.hint }
  status:          { from: QbDigitalPrize.status }
  dueAt:           { from: QbDigitalPrize.dueAt }
  sendBy:          { from: QbDigitalPrize.sendBy }
  deliveredAt:     { from: QbDigitalPrize.deliveredAt }
  deliveredBy:     { from: QbDigitalPrize.deliveredBy }
  openedAt:        { from: QbDigitalPrize.openedAt }
  confirmBy:       { from: QbDigitalPrize.confirmBy }
  confirmedAt:     { from: QbDigitalPrize.confirmedAt }
  disputedAt:      { from: QbDigitalPrize.disputedAt }
  disputeNote:     { from: QbDigitalPrize.disputeNote }
  resolvedAt:      { from: QbDigitalPrize.resolvedAt }
  resolution:      { from: QbDigitalPrize.resolution }
  resolveNote:     { from: QbDigitalPrize.resolveNote }
  # F-S1b: the sponsor's operator now (every sponsor has one), for the platform's filter by operator.
  operatorId:   { from: QbSponsorOperator.operatorId }
  operatorName: { from: QbOperator.name }
personal: [sponsorCompany, takerName, disputeNote, resolveNote]
list:
  filters: [status, delivery, publisherKind, publisherId, userId, publicationId, dueAt, amount, operatorId]
  sorts:   [dueAt, deliveredAt, amount, status]
  defaultSort: { field: dueAt, asc: false }
  key: [digitalPrizeId]
permissions: [qb.admin.publication.read]
---*/
-- The text is found as written: strpos takes it literally, so % _ and \ match themselves.
SELECT
    g.{{QbDigitalPrize.digitalPrizeId}} AS digitalPrizeId,
    g.{{QbDigitalPrize.attemptId}}      AS attemptId,
    g.{{QbDigitalPrize.sourceKind}}      AS sourceKind,
    g.{{QbDigitalPrize.publicationId}}  AS publicationId,
    c.{{QbPublicationCard.name}}        AS publicationName,
    g.{{QbDigitalPrize.publisherKind}}    AS publisherKind,
    g.{{QbDigitalPrize.publisherId}}      AS publisherId,
    sp.{{QbSponsor.company}}            AS sponsorCompany,
    g.{{QbDigitalPrize.userId}}         AS userId,
    p.{{QbProfile.displayName}}         AS takerName,
    g.{{QbDigitalPrize.amount}}         AS amount,
    g.{{QbDigitalPrize.description}}    AS description,
    g.{{QbDigitalPrize.delivery}}       AS delivery,
    g.{{QbDigitalPrize.hint}}           AS hint,
    g.{{QbDigitalPrize.status}}         AS status,
    g.{{QbDigitalPrize.dueAt}}          AS dueAt,
    g.{{QbDigitalPrize.sendBy}}         AS sendBy,
    g.{{QbDigitalPrize.deliveredAt}}    AS deliveredAt,
    g.{{QbDigitalPrize.deliveredBy}}    AS deliveredBy,
    g.{{QbDigitalPrize.openedAt}}       AS openedAt,
    g.{{QbDigitalPrize.confirmBy}}      AS confirmBy,
    g.{{QbDigitalPrize.confirmedAt}}    AS confirmedAt,
    g.{{QbDigitalPrize.disputedAt}}     AS disputedAt,
    g.{{QbDigitalPrize.disputeNote}}    AS disputeNote,
    g.{{QbDigitalPrize.resolvedAt}}     AS resolvedAt,
    g.{{QbDigitalPrize.resolution}}     AS resolution,
    g.{{QbDigitalPrize.resolveNote}}    AS resolveNote,
    qso.{{QbSponsorOperator.operatorId}} AS operatorId,
    qop.{{QbOperator.name}}               AS operatorName
FROM {{QbDigitalPrize}} g
LEFT JOIN {{QbPublicationCard}} c ON c.{{QbPublicationCard.publicationId}} = g.{{QbDigitalPrize.publicationId}}
LEFT JOIN {{QbSponsor}} sp ON sp.{{QbSponsor.userId}} = g.{{QbDigitalPrize.publisherId}}
LEFT JOIN {{QbProfile}} p ON p.{{QbProfile.userId}} = g.{{QbDigitalPrize.userId}}
LEFT JOIN {{QbSponsorOperator}} qso ON qso.{{QbSponsorOperator.userId}} = g.{{QbDigitalPrize.publisherId}}
LEFT JOIN {{QbOperator}} qop ON qop.{{QbOperator.operatorId}} = qso.{{QbSponsorOperator.operatorId}}
WHERE (CAST(:q AS text) IS NULL
       OR strpos(lower(coalesce(sp.{{QbSponsor.company}}, '')), lower(CAST(:q AS text))) > 0
       OR strpos(lower(coalesce(p.{{QbProfile.displayName}}, '')), lower(CAST(:q AS text))) > 0
       OR strpos(lower(coalesce(c.{{QbPublicationCard.name}}, '')), lower(CAST(:q AS text))) > 0)
