/*---
id: qb.sponsor.criteria
description: "Q119d: the caller's custom items (a Sponsor's own, through the sponsor: views), the disabled ones too, each with its short name (Q119q), its daily figures (counted by qb.criterion-stats; a number under five is none) and the caller's publications that use it in their conditions, named with their state and the condition; what the items' page and the condition builder show"
entities: [QbSponsorCriterion, QbSponsorCriterionStat, QbPublicationCriterion, QbPublication]
datasets:
  QbSponsorCriterion: urn:jabiz:dataset:sponsor:QbSponsorCriterion
  QbSponsorCriterionStat: urn:jabiz:dataset:sponsor:QbSponsorCriterionStat
  QbPublicationCriterion: urn:jabiz:dataset:sponsor:QbPublicationCriterion
  QbPublication: urn:jabiz:dataset:sponsor:QbPublication
results:
  itemId:       { from: QbSponsorCriterion.itemId }
  criterionKey: { from: QbSponsorCriterion.criterionKey }
  answerKind:   { from: QbSponsorCriterion.answerKind }
  name:         { kind: { type: text } }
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
-- The views hold the caller's own rows only. figures is a JSON object {bucket: takers or null}; usedBy a JSON list of the
-- caller's publications (drafts included) whose conditions use the item (Q119q, board S19c names them: 「遮阴树与生物多样性
-- · 第 4 期（草稿，至少 3 次）」): each {id, name, status, codes: the options chosen, min, max: a number's range}, by name.
SELECT i.{{QbSponsorCriterion.itemId}} AS itemId,
       i.{{QbSponsorCriterion.criterionKey}} AS criterionKey,
       i.{{QbSponsorCriterion.answerKind}} AS answerKind,
       CAST(i.{{QbSponsorCriterion.name}} AS text) AS name,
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
       (SELECT CAST(jsonb_agg(jsonb_build_object('id', CAST(u.publication_id AS text), 'name', p.{{QbPublication.name}},
                    'status', p.{{QbPublication.status}}, 'codes', u.codes, 'min', u.min_value, 'max', u.max_value)
                    ORDER BY p.{{QbPublication.name}}, CAST(u.publication_id AS text)) AS text)
        FROM (SELECT pc.{{QbPublicationCriterion.publicationId}} AS publication_id,
                     to_jsonb(coalesce(array_agg(pc.{{QbPublicationCriterion.valueCode}}
                         ORDER BY pc.{{QbPublicationCriterion.valueCode}})
                         FILTER (WHERE pc.{{QbPublicationCriterion.valueCode}} IS NOT NULL), ARRAY[]::text[])) AS codes,
                     min(pc.{{QbPublicationCriterion.minValue}}) AS min_value,
                     max(pc.{{QbPublicationCriterion.maxValue}}) AS max_value
              FROM {{QbPublicationCriterion}} pc
              WHERE pc.{{QbPublicationCriterion.criterionKey}} = i.{{QbSponsorCriterion.criterionKey}}
              GROUP BY pc.{{QbPublicationCriterion.publicationId}}) u
        JOIN {{QbPublication}} p ON p.{{QbPublication.publicationId}} = u.publication_id) AS usedBy
FROM {{QbSponsorCriterion}} i
