/*---
id: qb.app.activity
description: "T1 (board ⑮): the caller's answering at a glance, one row: how many attempts they finished and passed, the finished attempts per day of the last 12 weeks (the heat map), on how many of those days, and how many days in a row up to today (or yesterday, when nothing is finished today yet). Days are in the caller's time zone."
entities: [QbAttempt]
datasets:
  QbAttempt: urn:jabiz:dataset:taker:QbAttempt
params:
  at:   { kind: { type: temporal, role: EVENT_TIME }, required: true, description: "Now (the server's time as the page knows it): the last day of the 12 weeks is its day" }
  zone: { kind: { type: text, maxLength: 64 }, required: true, description: "The caller's time zone (an IANA name, or UTC): the days are its days" }
results:
  answered:   { kind: { type: numeric, precision: 9, scale: 0 } }
  passed:     { kind: { type: numeric, precision: 9, scale: 0 } }
  activeDays: { kind: { type: numeric, precision: 3, scale: 0 } }
  streak:     { kind: { type: numeric, precision: 6, scale: 0 } }
  days:       { kind: { type: text } }
permissions: [qb.play]
---*/
-- Finished = no longer in progress, with its time of finishing (a Sponsor's challenge attempts, onBehalfOf, are the
-- Sponsor app's, as in qb.app.history). The heat map's window is the 84 days ending today; the streak counts back from
-- today, or from yesterday when today has none yet, over every day (not only the window). `days` lists the days with
-- any as JSON [{"d": "yyyy-MM-dd", "n": count}], oldest first.
WITH finished AS (
    SELECT m.{{QbAttempt.passed}} AS passed,
           CAST(m.{{QbAttempt.submittedAt}} AT TIME ZONE CAST(:zone AS text) AS date) AS day
    FROM {{QbAttempt}} m
    WHERE m.{{QbAttempt.onBehalfOf}} IS NULL
      AND m.{{QbAttempt.status}} <> 'IN_PROGRESS'
      AND m.{{QbAttempt.submittedAt}} IS NOT NULL
      -- Q126: a fail that may still be retaken (it has a round, play.Retakes) is no record until a pass replaces it.
      AND (m.{{QbAttempt.round}} IS NULL OR m.{{QbAttempt.status}} = 'IN_PROGRESS' OR m.{{QbAttempt.passed}} IS TRUE)
),
today AS (
    SELECT CAST(CAST(:at AS timestamptz) AT TIME ZONE CAST(:zone AS text) AS date) AS day
),
per_day AS (
    SELECT f.day, count(*) AS n FROM finished f GROUP BY f.day
),
islands AS (
    SELECT p.day, p.day - CAST(row_number() OVER (ORDER BY p.day) AS integer) AS island
    FROM per_day p, today t
    WHERE p.day <= t.day
),
streak_start AS (
    SELECT CASE WHEN EXISTS (SELECT 1 FROM per_day p, today t WHERE p.day = t.day) THEN t.day
                ELSE t.day - 1 END AS day
    FROM today t
)
SELECT
    CAST((SELECT count(*) FROM finished) AS numeric(9, 0))                       AS answered,
    CAST((SELECT count(*) FROM finished WHERE passed) AS numeric(9, 0))          AS passed,
    CAST((SELECT count(*) FROM per_day p, today t
          WHERE p.day > t.day - 84 AND p.day <= t.day) AS numeric(3, 0))         AS activeDays,
    CAST(coalesce((SELECT count(*) FROM islands i
                   WHERE i.island = (SELECT i2.island FROM islands i2, streak_start s WHERE i2.day = s.day)), 0)
         AS numeric(6, 0))                                                        AS streak,
    CAST(coalesce((SELECT jsonb_agg(jsonb_build_object('d', to_char(p.day, 'YYYY-MM-DD'), 'n', p.n) ORDER BY p.day)
                   FROM per_day p, today t
                   WHERE p.day > t.day - 84 AND p.day <= t.day), CAST('[]' AS jsonb)) AS text) AS days
