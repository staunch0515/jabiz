/*---
id: qb.public.sponsor-page-products
description: >-
  The products a sponsor's published page shows (Q60b), in the sponsor's order: name, description, image, price with
  its currency and the shop's link; none when the page is not published
access: public
cacheSeconds: 60
timeoutMs: 2000
entities: [QbSponsorProduct, QbSponsorPage]
datasets:
  QbSponsorProduct: urn:jabiz:dataset:public:QbSponsorProduct
  QbSponsorPage: urn:jabiz:dataset:public:QbSponsorPage
params:
  handle: { like: QbSponsorPage.handle, required: true, description: The page's handle (lowercase) }
  languages: { kind: { type: text, maxLength: 20 }, description: "No longer read (old clients may still send it): the texts and the cover are in the reader's interface language, :__language (the one rule, 2026-12-14)" }
results:
  productId:   { from: QbSponsorProduct.productId }
  name:        { from: QbSponsorProduct.name }
  description: { from: QbSponsorProduct.description }
  image:       { from: QbSponsorProduct.image }
  price:       { from: QbSponsorProduct.price }
  currency:    { from: QbSponsorProduct.currency }
  shopUrl:     { from: QbSponsorProduct.shopUrl }
  seq:         { from: QbSponsorProduct.seq }
  textLanguage: { from: QbSponsorPage.language }
list:
  key: [productId]
  sorts: [seq]
  defaultSort: { field: seq, asc: true }
---*/
-- Listed products only (their dataset's fixed scope), of a published page only (the join); Q119i: those ticked for the
-- page only (a product may show with the quizzes alone).
SELECT
    pr.{{QbSponsorProduct.productId}}   AS productId,
    -- Q73c: in the visitor's language when the product is translated into it, else as written (textLanguage says
    -- which, so that the page can say so); a product need not be translated.
    qb_text(CAST(pr.{{QbSponsorProduct.translations}} AS jsonb), 'name', dl.lang, pr.{{QbSponsorProduct.name}}) AS name,
    CASE WHEN CAST(pr.{{QbSponsorProduct.translations}} AS jsonb) -> dl.lang -> 'name' ->> 'text' IS NOT NULL
        THEN qb_text(CAST(pr.{{QbSponsorProduct.translations}} AS jsonb), 'description', dl.lang,
            pr.{{QbSponsorProduct.description}})
        ELSE pr.{{QbSponsorProduct.description}} END AS description,
    pr.{{QbSponsorProduct.image}}       AS image,
    pr.{{QbSponsorProduct.price}}       AS price,
    pr.{{QbSponsorProduct.currency}}    AS currency,
    pr.{{QbSponsorProduct.shopUrl}}     AS shopUrl,
    pr.{{QbSponsorProduct.seq}}         AS seq,
    CASE WHEN CAST(pr.{{QbSponsorProduct.translations}} AS jsonb) -> dl.lang -> 'name' ->> 'text' IS NOT NULL
        THEN dl.lang ELSE p.{{QbSponsorPage.language}} END AS textLanguage
FROM {{QbSponsorProduct}} pr
JOIN {{QbSponsorPage}} p ON p.{{QbSponsorPage.userId}} = pr.{{QbSponsorProduct.userId}}
-- The visitor's language (the three languages, package 3): the first asked (a shared link's ?lang=, else the
-- interface's), else the request's (:__language, 17zz61); a link's ?lang= is the interface language of such a request.
CROSS JOIN LATERAL (
    SELECT CAST(:__language AS text) AS lang) dl
WHERE p.{{QbSponsorPage.handle}} = :handle
  AND (CAST(:languages AS text) IS NULL OR CAST(:languages AS text) IS NOT NULL)  -- read by old clients only; the reader's language is :__language
  AND pr.{{QbSponsorProduct.onPage}}
