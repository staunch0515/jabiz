/*---
id: qb.app.achievements
description: "Q123b (boards ⑲, ⑲c) and Q118d (plans/impl/Q118d.md §2.4): the caller's achievements, one row each. Held ones (held true, newest first): each award not revoked (tree.TreeLights#held, the one definition), how it was got (source NODE: the graph and node lit, and the quiz whose pass lit it; RECORD: the rule on the answers, basis what it counted then), who issues it (and the handle of their published page) and its certificate; a node from before Q118 that issues a certificate by its names only is a row of its own (source NODE, no achievement). Close ones (held false, 快得到的): a node in effect in one of the caller's graphs (qb.app.trees) grants an achievement the caller does not hold and some but not all of the outermost items of its condition hold (source NODE, progress [{done, need}]: all: every item of an \"all\"; n of an \"at least n\"; an \"any\" is not listed; an inner group counts as not holding); or an achievement with a rule on the answers the caller does not hold and has started on (source RECORD, progress [{item, done, need}] in the order of achievement.RecordRules#progress). ratio is how close, for the order. Q118d-2: an achievement revoked from the caller by hand (MANUAL) is never a close one."
entities: [SysParam, QbAchievementAward, QbAchievementAwardRevocation, QbAchievementTally, QbTree, QbTreeVersion, QbTreeNode, QbTreeNodeDef, QbTreeNodeRef, QbTreeLit, QbTreeLitRevocation, QbAttempt, QbPublicationCard, QbAchievement, QbSponsor, QbSponsorPage, QbCertificate]
datasets:
  QbAchievementAward: urn:jabiz:dataset:me:QbAchievementAward
  QbAchievementAwardRevocation: urn:jabiz:dataset:me:QbAchievementAwardRevocation
  QbAchievementTally: urn:jabiz:dataset:me:QbAchievementTally
  SysParam: urn:jabiz:dataset:now:SysParam
  QbTree: urn:jabiz:dataset:default:QbTree
  QbTreeVersion: urn:jabiz:dataset:default:QbTreeVersion
  QbTreeNode: urn:jabiz:dataset:default:QbTreeNode
  QbTreeNodeDef: urn:jabiz:dataset:default:QbTreeNodeDef
  QbTreeNodeRef: urn:jabiz:dataset:default:QbTreeNodeRef
  QbTreeLit: urn:jabiz:dataset:me:QbTreeLit
  QbTreeLitRevocation: urn:jabiz:dataset:me:QbTreeLitRevocation
  QbAttempt: urn:jabiz:dataset:taker:QbAttempt
  QbPublicationCard: urn:jabiz:dataset:default:QbPublicationCard
  QbAchievement: urn:jabiz:dataset:default:QbAchievement
  QbSponsor: urn:jabiz:dataset:default:QbSponsor
  QbSponsorPage: urn:jabiz:dataset:public:QbSponsorPage
  QbCertificate: urn:jabiz:dataset:me:QbCertificate
params:
  held: { kind: { type: bool }, description: "true: only the held ones; false: only the close ones; none: both" }
personal: [basis]
results:
  key:           { kind: { type: text, maxLength: 120 } }
  achievementId: { kind: { type: text, maxLength: 36 } }
  name:          { kind: { type: text } }
  description:   { kind: { type: text } }
  issuerId:      { kind: { type: text, maxLength: 36 } }
  issuerName:    { kind: { type: text, maxLength: 200 } }
  issuerHandle:  { from: QbSponsorPage.handle }
  issuerAvatar:  { from: QbSponsor.avatar }
  held:          { kind: { type: bool } }
  heldAt:        { from: QbAchievementAward.awardedAt }
  source:        { kind: { type: text, maxLength: 10 } }
  litTreeId:     { kind: { type: text, maxLength: 36 } }
  litTreeName:   { kind: { type: text } }
  litNodeId:     { kind: { type: text, maxLength: 64 } }
  litNodeName:   { kind: { type: text } }
  recordRule:    { kind: { type: text } }
  basis:         { kind: { type: text } }
  progress:      { kind: { type: text } }
  litPublicationName: { from: QbPublicationCard.name }
  ratio:         { kind: { type: numeric, precision: 7, scale: 4 } }
  certificateId: { kind: { type: text, maxLength: 36 } }
  verifyKey:     { from: QbCertificate.verifyKey }
list:
  sorts: [heldAt, ratio]
  defaultSort: { field: heldAt, asc: false }
  key: [key]
permissions: [qb.play]
---*/
-- The me views hold the caller's own records only (as a Taker).
-- Held ones: one row an achievement held (key the achievement id), from its earliest award not revoked,
-- and the lit records of nodes that issue a certificate by their names only (no achievement). The names of the graph
-- and the node are those of the version in effect, else of the latest version that still had the node. The issuer is the
-- one frozen on the certificate when there is one, else the achievement owner's company.
-- Close ones by a node: the graphs are qb.app.trees's (the platform's, and a Sponsor's the caller has lit a node of or
-- answered a publication bound to). A node item is lit by its graph and node together, the graph as the version in effect
-- resolved it (QbTreeNodeRef); an achievement item by an award not revoked. A pass is a passed attempt of a publication
-- bound to the node (no Sponsors' challenge). The condition's JSON is tree.TreeCondition's.
-- Close ones by the answers: the counts are those of the rule's scope (RecordRule#scopeKey: '' for all, 'tree:<map>' and
-- 'since:<time>', 'all' and 'scholar' joined by '|') as QB_ACHIEVEMENT_EVALUATE last wrote them (at most a minute behind
-- the answers). An achievement only conditions read (conditionOnly) is never a row, held or close.
-- Every text in the caller's interface language (:__language, 17zz61), else its author's original (qb_text, V176/V178;
-- the three languages, package 3): an achievement's as its Sponsor wrote it (al: their main language, else their
-- page's), a map's texts and a node's certificate names as the map's owner did (tl: the same for a Sponsor's; the
-- platform's own texts are Chinese, content.QbTexts.PLATFORM_ORIGINAL; an operator's copy is never a Takers' map and
-- reads as the platform's), the issuer's company as feed's (a certificate's frozen issuer as it was frozen).
WITH awards AS (
    SELECT DISTINCT ON (w.{{QbAchievementAward.achievementId}})
           CAST(w.{{QbAchievementAward.awardId}} AS text) AS awardId, w.{{QbAchievementAward.achievementId}} AS achievementId,
           w.{{QbAchievementAward.awardedAt}} AS heldAt, w.{{QbAchievementAward.source}} AS source,
           w.{{QbAchievementAward.litId}} AS litId, w.{{QbAchievementAward.basis}} AS basis
    FROM {{QbAchievementAward}} w
    WHERE NOT EXISTS (SELECT 1 FROM {{QbAchievementAwardRevocation}} r
                      WHERE r.{{QbAchievementAwardRevocation.awardId}} = CAST(w.{{QbAchievementAward.awardId}} AS text))
    ORDER BY w.{{QbAchievementAward.achievementId}}, w.{{QbAchievementAward.awardedAt}}, w.{{QbAchievementAward.awardId}}
),
lit AS (
    SELECT CAST(l.{{QbTreeLit.litId}} AS text) AS litId, l.{{QbTreeLit.treeId}} AS treeId, l.{{QbTreeLit.nodeId}} AS nodeId,
           l.{{QbTreeLit.achievementId}} AS achievementId, l.{{QbTreeLit.certificateNames}} AS certificateNames,
           l.{{QbTreeLit.litAt}} AS litAt, l.{{QbTreeLit.basis}} AS basis
    FROM {{QbTreeLit}} l
    WHERE NOT EXISTS (SELECT 1 FROM {{QbTreeLitRevocation}} r
                      WHERE r.{{QbTreeLitRevocation.litId}} = CAST(l.{{QbTreeLit.litId}} AS text))
),
held AS (
    SELECT CAST(w.achievementId AS text) AS key, w.achievementId, w.heldAt, w.source, w.basis AS awardBasis, w.awardId, w.litId,
           l.treeId, l.nodeId, l.basis AS litBasis, CAST(NULL AS text) AS certificateNames
    FROM awards w
    LEFT JOIN lit l ON l.litId = w.litId
    UNION ALL
    SELECT l.litId, NULL, l.litAt, 'NODE', NULL, NULL, l.litId, l.treeId, l.nodeId, l.basis,
           CAST(l.certificateNames AS text)
    FROM lit l
    WHERE l.achievementId IS NULL AND l.certificateNames IS NOT NULL
),
mine AS (
    SELECT l.{{QbTreeLit.treeId}} AS treeId FROM {{QbTreeLit}} l
    UNION
    SELECT c.{{QbPublicationCard.treeId}} FROM {{QbAttempt}} a
    JOIN {{QbPublicationCard}} c ON c.{{QbPublicationCard.publicationId}} = a.{{QbAttempt.publicationId}}
    WHERE c.{{QbPublicationCard.treeId}} IS NOT NULL
),
nodes AS (
    SELECT CAST(t.{{QbTree.treeId}} AS text) AS treeId, n.{{QbTreeNode.nodeId}} AS nodeId,
           n.{{QbTreeNode.achievementId}} AS achievementId, t.{{QbTree.currentVersionId}} AS versionId,
           t.{{QbTree.ownerKind}} AS ownerKind, t.{{QbTree.ownerId}} AS ownerId,
           CAST(d.{{QbTreeNodeDef.condition}} AS jsonb) AS condition, d.{{QbTreeNodeDef.name}} AS nodeName
    FROM {{QbTree}} t
    JOIN {{QbTreeNode}} n ON n.{{QbTreeNode.treeId}} = CAST(t.{{QbTree.treeId}} AS text) AND n.{{QbTreeNode.active}}
    JOIN {{QbTreeNodeDef}} d ON d.{{QbTreeNodeDef.versionId}} = t.{{QbTree.currentVersionId}}
        AND d.{{QbTreeNodeDef.nodeId}} = n.{{QbTreeNode.nodeId}}
    WHERE t.{{QbTree.status}} = 'ACTIVE' AND t.{{QbTree.subjectKind}} = 'TAKER'
      AND t.{{QbTree.currentVersionId}} IS NOT NULL
      AND (t.{{QbTree.ownerKind}} = 'PLATFORM'
           OR (t.{{QbTree.ownerKind}} = 'SPONSOR'
               AND EXISTS (SELECT 1 FROM mine WHERE mine.treeId = CAST(t.{{QbTree.treeId}} AS text))))
      AND n.{{QbTreeNode.achievementId}} IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM awards w WHERE w.achievementId = n.{{QbTreeNode.achievementId}})
      -- Q118d-2: an achievement revoked from the caller by hand is barred for good: never close again.
      AND NOT EXISTS (SELECT 1 FROM {{QbAchievementAwardRevocation}} b
                      WHERE b.{{QbAchievementAwardRevocation.kind}} = 'MANUAL'
                        AND b.{{QbAchievementAwardRevocation.achievementId}} = n.{{QbTreeNode.achievementId}})
      AND NOT EXISTS (SELECT 1 FROM lit WHERE lit.treeId = n.{{QbTreeNode.treeId}}
                                            AND lit.nodeId = n.{{QbTreeNode.nodeId}})
),
progress AS (
    SELECT x.*,
           CASE x.condition ->> 'op'
               WHEN 'ALL' THEN jsonb_array_length(x.condition -> 'items')
               WHEN 'AT_LEAST' THEN CAST(x.condition ->> 'n' AS integer)
           END AS needed,
           (SELECT count(*) FROM jsonb_array_elements(x.condition -> 'items') AS i(item)
            WHERE (i.item ? 'node' AND EXISTS (
                       SELECT 1 FROM lit
                       WHERE lit.nodeId = i.item ->> 'node'
                         AND lit.treeId = coalesce((SELECT r.{{QbTreeNodeRef.refTreeId}} FROM {{QbTreeNodeRef}} r
                                                    WHERE r.{{QbTreeNodeRef.treeId}} = x.treeId
                                                      AND r.{{QbTreeNodeRef.nodeId}} = x.nodeId
                                                      AND r.{{QbTreeNodeRef.refNodeId}} = i.item ->> 'node'),
                                                   x.treeId)))
               OR (i.item ? 'achievement' AND EXISTS (
                       SELECT 1 FROM awards w WHERE w.achievementId = i.item ->> 'achievement'))
               OR (i.item ? 'passed' AND EXISTS (
                       SELECT 1 FROM {{QbAttempt}} a
                       JOIN {{QbPublicationCard}} c ON c.{{QbPublicationCard.publicationId}} = a.{{QbAttempt.publicationId}}
                       WHERE c.{{QbPublicationCard.treeId}} = x.treeId AND c.{{QbPublicationCard.treeNodeId}} = x.nodeId
                         AND NOT c.{{QbPublicationCard.forSponsors}} AND a.{{QbAttempt.passed}}))) AS done
    FROM nodes x
    WHERE x.condition ->> 'op' IN ('ALL', 'AT_LEAST')
),
ruled AS (
    SELECT a.{{QbAchievement.achievementId}} AS achievementId, a.{{QbAchievement.recordRule}} AS recordRule,
           (SELECT jsonb_agg(jsonb_build_object('item', i.item, 'done', i.done, 'need', i.need) ORDER BY i.ord)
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
            WHERE i.need IS NOT NULL) AS items
    FROM {{QbAchievement}} a
    CROSS JOIN LATERAL (SELECT CAST(a.{{QbAchievement.recordRule}} AS jsonb) AS rule) r
    JOIN {{QbAchievementTally}} t
        ON t.{{QbAchievementTally.ownerId}} = a.{{QbAchievement.ownerId}}
       AND t.{{QbAchievementTally.scopeKey}} = concat_ws('|', 'tree:' || (r.rule ->> 'treeId'), 'since:' || (r.rule ->> 'since'),
                                                       CASE WHEN r.rule ->> 'allPublishers' = 'true' THEN 'all' END,
                                                       CASE WHEN r.rule ->> 'sinceScholar' = 'true' THEN 'scholar' END)
    WHERE a.{{QbAchievement.recordRule}} IS NOT NULL
      -- An achievement only conditions read (RecordRule#conditionOnly, the platform's levels) is never listed.
      AND (r.rule ->> 'conditionOnly') IS DISTINCT FROM 'true'
      AND a.{{QbAchievement.status}} = 'ACTIVE'
      AND t.{{QbAchievementTally.finished}} > 0
      AND NOT EXISTS (SELECT 1 FROM awards w WHERE w.achievementId = CAST(a.{{QbAchievement.achievementId}} AS text))
      -- Q118d-2: an achievement revoked from the caller by hand is barred for good: never close again.
      AND NOT EXISTS (SELECT 1 FROM {{QbAchievementAwardRevocation}} b
                      WHERE b.{{QbAchievementAwardRevocation.kind}} = 'MANUAL'
                        AND b.{{QbAchievementAwardRevocation.achievementId}} = CAST(a.{{QbAchievement.achievementId}} AS text))
)
SELECT h.key AS key, h.achievementId AS achievementId,
       CASE WHEN a.{{QbAchievement.name}} IS NOT NULL
            THEN qb_text(CAST(a.{{QbAchievement.name}} AS jsonb), CAST(:__language AS text), al.lang)
            ELSE qb_text(CAST(h.certificateNames AS jsonb), CAST(:__language AS text), tl.lang) END AS name,
       qb_text(CAST(a.{{QbAchievement.description}} AS jsonb), CAST(:__language AS text), al.lang) AS description,
       a.{{QbAchievement.ownerId}} AS issuerId,
       -- The issuer frozen with the certificate, in the reader's language when frozen in it (2026-12-16).
       CAST(coalesce(qb_text(CAST(c.{{QbCertificate.issuerNames}} AS jsonb), CAST(NULL AS text), CAST(:__language AS text),
           CAST(c.{{QbCertificate.issuerName}} AS text)), iss.company) AS varchar(200)) AS issuerName,
       (SELECT pg.{{QbSponsorPage.handle}} FROM {{QbSponsorPage}} pg
        WHERE pg.{{QbSponsorPage.userId}} = iss.user_id LIMIT 1) AS issuerHandle,
       iss.avatar AS issuerAvatar,
       TRUE AS held, h.heldAt AS heldAt, h.source AS source, h.treeId AS litTreeId,
       (SELECT qb_text(CAST(v.{{QbTreeVersion.name}} AS jsonb), CAST(:__language AS text), tl.lang) FROM {{QbTree}} t
        JOIN {{QbTreeVersion}} v ON v.{{QbTreeVersion.versionId}} = t.{{QbTree.currentVersionId}}
        WHERE CAST(t.{{QbTree.treeId}} AS text) = h.treeId) AS litTreeName,
       h.nodeId AS litNodeId,
       (SELECT qb_text(CAST(d.{{QbTreeNodeDef.name}} AS jsonb), CAST(:__language AS text), tl.lang) FROM {{QbTreeNodeDef}} d
        JOIN {{QbTreeVersion}} dv ON dv.{{QbTreeVersion.versionId}} = d.{{QbTreeNodeDef.versionId}}
        WHERE CAST(dv.{{QbTreeVersion.treeId}} AS text) = h.treeId AND d.{{QbTreeNodeDef.nodeId}} = h.nodeId
        ORDER BY (dv.{{QbTreeVersion.status}} = 'ACTIVE') DESC, dv.{{QbTreeVersion.versionNo}} DESC LIMIT 1)
           AS litNodeName,
       CASE WHEN h.source = 'RECORD' THEN a.{{QbAchievement.recordRule}} END AS recordRule,
       h.awardBasis AS basis,
       CAST(NULL AS text) AS progress,
       (SELECT qb_text(CAST(pc.{{QbPublicationCard.translations}} AS jsonb), 'name', CAST(:__language AS text),
                       CAST(pc.{{QbPublicationCard.name}} AS text)) FROM {{QbAttempt}} at
        JOIN {{QbPublicationCard}} pc ON pc.{{QbPublicationCard.publicationId}} = at.{{QbAttempt.publicationId}}
        WHERE CAST(at.{{QbAttempt.attemptId}} AS text) = CAST(h.litBasis AS jsonb) ->> 'attemptId') AS litPublicationName,
       CAST(NULL AS numeric) AS ratio,
       CAST(c.{{QbCertificate.certificateId}} AS text) AS certificateId, c.{{QbCertificate.verifyKey}} AS verifyKey
FROM held h
LEFT JOIN {{QbAchievement}} a ON CAST(a.{{QbAchievement.achievementId}} AS text) = h.achievementId
CROSS JOIN LATERAL (SELECT coalesce((SELECT s.{{QbSponsor.language}} FROM {{QbSponsor}} s
                                     WHERE s.{{QbSponsor.userId}} = a.{{QbAchievement.ownerId}}
                                     ORDER BY (s.{{QbSponsor.reviewStatus}} = 'APPROVED') DESC LIMIT 1),
                                    (SELECT sg.{{QbSponsorPage.language}} FROM {{QbSponsorPage}} sg
                                     WHERE sg.{{QbSponsorPage.userId}} = a.{{QbAchievement.ownerId}})) AS lang) al
CROSS JOIN LATERAL (SELECT (SELECT CASE WHEN ht.{{QbTree.ownerKind}} = 'SPONSOR'
                                        THEN coalesce((SELECT s.{{QbSponsor.language}} FROM {{QbSponsor}} s
                                                       WHERE s.{{QbSponsor.userId}} = ht.{{QbTree.ownerId}}
                                                       ORDER BY (s.{{QbSponsor.reviewStatus}} = 'APPROVED') DESC LIMIT 1),
                                                      (SELECT sg.{{QbSponsorPage.language}} FROM {{QbSponsorPage}} sg
                                                       WHERE sg.{{QbSponsorPage.userId}} = ht.{{QbTree.ownerId}}))
                                        ELSE 'zh' END
                            FROM {{QbTree}} ht WHERE CAST(ht.{{QbTree.treeId}} AS text) = h.treeId) AS lang) tl
LEFT JOIN LATERAL (
    SELECT cc.* FROM {{QbCertificate}} cc
    WHERE (h.awardId IS NOT NULL AND cc.{{QbCertificate.awardId}} = h.awardId)
       OR (h.litId IS NOT NULL AND cc.{{QbCertificate.litId}} = h.litId)
    LIMIT 1) c ON TRUE
-- v277 (⑲c ㊸b ㊸c): who issued it, as a Sponsor: the achievement's owner, else (a node's certificate) the map's owner,
-- the official Sponsor for the platform's map (qb.achievement.official-owner, read as OfficialSponsor reads it). Its
-- name, picture and mini site all from this one row, the official Sponsor's as any Sponsor's.
LEFT JOIN LATERAL (
    SELECT s.{{QbSponsor.userId}} AS user_id,
           CASE WHEN s.{{QbSponsor.companyUntranslated}} IS TRUE THEN s.{{QbSponsor.company}}
                ELSE qb_text(CAST(s.{{QbSponsor.companyTranslations}} AS jsonb), 'company', CAST(:__language AS text),
                    s.{{QbSponsor.company}}) END AS company,
           s.{{QbSponsor.avatar}} AS avatar
    FROM {{QbSponsor}} s
    WHERE lower(s.{{QbSponsor.userId}}) = lower(coalesce(a.{{QbAchievement.ownerId}},
        (SELECT CASE WHEN t.{{QbTree.ownerKind}} = 'SPONSOR' THEN t.{{QbTree.ownerId}}
                     WHEN t.{{QbTree.ownerKind}} = 'PLATFORM' THEN (
                         SELECT lower(nullif(trim(CAST(op.{{SysParam.value}} AS text)), '')) FROM {{SysParam}} op
                         WHERE op.{{SysParam.paramKey}} = 'qb.achievement.official-owner') END
         FROM {{QbTree}} t WHERE CAST(t.{{QbTree.treeId}} AS text) = h.treeId)))
    LIMIT 1) iss ON TRUE
WHERE CAST(:held AS boolean) IS NOT FALSE
  AND (CAST(a.{{QbAchievement.recordRule}} AS jsonb) ->> 'conditionOnly') IS DISTINCT FROM 'true'
UNION ALL
SELECT 'near:' || p.treeId || '/' || p.nodeId AS key, p.achievementId AS achievementId,
       qb_text(CAST(a.{{QbAchievement.name}} AS jsonb), CAST(:__language AS text), al.lang) AS name,
       qb_text(CAST(a.{{QbAchievement.description}} AS jsonb), CAST(:__language AS text), al.lang) AS description,
       a.{{QbAchievement.ownerId}} AS issuerId,
       (SELECT CASE WHEN s.{{QbSponsor.companyUntranslated}} IS TRUE THEN s.{{QbSponsor.company}}
                    ELSE qb_text(CAST(s.{{QbSponsor.companyTranslations}} AS jsonb), 'company', CAST(:__language AS text),
                        s.{{QbSponsor.company}}) END
        FROM {{QbSponsor}} s
        WHERE s.{{QbSponsor.userId}} = a.{{QbAchievement.ownerId}} LIMIT 1) AS issuerName,
       CAST(NULL AS text) AS issuerHandle,
       (SELECT s.{{QbSponsor.avatar}} FROM {{QbSponsor}} s
        WHERE s.{{QbSponsor.userId}} = a.{{QbAchievement.ownerId}} LIMIT 1) AS issuerAvatar,
       FALSE AS held, NULL AS heldAt, 'NODE' AS source, p.treeId AS litTreeId,
       (SELECT qb_text(CAST(v.{{QbTreeVersion.name}} AS jsonb), CAST(:__language AS text), tl.lang) FROM {{QbTreeVersion}} v
        WHERE v.{{QbTreeVersion.versionId}} = p.versionId) AS litTreeName,
       p.nodeId AS litNodeId, qb_text(CAST(p.nodeName AS jsonb), CAST(:__language AS text), tl.lang) AS litNodeName,
       CAST(NULL AS text) AS recordRule, CAST(NULL AS text) AS basis,
       CAST(jsonb_build_array(jsonb_build_object('done', least(p.done, p.needed), 'need', p.needed)) AS text)
           AS progress,
       CAST(NULL AS text) AS litPublicationName,
       round(CAST(least(p.done, p.needed) AS numeric) / p.needed, 4) AS ratio,
       CAST(NULL AS text) AS certificateId, CAST(NULL AS text) AS verifyKey
FROM progress p
JOIN {{QbAchievement}} a ON CAST(a.{{QbAchievement.achievementId}} AS text) = p.achievementId
CROSS JOIN LATERAL (SELECT coalesce((SELECT s.{{QbSponsor.language}} FROM {{QbSponsor}} s
                                     WHERE s.{{QbSponsor.userId}} = a.{{QbAchievement.ownerId}}
                                     ORDER BY (s.{{QbSponsor.reviewStatus}} = 'APPROVED') DESC LIMIT 1),
                                    (SELECT sg.{{QbSponsorPage.language}} FROM {{QbSponsorPage}} sg
                                     WHERE sg.{{QbSponsorPage.userId}} = a.{{QbAchievement.ownerId}})) AS lang) al
CROSS JOIN LATERAL (SELECT CASE WHEN p.ownerKind = 'SPONSOR'
                                THEN coalesce((SELECT s.{{QbSponsor.language}} FROM {{QbSponsor}} s
                                               WHERE s.{{QbSponsor.userId}} = p.ownerId
                                               ORDER BY (s.{{QbSponsor.reviewStatus}} = 'APPROVED') DESC LIMIT 1),
                                              (SELECT sg.{{QbSponsorPage.language}} FROM {{QbSponsorPage}} sg
                                               WHERE sg.{{QbSponsorPage.userId}} = p.ownerId))
                                ELSE 'zh' END AS lang) tl
WHERE p.needed > 0 AND p.done > 0 AND least(p.done, p.needed) < p.needed
  AND CAST(:held AS boolean) IS NOT TRUE
UNION ALL
-- ratio: the mean of each item's done / need (at most 1), as near as the rule is.
SELECT 'record:' || CAST(r.achievementId AS text) AS key, CAST(r.achievementId AS text) AS achievementId,
       qb_text(CAST(a.{{QbAchievement.name}} AS jsonb), CAST(:__language AS text), al.lang) AS name,
       qb_text(CAST(a.{{QbAchievement.description}} AS jsonb), CAST(:__language AS text), al.lang) AS description,
       a.{{QbAchievement.ownerId}} AS issuerId,
       (SELECT CASE WHEN s.{{QbSponsor.companyUntranslated}} IS TRUE THEN s.{{QbSponsor.company}}
                    ELSE qb_text(CAST(s.{{QbSponsor.companyTranslations}} AS jsonb), 'company', CAST(:__language AS text),
                        s.{{QbSponsor.company}}) END
        FROM {{QbSponsor}} s
        WHERE s.{{QbSponsor.userId}} = a.{{QbAchievement.ownerId}} LIMIT 1) AS issuerName,
       (SELECT pg.{{QbSponsorPage.handle}} FROM {{QbSponsorPage}} pg
        WHERE pg.{{QbSponsorPage.userId}} = a.{{QbAchievement.ownerId}} LIMIT 1) AS issuerHandle,
       (SELECT s.{{QbSponsor.avatar}} FROM {{QbSponsor}} s
        WHERE s.{{QbSponsor.userId}} = a.{{QbAchievement.ownerId}} LIMIT 1) AS issuerAvatar,
       FALSE AS held, NULL AS heldAt, 'RECORD' AS source, CAST(NULL AS text) AS litTreeId,
       CAST(NULL AS text) AS litTreeName, CAST(NULL AS text) AS litNodeId, CAST(NULL AS text) AS litNodeName,
       r.recordRule AS recordRule, CAST(NULL AS text) AS basis, CAST(r.items AS text) AS progress,
       CAST(NULL AS text) AS litPublicationName,
       round((SELECT avg(least(CAST(e ->> 'done' AS numeric), CAST(e ->> 'need' AS numeric))
                         / CAST(e ->> 'need' AS numeric))
              FROM jsonb_array_elements(r.items) AS e), 4) AS ratio,
       CAST(NULL AS text) AS certificateId, CAST(NULL AS text) AS verifyKey
FROM ruled r
JOIN {{QbAchievement}} a ON a.{{QbAchievement.achievementId}} = r.achievementId
CROSS JOIN LATERAL (SELECT coalesce((SELECT s.{{QbSponsor.language}} FROM {{QbSponsor}} s
                                     WHERE s.{{QbSponsor.userId}} = a.{{QbAchievement.ownerId}}
                                     ORDER BY (s.{{QbSponsor.reviewStatus}} = 'APPROVED') DESC LIMIT 1),
                                    (SELECT sg.{{QbSponsorPage.language}} FROM {{QbSponsorPage}} sg
                                     WHERE sg.{{QbSponsorPage.userId}} = a.{{QbAchievement.ownerId}})) AS lang) al
WHERE CAST(:held AS boolean) IS NOT TRUE
