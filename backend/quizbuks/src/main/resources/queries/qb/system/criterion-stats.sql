/*---
id: qb.system.criterion-stats
description: "Q119d: how many takers answered each of a Sponsor's custom items, in all (*) and by option or by range of its breaks (b0 under the first break, b1 from it…), exactly; run by QB_CRITERION_STATS_REFRESH only, which keeps a small number as none"
entities: [QbSponsorCriterion, QbProfileAttribute]
datasets:
  QbSponsorCriterion: urn:jabiz:dataset:default:QbSponsorCriterion
  QbProfileAttribute: urn:jabiz:dataset:default:QbProfileAttribute
params:
  ownerId: { like: QbSponsorCriterion.ownerId, required: true, description: The Sponsor whose items are counted }
results:
  itemId: { from: QbSponsorCriterion.itemId }
  bucket: { kind: { type: text, maxLength: 16 } }
  takers: { kind: { type: numeric, precision: 9, scale: 0 } }
permissions: [qb.audience.system]
---*/
-- The answers are found by the items' keys (the attributes' index begins with the key). A number's range is the count
-- of the breaks it reaches (criterion.CriterionRules.bucketOf, the same).
SELECT i.{{QbSponsorCriterion.itemId}} AS itemId, b.bucket AS bucket,
       count(DISTINCT pa.{{QbProfileAttribute.userId}}) AS takers
FROM {{QbSponsorCriterion}} i
JOIN {{QbProfileAttribute}} pa ON pa.{{QbProfileAttribute.criterionKey}} = i.{{QbSponsorCriterion.criterionKey}}
CROSS JOIN LATERAL (
    SELECT CASE WHEN pa.{{QbProfileAttribute.valueCode}} IS NOT NULL THEN pa.{{QbProfileAttribute.valueCode}}
                ELSE 'b' || (SELECT count(*)
                             FROM jsonb_array_elements_text(CAST(coalesce(i.{{QbSponsorCriterion.breaks}}, '[]') AS jsonb))
                                  AS br(at)
                             WHERE pa.{{QbProfileAttribute.valueNumber}} >= CAST(br.at AS numeric)) END AS bucket
    UNION ALL SELECT '*') b
WHERE i.{{QbSponsorCriterion.ownerId}} = CAST(:ownerId AS text)
GROUP BY i.{{QbSponsorCriterion.itemId}}, b.bucket
