/*---
id: qb.app.frequent-sponsors
description: "T1 (board ⑮ 常去的发起方): the Sponsors whose publications the caller answered most, one row each: the approved onboarding's name and avatar, their published page's handle, how many times the caller answered, when last, and the caller's tier there (the name of the node of that Sponsor's tier graph the caller lit last)"
entities: [QbAttempt, QbPublicationCard, QbSponsor, QbSponsorPage, QbTree, QbTreeVersion, QbTreeNode, QbTreeNodeDef, QbTreeLit, QbTreeLitRevocation]
datasets:
  QbAttempt: urn:jabiz:dataset:taker:QbAttempt
  QbPublicationCard: urn:jabiz:dataset:default:QbPublicationCard
  QbSponsor: urn:jabiz:dataset:default:QbSponsor
  QbSponsorPage: urn:jabiz:dataset:public:QbSponsorPage
  QbTree: urn:jabiz:dataset:default:QbTree
  QbTreeVersion: urn:jabiz:dataset:default:QbTreeVersion
  QbTreeNode: urn:jabiz:dataset:default:QbTreeNode
  QbTreeNodeDef: urn:jabiz:dataset:default:QbTreeNodeDef
  QbTreeLit: urn:jabiz:dataset:me:QbTreeLit
  QbTreeLitRevocation: urn:jabiz:dataset:me:QbTreeLitRevocation
results:
  sponsorId: { from: QbSponsor.userId }
  company:   { from: QbSponsor.company }
  avatar:    { from: QbSponsor.avatar }
  handle:    { from: QbSponsorPage.handle }
  attempts:  { kind: { type: numeric, precision: 9, scale: 0 } }
  lastAt:    { kind: { type: temporal, role: EVENT_TIME } }
  tier:      { kind: { type: text } }
list:
  sorts: [attempts, lastAt]
  defaultSort: { field: attempts, asc: false }
  key: [sponsorId]
permissions: [qb.play]
---*/
-- The caller's attempts (not a Sponsor's challenge attempts, as qb.app.history) by the Sponsor that published them;
-- only an approved onboarding names a Sponsor (as the feed). The tier: the Sponsor's graphs in effect whose version is
-- a tier graph (TIERS), the caller's lit records there with no revocation (tree.TreeLights), the last lit node still in
-- effect, by its name in the version in effect. Ties on the count go to the Sponsor answered last.
-- Every text in the caller's interface language (:__language, 17zz61), else its author's original (qb_text, V176/V178; the three languages, package 3): the tier's name in the Sponsor's language.
WITH mine AS (
    SELECT c.{{QbPublicationCard.publisherId}} AS sponsorId, count(*) AS attempts,
           max(m.{{QbAttempt.startedAt}}) AS lastAt
    FROM {{QbAttempt}} m
    JOIN {{QbPublicationCard}} c ON c.{{QbPublicationCard.publicationId}} = m.{{QbAttempt.publicationId}}
    WHERE m.{{QbAttempt.onBehalfOf}} IS NULL AND c.{{QbPublicationCard.publisherKind}} = 'SPONSOR'
      -- Q126: a fail that may still be retaken (it has a round, play.Retakes) is no record until a pass replaces it.
      AND (m.{{QbAttempt.round}} IS NULL OR m.{{QbAttempt.status}} = 'IN_PROGRESS' OR m.{{QbAttempt.passed}} IS TRUE)
    GROUP BY c.{{QbPublicationCard.publisherId}}
)
SELECT s.{{QbSponsor.userId}} AS sponsorId,
       CASE WHEN s.{{QbSponsor.companyUntranslated}} IS TRUE THEN s.{{QbSponsor.company}}
            ELSE qb_text(CAST(s.{{QbSponsor.companyTranslations}} AS jsonb), 'company', CAST(:__language AS text),
                s.{{QbSponsor.company}}) END AS company,
       s.{{QbSponsor.avatar}} AS avatar,
       (SELECT pg.{{QbSponsorPage.handle}} FROM {{QbSponsorPage}} pg
        WHERE pg.{{QbSponsorPage.userId}} = s.{{QbSponsor.userId}}) AS handle,
       CAST(mine.attempts AS numeric(9, 0)) AS attempts,
       mine.lastAt AS lastAt,
       (SELECT qb_text(CAST(d.{{QbTreeNodeDef.name}} AS jsonb), CAST(:__language AS text),
                        coalesce(CAST(s.{{QbSponsor.language}} AS text),
                                 (SELECT CAST(pg.{{QbSponsorPage.language}} AS text) FROM {{QbSponsorPage}} pg
                                  WHERE pg.{{QbSponsorPage.userId}} = s.{{QbSponsor.userId}})))
        FROM {{QbTree}} t
        JOIN {{QbTreeVersion}} v ON v.{{QbTreeVersion.versionId}} = t.{{QbTree.currentVersionId}}
        JOIN {{QbTreeLit}} l ON l.{{QbTreeLit.treeId}} = CAST(t.{{QbTree.treeId}} AS text)
        JOIN {{QbTreeNode}} n ON n.{{QbTreeNode.treeId}} = l.{{QbTreeLit.treeId}}
                             AND n.{{QbTreeNode.nodeId}} = l.{{QbTreeLit.nodeId}} AND n.{{QbTreeNode.active}}
        JOIN {{QbTreeNodeDef}} d ON d.{{QbTreeNodeDef.versionId}} = CAST(v.{{QbTreeVersion.versionId}} AS text)
                                AND d.{{QbTreeNodeDef.nodeId}} = l.{{QbTreeLit.nodeId}}
        WHERE t.{{QbTree.ownerKind}} = 'SPONSOR' AND t.{{QbTree.ownerId}} = s.{{QbSponsor.userId}}
          AND t.{{QbTree.status}} = 'ACTIVE' AND t.{{QbTree.subjectKind}} = 'TAKER'
          AND v.{{QbTreeVersion.kind}} = 'TIERS'
          AND NOT EXISTS (SELECT 1 FROM {{QbTreeLitRevocation}} r
                          WHERE r.{{QbTreeLitRevocation.litId}} = CAST(l.{{QbTreeLit.litId}} AS text))
        ORDER BY l.{{QbTreeLit.litAt}} DESC
        LIMIT 1) AS tier
FROM mine
JOIN {{QbSponsor}} s ON s.{{QbSponsor.userId}} = mine.sponsorId AND s.{{QbSponsor.reviewStatus}} = 'APPROVED'
