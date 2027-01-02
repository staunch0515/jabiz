/*---
id: qb.sponsor.audience-topics
description: "The topics an audience condition may name (某个主题的近期水平): the platform's words in use, by their names. What the condition's editor offers; QB_PUBLICATION_AUDIENCE_SAVE runs it again to check"
entities: [QbTopic]
datasets:
  QbTopic: urn:jabiz:dataset:default:QbTopic
results:
  kind:    { kind: { type: text } }
  valueId: { kind: { type: text } }
  name:    { kind: { type: text } }
list:
  sorts: [name]
  defaultSort: { field: name, asc: true }
  key: [valueId]
permissions: [qb.publication.write, qb.sponsor.me]
---*/
-- Sponsors only (qb.sponsor.me). The name is the topic's names by language (JSON). A word merged into another is not
-- offered: what was written with it counts as the other.
SELECT 'TOPIC' AS kind, t.{{QbTopic.topicId}} AS valueId, CAST(t.{{QbTopic.name}} AS text) AS name
FROM {{QbTopic}} t
WHERE t.{{QbTopic.active}} AND t.{{QbTopic.mergedInto}} IS NULL
