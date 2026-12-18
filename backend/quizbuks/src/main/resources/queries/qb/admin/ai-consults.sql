/*---
id: qb.admin.ai-consults
description: >-
  Board B12: the AI consultations, the latest first: who (a Sponsor by their company name, or a visitor by the first characters of its key),
  when, the language, how many answers, whether a plan was given, what the AI noted and, for a visitor, whether they
  became a Sponsor and how many other rounds the same visitor had. No message: a conversation is read only by opening it
  (QB_AI_CONSULT_OPEN, recorded).
entities: [QbAiConsult, QbSponsor]
datasets:
  QbAiConsult: urn:jabiz:dataset:admin:QbAiConsult
  QbSponsor: urn:jabiz:dataset:default:QbSponsor
params:
  channel: { like: QbAiConsult.channel, description: Only this channel }
results:
  consultId:      { from: QbAiConsult.consultId }
  channel:        { from: QbAiConsult.channel }
  sponsorId:      { from: QbAiConsult.sponsorId }
  company:        { from: QbSponsor.company }
  visitorTag:     { kind: { type: text, maxLength: 4 } }
  language:       { from: QbAiConsult.language }
  answers:        { from: QbAiConsult.answers }
  status:         { from: QbAiConsult.status }
  industry:       { from: QbAiConsult.industry }
  pain:           { from: QbAiConsult.pain }
  summary:        { from: QbAiConsult.summary }
  becameSponsor:  { from: QbAiConsult.becameSponsor }
  otherRounds:    { kind: { type: numeric, precision: 6, scale: 0 } }
  createdAt:      { from: QbAiConsult.createdAt }
  lastActivityAt: { from: QbAiConsult.lastActivityAt }
list:
  sorts: [createdAt]
  defaultSort: { field: createdAt, asc: false }
  key: [consultId]
permissions: [qb.ai-consult.read]
---*/
SELECT c.{{QbAiConsult.consultId}} AS consultId,
       c.{{QbAiConsult.channel}} AS channel,
       c.{{QbAiConsult.sponsorId}} AS sponsorId,
       s.{{QbSponsor.company}} AS company,
       left(c.{{QbAiConsult.visitorKey}}, 4) AS visitorTag,
       c.{{QbAiConsult.language}} AS language,
       c.{{QbAiConsult.answers}} AS answers,
       c.{{QbAiConsult.status}} AS status,
       c.{{QbAiConsult.industry}} AS industry,
       c.{{QbAiConsult.pain}} AS pain,
       c.{{QbAiConsult.summary}} AS summary,
       c.{{QbAiConsult.becameSponsor}} AS becameSponsor,
       CASE WHEN c.{{QbAiConsult.visitorKey}} IS NULL THEN 0
            ELSE (SELECT count(*) FROM {{QbAiConsult}} o
                  WHERE o.{{QbAiConsult.visitorKey}} = c.{{QbAiConsult.visitorKey}}
                    AND o.{{QbAiConsult.consultId}} <> c.{{QbAiConsult.consultId}}) END AS otherRounds,
       c.{{QbAiConsult.createdAt}} AS createdAt,
       c.{{QbAiConsult.lastActivityAt}} AS lastActivityAt
FROM {{QbAiConsult}} c
LEFT JOIN {{QbSponsor}} s ON s.{{QbSponsor.userId}} = c.{{QbAiConsult.sponsorId}}
WHERE (CAST(:channel AS text) IS NULL OR c.{{QbAiConsult.channel}} = CAST(:channel AS text))
