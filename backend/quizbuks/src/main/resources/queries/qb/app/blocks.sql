/*---
id: qb.app.blocks
description: >-
  The taker's blocks (F-S8), newest first: what each blocks (a publication, a quiz, a Sponsor or a video provider) and
  its name, for the list in the app's settings where each is unblocked
entities: [QbBlock, QbPublicationCard, QbSponsor]
datasets:
  QbBlock: urn:jabiz:dataset:me:QbBlock
  QbPublicationCard: urn:jabiz:dataset:default:QbPublicationCard
  QbSponsor: urn:jabiz:dataset:default:QbSponsor
results:
  blockId:       { from: QbBlock.blockId }
  kind:          { from: QbBlock.kind }
  objectId:      { from: QbBlock.objectId }
  name:          { kind: { type: text, maxLength: 200 } }
  publicationId: { from: QbPublicationCard.publicationId }
  createdAt:     { from: QbBlock.createdAt }
list:
  filters: [kind]
  sorts:   [createdAt]
  defaultSort: { field: createdAt, asc: false }
  key: [blockId]
permissions: [qb.play]
---*/
-- Every text in the caller's interface language (:__language, 17zz61), else its author's original (qb_text, V176/V178; the three languages, package 3).
-- The caller's own rows only (the view). The name: a publication's from its card, a quiz's title from its latest card
-- (the cards froze it), a Sponsor's or a video provider's company. A publication's object is its id as text: cast back
-- for that kind only (a CASE: the other kinds' objects are not publications' ids).
SELECT
    b.{{QbBlock.blockId}}   AS blockId,
    b.{{QbBlock.kind}}      AS kind,
    b.{{QbBlock.objectId}}  AS objectId,
    CAST(CASE b.{{QbBlock.kind}}
        WHEN 'PUBLICATION' THEN qb_text(CAST(pc.{{QbPublicationCard.translations}} AS jsonb), 'name', CAST(:__language AS text), CAST(pc.{{QbPublicationCard.name}} AS text))
        WHEN 'QUIZ' THEN (SELECT qb_text(CAST(qc.{{QbPublicationCard.translations}} AS jsonb), 'quizTitle', CAST(:__language AS text), CAST(qc.{{QbPublicationCard.quizTitle}} AS text))
                          FROM {{QbPublicationCard}} qc
                          WHERE qc.{{QbPublicationCard.quizId}} = b.{{QbBlock.objectId}}
                          ORDER BY qc.{{QbPublicationCard.wentOnAt}} DESC LIMIT 1)
        ELSE (SELECT CASE WHEN sp.{{QbSponsor.companyUntranslated}} IS TRUE THEN sp.{{QbSponsor.company}}
                   ELSE qb_text(CAST(sp.{{QbSponsor.companyTranslations}} AS jsonb), 'company', CAST(:__language AS text),
                       sp.{{QbSponsor.company}}) END
              FROM {{QbSponsor}} sp
              WHERE sp.{{QbSponsor.userId}} = b.{{QbBlock.objectId}})
    END AS varchar(200))    AS name,
    pc.{{QbPublicationCard.publicationId}} AS publicationId,
    b.{{QbBlock.createdAt}} AS createdAt
FROM {{QbBlock}} b
LEFT JOIN {{QbPublicationCard}} pc ON pc.{{QbPublicationCard.publicationId}}
    = CAST(CASE WHEN b.{{QbBlock.kind}} = 'PUBLICATION' THEN b.{{QbBlock.objectId}} END AS uuid)
