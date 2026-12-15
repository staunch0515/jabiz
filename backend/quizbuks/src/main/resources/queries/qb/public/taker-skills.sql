/*---
id: qb.public.taker-skills
description: >-
  D-Q77-5b (board ⑮b): the skills of a taker's public page as anybody sees them, one row a graph in effect that Takers
  light in which they lit at least one node in effect (a lit record no revocation ended): how many of its nodes in
  effect they lit, of how many, and who drew it (an approved Sponsor's company; none for the platform's); none when the
  page is off or the name unknown. Not which nodes, nor when.
access: public
cacheSeconds: 60
timeoutMs: 2000
entities: [QbUserSettings, QbTreeLit, QbTreeLitRevocation, QbTree, QbTreeVersion, QbTreeNode, QbSponsor]
datasets:
  QbUserSettings: urn:jabiz:dataset:public:QbUserSettings
  QbTreeLit: urn:jabiz:dataset:public:QbTreeLit
  QbTreeLitRevocation: urn:jabiz:dataset:public:QbTreeLitRevocation
  QbTree: urn:jabiz:dataset:public:QbTree
  QbTreeVersion: urn:jabiz:dataset:public:QbTreeVersion
  QbTreeNode: urn:jabiz:dataset:public:QbTreeNode
  QbSponsor: urn:jabiz:dataset:public:QbSponsor
params:
  handle: { like: QbUserSettings.publicHandle, required: true, description: The page's name (lowercase) }
results:
  treeId:         { from: QbTree.treeId }
  ownerKind:      { from: QbTree.ownerKind }
  name:           { kind: { type: text } }
  sponsorCompany: { kind: { type: text, maxLength: 200 } }
  nodes:          { kind: { type: numeric, precision: 9, scale: 0 } }
  litNodes:       { kind: { type: numeric, precision: 9, scale: 0 } }
list:
  sorts: [litNodes]
  defaultSort: { field: litNodes, asc: false }
  key: [treeId]
---*/
-- The settings dataset holds the pages that are on only; the lit dataset the takers' records (not a Sponsor's own); the
-- graph and version datasets the graphs Takers light in effect and their versions in effect (fixed scopes). Lit, as in
-- qb.app.trees: a lit record with no revocation, by graph and node; only the nodes in effect count. No user id leaves
-- the template. The three languages, package 3: the graph's name and the company in the reader's language
-- (:__language, 17zz61), else as written (qb_text, V176): a Sponsor's main language; the platform's Chinese
-- (content.QbTexts.PLATFORM_ORIGINAL).
WITH lit AS (
    SELECT DISTINCT l.{{QbTreeLit.treeId}} AS treeId, l.{{QbTreeLit.nodeId}} AS nodeId
    FROM {{QbUserSettings}} s
    JOIN {{QbTreeLit}} l ON l.{{QbTreeLit.subjectId}} = s.{{QbUserSettings.userId}}
    WHERE s.{{QbUserSettings.publicHandle}} = :handle
      AND NOT EXISTS (SELECT 1 FROM {{QbTreeLitRevocation}} r
                      WHERE r.{{QbTreeLitRevocation.litId}} = CAST(l.{{QbTreeLit.litId}} AS text))
),
counted AS (
    SELECT n.{{QbTreeNode.treeId}} AS treeId,
           count(*) AS nodes,
           count(lit.nodeId) AS litNodes
    FROM {{QbTreeNode}} n
    LEFT JOIN lit ON lit.treeId = n.{{QbTreeNode.treeId}} AND lit.nodeId = n.{{QbTreeNode.nodeId}}
    WHERE n.{{QbTreeNode.active}} AND n.{{QbTreeNode.treeId}} IN (SELECT lit.treeId FROM lit)
    GROUP BY n.{{QbTreeNode.treeId}}
)
SELECT CAST(t.{{QbTree.treeId}} AS text)   AS treeId,
       t.{{QbTree.ownerKind}}              AS ownerKind,
       qb_text(CAST(v.{{QbTreeVersion.name}} AS jsonb), CAST(:__language AS text),
           CASE WHEN t.{{QbTree.ownerKind}} = 'SPONSOR'
                THEN (SELECT ls.{{QbSponsor.language}} FROM {{QbSponsor}} ls WHERE ls.{{QbSponsor.userId}} = t.{{QbTree.ownerId}})
                ELSE 'zh' END)            AS name,
       CAST((SELECT CASE WHEN sp.{{QbSponsor.companyUntranslated}} IS TRUE THEN sp.{{QbSponsor.company}}
                         ELSE qb_text(CAST(sp.{{QbSponsor.companyTranslations}} AS jsonb), 'company', CAST(:__language AS text),
                             sp.{{QbSponsor.company}}) END FROM {{QbSponsor}} sp
             WHERE t.{{QbTree.ownerKind}} = 'SPONSOR' AND sp.{{QbSponsor.userId}} = t.{{QbTree.ownerId}})
            AS varchar(200))               AS sponsorCompany,
       CAST(c.nodes AS numeric(9, 0))      AS nodes,
       CAST(c.litNodes AS numeric(9, 0))   AS litNodes
FROM counted c
JOIN {{QbTree}} t ON CAST(t.{{QbTree.treeId}} AS text) = c.treeId
JOIN {{QbTreeVersion}} v ON v.{{QbTreeVersion.versionId}} = t.{{QbTree.currentVersionId}}
WHERE c.litNodes > 0
