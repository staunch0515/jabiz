/*---
id: qb.admin.video-view-suspicious
description: >-
  Q127 F: the Takers who watched many exposure videos on one day, most first - the Taker, the day (the deployment's
  days), how many videos their watching counted that day and of how many Sponsors. Headquarters reads every Sponsor's
  publications, an operator its own Sponsors' only
entities: [QbVideoView, QbStatsRun]
datasets:
  QbVideoView: urn:jabiz:dataset:default:QbVideoView
  QbStatsRun: urn:jabiz:dataset:default:QbStatsRun
params:
  least: { kind: { type: numeric, precision: 5, scale: 0 }, description: "Only the days a Taker's watching counted at least this many videos; 2 when not given (one video a day is nothing to look at)" }
  since: { kind: { type: date }, description: "Only the days on or after this one; all when not given" }
results:
  rowKey:     { kind: { type: text, maxLength: 150 } }
  userId:     { from: QbVideoView.userId }
  day:        { kind: { type: date } }
  views:      { kind: { type: numeric, precision: 12, scale: 0 } }
  publishers: { kind: { type: numeric, precision: 12, scale: 0 } }
personal: none
list:
  filters: [userId]
  sorts:   [views, day, publishers]
  defaultSort: { field: views, asc: false }
  key: [rowKey]
permissions: [qb.admin.exposure.read]
---*/
-- The views of the publications the caller looks after (an operator's session reads its own sponsors' only, the entry
-- scope), by taker and day. A row is one video a taker (the views' unique index), so views is the videos counted. The
-- days are of the zone the analytics job recorded (jabiz.fiscal-year-zone; UTC before its first run), as the daily
-- cap's days (qb.video-view.daily-cap-per-user) and the sponsors' figures by day.
WITH tz AS (
    SELECT coalesce(max(r.{{QbStatsRun.zone}}), 'UTC') AS z
    FROM {{QbStatsRun}} r
    WHERE r.{{QbStatsRun.job}} = 'qb.analytics')
SELECT CAST(d.userId || ':' || CAST(d.day AS text) AS varchar(150)) AS rowKey,
       d.userId AS userId, d.day AS day, d.views AS views, d.publishers AS publishers
FROM (
    SELECT v.{{QbVideoView.userId}} AS userId,
           CAST(v.{{QbVideoView.viewedAt}} AT TIME ZONE (SELECT z FROM tz) AS date) AS day,
           count(*) AS views,
           count(DISTINCT v.{{QbVideoView.publisherId}}) AS publishers
    FROM {{QbVideoView}} v
    GROUP BY 1, 2) d
WHERE d.views >= coalesce(CAST(:least AS numeric), 2)
  AND (CAST(:since AS date) IS NULL OR d.day >= CAST(:since AS date))
