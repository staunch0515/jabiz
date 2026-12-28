/*---
id: qb.admin.video-publication
description: >-
  Q127 F: one exposure video (a video publication) as the people who review and look after it read it - the takers
  planned and the ones who watched, whether it gave an end, the amount of the exposure fee for each taker and whose
  price it comes from, and whether its Sponsor is on the list that pays no exposure fee. Headquarters reads every
  Sponsor's, an operator its own Sponsors' only
entities: [QbPublication, QbVideoView, QbSponsorOperator, QbOperator, SysParam]
datasets:
  QbPublication: urn:jabiz:dataset:default:QbPublication
  QbVideoView: urn:jabiz:dataset:default:QbVideoView
  QbSponsorOperator: urn:jabiz:dataset:default:QbSponsorOperator
  QbOperator: urn:jabiz:dataset:default:QbOperator
  SysParam: urn:jabiz:dataset:now:SysParam
params:
  publicationId: { like: QbPublication.publicationId, required: true, description: "The video publication" }
results:
  publicationId: { from: QbPublication.publicationId }
  viewsPlanned:  { from: QbPublication.viewsPlanned }
  views:         { kind: { type: numeric, precision: 12, scale: 0 } }
  billable:      { kind: { type: numeric, precision: 12, scale: 0 } }
  remaining:     { kind: { type: numeric, precision: 12, scale: 0 } }
  openEnded:     { kind: { type: bool } }
  unit:          { from: QbPublication.exposureUnit }
  free:          { kind: { type: bool } }
  operatorId:    { from: QbSponsorOperator.operatorId }
  operatorName:  { from: QbOperator.name }
personal: none
list:
  key: [publicationId]
permissions: [qb.admin.publication.read]
---*/
-- As qb.sponsor.video-publication reads its figures, through the administrators' views (an operator's session: its own
-- Sponsors' publications, the entry scope); a quiz's publication has no row. views: the takers who watched; billable:
-- the ones the exposure fee counts, no more than were planned. openEnded: it gave no end (on, the longest run, 366
-- days from its start: publishing.VideoReadiness.endOf). unit: the amount frozen for each taker at its submission,
-- which is the distribution floor of the Sponsor's operator (operatorName: whose price it is); none when it pays no
-- exposure fee. free: its Sponsor is on the list qb.exposure.video.free-publishers now (ids between commas, compared
-- trimmed and lower-cased as PublicationPrepayments.freePublisher does). No amounts set aside or charged here: those
-- are finance's (qb.admin.video-publication-fee).
SELECT p.{{QbPublication.publicationId}} AS publicationId,
       p.{{QbPublication.viewsPlanned}} AS viewsPlanned, x.views AS views,
       least(x.views, coalesce(p.{{QbPublication.viewsPlanned}}, 0)) AS billable,
       greatest(coalesce(p.{{QbPublication.viewsPlanned}}, 0) - x.views, 0) AS remaining,
       (p.{{QbPublication.endAt}} IS NULL
        OR p.{{QbPublication.endAt}} = p.{{QbPublication.startAt}} + interval '366 days') AS openEnded,
       p.{{QbPublication.exposureUnit}} AS unit,
       EXISTS (SELECT 1 FROM {{SysParam}} f
               CROSS JOIN LATERAL unnest(string_to_array(f.{{SysParam.value}}, ',')) AS listed(id)
               WHERE f.{{SysParam.paramKey}} = 'qb.exposure.video.free-publishers'
                 AND lower(btrim(listed.id)) = lower(btrim(CAST(p.{{QbPublication.publisherId}} AS text)))) AS free,
       qso.{{QbSponsorOperator.operatorId}} AS operatorId,
       qop.{{QbOperator.name}} AS operatorName
FROM {{QbPublication}} p
CROSS JOIN LATERAL (SELECT count(*) AS views FROM {{QbVideoView}} v
                    WHERE v.{{QbVideoView.publicationId}} = CAST(p.{{QbPublication.publicationId}} AS text)) x
LEFT JOIN {{QbSponsorOperator}} qso ON qso.{{QbSponsorOperator.userId}} = p.{{QbPublication.publisherId}}
LEFT JOIN {{QbOperator}} qop ON qop.{{QbOperator.operatorId}} = qso.{{QbSponsorOperator.operatorId}}
WHERE p.{{QbPublication.publicationId}} = :publicationId
  AND p.{{QbPublication.form}} = 'VIDEO'
