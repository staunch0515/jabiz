/*---
id: qb.sponsor.video-views-daily
description: >-
  Q127: the takers who watched one of the sponsor's own video publications, by day (the deployment's days), the newest
  first; a day nobody watched has no row
entities: [QbPublicationCard, QbVideoView, QbStatsRun]
datasets:
  QbPublicationCard: urn:jabiz:dataset:sponsor:QbPublicationCard
  QbVideoView: urn:jabiz:dataset:default:QbVideoView
  QbStatsRun: urn:jabiz:dataset:default:QbStatsRun
params:
  publicationId: { like: QbPublicationCard.publicationId, required: true, description: "The video publication" }
  at:            { kind: { type: temporal, role: EVENT_TIME }, description: "The page's time now: its day is marked today (none: no day is)" }
results:
  day:   { kind: { type: date } }
  views: { kind: { type: numeric, precision: 12, scale: 0 } }
  today: { kind: { type: bool } }
list:
  sorts: [day]
  defaultSort: { field: day, asc: false }
  key: [day]
permissions: [qb.publication.write]
---*/
-- Only the sponsor's own publication (the sponsor's dataset of cards): another's publicationId finds nothing. The
-- views through their (publication, viewed_at) index; counts only, no person. The days are of the zone the analytics
-- job recorded (jabiz.fiscal-year-zone; UTC before its first run), as the sponsor's other figures by day. A
-- publication runs 366 days at most, so there are at most that many rows.
WITH tz AS (
    SELECT coalesce(max(r.{{QbStatsRun.zone}}), 'UTC') AS z
    FROM {{QbStatsRun}} r
    WHERE r.{{QbStatsRun.job}} = 'qb.analytics')
SELECT d.day AS day, d.views AS views,
       (CAST(:at AS timestamptz) IS NOT NULL
        AND d.day = CAST(CAST(:at AS timestamptz) AT TIME ZONE (SELECT z FROM tz) AS date)) AS today
FROM (
    SELECT CAST(v.{{QbVideoView.viewedAt}} AT TIME ZONE (SELECT z FROM tz) AS date) AS day, count(*) AS views
    FROM {{QbPublicationCard}} c
    JOIN {{QbVideoView}} v ON v.{{QbVideoView.publicationId}} = CAST(c.{{QbPublicationCard.publicationId}} AS text)
    WHERE c.{{QbPublicationCard.publicationId}} = :publicationId
    GROUP BY 1) d
