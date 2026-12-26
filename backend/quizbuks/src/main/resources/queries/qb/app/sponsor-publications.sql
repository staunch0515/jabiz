/*---
id: qb.app.sponsor-publications
description: >-
  The caller's own publications that are on (Q68: scheduled, live, paused or short of funds) as the app shows them to a
  sponsor: the counts, what was spent of the budget, until when, and who paused one that is paused
entities: [QbPublication, QbPublicationCard, QbPublicationCounter, QbPublicationStartCounter, QbVideoView]
datasets:
  QbPublication: urn:jabiz:dataset:sponsor:QbPublication
  QbPublicationCard: urn:jabiz:dataset:default:QbPublicationCard
  QbPublicationCounter: urn:jabiz:dataset:default:QbPublicationCounter
  QbPublicationStartCounter: urn:jabiz:dataset:default:QbPublicationStartCounter
  QbVideoView: urn:jabiz:dataset:default:QbVideoView
results:
  publicationId: { from: QbPublication.publicationId }
  name:          { from: QbPublication.name }
  cover:         { from: QbPublicationCard.cover }
  status:        { from: QbPublication.status }
  pausedBy:      { from: QbPublication.pausedBy }
  rewardMethod:  { from: QbPublication.rewardMethod }
  starts:        { from: QbPublicationStartCounter.starts }
  completions:   { from: QbPublicationCounter.completions }
  passes:        { from: QbPublicationCounter.passes }
  answering:     { kind: { type: numeric, precision: 12, scale: 0 } }
  spent:         { from: QbPublicationCounter.spent }
  budgetCap:     { from: QbPublication.budgetCap }
  startAt:       { from: QbPublication.startAt }
  endAt:         { from: QbPublication.endAt }
  kind:          { from: QbPublicationCard.kind }
  viewsPlanned:  { from: QbPublicationCard.viewsPlanned }
  views:         { kind: { type: numeric, precision: 12, scale: 0 } }
list:
  sorts: [startAt, endAt, name]
  defaultSort: { field: endAt, asc: true }
  key: [publicationId]
permissions: [qb.sponsor.app]
---*/
-- Only the caller's publications (the sponsor's dataset of publications: another's are not there), those that are on;
-- drafts, reviews and ended ones are the sponsor console's. The counts as qb.sponsor.publications reads them: both sides
-- of the counters in this one statement (Q10a4), answering = starts - completions. The cover is the card's (Q64).
-- Every text in the caller's interface language (:__language, 17zz61), else its author's original (qb_text, V176/V178; the three languages, package 3): the name.
SELECT
    p.{{QbPublication.publicationId}}  AS publicationId,
    qb_text(CAST(p.{{QbPublication.translations}} AS jsonb), 'name', CAST(:__language AS text),
        CAST(p.{{QbPublication.name}} AS text)) AS name,
    k.{{QbPublicationCard.cover}}  AS cover,
    p.{{QbPublication.status}}         AS status,
    p.{{QbPublication.pausedBy}}       AS pausedBy,
    p.{{QbPublication.rewardMethod}}   AS rewardMethod,
    coalesce(s.{{QbPublicationStartCounter.starts}}, 0) AS starts,
    coalesce(c.{{QbPublicationCounter.completions}}, 0) AS completions,
    coalesce(c.{{QbPublicationCounter.passes}}, 0)      AS passes,
    CAST(greatest(coalesce(s.{{QbPublicationStartCounter.starts}}, 0)
                  - coalesce(c.{{QbPublicationCounter.completions}}, 0), 0) AS numeric(12, 0)) AS answering,
    coalesce(c.{{QbPublicationCounter.spent}}, 0)       AS spent,
    p.{{QbPublication.budgetCap}}      AS budgetCap,
    p.{{QbPublication.startAt}}        AS startAt,
    -- Q127: a video publication that gave no end date goes on with the longest run as its end (366 days from the
    -- moment it went on, publishing.VideoReadiness.endOf, PublishingLimits.MAX_RUNNING): that is no date the sponsor
    -- chose, so none is told (V6 「直到看满」).
    CASE WHEN k.{{QbPublicationCard.kind}} = 'VIDEO'
              AND p.{{QbPublication.endAt}} = p.{{QbPublication.startAt}} + interval '366 days'
         THEN NULL ELSE p.{{QbPublication.endAt}} END AS endAt,
    -- Q127 (board V6): a quiz, a survey or a video (the card's kind); a video publication's takers planned (the
    -- card's, kept by a top-up) and those who watched, one row a taker. A video with no end date has no endAt.
    coalesce(k.{{QbPublicationCard.kind}}, 'QUIZ') AS kind,
    k.{{QbPublicationCard.viewsPlanned}} AS viewsPlanned,
    CASE WHEN k.{{QbPublicationCard.kind}} = 'VIDEO' THEN
        CAST((SELECT count(*) FROM {{QbVideoView}} vw
              WHERE vw.{{QbVideoView.publicationId}} = CAST(p.{{QbPublication.publicationId}} AS text))
             AS numeric(12, 0)) END AS views
FROM {{QbPublication}} p
LEFT JOIN {{QbPublicationCard}} k ON k.{{QbPublicationCard.publicationId}} = p.{{QbPublication.publicationId}}
LEFT JOIN {{QbPublicationCounter}} c ON c.{{QbPublicationCounter.publicationId}} = p.{{QbPublication.publicationId}}
LEFT JOIN {{QbPublicationStartCounter}} s
    ON s.{{QbPublicationStartCounter.publicationId}} = p.{{QbPublication.publicationId}}
WHERE p.{{QbPublication.status}} IN ('SCHEDULED', 'LIVE', 'PAUSED', 'FUNDS_SHORT')
