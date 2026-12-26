/*---
id: qb.public.certificate-earned
description: >-
  T1 ⑮d: how the achievement of a certificate is earned, as its public page (/taker/verify/<key>) shows it to anybody
  who has its key, from the catalog only: the issuer's logo and page, the map and the node a node's certificate is for
  (lighting it is what the certificate says), an answer record rule's items, and a live public publication lighting that
  node (its name and cover) for "答「…」合格". Nothing of the holder beyond what qb.public.certificate gives; none for an
  unknown key, a certificate not shared or Q77's certification.
access: public
cacheSeconds: 60
timeoutMs: 2000
entities: [SysParam, QbCertificate, QbAchievement, QbTree, QbTreeVersion, QbTreeNode, QbTreeNodeDef, QbPublicationCard, QbSponsor, QbSponsorPage]
datasets:
  SysParam: urn:jabiz:dataset:public:SysParam
  QbCertificate: urn:jabiz:dataset:public:QbCertificate
  QbAchievement: urn:jabiz:dataset:public:QbAchievement
  QbTree: urn:jabiz:dataset:public:QbTree
  QbTreeVersion: urn:jabiz:dataset:public:QbTreeVersion
  QbTreeNode: urn:jabiz:dataset:public:QbTreeNode
  QbTreeNodeDef: urn:jabiz:dataset:public:QbTreeNodeDef
  QbPublicationCard: urn:jabiz:dataset:public:QbPublicationCard
  QbSponsor: urn:jabiz:dataset:public:QbSponsor
  QbSponsorPage: urn:jabiz:dataset:public:QbSponsorPage
params:
  key: { like: QbCertificate.verifyKey, required: true, description: "The certificate's key (32 hex digits, lowercase)" }
  language: { kind: { type: text, maxLength: 2 }, description: "No longer read (old clients may still send it): the texts and the cover are in the reader's interface language, :__language (the one rule, 2026-12-14)" }
results:
  source:          { from: QbCertificate.source }
  issuerLogo:      { from: QbSponsor.avatar }
  issuerHandle:    { from: QbSponsorPage.handle }
  treeName:        { kind: { type: text } }
  nodeName:        { kind: { type: text } }
  recordRule:      { kind: { type: text } }
  publicationId:   { from: QbPublicationCard.publicationId }
  publicationName: { from: QbPublicationCard.name }
  cover:           { from: QbPublicationCard.cover }
list:
  key: [source]
---*/
-- Shared node and record certificates only. The issuer is the Sponsor owning the achievement (a record's) or the map (a
-- node's); a platform map's is the official Sponsor's (qb.achievement.official-owner; none while it is unset): its
-- logo and page, as on everything it issues (the requester, 2026-12-15). The map and the node are named as in effect now; a node no longer
-- in effect names nothing. The publication is a live public one bound to the node that nobody needs anything lit to
-- start (as the public pages list them), the one ending first.
SELECT
    c.{{QbCertificate.source}} AS source,
    sp.{{QbSponsor.avatar}}    AS issuerLogo,
    p.{{QbSponsorPage.handle}} AS issuerHandle,
    -- Package 3: in the reader's interface language (the request's, :__language of 17zz61), else as the map's owner wrote them (a
    -- Sponsor's main language, else their page's; the platform's own are Chinese, content.QbTexts.PLATFORM_ORIGINAL).
    qb_text(CAST(v.{{QbTreeVersion.name}} AS jsonb), CAST(:__language AS text), CASE WHEN t.{{QbTree.ownerKind}} = 'SPONSOR' THEN coalesce(sp.{{QbSponsor.language}}, p.{{QbSponsorPage.language}}) ELSE 'zh' END) AS treeName,
    qb_text(CAST(d.{{QbTreeNodeDef.name}} AS jsonb), CAST(:__language AS text), CASE WHEN t.{{QbTree.ownerKind}} = 'SPONSOR' THEN coalesce(sp.{{QbSponsor.language}}, p.{{QbSponsorPage.language}}) ELSE 'zh' END) AS nodeName,
    CAST(a.{{QbAchievement.recordRule}} AS text) AS recordRule,
    pub.publicationId AS publicationId,
    pub.name AS publicationName,
    pub.cover AS cover
FROM {{QbCertificate}} c
LEFT JOIN {{QbAchievement}} a
    ON c.{{QbCertificate.source}} = 'RECORD' AND a.{{QbAchievement.achievementId}} = c.{{QbCertificate.achievementId}}
LEFT JOIN {{QbTree}} t
    ON c.{{QbCertificate.source}} = 'NODE' AND CAST(t.{{QbTree.treeId}} AS text) = c.{{QbCertificate.treeId}}
LEFT JOIN {{QbTreeVersion}} v ON v.{{QbTreeVersion.versionId}} = t.{{QbTree.currentVersionId}}
LEFT JOIN {{QbTreeNodeDef}} d
    ON d.{{QbTreeNodeDef.versionId}} = t.{{QbTree.currentVersionId}} AND d.{{QbTreeNodeDef.nodeId}} = c.{{QbCertificate.nodeId}}
LEFT JOIN {{QbSponsor}} sp
    ON lower(sp.{{QbSponsor.userId}}) = CASE WHEN c.{{QbCertificate.source}} = 'RECORD' THEN lower(a.{{QbAchievement.ownerId}})
        WHEN t.{{QbTree.ownerKind}} = 'SPONSOR' THEN lower(t.{{QbTree.ownerId}})
        WHEN t.{{QbTree.ownerKind}} = 'PLATFORM' THEN (
            SELECT lower(nullif(trim(CAST(op.{{SysParam.value}} AS text)), '')) FROM {{SysParam}} op
            WHERE op.{{SysParam.paramKey}} = 'qb.achievement.official-owner') END
LEFT JOIN {{QbSponsorPage}} p ON p.{{QbSponsorPage.userId}} = sp.{{QbSponsor.userId}}
LEFT JOIN LATERAL (
    SELECT pc.{{QbPublicationCard.publicationId}} AS publicationId,
           qb_text(CAST(pc.{{QbPublicationCard.translations}} AS jsonb), 'name', CAST(:__language AS text),
               CAST(pc.{{QbPublicationCard.name}} AS text)) AS name,
           coalesce(CASE CAST(:__language AS text) WHEN 'ja' THEN pc.{{QbPublicationCard.coverJa}}
                        WHEN 'zh' THEN pc.{{QbPublicationCard.coverZh}} WHEN 'en' THEN pc.{{QbPublicationCard.coverEn}} END,
                    pc.{{QbPublicationCard.cover}}) AS cover
    FROM {{QbPublicationCard}} pc
    WHERE d.{{QbTreeNodeDef.nodeId}} IS NOT NULL
      AND pc.{{QbPublicationCard.treeId}} = c.{{QbCertificate.treeId}}
      AND pc.{{QbPublicationCard.treeNodeId}} = c.{{QbCertificate.nodeId}}
      -- S11q: never a link-only one (it is reached from its QR code or link only).
      AND pc.{{QbPublicationCard.placement}} = 'FEED'
      -- Q127: a video publication is in no list yet (its own lists come with the takers' pages, package C).
      AND pc.{{QbPublicationCard.kind}} <> 'VIDEO'
      AND NOT EXISTS (
          SELECT 1 FROM {{QbTreeNode}} tn
          WHERE tn.{{QbTreeNode.treeId}} = pc.{{QbPublicationCard.treeId}}
            AND tn.{{QbTreeNode.nodeId}} = pc.{{QbPublicationCard.treeNodeId}}
            AND jsonb_array_length(CAST(coalesce(tn.{{QbTreeNode.beforeAnswer}}, '[]') AS jsonb)) > 0)
    ORDER BY pc.{{QbPublicationCard.endAt}}, pc.{{QbPublicationCard.publicationId}}
    LIMIT 1
) pub ON true
WHERE c.{{QbCertificate.verifyKey}} = :key
  AND (CAST(:language AS text) IS NULL OR CAST(:language AS text) IS NOT NULL)  -- read by old clients only; the reader's language is :__language
  AND c.{{QbCertificate.shared}}
  AND c.{{QbCertificate.source}} IN ('NODE', 'RECORD')
