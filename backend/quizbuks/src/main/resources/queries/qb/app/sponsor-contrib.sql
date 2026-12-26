/*---
id: qb.app.sponsor-contrib
description: "T4b (board ㉑c 贡献): what one Sponsor (by their page's handle) has done on the platform, one row: when they joined, how many publications went live, how many times all 学者 finished and passed them, the Kudos their rewards were worth, the prizes handed over, the achievements awarded and the skills lit in their maps; the finished attempts of each of the 12 months before :at's month; the three public publications answered most"
entities: [QbSponsorPage, QbSponsor, QbPublicationCard, QbAttempt, QbRedemption, QbDigitalPrize, QbAchievementAward, QbAchievementAwardRevocation, QbTree, QbTreeLit, QbTreeLitRevocation]
datasets:
  QbSponsorPage: urn:jabiz:dataset:public:QbSponsorPage
  QbSponsor: urn:jabiz:dataset:default:QbSponsor
  QbPublicationCard: urn:jabiz:dataset:default:QbPublicationCard
  QbAttempt: urn:jabiz:dataset:default:QbAttempt
  QbRedemption: urn:jabiz:dataset:default:QbRedemption
  QbDigitalPrize: urn:jabiz:dataset:default:QbDigitalPrize
  QbAchievementAward: urn:jabiz:dataset:default:QbAchievementAward
  QbAchievementAwardRevocation: urn:jabiz:dataset:default:QbAchievementAwardRevocation
  QbTree: urn:jabiz:dataset:default:QbTree
  QbTreeLit: urn:jabiz:dataset:default:QbTreeLit
  QbTreeLitRevocation: urn:jabiz:dataset:default:QbTreeLitRevocation
params:
  handle: { like: QbSponsorPage.handle, required: true, description: "The Sponsor's page (its handle, lowercase)" }
  at:     { kind: { type: temporal, role: EVENT_TIME }, required: true, description: "Now (the page's): the months end with the one before it" }
  zone:   { kind: { type: text, maxLength: 64 }, required: true, description: "The page's time zone (IANA): where a month begins" }
results:
  joinedAt:     { from: QbSponsor.approvedAt }
  publications: { kind: { type: numeric, precision: 9, scale: 0 } }
  attempts:     { kind: { type: numeric, precision: 9, scale: 0 } }
  passes:       { kind: { type: numeric, precision: 9, scale: 0 } }
  kudos:        { kind: { type: monetary, currency: JPY, scale: 0 } }
  prizes:       { kind: { type: numeric, precision: 9, scale: 0 } }
  achievements: { kind: { type: numeric, precision: 9, scale: 0 } }
  lit:          { kind: { type: numeric, precision: 9, scale: 0 } }
  months:       { kind: { type: text } }
  top:          { kind: { type: text } }
permissions: [qb.play]
---*/
-- Only totals leave the template: no 学者, no single attempt. Attempts are the 学者's own (not a Sponsor's challenge,
-- onBehalfOf), finished (no longer in progress, submitted), of any of the Sponsor's publications. Kudos: what the passed
-- attempts' rewards were worth unless there was none (NONE; 1 Kudos = ¥1, a statistic). Prizes: goods handed over (at
-- the counter, or a digital prize delivered or confirmed). Achievements: the Sponsor's awards not revoked. Lit: the
-- skills lit in the Sponsor's maps, not revoked. months: JSON [{"month":"YYYY-MM","count":n}] for the 12 months before
-- the one :at falls in (in :zone), oldest first, a month without attempts 0. top: JSON [{publicationId, name, cover,
-- attempts, passes}] of the three publications 学者 can see (public, not for Sponsors, gone live) with the most
-- finished attempts. A Sponsor not approved, or a handle unknown: zeros and empty lists.
-- Every text in the caller's interface language (:__language, 17zz61), else its author's original (qb_text, V176/V178; the three languages, package 3): the cards' names.
WITH sponsor AS (
    SELECT pg.{{QbSponsorPage.userId}} AS userId, sp.{{QbSponsor.approvedAt}} AS joinedAt
    FROM {{QbSponsorPage}} pg
    JOIN {{QbSponsor}} sp ON sp.{{QbSponsor.userId}} = pg.{{QbSponsorPage.userId}}
        AND sp.{{QbSponsor.reviewStatus}} = 'APPROVED'
    WHERE pg.{{QbSponsorPage.handle}} = :handle
),
done AS (
    SELECT a.{{QbAttempt.publicationId}} AS publicationId, a.{{QbAttempt.submittedAt}} AS submittedAt,
           a.{{QbAttempt.passed}} AS ok, a.{{QbAttempt.reward}} AS worth, a.{{QbAttempt.rewardStatus}} AS paidHow
    FROM {{QbAttempt}} a
    WHERE a.{{QbAttempt.publisherKind}} = 'SPONSOR' AND a.{{QbAttempt.publisherId}} = (SELECT userId FROM sponsor)
      AND a.{{QbAttempt.onBehalfOf}} IS NULL
      AND a.{{QbAttempt.status}} <> 'IN_PROGRESS' AND a.{{QbAttempt.submittedAt}} IS NOT NULL
),
shown AS (
    SELECT c.{{QbPublicationCard.publicationId}} AS publicationId,
           qb_text(CAST(c.{{QbPublicationCard.translations}} AS jsonb), 'name', CAST(:__language AS text),
               CAST(c.{{QbPublicationCard.name}} AS text)) AS title,
           c.{{QbPublicationCard.cover}} AS picture
    FROM {{QbPublicationCard}} c
    WHERE c.{{QbPublicationCard.publisherKind}} = 'SPONSOR'
      AND c.{{QbPublicationCard.publisherId}} = (SELECT userId FROM sponsor)
      AND NOT c.{{QbPublicationCard.forSponsors}} AND c.{{QbPublicationCard.audience}} = 'PUBLIC'
      -- S11q: nor a link-only one (opened from its QR code or link only, never listed).
      AND c.{{QbPublicationCard.placement}} = 'FEED'
      -- Q127: a video publication is in no list yet (its own lists come with the takers' pages, package C).
      AND c.{{QbPublicationCard.kind}} <> 'VIDEO'
      AND c.{{QbPublicationCard.wentOnAt}} IS NOT NULL
),
ranked AS (
    SELECT s.publicationId, s.title, s.picture, count(d.publicationId) AS attempts, count(*) FILTER (WHERE d.ok) AS passes
    FROM shown s JOIN done d ON d.publicationId = s.publicationId
    GROUP BY s.publicationId, s.title, s.picture
    ORDER BY count(d.publicationId) DESC, s.publicationId
    LIMIT 3
),
bounds AS (
    SELECT date_trunc('month', CAST(:at AS timestamptz) AT TIME ZONE CAST(:zone AS text)) AS thisMonth
),
months AS (
    SELECT m.month, (SELECT count(*) FROM done d
                     WHERE d.submittedAt AT TIME ZONE CAST(:zone AS text) >= m.month
                       AND d.submittedAt AT TIME ZONE CAST(:zone AS text) < m.month + interval '1 month') AS n
    FROM bounds b, generate_series(b.thisMonth - interval '12 months', b.thisMonth - interval '1 month',
                                   interval '1 month') AS m(month)
)
SELECT
    (SELECT joinedAt FROM sponsor)                                                        AS joinedAt,
    CAST((SELECT count(*) FROM {{QbPublicationCard}} c
          WHERE c.{{QbPublicationCard.publisherKind}} = 'SPONSOR'
            AND c.{{QbPublicationCard.publisherId}} = (SELECT userId FROM sponsor)
            AND NOT c.{{QbPublicationCard.forSponsors}}
            AND c.{{QbPublicationCard.wentOnAt}} IS NOT NULL) AS numeric(9, 0))          AS publications,
    CAST((SELECT count(*) FROM done) AS numeric(9, 0))                                    AS attempts,
    CAST((SELECT count(*) FROM done WHERE ok) AS numeric(9, 0))                           AS passes,
    CAST(coalesce((SELECT sum(worth) FROM done WHERE ok AND paidHow IS DISTINCT FROM 'NONE'), 0)
         AS numeric(19, 0))                                                               AS kudos,
    CAST((SELECT count(*) FROM {{QbRedemption}} r
          WHERE r.{{QbRedemption.publisherKind}} = 'SPONSOR'
            AND r.{{QbRedemption.publisherId}} = (SELECT userId FROM sponsor)
            AND r.{{QbRedemption.status}} = 'REDEEMED')
       + (SELECT count(*) FROM {{QbDigitalPrize}} p
          WHERE p.{{QbDigitalPrize.publisherKind}} = 'SPONSOR'
            AND p.{{QbDigitalPrize.publisherId}} = (SELECT userId FROM sponsor)
            AND p.{{QbDigitalPrize.status}} IN ('DELIVERED', 'CONFIRMED')) AS numeric(9, 0))  AS prizes,
    CAST((SELECT count(*) FROM {{QbAchievementAward}} w
          WHERE w.{{QbAchievementAward.ownerId}} = (SELECT userId FROM sponsor)
            AND NOT EXISTS (SELECT 1 FROM {{QbAchievementAwardRevocation}} v
                            WHERE v.{{QbAchievementAwardRevocation.awardId}} = CAST(w.{{QbAchievementAward.awardId}} AS text)))
         AS numeric(9, 0))                                                                AS achievements,
    CAST((SELECT count(*) FROM {{QbTreeLit}} l
          JOIN {{QbTree}} t ON t.{{QbTree.treeId}} = l.{{QbTreeLit.treeId}}
          WHERE t.{{QbTree.ownerKind}} = 'SPONSOR' AND t.{{QbTree.ownerId}} = (SELECT userId FROM sponsor)
            AND NOT EXISTS (SELECT 1 FROM {{QbTreeLitRevocation}} v
                            WHERE v.{{QbTreeLitRevocation.litId}} = CAST(l.{{QbTreeLit.litId}} AS text))) AS numeric(9, 0)) AS lit,
    (SELECT CAST(json_agg(json_build_object('month', to_char(month, 'YYYY-MM'), 'count', n) ORDER BY month) AS text)
     FROM months)                                                                         AS months,
    coalesce((SELECT CAST(json_agg(json_build_object('publicationId', publicationId, 'name', title, 'cover', picture,
                                                     'attempts', attempts, 'passes', passes)
                                   ORDER BY attempts DESC, publicationId) AS text)
              FROM ranked), '[]')                                                         AS top
