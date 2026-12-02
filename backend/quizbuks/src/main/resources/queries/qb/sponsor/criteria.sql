/*---
id: qb.sponsor.criteria
description: "Q119d: the caller's custom items (a Sponsor's own, through the sponsor: views), the disabled ones too, each with its daily figures (counted by qb.criterion-stats; a number under five is none) and how many of the caller's publications use it in their conditions; what the items' page and the condition builder show"
entities: [QbSponsorCriterion, QbSponsorCriterionStat, QbPublicationCriterion]
datasets:
  QbSponsorCriterion: urn:jabiz:dataset:sponsor:QbSponsorCriterion
  QbSponsorCriterionStat: urn:jabiz:dataset:sponsor:QbSponsorCriterionStat
  QbPublicationCriterion: urn:jabiz:dataset:sponsor:QbPublicationCriterion
results:
  itemId:       { from: QbSponsorCriterion.itemId }
  criterionKey: { from: QbSponsorCriterion.criterionKey }
  answerKind:   { from: QbSponsorCriterion.answerKind }
  question:     { kind: { type: text } }
  unit:         { kind: { type: text } }
  options:      { from: QbSponsorCriterion.options }
  minValue:     { from: QbSponsorCriterion.minValue }
  maxValue:     { from: QbSponsorCriterion.maxValue }
  breaks:       { from: QbSponsorCriterion.breaks }
  status:       { from: QbSponsorCriterion.status }
  sortOrder:    { from: QbSponsorCriterion.sortOrder }
  revision:     { from: QbSponsorCriterion.revision }
  figures:      { kind: { type: text } }
  countedAt:    { kind: { type: temporal, role: EVENT_TIME } }
  usedBy:       { kind: { type: text } }
list:
  sorts: [sortOrder]
  defaultSort: { field: sortOrder, asc: true }
  key: [itemId]
permissions: [qb.sponsor.me]
---*/
-- The views hold the caller's own rows only. figures is a JSON object {bucket: takers or null}; usedBy the ids of the
-- caller's publications (drafts included) whose conditions use the item, comma separated.
SELECT i.{{QbSponsorCriterion.itemId}} AS itemId,
       i.{{QbSponsorCriterion.criterionKey}} AS criterionKey,
       i.{{QbSponsorCriterion.answerKind}} AS answerKind,
       CAST(i.{{QbSponsorCriterion.question}} AS text) AS question,
       CAST(i.{{QbSponsorCriterion.unit}} AS text) AS unit,
       i.{{QbSponsorCriterion.options}} AS options,
       i.{{QbSponsorCriterion.minValue}} AS minValue,
       i.{{QbSponsorCriterion.maxValue}} AS maxValue,
       i.{{QbSponsorCriterion.breaks}} AS breaks,
       i.{{QbSponsorCriterion.status}} AS status,
       i.{{QbSponsorCriterion.sortOrder}} AS sortOrder,
       i.{{QbSponsorCriterion.revision}} AS revision,
       (SELECT CAST(jsonb_object_agg(s.{{QbSponsorCriterionStat.bucket}}, s.{{QbSponsorCriterionStat.takers}}) AS text)
        FROM {{QbSponsorCriterionStat}} s
        WHERE s.{{QbSponsorCriterionStat.itemId}} = i.{{QbSponsorCriterion.itemId}}) AS figures,
       (SELECT max(s.{{QbSponsorCriterionStat.countedAt}})
        FROM {{QbSponsorCriterionStat}} s
        WHERE s.{{QbSponsorCriterionStat.itemId}} = i.{{QbSponsorCriterion.itemId}}) AS countedAt,
       (SELECT string_agg(DISTINCT CAST(pc.{{QbPublicationCriterion.publicationId}} AS text), ',')
        FROM {{QbPublicationCriterion}} pc
        WHERE pc.{{QbPublicationCriterion.criterionKey}} = i.{{QbSponsorCriterion.criterionKey}}) AS usedBy
FROM {{QbSponsorCriterion}} i
