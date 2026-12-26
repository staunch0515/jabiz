/*---
id: qb.app.sponsor-video-views-daily
description: >-
  Q127 (board V6): the takers who watched one of the caller's own video publications, by day (the deployment's days),
  the newest first, as the app shows a sponsor its last days; a day nobody watched has no row
entities: [QbPublication, QbVideoView, QbStatsRun]
datasets:
  QbPublication: urn:jabiz:dataset:sponsor:QbPublication
  QbVideoView: urn:jabiz:dataset:default:QbVideoView
  QbStatsRun: urn:jabiz:dataset:default:QbStatsRun
params:
  publicationId: { like: QbPublication.publicationId, required: true, description: "The video publication" }
results:
  day:   { kind: { type: date } }
  views: { kind: { type: numeric, precision: 12, scale: 0 } }
list:
  sorts: [day]
  defaultSort: { field: day, asc: false }
  key: [day]
permissions: [qb.sponsor.app]
---*/
-- qb.sponsor.video-views-daily for the app's entry, whose token has qb.sponsor.app and not the console's permissions
-- (Q68): only the caller's own publication (the sponsor's dataset of publications: another's publicationId finds
-- nothing), counts only, no person and no amount. The days are of the zone the analytics job recorded, as there.
WITH tz AS (
    SELECT coalesce(max(r.{{QbStatsRun.zone}}), 'UTC') AS z
    FROM {{QbStatsRun}} r
    WHERE r.{{QbStatsRun.job}} = 'qb.analytics')
SELECT d.day AS day, d.views AS views
FROM (
    SELECT CAST(v.{{QbVideoView.viewedAt}} AT TIME ZONE (SELECT z FROM tz) AS date) AS day, count(*) AS views
    FROM {{QbPublication}} p
    JOIN {{QbVideoView}} v ON v.{{QbVideoView.publicationId}} = CAST(p.{{QbPublication.publicationId}} AS text)
    WHERE p.{{QbPublication.publicationId}} = :publicationId
      AND p.{{QbPublication.form}} = 'VIDEO'
    GROUP BY 1) d
