/*---
id: qb.system.certificate-author
description: "The three languages, package 3: the language a certificate's names were written in, the original its PDF and mail show a name in when it has none in the asked language - a Sponsor's map's or achievement's owner's (their main language, else their page's); the platform's and operators' own Chinese (content.QbTexts.PLATFORM_ORIGINAL). Run by the certificate document processes only."
entities: [QbCertificate, QbTree, QbAchievement, QbSponsor, QbSponsorPage]
datasets:
  QbCertificate: urn:jabiz:dataset:default:QbCertificate
  QbTree: urn:jabiz:dataset:default:QbTree
  QbAchievement: urn:jabiz:dataset:default:QbAchievement
  QbSponsor: urn:jabiz:dataset:default:QbSponsor
  QbSponsorPage: urn:jabiz:dataset:public:QbSponsorPage
params:
  certificateId: { like: QbCertificate.certificateId, required: true, description: The certificate }
results:
  certificateId: { from: QbCertificate.certificateId }
  original:      { kind: { type: text, maxLength: 10 } }
list:
  key: [certificateId]
permissions: [qb.certificate.system]
---*/
-- A node's certificate: its map's owner; an achievement's: the achievement's owner (a Sponsor's user id). A Sponsor
-- with no language of their own: their page's; nobody's: the platform's.
SELECT c.{{QbCertificate.certificateId}} AS certificateId,
       coalesce(
           (SELECT CASE WHEN t.{{QbTree.ownerKind}} = 'SPONSOR' THEN
                       coalesce((SELECT s.{{QbSponsor.language}} FROM {{QbSponsor}} s
                                 WHERE s.{{QbSponsor.userId}} = t.{{QbTree.ownerId}}
                                 ORDER BY (s.{{QbSponsor.reviewStatus}} = 'APPROVED') DESC LIMIT 1),
                                (SELECT pg.{{QbSponsorPage.language}} FROM {{QbSponsorPage}} pg
                                 WHERE pg.{{QbSponsorPage.userId}} = t.{{QbTree.ownerId}}))
                    ELSE 'zh' END
            FROM {{QbTree}} t WHERE CAST(t.{{QbTree.treeId}} AS text) = c.{{QbCertificate.treeId}}),
           (SELECT coalesce((SELECT s.{{QbSponsor.language}} FROM {{QbSponsor}} s
                             WHERE s.{{QbSponsor.userId}} = a.{{QbAchievement.ownerId}}
                             ORDER BY (s.{{QbSponsor.reviewStatus}} = 'APPROVED') DESC LIMIT 1),
                            (SELECT pg.{{QbSponsorPage.language}} FROM {{QbSponsorPage}} pg
                             WHERE pg.{{QbSponsorPage.userId}} = a.{{QbAchievement.ownerId}}))
            FROM {{QbAchievement}} a
            WHERE CAST(a.{{QbAchievement.achievementId}} AS text) = c.{{QbCertificate.achievementId}}),
           'zh') AS original
FROM {{QbCertificate}} c
WHERE CAST(c.{{QbCertificate.certificateId}} AS text) = CAST(:certificateId AS text)
