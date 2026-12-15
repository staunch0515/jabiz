/*---
id: qb.app.sponsor-achievements
description: "Q118d (board ㉑d): one Sponsor's achievements as the caller sees them - those in use, and a retired one the caller holds: whether the caller holds it and since when, how many hold it, the nodes in effect that grant it, its rule on the answers with the caller's progress, and the nodes in effect whose condition names it"
entities: [QbSponsorPage, QbSponsor, QbProfile, QbAchievement, QbAchievementAward, QbAchievementAwardRevocation, QbAchievementTally, QbTree, QbTreeVersion, QbTreeNode, QbTreeNodeDef, QbTreeAchievementRef]
datasets:
  QbSponsorPage: urn:jabiz:dataset:public:QbSponsorPage
  QbSponsor: urn:jabiz:dataset:default:QbSponsor
  QbProfile: urn:jabiz:dataset:me:QbProfile
  QbAchievement: urn:jabiz:dataset:default:QbAchievement
  QbAchievementAward: urn:jabiz:dataset:default:QbAchievementAward
  QbAchievementAwardRevocation: urn:jabiz:dataset:default:QbAchievementAwardRevocation
  QbAchievementTally: urn:jabiz:dataset:me:QbAchievementTally
  QbTree: urn:jabiz:dataset:default:QbTree
  QbTreeVersion: urn:jabiz:dataset:default:QbTreeVersion
  QbTreeNode: urn:jabiz:dataset:default:QbTreeNode
  QbTreeNodeDef: urn:jabiz:dataset:default:QbTreeNodeDef
  QbTreeAchievementRef: urn:jabiz:dataset:default:QbTreeAchievementRef
params:
  sponsorId: { like: QbAchievement.ownerId, description: The Sponsor whose achievements to show }
  handle:    { like: QbSponsorPage.handle, description: "T4b (㉑d): instead, the Sponsor whose published page has this handle" }
results:
  achievementId: { from: QbAchievement.achievementId }
  name:          { kind: { type: text } }
  description:   { kind: { type: text } }
  status:        { from: QbAchievement.status }
  held:          { kind: { type: bool } }
  heldAt:        { from: QbAchievementAward.awardedAt }
  holders:       { kind: { type: numeric, precision: 9, scale: 0 } }
  grantedBy:     { kind: { type: text } }
  recordRule:    { from: QbAchievement.recordRule }
  progress:      { kind: { type: text } }
  conditionOf:   { kind: { type: text } }
  createdAt:     { from: QbAchievement.createdAt }
list:
  sorts: [createdAt]
  defaultSort: { field: createdAt, asc: true }
  key: [achievementId]
permissions: [qb.play]
---*/
-- The caller is the one row of their own profile (me: view). The awards are read through the default dataset for the
-- count of holders (a count only, never who; qb.app.achievement-holders, the same rule: people counted once) and the
-- caller's own among them. grantedBy and conditionOf are JSON arrays of {tree, treeName, node, nodeName} of the maps in
-- effect. progress is the fragment of qb.app.achievements's close rows by the answers (change both), none for a rule the caller has not
-- started on. The Sponsor: sponsorId, else the one whose published page has the handle (T4b, ㉑d on that page).
-- Every text in the caller's interface language (:__language, 17zz61), else its author's original (qb_text, V176/V178;
-- the three languages, package 3): the achievements as the Sponsor wrote them (their main language, else their page's),
-- a map's texts as its owner did (the platform's own texts are Chinese, content.QbTexts.PLATFORM_ORIGINAL; an
-- operator's copy is never a Takers' map and reads as the platform's).
WITH owner AS (
    SELECT coalesce(CAST(:sponsorId AS text),
                    (SELECT CAST(pg.{{QbSponsorPage.userId}} AS text) FROM {{QbSponsorPage}} pg
                     WHERE pg.{{QbSponsorPage.handle}} = :handle)) AS ownerId
),
author AS (
    SELECT coalesce((SELECT s.{{QbSponsor.language}} FROM {{QbSponsor}} s
                     WHERE s.{{QbSponsor.userId}} = o.ownerId
                     ORDER BY (s.{{QbSponsor.reviewStatus}} = 'APPROVED') DESC LIMIT 1),
                    (SELECT pg.{{QbSponsorPage.language}} FROM {{QbSponsorPage}} pg
                     WHERE pg.{{QbSponsorPage.userId}} = o.ownerId)) AS lang
    FROM owner o
),
me AS (
    SELECT p.{{QbProfile.userId}} AS userId FROM {{QbProfile}} p
),
held AS (
    SELECT w.{{QbAchievementAward.achievementId}} AS achievementId, w.{{QbAchievementAward.subjectKind}} AS subjectKind,
           w.{{QbAchievementAward.subjectId}} AS subjectId, w.{{QbAchievementAward.awardedAt}} AS awardedAt
    FROM {{QbAchievementAward}} w
    WHERE w.{{QbAchievementAward.ownerId}} = (SELECT ownerId FROM owner)
      AND NOT EXISTS (SELECT 1 FROM {{QbAchievementAwardRevocation}} r
                      WHERE r.{{QbAchievementAwardRevocation.awardId}} = CAST(w.{{QbAchievementAward.awardId}} AS text))
),
nodes AS (
    SELECT n.{{QbTreeNode.treeId}} AS treeId, n.{{QbTreeNode.nodeId}} AS nodeId,
           n.{{QbTreeNode.achievementId}} AS achievementId,
           t.{{QbTree.ownerKind}} AS ownerKind, t.{{QbTree.ownerId}} AS ownerId,
           v.{{QbTreeVersion.name}} AS treeName, d.{{QbTreeNodeDef.name}} AS nodeName
    FROM {{QbTreeNode}} n
    JOIN {{QbTree}} t ON CAST(t.{{QbTree.treeId}} AS text) = n.{{QbTreeNode.treeId}} AND t.{{QbTree.status}} = 'ACTIVE'
    JOIN {{QbTreeVersion}} v ON v.{{QbTreeVersion.versionId}} = t.{{QbTree.currentVersionId}}
    JOIN {{QbTreeNodeDef}} d ON d.{{QbTreeNodeDef.versionId}} = t.{{QbTree.currentVersionId}}
        AND d.{{QbTreeNodeDef.nodeId}} = n.{{QbTreeNode.nodeId}}
    WHERE n.{{QbTreeNode.active}}
)
SELECT CAST(a.{{QbAchievement.achievementId}} AS text) AS achievementId,
       qb_text(CAST(a.{{QbAchievement.name}} AS jsonb), CAST(:__language AS text), (SELECT lang FROM author)) AS name,
       qb_text(CAST(a.{{QbAchievement.description}} AS jsonb), CAST(:__language AS text), (SELECT lang FROM author))
           AS description,
       a.{{QbAchievement.status}} AS status,
       mh.awardedAt IS NOT NULL AS held,
       mh.awardedAt AS heldAt,
       (SELECT count(DISTINCT (h.subjectKind, h.subjectId)) FROM held h
        WHERE h.achievementId = CAST(a.{{QbAchievement.achievementId}} AS text)) AS holders,
       CAST(coalesce((SELECT jsonb_agg(jsonb_build_object(
                                 'tree', g.treeId, 'treeName', qb_text(CAST(g.treeName AS jsonb), CAST(:__language AS text), gl.lang),
                                 'node', g.nodeId, 'nodeName', qb_text(CAST(g.nodeName AS jsonb), CAST(:__language AS text), gl.lang))
                                 ORDER BY g.treeId, g.nodeId)
                      FROM nodes g
                      CROSS JOIN LATERAL (
                          SELECT CASE WHEN g.ownerKind = 'SPONSOR'
                                      THEN coalesce((SELECT s.{{QbSponsor.language}} FROM {{QbSponsor}} s
                                                     WHERE s.{{QbSponsor.userId}} = g.ownerId
                                                     ORDER BY (s.{{QbSponsor.reviewStatus}} = 'APPROVED') DESC LIMIT 1),
                                                    (SELECT pg.{{QbSponsorPage.language}} FROM {{QbSponsorPage}} pg
                                                     WHERE pg.{{QbSponsorPage.userId}} = g.ownerId))
                                      ELSE 'zh' END AS lang) gl
                      WHERE g.achievementId = CAST(a.{{QbAchievement.achievementId}} AS text)), '[]'::jsonb)
            AS text) AS grantedBy,
       a.{{QbAchievement.recordRule}} AS recordRule,
       CAST((SELECT jsonb_agg(jsonb_build_object('item', i.item, 'done', i.done, 'need', i.need) ORDER BY i.ord)
             FROM (VALUES
                 (1, 'finished', t.{{QbAchievementTally.finished}}, CAST(r.rule ->> 'finished' AS numeric)),
                 (2, 'passed', t.{{QbAchievementTally.passed}}, CAST(r.rule ->> 'passed' AS numeric)),
                 (3, 'perfect', t.{{QbAchievementTally.perfect}}, CAST(r.rule ->> 'perfect' AS numeric)),
                 (4, 'averageMin', t.{{QbAchievementTally.finished}}, CAST(r.rule ->> 'averageMin' AS numeric)),
                 (5, 'averagePercent', CASE WHEN t.{{QbAchievementTally.finished}} = 0 THEN 0
                     ELSE floor(t.{{QbAchievementTally.percentSum}} / t.{{QbAchievementTally.finished}}) END,
                     CAST(r.rule ->> 'averagePercent' AS numeric)),
                 (6, 'kudos', floor(t.{{QbAchievementTally.kudos}}), CAST(r.rule ->> 'kudos' AS numeric))
             ) AS i(ord, item, done, need)
             WHERE i.need IS NOT NULL AND t.{{QbAchievementTally.tallyId}} IS NOT NULL) AS text) AS progress,
       CAST(coalesce((SELECT jsonb_agg(DISTINCT jsonb_build_object(
                                 'tree', g.treeId, 'treeName', qb_text(CAST(g.treeName AS jsonb), CAST(:__language AS text), gl.lang),
                                 'node', g.nodeId, 'nodeName', qb_text(CAST(g.nodeName AS jsonb), CAST(:__language AS text), gl.lang)))
                      FROM {{QbTreeAchievementRef}} ar
                      JOIN nodes g ON g.treeId = ar.{{QbTreeAchievementRef.treeId}}
                          AND g.nodeId = ar.{{QbTreeAchievementRef.nodeId}}
                      CROSS JOIN LATERAL (
                          SELECT CASE WHEN g.ownerKind = 'SPONSOR'
                                      THEN coalesce((SELECT s.{{QbSponsor.language}} FROM {{QbSponsor}} s
                                                     WHERE s.{{QbSponsor.userId}} = g.ownerId
                                                     ORDER BY (s.{{QbSponsor.reviewStatus}} = 'APPROVED') DESC LIMIT 1),
                                                    (SELECT pg.{{QbSponsorPage.language}} FROM {{QbSponsorPage}} pg
                                                     WHERE pg.{{QbSponsorPage.userId}} = g.ownerId))
                                      ELSE 'zh' END AS lang) gl
                      WHERE ar.{{QbTreeAchievementRef.achievementId}} = CAST(a.{{QbAchievement.achievementId}} AS text)),
                     '[]'::jsonb) AS text) AS conditionOf,
       a.{{QbAchievement.createdAt}} AS createdAt
FROM {{QbAchievement}} a
CROSS JOIN LATERAL (SELECT CAST(a.{{QbAchievement.recordRule}} AS jsonb) AS rule) r
LEFT JOIN LATERAL (
    SELECT min(h.awardedAt) AS awardedAt FROM held h
    WHERE h.achievementId = CAST(a.{{QbAchievement.achievementId}} AS text)
      AND h.subjectKind = 'USER' AND h.subjectId = (SELECT me.userId FROM me)
) mh ON true
LEFT JOIN {{QbAchievementTally}} t
    ON t.{{QbAchievementTally.ownerId}} = a.{{QbAchievement.ownerId}}
   AND t.{{QbAchievementTally.scopeKey}} = concat_ws('|', 'tree:' || (r.rule ->> 'treeId'), 'since:' || (r.rule ->> 'since'),
                                                    CASE WHEN r.rule ->> 'allPublishers' = 'true' THEN 'all' END,
                                                    CASE WHEN r.rule ->> 'sinceScholar' = 'true' THEN 'scholar' END)
WHERE a.{{QbAchievement.ownerId}} = (SELECT ownerId FROM owner)
  -- An achievement only conditions read (RecordRule#conditionOnly, the platform's levels) is never listed.
  AND (r.rule ->> 'conditionOnly') IS DISTINCT FROM 'true'
  AND (a.{{QbAchievement.status}} = 'ACTIVE' OR mh.awardedAt IS NOT NULL)
