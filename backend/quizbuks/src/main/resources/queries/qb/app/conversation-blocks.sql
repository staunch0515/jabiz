/*---
id: qb.app.conversation-blocks
description: "The sponsors the taker blocked (Q82), newest first: the company and since when"
entities: [QbConversationBlock, QbSponsor]
datasets:
  QbConversationBlock: urn:jabiz:dataset:taker:QbConversationBlock
  QbSponsor: urn:jabiz:dataset:default:QbSponsor
results:
  blockId:        { from: QbConversationBlock.blockId }
  sponsorCompany: { from: QbSponsor.company }
  createdAt:      { from: QbConversationBlock.createdAt }
list:
  sorts: [createdAt]
  defaultSort: { field: createdAt, asc: false }
  key: [blockId]
permissions: [qb.conversation.use]
---*/
-- Every text in the caller's interface language (:__language, 17zz61), else its author's original (qb_text, V176/V178; the three languages, package 3).
SELECT
    b.{{QbConversationBlock.blockId}}   AS blockId,
    CASE WHEN sp.{{QbSponsor.companyUntranslated}} IS TRUE THEN sp.{{QbSponsor.company}}
         ELSE qb_text(CAST(sp.{{QbSponsor.companyTranslations}} AS jsonb), 'company', CAST(:__language AS text),
             sp.{{QbSponsor.company}}) END AS sponsorCompany,
    b.{{QbConversationBlock.createdAt}} AS createdAt
FROM {{QbConversationBlock}} b
LEFT JOIN {{QbSponsor}} sp ON b.{{QbConversationBlock.publisherKind}} = 'SPONSOR'
    AND sp.{{QbSponsor.userId}} = b.{{QbConversationBlock.publisherId}}
